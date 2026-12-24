import { Tensor } from 'onnxruntime-web/wasm';
import { createSession, modelUrls } from './model-runtime';
import { monoResample } from './signal';
import { rankNotes } from './music';
import type { Estimate, Note, Progress } from './types';

export async function transcribe(channels: Float32Array[], rate: number, progress: Progress) {
    progress(null, 'Loading Spotify Basic Pitch');
    const session = await createSession(modelUrls.pitch);
    try {
        const sampleRate = 22050;
        const samples = monoResample(channels, rate, sampleRate);
        const size = 43844, overlap = 15, pitches = 88;
        const stride = size - 2 * overlap * 256;
        const input = new Float32Array(size);
        const active: ({ start: number; frames: number; sum: number; gap: number } | undefined)[] = new Array(pitches);
        const notes: Note[] = [];
        const duration = channels[0].length / rate;
        const noteOutput = 'StatefulPartitionedCall:1';
        const onsetOutput = 'StatefulPartitionedCall:2';

        const close = (pitch: number, end: number) => {
            const state = active[pitch];
            if (!state) return;
            if (state.frames >= 7 && end - state.start >= 0.075) {
                notes.push({ midi: pitch + 21, start: state.start, end: Math.min(end, duration), confidence: state.sum / state.frames, role: 'other' });
            }
            active[pitch] = undefined;
        };

        for (let offset = 0; offset < samples.length; offset += stride) {
            progress(offset / samples.length, 'Transcribing polyphonic notes');
            input.fill(0);
            const start = offset - overlap * 256;
            const sourceStart = Math.max(start, 0);
            input.set(samples.subarray(sourceStart, Math.min(start + size, samples.length)), sourceStart - start);
            const tensor = new Tensor('float32', input, [1, size, 1]);
            const outputs = await session.run({ [session.inputNames[0]]: tensor }, [noteOutput, onsetOutput]);
            tensor.dispose();
            const activations = outputs[noteOutput].data as Float32Array;
            const onsets = outputs[onsetOutput].data as Float32Array;
            const frames = outputs[noteOutput].dims[1] - overlap * 2;
            for (let frame = 0; frame < frames; frame++) {
                const time = (offset + frame * stride / frames) / sampleRate;
                if (time >= duration) break;
                const base = (frame + overlap) * pitches;
                for (let pitch = 0; pitch < pitches; pitch++) {
                    const value = activations[base + pitch];
                    const attack = onsets[base + pitch];
                    let state = active[pitch];
                    const before = onsets[base + pitch - pitches];
                    const after = onsets[base + pitch + pitches];
                    const newAttack = attack > 0.51 && attack >= before && attack > after;
                    if (state && newAttack && state.frames >= 7) {
                        close(pitch, time);
                        state = undefined;
                    }
                    if (!state && ((newAttack && value >= 0.23) || value >= 0.53)) {
                        state = active[pitch] = { start: time, frames: 0, sum: 0, gap: 0 };
                    }
                    if (!state) continue;
                    if (value >= 0.29) {
                        state.gap = 0;
                        state.frames++;
                        state.sum += value;
                    } else if (++state.gap > 4) {
                        close(pitch, time - state.gap * stride / (frames * sampleRate));
                    }
                }
            }
            Object.values(outputs).forEach(output => output.dispose());
        }
        active.forEach((state, pitch) => { if (state) close(pitch, duration); });
        return rankNotes(notes.sort((a, b) => a.start - b.start || a.midi - b.midi));
    } finally {
        await session.release();
    }
}

// YAMNet AudioSet label indexes from Google's published class map (CC BY 4.0).
const instrumentClasses = [
    { label: 'Guitar / plucked strings', classes: [134, 135, 136, 138, 139, 142, 143, 144, 145, 146] },
    { label: 'Bass guitar', classes: [137] },
    { label: 'Piano / keys', classes: [147, 148, 149, 150, 151, 152, 155] },
    { label: 'Synthesizer', classes: [153] },
    { label: 'Drum kit / machine', classes: [156, 157, 158, 159] },
    { label: 'Kick / bass drum', classes: [163] },
    { label: 'Snare / rimshot', classes: [160, 161] },
    { label: 'Hi-hat / cymbals', classes: [166, 167] },
    { label: 'Mallet percussion', classes: [174, 175, 176, 177] },
    { label: 'Bowed strings', classes: [184, 185, 186, 188, 189] },
    { label: 'Brass', classes: [180, 181, 182, 183] },
    { label: 'Woodwinds', classes: [190, 191, 192, 193] },
    { label: 'Singing / rap', classes: [24, 25, 26, 27, 28, 29, 30, 31] },
];

export async function classify(channels: Float32Array[], rate: number, progress: Progress) {
    progress(null, 'Loading the YAMNet instrument classifier');
    const session = await createSession(modelUrls.instruments);
    try {
        const sampleRate = 16000, frameSize = 7680, batchFrames = 16;
        const samples = monoResample(channels, rate, sampleRate);
        const duration = channels[0].length / rate;
        const events: Estimate[] = [];
        const active = new Map<string, Estimate>();
        const frameCount = Math.max(1, 1 + Math.ceil((samples.length - 2 * frameSize) / frameSize));
        for (let index = 0; index < frameCount; index += batchFrames) {
            progress(index / frameCount, 'Classifying instruments and percussion');
            const frames = Math.min(batchFrames, frameCount - index);
            const from = index * frameSize;
            const input = samples.subarray(from, from + (frames + 1) * frameSize);
            const tensor = new Tensor('float32', input, [input.length]);
            const { output_0: output } = await session.run({ waveform: tensor }, ['output_0']);
            tensor.dispose();
            const scores = output.data as Float32Array;
            for (let frame = 0; frame < frames; frame++) {
                const time = (index + frame) * frameSize / sampleRate;
                for (const { label, classes } of instrumentClasses) {
                    const confidence = Math.max(...classes.map(i => scores[frame * 521 + i]));
                    if (confidence < 0.28) continue;
                    const last = active.get(label);
                    const end = Math.min(duration, time + 0.96);
                    if (last && time <= last.end + 1e-6) {
                        last.end = end;
                        last.confidence = Math.max(last.confidence, confidence);
                    } else {
                        const event = { label, start: time, end, confidence };
                        active.set(label, event);
                        events.push(event);
                    }
                }
            }
            output.dispose();
        }
        return events.sort((a, b) => a.start - b.start || b.confidence - a.confidence);
    } finally {
        await session.release();
    }
}
