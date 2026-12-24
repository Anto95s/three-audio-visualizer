import "./style/style.css";
import { addLocalTracks, tracklist, type Track } from "../../utils/tracks";
import { analyzerAccept, analyzerFileSupport, analyzerUploadError } from "../../utils/analyzerUpload";
import Visualizer from "../visualizer/Visualizer";

const iconPlay = `<svg viewBox="0 0 24 24" width="20" height="20"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>`;
const iconPause = `<svg viewBox="0 0 24 24" width="20" height="20"><rect x="6" y="5" width="4" height="14" fill="currentColor"/><rect x="14" y="5" width="4" height="14" fill="currentColor"/></svg>`;
const iconPrev = `<svg viewBox="0 0 24 24" width="18" height="18"><rect x="5" y="5" width="2.5" height="14" fill="currentColor"/><path d="M19 6v12l-9.5-6z" fill="currentColor"/></svg>`;
const iconNext = `<svg viewBox="0 0 24 24" width="18" height="18"><rect x="16.5" y="5" width="2.5" height="14" fill="currentColor"/><path d="M5 6v12l9.5-6z" fill="currentColor"/></svg>`;
const iconStop = `<svg viewBox="0 0 24 24" width="16" height="16"><rect x="6" y="6" width="12" height="12" fill="currentColor"/></svg>`;
const iconVolume = `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M3 10v4h4l5 5V5L7 10H3z" fill="currentColor"/><path d="M16.5 12c0-1.77-1-3.29-2.5-4.03v8.06c1.5-.74 2.5-2.26 2.5-4.03z" fill="currentColor"/><path d="M14 4.02v2.06c2.89.86 5 3.54 5 6.92s-2.11 6.06-5 6.92v2.06c4.01-.91 7-4.49 7-8.98s-2.99-8.07-7-8.98z" fill="currentColor"/></svg>`;


const iconAdd = `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;
const iconVisualize = `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 10v4m4-8v12m4-15v18m4-14v10m4-7v4"/></svg>`;
const chevron = (direction: -1 | 1) => `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${direction === -1 ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'}"/></svg>`;

function carouselControl(direction: -1 | 1) {
    const side = direction === -1 ? 'previous' : 'next';
    return `
        <div class="carousel-control carousel-control--${side}">
            <button type="button" class="surface-button carousel-arrow" id="carousel-${side}" aria-label="Show Music Analyzer upload">${chevron(direction)}</button>
        </div>`;
}

function createCard(track: Track, index: number) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "track-card";
    button.dataset.index = String(index);
    const image = new Image();
    image.src = track.albumCover;
    image.alt = "";
    image.draggable = false;
    const overlay = document.createElement("span");
    overlay.className = "track-play-overlay";
    overlay.innerHTML = iconPlay;
    overlay.setAttribute("aria-hidden", "true");
    button.append(image, overlay);
    return button;
}

