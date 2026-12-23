import "./style/style.css";
import * as THREE from "three";
import { fragmentShader } from "./components/shader";

export default {
    material: null as THREE.ShaderMaterial | null,
    scene: null as THREE.Scene | null,
    camera: new THREE.Camera(),
    renderer: null as THREE.WebGLRenderer | null,
    time: 0,
    lastFrame: 0,

    render() {
        return `<div class="background-wrapper" aria-hidden="true"><canvas id="background-canvas"></canvas></div>`;
    },

    init() {
        const canvas = document.querySelector<HTMLCanvasElement>("#background-canvas")!;
        try {
            this.renderer = new THREE.WebGLRenderer({ canvas });
        } catch {
            canvas.hidden = true;
            return;
        }

        this.material = new THREE.ShaderMaterial({
            vertexShader: `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
            fragmentShader,
            uniforms: {
                u_resolution: { value: new THREE.Vector2() },
                u_time: { value: 0 },
                u_theme: { value: true },
                u_bass: { value: 0 },
                u_mid: { value: 0 },
                u_treble: { value: 0 },
                u_colorA: { value: new THREE.Color(0.36, 0.60, 0.94) },
                u_colorB: { value: new THREE.Color(0.60, 0.50, 0.86) },
            },
        });
        this.scene = new THREE.Scene();
        const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
        mesh.frustumCulled = false;
        this.scene.add(mesh);
    },

    layout(width: number, height: number) {
        if (!this.renderer || !this.material) return;
        this.renderer.setPixelRatio(0.8);
        this.renderer.setSize(width, height, false);
        this.renderer.getDrawingBufferSize(this.material.uniforms.u_resolution.value);
        this.lastFrame = 0;
    },

    reset() {
        this.time = 0;
        this.lastFrame = 0;
    },

    setColors(primary: string, secondary: string) {
        this.material?.uniforms.u_colorA.value.set(primary).convertLinearToSRGB();
        this.material?.uniforms.u_colorB.value.set(secondary).convertLinearToSRGB();
        this.lastFrame = 0;
    },

    draw(now: number, bass: number, mid: number, treble: number, reducedMotion: boolean) {
        if (!this.renderer || !this.material || !this.scene) return;
        const elapsed = this.lastFrame ? now - this.lastFrame : 0;
        if (this.lastFrame && (reducedMotion || elapsed < 1000 / 30)) return;
        this.lastFrame = now;
        this.time += reducedMotion ? 0 : Math.min(elapsed / 1000, 0.05) * (0.22 + bass * 0.2 + mid * 0.1);
        const uniforms = this.material.uniforms;
        uniforms.u_time.value = this.time;
        uniforms.u_bass.value = reducedMotion ? 0 : bass;
        uniforms.u_mid.value = reducedMotion ? 0 : mid;
        uniforms.u_treble.value = reducedMotion ? 0 : treble;
        this.renderer.render(this.scene, this.camera);
    },
};
