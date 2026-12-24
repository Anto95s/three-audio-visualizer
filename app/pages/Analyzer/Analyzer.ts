import './style.css';
import { clock, paintRoll, paintSpectrogram, paintSpectrum, paintWaveform, pianoInset, rollView } from './charts';
import { encodeMidi } from './export';
import { clamp } from './signal';
import { noteName, type Analysis, type Estimate, type Note, type Peaks, type Reply, type Request, type Stem, type Task } from './types';
import type { Page } from '../Pages';
import { analyzerAccept, analyzerUploadError } from '../../utils/analyzerUpload';

const icons = {
    play: '<path d="m9 5 11 7-11 7z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
    stop: '<path d="M7 7h10v10H7z" fill="currentColor" stroke="none"/>',
    audio: '<path d="M3 10v4m4-8v12m5-15v18m5-14v10m4-7v4"/>',
    left: '<path d="m15 6-6 6 6 6"/>',
    right: '<path d="m9 6 6 6-6 6"/>',
    download: '<path d="M12 4v12m-5-5 5 5 5-5M4 18v2h16v-2"/>',
};
const icon = (name: keyof typeof icons) => `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]}</svg>`;
const rate = 44100;
const maxDuration = 8 * 60;
const maxSeparation = 4 * 60;

function render() {
    return `
    <main class="analyzer">
        <nav class="analyzer-nav" aria-label="Music tools">
            <a class="surface-button carousel-arrow" data-link href="/?view=analyzer" aria-label="Back to Music Analyzer upload">${icon('left')}</a>
            <span class="analyzer-privacy">Local processing</span>
        </nav>

        <header class="analyzer-heading">
            <h1 tabindex="-1">Music Analyzer</h1>
        </header>

        <section class="analyzer-panel analyzer-source" aria-label="Audio source">
            <input id="an-file" type="file" accept="${analyzerAccept}" hidden>
            <div class="analyzer-player" id="an-player" hidden>
                <div class="analyzer-panel-head">
                    <div class="analyzer-track">
                        <span class="analyzer-track-icon">${icon('audio')}</span>
                        <div>
                            <h2 id="an-track-title"></h2>
                            <p id="an-track-format"></p>
                        </div>
                    </div>
                    <button class="surface-button" type="button" id="an-replace">Replace file</button>
                </div>

                <div class="analyzer-wave" id="an-wave">
                    <canvas id="an-waveform" aria-hidden="true"></canvas>
                    <span class="analyzer-playhead" id="an-wavehead" aria-hidden="true"></span>
                    <input type="range" min="0" max="1" value="0" step="0.01" id="an-seek" aria-label="Seek through the waveform" disabled>
                </div>
                <div class="analyzer-playbar">
                    <div class="analyzer-inline">
                        <button class="analyzer-play" id="an-play" type="button" aria-label="Play" disabled>${icon('play')}</button>
                        <button class="analyzer-icon-button" id="an-stop" type="button" aria-label="Stop" disabled>${icon('stop')}</button>
                        <output class="analyzer-time" id="an-time">0:00 / 0:00</output>
                    </div>
                    <div class="analyzer-inline analyzer-preview">
                        <label for="an-source">Preview</label>
                        <select id="an-source">
                            <option value="original">Original</option>
                            <option value="instrumental" disabled>Instrumental</option>
                            <option value="vocals" disabled>Vocals</option>
                        </select>
                        <button type="button" class="surface-button" id="an-wav" hidden>${icon('download')} WAV</button>
                    </div>
                </div>
                <audio id="an-audio" preload="metadata"></audio>
            </div>

            <div class="analyzer-work" id="an-work" hidden>
                <div class="analyzer-panel-head">
                    <span id="an-progress-label" role="status"></span>
                    <button class="surface-button" type="button" id="an-cancel">Cancel</button>
                </div>
                <progress id="an-progress" max="1" aria-labelledby="an-progress-label"></progress>
            </div>
            <p class="analyzer-status" id="an-status" role="status"></p>
        </section>

        <div id="an-workspace" hidden>
            <div class="analyzer-tools">
                <section class="analyzer-panel" aria-labelledby="an-analysis-title">
                    <h2 id="an-analysis-title">Music analysis</h2>
                    <p class="analyzer-muted">Quick analysis measures tempo, key, chords, and dominant pitches. The optional passes add polyphonic notes and instrument tags.</p>
                    <div class="analyzer-inline">
                        <button class="surface-button" type="button" id="an-quick">Quick analysis</button>
                        <button class="surface-button" type="button" id="an-transcribe">Transcribe notes</button>
                        <button class="surface-button" type="button" id="an-classify">Identify instruments</button>
                    </div>
                    <p class="analyzer-small">Models on first use · Basic Pitch 225 KB · YAMNet 16 MB · Shared WASM runtime</p>
                </section>
                <section class="analyzer-panel" aria-labelledby="an-stems-title">
                    <h2 id="an-stems-title">Vocal separation</h2>
                    <p class="analyzer-muted" id="an-separation-info">Choose a preview. Both WAV stems are created in the same pass.</p>
                    <div class="analyzer-inline">
                        <button class="surface-button analyzer-accent" id="an-remove" type="button">Remove vocals</button>
                        <button class="surface-button" id="an-isolate" type="button">Isolate vocals</button>
                    </div>
                    <p class="analyzer-small">Spleeter model 39 MB on first use · Up to 4 minutes · Voice and music can bleed between stems</p>
                </section>
            </div>

            <div id="an-results" hidden>
                <section class="analyzer-panel" aria-labelledby="an-overview">
                    <div class="analyzer-panel-head">
                        <h2 id="an-overview">Track overview</h2>
                        <div class="analyzer-inline">
                            <button class="surface-button" id="an-json" type="button">${icon('download')} JSON</button>
                            <button class="surface-button" id="an-midi" type="button">${icon('download')} MIDI</button>
                        </div>
                    </div>
                    <dl class="analyzer-metrics" id="an-metrics"></dl>
                </section>

                <section class="analyzer-panel" aria-labelledby="an-roll-title">
                    <div class="analyzer-panel-head">
                        <div>
                            <h2 id="an-roll-title">Piano roll</h2>
                            <p class="analyzer-small" id="an-roll-method"></p>
                        </div>
                        <div class="analyzer-inline">
                            <select id="an-note-role" aria-label="Filter detected notes">
                                <option value="all">All notes</option>
                                <option value="bass">Bass register</option>
                                <option value="lead">Lead candidates</option>
                            </select>
                            <select id="an-zoom" aria-label="Piano roll time range">
                                <option value="12">12 seconds</option>
                                <option value="30">30 seconds</option>
                                <option value="all">Full track</option>
                            </select>
                        </div>
                    </div>
                    <div class="analyzer-roll">
                        <canvas id="an-roll" aria-label="Detected notes by pitch and time. Use the timeline for keyboard navigation." role="img"></canvas>
                        <div class="analyzer-roll-cursor"><span class="analyzer-playhead" id="an-rollhead" hidden></span></div>
                    </div>
                    <div class="analyzer-panel-head analyzer-roll-controls">
                        <span class="analyzer-time" id="an-roll-time"></span>
                        <div class="analyzer-inline">
                            <button class="analyzer-icon-button" id="an-roll-prev" type="button" aria-label="Previous piano roll window">${icon('left')}</button>
                            <button class="analyzer-icon-button" id="an-roll-next" type="button" aria-label="Next piano roll window">${icon('right')}</button>
                        </div>
                    </div>
                </section>

                <div class="analyzer-tools">
                    <section class="analyzer-panel" aria-labelledby="an-spec-title">
                        <h2 id="an-spec-title">Spectrogram</h2>
                        <div class="analyzer-spectrogram">
                            <div class="analyzer-frequency-labels" aria-hidden="true"><span>16 kHz</span><span>630 Hz</span><span>25 Hz</span></div>
                            <div class="analyzer-spec-chart">
                                <canvas id="an-spectrogram" role="img" aria-label="Log-frequency spectrogram from 25 Hz to 16 kHz"></canvas>
                                <span class="analyzer-playhead" id="an-spechead" aria-hidden="true"></span>
                            </div>
                        </div>
                        <div class="analyzer-axis"><span>0:00</span><span id="an-spec-length"></span></div>
                    </section>
                    <section class="analyzer-panel" aria-labelledby="an-spectrum-title">
                        <h2 id="an-spectrum-title">Frequency spectrum</h2>
                        <canvas id="an-spectrum" role="img" aria-label="Average logarithmic frequency spectrum in decibels"></canvas>
                        <p class="analyzer-small" id="an-tone"></p>
                    </section>
                </div>

                <section class="analyzer-panel" aria-labelledby="an-timeline-title">
                    <div class="analyzer-panel-head">
                        <h2 id="an-timeline-title">Analysis timeline</h2>
                        <select id="an-category" aria-label="Timeline category">
                            <option value="chords">Chords</option>
                            <option value="notes">Detected notes</option>
                            <option value="tempo">Tempo sections</option>
                            <option value="percussion">Percussive transients</option>
                            <option value="instruments">Instrument estimates</option>
                            <option value="synths">Synth characteristics</option>
                            <option value="waveforms">Oscillator-like spectra</option>
                        </select>
                    </div>
                    <p class="analyzer-small">Select a row to seek. Confidence scores reflect model or signal evidence.</p>
                    <div class="analyzer-events" id="an-events"></div>
                    <div class="analyzer-panel-head analyzer-pagination" id="an-events-pages" hidden>
                        <span class="analyzer-time" id="an-events-range"></span>
                        <div class="analyzer-inline">
                            <button class="analyzer-icon-button" id="an-events-prev" type="button" aria-label="Previous results">${icon('left')}</button>
                            <button class="analyzer-icon-button" id="an-events-next" type="button" aria-label="Next results">${icon('right')}</button>
                        </div>
                    </div>
                </section>
            </div>

            <details class="analyzer-limits">
                <summary>About these estimates</summary>
                <p>Quick analysis follows dominant bass and lead pitches. Basic Pitch can follow simultaneous notes, with best results on clear recordings. Chords are estimated triads. Half- and double-time tempo readings are possible.</p>
                <p>Instrument tags describe audible patterns. Envelope and oscillator estimates describe measured signal characteristics. Supersaw, filter settings, distortion sources, reverb, delay, chorus, plugins, and presets cannot be reliably identified from the stereo mix. Near-full-scale sample runs can indicate clipping or limiting.</p>
                <p>Vocal separation uses a singing-voice model. Speech, effected vocal samples, and energy above about 11 kHz may remain in the accompaniment. Mono and stereo WAV exports use 44.1 kHz, 16-bit PCM.</p>
            </details>
        </div>
    </main>`;
}

