import "./style/style.css";
import { tracklist } from "../../utils/tracks";
import LiquidBackground from "../LiquidBackground/LiquidBackground";
import { AudioBands } from "./AudioBands";
import { Cube } from "./Cube";
import { Spectrum } from "./Spectrum";

type Shape = "spectrum" | "cube";
const defaultColors = ["#a99dff", "#eb92c2"] as const;

function coverColors(image: HTMLImageElement): [string, string] {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 24;
    const context = canvas.getContext("2d");
    if (!context) return [...defaultColors];

    try {
        context.drawImage(image, 0, 0, 24, 24);
        const { data } = context.getImageData(0, 0, 24, 24);
        let red = 0, green = 0, blue = 0, weight = 0;
        let brightest = 0;
        let accent = 0;
        for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i + 1], b = data[i + 2];
            const max = Math.max(r, g, b), min = Math.min(r, g, b);
            const score = (max - min) * (max / 255);
            if (score > brightest) {
                brightest = score;
                accent = i;
            }
            const w = 0.3 + score / 255;
            red += r * w;
            green += g * w;
            blue += b * w;
            weight += w;
        }
        // Lift dark covers so their colors stay legible on the dark spectrum surface.
        const tint = (r: number, g: number, b: number) =>
            `rgb(${Math.round(98 + r * 0.61)}, ${Math.round(94 + g * 0.63)}, ${Math.round(124 + b * 0.51)})`;
        const secondary = brightest > 15 ? tint(data[accent], data[accent + 1], data[accent + 2]) : defaultColors[1];
        return [tint(red / weight, green / weight, blue / weight), secondary];
    } catch {
        return [...defaultColors];
    }
}

