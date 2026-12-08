import * as THREE from '../../../assets/vendor/three.module.js';
import { ArcballController } from '../../shared/3d/ArcballController.js';
import { BOARD_THICKNESS, RENDER_SAMPLES_MIN, RENDER_SAMPLES_MAX, RENDER_SAMPLES_DEFAULT,
    RENDER_RESOLUTIONS, RENDER_RESOLUTION_DEFAULT, RENDER_TILE_SIZE,
    RENDER_GPU_TIMEOUT_MS, RENDER_PROGRESS_TIMEOUT_MS,
    RENDER_BACKGROUNDS, RENDER_BACKGROUND_DEFAULT, RENDER_REFLECTIVITY_DEFAULT,
    RENDER_SOLDERMASK_GLOSS_DEFAULT } from './board3d-params.js';
import { createSurfaceTextures, groupBoardEdges, addSurfaceUVs, addVertexColorAlpha, softenMaskVertexColors, makeRenderMaterial, createStudioEnvironment } from './board-render-materials.js';

/** @typedef {import('./board3d-scene.js').ThreeScene} ThreeScene */
/** @typedef {'preview'|'preparing'|'rendering'|'finishing'|'complete'|'error'} RenderState */
/** @typedef {'adjust'|'render'|'view'} RenderMode */
/** @typedef {{state: RenderState, mode: RenderMode, message: string, samples: number, progress: number, elapsedMs: number}} RenderProgress */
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
        this.floor = new FloorMesh(new THREE.PlaneGeometry(1, 1), this.floorMaterial);
        /** @type {keyof typeof RENDER_BACKGROUNDS} */
        this.background = RENDER_BACKGROUND_DEFAULT;
        this.reflectivity = RENDER_REFLECTIVITY_DEFAULT;
        /** @type {number|null} */
        this.floorRoughnessOverride = null;
        this.applyBackground(this.background);
        this.studio.add(this.floor);
        this.softboxes = [
            new THREE.RectAreaLight(0xfff9f2, 9, 1, 1),
            new THREE.RectAreaLight(0xe9f1ff, 3, 1, 1),
            new THREE.RectAreaLight(0xffffff, 1, 1, 1),
            new THREE.RectAreaLight(0xe6efff, 4, 1, 1),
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
        this.solderMaskGloss = RENDER_SOLDERMASK_GLOSS_DEFAULT;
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
            this.fail(new Error('GPU/WebGL context lost; the GPU may have reset. Reload the page and use a lower output resolution or turn off High Quality.'));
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
        const progress = this.state === 'preview' || this.state === 'error' ? 0
            : Math.min(1, Math.max(0, this.samples / this.targetSamples));
        this.onProgress({ state: this.state, mode: this.mode, message, samples: this.samples, progress, elapsedMs: this.elapsedMs });
    }

    /** @param {boolean} [reset] */
    startTimer(reset = true) {
        if (reset || this.startedAt === null) {
            this.startedAt = performance.now();
            this.elapsedMs = 0;
        }
        this.timerWindow = window;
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

    /** @param {string} phase @param {boolean} [checkFramebuffer] */
    checkGpuErrors(phase, checkFramebuffer = false) {
        const gl = this.renderer.getContext();
        const names = new Map([
            [gl.INVALID_ENUM, 'INVALID_ENUM'],
            [gl.INVALID_VALUE, 'INVALID_VALUE'],
            [gl.INVALID_OPERATION, 'INVALID_OPERATION'],
            [gl.INVALID_FRAMEBUFFER_OPERATION, 'INVALID_FRAMEBUFFER_OPERATION'],
            [gl.OUT_OF_MEMORY, 'OUT_OF_MEMORY'],
            [gl.CONTEXT_LOST_WEBGL, 'CONTEXT_LOST_WEBGL'],
        ]);
        const errors = new Set();
        if (gl.isContextLost()) errors.add('CONTEXT_LOST_WEBGL');
        if (checkFramebuffer && !gl.isContextLost()) {
            const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
            if (status !== gl.FRAMEBUFFER_COMPLETE) errors.add(`Incomplete framebuffer (0x${status.toString(16)})`);
        }
        // Drain flags, but never let a faulty driver trap the UI in a loop.
        for (let count = 0; count < 16; count++) {
            const error = gl.getError();
            if (error === gl.NO_ERROR) break;
            errors.add(names.get(error) || `Unknown error (0x${error.toString(16)})`);
            if (count === 15) errors.add('Error flags did not clear');
        }
        if (errors.size) {
            const size = this.renderSize;
            const output = size ? ` · ${size.renderWidth} x ${size.renderHeight} px` : '';
            throw new Error(`GPU error during ${phase} (${Math.floor(this.samples)}/${this.targetSamples} samples${output}): ${[...errors].join(', ')}. Reload the page and try a lower output resolution or turn off High Quality.`);
        }
    }

    /** @param {number} version @param {string} [phase] @returns {Promise<boolean>} */
    waitForGpu(version, phase = 'GPU work') {
        const gl = this.renderer.getContext();
        // Finishing must survive closing the pop-out that hosts the canvas.
        const win = window;
        return new Promise((resolve, reject) => {
            this.checkGpuErrors(phase);
            const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
            if (!sync) { reject(new Error('Cannot monitor GPU progress. Reload the page and try a lower output resolution.')); return; }
            const startedAt = performance.now();
            let timer = 0;
            const cleanup = () => {
                win.clearTimeout(timer);
                gl.deleteSync(sync);
                if (this.cancelGpuWait === cancel) this.cancelGpuWait = null;
            };
            const cancel = () => { cleanup(); resolve(false); };
            this.cancelGpuWait = cancel;
            const poll = () => {
                if (version !== this.version || this.disposed || (!this.active && this.state !== 'finishing')) { cancel(); return; }
                try {
                    const status = gl.clientWaitSync(sync, 0, 0);
                    if (status === gl.WAIT_FAILED) {
                        throw new Error('GPU progress check failed. Reload the page and try a lower output resolution.');
                    }
                    if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
                        this.checkGpuErrors(`${phase} completion`);
                        cleanup();
                        resolve(true);
                    } else if (performance.now() - startedAt >= RENDER_GPU_TIMEOUT_MS) {
                        throw new Error(`GPU work did not complete within ${RENDER_GPU_TIMEOUT_MS / 1000} seconds (at ${Math.floor(this.samples)}/${this.targetSamples} samples). The GPU may have stalled. Reload the page and try a lower output resolution or turn off High Quality.`);
                    } else timer = win.setTimeout(poll, 8);
                } catch (error) {
                    cleanup();
                    reject(error);
                }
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
            throw new RangeError('Floor reflectivity must be an integer from 0 to 100.');
        }
        this.reflectivity = reflectivity;
        if (this.mode === 'adjust') this.preview();
    }

    get floorRoughness() { return this.floorRoughnessOverride ?? Math.round(RENDER_BACKGROUNDS[this.background].roughness * 100); }

    /** @param {number} roughness */
    setFloorRoughness(roughness) {
        if (!Number.isInteger(roughness) || roughness < 0 || roughness > 100) {
            throw new RangeError('Floor roughness must be an integer from 0 to 100.');
        }
        this.floorRoughnessOverride = roughness;
        if (this.mode === 'adjust') this.preview();
    }

    /** @param {number} gloss */
    setSolderMaskGloss(gloss) {
        if (!Number.isInteger(gloss) || gloss < 0 || gloss > 100) {
            throw new RangeError('Soldermask gloss must be an integer from 0 to 100.');
        }
        if (gloss === this.solderMaskGloss) return;
        this.solderMaskGloss = gloss;
        this.dirty = true;
        if (this.mode === 'adjust') this.preview();
    }

    /** @param {keyof typeof RENDER_BACKGROUNDS} background @param {number} [reflectivity] @param {number} [roughness] */
    applyBackground(background, reflectivity = this.reflectivity, roughness = this.floorRoughness) {
        const preset = RENDER_BACKGROUNDS[background];
        this.scene.background = new THREE.Color(preset.background);
        this.previewScene.background = this.scene.background;
        const amount = reflectivity / 100;
        this.floorMaterial.color.set(preset.floor);
        this.floorMaterial.roughness = roughness / 100;
        const textured = roughness > 0;
        if ((this.floorMaterial.normalMap !== null) !== textured) this.floorMaterial.needsUpdate = true;
        this.floorMaterial.map = textured ? this.textures.floorColor : null;
        this.floorMaterial.normalMap = textured ? this.textures.floorNormal : null;
        this.floorMaterial.roughnessMap = textured ? this.textures.floorRoughness : null;
        const normalStrength = 0.2 * Math.min(1, roughness / (preset.roughness * 100));
        this.floorMaterial.normalScale.set(normalStrength, normalStrength);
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
        const gl = this.renderer.getContext();
        const viewport = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
        const limit = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),
            viewport[0], viewport[1]);
        if (renderWidth > limit || renderHeight > limit) {
            throw new Error(`The requested ${renderWidth} x ${renderHeight} render exceeds this GPU's ${limit}-pixel limit. Choose a lower output resolution or turn off High Quality.`);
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

    /** @param {boolean} active @param {boolean} [finishOnHide] */
    setActive(active, finishOnHide = false) {
        if (!active && this.busy) void this.stopRendering(finishOnHide);
        this.active = active;
        this.controls.enabled = active && this.mode === 'adjust';
        if (active) {
            this.resize();
            if (this.mode !== 'adjust') this.publishProgress();
        } else {
            this.interacting = false;
            this.controls.cancelInteraction();
            if (!finishOnHide || this.state !== 'finishing') this.stop();
        }
    }

    resize() {
        if (!this.active || this.disposed) return;
        this.controls.handleResize();
        if (this.mode === 'adjust') this.preview();
        else if (this.mode === 'view') {
            try {
                this.present();
                this.checkGpuErrors('Image presentation');
            } catch (error) { this.fail(error); }
        }
    }

    /** @param {string} [message] */
    preview(message = `Position the wireframe, then click Render. ${this.targetSamples} ${this.targetSamples === 1 ? 'sample' : 'samples'}; ${this.outputResolution} px long edge${this.supersampling ? '; High Quality' : ''}.`) {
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
            const photoData = /** @type {{photoComponentId?: string}} */ (original.userData);
            const componentId = typeof photoData.photoComponentId === 'string' ? photoData.photoComponentId : undefined;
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
            let vertexMask = false;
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
                if (surface === 'mask' && material.vertexColors) vertexMask = true;
                const group = geometry.groups.find((/** @type {{materialIndex: number, start: number}} */ group) => group.materialIndex === index);
                const start = group?.start || 0;
                const vertex = geometry.index ? geometry.index.getX(start) : start;
                const color = new THREE.Color(1, 1, 1);
                const colors = geometry.getAttribute('color');
                if (material.vertexColors && colors) color.fromBufferAttribute(colors, vertex);
                return makeRenderMaterial(material, surface, color, this.textures, componentId, this.solderMaskGloss);
            };
            const materials = Array.isArray(original.material)
                ? original.material.map(convert) : boardEdges
                    ? [convert(original.material, 0), convert(original.material, 1)] : convert(original.material, 0);
            if (vertexMask) {
                softenMaskVertexColors(geometry, source.maskCoatMaterial.color);
            }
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
        this.highlight.intensity = this.highlight.position.distanceToSquared(target.position) * 0.09;
        Object.assign(this.highlight, { radius: span * 0.2 });
        this.camera.updateMatrixWorld();
        const reflection = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * this.floor.position.y, 0);
        const projection = this.camera.projectionMatrix.clone().multiply(this.camera.matrixWorldInverse);
        const reflectedProjection = projection.clone().multiply(reflection);
        for (const [index, [x, y, z, width, height]] of [
            [-0.8, 0.6, -0.5, 0.65, 0.9], [0.15, 0.55, 1.2, 1.1, 0.65], [0.2, 0.9, -1.2, 0.5, 0.9],
            [1, 0.7, -0.65, 0.55, 1],
        ].entries()) {
            const light = /** @type {THREE.RectAreaLight & {position: THREE.Vector3}} */ (this.softboxes[index]);
            light.position.copy(center).addScaledVector(right, x * span).addScaledVector(forward, z * span);
            light.position.y += side * y * span;
            light.width = width * span;
            light.height = height * span;
            const distanceSq = light.position.distanceToSquared(center);
            const radius = Math.hypot(light.width, light.height) / 2 + span * 0.05;
            const windowLight = index === 0 || index === 3;
            let shortest = Infinity;
            const shift = new THREE.Vector3();
            // Move horizontally so emitters clear both frames without changing
            // their height or crossing through the floor.
            for (const axis of [0, 1]) for (const sign of [-1, 1]) {
                const planes = [projection, reflectedProjection].map(matrix => {
                    const e = matrix.elements;
                    const plane = new THREE.Plane();
                    plane.normal.set(e[3] + sign * e[axis], e[7] + sign * e[axis + 4], e[11] + sign * e[axis + 8]);
                    plane.constant = e[15] + sign * e[axis + 12];
                    return plane.normalize();
                });
                const direction = windowLight ? right.clone().multiplyScalar(index === 0 ? 1 : -1)
                    : planes[0].normal.clone().setY(0);
                const length = direction.length();
                if (length < 1e-6) continue;
                direction.divideScalar(length);
                const rate = planes[0].normal.dot(direction);
                if (rate < 1e-6) continue;
                const separation = Math.max(...planes.map(plane => Math.max(plane.distanceToPoint(light.position),
                    plane.normal.dot(light.position.clone().sub(center))))) + radius;
                const distance = Math.max(0, separation) / rate;
                if (distance < shortest) {
                    shortest = distance;
                    shift.copy(direction).multiplyScalar(-distance);
                }
            }
            if (!Number.isFinite(shortest)) throw new Error('Cannot place studio lights outside the camera view.');
            light.position.add(shift);
            const distanceRatio = light.position.distanceToSquared(center) / distanceSq;
            // At fixed height, sideways window movement also reduces the
            // cosine of the illumination angle on the horizontal board.
            light.intensity = this.softboxIntensities[index] * distanceRatio
                * (windowLight ? Math.sqrt(distanceRatio) : 1);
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
        const roughness = this.floorRoughness;
        const unit = targetSamples === 1 ? 'sample' : 'samples';
        this.samples = 0;
        this.startTimer();
        this.report('preparing', 'Preparing render and shaders…');
        try {
            this.checkGpuErrors('Render preparation');
            const size = this.getRenderSize();
            const { WebGLPathTracer, DenoiseMaterial, FullScreenQuad, PhysicalCamera } = await import('../../../assets/vendor/pathtracer.module.js');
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
                throw new Error('The GPU could not allocate the requested render size. Choose a lower output resolution or turn off High Quality.');
            }
            this.renderSize = size;
            this.camera.aspect = size.width / size.height;
            this.camera.updateProjectionMatrix();
            this.scene.overrideMaterial = null;
            this.applyBackground(background, reflectivity, roughness);
            this.positionStudio();
            this.environment?.dispose();
            this.environment = createStudioEnvironment(this.softboxes, this.bounds.getCenter(new THREE.Vector3()));
            this.scene.environment = this.environment;
            const renderCamera = new PhysicalCamera();
            renderCamera.copy(this.camera);
            const focus = this.bounds.getCenter(new THREE.Vector3());
            const boardSize = this.bounds.getSize(new THREE.Vector3());
            const towardCamera = this.camera.position.clone().sub(focus).setY(0).normalize();
            focus.x += towardCamera.x * boardSize.x * 0.2;
            focus.z += towardCamera.z * boardSize.z * 0.2;
            focus.y = this.camera.position.y >= BOARD_THICKNESS / 2 ? BOARD_THICKNESS : 0;
            renderCamera.focusDistance = Math.max(this.camera.near * 2,
                focus.sub(this.camera.position).dot(this.camera.getWorldDirection(new THREE.Vector3())));
            // The shader converts aperture mm to metres; PCB scene units are mm.
            renderCamera.bokehSize = boardSize.length() * 0.018 * 1000;
            renderCamera.apertureBlades = 0;
            renderCamera.apertureRotation = 0;
            renderCamera.anamorphicRatio = 1;
            renderCamera.updateMatrixWorld();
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
            this.tracer.setScene(this.scene, renderCamera);
            this.tracer.reset();
            this.checkGpuErrors('Render setup');
            const output = `${size.width} x ${size.height} px${size.renderWidth > size.width ? ' · High Quality' : ''}`;
            let lastProgressAt = performance.now();
            this.report('rendering', `Rendering · 0/${targetSamples} ${unit} · ${output}`);
            const sample = async () => {
                this.frame = 0;
                if (version !== this.version || this.disposed || !this.active || !this.tracer) return;
                try {
                    this.tracer.renderSample();
                    if (this.tracer.samples > this.samples) lastProgressAt = performance.now();
                    else if (performance.now() - lastProgressAt >= RENDER_PROGRESS_TIMEOUT_MS) {
                        throw new Error(`${this.tracer.isCompiling ? 'Shader compilation' : 'Rendering'} made no progress for ${RENDER_PROGRESS_TIMEOUT_MS / 1000} seconds (at ${Math.floor(this.samples)}/${targetSamples} samples). Reload the page and try a lower output resolution or turn off High Quality.`);
                    }
                    this.samples = this.tracer.samples;
                    const complete = this.samples >= targetSamples;
                    if (this.samples >= 1) this.present();
                    else this.renderer.render(this.scene, this.camera);
                    this.report(complete ? 'finishing' : 'rendering',
                        `${complete ? 'Finishing image…' : this.tracer.isCompiling ? 'Compiling shaders…' : 'Rendering'} · ${Math.floor(this.samples)}/${targetSamples} ${unit} · ${output}`);
                    if (!await this.waitForGpu(version, 'Sampling and presentation')) return;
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

    /** @param {boolean} [finish] */
    async stopRendering(finish = true) {
        if (!this.busy || (finish && this.state === 'finishing')) return;
        this.stop();
        const version = this.version;
        try {
            if (!this.denoisedReady) this.clearDenoisedImage();
            const size = this.renderSize;
            const output = size ? ` · ${size.width} x ${size.height} px${size.renderWidth > size.width ? ' · High Quality' : ''}` : '';
            if (finish && this.samples >= 1) {
                this.startTimer(false);
                this.report('finishing', `Finishing up… · ${Math.floor(this.samples)} samples${output}`);
                if (!await this.waitForGpu(version, 'Stop finishing') || !await this.finishImage(version, true)) return;
            }
            this.present();
            this.checkGpuErrors('Stopped image presentation');
            this.report('complete', this.samples >= 1
                ? `Render stopped · ${Math.floor(this.samples)} samples${output}. Image can be saved.`
                : 'Render stopped before the first sample. Click Render to try again, or Adjust to reposition.');
        } catch (error) {
            if (version === this.version && !this.disposed) this.fail(error);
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

    /** @param {number} version @param {boolean} [allowLowSamples] @returns {Promise<boolean>} */
    async finishImage(version, allowLowSamples = false) {
        if (this.samples < 1 || (!allowLowSamples && this.samples < 4)) return true;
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
                try {
                    this.renderer.setRenderTarget(target);
                    this.checkGpuErrors('Denoise target setup', true);
                    this.denoiseQuad.render(this.renderer);
                }
                finally { this.renderer.setRenderTarget(null); }
                this.present();
                if (!await this.waitForGpu(version, `Denoising tile (${x}, ${y})`)) return false;
            }
        }
        this.denoisedReady = true;
        this.present();
        return this.waitForGpu(version, 'Finished image presentation');
    }

    /** @param {(blob: Blob|null) => void} callback */
    captureBlob(callback) {
        if (!this.tracer || this.samples < 1 || !this.renderSize) throw new Error('Render an image before saving.');
        if (this.state !== 'complete') throw new Error('Stop the render or wait for it to finish before saving.');
        try {
            this.present();
            this.checkGpuErrors('PNG export');
        } catch (error) {
            this.fail(error);
            throw error;
        }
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
