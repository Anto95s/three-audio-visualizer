import { clamp } from './signal';
import { pitchNames, type Estimate, type Note, type Tempo } from './types';

const scales = [
    { mode: 'major', steps: [0, 2, 4, 5, 7, 9, 11], weights: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88] },
    { mode: 'minor', steps: [0, 2, 3, 5, 7, 8, 10], weights: [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17] },
];

export function estimateKey(chroma: Float64Array, duration: number) {
    const average = chroma.reduce((a, b) => a + b, 0) / 12;
    const spread = Math.hypot(...chroma.map(value => value - average));
    // With fewer than three prominent pitch classes, the mode is underdetermined.
    if (!spread || chroma.filter(value => value > Math.max(...chroma) * 0.19).length < 3) return null;
    const candidates = scales.flatMap(({ mode, weights, steps }) => {
        const profileMean = weights.reduce((a, b) => a + b, 0) / 12;
        const profileNorm = Math.hypot(...weights.map(value => value - profileMean));
        return pitchNames.map((name, root) => ({
            label: `${name} ${mode}`,
            scale: steps.map(step => pitchNames[(root + step) % 12]),
            score: weights.reduce((sum, weight, i) => sum + (weight - profileMean) * (chroma[(root + i) % 12] - average), 0) / (spread * profileNorm),
        }));
    }).sort((a, b) => b.score - a.score);
    const [best, next] = candidates;
    if (best.score < 0.4) return null;
    return {
        label: best.label, scale: best.scale, start: 0, end: duration,
        confidence: clamp(0.65 * best.score + 1.15 * (best.score - next.score), 0, 1),
    };
}

export function estimateChord(chroma: Float64Array, start: number, end: number): Estimate | null {
    const total = chroma.reduce((a, b) => a + b, 0);
    if (!total) return null;
    let best = { label: '', score: 0, support: 0 };
    let next = 0;
    for (let root = 0; root < 12; root++) {
        for (const [third, suffix] of [[4, ''], [3, 'm'], [3, 'dim'], [4, 'aug']] as const) {
            const fifth = suffix === 'dim' ? 6 : suffix === 'aug' ? 8 : 7;
            const values = [chroma[root], chroma[(root + third) % 12], chroma[(root + fifth) % 12]];
            const support = Math.min(...values) / total;
            const score = (values[0] + values[1] + values[2]) / total + 0.25 * support + 0.08 * values[0] / total;
            if (score > best.score) {
                next = best.score;
                best = { label: pitchNames[root] + suffix, score, support };
            } else {
                next = Math.max(next, score);
            }
        }
    }
    const margin = best.score - next;
    if (best.support < 0.08 || best.score < 0.59 || margin < 0.028) return null;
    return { label: best.label, start, end, confidence: clamp(0.72 * best.score + margin, 0, 1) };
}

export function mergeEstimates(events: Estimate[]) {
    const merged: Estimate[] = [];
    for (const event of events) {
        const last = merged.at(-1);
        if (last?.label === event.label && event.start - last.end < 0.01) {
            const oldWeight = last.end - last.start;
            const newWeight = event.end - event.start;
            last.confidence = (last.confidence * oldWeight + event.confidence * newWeight) / (oldWeight + newWeight || 1);
            last.end = event.end;
        } else {
            merged.push({ ...event });
        }
    }
    return merged;
}

