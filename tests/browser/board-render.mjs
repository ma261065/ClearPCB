import assert from 'node:assert/strict';
import { openPcb, waitForPage } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'board-render-wireframe-pathtracing-cancel-save-and-view-switch',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const { Track } = await import('/src/shapes/track.js');
            const { Pad } = await import('/src/shapes/pad.js');
            const { getBuiltInModel3D } = await import('/src/components/BuiltInModels3D.js');
            const app = window.bootstrap.pcbApp;
            app.tracks.push(new Track({ points: [{ x: 20, y: -20 }, { x: 45, y: -20 }, { x: 50, y: -25 }],
                width: 0.5 }));
            app.pads.push(new Pad({ x: 20, y: -20, size: 2, drill: 0.8 }));
            app.placements.set('render-demo', { x: 45, y: -30, rotation: 0, side: 'top',
                model3dObj: getBuiltInModel3D('ClearPCB:soic8'), padOffsets: [] });
        });
        const shaderErrors = [];
        page.on('console', message => {
            if (message.type() === 'error'
                || (message.type() === 'warning'
                    && /THREE\..*(?:deprecated|renamed|replaced)|THREE\.WebGLProgram:|uninitialized/i.test(message.text()))) {
                shaderErrors.push(message.text());
            }
        });
        await page.locator('#pcbRenderView').click();
        await waitForPage(page, () => !document.querySelector('.cpcb3d-spinner3d').classList.contains('show'));
        const host = page.locator('.cpcb3d-host');
        const render = host.locator('[data-act="render"]');
        const adjust = host.locator('[data-act="renderadjust"]');
        const save = host.locator('[data-act="rendersave"]');
        const progress = host.locator('.cpcb3d-render-progress');
        const samples = host.getByRole('slider', { name: 'Samples', exact: true });
        const sampleValue = host.locator('[data-act="rendersamplevalue"]');
        const resolution = host.getByRole('combobox', { name: 'Output resolution (long edge)', exact: true });
        const supersampling = host.getByRole('checkbox', { name: '2x supersampling', exact: true });
        const background = host.getByRole('combobox', { name: 'Render background', exact: true });
        const reflectivity = host.getByRole('slider', { name: 'Background reflectivity', exact: true });
        const reflectivityValue = host.locator('[data-act="renderreflectivityvalue"]');
        assert.equal(await samples.getAttribute('min'), '1');
        assert.equal(await samples.getAttribute('max'), '256');
        assert.equal(await samples.inputValue(), '200');
        assert.equal(await sampleValue.textContent(), '200');
        assert.equal(await resolution.inputValue(), '1024');
        assert.equal(await supersampling.isChecked(), false);
        assert.equal(await background.inputValue(), 'dark');
        assert.equal(await reflectivity.inputValue(), '50');
        assert.equal(await reflectivityValue.textContent(), '50%');
        // A small panel must not reduce the selected PNG resolution.
        await host.locator('.cpcb3d-render-canvas').evaluate(canvas => {
            canvas.style.width = '128px';
            canvas.style.height = '128px';
        });
        assert.equal(await host.locator('.cpcb3d-render-canvas').isVisible(), true);
        assert.equal(await host.locator('.cpcb3d-cv').isVisible(), false);
        assert.equal(await save.isDisabled(), true);
        assert.equal(await host.getAttribute('data-render-mode'), 'adjust');
        assert.equal(await adjust.isDisabled(), true);
        await resolution.selectOption('512');
        await supersampling.check();
        await background.selectOption('light');
        await reflectivity.focus();
        await reflectivity.press('End');
        assert.equal(await reflectivityValue.textContent(), '100%', 'Reflectivity has a live percentage readout');
        const lockedDuringPreparation = await page.evaluate(() => {
            document.querySelector('[data-act="render"]').click();
            const locked = ['rendersamples', 'renderresolution', 'rendersupersampling', 'renderbackground', 'renderreflectivity']
                .every(action => document.querySelector(`[data-act="${action}"]`).disabled);
            document.querySelector('[data-act="render"]').click();
            return locked;
        });
        assert.equal(lockedDuringPreparation, true, 'Quality selection is locked during preparation');
        await waitForPage(page, () => document.querySelector('.cpcb3d-render-progress').textContent.includes('stopped'));
        assert.equal(await render.textContent(), 'Render', 'Stop returns to a restartable view mode even before the first sample');
        assert.equal(await host.getAttribute('data-render-mode'), 'view');
        assert.equal(await adjust.isDisabled(), false);
        assert.match(await progress.textContent(), /Elapsed \d+:\d{2}/);
        assert.equal(await samples.isDisabled(), false);
        assert.equal(await resolution.isDisabled(), false);
        assert.equal(await supersampling.isDisabled(), false);
        assert.equal(await background.isDisabled(), false);
        assert.equal(await reflectivity.isDisabled(), false);
        const before = await page.evaluate(async () => {
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            return getBoardViewPanel(window.bootstrap.pcbApp).scene.root.children
                .map(mesh => Array.from(mesh.geometry.attributes.position.array.slice(0, 9)));
        });
        await render.click();
        assert.equal(await samples.isDisabled(), true, 'Sample selection is locked during sampling');
        assert.equal(await samples.evaluate(input => getComputedStyle(input).filter), 'grayscale(1)',
            'Disabled samples visibly turn grey rather than retaining an active blue thumb');
        assert.equal(await resolution.isDisabled(), true);
        assert.equal(await supersampling.isDisabled(), true);
        assert.equal(await background.isDisabled(), true, 'Studio selection is locked during rendering too');
        assert.equal(await reflectivity.isDisabled(), true);
        assert.equal(await reflectivity.evaluate(input => getComputedStyle(input).filter), 'grayscale(1)');
        await waitForPage(page, () => {
            const count = document.querySelector('.cpcb3d-render-progress').textContent.match(/· (\d+)\//);
            return count && Number(count[1]) >= 4;
        },
            null, { timeout: 120000 });
        assert.equal(await save.isDisabled(), true, 'Saving cannot overlap queued GPU work');
        assert.equal(await render.textContent(), 'Stop');
        assert.equal(await host.getAttribute('data-render-mode'), 'render');
        assert.equal(await adjust.isDisabled(), true);
        const canvas = host.locator('.cpcb3d-render-canvas');
        const gesture = async () => {
            const rect = await canvas.boundingBox();
            const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
            await page.mouse.click(x, y);
            for (const button of ['left', 'right']) {
                await page.mouse.move(x, y);
                await page.mouse.down({ button });
                await page.mouse.move(x + 25, y + 15, { steps: 3 });
                await page.mouse.up({ button });
            }
            await page.mouse.wheel(0, -180);
        };
        await gesture();
        await canvas.evaluate(canvas => { canvas.style.width = '130px'; });
        await waitForPage(page, () => document.querySelector('.cpcb3d-render-canvas').clientWidth === 130);
        assert.equal(await host.getAttribute('data-render-mode'), 'render', 'Clicks, orbit/pan drags, zoom and resizing cannot interrupt sampling');
        await canvas.evaluate(canvas => { canvas.style.width = '128px'; });
        // Avoid an animation-frame stability wait while the software GPU is busy.
        await render.evaluate(button => button.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
        const cancelRect = await render.boundingBox();
        await page.mouse.click(cancelRect.x + cancelRect.width / 2, cancelRect.y + cancelRect.height / 2);
        await waitForPage(page, () => document.querySelector('.cpcb3d-render-progress').textContent.startsWith('Render stopped'));
        assert.match(await progress.textContent(), /Render stopped/);
        assert.equal(await host.getAttribute('data-render-mode'), 'view');
        assert.equal(await render.textContent(), 'Render');
        await gesture();
        const stoppedProgress = await progress.textContent();
        await page.waitForTimeout(1100);
        assert.equal(await progress.textContent(), stoppedProgress, 'Stopped image and elapsed time remain fixed after gestures');
        assert.equal(await save.isDisabled(), false);
        assert.deepEqual(await host.locator('.cpcb3d-render-canvas').evaluate(canvas =>
            [canvas.width, canvas.height]), [1024, 1024], '2x AA doubles both rendering dimensions');
        const previousOutput = await progress.textContent();
        await background.selectOption('dark');
        await reflectivity.focus();
        await reflectivity.press('Home');
        assert.equal(await reflectivityValue.textContent(), '0%');
        await resolution.selectOption('2048');
        // Avoid waiting for composited animation frames while SwiftShader drains.
        await supersampling.evaluate(input => input.click());
        assert.equal(await supersampling.isChecked(), false);
        assert.equal(await save.isDisabled(), false, 'Changing next-render quality preserves the current image');
        assert.equal(await progress.textContent(), previousOutput, 'Progress retains the actual rendered resolution');
        await page.evaluate(() => {
            window.showSaveFilePicker = async () => ({
                createWritable: async () => ({
                    write: async blob => {
                        const bitmap = await createImageBitmap(blob);
                        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
                        const context = canvas.getContext('2d');
                        context.drawImage(bitmap, 0, 0);
                        const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
                        let greenPixels = 0;
                        for (let i = 0; i < pixels.length; i += 4) {
                            if (pixels[i + 1] > pixels[i] * 1.2 && pixels[i + 1] > pixels[i + 2] * 1.1) greenPixels++;
                        }
                        window.__renderSaved = { type: blob.type, size: blob.size,
                            width: bitmap.width, height: bitmap.height, greenPixels };
                        bitmap.close();
                    },
                    close: async () => {},
                }),
            });
        });
        await save.evaluate(button => button.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
        const saveRect = await save.boundingBox();
        await page.mouse.click(saveRect.x + saveRect.width / 2, saveRect.y + saveRect.height / 2);
        const image = await waitForPage(page, () => window.__renderSaved);
        assert.equal(image.type, 'image/png');
        assert.ok(image.size > 1000, 'A nonempty rendered PNG is saved');
        assert.deepEqual([image.width, image.height], [512, 512],
            'The PNG uses the captured output size, not panel size, supersampled size or next-render settings');
        assert.ok(image.greenPixels > image.width * image.height * 0.02,
            `The solder mask remains outside the substrate regardless of face winding: ${JSON.stringify({ image, previousOutput, shaderErrors })}`);
        await adjust.click();
        assert.equal(await host.getAttribute('data-render-mode'), 'adjust');
        assert.equal(await save.isDisabled(), true, 'Only Adjust discards the saved image and unlocks the camera');
        const rect = await canvas.boundingBox();
        await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
        await page.mouse.down();
        await page.mouse.move(rect.x + rect.width / 2 + 40, rect.y + rect.height / 2 + 20, { steps: 4 });
        await page.mouse.up();
        assert.equal(await save.isDisabled(), true, 'Moving the camera invalidates the rendered image');
        assert.match(await progress.textContent(), /Camera changed/);
        assert.deepEqual(await canvas.evaluate(canvas => [canvas.width, canvas.height]), [128, 128],
            'Returning to positioning restores the lightweight preview buffer');
        const after = await page.evaluate(async () => {
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            return getBoardViewPanel(window.bootstrap.pcbApp).scene.root.children
                .map(mesh => Array.from(mesh.geometry.attributes.position.array.slice(0, 9)));
        });
        assert.deepEqual(after, before, 'Ray tracing never changes the interactive viewer geometry');
        await canvas.evaluate(canvas => { canvas.style.width = '32px'; canvas.style.height = '32px'; });
        // The renderer accepts custom integer resolutions too. Bound the 256-sample
        // endpoint check without changing the production presets or bypassing UI events.
        await resolution.evaluate(select => select.add(new Option('32 px (test)', '32')));
        await resolution.selectOption('32');
        for (const target of [1, 256]) {
            const previousProgress = await progress.textContent();
            await samples.focus();
            await samples.press(target === 1 ? 'Home' : 'End');
            if (target === 1) {
                await samples.press('ArrowRight');
                assert.equal(await samples.inputValue(), '2', 'Samples advance one integer at a time');
                await samples.press('Home');
            } else {
                assert.equal(await save.isDisabled(), false, 'Changing the next target keeps the last image savable');
                assert.equal(await progress.textContent(), previousProgress, 'The completed image retains its actual sample count');
            }
            assert.equal(await samples.inputValue(), String(target));
            assert.equal(await sampleValue.textContent(), String(target), 'The numeric readout follows the slider');
            await render.click();
            await waitForPage(page, () => document.querySelector('.cpcb3d-render-progress').textContent.startsWith('Render complete'),
                null, { timeout: 120000 });
            assert.match(await progress.textContent(), new RegExp(`${target}/${target} sample`));
            assert.equal(await render.textContent(), 'Render', 'Sampling stops at the selected target');
            assert.equal(await host.getAttribute('data-render-mode'), 'view');
            assert.equal(await adjust.isDisabled(), false);
            assert.equal(await samples.isDisabled(), false);
            assert.equal(await samples.evaluate(input => getComputedStyle(input).filter), 'none',
                'The active slider appearance returns in View mode');
        }
        await page.evaluate(() => { window.__renderSaved = null; });
        await save.click();
        const smallImage = await waitForPage(page, () => window.__renderSaved);
        assert.deepEqual([smallImage.width, smallImage.height], [32, 32], 'Non-supersampled PNG keeps its native dimensions');
        assert.ok(smallImage.greenPixels > 20, 'Tiled HDR denoising preserves the solder-mask colour');
        const studio = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            const source = getBoardViewPanel(window.bootstrap.pcbApp).scene;
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:-1000px;top:0;width:160px;height:90px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
            const fixture = Object.assign(Object.create(source), { root: source.root.clone(true) });
            const dense = new THREE.Mesh(new THREE.PlaneGeometry(30, 20, 60, 40), source.material);
            dense.name = 'dense-component';
            const artwork = new THREE.Mesh(dense.geometry, source.silkMaterial);
            artwork.name = 'dense-artwork';
            artwork.renderOrder = 7;
            fixture.root.add(dense, artwork);
            try {
                view.setSource(fixture);
                view.snapshot();
                view.fit();
                const distance = view.camera.position.distanceTo(view.controls.target);
                view.positionStudio();
                const floorBelow = view.floor.position.y < view.bounds.min.y;
                view.fit();
                const afterFit = view.camera.position.distanceTo(view.controls.target);
                view.camera.position.y = -20;
                view.positionStudio();
                const floorAbove = view.floor.position.y > view.bounds.max.y && view.floor.rotation.x > 0;
                const physical = view.boardRoot.children.some(mesh =>
                    (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).some(material =>
                        material.isMeshPhysicalMaterial && material.clearcoat > 0 && material.normalMap));
                const sourceUntextured = source.root.children.every(mesh => !mesh.geometry.hasAttribute('uv'));
                const edges = view.previewScene.children.filter(object => object.isLineSegments);
                const denseEdge = edges.find(object => object.name === dense.name);
                const edgeRatio = denseEdge.geometry.getAttribute('position').count / dense.geometry.index.count;
                const artworkHidden = !view.previewScene.children.some(object => object.name === artwork.name);
                const fullDetailRetained = view.boardRoot.children.length === fixture.root.children.length;
                let disposed = 0;
                for (const edge of edges) edge.geometry.addEventListener('dispose', () => disposed++);
                view.snapshot();
                view.preview();
                const sizes = [];
                let safetyError = '';
                for (const resolution of [512, 1024, 2048]) {
                    for (const supersampling of [false, true]) {
                        view.setOutputOptions(resolution, supersampling);
                        if (resolution === 2048 && supersampling) {
                            try { view.getRenderSize(); }
                            catch (error) { safetyError = error.message; }
                        } else sizes.push(view.getRenderSize());
                    }
                }
                canvas.style.width = '90px';
                canvas.style.height = '160px';
                view.setOutputOptions(1024, true);
                const portrait = view.getRenderSize();
                canvas.style.width = '160px';
                canvas.style.height = '160px';
                const budgetBoundary = view.getRenderSize();
                view.setOutputOptions(1025, true);
                let overBudget = '';
                try { view.getRenderSize(); }
                catch (error) { overBudget = error.message; }

                const { WebGLPathTracer } = await import('/assets/vendor/pathtracer.module.js');
                view.renderer.setSize(16, 16, false);
                const beforeTracer = view.renderer.info.memory.textures;
                const tracer = new WebGLPathTracer(view.renderer);
                const beforeTargets = view.renderer.info.memory.textures;
                tracer.renderToCanvas = false;
                tracer.enablePathTracing = false;
                tracer.renderSample();
                const allocatedTargets = view.renderer.info.memory.textures - beforeTargets;
                const depthFree = !tracer.target.depthBuffer;
                tracer.dispose();
                const releasedTargets = view.renderer.info.memory.textures === beforeTracer;

                // Exercise the real 2048 render setup without a high-pixel-count
                // stress test: a one-pixel-high output needs only 2048 pixels.
                canvas.style.width = '2048px';
                canvas.style.height = '1px';
                view.setOutputOptions(2048, false);
                view.setActive(true);
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                const planned = new Promise((resolve, reject) => {
                    view.onProgress = progress => {
                        if (progress.state === 'error') reject(new Error(progress.message));
                        if (progress.state === 'rendering') resolve({
                            columns: view.tracer.tiles.x, rows: view.tracer.tiles.y,
                            width: view.renderSize.renderWidth, height: view.renderSize.renderHeight,
                        });
                    };
                });
                void view.render();
                const tiles = await planned;
                view.stopRendering();
                view.onProgress = () => {};
                const gl = view.renderer.getContext();
                const originalWait = gl.clientWaitSync;
                let polls = 0;
                let waitCancelled, waitPending;
                try {
                    gl.clientWaitSync = () => { polls++; return gl.TIMEOUT_EXPIRED; };
                    const pending = view.waitForGpu(view.version);
                    await new Promise(resolve => setTimeout(resolve, 25));
                    waitPending = !!view.cancelGpuWait;
                    view.stop();
                    waitCancelled = !await pending && !view.cancelGpuWait;
                } finally { gl.clientWaitSync = originalWait; }
                view.preview();
                view.setActive(false);
                view.tracer.dispose();
                view.denoiseQuad.dispose();
                view.denoiseMaterial.dispose();
                view.denoiseQuad = null;
                view.denoiseMaterial = null;

                // One white pixel per 2x2 black block must become intermediate
                // grey, not a nearest-neighbour black/white result in the PNG.
                view.renderer.setSize(8, 8, false);
                view.renderSize = { width: 4, height: 4, renderWidth: 8, renderHeight: 8 };
                view.samples = 1;
                view.report('complete', 'Test image');
                view.tracer = {
                    pausePathTracing: false,
                    renderSample() {
                        view.renderer.setScissorTest(false);
                        view.renderer.setClearColor(0x000000, 1);
                        view.renderer.clear();
                        view.renderer.setScissorTest(true);
                        view.renderer.setClearColor(0xffffff, 1);
                        for (let y = 0; y < 8; y += 2) {
                            for (let x = 0; x < 8; x += 2) {
                                view.renderer.setScissor(x, y, 1, 1);
                                view.renderer.clear();
                            }
                        }
                        view.renderer.setScissorTest(false);
                    },
                    dispose() {},
                };
                view.setOutputOptions(512, false);
                view.tracer.renderSample();
                const blob = await new Promise(resolve => view.captureBlob(resolve));
                const bitmap = await createImageBitmap(blob);
                const output = new OffscreenCanvas(bitmap.width, bitmap.height);
                const context = output.getContext('2d');
                context.drawImage(bitmap, 0, 0);
                const pixel = Array.from(context.getImageData(1, 1, 1, 1).data);
                const downsample = { width: bitmap.width, height: bitmap.height, pixel };
                bitmap.close();
                return { floorBelow, floorAbove, distance, afterFit, physical, sourceUntextured,
                    hiddenInPreview: !view.studio.visible, edgeRatio, artworkHidden, fullDetailRetained,
                    oldEdgesDisposed: disposed === edges.length, sizes, safetyError, portrait, downsample,
                    budgetBoundary, overBudget,
                    allocatedTargets, depthFree, releasedTargets, tiles, waitPending, waitCancelled, polls,
                    msaa: view.renderer.getContext().getContextAttributes().antialias };
            } finally { view.dispose(); dense.geometry.dispose(); canvas.remove(); }
        });
        assert.ok(studio.floorBelow && studio.floorAbove, 'Studio floor stays behind the board for top and underside renders');
        assert.ok(Math.abs(studio.distance - studio.afterFit) < 1e-6,
            'The studio floor and softboxes never change Fit framing');
        assert.ok(studio.physical && studio.sourceUntextured, 'Clearcoat and microtexture belong only to the render copy');
        assert.ok(studio.hiddenInPreview, 'Studio staging does not obscure the positioning wireframe');
        assert.ok(studio.edgeRatio < 0.05, 'Coplanar tessellation is reduced by over 95% in the edge preview');
        assert.ok(studio.artworkHidden && studio.fullDetailRetained, 'Artwork is omitted only from positioning, not the render snapshot');
        assert.ok(studio.oldEdgesDisposed, 'Rebuilding the preview frees its previous edge buffers');
        assert.deepEqual(studio.sizes, [512, 1024, 2048].flatMap(width => [1, 2].filter(factor => width !== 2048 || factor !== 2).map(factor => ({
            width, height: width * 9 / 16, renderWidth: width * factor, renderHeight: width * 9 / 16 * factor,
        }))), 'Every output preset preserves landscape framing with and without 2x AA');
        assert.deepEqual(studio.portrait, { width: 576, height: 1024, renderWidth: 1152, renderHeight: 2048 },
            'Portrait framing is preserved too');
        assert.match(studio.safetyError, /GPU safety limit/, 'Oversized supersampling is rejected before allocating buffers');
        assert.deepEqual(studio.budgetBoundary, { width: 1024, height: 1024, renderWidth: 2048, renderHeight: 2048 },
            'Exactly 4,194,304 internal pixels is accepted');
        assert.match(studio.overBudget, /GPU safety limit/, 'Even a small excess over the pixel budget is rejected');
        assert.ok(studio.allocatedTargets <= 4 && studio.depthFree,
            `Unused blend/depth buffers are not allocated: ${JSON.stringify({ allocated: studio.allocatedTargets, depthFree: studio.depthFree })}`);
        assert.ok(studio.releasedTargets, 'Disposing also releases the low-resolution tracer targets');
        assert.deepEqual(studio.tiles, { columns: 8, rows: 1, width: 2048, height: 1 },
            '2048 rendering uses bounded 256-pixel tiles, not a fixed 3x3 grid');
        assert.ok(studio.waitPending && studio.waitCancelled && studio.polls > 0, 'GPU waits yield and cancel cleanly');
        assert.equal(studio.msaa, false, 'Path tracing does not allocate redundant MSAA buffers');
        assert.deepEqual([studio.downsample.width, studio.downsample.height], [4, 4]);
        const [red, green, blue, alpha] = studio.downsample.pixel;
        assert.ok(red > 32 && red < 160 && red === green && green === blue && alpha === 255,
            `Supersampling combines subpixels into a smooth grey result, got ${studio.downsample.pixel}`);
        await page.locator('#pcb2dView').click();
        assert.equal(await host.locator('.cpcb3d-render-canvas').isVisible(), false);
        await page.locator('#pcb3dView').click();
        assert.equal(await host.locator('.cpcb3d-cv').isVisible(), true);
        assert.equal(await host.locator('[data-act="fit"]').isDisabled(), false, 'Render locking never disables normal 3D Fit');
        assert.equal(await render.isVisible(), false);
        assert.equal(await samples.isVisible(), false, 'Sample selection is render-only');
        assert.equal(await resolution.isVisible(), false, 'Output quality is render-only');
        assert.equal(await supersampling.isVisible(), false);
        assert.equal(await background.isVisible(), false);
        assert.equal(await reflectivity.isVisible(), false);
        await page.locator('#pcbRenderView').click();
        assert.equal(await background.inputValue(), 'dark', 'The next-render studio choice survives view switches');
        assert.equal(await reflectivity.inputValue(), '0', 'The next-render reflectivity survives view switches');
        await page.evaluate(async () => {
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            getBoardViewPanel(window.bootstrap.pcbApp).close();
        });
        assert.deepEqual(shaderErrors, [], 'The renderer has no Three.js deprecations, shader warnings or WebGL errors');
    },
}, {
    name: 'board-render-locking-and-elapsed-time-during-gpu-wait',
    async run(page, url) {
        await page.goto(url);
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:0;top:0;width:16px;height:16px';
            document.body.appendChild(canvas);
            let latest;
            const view = new BoardRender(canvas, progress => { latest = progress; });
            const geometry = new THREE.PlaneGeometry(2, 2);
            const material = new THREE.MeshStandardMaterial();
            const root = new THREE.Group();
            root.add(new THREE.Mesh(geometry, material));
            const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
            camera.position.set(0, 4, 6);
            camera.lookAt(0, 0, 0);
            view.setSource({ root, camera, controls: { target: new THREE.Vector3() } });
            view.setActive(true);
            view.setOutputOptions(16, false);
            view.setTargetSamples(4);
            const gl = view.renderer.getContext();
            const originalWait = gl.clientWaitSync;
            let release;
            const waiting = new Promise(resolve => { release = resolve; });
            gl.clientWaitSync = () => { release(); return gl.TIMEOUT_EXPIRED; };
            const pose = () => [...view.camera.position.toArray(), ...view.camera.quaternion.toArray(),
                ...view.controls.target.toArray()];
            try {
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                canvas.dispatchEvent(new WheelEvent('wheel', { clientX: 8, clientY: 8, deltaY: -120, cancelable: true }));
                const zoomPending = !!view.controls._zoomGoalCam;
                await view.render();
                await waiting;
                const lockedPose = pose();
                const initialSamples = latest.samples;
                const initialElapsed = latest.elapsedMs;
                await new Promise(resolve => setTimeout(resolve, 1100));
                const elapsedWhileWaiting = latest.elapsedMs - initialElapsed;
                const timerMessage = latest.message;
                const noExtraWork = latest.samples === initialSamples;
                const cameraLocked = !view.controls.enabled && !view.controls._zoomGoalCam;
                // Fit and resize must be harmless in both Render and View.
                view.fit();
                view.resize();
                const renderPose = pose();
                view.stopRendering();
                const stopped = { mode: view.mode, timer: view.elapsedTimer, elapsed: view.elapsedMs };
                view.fit();
                view.resize();
                view.setActive(false);
                view.setActive(true);
                const viewPose = pose();
                view.publishProgress();
                const frozenElapsed = latest.elapsedMs;
                view.preview();
                const adjusted = { mode: view.mode, enabled: view.controls.enabled,
                    elapsed: view.elapsedMs, message: latest.message };
                view.report('finishing', 'Finishing image');
                const finishingLocked = !view.controls.enabled;
                view.stopRendering();
                return { zoomPending, cameraLocked, lockedPose, renderPose, viewPose, elapsedWhileWaiting,
                    timerMessage, noExtraWork, stopped, frozenElapsed, adjusted, finishingLocked,
                    finishingStopped: view.mode === 'view' };
            } finally {
                gl.clientWaitSync = originalWait;
                view.dispose();
                geometry.dispose();
                material.dispose();
                canvas.remove();
            }
        });
        assert.ok(result.zoomPending && result.cameraLocked, 'Rendering cancels an eased zoom already in flight');
        assert.deepEqual(result.renderPose, result.lockedPose);
        assert.deepEqual(result.viewPose, result.lockedPose, 'Fit, resizing and hide/show preserve the locked camera');
        assert.ok(result.noExtraWork && result.elapsedWhileWaiting > 0 && result.stopped.elapsed >= 1100,
            'Elapsed time updates independently of sample/GPU progress');
        assert.match(result.timerMessage, /Elapsed \d+:\d{2}/);
        assert.equal(result.stopped.mode, 'view');
        assert.equal(result.stopped.timer, 0, 'Stop clears the periodic timer');
        assert.equal(result.frozenElapsed, result.stopped.elapsed, 'Stopped time remains frozen');
        assert.equal(result.adjusted.mode, 'adjust');
        assert.equal(result.adjusted.enabled, true);
        assert.equal(result.adjusted.elapsed, 0);
        assert.doesNotMatch(result.adjusted.message, /Elapsed/);
        assert.ok(result.finishingLocked && result.finishingStopped, 'Finishing is locked and can be stopped into View too');
    },
}, {
    name: 'board-render-vertex-colours-through-progress-and-export',
    async run(page, url) {
        await page.goto(url);
        const results = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:-1000px;width:32px;height:32px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
            const material = new THREE.MeshStandardMaterial({ vertexColors: true });
            const root = new THREE.Group();
            const geometries = [];
            for (const [x, rgb] of [[-1, [0, 1, 0]], [1, [1, 0, 0]]]) {
                const geometry = new THREE.PlaneGeometry(1.8, 2);
                geometry.rotateX(-Math.PI / 2);
                geometry.setAttribute('color', new THREE.Float32BufferAttribute(
                    Array.from({ length: geometry.getAttribute('position').count }, () => rgb).flat(), 3));
                const mesh = new THREE.Mesh(geometry, material);
                mesh.position.x = x;
                root.add(mesh);
                geometries.push(geometry);
            }
            const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 100);
            camera.position.set(0, 5, 6);
            camera.lookAt(0, 0, 0);
            camera.updateMatrixWorld();
            view.setSource({ root, camera, controls: { target: new THREE.Vector3() } });
            view.setOutputOptions(32, false);
            view.setTargetSamples(16);
            const countColours = pixels => {
                let red = 0, green = 0;
                for (let i = 0; i < pixels.length; i += 4) {
                    if (pixels[i] > pixels[i + 1] * 1.3 && pixels[i] > pixels[i + 2] * 1.3) red++;
                    if (pixels[i + 1] > pixels[i] * 1.3 && pixels[i + 1] > pixels[i + 2] * 1.3) green++;
                }
                return { red, green };
            };
            const readDisplay = () => {
                const gl = view.renderer.getContext();
                const pixels = new Uint8Array(32 * 32 * 4);
                gl.readPixels(0, 0, 32, 32, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                return countColours(pixels);
            };
            try {
                view.setActive(true);
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                const results = [];
                // The tracer sorts by UUID. Force both orders instead of relying
                // on random UUIDs to expose mixed RGB/RGBA merging failures.
                for (const floorUuid of ['00000000-0000-0000-0000-000000000000', 'ffffffff-ffff-ffff-ffff-ffffffffffff']) {
                    view.floor.uuid = floorUuid;
                    const image = await new Promise((resolve, reject) => {
                        let progressive;
                        view.onProgress = progress => {
                            if (progress.state === 'error') reject(new Error(progress.message));
                            if (progress.state === 'rendering' && Math.floor(progress.samples) === 14) progressive = readDisplay();
                            if (progress.state === 'complete') {
                                view.present();
                                resolve({ progressive, finished: readDisplay() });
                            }
                        };
                        void view.render();
                    });
                    const blob = await new Promise(resolve => view.captureBlob(resolve));
                    const bitmap = await createImageBitmap(blob);
                    const output = new OffscreenCanvas(bitmap.width, bitmap.height);
                    const context = output.getContext('2d');
                    context.drawImage(bitmap, 0, 0);
                    image.exported = countColours(context.getImageData(0, 0, bitmap.width, bitmap.height).data);
                    bitmap.close();
                    results.push(image);
                }
                return {
                    images: results,
                    rgbaSnapshots: view.boardRoot.children.every(mesh => mesh.geometry.getAttribute('color').itemSize === 4),
                    rgbOriginals: geometries.every(geometry => geometry.getAttribute('color').itemSize === 3),
                };
            } finally {
                view.dispose();
                for (const geometry of geometries) geometry.dispose();
                material.dispose();
                canvas.remove();
            }
        });
        assert.ok(results.rgbaSnapshots && results.rgbOriginals, 'Only the render copy expands RGB colours to RGBA');
        for (const image of results.images) {
            for (const stage of ['progressive', 'finished', 'exported']) {
                assert.ok(image[stage]?.red >= 8 && image[stage]?.green >= 8,
                    `Authored red and green survive ${stage} rendering regardless of studio order: ${JSON.stringify(image)}`);
            }
        }
    },
}, {
    name: 'board-render-lightboxes-outside-floor-reflection',
    async run(page, url) {
        await page.goto(url);
        const results = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const { createStudioEnvironment } = await import('/src/pcb/modules/board-render-materials.js');
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:-1000px;width:64px;height:64px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
            const geometry = new THREE.PlaneGeometry(10, 8);
            geometry.rotateX(-Math.PI / 2);
            const material = new THREE.MeshStandardMaterial({ color: 0x008820 });
            const root = new THREE.Group();
            root.add(new THREE.Mesh(geometry, material));
            const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
            camera.position.set(18, 24, 30);
            camera.lookAt(0, 0, 0);
            view.setSource({ root, camera, controls: { target: new THREE.Vector3() } });
            view.snapshot();
            const results = [];
            try {
                for (const [x, y, z, aspect, roll] of [
                    [18, 24, 30, 1, 0], [0, 45, 0.01, 3, 0], [18, -24, 30, 1, 0],
                    [40, 4, 25, 0.5, 0], [18, 24, 30, 3, Math.PI / 2], [180, 240, 300, 1, 0],
                ]) {
                    view.camera.position.set(x, y, z);
                    view.camera.lookAt(0, 0, 0);
                    view.camera.rotateZ(roll);
                    view.camera.aspect = aspect;
                    view.camera.updateProjectionMatrix();
                    view.positionStudio();
                    const center = view.bounds.getCenter(new THREE.Vector3());
                    const before = view.softboxes.map(light => ({ position: light.position.clone(), intensity: light.intensity }));
                    view.positionStudio();
                    const stable = view.softboxes.every((light, i) => light.position.equals(before[i].position)
                        && light.intensity === before[i].intensity);
                    const tanY = Math.tan(view.camera.fov * Math.PI / 360);
                    const tanX = tanY * aspect;
                    const hidden = view.softboxes.every(light => {
                        light.updateMatrixWorld(true);
                        const corners = [];
                        for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
                            const point = light.localToWorld(new THREE.Vector3(dx * light.width / 2, dy * light.height / 2, 0));
                            point.y = 2 * view.floor.position.y - point.y;
                            corners.push(point.applyMatrix4(view.camera.matrixWorldInverse));
                        }
                        return [
                            p => p.x + p.z * tanX, p => -p.x + p.z * tanX,
                            p => p.y + p.z * tanY, p => -p.y + p.z * tanY,
                        ].some(outside => corners.every(point => outside(point) > 0));
                    });
                    const environment = createStudioEnvironment(view.softboxes, center);
                    let visibleEnvironment = 0, brightEnvironment = 0;
                    try {
                        const data = environment.image.data;
                        for (let py = 0; py < 256; py++) for (let px = 0; px < 512; px++) {
                            if (data[(py * 512 + px) * 4] <= 0.8) continue;
                            brightEnvironment++;
                            const latitude = (py / 255 - 0.5) * Math.PI;
                            const longitude = (px / 512 - 0.5) * Math.PI * 2;
                            const direction = new THREE.Vector3(Math.cos(latitude) * Math.cos(longitude),
                                -Math.sin(latitude), Math.cos(latitude) * Math.sin(longitude))
                                .transformDirection(view.camera.matrixWorldInverse);
                            if (direction.z < 0 && Math.abs(direction.x) < -direction.z * tanX
                                && Math.abs(direction.y) < -direction.z * tanY) visibleEnvironment++;
                        }
                    } finally {
                        environment.dispose();
                    }
                    results.push({ pose: [x, y, z, aspect, roll], hidden, stable, visibleEnvironment, brightEnvironment });
                }
                return results;
            } finally {
                view.dispose();
                geometry.dispose();
                material.dispose();
                canvas.remove();
            }
        });
        for (const result of results) {
            assert.ok(result.hidden, `Whole area lights stay outside the floor's reflected frame: ${JSON.stringify(result)}`);
            assert.ok(result.stable, 'Repeated renders do not accumulate light movement or intensity');
            assert.equal(result.visibleEnvironment, 0, `HDR softbox images stay out of floor reflections: ${JSON.stringify(result)}`);
            assert.ok(result.brightEnvironment > 0, 'Metal finishes still receive localized HDR highlights');
        }
    },
}, {
    name: 'board-render-light-and-charcoal-studios',
    async run(page, url) {
        await page.goto(url);
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:-1000px;width:64px;height:64px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
            const root = new THREE.Group();
            const boardMaterial = new THREE.MeshStandardMaterial({ color: 0x63422c });
            const maskCoatMaterial = new THREE.MeshStandardMaterial({ color: 0x16752b });
            const geometries = [];
            for (const [material, y, order] of [[boardMaterial, 0, 0], [maskCoatMaterial, 1.6, 5]]) {
                const geometry = new THREE.PlaneGeometry(20, 14);
                geometry.rotateX(-Math.PI / 2);
                geometry.translate(0, y, 0);
                geometries.push(geometry);
                const mesh = new THREE.Mesh(geometry, material);
                mesh.renderOrder = order;
                root.add(mesh);
            }
            const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
            camera.position.set(18, 24, 30);
            camera.lookAt(0, 0, 0);
            camera.updateMatrixWorld();
            view.setSource({ root, camera, controls: { target: new THREE.Vector3() }, boardMaterial, maskCoatMaterial });
            view.setActive(true);
            view.setOutputOptions(64, false);
            view.setTargetSamples(32);
            const images = [];
            let preserved;
            try {
                for (const background of ['dark', 'light']) {
                    if (background === 'light') {
                        const message = view.message, size = view.renderSize, color = view.floor.material.color.getHex();
                        const samples = view.samples;
                        view.setBackground(background);
                        preserved = view.state === 'complete' && view.message === message && view.renderSize === size
                            && view.samples === samples && view.floor.material.color.getHex() === color;
                    }
                    await new Promise((resolve, reject) => {
                        view.onProgress = progress => {
                            if (progress.state === 'error') reject(new Error(progress.message));
                            if (progress.state === 'complete') resolve();
                        };
                        void view.render();
                    });
                    const blob = await new Promise(resolve => view.captureBlob(resolve));
                    const bitmap = await createImageBitmap(blob);
                    const output = new OffscreenCanvas(64, 64);
                    const context = output.getContext('2d');
                    context.drawImage(bitmap, 0, 0);
                    const pixels = context.getImageData(0, 0, 64, 64).data;
                    bitmap.close();
                    const corners = [];
                    for (const y of [0, 1.6]) for (const x of [-10, 10]) for (const z of [-7, 7]) {
                        const point = new THREE.Vector3(x, y, z).project(view.camera);
                        corners.push({ x: (point.x + 1) * 32, y: (1 - point.y) * 32 });
                    }
                    const minX = Math.min(...corners.map(p => p.x)) - 2, maxX = Math.max(...corners.map(p => p.x)) + 2;
                    const minY = Math.min(...corners.map(p => p.y)) - 2, maxY = Math.max(...corners.map(p => p.y)) + 2;
                    const floor = [];
                    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
                        if (x >= minX && x <= maxX && y >= minY && y <= maxY) continue;
                        const i = (y * 64 + x) * 4;
                        floor.push((pixels[i] + pixels[i + 1] + pixels[i + 2]) / 3);
                    }
                    floor.sort((a, b) => a - b);
                    images.push({ background, median: floor[Math.floor(floor.length / 2)],
                        highlight: floor[Math.floor(floor.length * 0.95)] });
                }
                return { images, preserved };
            } finally {
                view.dispose();
                for (const geometry of geometries) geometry.dispose();
                boardMaterial.dispose();
                maskCoatMaterial.dispose();
                canvas.remove();
            }
        });
        const [dark, light] = result.images;
        console.log(`Studio background brightness: ${JSON.stringify(result.images)}`);
        assert.ok(result.preserved, 'Choosing the next studio does not change the completed image or its export');
        assert.ok(dark.median >= 25 && dark.median <= 90, 'Charcoal remains dark but not near-black');
        assert.ok(light.median > dark.median * 1.3, 'Light visibly differs from charcoal in the exported PNG');
        assert.ok(light.highlight > light.median && light.highlight < 180,
            'The light floor retains directional lighting gradients without near-white softbox glare');
    },
}, {
    name: 'board-render-floor-reflectivity-shows-scene-geometry',
    async run(page, url) {
        await page.goto(url);
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:-1000px;width:64px;height:64px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
            // A green board standing on the floor has a predictable virtual
            // image below the floor, separate from the board's screen pixels.
            const geometry = new THREE.PlaneGeometry(10, 8);
            geometry.translate(0, 4, 0);
            const material = new THREE.MeshStandardMaterial({ color: 0x00ff00 });
            const root = new THREE.Group();
            root.add(new THREE.Mesh(geometry, material));
            const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
            camera.position.set(0, 8, 18);
            camera.lookAt(0, 2, 0);
            camera.updateMatrixWorld();
            view.setSource({ root, camera, controls: { target: new THREE.Vector3(0, 2, 0) } });
            view.setActive(true);
            view.setOutputOptions(64, false);
            view.setBackground('light');
            view.setReflectivity(0);
            view.setTargetSamples(32);
            const images = [];
            let preserved;
            try {
                for (const reflectivity of [0, 100]) {
                    if (reflectivity === 100) {
                        const message = view.message, size = view.renderSize, samples = view.samples;
                        const ior = view.floorMaterial.ior, roughness = view.floorMaterial.roughness;
                        view.setReflectivity(reflectivity);
                        preserved = view.state === 'complete' && view.message === message && view.renderSize === size
                            && view.samples === samples && view.floorMaterial.ior === ior
                            && view.floorMaterial.roughness === roughness;
                    }
                    await new Promise((resolve, reject) => {
                        view.onProgress = progress => {
                            if (progress.state === 'error') reject(new Error(progress.message));
                            if (progress.state === 'complete') resolve();
                        };
                        void view.render();
                    });
                    const blob = await new Promise(resolve => view.captureBlob(resolve));
                    const bitmap = await createImageBitmap(blob);
                    const output = new OffscreenCanvas(64, 64);
                    const context = output.getContext('2d');
                    context.drawImage(bitmap, 0, 0);
                    bitmap.close();
                    const point = new THREE.Vector3(0, view.floor.position.y * 2 - 4, 0).project(view.camera);
                    const pixels = context.getImageData(Math.round((point.x + 1) * 32) - 2,
                        Math.round((1 - point.y) * 32) - 2, 5, 5).data;
                    const rgb = [0, 0, 0];
                    for (let i = 0; i < pixels.length; i += 4) {
                        for (let channel = 0; channel < 3; channel++) rgb[channel] += pixels[i + channel] / 25;
                    }
                    images.push({ reflectivity, rgb, greenExcess: rgb[1] - (rgb[0] + rgb[2]) / 2 });
                }
                return { images, preserved };
            } finally {
                view.dispose();
                geometry.dispose();
                material.dispose();
                canvas.remove();
            }
        });
        const [matte, reflective] = result.images;
        console.log(`Floor reflection pixels: ${JSON.stringify(result.images)}`);
        assert.ok(result.preserved, 'Reflectivity changes in View preserve the existing image and floor until rendering again');
        assert.ok(reflective.greenExcess > matte.greenExcess + 15,
            'Reflectivity increases the actual green board reflection, not just white softbox highlights');
        assert.ok(reflective.rgb[1] > reflective.rgb[0] * 1.25 && reflective.rgb[1] > reflective.rgb[2] * 1.25);
    },
}, {
    name: 'board-render-dense-copper-keeps-wireframe-responsive',
    async run(page, url) {
        await page.goto(url);
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:-1000px;width:64px;height:64px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
            const boardMaterial = new THREE.MeshStandardMaterial({ color: 0x63422c });
            const copperMaterial = new THREE.MeshStandardMaterial({ color: 0xb47c42 });
            const maskCoatMaterial = new THREE.MeshStandardMaterial({ color: 0x247934 });
            const copperGeometry = new THREE.BufferGeometry();
            const positions = new Float32Array(400 * 500 * 6 * 3);
            const normals = new Float32Array(positions.length);
            let offset = 0;
            for (let y = 0; y < 500; y++) for (let x = 0; x < 400; x++) {
                const left = x / 20 - 10, top = y / 25 - 10;
                for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]) {
                    positions.set([left + dx / 20, 1.6, top + dz / 25], offset);
                    normals[offset + 1] = 1;
                    offset += 3;
                }
            }
            copperGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
            copperGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
            const boardGeometry = new THREE.PlaneGeometry(24, 24);
            boardGeometry.rotateX(-Math.PI / 2);
            boardGeometry.translate(0, 1.6, 0);
            const maskGeometry = boardGeometry.clone();
            const root = new THREE.Group();
            root.add(new THREE.Mesh(boardGeometry, boardMaterial));
            for (const [geometry, material, order] of [
                [copperGeometry, copperMaterial, 2], [maskGeometry, maskCoatMaterial, 5],
            ]) {
                const mesh = new THREE.Mesh(geometry, material);
                mesh.renderOrder = order;
                root.add(mesh);
            }
            const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
            camera.position.set(0, 35, 25);
            camera.lookAt(0, 1.6, 0);
            const originalContext = HTMLCanvasElement.prototype.getContext;
            HTMLCanvasElement.prototype.getContext = function(type, ...args) {
                if (type !== '2d') return originalContext.call(this, type, ...args);
                throw new Error('Wireframe loading must not bake copper textures.');
            };
            try {
                view.setSource({ root, camera, controls: { target: new THREE.Vector3(0, 1.6, 0) },
                    boardMaterial, copperMaterial, maskCoatMaterial });
                const start = performance.now();
                view.snapshot();
                view.fit();
                view.setActive(true);
                view.drawPreview();
                const previewMs = performance.now() - start;
                return { previewMs, mode: view.mode, objects: view.previewScene.children.length };
            } finally {
                HTMLCanvasElement.prototype.getContext = originalContext;
                view.dispose();
                for (const geometry of [copperGeometry, boardGeometry, maskGeometry]) geometry.dispose();
                for (const material of [boardMaterial, copperMaterial, maskCoatMaterial]) material.dispose();
                canvas.remove();
            }
        });
        console.log(`Dense copper responsiveness: ${JSON.stringify(result)}`);
        assert.equal(result.mode, 'adjust');
        assert.ok(result.objects > 0, 'The wireframe is drawn without copper rasterization');
        assert.ok(result.previewMs < 2000, 'A 1.2-million-vertex copper surface must not stall wireframe loading');
    },
}, {
    name: 'board-render-translucent-mask-shows-copper-without-baking',
    async run(page, url) {
        await page.goto(url);
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const { COLOR_RAW_BOARD, COLOR_COPPER_TOP, COLOR_SOLDERMASK, LAYER_STYLE }
                = await import('/src/pcb/modules/board3d-params.js');
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:-1000px;width:128px;height:128px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
            const root = new THREE.Group(), geometries = [];
            const boardMaterial = new THREE.MeshStandardMaterial({ color: `rgb(${COLOR_RAW_BOARD.join(',')})` });
            const copperMaterial = new THREE.MeshStandardMaterial({ color: `rgb(${COLOR_COPPER_TOP.join(',')})` });
            const maskCoatMaterial = new THREE.MeshStandardMaterial({
                color: `rgb(${COLOR_SOLDERMASK.join(',')})`, opacity: LAYER_STYLE.soldermask.o, transparent: true,
            });
            for (const [y, x] of [[1.6, -4], [0, 4]]) {
                for (const [material, order, width, depth, offset] of [
                    [boardMaterial, 0, 24, 24, 0], [copperMaterial, 2, 1.2, 18, x], [maskCoatMaterial, 5, 24, 24, 0],
                ]) {
                    const geometry = new THREE.PlaneGeometry(width, depth);
                    geometry.rotateX(-Math.PI / 2);
                    geometry.translate(offset, y, 0);
                    geometries.push(geometry);
                    const mesh = new THREE.Mesh(geometry, material);
                    mesh.renderOrder = order;
                    root.add(mesh);
                }
            }
            const originalUVs = geometries.map(geometry => Array.from(geometry.getAttribute('uv').array));
            const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
            const source = { root, camera, controls: { target: new THREE.Vector3() },
                boardMaterial, copperMaterial, maskCoatMaterial };
            const images = [];
            try {
                view.setOutputOptions(128, false);
                view.setTargetSamples(128);
                for (const side of [1, -1]) {
                    const y = side > 0 ? 1.6 : 0;
                    const target = new THREE.Vector3(0, y, 0);
                    for (const current of [camera, view.camera]) {
                        current.position.set(0, y + side * 35, 25);
                        current.lookAt(target);
                    }
                    source.controls.target.copy(target);
                    view.setSource(source);
                    view.setActive(true);
                    await new Promise((resolve, reject) => {
                        view.onProgress = progress => {
                            if (progress.state === 'error') reject(new Error(progress.message));
                            if (progress.state === 'complete') resolve();
                        };
                        void view.render();
                    });
                    view.present();
                    const gl = view.renderer.getContext();
                    const sample = (x, z) => {
                        const point = new THREE.Vector3(x, y, z).project(view.camera);
                        const pixels = new Uint8Array(3 * 5 * 4);
                        gl.readPixels(Math.round((point.x + 1) * 64) - 1, Math.round((point.y + 1) * 64) - 2,
                            3, 5, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                        const rgb = [0, 0, 0];
                        for (let i = 0; i < pixels.length; i += 4) {
                            for (let channel = 0; channel < 3; channel++) rgb[channel] += pixels[i + channel] / 15;
                        }
                        return rgb;
                    };
                    const x = side > 0 ? -4 : 4;
                    const tracks = [-5, 0, 5].map(z => {
                        const left = sample(x - 2, z), right = sample(x + 2, z);
                        return { track: sample(x, z), gap: left.map((value, i) => (value + right[i]) / 2) };
                    });
                    images.push({ side, tracks, front: sample(0, 9)[1], back: sample(0, -9)[1] });
                }
                const sourceUnchanged = geometries.every((geometry, i) =>
                    Array.from(geometry.getAttribute('uv').array).every((value, j) => value === originalUVs[i][j]));
                view.dispose();
                return { images, sourceUnchanged };
            } finally {
                if (!view.disposed) view.dispose();
                for (const geometry of geometries) geometry.dispose();
                for (const material of [boardMaterial, copperMaterial, maskCoatMaterial]) material.dispose();
                canvas.remove();
            }
        });
        console.log(`Masked copper and key lighting: ${JSON.stringify(result)}`);
        assert.ok(result.sourceUnchanged, 'Original geometry and UVs remain unchanged');
        for (const image of result.images) {
            const contrast = image.tracks.reduce((sum, point) => sum + Math.hypot(
                ...point.track.map((value, i) => value - point.gap[i])), 0) / image.tracks.length;
            assert.ok(contrast > 8,
                `Actual copper visibly contrasts with adjacent mask on side ${image.side}: ${JSON.stringify(image)}`);
            assert.ok(image.front > image.back * 1.1,
                `A front key produces a visible light falloff on side ${image.side}: ${JSON.stringify(image)}`);
        }
    },
}, {
    name: 'board-render-thin-mask-preserves-full-copper-coverage',
    async run(page, url) {
        await page.goto(url);
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:-1000px;width:64px;height:32px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
            const root = new THREE.Group();
            const boardMaterial = new THREE.MeshStandardMaterial({ color: 0x0000ff });
            const copperMaterial = new THREE.MeshStandardMaterial({ color: 0xff0000 });
            // A transparent coat isolates whether continuing rays reach the copper,
            // rather than stepping past it into the blue substrate.
            const maskCoatMaterial = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0 });
            const geometries = [];
            for (const [material, order] of [[boardMaterial, 0], [copperMaterial, 2], [maskCoatMaterial, 5]]) {
                const geometry = new THREE.PlaneGeometry(40, 20);
                geometry.rotateX(-Math.PI / 2);
                geometry.translate(70, 1.6, 10);
                geometries.push(geometry);
                const mesh = new THREE.Mesh(geometry, material);
                mesh.renderOrder = order;
                root.add(mesh);
            }
            const camera = new THREE.PerspectiveCamera(45, 2, 0.01, 1000);
            camera.position.set(70, 36, 10);
            camera.up.set(0, 0, -1);
            camera.lookAt(70, 1.6, 10);
            camera.updateMatrixWorld();
            const source = { root, camera, controls: { target: new THREE.Vector3(70, 1.6, 10) },
                boardMaterial, copperMaterial, maskCoatMaterial };
            view.setOutputOptions(64, false);
            view.setTargetSamples(32);
            try {
                const results = [];
                for (const [side, offset] of [[1, 0], [1, 1000], [-1, 0], [-1, 1000]]) {
                    const y = side > 0 ? 1.6 : 0;
                    root.position.set(offset, side > 0 ? 0 : 1.6, 0);
                    root.scale.y = side;
                    source.controls.target.set(70 + offset, y, 10);
                    for (const current of [camera, view.camera]) {
                        current.position.set(70 + offset, y + side * 34.4, 10);
                        current.up.set(0, 0, -side);
                        current.lookAt(source.controls.target);
                        current.updateMatrixWorld();
                    }
                    view.controls.target.copy(source.controls.target);
                    view.setSource(source);
                    view.setActive(true);
                    await new Promise((resolve, reject) => {
                        view.onProgress = progress => {
                            if (progress.state === 'error') reject(new Error(progress.message));
                            if (progress.state === 'complete') resolve();
                        };
                        void view.render();
                    });
                    view.present();
                    const gl = view.renderer.getContext();
                    const sample = x => {
                        const point = new THREE.Vector3(x + offset, y, 10).project(view.camera);
                        const pixels = new Uint8Array(3 * 3 * 4);
                        gl.readPixels(Math.round((point.x + 1) * 32) - 1,
                            Math.round((point.y + 1) * 16) - 1, 3, 3, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
                        const rgb = [0, 0, 0];
                        for (let i = 0; i < pixels.length; i += 4) {
                            for (let channel = 0; channel < 3; channel++) rgb[channel] += pixels[i + channel] / 9;
                        }
                        return rgb;
                    };
                    results.push({ side, offset, left: sample(55), right: sample(85) });
                }
                return results;
            } finally {
                view.dispose();
                for (const geometry of geometries) geometry.dispose();
                for (const material of [boardMaterial, copperMaterial, maskCoatMaterial]) material.dispose();
                canvas.remove();
            }
        });
        for (const image of result) {
            for (const region of ['left', 'right']) {
                const [red, , blue] = image[region];
                assert.ok(red > blue * 1.5 && red > 40,
                    `Copper remains visible on the ${region}, board side ${image.side}, offset ${image.offset}, got ${image[region]}`);
            }
        }
    },
}, {
    name: 'board-render-component-material-groups-survive-mesh-order',
    async run(page, url) {
        await page.goto(url);
        const results = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { WebGLPathTracer } = await import('/assets/vendor/pathtracer.module.js');
            const canvas = document.createElement('canvas');
            const renderer = new THREE.WebGLRenderer({ canvas, antialias: false });
            renderer.setSize(8, 8);
            const tracer = new WebGLPathTracer(renderer);
            const scene = new THREE.Scene();
            const camera = new THREE.PerspectiveCamera();
            const geometries = [], materials = [];
            const material = (name, metalness) => {
                const value = new THREE.MeshPhysicalMaterial({ metalness });
                value.name = name;
                materials.push(value);
                return value;
            };
            const meshes = [-4, 4].map((x, index) => {
                const geometry = new THREE.BufferGeometry();
                geometry.setAttribute('position', new THREE.Float32BufferAttribute([
                    -1.8, 0, 0, -0.2, 0, 0, -1, 0, 1,
                    0.2, 0, 0, 1.8, 0, 0, 1, 0, 1,
                ], 3));
                geometry.computeVertexNormals();
                const shell = material(`shell-${index}`, 0.95);
                const plastic = material(`plastic-${index}`, 0);
                let meshMaterials;
                if (index === 0) {
                    geometry.setIndex([0, 1, 2, 3, 4, 5]);
                    // Out-of-order groups and an unused slot must not shift later meshes' materials.
                    geometry.addGroup(3, 3, 0);
                    geometry.addGroup(0, 3, 2);
                    meshMaterials = [plastic, material('unused', 0), shell];
                } else {
                    geometry.addGroup(0, 3, 0);
                    geometry.addGroup(3, 3, 1);
                    meshMaterials = [shell, plastic];
                }
                geometries.push(geometry);
                const mesh = new THREE.Mesh(geometry, meshMaterials);
                mesh.position.x = x;
                return mesh;
            });
            const floorGeometry = new THREE.PlaneGeometry(2, 2);
            geometries.push(floorGeometry);
            const floor = new THREE.Mesh(floorGeometry, material('floor', 0));
            floor.position.x = 12;
            meshes.push(floor);
            scene.add(...meshes);
            try {
                const results = [];
                for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
                    order.forEach((mesh, index) => { meshes[mesh].uuid = `mesh-${index}`; });
                    // Repeated preparation must not accumulate stale groups either.
                    for (let repeat = 0; repeat < 2; repeat++) {
                        const { geometry, materials } = tracer.setScene(scene, camera);
                        const positions = geometry.getAttribute('position');
                        const indices = geometry.getAttribute('materialIndex');
                        const actual = [], expected = [], metalness = [];
                        for (let i = 0; i < positions.count; i++) {
                            const x = positions.getX(i);
                            const name = x > 8 ? 'floor'
                                : x < -2 ? `${x < -4 ? 'shell' : 'plastic'}-0`
                                    : `${x < 4 ? 'shell' : 'plastic'}-1`;
                            const assigned = materials[indices.getX(i)];
                            expected.push(name);
                            actual.push(assigned?.name);
                            metalness.push(assigned?.metalness);
                        }
                        results.push({ order, repeat, actual, expected, metalness,
                            groups: geometry.groups.length });
                    }
                }
                return results;
            } finally {
                tracer.dispose();
                renderer.dispose();
                for (const geometry of geometries) geometry.dispose();
                for (const material of materials) material.dispose();
            }
        });
        for (const result of results) {
            assert.deepEqual(result.actual, result.expected,
                `Each connector face retains its own finish for mesh order ${result.order}, repeat ${result.repeat}`);
            assert.deepEqual(result.metalness, result.expected.map(name => name.startsWith('shell') ? 0.95 : 0));
            assert.equal(result.groups, 5, 'Two shell/plastic pairs and one floor retain exactly five groups');
        }
    },
}];
