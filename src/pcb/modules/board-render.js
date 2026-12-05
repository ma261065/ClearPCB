import * as THREE from '../../../assets/vendor/three.module.js';
import { ArcballController } from '../../shared/3d/ArcballController.js';
import { BOARD_THICKNESS, RENDER_SAMPLES_MIN, RENDER_SAMPLES_MAX, RENDER_SAMPLES_DEFAULT,
    RENDER_RESOLUTIONS, RENDER_RESOLUTION_DEFAULT, RENDER_TILE_SIZE, RENDER_MAX_PIXELS,
    RENDER_BACKGROUNDS, RENDER_BACKGROUND_DEFAULT, RENDER_REFLECTIVITY_DEFAULT } from './board3d-params.js';
import { createSurfaceTextures, groupBoardEdges, addSurfaceUVs, addVertexColorAlpha, makeRenderMaterial, createStudioEnvironment } from './board-render-materials.js';

/** @typedef {import('./board3d-scene.js').ThreeScene} ThreeScene */
/** @typedef {'preview'|'preparing'|'rendering'|'finishing'|'complete'|'error'} RenderState */
/** @typedef {'adjust'|'render'|'view'} RenderMode */
/** @typedef {{state: RenderState, mode: RenderMode, message: string, samples: number, elapsedMs: number}} RenderProgress */
/**
 * @typedef {import('../../../assets/vendor/pathtracer.module.js').DenoiseMaterial & {uniforms: {
 * sigma: {value: number}, kSigma: {value: number}, threshold: {value: number},
 * map: {value: THREE.WebGLRenderTarget['texture']|null}}}} RenderDenoiser
 */