function tempoFor(onset: Float32Array, hop: number, first: number, end: number): Tempo | null {
    if ((end - first) * hop < 3.5) return null;
    const minLag = Math.ceil(60 / (190 * hop));
    const maxLag = Math.floor(60 / (65 * hop));
    const correlation = new Float64Array(maxLag + 2);
    let peaks = 0;
    for (let i = first + 1; i < end - 1; i++) {
        if (onset[i] > 0.12 && onset[i] > onset[i - 1] && onset[i] >= onset[i + 1]) peaks++;
    }
    if (peaks < 5) return null;
    for (let lag = Math.floor(minLag / 2); lag <= maxLag + 1; lag++) {
        let product = 0, from = 0, to = 0;
        for (let i = first + lag; i < end; i++) {
            const a = onset[i], b = onset[i - lag];
            product += a * b;
            from += a * a;
            to += b * b;
        }
        correlation[lag] = from && to ? product / Math.sqrt(from * to) : 0;
    }
    let best = 0, winningScore = 0;
    for (let lag = minLag; lag <= maxLag; lag++) {
        const value = correlation[lag];
        if (value < correlation[lag - 1] || value < correlation[lag + 1]) continue;
        const bpm = 60 / (lag * hop);
        const prior = 0.86 + 0.14 * Math.exp(-Math.pow(Math.log2(bpm / 127) / 0.43, 2));
        const score = value * prior - 0.12 * correlation[Math.round(lag / 2)];
        if (score > winningScore) {
            best = lag;
            winningScore = score;
        }
    }
    if (!best || winningScore < 0.22) return null;
    const middle = correlation[best];
    const left = correlation[best - 1];
    const right = correlation[best + 1];
    const delta = left + right - 2 * middle;
    const offset = delta < 0 ? clamp(0.5 * (left - right) / delta, -0.5, 0.5) : 0;
    return {
        bpm: Math.round(600 / ((best + offset) * hop)) / 10,
        confidence: clamp(winningScore, 0, 1),
        start: first * hop,
        end: end * hop,
    };
}

export function estimateTempo(onset: Float32Array, hop: number, duration: number) {
    // Smooth by one frame, then gate diffuse flux against a moving baseline.
    const normalized = new Float32Array(onset.length);
    let peak = 0;
    for (const value of onset) peak = Math.max(peak, value);
    const floor = Math.max(1e-5, peak * 0.025);
    let average = 0;
    for (let i = 0; i < onset.length; i++) {
        const current = (onset[i] * 2 + (onset[i - 1] ?? 0) + (onset[i + 1] ?? 0)) / 4;
        average += (current - average) * 0.06;
        normalized[i] = Math.max(0, current / (average + floor) - 1.25);
    }
    const tempo = tempoFor(normalized, hop, 0, onset.length);
    if (tempo) tempo.end = duration;
    const sections: Tempo[] = [];
    const size = Math.round(12 / hop);
    if (onset.length >= size * 1.5) {
        for (let i = 0; i < normalized.length; i += size) {
            const local = tempoFor(normalized, hop, i, Math.min(i + size, normalized.length));
            if (!local || local.confidence < 0.3) continue;
            local.end = Math.min(local.end, duration);
            const last = sections.at(-1);
            if (last && local.start - last.end < hop && Math.abs(last.bpm - local.bpm) < 3) {
                last.end = local.end;
                last.confidence = Math.min(last.confidence, local.confidence);
            } else {
                sections.push(local);
            }
        }
    }
    return { tempo, sections };
}

export function rankNotes(notes: Note[]) {
    // A pitched part is a register estimate. Dense higher notes are left unassigned.
    const candidates = notes.filter(note => note.midi >= 55);
    const byMidpoint = [...candidates].sort((a, b) => a.start + a.end - b.start - b.end);
    const active = new Set<Note>();
    let next = 0;
    for (const note of byMidpoint) {
        const midpoint = (note.start + note.end) / 2;
        while (next < candidates.length && candidates[next].start < midpoint) active.add(candidates[next++]);
        let neighbors = 0;
        let higher = false;
        for (const overlap of active) {
            if (overlap.end <= midpoint) active.delete(overlap);
            else if (overlap !== note) {
                neighbors++;
                higher ||= overlap.midi > note.midi && overlap.confidence >= note.confidence * 0.7;
            }
        }
        if (!higher && neighbors < 3) note.role = 'lead';
    }
    for (const note of notes) if (note.midi <= 47) note.role = 'bass';
    return notes;
}