export default {
    audioEl: new Audio(),
    audioCtx: null as AudioContext | null,
    gain: null as GainNode | null,
    volume: 0.2,
    bands: null as AudioBands | null,
    cube: null as Cube | null,
    spectrum: null as Spectrum | null,
    shape: "cube" as Shape,
    trackIndex: -1,
    playRequest: 0,
    coverRequest: 0,
    colors: defaultColors as readonly [string, string],
    silentSpectrum: new Float32Array(72),
    reducedMotion: matchMedia("(prefers-reduced-motion: reduce)"),
    animationFrame: 0,
    startAnimation: null as (() => void) | null,
    restoreLayout: null as (() => void) | null,
    wasViewing: false,

    render() {
        return `
            ${LiquidBackground.render()}
            <main class="visualizer-stage" aria-label="Music visualizer" inert>
                <div class="visualizer-canvas"></div>
                <header class="visualizer-header">
                    <button id="back-btn" class="surface-button" type="button">&larr; Library</button>
                    <div class="visualizer-modes" role="group" aria-label="Visualizer mode">
                        <button id="mode-cube" type="button" aria-pressed="true">Cube</button>
                        <button id="mode-spectrum" type="button" aria-pressed="false">Spectrum</button>
                    </div>
                </header>
            </main>
        `;
    },

    init() {
        this.audioEl.loop = true;
        this.audioEl.preload = "metadata";
        this.audioEl.addEventListener("error", () => {
            this.setStatus("This audio file couldn’t be played.");
        });

        const container = document.querySelector<HTMLElement>(".visualizer-canvas")!;
        this.spectrum = new Spectrum(container, this.silentSpectrum.length);

        try {
            this.cube = new Cube(container, this.reducedMotion);
        } catch {
            (document.querySelector("#mode-cube") as HTMLButtonElement).disabled = true;
            this.shape = "spectrum";
        }
        LiquidBackground.init();

        document.getElementById("mode-cube")!.addEventListener("click", () => this.setShape("cube"));
        document.getElementById("mode-spectrum")!.addEventListener("click", () => this.setShape("spectrum"));
        document.getElementById("back-btn")!.addEventListener("click", () => this.setView(false));
        this.setShape(this.shape);

        const layout = () => {
            const { clientWidth: width, clientHeight: height } = container;
            if (!width || !height) return;
            const top = document.querySelector(".visualizer-header")!.getBoundingClientRect().bottom + 8;
            const bottom = document.querySelector(".player-pill")!.getBoundingClientRect().top - 12;
            const center = (top + bottom) / 2;
            const room = Math.max(20, (bottom - top) / 2);
            this.spectrum?.layout(width, height, center, room);
            this.spectrum?.setColors(...this.colors);
            this.cube?.layout(width, height, center, room);
            LiquidBackground.layout(width, height);
        };
        window.addEventListener("resize", layout);
        const motionPreference = () => { LiquidBackground.lastFrame = 0; };
        this.reducedMotion.addEventListener("change", motionPreference);

        // The player is mounted before initialization. Refit if it wraps or changes height.
        new ResizeObserver(layout).observe(document.querySelector(".player-pill")!);
        layout();

        let last = 0;
        let time = 0;
        const animate = (now: number) => {
            this.animationFrame = requestAnimationFrame(animate);
            const delta = Math.min(last ? (now - last) / 1000 : 0, 0.05);
            last = now;
            time += delta;

            const viewing = document.body.classList.contains("is-visualizing");
            const playing = !this.audioEl.paused && this.audioEl.currentTime > 0 &&
                this.audioEl.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
            this.bands?.update(playing, viewing && this.shape === "spectrum", delta);
            if (viewing && this.shape === "cube") this.cube?.draw(this.bands, delta, time);
            if (viewing && this.shape === "spectrum") {
                this.spectrum?.draw(this.bands?.spectrum ?? this.silentSpectrum, delta, time, this.reducedMotion.matches);
            }

            LiquidBackground.draw(now, this.bands?.bass ?? 0, this.bands?.mid ?? 0, this.bands?.treble ?? 0, this.reducedMotion.matches);
        };
        this.startAnimation = () => {
            last = 0;
            this.animationFrame = requestAnimationFrame(animate);
        };
        this.restoreLayout = layout;
        this.startAnimation();
    },

    suspend() {
        this.playRequest++;
        this.audioEl.pause();
        cancelAnimationFrame(this.animationFrame);
        this.wasViewing = document.body.classList.contains("is-visualizing");
        document.body.classList.remove("is-visualizing");
    },

    resume() {
        document.body.classList.toggle("is-visualizing", this.wasViewing);
        this.restoreLayout?.();
        this.startAnimation?.();
    },

    setShape(shape: Shape) {
        this.shape = shape;
        this.cube?.show(shape === "cube");
        this.spectrum?.show(shape === "spectrum");
        document.getElementById("mode-cube")!.setAttribute("aria-pressed", String(shape === "cube"));
        document.getElementById("mode-spectrum")!.setAttribute("aria-pressed", String(shape === "spectrum"));
    },

    setView(viewing: boolean) {
        document.body.classList.toggle("is-visualizing", viewing);
        document.querySelector<HTMLElement>(".visualizer-stage")!.inert = !viewing;
        document.querySelector<HTMLElement>(".track-library")!.inert = viewing;
        document.querySelector<HTMLButtonElement>("#visualize-btn")!.hidden = viewing;
        this.spectrum?.clearHover();
        document.getElementById(viewing ? "back-btn" : "visualize-btn")!.focus();
    },

    selectTrack(index: number, keepPlaying = false) {
        const track = tracklist[index];
        if (!track || this.trackIndex === index) return;

        this.trackIndex = index;
        this.playRequest++;
        this.audioEl.pause();
        this.setStatus("");
        this.audioEl.src = track.audioSrc;
        this.bands?.reset();
        this.spectrum?.reset();
        LiquidBackground.reset();
        this.setColors(defaultColors);

        const request = ++this.coverRequest;
        this.cube?.clearCover();
        const image = new Image();
        image.onload = () => {
            if (request !== this.coverRequest) return;
            const colors = coverColors(image);
            this.setColors(colors);
            this.cube?.setCover(image, colors[1]);
        };
        image.src = track.albumCover;

        if (keepPlaying) void this.play();
    },

    setColors(colors: readonly [string, string]) {
        this.colors = colors;
        this.spectrum?.setColors(...colors);
        LiquidBackground.setColors(...colors);
    },

    async play() {
        const request = ++this.playRequest;
        this.setStatus("");
        try {
            if (!this.audioCtx) {
                const context = new AudioContext();
                const analyser = context.createAnalyser();
                analyser.fftSize = 4096;
                analyser.smoothingTimeConstant = 0.38;
                analyser.minDecibels = -85;
                analyser.maxDecibels = -22;
                context.createMediaElementSource(this.audioEl).connect(analyser);
                const gain = context.createGain();
                gain.gain.value = this.volume;
                analyser.connect(gain).connect(context.destination);
                this.gain = gain;
                this.audioCtx = context;
                this.bands = new AudioBands(analyser);
            }

            await Promise.all([this.audioCtx.resume(), this.audioEl.play()]);
        } catch (error) {
            if (request !== this.playRequest || (error instanceof DOMException && error.name === "AbortError")) return;
            this.setStatus("Playback couldn’t start. Try pressing Play again.");
        }
    },

    setVolume(volume: number) {
        this.volume = volume;
        if (this.audioCtx && this.gain) {
            this.gain.gain.setTargetAtTime(volume, this.audioCtx.currentTime, 0.015);
        }
    },

    setStatus(message: string) {
        document.getElementById("player-status")!.textContent = message;
    },
};
