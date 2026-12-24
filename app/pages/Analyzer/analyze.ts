import { analysisChannels, clamp, db, FFT, hann } from './signal';
import { estimateChord, estimateKey, estimateTempo, mergeEstimates } from './music';
import type { Analysis, Estimate, Note, Progress } from './types';

const fftSize = 4096;
const hopSize = 1024;
const spectrumRows = 76;
const minHz = 25;
const maxHz = 16000;

interface Pitch {
    midi: number;
    hz: number;
    amplitude: number;
    confidence: number;
}

interface MeasuredNote extends Note {
    levels: number[];
    odd: number;
    even: number;
    fundamental: number;
    harmonicFrames: number;
}

function trackPitch(magnitude: Float32Array, binHz: number, low: number, high: number): Pitch | null {
    const lowBin = Math.max(3, Math.round(low / binHz));
    const highBin = Math.ceil(high / binHz);
    let bestBin = 0, strongest = 0, bestScore = 0;
    for (let bin = lowBin; bin <= highBin; bin++) {
        const value = magnitude[bin];
        strongest = Math.max(strongest, value);
        if (value < 0.0007 || value <= magnitude[bin - 1] || value < magnitude[bin + 1]) continue;
        const second = Math.max(magnitude[bin * 2 - 1], magnitude[bin * 2], magnitude[bin * 2 + 1]);
        const third = Math.max(magnitude[bin * 3 - 1], magnitude[bin * 3], magnitude[bin * 3 + 1]);
        const half = magnitude[Math.round(bin / 2)];
        const score = (value + 0.35 * Math.min(value, second) + 0.22 * Math.min(value, third))
            / (1 + 1.15 * half / (value + 1e-8));
        if (score > bestScore) {
            bestBin = bin;
            bestScore = score;
        }
    }
    if (!bestBin) return null;
    const amplitude = magnitude[bestBin];
    const border = (magnitude[bestBin - 2] + magnitude[bestBin + 2]) * 0.5;
    const prominence = 1 - border / amplitude;
    if (prominence < 0.42 || amplitude < strongest * 0.24) return null;
    const l = Math.log(magnitude[bestBin - 1] + 1e-9);
    const m = Math.log(amplitude);
    const r = Math.log(magnitude[bestBin + 1] + 1e-9);
    const shift = clamp(0.5 * (l - r) / Math.min(-1e-9, l - 2 * m + r), -0.5, 0.5);
    const hz = (bestBin + shift) * binHz;
    const note = 69 + 12 * Math.log2(hz / 440);
    if (hz < low || hz > high) return null;
    return {
        midi: Math.round(note), hz, amplitude,
        confidence: clamp(0.55 * prominence + 0.45 * amplitude / strongest - 0.15 * Math.abs(note - Math.round(note)), 0, 1),
    };
}

function sustain(
    current: MeasuredNote | undefined, pitch: Pitch | null, at: number, step: number,
    role: 'bass' | 'lead', notes: MeasuredNote[], magnitude: Float32Array, binHz: number,
) {
    if (current && (!pitch || pitch.midi !== current.midi)) {
        const minimumFrames = role === 'bass' ? 5 : 4;
        if (current.levels.length >= minimumFrames) {
            current.confidence /= current.levels.length;
            notes.push(current);
        }
        current = undefined;
    }
    if (!pitch) return current;
    if (!current) {
        current = {
            midi: pitch.midi, start: at, end: at, role, confidence: 0,
            levels: [], odd: 0, even: 0, fundamental: 0, harmonicFrames: 0,
        };
    }
    current.end = at + step;
    current.levels.push(pitch.amplitude);
    current.confidence += pitch.confidence;
    if (role === 'lead') {
        const partial = (order: number) => magnitude[Math.round(pitch.hz * order / binHz)] / pitch.amplitude;
        current.even += partial(2) + partial(4) + partial(6);
        current.odd += partial(3) + partial(5) + partial(7);
        current.fundamental += pitch.hz;
        current.harmonicFrames++;
    }
    return current;
}

