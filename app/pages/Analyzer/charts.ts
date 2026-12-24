import { clamp } from './signal';
import { noteName, type Analysis, type Note, type Peaks } from './types';

export function clock(seconds: number, precision = false) {
    if (!Number.isFinite(seconds)) return '0:00';
    const value = Math.max(0, seconds);
    const minutes = Math.floor(value / 60);
    const remainder = value % 60;
    const formatted = precision ? (Math.floor(remainder * 10) / 10).toFixed(1).padStart(4, '0') : String(Math.floor(remainder)).padStart(2, '0');
    return `${minutes}:${formatted}`;
}

function canvasContext(canvas: HTMLCanvasElement) {
    const { width, height } = canvas.getBoundingClientRect();
    const context = canvas.getContext('2d');
    if (!width || !height || !context) return null;
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.scale(dpr, dpr);
    return { context, width, height };
}

export function paintWaveform(canvas: HTMLCanvasElement, peaks?: Peaks) {
    const stage = canvasContext(canvas);
    if (!stage) return;
    const { context: ctx, width, height } = stage;
    const mid = height * 0.5;
    ctx.strokeStyle = '#ae9ac52c';
    ctx.beginPath();
    ctx.moveTo(0, mid);
    ctx.lineTo(width, mid);
    ctx.stroke();
    if (!peaks) return;
    const bars = Math.min(peaks.length / 2, Math.floor(width / 3));
    const space = width / bars;
    const gradient = ctx.createLinearGradient(0, 0, width, 0);
    gradient.addColorStop(0, '#a995ed');
    gradient.addColorStop(0.6, '#d3b8ff');
    gradient.addColorStop(1, '#e8a4c5');
    ctx.fillStyle = gradient;
    for (let bar = 0; bar < bars; bar++) {
        const first = Math.floor(bar * peaks.length / (2 * bars));
        const last = Math.floor((bar + 1) * peaks.length / (2 * bars));
        let low = 0, high = 0;
        for (let i = first; i < last; i++) {
            low = Math.min(low, peaks[i * 2]);
            high = Math.max(high, peaks[i * 2 + 1]);
        }
        ctx.fillRect(bar * space, mid - high * mid * 0.88, Math.max(1, space - 1), Math.max(1, (high - low) * mid * 0.88));
    }
}

export function paintSpectrogram(canvas: HTMLCanvasElement, spectrogram: Analysis['spectrogram']) {
    const stage = canvasContext(canvas);
    if (!stage) return;
    const raster = document.createElement('canvas');
    const { columns, rows, db } = spectrogram;
    raster.width = columns;
    raster.height = rows;
    const pixels = raster.getContext('2d')!;
    const image = pixels.createImageData(columns, rows);
    for (let x = 0; x < columns; x++) {
        for (let y = 0; y < rows; y++) {
            const t = clamp((db[x * rows + (rows - 1 - y)] + 80) / 67, 0, 1);
            const i = (y * columns + x) * 4;
            image.data[i] = 18 + 236 * t ** 1.65;
            image.data[i + 1] = 15 + 164 * t ** 2.3;
            image.data[i + 2] = 31 + 204 * t ** 0.95;
            image.data[i + 3] = 255;
        }
    }
    pixels.putImageData(image, 0, 0);
    stage.context.drawImage(raster, 0, 0, stage.width, stage.height);
}

