import assert from 'node:assert/strict';
import { clickWorld, openPcb, screenPoint, viewportSettled, waitForPage } from './helpers/editor-helpers.mjs';

// Speed checks on a large board: pointer moves, Properties panel rebuilds, pour refresh,
// cross-layer track joining and picture import. Each measures the main thread's CPU time with Chrome's own metrics,
// so harness round trips, frame waits and time the thread spends descheduled do not
// count: a machine busy running the whole suite in parallel, or CPU_THROTTLE, does not
// change the measurement. Each fails past a generous CPU-time budget.
// They catch regressions of several times, such as an accidentally
// quadratic walk, not noise. Repeatable measurements keep the fastest of three runs.
// Every run prints its measurements, so CI logs show the trend.

/** Budgets in milliseconds of main-thread CPU time. */
const BUDGET = {
    hoverMove: 200, dragMove: 75, panelRebuild: 100,
    pourRefresh: 1000, picturePreview: 1500, picturePlace: 2000, trackJoin: 1500,
};
/** Budget in milliseconds of wall time to load the board, at normal speed. */
const LOAD_BUDGET = 2000;
// CPU_THROTTLE (tools/browser-test.mjs) slows the page by that factor, so the wall-time
// load budget scales with it; CPU time does not change.
const SLOWDOWN = Number(process.env.CPU_THROTTLE) || 1;
const BOARD = { width: 160, height: 110 };

/** A main-thread meter on one DevTools session (detaching a session can reset CPU throttling). */
async function mainThreadMeter(page) {
    const cdp = await page.context().newCDPSession(page);
    // In thread ticks, task durations count the thread's CPU time, not wall time.
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    const taskSeconds = async () => (await cdp.send('Performance.getMetrics')).metrics
        .find(metric => metric.name === 'TaskDuration').value;
    const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    /** Main-thread CPU time (ms) that `action` causes, including the frames it schedules. */
    return async action => {
        await frames();
        const before = await taskSeconds();
        await action();
        await frames();
        return (await taskSeconds() - before) * 1000;
    };
}

/** The fastest of `count` runs of a measurement. */
async function fastest(count, measure) {
    let best = Infinity;
    for (let run = 0; run < count; run++) best = Math.min(best, await measure(run));
    return best;
}

function check(name, measured, budget) {
    console.log(`  speed: ${name} ${measured.toFixed(1)} ms (budget ${budget} ms)`);
    assert.ok(measured <= budget, `${name} took ${measured.toFixed(1)} ms; the budget is ${budget} ms`);
}

const fillsSettled = page => waitForPage(page, () => import('/src/pcb/modules/refresh-state.js')
    .then(state => !state.isFillRefreshPending(window.bootstrap.pcbApp)), undefined, { timeout: 60000 });

/** Load a large board through the real project load: tracks, vias, pads and two pours. */
async function loadLargeBoard(page) {
    const loadMs = await page.evaluate(async board => {
        const [{ PcbDocument }, { Track }, { Via }, { Pad }, { CopperFill }, { rectangleBoardOutline }] = await Promise.all([
            import('/src/core/PcbDocument.js'), import('/src/shapes/track.js'), import('/src/shapes/via.js'),
            import('/src/shapes/pad.js'), import('/src/shapes/copper-fill.js'), import('/src/shared/pcb/board-outline.js'),
        ]);
        const model = new PcbDocument();
        model.setBoardOutline(rectangleBoardOutline(board.width, board.height));
        for (let index = 0; index < 600; index++) {
            const x = 4 + (index % 30) * 5, y = -4 - Math.floor(index / 30) * 5;
            model.tracks.push(new Track({ net: `N${index % 50}`, layer: index % 2 ? 'bottom-copper' : 'top-copper', width: 0.25,
                points: [{ x, y }, { x: x + 2, y }, { x: x + 2, y: y - 2 }, { x: x + 3.5, y: y - 3 }] }));
        }
        for (let index = 0; index < 200; index++) {
            const x = 6 + (index % 20) * 7.5, y = -6 - Math.floor(index / 20) * 10;
            model.vias.push(new Via({ x, y, diameter: 0.6, drill: 0.3, net: `N${index % 50}` }));
            model.pads.push(new Pad({ x: x + 3, y: y - 4, shape: index % 2 ? 'stadium' : 'round', size: 1.4, drill: 0.7,
                rotation: index % 90, net: `N${(index + 7) % 50}` }));
        }
        const outline = [{ x: 1, y: -1 }, { x: board.width - 1, y: -1 },
            { x: board.width - 1, y: 1 - board.height }, { x: 1, y: 1 - board.height }];
        model.boardShapes.push(new CopperFill({ outline, net: 'GND', layer: 'top-copper' }));
        model.boardShapes.push(new CopperFill({ outline, net: 'GND', layer: 'bottom-copper' }));
        const project = window.bootstrap.project;
        const data = project.serialize();
        data.pcb = model.serializeSection();
        const started = performance.now();
        await project.load(data);
        return performance.now() - started;
    }, BOARD);
    await fillsSettled(page);
    await page.evaluate(() => window.bootstrap.pcbApp.fitToContent());
    await viewportSettled(page, 'pcb');
    return loadMs;
}

