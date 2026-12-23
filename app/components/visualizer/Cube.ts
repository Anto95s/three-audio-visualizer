import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { damp, type AudioBands } from "./AudioBands";

const vertexShader = `
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vView;
    void main() {
        vUv = uv;
        vNormal = normalMatrix * normal;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        vView = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
    }
`;

const fragmentShader = `
    uniform sampler2D cover;
    uniform vec3 accent;
    uniform float artAspect;
    uniform float bass;
    uniform float flash;
    varying vec2 vUv;
    varying vec3 vNormal;
    varying vec3 vView;

    void main() {
        vec2 uv = (vUv - 0.5) * vec2(min(1.0, 1.0 / artAspect), min(1.0, artAspect)) + 0.5;
        vec3 art = texture2D(cover, uv).rgb;
        vec3 normal = normalize(vNormal);
        vec3 view = normalize(vView);
        vec3 light = normalize(vec3(-0.45, 0.7, 0.85));
        float diffuse = max(dot(normal, light), 0.0);
        float rim = pow(1.0 - clamp(dot(view, normal), 0.0, 1.0), 2.4);
        float sheen = pow(max(dot(normal, normalize(light + view)), 0.0), 20.0);
        float edge = min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y));
        float bevel = 1.0 - smoothstep(0.002, 0.033, edge);
        vec3 color = art * (0.53 + 0.47 * diffuse);
        color += accent * (rim * 0.21 + bevel * (0.16 + 0.2 * bass + 0.48 * flash));
        color += vec3(0.16) * sheen * (0.5 + flash);
        gl_FragColor = vec4(color, 1.0);
        #include <colorspace_fragment>
    }
`;