/** A disposable render snapshot; the editing viewer's geometry/materials stay untouched. */
export class BoardRender {
    /**
     * @param {HTMLCanvasElement} canvas
     * @param {(progress: RenderProgress) => void} onProgress
     */
    constructor(canvas, onProgress) {
        this.canvas = canvas;
        this.onProgress = onProgress;
        // Path tracing supplies its own antialiasing; MSAA only wastes a large screen buffer.
        this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
        if (!this.renderer.getContext().getExtension('EXT_color_buffer_float')) {
            this.renderer.dispose();
            throw new Error('This GPU does not support the floating-point render targets required for path tracing.');
        }
        Object.assign(this.renderer.debug, {
            onShaderError() { throw new Error('The path-tracing shader could not compile on this GPU.'); },
        });
        this.renderer.setPixelRatio(1);
        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1;
        this.scene = new THREE.Scene();
        this.previewScene = new THREE.Scene();
        this.boardRoot = new THREE.Group();
        this.studio = new THREE.Group();
        this.scene.add(this.boardRoot, this.studio);
        this.bounds = new THREE.Box3();
        this.textures = createSurfaceTextures();
        const FloorMesh = /** @type {typeof THREE.Mesh & {new(geometry: THREE.BufferGeometry, material: THREE.MeshStandardMaterial):
            THREE.Mesh & {position: THREE.Vector3, scale: THREE.Vector3, rotation: {x: number}}}} */ (THREE.Mesh);
        this.floorMaterial = new THREE.MeshPhysicalMaterial({ metalness: 0,
            map: this.textures.floorColor, normalMap: this.textures.floorNormal,
            roughnessMap: this.textures.floorRoughness });
        this.floorMaterial.normalScale.set(0.2, 0.2);
        this.floor = new FloorMesh(new THREE.PlaneGeometry(1, 1), this.floorMaterial);
        /** @type {keyof typeof RENDER_BACKGROUNDS} */
        this.background = RENDER_BACKGROUND_DEFAULT;
        this.reflectivity = RENDER_REFLECTIVITY_DEFAULT;
        this.applyBackground(this.background);
        this.studio.add(this.floor);
        this.softboxes = [
            new THREE.RectAreaLight(0xfff5e8, 6, 1, 1),
            new THREE.RectAreaLight(0xdce8ff, 0.6, 1, 1),
            new THREE.RectAreaLight(0xffffff, 0.8, 1, 1),
        ];
        this.softboxIntensities = this.softboxes.map(light => light.intensity);
        this.studio.add(...this.softboxes);
        this.highlight = /** @type {THREE.SpotLight & {position: THREE.Vector3}} */ (new THREE.SpotLight(0xfff3df));
        Object.assign(this.highlight, { radius: 0, angle: Math.PI / 7, penumbra: 1 });
        this.studio.add(this.highlight, this.highlight.target);
        this.studio.visible = false;
        this.camera = /** @type {THREE.PerspectiveCamera & {position: THREE.Vector3}} */ (new THREE.PerspectiveCamera(45, 1, 0.01, 20000));
        this.controls = new ArcballController(this.camera, canvas);
        this.previewMaterial = new THREE.MeshBasicMaterial({ color: '#1e2924', side: THREE.DoubleSide,
            polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
        this.edgeMaterial = new THREE.LineBasicMaterial({ color: '#91bca8', transparent: true, opacity: 0.7 });
        /** @type {ThreeScene|null} */
        this.source = null;
        /** @type {import('../../../assets/vendor/pathtracer.module.js').WebGLPathTracer|null} */
        this.tracer = null;
        /** @type {THREE.DataTexture|null} */
        this.environment = null;
        /** @type {RenderDenoiser|null} */
        this.denoiseMaterial = null;
        /** @type {import('../../../assets/vendor/pathtracer.module.js').FullScreenQuad|null} */
        this.denoiseQuad = null;
        /** @type {THREE.WebGLRenderTarget|null} */
        this.denoisedTarget = null;
        this.denoisedReady = false;
        /** @type {(() => void)|null} */
        this.cancelGpuWait = null;
        this.active = false;
        this.disposed = false;
        this.dirty = true;
        this.cameraInitialized = false;
        this.version = 0;
        this.samples = 0;
        this.targetSamples = RENDER_SAMPLES_DEFAULT;
        this.outputResolution = RENDER_RESOLUTION_DEFAULT;
        this.supersampling = false;
        /** @type {{width: number, height: number, renderWidth: number, renderHeight: number}|null} */
        this.renderSize = null;
        /** @type {RenderState} */
        this.state = 'preview';
        this.message = '';
        /** @type {number|null} */
        this.startedAt = null;
        this.elapsedMs = 0;
        this.elapsedTimer = 0;
        /** @type {Window|null} */
        this.timerWindow = null;
        this.frame = 0;
        this.interacting = false;
        this.controls.addEventListener('start', () => {
            this.interacting = true;
            this.preview('Camera changed. Click Render when ready.');
        });
        this.controls.addEventListener('change', () => this.schedulePreview());
        this.controls.addEventListener('end', () => {
            this.interacting = false;
            this.schedulePreview();
        });
        this.resizeObserver = new ResizeObserver(() => this.resize());
        this.resizeObserver.observe(canvas);
        canvas.addEventListener('webglcontextlost', this.onContextLost = (/** @type {Event} */ event) => {
            event.preventDefault();
            this.fail(new Error('GPU/WebGL context lost; the GPU may have reset. Reload the page and use a lower output resolution or turn off 2x AA.'));
        });
    }

    /** @param {RenderState} state @param {string} message */
    report(state, message) {
        this.state = state;
        this.message = message;
        const enabled = this.active && this.mode === 'adjust';
        if (!enabled) {
            this.controls.cancelInteraction();
            this.interacting = false;
        }
        this.controls.enabled = enabled;
        if (!this.busy) this.stopTimer();
        this.publishProgress();
    }

    get busy() { return this.state === 'preparing' || this.state === 'rendering' || this.state === 'finishing'; }

    /** @returns {RenderMode} */
    get mode() { return this.busy ? 'render' : this.state === 'complete' ? 'view' : 'adjust'; }

    publishProgress() {
        if (this.timerWindow && this.startedAt !== null) this.elapsedMs = performance.now() - this.startedAt;
        const seconds = Math.floor(this.elapsedMs / 1000);
        const elapsed = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
        const message = this.startedAt !== null ? `${this.message} · Elapsed ${elapsed}` : this.message;
        this.onProgress({ state: this.state, mode: this.mode, message, samples: this.samples, elapsedMs: this.elapsedMs });
    }

    startTimer() {
        this.startedAt = performance.now();
        this.elapsedMs = 0;
        this.timerWindow = this.hostWindow;
        this.elapsedTimer = this.timerWindow.setInterval(() => this.publishProgress(), 1000);
    }

    stopTimer() {
        if (!this.timerWindow) return;
        this.timerWindow.clearInterval(this.elapsedTimer);
        this.timerWindow = null;
        this.elapsedTimer = 0;
        if (this.startedAt !== null) this.elapsedMs = performance.now() - this.startedAt;
    }

    /** @param {unknown} error */
    fail(error) {
        console.error('Board render failed:', error);
        this.stop();
        this.clearDenoisedImage();
        this.samples = 0;
        this.report('error', `Render failed: ${error instanceof Error ? error.message : String(error)}`);
    }

    stop() {
        this.stopTimer();
        this.version++;
        if (this.frame) this.hostWindow.cancelAnimationFrame(this.frame);
        this.frame = 0;
        this.cancelGpuWait?.();
    }

    get hostWindow() { return this.canvas.ownerDocument.defaultView || window; }

    /** @param {number} version @returns {Promise<boolean>} */
    waitForGpu(version) {
        const gl = this.renderer.getContext();
        const win = this.hostWindow;
        return new Promise((resolve, reject) => {
            const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            if (!sync) { reject(new Error('Cannot monitor GPU progress. Reload the page and try a lower output resolution.')); return; }
            let timer = 0;
            const cleanup = () => {
                win.clearTimeout(timer);
                gl.deleteSync(sync);
                this.cancelGpuWait = null;
            };
            const cancel = () => { cleanup(); resolve(false); };
            this.cancelGpuWait = cancel;
            const poll = () => {
                if (version !== this.version || this.disposed || !this.active) { cancel(); return; }
                const status = gl.clientWaitSync(sync, 0, 0);
                if (status === gl.WAIT_FAILED) {
                    cleanup();
                    reject(new Error('GPU progress check failed. Reload the page and try a lower output resolution.'));
                } else if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
                    cleanup();
                    resolve(true);
                } else timer = win.setTimeout(poll, 8);
            };
            gl.flush();
            timer = win.setTimeout(poll, 0);
        });
    }

    clearDenoisedImage() {
        this.denoisedTarget?.dispose();
        this.denoisedTarget = null;
        this.denoisedReady = false;
    }

    /** @param {number} samples */
    setTargetSamples(samples) {
        if (!Number.isInteger(samples) || samples < RENDER_SAMPLES_MIN || samples > RENDER_SAMPLES_MAX) {
            throw new RangeError(`Render samples must be an integer from ${RENDER_SAMPLES_MIN} to ${RENDER_SAMPLES_MAX}.`);
        }
        this.targetSamples = samples;
        if (this.state === 'preview') this.preview();
    }

    /** @param {number} resolution @param {boolean} supersampling */
    setOutputOptions(resolution, supersampling) {
        if (!Number.isInteger(resolution) || resolution < 1 || resolution > Math.max(...RENDER_RESOLUTIONS)) {
            throw new RangeError(`Output resolution must be an integer from 1 to ${Math.max(...RENDER_RESOLUTIONS)} pixels.`);
        }
        this.outputResolution = resolution;
        this.supersampling = supersampling;
        if (this.state === 'preview') this.preview();
    }

    /** @param {string} background */
    setBackground(background) {
        if (background !== 'light' && background !== 'dark') throw new RangeError('Render background must be Light or Dark.');
        this.background = background;
        if (this.mode === 'adjust') {
            this.preview();
        }
    }

    /** @param {number} reflectivity */
    setReflectivity(reflectivity) {
        if (!Number.isInteger(reflectivity) || reflectivity < 0 || reflectivity > 100) {
            throw new RangeError('Background reflectivity must be an integer from 0 to 100.');
        }
        this.reflectivity = reflectivity;
        if (this.mode === 'adjust') this.preview();
    }

    /** @param {keyof typeof RENDER_BACKGROUNDS} background @param {number} [reflectivity] */
    applyBackground(background, reflectivity = this.reflectivity) {
        const preset = RENDER_BACKGROUNDS[background];
        this.scene.background = new THREE.Color(preset.background);
        this.previewScene.background = this.scene.background;
        const amount = reflectivity / 100;
        this.floorMaterial.color.set(preset.floor);
        this.floorMaterial.roughness = preset.roughness * (1 - amount) + 0.5 * amount;
        this.floorMaterial.specularIntensity = preset.specularIntensity;
        this.floorMaterial.reflectivity = amount;
    }

    getRenderSize() {
        const width = Math.max(1, this.canvas.clientWidth), height = Math.max(1, this.canvas.clientHeight);
        const scale = this.outputResolution / Math.max(width, height);
        const outputWidth = Math.max(1, Math.round(width * scale));
        const outputHeight = Math.max(1, Math.round(height * scale));
        const factor = this.supersampling ? 2 : 1;
        const renderWidth = outputWidth * factor, renderHeight = outputHeight * factor;
        if (renderWidth * renderHeight > RENDER_MAX_PIXELS) {
            throw new Error(`The requested ${renderWidth} x ${renderHeight} render exceeds the ${RENDER_MAX_PIXELS.toLocaleString()}-pixel GPU safety limit. Use 2048 without 2x AA, or 1024 with 2x AA.`);
        }
        const gl = this.renderer.getContext();
        const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
        const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
            viewport[0], viewport[1]);
        if (renderWidth > limit || renderHeight > limit) {
            throw new Error(`The requested ${renderWidth} x ${renderHeight} render exceeds this GPU's ${limit}-pixel limit. Choose a lower output resolution or turn off 2x AA.`);
        }
        return { width: outputWidth, height: outputHeight, renderWidth, renderHeight };
    }

