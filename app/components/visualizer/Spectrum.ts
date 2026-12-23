import { damp } from "./AudioBands";

export class Spectrum {
    private readonly canvas = document.createElement("canvas");
    private readonly context = this.canvas.getContext("2d");
    private readonly heights: Float32Array;
    private left = 0;
    private width = 0;
    private canvasWidth = 0;
    private center = 0;
    private amplitude = 0;
    private height = 0;
    private hover = 0;
    private pointer = 0.5;
    private pointerTarget = 0.5;
    private pointerDepth = 0;
    private depthTarget = 0;
    private hovered = false;
    private gradient?: CanvasGradient;

    constructor(container: HTMLElement, count: number) {
        this.heights = new Float32Array(count);
        this.canvas.className = "spectrum-canvas";
        this.canvas.setAttribute("aria-hidden", "true");
        container.append(this.canvas);
        this.canvas.addEventListener("pointermove", (event) => {
            const bounds = this.canvas.getBoundingClientRect();
            const x = event.clientX - bounds.left - this.left;
            const y = event.clientY - bounds.top - this.center;
            const hoverHeight = Math.max(50, this.amplitude);
            this.hovered = event.pointerType !== "touch" && x >= 0 && x <= this.width &&
                Math.abs(y) <= hoverHeight;
            if (this.hovered) {
                this.pointerTarget = x / this.width;
                this.depthTarget = y / hoverHeight;
            }
        });
        this.canvas.addEventListener("pointerleave", () => this.clearHover());
    }

    layout(width: number, height: number, center: number, room: number) {
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        this.canvas.width = Math.round(width * pixelRatio);
        this.canvas.height = Math.round(height * pixelRatio);
        this.context?.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
        this.canvasWidth = width;
        this.width = Math.min(width * 0.86, 1080);
        this.left = (width - this.width) / 2;
        this.center = center;
        this.height = height;
        this.amplitude = Math.max(20, Math.min(room * 0.84, 208));
    }

    setColors(primary: string, secondary: string) {
        if (!this.context) return;
        const gradient = this.context.createLinearGradient(this.left, 0, this.left + this.width, 0);
        gradient.addColorStop(0, primary);
        gradient.addColorStop(0.52, "#f7eafd");
        gradient.addColorStop(1, secondary);
        this.gradient = gradient;
    }

    show(visible: boolean) {
        this.canvas.hidden = !visible;
        this.clearHover();
        this.hover = 0;
    }

    clearHover() {
        this.hovered = false;
    }

    reset() {
        this.heights.fill(0);
    }

    draw(levels: Float32Array, delta: number, time: number, reducedMotion: boolean) {
        const ctx = this.context;
        if (!ctx) return;
        this.hover = damp(this.hover, this.hovered ? 1 : 0, 8, delta);
        this.pointer = damp(this.pointer, this.pointerTarget, 11, delta);
        this.pointerDepth = damp(this.pointerDepth, this.depthTarget, 9, delta);

        ctx.clearRect(0, 0, this.canvasWidth, this.height);

        ctx.strokeStyle = "rgba(241, 238, 255, .13)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(this.left, this.center + 0.5);
        ctx.lineTo(this.left + this.width, this.center + 0.5);
        ctx.stroke();

        const step = this.width / levels.length;
        const barWidth = step * 0.63;
        ctx.fillStyle = this.gradient ?? "#d9c7ff";
        ctx.beginPath();
        for (let i = 0; i < levels.length; i++) {
            const band = levels[i];
            const distance = i / (levels.length - 1) - this.pointer;
            const influence = this.hover * Math.exp(-(distance ** 2) * 13);
            const adjacent = ((levels[i - 1] ?? band) + (levels[i + 1] ?? band)) / 2;
            const outer = ((levels[i - 2] ?? band) + (levels[i + 2] ?? band)) / 2;
            const neighbors = adjacent * 0.73 + outer * 0.27;
            const value = band + (neighbors - band) * (0.18 + this.hover * 0.38 + influence * 0.30);
            const target = value ** 1.65;
            const current = this.heights[i];
            const rate = target > current ? 24 - this.hover * 13 : 9 - this.hover * 4;
            const level = this.heights[i] = damp(current, target, rate, delta);
            const ripple = reducedMotion ? 0 : influence * (
                Math.cos(distance * 23 - time * 5.2) * (7 + 24 * level) +
                Math.sin(distance * 39 + time * 3.1) * (3 + 6 * level) +
                this.pointerDepth * 20
            );
            const rise = 2 + this.amplitude * level * (1 + influence * 0.16);
            const fall = 2 + (rise - 2) * 0.57;
            const x = this.left + i * step + (step - barWidth) / 2;
            ctx.roundRect(x, this.center - rise + ripple, barWidth, rise + fall, barWidth / 2);
        }
        ctx.globalAlpha = 0.96;
        ctx.fill();
        ctx.globalAlpha = 1;
    }
}