/** Choose a 1200x900 black-on-white PNG of discs and text in the open import dialog. */
const choosePictureFile = page => page.evaluate(async () => {
    const canvas = new OffscreenCanvas(1200, 900);
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, 1200, 900);
    context.fillStyle = '#000';
    for (let index = 0; index < 60; index++) {
        context.beginPath();
        context.arc(60 + (index % 10) * 110, 80 + Math.floor(index / 10) * 140, 20 + (index % 7) * 6, 0, Math.PI * 2);
        context.fill();
    }
    context.font = 'bold 120px sans-serif';
    context.fillText('ClearPCB', 220, 560);
    const file = new File([await canvas.convertToBlob({ type: 'image/png' })], 'speed.png', { type: 'image/png' });
    const input = /** @type {HTMLInputElement} */ (document.querySelector('#pcb-picture-import [name="file"]'));
    const transfer = new DataTransfer();
    transfer.items.add(file);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
});

export const scenarios = [
    {
        name: 'speed: cross-layer track join across poured copper',
        async run(page, url) {
            await openPcb(page, url);
            await loadLargeBoard(page);
            const mainThreadMs = await mainThreadMeter(page);
            await page.evaluate(async () => {
                const app = window.bootstrap.pcbApp;
                const { Track } = await import('/src/shapes/track.js');
                const { renderTrack } = await import('/src/pcb/modules/track-render.js');
                const { setTrackToolLayer, setTrackToolNet, startTrackDraw } = await import('/src/pcb/modules/track-draw.js');
                const source = new Track({ net: 'GND', layer: 'top-copper',
                    points: [{ x: 2, y: -2 }, { x: 2, y: -3 }] });
                const target = new Track({ net: 'GND', layer: 'bottom-copper',
                    points: [{ x: 2, y: -4 }, { x: 2, y: -5 }] });
                app.tracks.push(source, target);
                for (const track of [source, target]) renderTrack(track, id => app.getLayerGroup(id));
                setTrackToolLayer(app, 'top-copper');
                setTrackToolNet(app, 'GND');
                startTrackDraw(app, { x: 2, y: -3 });
            });
            const join = await mainThreadMs(() => page.evaluate(async () => {
                const { addTrackWaypoint } = await import('/src/pcb/modules/track-draw.js');
                addTrackWaypoint(window.bootstrap.pcbApp, { x: 2, y: -4 });
            }));
            const result = await page.evaluate(async () => {
                const { getTrackDraw } = await import('/src/pcb/modules/track-draw.js');
                const app = window.bootstrap.pcbApp;
                return { active: !!getTrackDraw(app),
                    via: app.vias.some(v => v.x === 2 && v.y === -4 && v.net === 'GND') };
            });
            assert.deepEqual(result, { active: false, via: true }, 'The timed action commits the cross-layer join');
            check('cross-layer track join', join, BUDGET.trackJoin);
        },
    },
    {
        name: 'speed: pointer moves, panels, pours and pictures on a large board',
        async run(page, url) {
            await openPcb(page, url);
            check('load (wall)', await fastest(3, () => loadLargeBoard(page)), LOAD_BUDGET * SLOWDOWN);
            const labelLod = await page.evaluate(() => {
                const viewport = window.bootstrap.pcbApp.viewport;
                return { zoom: viewport.zoom, low: viewport.svg.classList.contains('pcb-zoom-low') };
            });
            assert.ok(labelLod.zoom >= 2 || labelLod.low, 'zoomed-out PCB view hides tiny track net labels');
            const mainThreadMs = await mainThreadMeter(page);

            // Hovering with the Select tool diagonally across the whole board, back and forth.
            const corners = [await screenPoint(page, 'pcb', 3, -3), await screenPoint(page, 'pcb', BOARD.width - 3, 3 - BOARD.height)];
            await page.mouse.move(corners[0].x, corners[0].y);
            const hoverMoves = 30;
            const hover = await fastest(3, run => mainThreadMs(async () => {
                const [from, to] = run % 2 ? [corners[1], corners[0]] : corners;
                for (let index = 1; index <= hoverMoves; index++) {
                    const t = index / hoverMoves;
                    await page.mouse.move(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
                }
            }));
            check('hover move', hover / hoverMoves, BUDGET.hoverMove);

            // Dragging a via, then a track, across the board with their ratlines following.
            // Only the moves are measured: each drag is cancelled, so the board is unchanged.
            const dragMoves = 15;
            const measureDrag = async (name, grab, model, kind) => {
                const before = await page.evaluate(model);
                const start = await screenPoint(page, 'pcb', grab.x, grab.y);
                await page.mouse.move(start.x, start.y);
                await page.mouse.down();
                const drag = await fastest(3, run => mainThreadMs(async () => {
                    for (let index = 1; index <= dragMoves; index++) {
                        const step = run * dragMoves + index;
                        await page.mouse.move(start.x + step * 3, start.y + step * 1.5);
                    }
                }));
                assert.ok(await waitForPage(page, kind => Promise.all([import('/src/pcb/modules/track-drag.js'),
                    import('/src/pcb/modules/terminal-drag.js'), import('/src/pcb/modules/board-shape-drag.js')])
                    .then(([drags, terminals, shapes]) => {
                    const app = window.bootstrap.pcbApp;
                    const drag = kind === 'via' ? terminals.getViaDrag(app) : kind === 'track' ? drags.getVertexDrag(app)
                        : shapes.getBoardShapeDrag(app);
                    return !!drag?.preview && (kind !== 'pour' || drag.original.type === 'fill');
                }), kind, { timeout: 5000 }), `${name}: the press started a ${kind} drag that moved copper`);
                await page.keyboard.press('Escape');
                await page.mouse.up();
                check(name, drag / dragMoves, BUDGET.dragMove);
                assert.deepEqual(await page.evaluate(model), before, `${name}: the cancelled drag leaves the board as it was`);
                await fillsSettled(page);
            };
            const via = await page.evaluate(() => { const v = window.bootstrap.pcbApp.vias[45]; return { x: v.x, y: v.y }; });
            await measureDrag('via drag move', via,
                () => { const v = window.bootstrap.pcbApp.vias[45]; return { x: v.x, y: v.y }; }, 'via');
            const trackGrab = await page.evaluate(() => {
                const [a, b] = [...window.bootstrap.pcbApp.tracks[100].nodes.values()];
                return { x: a.x + (b.x - a.x) * 0.3, y: a.y + (b.y - a.y) * 0.3 };
            });
            await measureDrag('track drag move', trackGrab,
                () => JSON.stringify([...window.bootstrap.pcbApp.tracks[100].nodes.values()]), 'track');
            // A pour's left edge, clear of the board outline and of the other copper.
            const pourEdge = { x: 1, y: -BOARD.height / 2 + 1.2 };
            const pourOutline = () => JSON.stringify(window.bootstrap.pcbApp.copperFills[0].outline);
            await clickWorld(page, 'pcb', pourEdge.x, pourEdge.y);
            assert.equal(await page.evaluate(async () => (await import('/src/pcb/modules/selection-registry.js'))
                .getPcbSelection(window.bootstrap.pcbApp, 'fill').length), 1, 'the pour edge selects the pour');
            await measureDrag('pour drag move', pourEdge, pourOutline, 'pour');

            // Rebuilding the Properties panel as the selection changes kind, 40 times.
            const rebuilds = 40;
            const rebuild = await fastest(3, () => mainThreadMs(() => page.evaluate(async rebuilds => {
                const { setPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
                const { showPcbSelectionProperties } = await import('/src/pcb/modules/selection-interaction.js');
                const app = window.bootstrap.pcbApp;
                const entries = [{ kind: 'via', object: app.vias[3] }, { kind: 'track', object: app.tracks[10] },
                    { kind: 'pad', object: app.pads[5] }, { kind: 'fill', object: app.copperFills[0] }];
                for (let index = 0; index < rebuilds; index++) {
                    setPcbSelection(app, [entries[index % entries.length]]);
                    showPcbSelectionProperties(app);
                    void document.getElementById('pcbPropsItems')?.offsetHeight;
                }
                setPcbSelection(app, []);
            }, rebuilds)));
            check('panel rebuild', rebuild / rebuilds, BUDGET.panelRebuild);

            // Recomputing both board-sized pours.
            const pour = await fastest(3, () => mainThreadMs(async () => {
                await page.evaluate(() => window.bootstrap.pcbApp.refreshFills());
                await fillsSettled(page);
            }));
            check('pour refresh', pour, BUDGET.pourRefresh);

            // Importing a picture onto copper through the real dialog, then placing it.
            await page.evaluate(async () => {
                const { showPictureImport } = await import('/src/pcb/modules/picture-import.js');
                showPictureImport(window.bootstrap.pcbApp);
            });
            const dialog = page.locator('#pcb-picture-import');
            await dialog.locator('[name="layer"]').selectOption('top-copper');
            await dialog.locator('[name="resolution"]').selectOption('256');
            const preview = await mainThreadMs(async () => {
                await choosePictureFile(page);
                await dialog.locator('[type="submit"]:not([disabled])').waitFor({ timeout: 30000 });
            });
            check('picture preview', preview, BUDGET.picturePreview);
            await dialog.locator('[type="submit"]').click();
            assert.equal(await page.locator('.app-modal-overlay').count(), 0, 'no dialog covers the board before placing');
            // The floating paste is already a board shape; placing commits it. Undo and redo
            // take the committed picture off the board and put it back the same way.
            const pictureSettled = placed => waitForPage(page, placed => Promise.all([import('/src/pcb/modules/refresh-state.js'),
                import('/src/pcb/modules/pcb-paste.js')]).then(([state, paste]) => {
                const app = window.bootstrap.pcbApp;
                return !paste.isPcbPasteActive(app) && app.boardShapes.some(shape => shape.kind === 'image') === placed
                    && !state.isPictureCopperRefreshPending(app) && !state.isFillRefreshPending(app);
            }), placed, { timeout: 60000 });
            const place = await screenPoint(page, 'pcb', BOARD.width / 2, -BOARD.height / 2);
            const placed = await fastest(3, async run => {
                if (!run) {
                    return mainThreadMs(async () => {
                        await page.mouse.move(place.x, place.y);
                        await page.mouse.click(place.x, place.y);
                        await pictureSettled(true);
                    });
                }
                await page.evaluate(() => window.bootstrap.pcbApp.history.undo());
                await pictureSettled(false);
                return mainThreadMs(async () => {
                    await page.evaluate(() => window.bootstrap.pcbApp.history.redo());
                    await pictureSettled(true);
                });
            });
            check('picture place', placed, BUDGET.picturePlace);
        },
    },
];
