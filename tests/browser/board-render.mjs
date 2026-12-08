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
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const setSource = BoardRender.prototype.setSource;
            BoardRender.prototype.setSource = function (source) {
                window.__solderGlossView = this;
                return setSource.call(this, source);
            };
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
        const spinner = progress.locator('.cpcb3d-render-busy');
        const spinnerAnimation = () => spinner.evaluate(element => getComputedStyle(element).animationName);
        const samples = host.getByRole('slider', { name: 'Samples', exact: true });
        const sampleValue = host.locator('[data-act="rendersamplevalue"]');
        const resolution = host.getByRole('combobox', { name: 'Output resolution (long edge)', exact: true });
        const supersampling = host.getByRole('checkbox', { name: 'High Quality', exact: true });
        const background = host.getByRole('combobox', { name: 'Render background', exact: true });
        const reflectivity = host.getByRole('slider', { name: 'Floor reflectivity', exact: true });
        const reflectivityValue = host.locator('[data-act="renderreflectivityvalue"]');
        const roughness = host.getByRole('slider', { name: 'Floor roughness', exact: true });
        const roughnessValue = host.locator('[data-act="renderfloorroughnessvalue"]');
        const maskGloss = host.getByRole('slider', { name: 'Soldermask gloss', exact: true });
        const maskGlossValue = host.locator('[data-act="rendermaskglossvalue"]');
        const controlLayout = await host.evaluate(element => {
            const rows = ['.cpcb3d-render-samples', '.cpcb3d-render-maskgloss', '.cpcb3d-render-reflectivity', '.cpcb3d-render-roughness', '.cpcb3d-render-output', '.cpcb3d-render-canvas']
                .map(selector => element.querySelector(selector).getBoundingClientRect());
            return { stacked: rows.slice(1).every((row, i) => rows[i].bottom <= row.top),
                order: element.querySelector('.cpcb3d-render-roughness').nextElementSibling.className,
                modeText: element.querySelector('.cpcb3d-render-mode'),
                qualityText: element.querySelector('[data-act="rendersupersampling"]').parentElement.textContent.trim() };
        });
        assert.ok(controlLayout.stacked && controlLayout.order === 'cpcb3d-render-output',
            'All sliders are stacked above the other quality controls in both visual and tab order');
        assert.equal(controlLayout.modeText, null, 'The redundant mode text is removed');
        assert.equal(controlLayout.qualityText, 'High Quality');
        assert.equal(await samples.getAttribute('min'), '1');
        assert.equal(await samples.getAttribute('max'), '256');
        assert.equal(await samples.inputValue(), '200');
        assert.equal(await sampleValue.textContent(), '200');
        assert.equal(await resolution.inputValue(), '1024');
        assert.equal(await supersampling.isChecked(), false);
        assert.equal(await background.inputValue(), 'dark');
        assert.equal(await reflectivity.inputValue(), '50');
        assert.equal(await reflectivityValue.textContent(), '50%');
        assert.equal(await roughness.inputValue(), '69');
        assert.equal(await roughnessValue.textContent(), '69%');
        assert.equal(await maskGloss.getAttribute('min'), '0');
        assert.equal(await maskGloss.getAttribute('max'), '100');
        assert.equal(await maskGloss.inputValue(), '50');
        assert.equal(await maskGlossValue.textContent(), '50%');
        // A small panel must not reduce the selected PNG resolution.
        await host.locator('.cpcb3d-render-canvas').evaluate(canvas => {
            canvas.style.width = '128px';
            canvas.style.height = '128px';
        });
        assert.equal(await host.locator('.cpcb3d-render-canvas').isVisible(), true);
        assert.equal(await host.locator('.cpcb3d-cv').isVisible(), false);
        assert.equal(await save.isDisabled(), true);
        assert.equal(await host.getAttribute('data-render-mode'), 'adjust');
        assert.equal(await spinnerAnimation(), 'none', 'Positioning has no busy spinner');
        assert.equal(await adjust.isDisabled(), true);
        assert.equal(await progress.evaluate(element => element.style.getPropertyValue('--render-progress')), '0%',
            'Positioning begins with an empty status-strip progress fill');
        await resolution.selectOption('512');
        await supersampling.check();
        await background.selectOption('light');
        assert.equal(await roughness.inputValue(), '64', 'Untouched roughness follows the studio preset');
        await reflectivity.focus();
        await reflectivity.press('End');
        assert.equal(await reflectivityValue.textContent(), '100%', 'Reflectivity has a live percentage readout');
        const lockedDuringPreparation = await page.evaluate(() => {
            document.querySelector('[data-act="render"]').click();
            const locked = ['rendersamples', 'renderresolution', 'rendersupersampling', 'renderbackground', 'renderreflectivity', 'renderfloorroughness', 'rendermaskgloss']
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
        assert.equal(await roughness.isDisabled(), false);
        assert.equal(await maskGloss.isDisabled(), false);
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
        assert.equal(await roughness.isDisabled(), true);
        assert.equal(await maskGloss.isDisabled(), true);
        assert.equal(await maskGloss.evaluate(input => getComputedStyle(input).filter), 'grayscale(1)');
        assert.equal(await roughness.evaluate(input => getComputedStyle(input).filter), 'grayscale(1)');
        assert.equal(await reflectivity.evaluate(input => getComputedStyle(input).filter), 'grayscale(1)');
        await waitForPage(page, () => {
            const count = document.querySelector('.cpcb3d-render-progress').textContent.match(/· (\d+)\//);
            return count && Number(count[1]) >= 4;
        },
            null, { timeout: 120000 });
        assert.equal(await save.isDisabled(), true, 'Saving cannot overlap queued GPU work');
        const statusFill = await progress.evaluate(element => {
            const count = element.textContent.match(/· (\d+)\/(\d+)/);
            return { percent: parseFloat(element.style.getPropertyValue('--render-progress')),
                completed: Number(count[1]) / Number(count[2]) * 100, step: 100 / Number(count[2]),
                background: getComputedStyle(element).backgroundImage };
        });
        assert.ok(statusFill.percent >= statusFill.completed && statusFill.percent < statusFill.completed + statusFill.step,
            'The status-strip fill tracks actual sample progress, including partial tiles');
        assert.match(statusFill.background, /linear-gradient/, 'The fill is painted behind the readable status text');
        assert.equal(await render.textContent(), 'Stop');
        assert.equal(await host.getAttribute('data-render-mode'), 'render');
        assert.equal(await spinnerAnimation(), 'cpcb-spin', 'The status spinner animates before the rendering text');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        assert.equal(await spinnerAnimation(), 'none', 'Reduced motion keeps the busy indicator stationary');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await spinner.evaluate(element => {
            element.__busyAnimation = element.getAnimations()[0];
            element.__busyTime = element.__busyAnimation.currentTime;
            element.__statusBefore = element.parentElement.textContent;
        });
        await page.waitForTimeout(1100);
        const continuous = await spinner.evaluate(element => ({
            sameAnimation: element.getAnimations()[0] === element.__busyAnimation,
            advancing: element.__busyAnimation.currentTime > element.__busyTime,
            statusUpdated: element.parentElement.textContent !== element.__statusBefore,
            compositorHint: getComputedStyle(element).willChange,
        }));
        assert.ok(continuous.statusUpdated && continuous.sameAnimation && continuous.advancing,
            'Sample/timer status updates preserve the spinner node and advancing animation');
        assert.equal(continuous.compositorHint, 'transform', 'The spinner has its own compositing hint');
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
        const finishingFeedback = await render.evaluate(button => {
            button.click();
            const host = button.closest('.cpcb3d-host');
            return button.disabled && button.textContent === 'Finishing…'
                && host.dataset.renderMode === 'render'
                && host.querySelector('.cpcb3d-render-progress').textContent.startsWith('Finishing up…')
                && getComputedStyle(host.querySelector('.cpcb3d-render-busy')).animationName === 'cpcb-spin'
                && host.querySelector('[data-act="rendersave"]').disabled;
        });
        assert.ok(finishingFeedback, 'Stop shows finishing feedback and keeps Save and interaction locked until denoising completes');
        await waitForPage(page, () => document.querySelector('.cpcb3d-render-progress').textContent.startsWith('Render stopped'));
        assert.match(await progress.textContent(), /Render stopped/);
        assert.equal(await host.getAttribute('data-render-mode'), 'view');
        assert.equal(await spinnerAnimation(), 'none', 'Finishing stops the spinner when the image enters View mode');
        assert.equal(await render.textContent(), 'Render');
        await gesture();
        const stoppedProgress = await progress.textContent();
        const stoppedFill = await progress.evaluate(element => element.style.getPropertyValue('--render-progress'));
        await page.waitForTimeout(1100);
        assert.equal(await progress.textContent(), stoppedProgress, 'Stopped image and elapsed time remain fixed after gestures');
        assert.equal(await progress.evaluate(element => element.style.getPropertyValue('--render-progress')), stoppedFill,
            'Stopping preserves the sampled fraction instead of filling a partial image to 100%');
        assert.equal(await save.isDisabled(), false);
        assert.equal(await roughness.isDisabled(), false);
        assert.deepEqual(await host.locator('.cpcb3d-render-canvas').evaluate(canvas =>
            [canvas.width, canvas.height]), [1024, 1024], 'High Quality doubles both rendering dimensions');
        assert.match(await progress.textContent(), /High Quality/, 'Status uses the same name as the quality checkbox');
        const previousOutput = await progress.textContent();
        await page.evaluate(() => {
            const view = window.__solderGlossView;
            const sources = view.source.root.children.filter(child => child.isMesh && child.visible);
            const index = sources.findIndex(child => child.material === view.source.maskCoatMaterial);
            if (index < 0) throw new Error('The board fixture has no soldermask mesh');
            window.__solderGlossMaskIndex = index;
            window.__solderGlossPreviousMaterial = view.boardRoot.children[index].material;
            window.__solderGlossPreviousImage = view.denoisedTarget;
        });
        await maskGloss.focus();
        await maskGloss.press('End');
        assert.equal(await maskGlossValue.textContent(), '100%', 'Gloss has a live percentage readout');
        assert.equal(await page.evaluate(() => {
            const view = window.__solderGlossView;
            return view.dirty && view.boardRoot.children[window.__solderGlossMaskIndex].material === window.__solderGlossPreviousMaterial
                && view.denoisedReady && view.denoisedTarget === window.__solderGlossPreviousImage;
        }), true, 'Changing gloss in View leaves the current snapshot and denoised image intact');
        await roughness.focus();
        await roughness.press('Home');
        for (let i = 0; i < 20; i++) await roughness.press('ArrowRight');
        assert.equal(await roughnessValue.textContent(), '20%');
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
                            if (pixels[i + 1] > pixels[i] * 1.1 && pixels[i + 1] > pixels[i + 2] * 1.1) greenPixels++;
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
        await canvas.evaluate(canvas => { canvas.style.width = '32px'; canvas.style.height = '32px'; });
        // Bound the next renders without changing production presets or bypassing UI events.
        await resolution.evaluate(select => select.add(new Option('32 px (test)', '32')));
        await resolution.selectOption('32');
        await samples.focus();
        await samples.press('Home');
        await render.click();
        await waitForPage(page, () => document.querySelector('.cpcb3d-render-progress').textContent.startsWith('Render complete'),
            null, { timeout: 120000 });
        const glossApplied = await page.evaluate(() => {
            const view = window.__solderGlossView;
            const material = view.boardRoot.children[window.__solderGlossMaskIndex].material;
            const previous = window.__solderGlossPreviousMaterial;
            return { changed: material !== previous, rougherBefore: material.roughness < previous.roughness,
                strongerCoat: material.clearcoat > previous.clearcoat, opacity: material.opacity === previous.opacity,
                color: material.color.equals(previous.color), attenuation: material.attenuationColor.equals(previous.attenuationColor) };
        });
        assert.deepEqual(glossApplied, { changed: true, rougherBefore: true, strongerCoat: true,
            opacity: true, color: true, attenuation: true }, 'Rendering again from View applies gloss without changing mask colour or opacity');
        const invalidGlossRejected = await page.evaluate(() => {
            const view = window.__solderGlossView;
            return [-1, 101, 2.5, NaN].every(value => {
                try { view.setSolderMaskGloss(value); return false; } catch (error) { return error instanceof RangeError; }
            }) && view.solderMaskGloss === 100;
        });
        assert.equal(invalidGlossRejected, true, 'Invalid gloss cannot corrupt the selected finish');
        await canvas.evaluate(canvas => { canvas.style.width = '128px'; canvas.style.height = '128px'; });
        await adjust.click();
        assert.equal(await host.getAttribute('data-render-mode'), 'adjust');
        assert.equal(await progress.evaluate(element => element.style.getPropertyValue('--render-progress')), '0%',
            'Adjust clears the progress fill along with the image');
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
            assert.equal(await progress.evaluate(element => element.style.getPropertyValue('--render-progress')), '100%',
                'A fully sampled image fills the status strip');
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
                for (const resolution of [512, 1024, 2048]) {
                    for (const supersampling of [false, true]) {
                        view.setOutputOptions(resolution, supersampling);
                        sizes.push(view.getRenderSize());
                    }
                }
                canvas.style.width = '90px';
                canvas.style.height = '160px';
                view.setOutputOptions(1024, true);
                const portrait = view.getRenderSize();
                canvas.style.width = '160px';
                canvas.style.height = '160px';
                view.setOutputOptions(2048, true);
                const squareHighQuality = view.getRenderSize();
                const hardwareErrors = [];
                const gpuContext = view.renderer.getContext();
                const originalParameter = gpuContext.getParameter;
                try {
                    for (const [kind, texture, buffer, viewport] of [
                        ['texture', 2048, 8192, [8192, 8192]],
                        ['renderbuffer', 8192, 2048, [8192, 8192]],
                        ['viewport-width', 8192, 8192, [2048, 8192]],
                        ['viewport-height', 8192, 8192, [8192, 2048]],
                    ]) {
                        gpuContext.getParameter = parameter => parameter === gpuContext.MAX_TEXTURE_SIZE ? texture
                            : parameter === gpuContext.MAX_RENDERBUFFER_SIZE ? buffer
                            : parameter === gpuContext.MAX_VIEWPORT_DIMS ? viewport
                            : originalParameter.call(gpuContext, parameter);
                        let message = '';
                        try { view.getRenderSize(); }
                        catch (error) { message = error.message; }
                        hardwareErrors.push({ kind, message });
                    }
                } finally { gpuContext.getParameter = originalParameter; }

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
                    oldEdgesDisposed: disposed === edges.length, sizes, portrait, downsample,
                    squareHighQuality, hardwareErrors,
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
        assert.deepEqual(studio.sizes, [512, 1024, 2048].flatMap(width => [1, 2].map(factor => ({
            width, height: width * 9 / 16, renderWidth: width * factor, renderHeight: width * 9 / 16 * factor,
        }))), 'Every output preset preserves landscape framing with and without High Quality');
        assert.deepEqual(studio.portrait, { width: 576, height: 1024, renderWidth: 1152, renderHeight: 2048 },
            'Portrait framing is preserved too');
        assert.deepEqual(studio.squareHighQuality, { width: 2048, height: 2048, renderWidth: 4096, renderHeight: 4096 },
            '2048 High Quality is allowed without allocating or rendering its full-size buffers in the test');
        for (const error of studio.hardwareErrors) {
            assert.match(error.message, /GPU's 2048-pixel limit/, `${error.kind} still limits output dimensions`);
        }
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
        assert.equal(await roughness.isVisible(), false);
        assert.equal(await maskGloss.isVisible(), false);
        await page.locator('#pcbRenderView').click();
        assert.equal(await background.inputValue(), 'dark', 'The next-render studio choice survives view switches');
        assert.equal(await reflectivity.inputValue(), '0', 'The next-render reflectivity survives view switches');
        assert.equal(await roughness.inputValue(), '20', 'Custom roughness survives studio and view switches');
        assert.equal(await maskGloss.inputValue(), '100', 'Soldermask gloss survives view switches');
        await page.evaluate(async () => {
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            getBoardViewPanel(window.bootstrap.pcbApp).close();
        });
        assert.deepEqual(shaderErrors, [], 'The renderer has no Three.js deprecations, shader warnings or WebGL errors');
    },
}, {
    name: 'board-render-photo-highlight-and-close-finishing',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const original = BoardRender.prototype.setActive;
            BoardRender.prototype.setActive = function (...args) {
                window.__photoView = this;
                BoardRender.prototype.setActive = original;
                return original.apply(this, args);
            };
        });
        const photo = page.locator('#pcbRenderView');
        assert.equal(await photo.getAttribute('title'), 'Toggle Photo View');
        await photo.click();
        await waitForPage(page, () => window.__photoView && !document.querySelector('.cpcb3d-spinner3d').classList.contains('show'));
        const host = page.locator('.cpcb3d-host');
        const progress = host.locator('.cpcb3d-render-progress');
        const save = host.locator('[data-act="rendersave"]');
        await host.getByRole('slider', { name: 'Soldermask gloss', exact: true }).fill('73');
        assert.equal(await photo.evaluate(button => button.classList.contains('active')), true);
        const photoColour = await photo.evaluate(button => getComputedStyle(button).backgroundColor);
        await page.locator('#pcb3dView').click();
        assert.equal(await photo.evaluate(button => button.classList.contains('active')), false);
        await waitForPage(page, colour => getComputedStyle(document.querySelector('#pcb3dView')).backgroundColor === colour, photoColour);
        assert.equal(await page.locator('#pcb3dView').evaluate(button => getComputedStyle(button).backgroundColor), photoColour,
            'Photo View uses the same selected highlight as 3D View');
        await photo.click();
        const beginBlockedRender = async () => {
            await page.evaluate(async () => {
                const view = window.__photoView;
                view.canvas.style.cssText = 'width:16px;height:16px';
                view.setOutputOptions(16, false);
                view.setTargetSamples(256);
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                const gl = view.renderer.getContext();
                const original = gl.clientWaitSync;
                window.__photoGpuBlocked = false;
                gl.clientWaitSync = (...args) => {
                    if (view.samples < 1) return original.call(gl, ...args);
                    window.__photoGpuBlocked = true;
                    return gl.TIMEOUT_EXPIRED;
                };
                await view.render();
                const tracer = view.tracer;
                const renderSample = tracer.renderSample;
                // This lifecycle test does not need an expensive software path-traced sample.
                tracer.renderSample = () => { tracer._pathTracer.samples++; };
                window.__releasePhotoGpu = () => {
                    gl.clientWaitSync = original;
                    tracer.renderSample = renderSample;
                };
            });
            await waitForPage(page, () => window.__photoGpuBlocked);
        };
        await beginBlockedRender();
        const hidden = await page.evaluate(async () => {
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            document.querySelector('[data-act="close"]').click();
            const view = window.__photoView;
            return { hidden: getBoardViewPanel(window.bootstrap.pcbApp).hidden, state: view.state,
                active: view.active, samples: view.samples };
        });
        assert.ok(hidden.hidden && !hidden.active && hidden.state === 'finishing',
            'Closing hides the panel and starts Stop finishing without waiting for the GPU');
        await host.waitFor({ state: 'hidden' });
        assert.equal(await photo.evaluate(button => button.classList.contains('active')), false);
        assert.equal(await page.evaluate(() => window.__photoView.state), 'finishing',
            'The window is hidden while finishing remains blocked');
        await photo.evaluate(button => button.click());
        assert.equal(await photo.evaluate(button => button.classList.contains('active')), true);
        assert.equal(await host.locator('[data-act="render"]').textContent(), 'Finishing…');
        assert.equal(await save.isDisabled(), true);
        await host.locator('[data-act="close"]').evaluate(button => button.click());
        await page.evaluate(() => window.__releasePhotoGpu());
        await waitForPage(page, () => ['complete', 'error'].includes(window.__photoView.state));
        assert.equal(await page.evaluate(() => window.__photoView.state), 'complete',
            await page.evaluate(() => window.__photoView.message));
        assert.equal(await page.evaluate(() => window.__photoView.denoisedReady), true);
        assert.equal(await page.evaluate(() => window.__photoView.samples), hidden.samples,
            'Background finishing never resumes sampling');
        assert.equal(await page.evaluate(() => window.__photoView.elapsedTimer), 0);
        await photo.click();
        assert.equal(await save.isDisabled(), false, 'Reopening preserves the finished partial image');
        assert.equal(await host.getByRole('slider', { name: 'Soldermask gloss', exact: true }).inputValue(), '73',
            'Soldermask gloss survives hiding and reopening');
        assert.match(await progress.textContent(), /Render stopped/);
        await waitForPage(page, () => !document.querySelector('.cpcb3d-host').classList.contains('cpcb3d-sliding'));
        assert.equal(await host.isVisible(), true, 'An interrupted hide cannot hide the reopened panel');

        const popupPromise = page.waitForEvent('popup');
        await host.locator('[data-act="pop"]').click();
        const popup = await popupPromise;
        assert.equal(await popup.title(), 'ClearPCB — Photo View');
        assert.equal(await popup.getByRole('slider', { name: 'Soldermask gloss', exact: true }).inputValue(), '73',
            'Soldermask gloss survives popping out');
        await page.locator('#pcb3dView').click();
        assert.equal(await popup.title(), 'ClearPCB — 3D View');
        await photo.click();
        assert.equal(await popup.title(), 'ClearPCB — Photo View', 'Changing back updates an existing pop-out title');
        await beginBlockedRender();
        await page.evaluate(() => { void window.__photoView.stopRendering(); });
        await popup.close();
        await waitForPage(page, async () => {
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            return getBoardViewPanel(window.bootstrap.pcbApp).hidden;
        });
        assert.equal(await page.evaluate(() => window.__photoView.state), 'finishing',
            'Closing a pop-out preserves a denoise already in progress');
        await page.evaluate(() => window.__releasePhotoGpu());
        await waitForPage(page, () => ['complete', 'error'].includes(window.__photoView.state));
        assert.equal(await page.evaluate(() => window.__photoView.state), 'complete',
            await page.evaluate(() => window.__photoView.message));
        assert.equal(await page.evaluate(() => window.__photoView.denoisedReady), true,
            'GPU polling survives the closed pop-out window');
        await photo.click();
        const stoppedBeforeSamples = await page.evaluate(async () => {
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            const view = window.__photoView;
            view.preview();
            void view.render();
            getBoardViewPanel(window.bootstrap.pcbApp).hide();
            return { state: view.state, samples: view.samples, timer: view.elapsedTimer };
        });
        assert.deepEqual(stoppedBeforeSamples, { state: 'complete', samples: 0, timer: 0 },
            'Closing during preparation stops immediately without starting denoising');
        await page.evaluate(async () => {
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            getBoardViewPanel(window.bootstrap.pcbApp).close();
        });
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
            gl.clientWaitSync = (...args) => {
                if (view.samples < 1) return originalWait.call(gl, ...args);
                release();
                return gl.TIMEOUT_EXPIRED;
            };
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
                const stopping = view.stopRendering();
                const finishingFeedback = latest.message.startsWith('Finishing up…') && view.mode === 'render'
                    && !view.controls.enabled && view.elapsedTimer !== 0;
                gl.clientWaitSync = originalWait;
                await stopping;
                const stopped = { mode: view.mode, timer: view.elapsedTimer, elapsed: view.elapsedMs };
                const denoised = view.denoisedReady && view.samples === initialSamples;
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
                const finishingIgnored = view.mode === 'render';
                view.setActive(false);
                return { zoomPending, cameraLocked, lockedPose, renderPose, viewPose, elapsedWhileWaiting,
                    timerMessage, noExtraWork, stopped, frozenElapsed, adjusted, finishingLocked,
                    finishingFeedback, denoised, finishingIgnored, finishingStoppedOnHide: view.mode === 'view' };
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
        assert.ok(result.finishingFeedback && result.denoised,
            'Stop denoises even a single-sample image after the queued GPU work completes, without sampling again');
        assert.equal(result.adjusted.mode, 'adjust');
        assert.equal(result.adjusted.enabled, true);
        assert.equal(result.adjusted.elapsed, 0);
        assert.doesNotMatch(result.adjusted.message, /Elapsed/);
        assert.ok(result.finishingLocked && result.finishingIgnored && result.finishingStoppedOnHide,
            'Finishing ignores another Stop, but leaving the view still cancels active work');
    },
}, {
    name: 'board-render-gpu-timeout-and-no-progress-errors',
    async run(page, url) {
        await page.goto(url);
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const { RENDER_GPU_TIMEOUT_MS, RENDER_PROGRESS_TIMEOUT_MS } = await import('/src/pcb/modules/board3d-params.js');
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:0;top:0;width:16px;height:16px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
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
            view.setTargetSamples(128);
            const gl = view.renderer.getContext();
            const originalWait = gl.clientWaitSync;
            const originalNow = performance.now;
            let offset = 0;
            performance.now = () => originalNow.call(performance) + offset;
            // Isolate scheduling and error handling from expensive ray tracing.
            view.tracer = { samples: 0, isCompiling: false, tiles: { set() {} },
                setScene() {}, reset() {}, renderSample() {}, dispose() {} };
            view.present = () => {};
            try {
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                let polls = 0;
                gl.clientWaitSync = () => ++polls < 3 ? gl.TIMEOUT_EXPIRED : gl.CONDITION_SATISFIED;
                const delayed = await view.waitForGpu(view.version) && !view.cancelGpuWait && polls === 3;
                gl.clientWaitSync = () => gl.TIMEOUT_EXPIRED;
                const pending = view.waitForGpu(view.version);
                await new Promise(resolve => setTimeout(resolve, 20));
                view.stop();
                const cancelled = !await pending && !view.cancelGpuWait;
                offset += RENDER_GPU_TIMEOUT_MS;
                await new Promise(resolve => setTimeout(resolve, 20));
                const cancellationQuiet = view.state === 'preview';
                const failures = [];
                for (const kind of ['sampling', 'stop', 'compilation', 'poll-error']) {
                    offset = 0;
                    view.preview();
                    view.tracer.samples = 0;
                    view.tracer.isCompiling = kind === 'compilation';
                    view.tracer.renderSample = () => {
                        if (kind !== 'compilation') view.tracer.samples = 14;
                    };
                    let release;
                    const waiting = new Promise(resolve => { release = resolve; });
                    let resolveFailure;
                    const failed = new Promise(resolve => { resolveFailure = resolve; });
                    view.onProgress = progress => {
                        if (progress.state === 'error') resolveFailure(progress);
                    };
                    let holding = kind === 'stop';
                    gl.clientWaitSync = () => {
                        release();
                        if (holding) return gl.TIMEOUT_EXPIRED;
                        if (kind === 'poll-error') throw new Error('Simulated GPU monitor failure');
                        offset += kind === 'compilation' ? RENDER_PROGRESS_TIMEOUT_MS : RENDER_GPU_TIMEOUT_MS;
                        return kind === 'compilation' ? gl.CONDITION_SATISFIED : gl.TIMEOUT_EXPIRED;
                    };
                    await view.render();
                    let finishingFeedback = false;
                    if (kind === 'stop') {
                        await waiting;
                        const finishing = view.stopRendering();
                        finishingFeedback = view.state === 'finishing' && view.message.startsWith('Finishing up…');
                        holding = false;
                        await finishing;
                    }
                    const progress = await failed;
                    failures.push({ kind, message: progress.message, mode: progress.mode,
                        unlocked: view.controls.enabled, timer: view.elapsedTimer,
                        waitCleared: view.cancelGpuWait === null, samples: view.samples, finishingFeedback });
                }
                return { delayed, cancelled, cancellationQuiet, failures };
            } finally {
                gl.clientWaitSync = originalWait;
                performance.now = originalNow;
                view.dispose();
                geometry.dispose();
                material.dispose();
                canvas.remove();
            }
        });
        assert.ok(result.delayed, 'A GPU fence may time out several polls before completing normally');
        assert.ok(result.cancelled && result.cancellationQuiet, 'Cancellation clears the wait without a later timeout error');
        for (const failure of result.failures) {
            assert.equal(failure.mode, 'adjust', failure.kind);
            assert.ok(failure.unlocked && failure.waitCleared, failure.kind);
            assert.equal(failure.timer, 0, 'Failure stops the elapsed timer');
            assert.equal(failure.samples, 0, 'An unfinished failed image cannot be exported');
            assert.match(failure.message, /^Render failed:/);
            if (failure.kind === 'poll-error') assert.match(failure.message, /Simulated GPU monitor failure/);
            else {
                assert.match(failure.message, /lower output resolution.*High Quality/);
                assert.match(failure.message, failure.kind === 'compilation'
                    ? /Shader compilation made no progress for 180 seconds/
                    : /GPU work did not complete within 60 seconds.*14\/128/);
            }
            if (failure.kind === 'stop') assert.ok(failure.finishingFeedback);
        }
    },
}, {
    name: 'board-render-gpu-error-flags-and-framebuffer-failures',
    async run(page, url) {
        await page.goto(url);
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:0;top:0;width:16px;height:16px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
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
            const gl = view.renderer.getContext();
            const originalGetError = gl.getError;
            const originalWait = gl.clientWaitSync;
            const originalLost = gl.isContextLost;
            const originalFramebuffer = gl.checkFramebufferStatus;
            const target = new THREE.WebGLRenderTarget(16, 16);
            let kind;
            let flags = [];
            let sampled = 0;
            view.tracer = {
                samples: 0, isCompiling: false, tiles: { set() {} }, target,
                setScene() { if (kind === 'setup') flags.push(gl.OUT_OF_MEMORY); },
                reset() { this.samples = 0; },
                renderSample() {
                    sampled++;
                    this.samples = 1;
                    if (kind === 'sampling') flags.push(gl.INVALID_OPERATION, gl.INVALID_VALUE);
                },
                dispose() { target.dispose(); },
            };
            view.present = () => {};
            view.denoiseMaterial = { uniforms: { map: { value: null }, kSigma: { value: 0 } } };
            view.denoiseQuad = {
                render() {
                    if (kind === 'denoising' && view.renderer.getRenderTarget()) flags.push(gl.INVALID_FRAMEBUFFER_OPERATION);
                },
                dispose() {},
            };
            const failures = [];
            try {
                await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
                gl.getError = () => flags.length ? flags.shift() : originalGetError.call(gl);
                gl.isContextLost = () => kind === 'context-loss' && sampled > 0;
                gl.checkFramebufferStatus = target => kind === 'framebuffer'
                    ? gl.FRAMEBUFFER_INCOMPLETE_ATTACHMENT : originalFramebuffer.call(gl, target);
                gl.clientWaitSync = () => {
                    if (kind === 'completion') flags.push(gl.OUT_OF_MEMORY);
                    return gl.CONDITION_SATISFIED;
                };
                for (kind of ['setup', 'sampling', 'completion', 'context-loss', 'denoising', 'framebuffer']) {
                    flags = [];
                    sampled = 0;
                    view.preview();
                    let resolveFailure;
                    const failed = new Promise(resolve => { resolveFailure = resolve; });
                    view.onProgress = progress => {
                        if (progress.state === 'error') resolveFailure(progress);
                    };
                    if (kind === 'denoising' || kind === 'framebuffer') {
                        view.renderSize = { width: 16, height: 16, renderWidth: 16, renderHeight: 16 };
                        view.samples = 1;
                        view.report('rendering', 'Test partial render');
                        await view.stopRendering();
                    } else await view.render();
                    const progress = await failed;
                    failures.push({ kind, message: progress.message, samples: view.samples, mode: progress.mode,
                        timer: view.elapsedTimer, waitCleared: view.cancelGpuWait === null,
                        denoised: view.denoisedReady, targetReleased: view.denoisedTarget === null,
                        framebufferReset: view.renderer.getRenderTarget() === null, sampled });
                }
                kind = '';
                let calls = 0;
                gl.getError = () => { calls++; return 0x9999; };
                let persistentMessage;
                try { view.checkGpuErrors('Persistent driver error'); }
                catch (error) { persistentMessage = error.message; }
                return { failures, calls, persistentMessage };
            } finally {
                gl.getError = originalGetError;
                gl.clientWaitSync = originalWait;
                gl.isContextLost = originalLost;
                gl.checkFramebufferStatus = originalFramebuffer;
                view.denoiseMaterial = null;
                view.dispose();
                geometry.dispose();
                material.dispose();
                canvas.remove();
            }
        });
        const messages = {
            setup: /Render setup.*OUT_OF_MEMORY/,
            sampling: /Sampling and presentation.*INVALID_OPERATION, INVALID_VALUE/,
            completion: /Sampling and presentation completion.*OUT_OF_MEMORY/,
            'context-loss': /Sampling and presentation.*CONTEXT_LOST_WEBGL/,
            denoising: /Denoising tile \(0, 0\).*INVALID_FRAMEBUFFER_OPERATION/,
            framebuffer: /Denoise target setup.*Incomplete framebuffer/,
        };
        for (const failure of result.failures) {
            assert.match(failure.message, messages[failure.kind]);
            assert.match(failure.message, /16 x 16 px.*lower output resolution.*High Quality/);
            assert.equal(failure.mode, 'adjust');
            assert.equal(failure.samples, 0, 'GPU errors invalidate the partial image instead of allowing export');
            assert.equal(failure.timer, 0);
            assert.ok(failure.waitCleared && failure.targetReleased && failure.framebufferReset && !failure.denoised,
                'GPU failure releases pending waits and denoising targets, including while Stop is finishing');
            assert.ok(failure.sampled <= 1, 'A failed sample is not retried into a possibly corrupted accumulation');
        }
        assert.equal(result.calls, 16, 'Persistent driver flags cannot cause an infinite loop');
        assert.match(result.persistentMessage, /Unknown error \(0x9999\).*Error flags did not clear/);
    },
}, {
    name: 'board-render-component-roughness-varies-by-placement',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const { getBuiltInModel3D } = await import('/src/components/BuiltInModels3D.js');
            const app = window.bootstrap.pcbApp;
            for (const [id, x] of [['component-a', 20], ['component-b', 30], ['component-fallback', 40]]) {
                app.placements.set(id, { x, y: -20, rotation: 0, side: 'top', padOffsets: [],
                    model3dObj: id === 'component-fallback' ? null : getBuiltInModel3D('ClearPCB:soic8') });
            }
        });
        await page.locator('#pcb3dView').click();
        await waitForPage(page, () => !document.querySelector('.cpcb3d-spinner3d').classList.contains('show'));
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            const { fallbackBoxMesh } = await import('/src/pcb/modules/board3d-parts.js');
            const source = getBoardViewPanel(window.bootstrap.pcbApp).scene;
            const ids = ['component-a', 'component-b', 'component-fallback'];
            const parts = ids.map(id => source.root.children.find(child => child.userData.photoComponentId === id));
            if (parts.some(part => !part)) throw new Error('Expected component placement metadata on every body mesh');
            source.replaceMesh(parts[2], fallbackBoxMesh({ x: 40, y: -20 }), true);
            const sourceState = parts.map(part => ({
                geometry: part.geometry,
                material: part.material,
                roughness: (Array.isArray(part.material) ? part.material : [part.material]).map(material => material.roughness),
            }));
            const canvas = document.createElement('canvas');
            canvas.style.cssText = 'position:fixed;left:-1000px;width:64px;height:64px';
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
            try {
                view.setSource(source);
                const snapshot = () => {
                    view.snapshot();
                    const originals = source.root.children.filter(child => child instanceof THREE.Mesh && child.visible);
                    return Object.fromEntries(ids.map(id => {
                        const index = originals.findIndex(child => child.userData.photoComponentId === id);
                        const material = view.boardRoot.children[index].material;
                        return [id, (Array.isArray(material) ? material : [material]).map(value => value.roughness)];
                    }));
                };
                const initial = snapshot();
                source.root.add(parts[0]);
                const reordered = snapshot();
                const originalUnchanged = parts.every((part, i) => part.geometry === sourceState[i].geometry
                    && part.material === sourceState[i].material
                    && (Array.isArray(part.material) ? part.material : [part.material])
                        .every((material, j) => material.roughness === sourceState[i].roughness[j]));
                return { initial, reordered, originalUnchanged, idAfterReplacement: parts[2].userData.photoComponentId };
            } finally {
                view.dispose();
                canvas.remove();
                getBoardViewPanel(window.bootstrap.pcbApp).close();
            }
        });
        assert.deepEqual(result.reordered, result.initial, 'Roughness stays stable across snapshots and mesh order');
        assert.ok(result.initial['component-a'].length > 1, 'Real component material groups are covered');
        assert.equal(result.initial['component-a'].length, result.initial['component-b'].length);
        assert.notDeepEqual(result.initial['component-a'], result.initial['component-b'],
            'Identical component models have different placement-specific finishes');
        assert.ok(result.initial['component-fallback'].length, 'Fallback component bodies also receive a finish');
        assert.equal(result.idAfterReplacement, 'component-fallback', 'Replacing a model retains its placement identity');
        assert.ok(result.originalUnchanged, '3D source materials and geometry are not modified');
    },
}, {
    name: 'board-render-denoiser-invalid-pixel-isolation',
    async run(page, url) {
        await page.goto(url);
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { DenoiseMaterial, FullScreenQuad } = await import('/assets/vendor/pathtracer.module.js');
            const width = 80, height = 24;
            const data = new Float32Array(width * height * 4);
            for (let i = 0; i < data.length; i += 4) data.set([0.4, 0.5, 0.6, 1], i);
            const index = (x, y) => (y * width + x) * 4;
            data[index(8, 12)] = NaN;
            data[index(24, 12) + 1] = Infinity;
            data[index(40, 12) + 3] = NaN;
            for (let y = 9; y <= 15; y++) for (let x = 53; x <= 59; x++) {
                data[index(x, y)] = NaN;
            }
            for (let y = 11; y <= 13; y++) for (let x = 71; x <= 73; x++) {
                data.set([0.01, 0.01, 0.01, 1], index(x, y));
            }
            const texture = new THREE.DataTexture(data, width, height, THREE.RGBAFormat, THREE.FloatType);
            texture.magFilter = texture.minFilter = THREE.NearestFilter;
            texture.needsUpdate = true;
            const renderer = new THREE.WebGLRenderer();
            const target = new THREE.WebGLRenderTarget(width, height, {
                type: THREE.FloatType, depthBuffer: false, stencilBuffer: false,
                minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
            });
            const material = new DenoiseMaterial({ map: texture, sigma: 2, kSigma: 1.5, threshold: 0.04 });
            const quad = new FullScreenQuad(material);
            try {
                target.scissorTest = true;
                renderer.setRenderTarget(target);
                for (let x = 0; x < width; x += 24) {
                    target.scissor.set(x, 0, Math.min(24, width - x), height);
                    renderer.setRenderTarget(target);
                    quad.render(renderer);
                }
                const output = new Float32Array(data.length);
                renderer.readRenderTargetPixels(target, 0, 0, width, height, output);
                const corruptRegions = [];
                for (const center of [8, 24, 40]) {
                    let invalid = 0, maxError = 0;
                    for (let y = 9; y <= 15; y++) for (let x = center - 3; x <= center + 3; x++) {
                        for (let channel = 0; channel < 4; channel++) {
                            const value = output[index(x, y) + channel];
                            if (!Number.isFinite(value)) invalid++;
                            else maxError = Math.max(maxError, Math.abs(value - [0.4, 0.5, 0.6, 1][channel]));
                        }
                    }
                    corruptRegions.push({ invalid, maxError });
                }
                const gl = renderer.getContext();
                return { corruptRegions, dark: Array.from(output.slice(index(72, 12), index(72, 12) + 4)),
                    unresolved: !Number.isFinite(output[index(56, 12)]), gpuError: gl.getError() };
            } finally {
                renderer.setRenderTarget(null);
                quad.dispose();
                material.dispose();
                texture.dispose();
                target.dispose();
                renderer.dispose();
            }
        });
        for (const region of result.corruptRegions) {
            assert.equal(region.invalid, 0, `Non-finite samples must not contaminate the filter: ${JSON.stringify(result)}`);
            assert.ok(region.maxError < 0.01, `An isolated invalid pixel is reconstructed from its neighbors: ${JSON.stringify(result)}`);
        }
        assert.ok(result.dark.slice(0, 3).every(value => value < 0.02),
            `The denoiser must retain valid dark details: ${JSON.stringify(result.dark)}`);
        assert.ok(result.unresolved, 'A neighborhood with no valid samples must not be silently invented');
        assert.equal(result.gpuError, 0, 'Tiled denoising must not produce WebGL errors');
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
                    [-40, -4, -25, 0.5, 0], [18, 24, 30, 0.5, Math.PI / 4],
                ]) {
                    view.camera.position.set(x, y, z);
                    view.camera.lookAt(0, 0, 0);
                    view.camera.rotateZ(roll);
                    view.camera.aspect = aspect;
                    view.camera.updateProjectionMatrix();
                    view.positionStudio();
                    const center = view.bounds.getCenter(new THREE.Vector3());
                    const forward = view.camera.position.clone().sub(center).setY(0).normalize();
                    const right = new THREE.Vector3(forward.z, 0, -forward.x);
                    const windowDirections = [0, 3].every(index => {
                        const offset = view.softboxes[index].position.clone().sub(center);
                        return offset.dot(forward) < 0 && offset.dot(right) * (index === 0 ? -1 : 1) > 0;
                    });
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
                    const directHidden = view.softboxes.every(light => {
                        light.updateMatrixWorld(true);
                        const corners = [];
                        for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
                            corners.push(light.localToWorld(new THREE.Vector3(dx * light.width / 2, dy * light.height / 2, 0))
                                .applyMatrix4(view.camera.matrixWorldInverse));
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
                            if (data[(py * 512 + px) * 4] <= 1) continue;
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
                    results.push({ pose: [x, y, z, aspect, roll], hidden, directHidden, windowDirections,
                        stable, visibleEnvironment, brightEnvironment });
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
            assert.ok(result.hidden, `All four emitters stay outside the floor's reflected frame, including at zero roughness: ${JSON.stringify(result)}`);
            assert.ok(result.directHidden, `All four emitters stay outside the direct camera frame: ${JSON.stringify(result)}`);
            assert.ok(result.windowDirections, 'Window lights retain the rear-left key and rear-right fill directions');
            assert.ok(result.stable, 'Repeated renders do not accumulate light movement or intensity');
            assert.equal(result.visibleEnvironment, 0, `HDR softbox images stay out of floor reflections: ${JSON.stringify(result)}`);
            assert.equal(result.brightEnvironment, 0, 'Smooth studio fill does not duplicate the physical light emitters');
        }
    },
}, {
    name: 'board-render-small-blank-board-has-no-coordinate-square',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const { PcbDocument } = await import('/src/core/PcbDocument.js');
            const { rectangleBoardOutline } = await import('/src/shared/pcb/board-outline.js');
            const model = new PcbDocument();
            model.setBoardOutline(rectangleBoardOutline(20, 14));
            const project = window.bootstrap.project;
            const data = project.serialize();
            data.pcb = model.serializeSection();
            await project.load(data);
        });
        await page.locator('#pcb3dView').click();
        await waitForPage(page, () => !document.querySelector('.cpcb3d-spinner3d').classList.contains('show'));
        const images = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const { getBoardViewPanel } = await import('/src/pcb/modules/refresh-state.js');
            const source = getBoardViewPanel(window.bootstrap.pcbApp).scene;
            const images = [];
            for (const offset of [0, 100]) {
                const canvas = document.createElement('canvas');
                canvas.style.cssText = 'position:fixed;left:-1000px;width:256px;height:256px';
                document.body.appendChild(canvas);
                const root = source.root.clone(true);
                root.position.x += offset;
                const camera = source.camera.clone();
                camera.position.x += offset;
                const target = source.controls.target.clone().add(new THREE.Vector3(offset, 0, 0));
                camera.position.sub(target).multiplyScalar(1.7).add(target);
                camera.updateMatrixWorld();
                const fixture = Object.assign(Object.create(source), {
                    root, camera, controls: { target },
                });
                const view = new BoardRender(canvas, () => {});
                try {
                    view.setSource(fixture);
                    view.setActive(true);
                    view.setOutputOptions(256, false);
                    view.setTargetSamples(96);
                    await new Promise((resolve, reject) => {
                        let seeded = false;
                        view.onProgress = progress => {
                            if (progress.state === 'rendering' && !seeded) {
                                view.tracer.stableNoise = true;
                                view.tracer.reset();
                                seeded = true;
                            }
                            if (progress.state === 'complete') resolve();
                            if (progress.state === 'error') reject(new Error(progress.message));
                        };
                        void view.render();
                    });
                    const blob = await new Promise(resolve => view.captureBlob(resolve));
                    const bitmap = await createImageBitmap(blob);
                    const output = new OffscreenCanvas(256, 256);
                    const context = output.getContext('2d');
                    context.drawImage(bitmap, 0, 0);
                    bitmap.close();
                    const probes = [];
                    for (const x of [4, 8, 12, 16]) for (const z of [-4, -8, -12]) {
                        const point = new THREE.Vector3(x + offset, 1.61, z).project(view.camera);
                        const px = Math.round((point.x + 1) * 128), py = Math.round((1 - point.y) * 128);
                        const pixels = context.getImageData(px - 2, py - 2, 5, 5).data;
                        let brightness = 0;
                        for (let i = 0; i < pixels.length; i += 4) {
                            brightness += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 75;
                        }
                        probes.push({ x, z, brightness });
                    }
                    const floorProbes = [];
                    for (const x of [-1, -2, -4, -8, -12]) for (const z of [1, 2, 4]) {
                        const point = new THREE.Vector3(x + offset, view.floor.position.y + 0.001, z).project(view.camera);
                        const px = Math.round((point.x + 1) * 128), py = Math.round((1 - point.y) * 128);
                        if (px < 2 || px > 253 || py < 2 || py > 253) continue;
                        const pixels = context.getImageData(px - 2, py - 2, 5, 5).data;
                        let brightness = 0;
                        for (let i = 0; i < pixels.length; i += 4) {
                            brightness += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 75;
                        }
                        floorProbes.push({ x, z, px, py, brightness });
                    }
                    images.push({ probes, floorProbes });
                } finally {
                    view.dispose();
                    canvas.remove();
                }
            }
            getBoardViewPanel(window.bootstrap.pcbApp).close();
            return images;
        });
        const differences = images[0].probes.map((probe, i) => ({ ...probe,
            difference: probe.brightness - images[1].probes[i].brightness }));
        const floorDifferences = images[0].floorProbes.map((probe, i) => ({ ...probe,
            difference: probe.brightness - images[1].floorProbes[i].brightness }));
        const inside = differences.filter(probe => probe.x < 9 && Math.abs(probe.z) < 9);
        const outside = differences.filter(probe => probe.x > 9 || Math.abs(probe.z) > 9);
        const mean = probes => probes.reduce((total, probe) => total + probe.difference, 0) / probes.length;
        assert.ok(Math.abs(mean(inside) - mean(outside)) < 5,
            `Moving an unchanged blank board must not create a shading square around the coordinate origin: ${JSON.stringify(differences)}`);
        assert.ok(differences.every(probe => Math.abs(probe.difference) < 8),
            `Board illumination remains coordinate-invariant, within sampling noise: ${JSON.stringify(differences)}`);
        const nearOrigin = floorDifferences.filter(probe => probe.x >= -4 && probe.z <= 4);
        const awayFromOrigin = floorDifferences.filter(probe => probe.x <= -8);
        console.log(`Floor brightness differences: near ${mean(nearOrigin).toFixed(2)}, away ${mean(awayFromOrigin).toFixed(2)}`);
        assert.ok(nearOrigin.length === 9 && awayFromOrigin.length === 6 && Math.abs(mean(nearOrigin) - mean(awayFromOrigin)) < 3,
            `The floor next to the board origin must not darken when translated: ${JSON.stringify(floorDifferences)}`);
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
            const frontGeometry = new THREE.PlaneGeometry(20, 2.4);
            frontGeometry.translate(0, 0.4, 7);
            geometries.push(frontGeometry);
            root.add(new THREE.Mesh(frontGeometry, boardMaterial));
            const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
            camera.position.set(18, 24, 30);
            camera.lookAt(0, 0, 0);
            camera.updateMatrixWorld();
            view.setSource({ root, camera, controls: { target: new THREE.Vector3() }, boardMaterial, maskCoatMaterial });
            view.setActive(true);
            view.setOutputOptions(64, false);
            view.setTargetSamples(64);
            const images = [];
            const frontIntensity = view.softboxIntensities[1];
            const rightIntensity = view.softboxIntensities[3];
            let preserved;
            try {
                for (const [background, lighting] of [
                    ['dark', 'no-right'], ['dark', 'no-front'], ['dark', 'both'],
                    ['light', 'no-right'], ['light', 'no-front'], ['light', 'both'],
                ]) {
                    if (background === 'light' && lighting === 'no-right') {
                        const message = view.message, size = view.renderSize, color = view.floor.material.color.getHex();
                        const samples = view.samples;
                        view.setBackground(background);
                        preserved = view.state === 'complete' && view.message === message && view.renderSize === size
                            && view.samples === samples && view.floor.material.color.getHex() === color;
                    }
                    view.softboxIntensities[1] = lighting === 'no-front' ? 0 : frontIntensity;
                    view.softboxIntensities[3] = lighting === 'no-right' ? 0 : rightIntensity;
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
                    const cornerMean = startX => {
                        let brightness = 0;
                        for (let y = 0; y < 16; y++) for (let x = startX; x < startX + 16; x++) {
                            const i = (y * 64 + x) * 4;
                            brightness += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / (3 * 256);
                        }
                        return brightness;
                    };
                    const edge = new THREE.Vector3(0, 0.4, 7).project(view.camera);
                    const edgeX = Math.round((edge.x + 1) * 32);
                    const edgeY = Math.round((1 - edge.y) * 32);
                    let frontEdge = 0;
                    for (let x = edgeX - 2; x <= edgeX + 2; x++) {
                        const i = (edgeY * 64 + x) * 4;
                        frontEdge += (pixels[i] + pixels[i + 1] + pixels[i + 2]) / 15;
                    }
                    images.push({ background, lighting, median: floor[Math.floor(floor.length / 2)],
                        highlight: floor[Math.floor(floor.length * 0.95)],
                        windowSide: cornerMean(0), oppositeSide: cornerMean(48), frontEdge });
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
        const [darkNoRight, darkNoFront, dark, lightNoRight, lightNoFront, light] = result.images;
        console.log(`Studio background brightness: ${JSON.stringify(result.images)}`);
        assert.ok(result.preserved, 'Choosing the next studio does not change the completed image or its export');
        assert.ok(dark.median >= 25 && dark.median <= 90, 'Charcoal remains dark but not near-black');
        assert.ok(light.median > dark.median * 1.3, 'Light visibly differs from charcoal in the exported PNG');
        assert.ok(light.highlight > light.median && light.highlight < 180,
            'The light floor retains directional lighting gradients without near-white softbox glare');
        for (const [image, noRight, noFront] of [[dark, darkNoRight, darkNoFront], [light, lightNoRight, lightNoFront]]) {
            assert.ok(image.windowSide > image.oppositeSide * 1.05,
                `The left window remains stronger than the right spill: ${JSON.stringify(image)}`);
            const rightGain = image.oppositeSide - noRight.oppositeSide;
            const leftGain = image.windowSide - noRight.windowSide;
            const minimumRightGain = image.background === 'dark' ? noRight.oppositeSide * 0.1 : 5;
            assert.ok(rightGain > minimumRightGain && rightGain > leftGain * 1.5,
                `The added window visibly spills in from the right edge, not evenly across the floor: ${JSON.stringify({ image, noRight })}`);
            assert.ok(image.frontEdge > noFront.frontEdge * 1.15,
                `The low fill visibly lifts the front board edge out of shadow: ${JSON.stringify({ image, noFront })}`);
        }
    },
}, {
    name: 'board-render-depth-of-field-softens-distant-detail',
    async run(page, url) {
        await page.goto(url);
        const result = await page.evaluate(async () => {
            const THREE = await import('/assets/vendor/three.module.js');
            const { BoardRender } = await import('/src/pcb/modules/board-render.js');
            const size = 256;
            const canvas = document.createElement('canvas');
            canvas.style.cssText = `position:fixed;left:-1000px;width:${size}px;height:${size}px`;
            document.body.appendChild(canvas);
            const view = new BoardRender(canvas, () => {});
            const geometry = new THREE.PlaneGeometry(24, 24);
            geometry.rotateX(-Math.PI / 2);
            geometry.translate(0, 1.6, 0);
            const material = new THREE.MeshStandardMaterial();
            const root = new THREE.Group();
            root.add(new THREE.Mesh(geometry, material));
            const camera = new THREE.PerspectiveCamera(45, 1, 0.01, 1000);
            camera.position.set(0, 20, 24);
            camera.lookAt(0, 1.6, 0);
            view.setSource({ root, camera, controls: { target: new THREE.Vector3(0, 1.6, 0) } });
            view.setActive(true);
            view.setOutputOptions(size, false);
            view.setTargetSamples(64);
            const checker = new THREE.DataTexture(new Uint8Array([
                255, 255, 255, 255, 0, 0, 0, 255,
                0, 0, 0, 255, 255, 255, 255, 255,
            ]), 2, 2, THREE.RGBAFormat);
            checker.wrapS = checker.wrapT = THREE.RepeatWrapping;
            checker.magFilter = checker.minFilter = THREE.NearestFilter;
            checker.needsUpdate = true;
            // A high-resolution edge prevents texture interpolation itself
            // from masking the lens's foreground blur.
            const nearPixels = new Uint8Array(64 * 64 * 4);
            for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
                const i = (y * 64 + x) * 4;
                const value = (x < 32) === (y < 32) ? 255 : 0;
                nearPixels.set([value, value, value, 255], i);
            }
            const nearChecker = new THREE.DataTexture(nearPixels, 64, 64, THREE.RGBAFormat);
            nearChecker.magFilter = nearChecker.minFilter = THREE.NearestFilter;
            nearChecker.needsUpdate = true;
            const detailGeometry = new THREE.PlaneGeometry(6, 6);
            detailGeometry.rotateX(-Math.PI / 2);
            detailGeometry.translate(0, 1.61, 9);
            const detailMaterial = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff,
                emissiveMap: nearChecker, roughness: 1 });
            view.studio.add(new THREE.Mesh(detailGeometry, detailMaterial));
            const positionStudio = view.positionStudio.bind(view);
            view.positionStudio = () => {
                positionStudio();
                checker.repeat.set(view.floor.scale.x / 4, view.floor.scale.x / 4);
                view.floorMaterial.map = null;
                view.floorMaterial.normalMap = null;
                view.floorMaterial.roughnessMap = null;
                view.floorMaterial.color.set(0);
                view.floorMaterial.emissive.set(0xffffff);
                view.floorMaterial.emissiveMap = checker;
                view.floorMaterial.needsUpdate = true;
            };
            const images = [];
            try {
                for (const setting of ['initial', 'previous', 'corrected']) {
                    const complete = new Promise((resolve, reject) => {
                        view.onProgress = progress => {
                            if (progress.state === 'error') reject(new Error(progress.message));
                            if (progress.state === 'complete') resolve();
                        };
                    });
                    await view.render();
                    if (setting !== 'corrected') {
                        view.tracer.camera.bokehSize = view.bounds.getSize(new THREE.Vector3()).length()
                            * (setting === 'initial' ? 0.006 : 0.03) * 1000;
                        view.tracer.camera.focusDistance = new THREE.Vector3(0, 1.6, 0)
                            .sub(view.camera.position).dot(view.camera.getWorldDirection(new THREE.Vector3()));
                    }
                    view.tracer.updateCamera();
                    await complete;
                    const blob = await new Promise(resolve => view.captureBlob(resolve));
                    const bitmap = await createImageBitmap(blob);
                    const output = new OffscreenCanvas(size, size);
                    const context = output.getContext('2d');
                    context.drawImage(bitmap, 0, 0);
                    const pixels = context.getImageData(0, 0, size, size).data;
                    bitmap.close();
                    const deviation = (minX, maxX, minY, maxY) => {
                        const values = [];
                        for (let y = minY; y < maxY; y++) for (let x = minX; x < maxX; x++) {
                            values.push(pixels[(y * size + x) * 4]);
                        }
                        const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
                        return Math.sqrt(values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length);
                    };
                    // Spatial detail excludes the broad lighting gradient,
                    // which depth of field should not flatten.
                    const spatialDetail = (minX, maxX, minY, maxY) => {
                        let squaredDetail = 0, count = 0;
                        for (let y = minY; y < maxY; y++) for (let x = minX; x < maxX; x++) {
                            const i = (y * size + x) * 4;
                            const detail = pixels[i] - (pixels[i - 4] + pixels[i + 4]
                                + pixels[i - size * 4] + pixels[i + size * 4]) / 4;
                            squaredDetail += detail * detail;
                            count++;
                        }
                        return Math.sqrt(squaredDetail / count);
                    };
                    const foreground = new THREE.Vector3(0, 1.61, 9).project(view.camera);
                    const x = Math.round((foreground.x + 1) * size / 2);
                    const y = Math.round((1 - foreground.y) * size / 2);
                    images.push({ far: spatialDetail(16, size - 16, 1, 48),
                        foreground: deviation(x - 14, x + 14, y - 8, y + 8) });
                }
                return images;
            } finally {
                view.dispose();
                geometry.dispose();
                material.dispose();
                detailGeometry.dispose();
                detailMaterial.dispose();
                checker.dispose();
                nearChecker.dispose();
                canvas.remove();
            }
        });
        console.log(`Depth-of-field detail contrast: ${JSON.stringify(result)}`);
        const [initial, previous, corrected] = result;
        assert.ok(corrected.far < initial.far * 0.9,
            'The corrected lens retains visibly softer distant floor detail than the initial photographic setting');
        assert.ok(corrected.foreground > previous.foreground * 1.02,
            'Foreground detail is visibly sharper than the wide-aperture, centre-focused setting');
        assert.ok(corrected.foreground > initial.foreground * 0.9 && corrected.foreground > 40,
            'Foreground detail remains legible while background depth of field is retained');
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
            let preserved = true;
            const applyBackground = view.applyBackground;
            let mirrorPatch;
            let mirrorDifference;
            const stripeGeometry = new THREE.PlaneGeometry(0.5, 8);
            stripeGeometry.translate(0, 4, 0);
            const stripeMaterial = new THREE.MeshStandardMaterial({ color: 0x111111 });
            let striped = false;
            try {
                for (const [reflectivity, roughness, flatReference = false] of [
                    [0, 20], [100, 20], [100, 100], [100, 0], [100, 0, true],
                ]) {
                    view.applyBackground = function (...args) {
                        applyBackground.apply(this, args);
                        if (flatReference) {
                            this.floorMaterial.map = null;
                            this.floorMaterial.normalMap = null;
                            this.floorMaterial.roughnessMap = null;
                            this.floorMaterial.normalScale.set(0, 0);
                            this.floorMaterial.needsUpdate = true;
                        }
                    };
                    if (images.length) {
                        const message = view.message, size = view.renderSize, samples = view.samples;
                        const ior = view.floorMaterial.ior, previousRoughness = view.floorMaterial.roughness;
                        view.setReflectivity(reflectivity);
                        view.setFloorRoughness(roughness);
                        preserved = preserved && view.state === 'complete' && view.message === message && view.renderSize === size
                            && view.samples === samples && view.floorMaterial.ior === ior
                            && view.floorMaterial.roughness === previousRoughness;
                    }
                    view.setReflectivity(reflectivity);
                    view.setFloorRoughness(roughness);
                    const size = roughness === 0 ? 128 : 64;
                    if (roughness === 0 && !striped) {
                        root.clear();
                        for (let i = 0; i < 20; i++) {
                            const stripe = new THREE.Mesh(stripeGeometry, i % 2 ? material : stripeMaterial);
                            stripe.position.x = -4.75 + i * 0.5;
                            root.add(stripe);
                        }
                        view.setSource({ root, camera, controls: { target: new THREE.Vector3(0, 2, 0) } });
                        striped = true;
                    }
                    view.setOutputOptions(size, false);
                    view.setTargetSamples(roughness === 0 ? 64 : 32);
                    await new Promise((resolve, reject) => {
                        view.onProgress = progress => {
                            if (progress.state === 'error') reject(new Error(progress.message));
                            if (progress.state === 'complete') resolve();
                        };
                        void view.render();
                    });
                    const blob = await new Promise(resolve => view.captureBlob(resolve));
                    const bitmap = await createImageBitmap(blob);
                    const output = new OffscreenCanvas(size, size);
                    const context = output.getContext('2d');
                    context.drawImage(bitmap, 0, 0);
                    bitmap.close();
                    const point = new THREE.Vector3(0, view.floor.position.y * 2 - 4, 0).project(view.camera);
                    const half = size / 2;
                    const pixels = context.getImageData(Math.round((point.x + 1) * half) - 2,
                        Math.round((1 - point.y) * half) - 2, 5, 5).data;
                    const rgb = [0, 0, 0];
                    for (let i = 0; i < pixels.length; i += 4) {
                        for (let channel = 0; channel < 3; channel++) rgb[channel] += pixels[i + channel] / 25;
                    }
                    if (roughness === 0) {
                        const patch = [];
                        const left = new THREE.Vector3(-5, view.floor.position.y * 2 - 4, 0).project(view.camera);
                        const right = new THREE.Vector3(5, view.floor.position.y * 2 - 4, 0).project(view.camera);
                        const startX = Math.max(0, Math.floor((left.x + 1) * half) - 4);
                        const endX = Math.min(size, Math.ceil((right.x + 1) * half) + 4);
                        const startY = Math.max(0, Math.round((1 - point.y) * half) - 5);
                        const endY = Math.min(size, startY + 10);
                        const region = context.getImageData(startX, startY, endX - startX, endY - startY).data;
                        for (let i = 0; i < region.length; i += 4) patch.push(region[i + 1] - (region[i] + region[i + 2]) / 2);
                        if (flatReference) {
                            mirrorDifference = patch.reduce((total, value, i) => total + Math.abs(value - mirrorPatch[i]), 0) / patch.length;
                        } else mirrorPatch = patch;
                    }
                    images.push({ reflectivity, roughness, flatReference, materialRoughness: view.floorMaterial.roughness,
                        normalStrength: view.floorMaterial.normalScale.x,
                        rgb, greenExcess: rgb[1] - (rgb[0] + rgb[2]) / 2 });
                }
                return { images, preserved, mirrorDifference };
            } finally {
                view.dispose();
                geometry.dispose();
                material.dispose();
                stripeGeometry.dispose();
                stripeMaterial.dispose();
                canvas.remove();
            }
        });
        const [matte, reflective, rough] = result.images;
        console.log(`Floor reflection pixels: ${JSON.stringify(result.images)}; mirror difference: ${result.mirrorDifference}`);
        assert.ok(result.preserved, 'Floor control changes in View preserve the existing image and floor until rendering again');
        assert.equal(matte.materialRoughness, reflective.materialRoughness, 'Reflectivity no longer changes floor roughness');
        assert.ok(reflective.greenExcess > matte.greenExcess + 15,
            'Reflectivity increases the actual green board reflection, not just white softbox highlights');
        assert.ok(reflective.rgb[1] > reflective.rgb[0] * 1.25 && reflective.rgb[1] > reflective.rgb[2] * 1.25);
        assert.ok(reflective.greenExcess > rough.greenExcess + 15,
            'Lower roughness produces a visibly stronger localized board reflection at unchanged reflectivity');
        assert.ok(result.mirrorDifference < 5,
            `Zero roughness matches a texture-free flat mirror around the reflection edges, not a rippled surface: ${result.mirrorDifference}`);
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
                vertexColors: true, opacity: LAYER_STYLE.soldermask.o, transparent: true,
            });
            for (const [y, x] of [[1.6, -4], [0, 4]]) {
                for (const [material, order, width, depth, offset, z] of [
                    [boardMaterial, 0, 24, 24, 0], [copperMaterial, 2, 1.2, 18, x],
                    [copperMaterial, 2, 1.2, 4, 9], [maskCoatMaterial, 5, 20.2, 24, -1.9],
                    [maskCoatMaterial, 5, 2.2, 24, 10.9],
                    [maskCoatMaterial, 5, 1.6, 10, 9, -7], [maskCoatMaterial, 5, 1.6, 10, 9, 7],
                ]) {
                    const geometry = new THREE.PlaneGeometry(width, depth);
                    geometry.rotateX(-Math.PI / 2);
                    geometry.translate(offset, y, z || 0);
                    if (material === maskCoatMaterial) {
                        const color = new THREE.Color(`rgb(${COLOR_SOLDERMASK.join(',')})`);
                        geometry.setAttribute('color', new THREE.Float32BufferAttribute(
                            Array.from({ length: geometry.getAttribute('position').count }, () => color.toArray()).flat(), 3));
                    }
                    geometries.push(geometry);
                    const mesh = new THREE.Mesh(geometry, material);
                    mesh.renderOrder = order;
                    root.add(mesh);
                }
            }
            const originalUVs = geometries.map(geometry => Array.from(geometry.getAttribute('uv').array));
            const originalColors = geometries.map(geometry => geometry.getAttribute('color')
                ? Array.from(geometry.getAttribute('color').array) : null);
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
                    const renderCamera = view.tracer.camera;
                    images.push({ side, tracks, exposed: sample(9, 0),
                        windowSide: sample(-9, -9)[1], oppositeSide: sample(9, 9)[1],
                        aperture: renderCamera.bokehSize * 0.001,
                        sameFraming: renderCamera !== view.camera
                            && renderCamera.matrixWorld.equals(view.camera.matrixWorld)
                            && renderCamera.projectionMatrix.equals(view.camera.projectionMatrix) });
                }
                const sourceUnchanged = geometries.every((geometry, i) =>
                    Array.from(geometry.getAttribute('uv').array).every((value, j) => value === originalUVs[i][j])
                    && (!originalColors[i] || Array.from(geometry.getAttribute('color').array)
                        .every((value, j) => value === originalColors[i][j])));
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
        assert.ok(result.sourceUnchanged, 'Original geometry, UVs and vertex colours remain unchanged');
        for (const image of result.images) {
            assert.ok(image.aperture > 0.2 && image.aperture < 0.8,
                'Depth-of-field aperture must be scaled to PCB millimetres, not a thousand times too small or large');
            assert.ok(image.sameFraming, 'The physical camera preserves framing without replacing the positioning camera');
            const contrast = image.tracks.reduce((sum, point) => sum + Math.hypot(
                ...point.track.map((value, i) => value - point.gap[i])), 0) / image.tracks.length;
            assert.ok(contrast > 8,
                `Actual copper visibly contrasts with adjacent mask on side ${image.side}: ${JSON.stringify(image)}`);
            assert.ok(image.tracks.every(point => point.track[1] > point.track[0] * 1.1),
                `Covered copper remains green rather than bare yellow metal on side ${image.side}: ${JSON.stringify(image)}`);
            assert.ok(image.exposed[0] > image.exposed[1] * 1.05,
                `Copper in a mask opening retains its exposed-metal colour on side ${image.side}: ${JSON.stringify(image)}`);
            assert.ok(image.windowSide > image.oppositeSide * 1.1,
                `The rear-left window key produces a visible light falloff on side ${image.side}: ${JSON.stringify(image)}`);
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