function init(initialFile?: File) {
    const root = document.querySelector<HTMLElement>('.analyzer')!;
    const listeners = new AbortController();
    const get = <T extends HTMLElement = HTMLElement>(key: string) => root.querySelector<T>(`#an-${key}`)!;
    const player = get('player');
    const fileInput = get<HTMLInputElement>('file');
    const audio = get<HTMLAudioElement>('audio');
    const seekInput = get<HTMLInputElement>('seek');
    const source = get<HTMLSelectElement>('source');
    const playButton = get<HTMLButtonElement>('play');
    const stopButton = get<HTMLButtonElement>('stop');
    const wavButton = get<HTMLButtonElement>('wav');
    const work = get('work');
    const progress = get<HTMLProgressElement>('progress');
    const status = get('status');
    const results = get('results');
    const category = get<HTMLSelectElement>('category');
    const pitchRole = get<HTMLSelectElement>('note-role');
    const zoom = get<HTMLSelectElement>('zoom');
    const waveformCanvas = get<HTMLCanvasElement>('waveform');
    const rollCanvas = get<HTMLCanvasElement>('roll');
    const spectrumCanvas = get<HTMLCanvasElement>('spectrum');
    const spectrogramCanvas = get<HTMLCanvasElement>('spectrogram');

    let generation = 0;
    let worker: Worker | undefined;
    let metadataWait: AbortController | undefined;
    let decoding = false;
    let buffer: AudioBuffer | undefined;
    let originalUrl = '';
    let fileName = '';
    let originalPeaks: Peaks | undefined;
    let analysis: Analysis | undefined;
    let instrumentsReady = false;
    let desiredPosition: number | undefined;
    let desiredPlay = false;
    let rollStart = 0;
    let selected: Note | undefined;
    let eventsPage = 0;
    let waveformFrame = 0;
    const stems = new Map<Stem, { url: string; peaks: Peaks }>();
    const temporaryUrls = new Set<string>();

    const modelAvailable = typeof WebAssembly !== 'undefined' && typeof Worker !== 'undefined';
    const duration = () => buffer?.duration ?? (Number.isFinite(audio.duration) ? audio.duration : 0);
    const currentPeaks = () => source.value === 'original' ? originalPeaks : stems.get(source.value as Stem)?.peaks;
    const label = (score: number) => `${Math.round(score * 100)}%`;
    const filename = () => fileName.replace(/\.[^.]*$/, '') || 'track';

    function showWork(text: string, value: number | null) {
        const label = get('progress-label');
        if (label.textContent !== text) label.textContent = text;
        work.hidden = false;
        if (value === null) progress.removeAttribute('value');
        else progress.value = value;
    }

    function syncButtons() {
        const busy = Boolean(worker) || decoding;
        get('workspace').hidden = !buffer;
        get<HTMLButtonElement>('quick').disabled = busy || !buffer || Boolean(analysis);
        get<HTMLButtonElement>('transcribe').disabled = busy || !analysis || !modelAvailable || analysis.transcription === 'Basic Pitch';
        get<HTMLButtonElement>('classify').disabled = busy || !analysis || !modelAvailable || instrumentsReady;
        get('quick').textContent = analysis ? 'Quick analysis complete' : 'Quick analysis';
        get('transcribe').textContent = analysis?.transcription === 'Basic Pitch' ? 'Notes transcribed' : 'Transcribe notes';
        get('classify').textContent = instrumentsReady ? 'Instruments analyzed' : 'Identify instruments';
        const canSeparate = modelAvailable && buffer && buffer.duration <= maxSeparation;
        for (const id of ['remove', 'isolate']) get<HTMLButtonElement>(id).disabled = busy || !canSeparate;
        if (!modelAvailable) {
            get('separation-info').textContent = 'Vocal separation requires WebAssembly and Web Workers.';
        } else if (buffer && buffer.duration > maxSeparation) {
            get('separation-info').textContent = 'Choose a track of four minutes or less to separate vocals.';
        } else {
            get('separation-info').textContent = 'Choose a preview. Both WAV stems are created in the same pass.';
        }
    }

    function syncTime() {
        const max = duration();
        const time = desiredPosition ?? audio.currentTime;
        const portion = max ? clamp(time / max, 0, 1) : 0;
        seekInput.max = String(max || 1);
        seekInput.value = String(time);
        seekInput.setAttribute('aria-valuetext', clock(time, true));
        get('wavehead').style.left = `${portion * 100}%`;
        get('spechead').style.left = `${portion * 100}%`;
        const roll = get('rollhead');
        const end = rollEnd();
        roll.hidden = time < rollStart || time > end || !analysis;
        if (end > rollStart) roll.style.left = `${100 * (time - rollStart) / (end - rollStart)}%`;
        get('time').textContent = `${clock(time)} / ${clock(max)}`;
    }

    function syncPlayback() {
        const playing = !audio.paused && !audio.ended;
        playButton.innerHTML = icon(playing ? 'pause' : 'play');
        playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
        const available = audio.readyState >= HTMLMediaElement.HAVE_METADATA;
        playButton.disabled = stopButton.disabled = seekInput.disabled = !available;
        syncTime();
    }

    function paintWave() {
        paintWaveform(waveformCanvas, currentPeaks());
    }

    function seek(seconds: number, reveal = false) {
        if (!Number.isFinite(seconds)) return;
        const time = clamp(seconds, 0, duration());
        if (audio.readyState >= HTMLMediaElement.HAVE_METADATA) {
            audio.currentTime = Math.min(time, audio.duration);
        } else {
            desiredPosition = time;
        }
        if (reveal && (time < rollStart || time > rollEnd())) {
            const windowSize = Number(zoom.value);
            if (Number.isFinite(windowSize)) moveRoll(Math.floor(time / windowSize) * windowSize);
        }
        syncTime();
    }

    async function play() {
        const url = audio.src;
        try {
            await audio.play();
        } catch (error) {
            if (audio.src === url && !(error instanceof DOMException && error.name === 'AbortError')) {
                status.textContent = 'Playback could not start. Press Play again or choose another preview.';
            }
        }
    }

    function switchPreview(value: string) {
        const url = value === 'original' ? originalUrl : stems.get(value as Stem)?.url;
        if (!url || audio.src === url) return;
        desiredPosition = desiredPosition ?? audio.currentTime;
        desiredPlay = desiredPlay || !audio.paused;
        audio.src = url;
        source.value = value;
        wavButton.hidden = value === 'original';
        paintWave();
        syncPlayback();
    }

    function finishWork() {
        if (waveformFrame) cancelAnimationFrame(waveformFrame);
        waveformFrame = 0;
        worker?.terminate();
        worker = undefined;
        work.hidden = true;
        syncButtons();
    }

    function reset() {
        generation++;
        metadataWait?.abort();
        metadataWait = undefined;
        decoding = false;
        buffer = undefined;
        analysis = undefined;
        originalPeaks = undefined;
        selected = undefined;
        desiredPlay = false;
        desiredPosition = undefined;
        instrumentsReady = false;
        finishWork();
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        if (originalUrl) URL.revokeObjectURL(originalUrl);
        originalUrl = '';
        for (const stem of stems.values()) URL.revokeObjectURL(stem.url);
        stems.clear();
        for (const option of Array.from(source.options).slice(1)) option.disabled = true;
        source.value = 'original';
        wavButton.hidden = true;
        results.hidden = true;
        player.hidden = true;
        status.textContent = '';
        rollStart = 0;
        eventsPage = 0;
    }

    async function waitForMetadata(signal: AbortSignal) {
        if (audio.readyState >= HTMLMediaElement.HAVE_METADATA || audio.error) return;
        // Audio decoding APIs require the full file. Media metadata can reject a long
        // track before allocating decoded PCM, with a fallback if metadata is delayed.
        await new Promise<void>(resolve => {
            const listeners = new AbortController();
            const options = { signal: listeners.signal };
            const finish = () => {
                clearTimeout(timeout);
                listeners.abort();
                resolve();
            };
            const timeout = setTimeout(finish, 1500);
            audio.addEventListener('loadedmetadata', finish, options);
            audio.addEventListener('error', finish, options);
            signal.addEventListener('abort', finish, options);
        });
    }

    async function open(file: File) {
        const error = analyzerUploadError(file);
        if (error) {
            status.textContent = error;
            return;
        }
        reset();
        const id = generation;
        fileName = file.name;
        originalUrl = URL.createObjectURL(file);
        audio.src = originalUrl;
        player.hidden = false;
        get('track-title').textContent = fileName;
        get('track-format').textContent = `${(file.size / (1024 * 1024)).toFixed(1)} MB · Original file`;
        decoding = true;
        syncButtons();
        syncPlayback();
        paintWave();
        showWork('Decoding local audio', null);
        try {
            metadataWait = new AbortController();
            await waitForMetadata(metadataWait.signal);
            if (id !== generation) return;
            metadataWait = undefined;
            if (audio.duration > maxDuration) throw new Error('Analysis supports tracks up to eight minutes. The original preview is still available.');
            const decoder = new OfflineAudioContext(1, 1, rate);
            const bytes = await file.arrayBuffer();
            if (id !== generation) return;
            const decoded = await decoder.decodeAudioData(bytes);
            if (id !== generation) return;
            if (decoded.duration > maxDuration) throw new Error('Analysis supports tracks up to eight minutes. The original preview is still available.');
            if (decoded.numberOfChannels > 2) throw new Error('Analysis supports mono and stereo files.');
            if (!decoded.length) throw new Error('The audio file has no samples.');
            buffer = decoded;
            get('track-format').textContent = `${clock(decoded.duration)} · ${decoded.numberOfChannels === 1 ? 'Mono' : 'Stereo'} · ${decoded.sampleRate / 1000} kHz analysis`;
            decoding = false;
            start('analyze');
        } catch (error) {
            if (id !== generation) return;
            decoding = false;
            finishWork();
            status.textContent = error instanceof Error && error.name === 'Error'
                ? error.message
                : 'This browser could not decode the file. Try a mono or stereo WAV or MP3.';
        }
    }

    function start(task: Task, requestedStem: Stem = 'instrumental') {
        if (!buffer || worker || decoding || (task === 'separate' && buffer.duration > maxSeparation)) return;
        if (task === 'separate' && stems.has(requestedStem)) {
            switchPreview(requestedStem);
            return;
        }
        status.textContent = '';
        showWork('Preparing local audio', null);
        if (typeof Worker === 'undefined') {
            finishWork();
            status.textContent = 'This browser does not support background audio processing.';
            return;
        }
        try {
            const process = task === 'analyze'
                ? new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
                : new Worker(new URL('./model.worker.ts', import.meta.url), { type: 'module' });
            worker = process;
            syncButtons();
            process.onmessage = ({ data }: MessageEvent<Reply>) => {
                if (process !== worker) return;
                if (data.type === 'progress') {
                    showWork(data.label, data.fraction);
                    return;
                }
                if (data.type === 'waveform') {
                    originalPeaks = data.peaks;
                    paintWave();
                    return;
                }
                finishWork();
                if (data.type === 'error') {
                    status.textContent = data.message;
                    return;
                }
                if (data.type === 'analysis') {
                    analysis = data.result;
                    updateResults();
                    status.textContent = 'Quick analysis ready.';
                }
                if (data.type === 'notes' && analysis) {
                    analysis.notes = data.notes;
                    analysis.transcription = 'Basic Pitch';
                    selected = undefined;
                    category.value = 'notes';
                    updateResults();
                    status.textContent = data.notes.length ? 'Polyphonic transcription ready.' : 'Basic Pitch found no notes above the detection threshold.';
                }
                if (data.type === 'instruments' && analysis) {
                    analysis.instruments = data.instruments;
                    instrumentsReady = true;
                    category.value = 'instruments';
                    updateResults();
                    status.textContent = data.instruments.length ? 'Instrument estimates ready.' : 'No instrument tags cleared the confidence threshold.';
                }
                if (data.type === 'stems') {
                    for (const stem of ['instrumental', 'vocals'] as const) {
                        const { wav, peaks } = data.stems[stem];
                        const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
                        stems.set(stem, { url, peaks });
                        source.querySelector<HTMLOptionElement>(`[value="${stem}"]`)!.disabled = false;
                    }
                    switchPreview(requestedStem);
                    status.textContent = 'Both stems are ready. Switch previews to listen or download either WAV.';
                }
                syncButtons();
            };
            const onWorkerError = (error: Event) => {
                if (worker !== process) return;
                console.error(error);
                finishWork();
                status.textContent = 'Background processing stopped. Try a shorter file or another browser.';
            };
            process.onerror = onWorkerError;
            process.onmessageerror = onWorkerError;

            // Yield once so the progress controls can paint before copying PCM for transfer.
            waveformFrame = requestAnimationFrame(() => {
                waveformFrame = 0;
                if (worker !== process || !buffer) return;
                try {
                    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer!.getChannelData(i).slice());
                    const request: Request = { task, channels, rate: buffer.sampleRate, makeWaveform: task === 'analyze' && !originalPeaks };
                    process.postMessage(request, channels.map(channel => channel.buffer));
                } catch (error) {
                    onWorkerError(new ErrorEvent('error', { error }));
                }
            });
        } catch (error) {
            console.error(error);
            finishWork();
            status.textContent = 'This browser could not start background audio processing.';
        }
    }

    function rollEnd() {
        return zoom.value === 'all' ? duration() : Math.min(duration(), rollStart + Number(zoom.value));
    }

    function visibleNotes() {
        const notes = analysis?.notes ?? [];
        return pitchRole.value === 'all' ? notes : notes.filter(note => note.role === pitchRole.value);
    }

    function drawRoll() {
        if (!analysis) return;
        paintRoll(rollCanvas, rollView(visibleNotes(), rollStart, rollEnd()), selected);
        get('roll-time').textContent = `${clock(rollStart)} – ${clock(rollEnd())}`;
        get<HTMLButtonElement>('roll-prev').disabled = rollStart <= 0 || zoom.value === 'all';
        get<HTMLButtonElement>('roll-next').disabled = rollEnd() >= duration() || zoom.value === 'all';
        syncTime();
    }

    function moveRoll(to: number) {
        rollStart = zoom.value === 'all' ? 0 : clamp(to, 0, Math.max(0, duration() - Number(zoom.value)));
        drawRoll();
    }

    function metric(name: string, value: string, detail: string) {
        const cell = document.createElement('div');
        const dt = document.createElement('dt');
        const dd = document.createElement('dd');
        const small = document.createElement('small');
        dt.textContent = name;
        dd.textContent = value;
        small.textContent = detail;
        cell.append(dt, dd, small);
        return cell;
    }

    function drawFrequencyCharts() {
        if (!analysis) return;
        paintSpectrum(spectrumCanvas, analysis.spectrum);
        paintSpectrogram(spectrogramCanvas, analysis.spectrogram);
    }

    function updateResults() {
        if (!analysis) return;
        const { tempo, key, notes, signal } = analysis;
        const { rmsDbfs, peakDbfs, spectralCentroidHz, spectralRolloff85Hz, harmonicFraction, nearFullScaleRuns, medianAttackSeconds, medianReleaseSeconds } = signal;
        results.hidden = false;
        get('metrics').replaceChildren(
            metric('Estimated tempo', tempo ? `${tempo.bpm} BPM` : 'Undetermined', tempo ? `${label(tempo.confidence)} confidence` : 'Insufficient rhythmic evidence'),
            metric('Estimated key', key?.label ?? 'Undetermined', key ? `${label(key.confidence)} · ${key.scale.join(' ')}` : 'Insufficient harmonic evidence'),
            metric('Detected notes', String(notes.length), `${notes.filter(note => note.role === 'bass').length} bass · ${notes.filter(note => note.role === 'lead').length} lead`),
            metric('Signal level', rmsDbfs === null ? 'Silence' : `${rmsDbfs.toFixed(1)} dBFS`, peakDbfs === null ? 'No measurable peak' : `${peakDbfs.toFixed(1)} dBFS peak`),
        );
        get('roll-method').textContent = analysis.transcription === 'Basic Pitch' ? 'Polyphonic estimates · Basic Pitch' : 'Dominant bass and lead estimates · Quick analysis';
        get('spec-length').textContent = clock(analysis.duration);
        const descriptors = [
            spectralCentroidHz === null ? '' : `${spectralCentroidHz} Hz centroid`,
            spectralRolloff85Hz === null ? '' : `${spectralRolloff85Hz} Hz roll-off (85%)`,
            harmonicFraction === null ? '' : `${label(harmonicFraction)} narrow spectral peak energy`,
            nearFullScaleRuns ? `${nearFullScaleRuns} near-full-scale runs` : '',
            medianAttackSeconds === null ? '' : `${Math.round(medianAttackSeconds * 1000)} ms observed attack`,
            medianReleaseSeconds === null ? '' : `${Math.round(medianReleaseSeconds * 1000)} ms observed decay`,
        ].filter(Boolean);
        get('tone').textContent = descriptors.join(' · ') || 'No measurable frequency distribution.';
        get<HTMLButtonElement>('midi').disabled = !notes.length;
        drawFrequencyCharts();
        drawRoll();
        eventsPage = 0;
        drawTimeline();
    }

    function timeline(): { rows: (Estimate & { note?: Note })[]; empty: string } {
        if (!analysis) return { rows: [], empty: 'Run analysis to see timestamped results.' };
        switch (category.value) {
            case 'notes':
                return {
                    rows: visibleNotes().map(note => ({
                        ...note, note, label: `${noteName(note.midi)} · ${(440 * 2 ** ((note.midi - 69) / 12)).toFixed(1)} Hz${note.role === 'other' ? '' : ` · ${note.role}`}`,
                    })),
                    empty: 'No detected notes in this view.',
                };
            case 'tempo':
                return {
                    rows: analysis.tempoSections.map(section => ({ ...section, label: `${section.bpm} BPM` })),
                    empty: 'No reliable windowed tempo estimates. Longer tracks with a clear beat work best.',
                };
            case 'instruments':
                return { rows: analysis.instruments, empty: instrumentsReady ? 'No tags above the confidence threshold.' : 'Choose Identify instruments to run YAMNet.' };
            case 'synths':
                return { rows: [...analysis.synths].sort((a, b) => a.start - b.start), empty: 'No synth characteristics above the evidence threshold.' };
            case 'waveforms':
                return { rows: analysis.waveforms, empty: 'No clear oscillator-like spectral patterns.' };
            case 'percussion':
                return { rows: analysis.percussion, empty: 'No strong percussive transients detected.' };
            default:
                return { rows: analysis.chords, empty: 'No reliable triad estimates.' };
        }
    }

    function drawTimeline() {
        const { rows, empty } = timeline();
        const events = get('events');
        const perPage = 12;
        get('events-pages').hidden = rows.length <= perPage;
        if (!rows.length) {
            const text = document.createElement('p');
            text.className = 'analyzer-muted';
            text.textContent = empty;
            events.replaceChildren(text);
            return;
        }
        eventsPage = Math.max(0, Math.min(eventsPage, Math.ceil(rows.length / perPage) - 1));
        const first = eventsPage * perPage;
        const last = Math.min(first + perPage, rows.length);
        const elements = rows.slice(first, last).map(event => {
            const button = document.createElement('button');
            button.className = 'analyzer-event';
            button.type = 'button';
            const position = document.createElement('span');
            position.className = 'analyzer-time';
            position.textContent = clock(event.start, true);
            const name = document.createElement('strong');
            name.textContent = event.label;
            const details = document.createElement('small');
            const length = event.end - event.start;
            details.textContent = `${length >= 0.1 ? `${length.toFixed(2)} s · ` : ''}${label(event.confidence)}`;
            details.setAttribute('aria-label', `${length.toFixed(2)} seconds, ${label(event.confidence)} confidence`);
            button.append(position, name, details);
            button.addEventListener('click', () => {
                selected = event.note;
                seek(event.start, true);
                drawRoll();
            });
            return button;
        });
        events.replaceChildren(...elements);
        get('events-range').textContent = `${first + 1}–${last} of ${rows.length}`;
        get<HTMLButtonElement>('events-prev').disabled = first === 0;
        get<HTMLButtonElement>('events-next').disabled = last === rows.length;
    }

    function download(url: string, name: string) {
        const link = document.createElement('a');
        link.href = url;
        link.download = name;
        link.click();
    }

    function downloadBlob(blob: Blob, name: string) {
        const url = URL.createObjectURL(blob);
        temporaryUrls.add(url);
        download(url, name);
        setTimeout(() => {
            URL.revokeObjectURL(url);
            temporaryUrls.delete(url);
        }, 15_000);
    }

    get('replace').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
        const file = fileInput.files?.[0];
        fileInput.value = '';
        if (file) void open(file);
    });

    const sourcePanel = player.parentElement!;
    sourcePanel.addEventListener('dragover', event => {
        if (!event.dataTransfer?.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
        sourcePanel.classList.add('is-dragging');
    });
    sourcePanel.addEventListener('dragleave', event => {
        if (!sourcePanel.contains(event.relatedTarget as Node | null)) sourcePanel.classList.remove('is-dragging');
    });
    sourcePanel.addEventListener('drop', event => {
        event.preventDefault();
        sourcePanel.classList.remove('is-dragging');
        const file = event.dataTransfer?.files[0];
        if (file) void open(file);
    });

    get('cancel').addEventListener('click', () => {
        if (decoding) {
            generation++;
            metadataWait?.abort();
            metadataWait = undefined;
            decoding = false;
        }
        finishWork();
        status.textContent = buffer ? 'Processing canceled.' : 'Decoding canceled. Choose the file again to analyze it.';
    });
    get('quick').addEventListener('click', () => start('analyze'));
    get('transcribe').addEventListener('click', () => start('transcribe'));
    get('classify').addEventListener('click', () => start('classify'));
    get('remove').addEventListener('click', () => start('separate', 'instrumental'));
    get('isolate').addEventListener('click', () => start('separate', 'vocals'));
    playButton.addEventListener('click', () => audio.paused ? void play() : audio.pause());
    stopButton.addEventListener('click', () => { desiredPlay = false; audio.pause(); seek(0); });
    source.addEventListener('change', () => switchPreview(source.value));
    seekInput.addEventListener('input', () => seek(seekInput.valueAsNumber, true));
    const mediaListener = { signal: listeners.signal };
    audio.addEventListener('loadedmetadata', () => {
        const keepPlaying = desiredPlay;
        const position = desiredPosition;
        desiredPosition = undefined;
        desiredPlay = false;
        if (position !== undefined) seek(position);
        if (keepPlaying) void play();
        syncPlayback();
    }, mediaListener);
    audio.addEventListener('error', () => {
        if (!audio.getAttribute('src')) return;
        desiredPlay = false;
        desiredPosition = undefined;
        status.textContent = 'This browser could not play the selected preview.';
        syncPlayback();
    }, mediaListener);
    audio.addEventListener('timeupdate', syncTime, mediaListener);
    for (const event of ['play', 'pause', 'emptied', 'ended']) audio.addEventListener(event, syncPlayback, mediaListener);

    rollCanvas.addEventListener('click', event => {
        if (!analysis) return;
        const bounds = rollCanvas.getBoundingClientRect();
        const x = event.clientX - bounds.left;
        if (x < pianoInset) return;
        const view = rollView(visibleNotes(), rollStart, rollEnd());
        const time = view.start + (x - pianoInset) / (bounds.width - pianoInset) * (view.end - view.start);
        const pitch = view.high - Math.floor((event.clientY - bounds.top) / bounds.height * (view.high - view.low + 1));
        selected = view.notes.find(note => note.midi === pitch && note.start <= time && note.end > time);
        seek(selected?.start ?? time);
        drawRoll();
        if (selected) status.textContent = `${noteName(selected.midi)} · ${clock(selected.start, true)} · ${(selected.end - selected.start).toFixed(2)} s · ${label(selected.confidence)} confidence`;
    });
    spectrogramCanvas.addEventListener('click', event => {
        const bounds = spectrogramCanvas.getBoundingClientRect();
        seek((event.clientX - bounds.left) / bounds.width * duration(), true);
    });
    pitchRole.addEventListener('change', () => { selected = undefined; drawRoll(); eventsPage = 0; drawTimeline(); });
    zoom.addEventListener('change', () => moveRoll(audio.currentTime));
    get('roll-prev').addEventListener('click', () => moveRoll(rollStart - Number(zoom.value)));
    get('roll-next').addEventListener('click', () => moveRoll(rollStart + Number(zoom.value)));
    category.addEventListener('change', () => { eventsPage = 0; drawTimeline(); });
    get('events-prev').addEventListener('click', () => { eventsPage--; drawTimeline(); });
    get('events-next').addEventListener('click', () => { eventsPage++; drawTimeline(); });
    wavButton.addEventListener('click', () => {
        const stem = stems.get(source.value as Stem);
        if (stem) download(stem.url, `${filename()}-${source.value}.wav`);
    });
    get('json').addEventListener('click', () => {
        if (!analysis) return;
        const document = { file: fileName, instrumentsAnalyzed: instrumentsReady, ...analysis };
        downloadBlob(new Blob([JSON.stringify(document, null, 2)], { type: 'application/json' }), `${filename()}-analysis.json`);
    });
    get('midi').addEventListener('click', () => {
        if (!analysis?.notes.length) return;
        downloadBlob(new Blob([encodeMidi(analysis.notes, analysis.tempo?.bpm)], { type: 'audio/midi' }), `${filename()}-notes.mid`);
    });

    const observer = new ResizeObserver(entries => {
        for (const { target } of entries) {
            if (target === waveformCanvas) paintWave();
            if (target === rollCanvas) drawRoll();
            if (analysis && target === spectrumCanvas) paintSpectrum(spectrumCanvas, analysis.spectrum);
            if (analysis && target === spectrogramCanvas) paintSpectrogram(spectrogramCanvas, analysis.spectrogram);
        }
    });
    for (const canvas of [waveformCanvas, rollCanvas, spectrumCanvas, spectrogramCanvas]) observer.observe(canvas);

    if (initialFile) void open(initialFile);

    return () => {
        listeners.abort();
        observer.disconnect();
        reset();
        for (const url of temporaryUrls) URL.revokeObjectURL(url);
        temporaryUrls.clear();
    };
}

export default { render, init } satisfies Page;
