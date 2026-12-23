export const damp = (current: number, target: number, rate: number, delta: number) =>
    target + (current - target) * Math.exp(-rate * delta);

type Band = { first: number; last: number; start: number; end: number };

function makeBand(low: number, high: number, binWidth: number): Band {
    const start = low / binWidth;
    const end = high / binWidth;
    return { first: Math.floor(start), last: Math.ceil(end) - 1, start, end };
}

function bandLevel(data: Uint8Array, band: Band) {
    // Weight fractional bins so narrow bass bands don't jump at bin boundaries.
    let power = 0;
    for (let bin = band.first; bin <= band.last; bin++) {
        const weight = Math.min(band.end, bin + 1) - Math.max(band.start, bin);
        power += (data[bin] / 255) ** 2 * weight;
    }
    return Math.sqrt(power / (band.end - band.start));
}

export class AudioBands {
    private readonly bins: Uint8Array<ArrayBuffer>;
    private readonly ranges: Band[];
    private readonly levels = new Float32Array(3);
    readonly spectrum = new Float32Array(72);
    bass = 0;
    mid = 0;
    treble = 0;
    beat = 0;
    private bassAverage = 0;

    constructor(private readonly analyser: AnalyserNode) {
        this.bins = new Uint8Array(analyser.frequencyBinCount);
        const nyquist = analyser.context.sampleRate / 2;
        const binWidth = analyser.context.sampleRate / analyser.fftSize;
        const top = Math.min(16000, nyquist);
        const edges = Array.from({ length: this.spectrum.length + 1 }, (_, i) =>
            40 * (top / 40) ** (i / this.spectrum.length)
        );
        this.ranges = [
            makeBand(40, 220, binWidth),
            makeBand(220, 2200, binWidth),
            makeBand(2200, Math.min(9000, nyquist), binWidth),
            ...edges.slice(1).map((end, i) => makeBand(edges[i], end, binWidth)),
        ];
    }

    update(playing: boolean, readSpectrum: boolean, delta: number) {
        if (playing) this.analyser.getByteFrequencyData(this.bins);
        for (let i = 0; i < this.levels.length; i++) {
            const target = playing ? bandLevel(this.bins, this.ranges[i]) : 0;
            const current = this.levels[i];
            this.levels[i] = damp(current, target, target > current ? 22 : 6, delta);
        }
        [this.bass, this.mid, this.treble] = this.levels;

        this.bassAverage = damp(this.bassAverage, this.bass, 3.2, delta);
        const onset = playing ? Math.min(1, Math.max(0, this.bass - this.bassAverage - 0.045) * 4) : 0;
        this.beat = damp(this.beat, onset, onset > this.beat ? 28 : 9, delta);

        if (readSpectrum) {
            for (let i = 0; i < this.spectrum.length; i++) {
                this.spectrum[i] = playing ? bandLevel(this.bins, this.ranges[i + 3]) : 0;
            }
        }
    }

    reset() {
        this.spectrum.fill(0);
        this.levels.fill(0);
        this.bass = this.mid = this.treble = this.beat = this.bassAverage = 0;
    }
}
