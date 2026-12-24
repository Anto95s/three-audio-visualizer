import { clamp } from './signal';
import type { Note } from './types';

export function encodeWav(channels: Float32Array[], rate: number) {
    const frames = channels[0].length;
    const blockAlign = channels.length * 2;
    const bytes = frames * blockAlign;
    const buffer = new ArrayBuffer(44 + bytes);
    const view = new DataView(buffer);
    const ascii = (offset: number, value: string) => {
        for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i));
    };
    ascii(0, 'RIFF');
    view.setUint32(4, bytes + 36, true);
    ascii(8, 'WAVEfmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, channels.length, true);
    view.setUint32(24, rate, true);
    view.setUint32(28, rate * blockAlign, true);
    view.setUint16(32, blockAlign, true);
    view.setUint16(34, 16, true);
    ascii(36, 'data');
    view.setUint32(40, bytes, true);
    let offset = 44;
    for (let frame = 0; frame < frames; frame++) {
        for (const channel of channels) {
            const sample = clamp(channel[frame], -1, 1);
            view.setInt16(offset, Math.round(sample * (sample < 0 ? 32768 : 32767)), true);
            offset += 2;
        }
    }
    return buffer;
}

function variableLength(value: number) {
    const bytes = [value & 127];
    while ((value >>= 7)) bytes.unshift((value & 127) | 128);
    return bytes;
}

export function encodeMidi(notes: Note[], bpm = 120) {
    const ppq = 480;
    const usPerBeat = Math.round(60_000_000 / bpm);
    const ticksPerSecond = ppq * 1_000_000 / usPerBeat;
    const events = notes.flatMap(note => {
        const start = Math.round(note.start * ticksPerSecond);
        const end = Math.max(start + 1, Math.round(note.end * ticksPerSecond));
        return [{ tick: start, pitch: note.midi, on: true }, { tick: end, pitch: note.midi, on: false }];
    }).sort((a, b) => a.tick - b.tick || Number(a.on) - Number(b.on));
    const track = [0, 0xff, 0x51, 3, usPerBeat >> 16, (usPerBeat >> 8) & 255, usPerBeat & 255];
    let last = 0;
    for (const event of events) {
        track.push(...variableLength(event.tick - last), event.on ? 0x90 : 0x80, event.pitch, event.on ? 80 : 0);
        last = event.tick;
    }
    track.push(0, 0xff, 0x2f, 0);
    const midi = new Uint8Array(22 + track.length);
    midi.set([77, 84, 104, 100, 0, 0, 0, 6, 0, 0, 0, 1, ppq >> 8, ppq & 255, 77, 84, 114, 107]);
    new DataView(midi.buffer).setUint32(18, track.length);
    midi.set(track, 22);
    return midi;
}