export default {
    render() {
        return `
            <section class="track-library" aria-labelledby="library-title">
                <header class="library-header">
                    <div class="local-upload">
                        <button id="add-tracks" class="surface-button" type="button" aria-describedby="upload-note">${iconAdd} Add songs</button>
                        <input id="audio-files" type="file" accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.opus,.flac,.aif,.aiff,.weba,.mp4" multiple hidden>
                        <p id="upload-note">Local files · This session only</p>
                    </div>
                </header>
                <div class="library-content">
                    <h1 id="library-title" tabindex="-1">Music Visualizer</h1>
                    <div class="carousel-navigation" role="group" aria-label="Browse tracks and Music Analyzer">
                        ${carouselControl(-1)}
                        <div class="carousel-slides">
                            <div class="track-carousel" id="track-carousel" aria-label="Choose a track"></div>
                            <div class="analyzer-upload-slide" id="analyzer-upload-slide" hidden inert>
                                <button type="button" class="analyzer-upload-tile" id="analyzer-upload-tile" aria-describedby="analyzer-file-support">
                                    ${iconAdd}
                                    <strong>Choose an audio file</strong>
                                    <span>or drag and drop</span>
                                </button>
                                <input id="analyzer-upload-file" type="file" accept="${analyzerAccept}" hidden>
                            </div>
                        </div>
                        ${carouselControl(1)}
                    </div>
                    <h2 id="selected-track" aria-live="polite"></h2>
                    <div class="track-position" id="track-position" aria-hidden="true"></div>
                    <p class="track-position analyzer-upload-note" id="analyzer-file-support" hidden>${analyzerFileSupport}</p>
                    <p class="analyzer-upload-note" id="analyzer-upload-status" role="status" hidden></p>
                </div>
            </section>

            <div class="player" aria-label="Audio player">
                <p id="player-status" role="status"></p>
                <div class="player-pill">
                    <div class="player-track-info">
                        <img id="player-cover" alt="" />
                        <div class="player-track-text">
                            <p id="player-title"></p>
                            <input type="range" id="progress-slider" min="0" max="1" step="0.1" value="0" aria-label="Playback position" disabled>
                        </div>
                    </div>
                    <div class="player-controls">
                        <button id="prev-btn" type="button" aria-label="Previous track">${iconPrev}</button>
                        <button id="play-pause-btn" class="primary-button" type="button" aria-label="Play">${iconPlay}</button>
                        <button id="next-btn" type="button" aria-label="Next track">${iconNext}</button>
                        <button id="stop-btn" type="button" aria-label="Stop">${iconStop}</button>
                    </div>
                    <div class="player-actions">
                        <div class="volume-control">
                            ${iconVolume}
                            <input type="range" id="volume-slider" min="0" max="1" step="0.01" value="0.2" aria-label="Volume" />
                        </div>
                        <button id="visualize-btn" class="surface-button" type="button" aria-label="Open visualizer">${iconVisualize}<span>Visualize</span></button>
                    </div>
                </div>
            </div>
        `;
    },

    init(openAnalyzer: (file: File) => void) {
        const { audioEl } = Visualizer;
        const carousel = document.getElementById("track-carousel")!;
        const playPause = document.getElementById("play-pause-btn")!;
        const playerCover = document.querySelector<HTMLImageElement>("#player-cover")!;
        const playerTitle = document.getElementById("player-title")!;
        const selectedTitle = document.getElementById("selected-track")!;
        const position = document.getElementById("track-position")!;
        const volume = document.querySelector<HTMLInputElement>("#volume-slider")!;
        const progress = document.querySelector<HTMLInputElement>("#progress-slider")!;
        const files = document.querySelector<HTMLInputElement>("#audio-files")!;
        let current = 0;
        const cards = tracklist.map(createCard);
        carousel.append(...cards);
        const library = carousel.closest<HTMLElement>('.track-library')!;
        const title = document.getElementById('library-title')!;
        const upload = document.getElementById('analyzer-upload-slide')!;
        const uploadFile = document.querySelector<HTMLInputElement>('#analyzer-upload-file')!;
        const uploadStatus = document.getElementById('analyzer-upload-status')!;
        const uploadNote = document.getElementById('analyzer-file-support')!;
        const player = document.querySelector<HTMLElement>('.player')!;
        const controls = [
            { direction: -1, button: document.getElementById('carousel-previous')! },
            { direction: 1, button: document.getElementById('carousel-next')! },
        ] as const;

        let showingUpload = false;
        let slideAnimations: Animation[] = [];

        const showUpload = (visible: boolean, direction?: -1 | 1) => {
            if (visible === showingUpload) return;
            showingUpload = visible;
            const incoming = visible ? upload : carousel;
            const outgoing = visible ? carousel : upload;
            const animate = direction !== undefined && !Visualizer.reducedMotion.matches && typeof incoming.animate === 'function';
            const distance = Math.min(280, Math.max(108, carousel.parentElement!.clientWidth * 0.28));
            const offset = (direction ?? 0) * distance;
            const start = (panel: HTMLElement, fallback: number, opacity: number) => {
                if (!animate || panel.hidden) return { transform: `translateX(${fallback}px)`, opacity };
                const style = getComputedStyle(panel);
                return { transform: style.transform, opacity: Number(style.opacity) };
            };
            const incomingStart = start(incoming, offset, 0);
            const outgoingStart = start(outgoing, 0, 1);
            slideAnimations.forEach(animation => animation.cancel());
            slideAnimations = [];

            if (visible) audioEl.pause();
            incoming.hidden = false;
            incoming.inert = false;
            outgoing.inert = true;
            outgoing.hidden = !animate;
            library.classList.toggle('is-showing-analyzer', visible);
            title.textContent = visible ? 'Music Analyzer' : 'Music Visualizer';
            uploadNote.hidden = !visible;
            position.hidden = player.hidden = visible;
            uploadStatus.hidden = true;
            for (const { button } of controls) {
                button.setAttribute('aria-label', visible ? 'Show Music Visualizer tracks' : 'Show Music Analyzer upload');
            }

            if (!animate) return;
            const timing = { duration: 230, easing: 'cubic-bezier(0.22, 0.68, 0.28, 1)', fill: 'both' } as const;
            const exit = outgoing.animate([outgoingStart, { transform: `translateX(${-offset}px)`, opacity: 0 }], timing);
            const enter = incoming.animate([incomingStart, { transform: 'translateX(0)', opacity: 1 }], timing);
            const heading = title.animate([
                { transform: `translateX(${Math.sign(offset) * 18}px)`, opacity: 0.55 },
                { transform: 'translateX(0)', opacity: 1 },
            ], timing);
            slideAnimations = [exit, enter, heading];
            enter.onfinish = () => {
                if (!slideAnimations.includes(enter)) return;
                outgoing.hidden = true;
                slideAnimations.forEach(animation => animation.cancel());
                slideAnimations = [];
            };
        };

        const select = (index: number) => {
            const total = tracklist.length;
            current = (index + total) % total;
            const track = tracklist[current];

            cards.forEach((card, i) => {
                let offset = i - current;
                if (offset > total / 2) offset -= total;
                if (offset < -total / 2) offset += total;
                if (offset === total / 2 && i === (current - 1 + total) % total) offset = -offset;
                card.dataset.position = offset === -1 ? "before" : offset === 0 ? "active" : offset === 1 ? "after" : "hidden";
                card.hidden = Math.abs(offset) > 1;
                card.setAttribute("aria-label", offset === 0 ? `Play ${track.title} in visualizer` : `Select ${tracklist[i].title}`);
            });

            playerCover.src = track.albumCover;
            playerTitle.textContent = selectedTitle.textContent = track.title;
            position.textContent = `${current + 1} / ${total}`;
            if (Visualizer.trackIndex !== current) {
                progress.value = "0";
                progress.disabled = true;
            }
            Visualizer.selectTrack(current, !audioEl.paused);
        };

        for (const { direction, button } of controls) {
            button.addEventListener('click', () => showUpload(!showingUpload, direction));
        }

        const submitAudio = (file?: File) => {
            if (!file) return;
            const error = analyzerUploadError(file);
            uploadStatus.textContent = error ?? '';
            uploadStatus.hidden = !error;
            if (!error) openAnalyzer(file);
        };
        document.getElementById('analyzer-upload-tile')!.addEventListener('click', () => uploadFile.click());
        uploadFile.addEventListener('change', () => {
            submitAudio(uploadFile.files?.[0]);
            uploadFile.value = '';
        });
        upload.addEventListener('dragover', (event) => {
            if (!event.dataTransfer?.types.includes('Files')) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
            upload.classList.add('is-dragging');
        });
        upload.addEventListener('dragleave', (event) => {
            if (!upload.contains(event.relatedTarget as Node | null)) upload.classList.remove('is-dragging');
        });
        upload.addEventListener('drop', (event) => {
            event.preventDefault();
            upload.classList.remove('is-dragging');
            submitAudio(event.dataTransfer?.files[0]);
        });

        carousel.addEventListener("click", (event) => {
            const card = (event.target as HTMLElement).closest<HTMLButtonElement>(".track-card");
            if (!card) return;
            const index = Number(card.dataset.index);
            if (index !== current) {
                select(index);
                return;
            }
            Visualizer.setView(true);
            void Visualizer.play();
        });

        document.getElementById("prev-btn")!.addEventListener("click", () => select(current - 1));
        document.getElementById("next-btn")!.addEventListener("click", () => select(current + 1));
        document.getElementById("visualize-btn")!.addEventListener("click", () => Visualizer.setView(true));
        playPause.addEventListener("click", () => {
            if (audioEl.paused) void Visualizer.play();
            else audioEl.pause();
        });

        document.getElementById("stop-btn")!.addEventListener("click", () => {
            audioEl.pause();
            if (audioEl.readyState > HTMLMediaElement.HAVE_NOTHING) audioEl.currentTime = 0;
        });

        document.getElementById("add-tracks")!.addEventListener("click", () => files.click());
        files.addEventListener("change", () => {
            if (!files.files?.length) return;
            const start = tracklist.length;
            const added = addLocalTracks(files.files);
            files.value = "";
            if (!added.length) {
                Visualizer.setStatus("Choose an audio file to add it to this session.");
                return;
            }
            for (const [offset, track] of added.entries()) {
                const card = createCard(track, start + offset);
                carousel.append(card);
                cards.push(card);
            }
            select(start);
        });

        const syncPlayButton = () => {
            playPause.innerHTML = audioEl.paused ? iconPlay : iconPause;
            playPause.setAttribute("aria-label", audioEl.paused ? "Play" : "Pause");
        };
        for (const name of ["play", "pause", "ended", "error", "emptied"]) {
            audioEl.addEventListener(name, syncPlayButton);
        }

        const updateProgress = () => {
            const duration = audioEl.duration;
            progress.disabled = !Number.isFinite(duration) || duration <= 0;
            progress.max = progress.disabled ? "1" : String(duration);
            progress.value = String(audioEl.currentTime);
            progress.style.setProperty("--filled", `${progress.disabled ? 0 : audioEl.currentTime / duration * 100}%`);
        };
        for (const name of ["durationchange", "timeupdate", "emptied"]) {
            audioEl.addEventListener(name, updateProgress);
        }
        progress.addEventListener("input", () => {
            if (!progress.disabled) audioEl.currentTime = Number(progress.value);
            updateProgress();
        });

        Visualizer.setVolume(volume.valueAsNumber);
        volume.addEventListener("input", () => { Visualizer.setVolume(volume.valueAsNumber); });
        select(0);
        return () => showUpload(true);
    },
};
