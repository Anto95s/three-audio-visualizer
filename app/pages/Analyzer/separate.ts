import { Tensor } from 'onnxruntime-web/wasm';
import { encodeWav } from './export';
import { createSession, modelUrls } from './model-runtime';
import { FFT, hann, waveform } from './signal';
import type { Progress, SeparatedStem, Stem } from './types';

const fftSize = 4096;
const hop = 1024;
const bins = 1024;
const modelFrames = 512;
const margin = 32;
const validFrames = modelFrames - 2 * margin;

export async function separate(channels: Float32Array[], rate: number, progress: Progress): Promise<Record<Stem, SeparatedStem>> {
    if (rate !== 44100) throw new Error('Vocal separation requires audio decoded at 44.1 kHz.');
    progress(null, 'Loading the Spleeter vocal model');
    const vocalModel = await createSession(modelUrls.vocals);
    try {
        progress(null, 'Loading the Spleeter accompaniment model');
        const backingModel = await createSession(modelUrls.accompaniment);
        try {
            const fft = new FFT(fftSize);
            const window = hann(fftSize);
            const length = channels[0].length;
            const frames = Math.ceil(length / hop) + 3;
            const vocals = channels.map(() => new Float32Array(length));
            const input = new Float32Array(2 * modelFrames * bins);
            for (let frameOffset = 0; frameOffset < frames; frameOffset += validFrames) {
                progress(frameOffset / frames * 0.94, 'Separating vocals and accompaniment');
                for (let channel = 0; channel < channels.length; channel++) {
                    for (let frame = 0; frame < modelFrames; frame++) {
                        const start = (frameOffset + frame - margin - 3) * hop;
                        fft.windowed(channels[channel], start, window);
                        const at = (channel * modelFrames + frame) * bins;
                        for (let bin = 0; bin < bins; bin++) {
                            input[at + bin] = Math.sqrt(fft.real[bin] ** 2 + fft.imag[bin] ** 2);
                        }
                    }
                }
                if (channels.length === 1) input.copyWithin(modelFrames * bins, 0, modelFrames * bins);
                const tensor = new Tensor('float32', input, [2, 1, modelFrames, bins]);
                const { y: voiceOutput } = await vocalModel.run({ x: tensor });
                const { y: backingOutput } = await backingModel.run({ x: tensor });
                tensor.dispose();
                const voice = voiceOutput.data as Float32Array;
                const backing = backingOutput.data as Float32Array;
                const count = Math.min(frames - frameOffset, validFrames);
                for (let channel = 0; channel < channels.length; channel++) {
                    for (let frame = margin; frame < margin + count; frame++) {
                        const start = (frameOffset + frame - margin - 3) * hop;
                        fft.windowed(channels[channel], start, window);
                        const at = (channel * modelFrames + frame) * bins;
                        for (let bin = 0; bin < bins; bin++) {
                            const v = voice[at + bin] ** 2;
                            const b = backing[at + bin] ** 2;
                            const mask = v / (v + b + 1e-10);
                            fft.real[bin] *= mask;
                            fft.imag[bin] *= mask;
                            if (bin === 0) continue;
                            fft.real[fftSize - bin] = fft.real[bin];
                            fft.imag[fftSize - bin] = -fft.imag[bin];
                        }
                        fft.real.fill(0, bins, fftSize - bins + 1);
                        fft.imag.fill(0, bins, fftSize - bins + 1);
                        fft.transform(true);
                        const first = Math.max(0, -start);
                        const last = Math.min(fftSize, length - start);
                        for (let i = first; i < last; i++) {
                            // Four shifted squared periodic Hann windows sum to 1.5.
                            vocals[channel][start + i] += fft.real[i] * window[i] / 1.5;
                        }
                    }
                }
                voiceOutput.dispose();
                backingOutput.dispose();
            }

            progress(0.96, 'Encoding both WAV stems');
            let maxLevel = 1;
            for (let channel = 0; channel < channels.length; channel++) {
                const original = channels[channel];
                const voice = vocals[channel];
                for (let i = 0; i < length; i++) {
                    if (!Number.isFinite(voice[i])) throw new Error('The model produced invalid audio on this device.');
                    original[i] -= voice[i];
                    maxLevel = Math.max(maxLevel, Math.abs(original[i]), Math.abs(voice[i]));
                }
            }
            if (maxLevel > 1) {
                for (const channel of [...channels, ...vocals]) {
                    for (let i = 0; i < length; i++) channel[i] /= maxLevel;
                }
            }
            return {
                instrumental: { wav: encodeWav(channels, rate), peaks: waveform(channels) },
                vocals: { wav: encodeWav(vocals, rate), peaks: waveform(vocals) },
            };
        } finally {
            await backingModel.release();
        }
    } finally {
        await vocalModel.release();
    }
}
