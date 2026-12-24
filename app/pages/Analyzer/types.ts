export interface Estimate {
    label: string;
    confidence: number;
    start: number;
    end: number;
}

export interface Note {
    midi: number;
    start: number;
    end: number;
    confidence: number;
    role: 'bass' | 'lead' | 'other';
}

export interface Tempo {
    bpm: number;
    confidence: number;
    start: number;
    end: number;
}

export interface Spectrum {
    frequencies: number[];
    power: number[];
}

export interface Analysis {
    version: 1;
    duration: number;
    sampleRate: number;
    channels: number;
    tempo: Tempo | null;
    tempoSections: Tempo[];
    key: (Estimate & { scale: string[] }) | null;
    chords: Estimate[];
    percussion: Estimate[];
    instruments: Estimate[];
    synths: Estimate[];
    waveforms: Estimate[];
    notes: Note[];
    transcription: 'spectral pitch tracking' | 'Basic Pitch';
    spectrum: Spectrum;
    spectrogram: { columns: number; rows: number; minHz: number; maxHz: number; db: number[] };
    signal: {
        peakDbfs: number | null;
        rmsDbfs: number | null;
        spectralCentroidHz: number | null;
        spectralRolloff85Hz: number | null;
        harmonicFraction: number | null;
        nearFullScaleRuns: number;
        medianAttackSeconds: number | null;
        medianReleaseSeconds: number | null;
    };
}

export type Task = 'analyze' | 'transcribe' | 'classify' | 'separate';
export type Stem = 'instrumental' | 'vocals';
export type Peaks = Float32Array<ArrayBuffer>;
export interface SeparatedStem {
    wav: ArrayBuffer;
    peaks: Peaks;
}

export interface Request {
    task: Task;
    channels: Float32Array<ArrayBuffer>[];
    rate: number;
    makeWaveform: boolean;
}

export type Progress = (fraction: number | null, label: string) => void;

export type Reply =
    | { type: 'progress'; fraction: number | null; label: string }
    | { type: 'waveform'; peaks: Peaks }
    | { type: 'analysis'; result: Analysis }
    | { type: 'notes'; notes: Note[] }
    | { type: 'instruments'; instruments: Estimate[] }
    | { type: 'stems'; stems: Record<Stem, SeparatedStem> }
    | { type: 'error'; message: string };

export const pitchNames = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

export function noteName(midi: number) {
    return pitchNames[midi % 12] + (Math.floor(midi / 12) - 1);
}