export function paintSpectrum(canvas: HTMLCanvasElement, { power }: Analysis['spectrum']) {
    const stage = canvasContext(canvas);
    if (!stage) return;
    const { context: ctx, width, height } = stage;
    const plotHeight = height - 19;
    const left = 37;
    const right = width - 8;
    const plotWidth = right - left;
    if (plotWidth < 10) return;
    ctx.font = '10px system-ui';
    for (const ticks of [0, -30, -60, -90]) {
        const y = 8 - ticks / 90 * (plotHeight - 8);
        ctx.strokeStyle = '#ffffff19';
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillStyle = '#b7abc9';
        ctx.fillText(String(ticks), 7, y + 3);
    }
    const plotY = (value: number) => 8 - clamp(value, -90, 0) / 90 * (plotHeight - 8);
    const plotX = (i: number) => left + i / (power.length - 1) * plotWidth;
    ctx.beginPath();
    ctx.moveTo(left, plotHeight);
    for (let i = 0; i < power.length; i++) ctx.lineTo(plotX(i), plotY(power[i]));
    ctx.lineTo(right, plotHeight);
    const fill = ctx.createLinearGradient(0, 5, 0, plotHeight);
    fill.addColorStop(0, '#b8a6f36b');
    fill.addColorStop(1, '#b8a6f309');
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.beginPath();
    for (let i = 0; i < power.length; i++) ctx.lineTo(plotX(i), plotY(power[i]));
    ctx.strokeStyle = '#d6bcff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#b7abc9';
    for (const [label, hz] of [['40', 40], ['100', 100], ['500', 500], ['2k', 2000], ['10k Hz', 10000]] as const) {
        const x = left + Math.log(hz / 25) / Math.log(16000 / 25) * plotWidth;
        if (width < 265 && (hz === 100 || hz === 2000)) continue;
        ctx.fillText(label, Math.min(x - 5, right - ctx.measureText(label).width), height - 4);
    }
}

export const pianoInset = 36;
const accidental = new Set([1, 3, 6, 8, 10]);

export interface RollView {
    low: number;
    high: number;
    start: number;
    end: number;
    notes: Note[];
}

export function rollView(notes: Note[], start: number, end: number): RollView {
    const visible = notes.filter(note => note.end > start && note.start < end);
    let low = 59, high = 72;
    if (visible.length) {
        low = 127;
        high = 0;
        for (const note of visible) {
            low = Math.min(low, note.midi);
            high = Math.max(high, note.midi);
        }
        low = Math.max(0, low - 2);
        high = Math.min(127, Math.max(low + 11, high + 2));
    }
    return { start, end, low, high, notes: visible };
}

export function paintRoll(canvas: HTMLCanvasElement, view: RollView, selected?: Note) {
    const stage = canvasContext(canvas);
    if (!stage) return;
    const { context: ctx, width, height } = stage;
    const { low, high, start, end, notes } = view;
    const rowHeight = height / (high - low + 1);
    const chartWidth = Math.max(1, width - pianoInset);
    const x = (time: number) => pianoInset + (time - start) / (end - start || 1) * chartWidth;
    for (let midi = high; midi >= low; midi--) {
        const y = (high - midi) * rowHeight;
        const dark = accidental.has(midi % 12);
        ctx.fillStyle = dark ? '#14101d' : '#1c1729';
        ctx.fillRect(pianoInset, y, chartWidth, rowHeight - 0.5);
        ctx.fillStyle = dark ? '#3d334f' : '#574967';
        ctx.fillRect(0, y, pianoInset - 1, rowHeight - 0.5);
        if (midi % 12 === 0 && rowHeight >= 5) {
            ctx.fillStyle = '#e0d7ee';
            ctx.font = `${Math.min(11, Math.max(7, rowHeight - 1))}px system-ui`;
            ctx.fillText(noteName(midi), 7, y + Math.max(6, Math.min(rowHeight - 1, 12)));
        }
    }
    const tick = end - start > 100 ? 30 : end - start > 22 ? 5 : end - start > 5 ? 2 : 1;
    ctx.strokeStyle = '#ffffff1a';
    ctx.beginPath();
    for (let time = Math.ceil(start / tick) * tick; time < end; time += tick) {
        const position = x(time);
        ctx.moveTo(position, 0);
        ctx.lineTo(position, height);
    }
    ctx.stroke();
    for (const note of notes) {
        const a = x(Math.max(start, note.start));
        const b = x(Math.min(end, note.end));
        const y = (high - note.midi) * rowHeight;
        ctx.fillStyle = note === selected ? '#fff1fa' : note.role === 'bass' ? '#e5a0ca' : note.role === 'lead' ? '#c1a8ff' : '#8174bd';
        ctx.fillRect(a, y + 0.5, Math.max(2, Math.min(chartWidth + pianoInset - a, b - a)), Math.max(1, rowHeight - 1));
    }
}