function describeNotes(notes: MeasuredNote[], step: number) {
    const synths: Estimate[] = [], waveforms: Estimate[] = [];
    const attacks: number[] = [], releases: number[] = [];
    const leads = notes.filter(note => note.role === 'lead' && note.confidence >= 0.65);
    for (const note of notes) {
        if (note.confidence < 0.64 || note.levels.length < 6) continue;
        const { start, end, levels } = note;
        const peak = levels.reduce((index, amplitude, i) => amplitude > levels[index] ? i : index, 0);
        const quiet = levels[peak] * 0.2;
        const loud = levels[peak] * 0.8;
        const first = levels.findIndex(value => value >= quiet);
        const attack = (levels.findIndex(value => value >= loud) - first) * step;
        const releaseAt = levels.findIndex((value, i) => i > peak && value <= quiet);
        if (first === 0 && levels[0] < loud) attacks.push(attack);
        if (releaseAt >= 0) releases.push((releaseAt - peak) * step);
        const even = note.even / Math.max(1, note.harmonicFrames);
        const odd = note.odd / Math.max(1, note.harmonicFrames);
        const tag = (label: string, strength: number): Estimate => ({
            label, start, end, confidence: Math.min(0.78, strength * note.confidence),
        });
        if (note.role === 'bass' && note.midi <= 35 && end - start >= 0.18) {
            synths.push(tag('Sub-bass register', 0.88));
        } else if (note.role === 'lead') {
            if (attack <= 0.07 && first === 0 && peak <= 4 && releaseAt >= 0 && end - start <= 0.65) {
                synths.push(tag('Pluck-like envelope', 0.8));
            } else if (attack > 0.12 && end - start > 0.75 && releaseAt >= 0) {
                synths.push(tag('Pad-like envelope', 0.74));
            } else if (end - start > 0.19 && even + odd > 0.24) {
                synths.push(tag('Lead-like tone', 0.7));
            }
            if (note.harmonicFrames >= 10 && note.fundamental / note.harmonicFrames > 170) {
                if (even + odd < 0.19) waveforms.push(tag('Sine-like spectrum', 0.78));
                if (odd > 0.22 && even < odd * 0.35) waveforms.push(tag('Odd-harmonic / square-like spectrum', 0.69));
                if (odd > 0.23 && even > 0.38 && even < odd * 3.2) waveforms.push(tag('Even + odd / saw-like spectrum', 0.66));
            }
        }
    }
    for (let i = 0; i + 5 < leads.length; i++) {
        const phrase = leads.slice(i, i + 6);
        const [a, b, c, d, e, f] = phrase;
        const spacing = (f.start - a.start) / 5;
        if (spacing < 0.08 || spacing > 0.62 || new Set(phrase.map(note => note.midi % 12)).size !== 3) continue;
        if (a.midi % 12 !== d.midi % 12 || b.midi % 12 !== e.midi % 12 || c.midi % 12 !== f.midi % 12) continue;
        const timingError = Math.max(...phrase.map((note, j) => Math.abs(note.start - a.start - j * spacing))) / spacing;
        if (timingError >= 0.22) continue;
        const pitchConfidence = phrase.reduce((sum, note) => sum + note.confidence, 0) / phrase.length;
        synths.push({ label: 'Arpeggiated pattern', start: a.start, end: f.end, confidence: pitchConfidence * (0.9 - timingError) });
        i += 5;
    }
    const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)] ?? null;
    return { synths, waveforms, attack: median(attacks), release: median(releases) };
}

