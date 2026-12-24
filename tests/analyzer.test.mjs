import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createServer } from 'vite';

const vite = await createServer({ configFile: false, server: { middlewareMode: true, ws: false } });
after(() => vite.close());

const { analyze } = await vite.ssrLoadModule('/app/pages/Analyzer/analyze.ts');
const { encodeMidi, encodeWav } = await vite.ssrLoadModule('/app/pages/Analyzer/export.ts');
const { estimateTempo } = await vite.ssrLoadModule('/app/pages/Analyzer/music.ts');
const { FFT, hann, waveform } = await vite.ssrLoadModule('/app/pages/Analyzer/signal.ts');
const rate = 44100;

test('FFT inverse recovers a Hann-windowed signal', () => {
    const input = Float32Array.from({ length: 4096 }, (_, index) => Math.sin(index * 0.123));
    const window = hann(input.length);
    const fft = new FFT(input.length);
    fft.windowed(input, 0, window);
    fft.transform(true);
    for (let i = 0; i < input.length; i++) assert.ok(Math.abs(fft.real[i] - input[i] * window[i]) < 1e-6);
});

test('silence produces no notes, tempo, chords, transients, or key', () => {
    const audio = new Float32Array(rate);
    const result = analyze([audio, audio], rate, () => {});
    assert.equal(result.tempo, null);
    assert.equal(result.key, null);
    assert.equal(result.signal.rmsDbfs, null);
    assert.deepEqual(result.notes, []);
    assert.deepEqual(result.chords, []);
    assert.deepEqual(result.percussion, []);
    assert.ok(result.spectrogram.db.every(db => db === -90));
});

test('quick analysis locates an isolated A4 test tone', () => {
    const tone = Float32Array.from({ length: rate * 2 }, (_, index) => 0.45 * Math.sin(2 * Math.PI * 440 * index / rate));
    const result = analyze([tone], rate, () => {});
    assert.equal(result.notes.length, 1);
    assert.equal(result.notes[0].midi, 69);
    assert.ok(result.notes[0].end - result.notes[0].start > 1.9);
    assert.ok(Math.abs(result.signal.spectralCentroidHz - 440) < 3);
    assert.equal(result.key, null);
});

test('phase-inverted stereo still produces a pitch estimate', () => {
    const tone = Float32Array.from({ length: rate / 2 }, (_, index) => 0.3 * Math.sin(2 * Math.PI * 220 * index / rate));
    const result = analyze([tone, tone.map(sample => -sample)], rate, () => {});
    assert.equal(result.channels, 2);
    assert.equal(result.notes[0].midi, 57);
});

test('tempo follows gain-invariant pulses and reports changes in windows', () => {
    const hop = 0.01;
    const onset = new Float32Array(2400);
    for (let i = 30; i < 1200; i += 48) onset[i] = 0.047;
    for (let i = 1230; i < 2400; i += 40) onset[i] = 0.029;
    const { sections } = estimateTempo(onset, hop, 24);
    assert.equal(sections.length, 2);
    assert.ok(Math.abs(sections[0].bpm - 125) < 2);
    assert.ok(Math.abs(sections[1].bpm - 150) < 2);
});

test('stereo waveform preserves a peak from either channel', () => {
    const peaks = waveform([Float32Array.of(0, -0.75), Float32Array.of(0.625, 0.125)]);
    assert.deepEqual(Array.from(peaks), [0, 0.625, -0.75, 0.125]);
});

test('WAV contains the correct interleaved stereo PCM, including full scale values', () => {
    const bytes = encodeWav([Float32Array.of(1, -1), Float32Array.of(0.5, 0)], rate);
    const view = new DataView(bytes);
    assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), 'RIFF');
    assert.equal(view.getUint16(22, true), 2);
    assert.equal(view.getUint32(24, true), rate);
    assert.equal(view.getUint32(40, true), 8);
    assert.deepEqual([44, 46, 48, 50].map(i => view.getInt16(i, true)), [32767, 16384, -32768, 0]);
});

test('MIDI encodes tempo and the absolute timing of a note', () => {
    const bytes = encodeMidi([{ midi: 69, start: 0.5, end: 1.5, confidence: 0.99, role: 'lead' }]);
    assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), 'MThd');
    assert.equal(new DataView(bytes.buffer).getUint32(18), bytes.length - 22);
    assert.deepEqual(Array.from(bytes.slice(22)), [
        0, 255, 81, 3, 7, 161, 32, // 500,000 µs per beat
        131, 96, 144, 69, 80, // 480 ticks to note on
        135, 64, 128, 69, 0, // 960 ticks to note off
        0, 255, 47, 0,
    ]);
});