    /** @param {ThreeScene} source */
    setSource(source) {
        this.source = source;
        this.dirty = true;
        this.stop();
        this.samples = 0;
        this.preview('Board updated. Position the wireframe, then click Render.');
    }

    /** @param {boolean} active */
    setActive(active) {
        if (!active && this.busy) this.stopRendering();
        this.active = active;
        this.controls.enabled = active && this.mode === 'adjust';
        if (active) {
            this.resize();
            if (this.mode !== 'adjust') this.publishProgress();
        } else {
            this.interacting = false;
            this.controls.cancelInteraction();
            this.stop();
        }
    }

    resize() {
        if (!this.active || this.disposed) return;
        this.controls.handleResize();
        if (this.mode === 'adjust') this.preview();
        else if (this.mode === 'view') this.present();
    }

    /** @param {string} [message] */
    preview(message = `Position the wireframe, then click Render. ${this.targetSamples} ${this.targetSamples === 1 ? 'sample' : 'samples'}; ${this.outputResolution} px long edge${this.supersampling ? '; 2x AA' : ''}.`) {
        this.stop();
        this.startedAt = null;
        this.elapsedMs = 0;
        this.samples = 0;
        this.renderSize = null;
        this.clearDenoisedImage();
        this.studio.visible = false;
        this.applyBackground(this.background);
        if (this.active) {
            const width = Math.max(1, this.canvas.clientWidth), height = Math.max(1, this.canvas.clientHeight);
            const scale = Math.min(1, 1024 / width, 768 / height);
            this.renderer.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), false);
            this.camera.aspect = width / height;
            this.camera.updateProjectionMatrix();
        }
        this.report('preview', message);
        this.schedulePreview();
    }

    schedulePreview() {
        if (!this.active || this.disposed || this.frame) return;
        this.frame = this.hostWindow.requestAnimationFrame(() => {
            this.frame = 0;
            try { this.drawPreview(); } catch (error) { this.fail(error); }
        });
    }

    drawPreview() {
        if (!this.active || this.disposed || this.state !== 'preview') return;
        if (this.dirty) this.snapshot();
        this.controls.update();
        this.studio.visible = false;
        this.renderer.render(this.previewScene, this.camera);
        if (this.interacting) this.schedulePreview();
    }

    clearSnapshot() {
        for (const child of [...this.previewScene.children]) {
            this.previewScene.remove(child);
            if (child instanceof THREE.LineSegments) child.geometry.dispose();
        }
        for (const child of [...this.boardRoot.children]) {
            this.boardRoot.remove(child);
            if (child instanceof THREE.Mesh) {
                child.geometry.dispose();
                for (const material of Array.isArray(child.material) ? child.material : [child.material]) material.dispose();
            }
        }
    }

    snapshot() {
        const source = this.source;
        if (!source) return;
        this.clearSnapshot();
        source.root.updateMatrixWorld(true);
        for (const original of source.root.children) {
            if (!(original instanceof THREE.Mesh) || !original.visible) continue;
            const geometry = original.geometry.clone();
            const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
            // Raster depth bias does not exist for rays: physically separate the
            // board's paint layers by a few microns on each side.
            if (original.renderOrder && normal) {
                for (let i = 0; i < position.count; i++) {
                    const y = position.getY(i);
                    const side = y >= BOARD_THICKNESS / 2 ? 1 : -1;
                    position.setY(i, y + side * Math.abs(normal.getY(i)) * original.renderOrder * 0.002);
                }
            }
            addSurfaceUVs(geometry);
            addVertexColorAlpha(geometry);
            /** @type {Pick<THREE.MeshStandardMaterial, 'color'|'vertexColors'|'opacity'|'transparent'>} */
            const substrateMaterial = source.boardMaterial;
            const boardEdges = original.material === substrateMaterial && groupBoardEdges(geometry);
            /**
             * @param {Pick<THREE.MeshStandardMaterial, 'color'|'vertexColors'|'opacity'|'transparent'>} material
             * @param {number} index
             */
            const convert = (material, index) => {
                /** @type {import('./board-render-materials.js').RenderSurface} */
                const surface = boardEdges && index === 1 ? 'board-edge'
                    : material === source.maskCoatMaterial ? 'mask'
                    : material === source.boardMaterial || material === source.maskOpeningMaterial ? 'board'
                    : material === source.padMaterial || material === source.viaMaterial ? 'pad'
                    : material === source.copperMaterial ? 'copper'
                    : material === source.silkMaterial || material === source.textMaterial ? 'silk' : 'component';
                const group = geometry.groups.find((/** @type {{materialIndex: number, start: number}} */ group) => group.materialIndex === index);
                const start = group?.start || 0;
                const vertex = geometry.index ? geometry.index.getX(start) : start;
                const color = new THREE.Color(1, 1, 1);
                const colors = geometry.getAttribute('color');
                if (material.vertexColors && colors) color.fromBufferAttribute(colors, vertex);
                return makeRenderMaterial(material, surface, color, this.textures);
            };
            const materials = Array.isArray(original.material)
                ? original.material.map(convert) : boardEdges
                    ? [convert(original.material, 0), convert(original.material, 1)] : convert(original.material, 0);
            const mesh = new THREE.Mesh(geometry, materials);
            mesh.applyMatrix4(original.matrixWorld);
            this.boardRoot.add(mesh);
            // Only board and component shapes belong in the positioning view:
            // omit copper, pads, silk and stacked mask coats, and suppress
            // coplanar triangulation edges rather than drawing every triangle.
            if (original.renderOrder === 0) {
                const fill = new THREE.Mesh(geometry, this.previewMaterial);
                fill.applyMatrix4(original.matrixWorld);
                const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 30), this.edgeMaterial);
                edges.name = original.name;
                edges.applyMatrix4(original.matrixWorld);
                this.previewScene.add(fill, edges);
            }
        }
        if (!this.cameraInitialized && source.root.children.length) {
            this.camera.copy(source.camera);
            this.camera.aspect = this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
            this.camera.updateProjectionMatrix();
            this.controls.target.copy(source.controls.target);
            this.cameraInitialized = true;
        }
        const bounds = this.bounds.setFromObject(this.boardRoot);
        if (!bounds.isEmpty()) {
            this.controls.setBounds(bounds);
        }
        this.dirty = false;
    }

    positionStudio() {
        const bounds = this.bounds;
        const center = bounds.getCenter(new THREE.Vector3());
        const span = bounds.getSize(new THREE.Vector3()).length();
        const side = this.camera.position.y >= BOARD_THICKNESS / 2 ? 1 : -1;
        this.floor.scale.setScalar(span * 200);
        this.textures.floorNormal.repeat.set(span * 200 / 12, span * 200 / 12);
        this.textures.floorColor.repeat.copy(this.textures.floorNormal.repeat);
        this.textures.floorRoughness.repeat.copy(this.textures.floorNormal.repeat);
        this.floor.rotation.x = -side * Math.PI / 2;
        this.floor.position.set(center.x,
            (side > 0 ? bounds.min.y : bounds.max.y) - side * Math.max(0.08, span * 0.001), center.z);
        const forward = this.camera.position.clone().sub(center);
        forward.y = 0;
        if (forward.lengthSq() < 1e-6) forward.set(0, 0, 1);
        forward.normalize();
        const right = new THREE.Vector3(forward.z, 0, -forward.x);
        const size = bounds.getSize(new THREE.Vector3());
        const target = /** @type {THREE.SpotLight['target'] & {position: THREE.Vector3}} */ (this.highlight.target);
        target.position.set(center.x + size.x * (right.x * 0.10 + forward.x * 0.34),
            side > 0 ? BOARD_THICKNESS : 0,
            center.z + size.z * (right.z * 0.10 + forward.z * 0.34));
        const eye = this.camera.position.clone().sub(target.position);
        const height = span * 0.8;
        const distance = height / Math.max(Math.abs(eye.y), eye.length() * 0.2);
        // Reflect the view direction about the board normal so this light
        // produces a specular highlight at its front-right target.
        this.highlight.position.copy(target.position).addScaledVector(eye.setY(0), -distance);
        this.highlight.position.y += side * height;
        this.highlight.intensity = this.highlight.position.distanceToSquared(target.position) * 0.69640284375;
        Object.assign(this.highlight, { radius: span * 0.09 });
        this.camera.updateMatrixWorld();
        const reflection = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * this.floor.position.y, 0);
        const projection = this.camera.projectionMatrix.clone().multiply(this.camera.matrixWorldInverse).multiply(reflection);
        const e = projection.elements;
        for (const [index, [x, y, z, width, height]] of [
            [-0.55, 0.85, 0.85, 0.9, 0.65], [0.9, 1.1, -0.4, 1.0, 0.8], [0.2, 0.9, -1.2, 0.5, 0.9],
        ].entries()) {
            const light = /** @type {THREE.RectAreaLight & {position: THREE.Vector3}} */ (this.softboxes[index]);
            light.position.copy(center).addScaledVector(right, x * span).addScaledVector(forward, z * span);
            light.position.y += side * y * span;
            light.width = width * span;
            light.height = height * span;
            const distanceSq = light.position.distanceToSquared(center);
            const radius = Math.hypot(light.width, light.height) / 2 + span * 0.05;
            let shortest = Infinity;
            const shift = new THREE.Vector3();
            // Move the entire emitter outside a side of the floor's mirrored
            // frustum. Keep its height, and exclude its environment image too.
            for (const axis of [0, 1]) for (const sign of [-1, 1]) {
                const plane = new THREE.Plane();
                plane.normal.set(e[3] + sign * e[axis], e[7] + sign * e[axis + 4], e[11] + sign * e[axis + 8]);
                plane.constant = e[15] + sign * e[axis + 12];
                plane.normalize();
                const horizontal = Math.hypot(plane.normal.x, plane.normal.z);
                if (horizontal < 1e-6) continue;
                const separation = Math.max(plane.distanceToPoint(light.position),
                    plane.normal.dot(light.position.clone().sub(center))) + radius;
                const distance = Math.max(0, separation) / horizontal;
                if (distance < shortest) {
                    shortest = distance;
                    shift.copy(plane.normal).setY(0).multiplyScalar(-distance / horizontal);
                }
            }
            if (!Number.isFinite(shortest)) throw new Error('Cannot place studio lights outside the reflected camera view.');
            light.position.add(shift);
            light.intensity = this.softboxIntensities[index] * light.position.distanceToSquared(center) / distanceSq;
            light.lookAt(center);
        }
        this.studio.visible = true;
    }

    fit() {
        if (this.mode !== 'adjust') return;
        if (this.dirty) this.snapshot();
        const bounds = this.bounds;
        if (bounds.isEmpty()) return;
        const center = bounds.getCenter(new THREE.Vector3());
        const radius = bounds.getSize(new THREE.Vector3()).length() / 2;
        const direction = this.camera.position.clone().sub(this.controls.target).normalize();
        this.controls.target.copy(center);
        this.camera.position.copy(center).addScaledVector(direction,
            radius / Math.sin(this.camera.fov * Math.PI / 360) * 1.15);
        this.preview();
    }

    async render() {
        if (!this.active || this.disposed || this.state === 'preparing' || this.state === 'rendering' || this.state === 'finishing') return;
        this.stop();
        this.clearDenoisedImage();
        const version = this.version;
        const targetSamples = this.targetSamples;
        const background = this.background;
        const reflectivity = this.reflectivity;
        const unit = targetSamples === 1 ? 'sample' : 'samples';
        this.samples = 0;
        this.startTimer();
        this.report('preparing', 'Preparing render and shaders…');
        try {
            const size = this.getRenderSize();
            const { WebGLPathTracer, DenoiseMaterial, FullScreenQuad } = await import('../../../assets/vendor/pathtracer.module.js');
            if (version !== this.version || this.disposed || !this.active) return;
            for (let frame = 0; frame < 2; frame++) {
                await new Promise(resolve => this.hostWindow.requestAnimationFrame(resolve));
                if (version !== this.version || this.disposed || !this.active) return;
            }
            if (this.dirty) this.snapshot();
            if (this.bounds.isEmpty()) throw new Error('The board is still loading. Try Render again when it is ready.');
            this.renderer.setSize(size.renderWidth, size.renderHeight, false);
            const gl = this.renderer.getContext();
            if (gl.drawingBufferWidth !== size.renderWidth || gl.drawingBufferHeight !== size.renderHeight) {
                throw new Error('The GPU could not allocate the requested render size. Choose a lower output resolution or turn off 2x AA.');
            }
            this.renderSize = size;
            this.camera.aspect = size.width / size.height;
            this.camera.updateProjectionMatrix();
            this.scene.overrideMaterial = null;
            this.applyBackground(background, reflectivity);
            this.positionStudio();
            this.environment?.dispose();
            this.environment = createStudioEnvironment(this.softboxes, this.bounds.getCenter(new THREE.Vector3()));
            this.scene.environment = this.environment;
            if (!this.tracer) {
                this.tracer = new WebGLPathTracer(this.renderer);
                this.tracer.bounces = 5;
                this.tracer.renderDelay = 0;
                this.tracer.minSamples = 1;
                this.tracer.fadeDuration = 0;
                this.tracer.renderToCanvas = false;
                this.denoiseMaterial = /** @type {RenderDenoiser} */ (new DenoiseMaterial({}));
                this.denoiseMaterial.uniforms.sigma.value = 2;
                this.denoiseMaterial.uniforms.kSigma.value = 1.5;
                this.denoiseMaterial.uniforms.threshold.value = 0.04;
                this.denoiseQuad = new FullScreenQuad(this.denoiseMaterial);
            }
            this.tracer.tiles.set(Math.ceil(size.renderWidth / RENDER_TILE_SIZE), Math.ceil(size.renderHeight / RENDER_TILE_SIZE));
            this.tracer.setScene(this.scene, this.camera);
            this.tracer.reset();
            const output = `${size.width} x ${size.height} px${size.renderWidth > size.width ? ' · 2x AA' : ''}`;
            this.report('rendering', `Rendering · 0/${targetSamples} ${unit} · ${output}`);
            const sample = async () => {
                this.frame = 0;
                if (version !== this.version || this.disposed || !this.active || !this.tracer) return;
                try {
                    this.tracer.renderSample();
                    this.samples = this.tracer.samples;
                    const complete = this.samples >= targetSamples;
                    if (this.samples >= 1) this.present();
                    else this.renderer.render(this.scene, this.camera);
                    this.report(complete ? 'finishing' : 'rendering',
                        `${complete ? 'Finishing image…' : this.tracer.isCompiling ? 'Compiling shaders…' : 'Rendering'} · ${Math.floor(this.samples)}/${targetSamples} ${unit} · ${output}`);
                    if (!await this.waitForGpu(version)) return;
                    if (complete) {
                        if (await this.finishImage(version)) {
                            this.report('complete', `Render complete · ${Math.floor(this.samples)}/${targetSamples} ${unit} · ${output}`);
                        }
                    } else this.frame = this.hostWindow.requestAnimationFrame(sample);
                } catch (error) {
                    if (version === this.version && !this.disposed) this.fail(error);
                }
            };
            this.frame = this.hostWindow.requestAnimationFrame(sample);
        } catch (error) {
            if (version === this.version && !this.disposed) this.fail(error);
        }
    }

    stopRendering() {
        if (!this.busy) return;
        this.stop();
        try {
            if (!this.denoisedReady) this.clearDenoisedImage();
            this.present();
            const size = this.renderSize;
            const output = size ? ` · ${size.width} x ${size.height} px${size.renderWidth > size.width ? ' · 2x AA' : ''}` : '';
            this.report('complete', this.samples >= 1
                ? `Render stopped · ${Math.floor(this.samples)} samples${output}. Image can be saved.`
                : 'Render stopped before the first sample. Click Render to try again, or Adjust to reposition.');
        } catch (error) {
            if (!this.disposed) this.fail(error);
        }
    }

    present() {
        if (this.samples < 1 || !this.tracer || !this.denoiseMaterial || !this.denoiseQuad) return;
        this.denoiseMaterial.uniforms.map.value = this.denoisedReady && this.denoisedTarget
            ? this.denoisedTarget.texture : this.tracer.target.texture;
        // A zero-radius pass copies HDR pixels through the same colour pipeline,
        // without filtering low-sample or progressively updating images.
        this.denoiseMaterial.uniforms.kSigma.value = 0;
        this.denoiseQuad.render(this.renderer);
    }

    /** @param {number} version @returns {Promise<boolean>} */
    async finishImage(version) {
        if (this.samples < 4) return true;
        if (!this.renderSize || !this.tracer || !this.denoiseMaterial || !this.denoiseQuad) {
            throw new Error('The rendered image is not ready for denoising.');
        }
        const { renderWidth: width, renderHeight: height } = this.renderSize;
        const target = new THREE.WebGLRenderTarget(width, height, {
            type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false,
            minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
        });
        this.clearDenoisedImage();
        this.denoisedTarget = target;
        target.scissorTest = true;
        for (let y = 0; y < height; y += RENDER_TILE_SIZE) {
            for (let x = 0; x < width; x += RENDER_TILE_SIZE) {
                target.scissor.set(x, y, Math.min(RENDER_TILE_SIZE, width - x), Math.min(RENDER_TILE_SIZE, height - y));
                this.denoiseMaterial.uniforms.map.value = this.tracer.target.texture;
                this.denoiseMaterial.uniforms.kSigma.value = 1.5;
                this.renderer.setRenderTarget(target);
                try { this.denoiseQuad.render(this.renderer); }
                finally { this.renderer.setRenderTarget(null); }
                this.present();
                if (!await this.waitForGpu(version)) return false;
            }
        }
        this.denoisedReady = true;
        this.present();
        return this.waitForGpu(version);
    }

    /** @param {(blob: Blob|null) => void} callback */
    captureBlob(callback) {
        if (!this.tracer || this.samples < 1 || !this.renderSize) throw new Error('Render an image before saving.');
        if (this.state !== 'complete') throw new Error('Stop the render or wait for it to finish before saving.');
        this.present();
        const output = this.canvas.ownerDocument.createElement('canvas');
        output.width = this.renderSize.width;
        output.height = this.renderSize.height;
        const context = output.getContext('2d');
        if (!context) throw new Error('Cannot create a canvas to encode the rendered PNG.');
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(this.canvas, 0, 0, output.width, output.height);
        output.toBlob(callback, 'image/png');
    }

    dispose() {
        this.disposed = true;
        this.active = false;
        this.stop();
        this.clearDenoisedImage();
        this.resizeObserver.disconnect();
        this.controls.dispose();
        this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
        this.tracer?.dispose();
        this.denoiseQuad?.dispose();
        this.denoiseMaterial?.dispose();
        this.environment?.dispose();
        this.clearSnapshot();
        this.floor.geometry.dispose();
        this.floor.material.dispose();
        for (const texture of Object.values(this.textures)) texture.dispose();
        for (const light of this.softboxes) light.dispose();
        this.highlight.dispose();
        this.previewMaterial.dispose();
        this.edgeMaterial.dispose();
        this.renderer.dispose();
    }
}