export function analyze(channels: Float32Array[], rate: number, progress: Progress): Analysis {
    const length = channels[0].length;
    const duration = length / rate;
    const frames = Math.ceil(length / hopSize);
    const step = hopSize / rate;
    const fft = new FFT(fftSize);
    const window = hann(fftSize);
    const binHz = rate / fftSize;
    const half = fftSize / 2;
    const magnitude = new Float32Array(half + 1);
    const averagePower = new Float64Array(half + 1);
    const previous = new Float32Array(half + 1);
    const onset = new Float32Array(frames);
    const lowFlux = new Float32Array(frames);
    const highFlux = new Float32Array(frames);
    const columns = Math.min(700, frames);
    const image = new Float32Array(columns * spectrumRows).fill(-90);
    const bands = Array.from({ length: spectrumRows }, (_, row) => {
        const frequency = (at: number) => minHz * Math.pow(maxHz / minHz, at / spectrumRows);
        const first = clamp(Math.floor(frequency(row) / binHz), 1, half);
        return { first, last: clamp(Math.ceil(frequency(row + 1) / binHz), first, half), frequency: frequency(row + 0.5) };
    });
    const chordChroma = new Float32Array(frames * 12);
    const globalChroma = new Float64Array(12);
    const measured: MeasuredNote[] = [];
    let bass: MeasuredNote | undefined, lead: MeasuredNote | undefined;
    let energy = 0, peak = 0, clipped = 0;
    let narrowPower = 0, tonalTotal = 0;
    for (const channel of channels) {
        let run = 0;
        for (let i = 0; i < length; i++) {
            const value = channel[i];
            const amplitude = Math.abs(value);
            peak = Math.max(peak, amplitude);
            energy += value * value;
            run = amplitude >= 0.998 ? run + 1 : 0;
            if (run === 3) clipped++;
        }
    }

    const [left, right] = analysisChannels(channels);
    const lowBin = Math.round(160 / binHz);
    const highBin = Math.round(3500 / binHz);
    for (let i = 0; i < frames; i++) {
        if (i % 96 === 0) progress(i / frames * 0.88, 'Measuring rhythm, pitch and spectrum');
        const center = i * hopSize;
        const offset = center - fftSize / 2;
        for (let j = 0; j < fftSize; j++) {
            const l = left[offset + j] ?? 0;
            const r = right?.[offset + j] ?? l;
            fft.real[j] = (l + r) * 0.5 * window[j];
        }
        fft.imag.fill(0);
        fft.transform();
        let low = 0, mid = 0, high = 0, max = 0;
        for (let bin = 1; bin <= half; bin++) {
            const value = Math.sqrt(fft.real[bin] ** 2 + fft.imag[bin] ** 2) * 4 / fftSize;
            magnitude[bin] = value;
            max = Math.max(max, value);
            averagePower[bin] += value * value;
            const log = Math.log1p(value * 130);
            const flux = Math.max(0, log - previous[bin]);
            previous[bin] = log;
            if (bin <= lowBin) low += flux;
            else if (bin < highBin) mid += flux;
            else if (bin <= highBin * 3) high += flux;
        }
        lowFlux[i] = low / lowBin;
        highFlux[i] = high / (2 * highBin);
        onset[i] = 2.4 * lowFlux[i] + 1.25 * mid / (highBin - lowBin) + highFlux[i];
        const start = center / rate;
        const voiced = max > 0.001;
        bass = sustain(bass, voiced ? trackPitch(magnitude, binHz, 31, 125) : null, start, step, 'bass', measured, magnitude, binHz);
        lead = sustain(lead, voiced ? trackPitch(magnitude, binHz, 165, 1850) : null, start, step, 'lead', measured, magnitude, binHz);

        if (voiced) {
            for (let bin = Math.max(3, Math.round(48 / binHz)); bin < Math.min(half - 2, 4000 / binHz); bin++) {
                const value = magnitude[bin];
                tonalTotal += value * value;
                if (value < max * 0.037 || value <= magnitude[bin - 1] || value < magnitude[bin + 1]) continue;
                if (value < 2.2 * (magnitude[bin - 2] + magnitude[bin + 2]) / 2) continue;
                const l = Math.log(magnitude[bin - 1] + 1e-9);
                const m = Math.log(value);
                const r = Math.log(magnitude[bin + 1] + 1e-9);
                const shift = clamp(0.5 * (l - r) / Math.min(-1e-9, l - 2 * m + r), -0.5, 0.5);
                const hz = (bin + shift) * binHz;
                const midi = 69 + 12 * Math.log2(hz / 440);
                const pitch = (Math.round(midi) + 120) % 12;
                const sub = Math.round(bin / 2);
                const lower = Math.max(magnitude[sub - 1], magnitude[sub], magnitude[sub + 1]);
                const weight = value * Math.pow(hz / 160, -0.32) / (1 + 1.6 * lower / value);
                chordChroma[i * 12 + pitch] += weight;
                globalChroma[pitch] += weight;
                narrowPower += value * value;
            }
        }
        const col = Math.min(columns - 1, Math.floor(i * columns / frames));
        for (let row = 0; row < bands.length; row++) {
            const { first, last } = bands[row];
            let maximum = 0;
            for (let bin = first; bin <= last; bin++) maximum = Math.max(maximum, magnitude[bin]);
            const index = col * spectrumRows + row;
            image[index] = Math.max(image[index], db(maximum));
        }
    }
    sustain(bass, null, duration + step, step, 'bass', measured, magnitude, binHz);
    sustain(lead, null, duration + step, step, 'lead', measured, magnitude, binHz);
    const allNotes = measured.sort((a, b) => a.start - b.start);
    const notes = allNotes.map(({ midi, start, end, role, confidence }) => ({
        midi, start, end: Math.min(duration, end), role, confidence,
    })).filter(note => note.end > note.start);

    progress(0.9, 'Estimating tempo, key and chord changes');
    const { tempo, sections } = estimateTempo(onset, step, duration);
    const chordWindow = Math.max(1, Math.round((tempo ? 120 / tempo.bpm : 1.25) / step));
    const chords: Estimate[] = [];
    for (let i = 0; i < frames; i += chordWindow) {
        const chroma = new Float64Array(12);
        const end = Math.min(i + chordWindow, frames);
        for (let j = i; j < end; j++) {
            for (let pitch = 0; pitch < 12; pitch++) chroma[pitch] += chordChroma[j * 12 + pitch];
        }
        const chord = estimateChord(chroma, i * step, Math.min(end * step, duration));
        if (chord) chords.push(chord);
    }
    const percussion: Estimate[] = [];
    const averages = [0, 0];
    const lastHit = [-Infinity, -Infinity];
    const measures = [lowFlux, highFlux];
    const noiseFloors = measures.map(flux => {
        let peak = 0;
        for (const value of flux) peak = Math.max(peak, value);
        return Math.max(0.001, peak * 0.09);
    });
    for (let i = 1; i < frames - 1; i++) {
        for (const [j, flux] of measures.entries()) {
            averages[j] += (flux[i] - averages[j]) * 0.035;
            const ratio = flux[i] / (averages[j] + noiseFloors[j]);
            if (ratio < 2.35 || flux[i] < flux[i - 1] || flux[i] <= flux[i + 1] || (i - lastHit[j]) * step < 0.085) continue;
            const start = i * step;
            percussion.push({
                label: j === 0 ? 'Low percussive transient' : 'Bright percussive transient',
                start, end: Math.min(start + step, duration), confidence: Math.min(0.82, 0.42 + ratio * 0.06),
            });
            lastHit[j] = i;
        }
    }
    const descriptions = describeNotes(allNotes, step);
    let power = 0, weighted = 0, cumulative = 0, rolloff: number | null = null;
    for (let i = 1; i <= half; i++) {
        power += averagePower[i];
        weighted += averagePower[i] * i * binHz;
    }
    for (let i = 1; power > 0 && i <= half; i++) {
        cumulative += averagePower[i];
        if (cumulative < power * 0.85) continue;
        rolloff = Math.round(i * binHz);
        break;
    }
    return {
        version: 1, duration, sampleRate: rate, channels: channels.length, tempo, tempoSections: sections,
        key: estimateKey(globalChroma, duration), chords: mergeEstimates(chords),
        percussion, instruments: [], synths: descriptions.synths, waveforms: descriptions.waveforms, notes,
        transcription: 'spectral pitch tracking',
        spectrum: {
            frequencies: bands.map(band => band.frequency),
            power: bands.map(({ first, last }) => {
                let max = 0;
                for (let bin = first; bin <= last; bin++) max = Math.max(max, averagePower[bin]);
                return Math.max(-90, Math.round(db(Math.sqrt(max / frames))));
            }),
        },
        spectrogram: { columns, rows: spectrumRows, minHz, maxHz, db: Array.from(image, Math.round) },
        signal: {
            peakDbfs: peak > 0 ? db(peak) : null,
            rmsDbfs: energy > 0 ? db(Math.sqrt(energy / (length * channels.length))) : null,
            spectralCentroidHz: power > 0 ? Math.round(weighted / power) : null,
            spectralRolloff85Hz: rolloff,
            harmonicFraction: tonalTotal > 0 ? clamp(narrowPower / tonalTotal, 0, 1) : null,
            nearFullScaleRuns: clipped,
            medianAttackSeconds: descriptions.attack,
            medianReleaseSeconds: descriptions.release,
        },
    };
}