export class Cube {
    private readonly renderer: THREE.WebGLRenderer;
    private readonly scene = new THREE.Scene();
    private readonly camera = new THREE.PerspectiveCamera(42, 1, 0.1, 30);
    private readonly uniforms = {
        cover: { value: new THREE.DataTexture(new Uint8Array([79, 63, 117, 255]), 1, 1) as THREE.Texture },
        accent: { value: new THREE.Color("#c4a8ff") },
        artAspect: { value: 1 },
        bass: { value: 0 },
        flash: { value: 0 },
    };
    private readonly mesh = new THREE.Mesh(
        new RoundedBoxGeometry(1.58, 1.58, 1.58, 3, 0.071),
        new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: this.uniforms })
    );
    private readonly base = new THREE.Group();
    private readonly ray = new THREE.Raycaster();
    private readonly pointer = new THREE.Vector2();
    private readonly velocity = new THREE.Vector3();
    private readonly axis = new THREE.Vector3();
    private readonly rotationStep = new THREE.Quaternion();
    private readonly dragVelocity = new THREE.Vector3();
    private drag: {
        id: number;
        startX: number;
        startY: number;
        x: number;
        y: number;
        lastMove: number;
        moved: boolean;
    } | null = null;
    private scale = 1;

    constructor(container: HTMLElement, private readonly reducedMotion: MediaQueryList) {
        this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
        this.uniforms.cover.value.needsUpdate = true;
        this.camera.position.z = 5;
        this.camera.updateMatrixWorld();
        this.mesh.rotation.set(0.33, -0.52, -0.09);
        this.base.add(this.mesh);
        this.scene.add(this.base);

        const canvas = this.renderer.domElement;
        canvas.className = "cube-canvas";
        canvas.setAttribute("aria-label", "Spin the album cube. Drag to rotate.");
        canvas.setAttribute("role", "button");
        canvas.tabIndex = 0;
        canvas.addEventListener("pointerdown", (event) => this.startDrag(event));
        canvas.addEventListener("pointermove", (event) => this.moveDrag(event));
        canvas.addEventListener("pointerup", (event) => this.finishDrag(event));
        canvas.addEventListener("lostpointercapture", (event) => this.finishDrag(event));
        canvas.addEventListener("keydown", (event) => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                this.spin(0, 0);
            }
        });
        container.append(canvas);
    }

    private hitCube(event: MouseEvent) {
        const bounds = this.renderer.domElement.getBoundingClientRect();
        this.pointer.set(
            (event.clientX - bounds.left) / bounds.width * 2 - 1,
            1 - (event.clientY - bounds.top) / bounds.height * 2
        );
        this.mesh.updateWorldMatrix(true, false);
        this.ray.setFromCamera(this.pointer, this.camera);
        return this.ray.intersectObject(this.mesh).length > 0;
    }

    private startDrag(event: PointerEvent) {
        if (event.button !== 0 || this.drag || !this.hitCube(event)) return;
        const { pointerId, clientX, clientY, timeStamp } = event;
        this.drag = {
            id: pointerId, startX: clientX, startY: clientY, x: clientX, y: clientY,
            lastMove: timeStamp, moved: false,
        };
        this.velocity.set(0, 0, 0);
        this.dragVelocity.set(0, 0, 0);
        this.renderer.domElement.setPointerCapture(pointerId);
        this.renderer.domElement.style.cursor = "grabbing";
    }

    private moveDrag(event: PointerEvent) {
        const drag = this.drag;
        if (!drag) {
            this.renderer.domElement.style.cursor = this.hitCube(event) ? "grab" : "";
            return;
        }
        if (event.pointerId !== drag.id) return;
        if (!drag.moved && Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 5) return;
        drag.moved = true;

        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        const elapsed = Math.max(8, event.timeStamp - drag.lastMove) / 1000;
        this.axis.set(dy, dx, 0).multiplyScalar(0.012);
        this.dragVelocity.lerp(this.axis.clone().divideScalar(elapsed).clampLength(0, 11), 0.65);
        this.rotate(this.axis, 1);
        drag.x = event.clientX;
        drag.y = event.clientY;
        drag.lastMove = event.timeStamp;
    }

    private finishDrag(event: PointerEvent) {
        const drag = this.drag;
        if (!drag || drag.id !== event.pointerId) return;
        this.drag = null;
        this.renderer.domElement.style.cursor = this.hitCube(event) ? "grab" : "";
        if (event.type !== "pointerup") return;
        if (!drag.moved) {
            this.spin(this.pointer.x, this.pointer.y);
        } else if (!this.reducedMotion.matches) {
            const carry = Math.max(0, 1 - (event.timeStamp - drag.lastMove) / 100);
            this.velocity.copy(this.dragVelocity).multiplyScalar(carry);
        }
    }

    private rotate(axis: THREE.Vector3, delta: number) {
        const angle = axis.length() * delta;
        this.rotationStep.setFromAxisAngle(axis.normalize(), angle);
        this.mesh.quaternion.premultiply(this.rotationStep).normalize();
    }

    private spin(x: number, y: number) {
        this.velocity.set(-y * 14 + 0.8, x * 14 + (x < 0 ? -2.7 : 2.7), x * -2);
        this.uniforms.flash.value = 1;
    }

    show(visible: boolean) {
        const canvas = this.renderer.domElement;
        if (this.drag && canvas.hasPointerCapture(this.drag.id)) canvas.releasePointerCapture(this.drag.id);
        this.drag = null;
        canvas.style.cursor = "";
        canvas.hidden = !visible;
        this.velocity.set(0, 0, 0);
        this.uniforms.flash.value = 0;
    }

    layout(width: number, height: number, center: number, room: number) {
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        this.renderer.setSize(width, height, false);
        this.camera.aspect = width / height;
        this.camera.updateProjectionMatrix();

        const worldHeight = 2 * this.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
        this.base.position.y = (0.5 - center / height) * worldHeight;
        this.base.scale.setScalar(Math.min(width * 0.63, room * 1.7, 420) * worldHeight / (height * 2.8));
    }

    clearCover() {
        this.uniforms.cover.value.dispose();
        this.uniforms.cover.value = new THREE.DataTexture(new Uint8Array([79, 63, 117, 255]), 1, 1);
        this.uniforms.cover.value.needsUpdate = true;
        this.uniforms.flash.value = 0;
        this.uniforms.bass.value = 0;
        this.velocity.set(0, 0, 0);
    }

    setCover(image: HTMLImageElement, accent: string) {
        const texture = new THREE.Texture(image);
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = Math.min(4, this.renderer.capabilities.getMaxAnisotropy());
        texture.needsUpdate = true;
        this.uniforms.cover.value.dispose();
        this.uniforms.cover.value = texture;
        this.uniforms.artAspect.value = image.naturalWidth / image.naturalHeight;
        this.uniforms.accent.value.set(accent);
    }

    draw(audio: AudioBands | null, delta: number, time: number) {
        const bass = audio?.bass ?? 0;
        const beat = audio?.beat ?? 0;
        const still = this.reducedMotion.matches;
        if (!still && !this.drag) {
            this.axis.set(
                0.12 + Math.sin(time * 0.7) * 0.11 + this.velocity.x,
                0.34 + bass * 0.34 + this.velocity.y,
                0.06 + (audio?.mid ?? 0) * 0.10 + this.velocity.z
            );
            this.rotate(this.axis, delta);
        }

        this.velocity.multiplyScalar(Math.exp(-4.3 * delta));
        this.uniforms.flash.value = damp(this.uniforms.flash.value, 0, 4.5, delta);
        this.uniforms.bass.value = bass;
        this.scale = damp(this.scale, still ? 1 : 1 + bass * 0.07 + beat * 0.09, 13, delta);
        this.mesh.scale.setScalar(this.scale);
        this.renderer.render(this.scene, this.camera);
    }
}
