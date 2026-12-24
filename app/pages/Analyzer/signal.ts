export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const db = (amplitude: number) => 20 * Math.log10(Math.max(amplitude, 1e-8));
export const hann = (size: number) => Float32Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / size));

export class FFT {
    readonly real: Float32Array;
    readonly imag: Float32Array;
    private readonly reverse: Uint16Array;
    private readonly cosine: Float32Array;
    private readonly sine: Float32Array;

    constructor(readonly size: number) {
        this.real = new Float32Array(size);
        this.imag = new Float32Array(size);
        this.reverse = new Uint16Array(size);
        this.cosine = new Float32Array(size / 2);
        this.sine = new Float32Array(size / 2);
        for (let i = 1; i < size; i++) {
            this.reverse[i] = (this.reverse[i >> 1] >> 1) | ((i & 1) * (size >> 1));
        }
        for (let i = 0; i < size / 2; i++) {
            this.cosine[i] = Math.cos(2 * Math.PI * i / size);
            this.sine[i] = Math.sin(2 * Math.PI * i / size);
        }
    }

    transform(inverse = false) {
        const { size, real, imag, reverse, cosine, sine } = this;
        for (let i = 0; i < size; i++) {
            const j = reverse[i];
            if (i >= j) continue;
            const re = real[i];
            const im = imag[i];
            real[i] = real[j];
            imag[i] = imag[j];
            real[j] = re;
            imag[j] = im;
        }
        for (let span = 2; span <= size; span *= 2) {
            const half = span / 2;
            const step = size / span;
            for (let base = 0; base < size; base += span) {
                for (let j = 0; j < half; j++) {
                    const a = base + j;
                    const b = a + half;
                    const wr = cosine[j * step];
                    const wi = (inverse ? 1 : -1) * sine[j * step];
                    const r = wr * real[b] - wi * imag[b];
                    const q = wr * imag[b] + wi * real[b];
                    real[b] = real[a] - r;
                    imag[b] = imag[a] - q;
                    real[a] += r;
                    imag[a] += q;
                }
            }
        }
        if (inverse) {
            for (let i = 0; i < size; i++) {
                real[i] /= size;
                imag[i] /= size;
            }
        }
    }

    windowed(samples: Float32Array, start: number, window: Float32Array) {
        for (let i = 0; i < this.size; i++) this.real[i] = (samples[start + i] ?? 0) * window[i];
        this.imag.fill(0);
        this.transform();
    }
}

export function analysisChannels(channels: Float32Array[]) {
    const [left, right] = channels;
    if (!right) return channels;
    let midPower = 0, leftPower = 0, rightPower = 0;
    // Sample short groups across the track to identify destructive mono cancellation.
    for (let start = 0; start < left.length; start += 1997) {
        for (let i = start; i < Math.min(start + 16, left.length); i++) {
            midPower += (left[i] + right[i]) ** 2;
            leftPower += left[i] ** 2;
            rightPower += right[i] ** 2;
        }
    }
    if (midPower < (leftPower + rightPower) * 0.18) return [leftPower >= rightPower ? left : right];
    return channels;
}

export function monoResample(channels: Float32Array[], rate: number, target: number) {
    const ratio = rate / target;
    const length = Math.floor(channels[0].length / ratio);
    const out = new Float32Array(length);
    // Windowed-sinc low-pass before decimation. Phases repeat for integer rates.
    const phases = 160;
    const radius = 16;
    const weights = new Float32Array(phases * radius * 2);
    const cutoff = Math.min(1, target / rate) * 0.94;
    for (let p = 0; p < phases; p++) {
        let sum = 0;
        for (let tap = 0; tap < radius * 2; tap++) {
            const x = tap - radius + 1 - p / phases;
            const sinc = x === 0 ? cutoff : Math.sin(Math.PI * x * cutoff) / (Math.PI * x);
            const w = Math.abs(x) < radius ? (0.5 + 0.5 * Math.cos(Math.PI * x / radius)) * sinc : 0;
            weights[p * radius * 2 + tap] = w;
            sum += w;
        }
        for (let tap = 0; tap < radius * 2; tap++) weights[p * radius * 2 + tap] /= sum;
    }
    const [left, right] = analysisChannels(channels);
    for (let i = 0; i < length; i++) {
        const position = i * ratio;
        const index = Math.floor(position);
        const phase = Math.floor((position - index) * phases);
        const base = phase * radius * 2;
        let sample = 0;
        for (let tap = 0; tap < radius * 2; tap++) {
            const at = index + tap - radius + 1;
            const leftValue = left[at] ?? 0;
            const value = right ? (leftValue + (right[at] ?? 0)) * 0.5 : leftValue;
            sample += value * weights[base + tap];
        }
        out[i] = sample;
    }
    return out;
}

export function waveform(channels: Float32Array[]) {
    const length = channels[0].length;
    const bars = Math.min(1400, length);
    const peaks = new Float32Array(bars * 2);
    for (const channel of channels) {
        for (let bar = 0; bar < bars; bar++) {
            const start = Math.floor(bar * length / bars);
            const end = Math.floor((bar + 1) * length / bars);
            let low = peaks[bar * 2];
            let high = peaks[bar * 2 + 1];
            for (let i = start; i < end; i++) {
                low = Math.min(low, channel[i]);
                high = Math.max(high, channel[i]);
            }
            peaks[bar * 2] = low;
            peaks[bar * 2 + 1] = high;
        }
    }
    return peaks;
}
