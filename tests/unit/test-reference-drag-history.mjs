import assert from 'node:assert/strict';
import { PcbDocument } from '../../src/core/PcbDocument.js';
import { CommandHistory } from '../../src/core/CommandHistory.js';
import { capturePlacementOverride } from '../../src/core/PcbPlacementState.js';
import { pcbPosition } from '../../src/shared/pcb/position.js';
import { updatePlacementPadPositions } from '../../src/core/pcb-placement-geometry.js';
import { Track } from '../../src/shapes/track.js';
import { createRefTextSelectionAdapter } from '../../src/pcb/modules/ref-text-selection.js';
import { getSelectionInteraction } from '../../src/pcb/modules/selection-interaction.js';
import { getRefDrag } from '../../src/pcb/modules/ref-text-selection.js';
import { handleRefDrag } from '../../src/pcb/modules/ref-text-selection.js';
import { setPcbInteraction } from '../../src/pcb/modules/pcb-interactions.js';
import { setBoardViewPanel } from '../../src/pcb/modules/refresh-state.js';
import { placementLocalToWorld, refBaselineCenterWorld, setRefTextGeometryCache, worldToPlacementLocal } from '../../src/pcb/modules/ref-text-geometry.js';
import { installFakeDom } from './helpers/fake-dom.mjs';
import { pcbEditorStubs } from './helpers/pcb-editor-stubs.mjs';

installFakeDom();
const { default: PCBApp } = await import('../../src/ui/PCBApp.js');

function fixture({ saved = true, rotation = 37, side = 'bottom', mirror = true } = {}) {
    const pcbDocument = new PcbDocument();
    const refElement = { isConnected: true, attributes: new Map([
        ['data-ref-anchor-y', '0.75'], ['data-ref-cy', '0'],
    ]), setAttribute(name, value) { this.attributes.set(name, String(value)); },
    getAttribute(name) { return this.attributes.get(name) ?? null; } };
    const placement = { x: 3.142, y: -2.718, rotation, side, mirror,
        refDx: 1.235, refDy: -2.346, refRot: 23.46,
        reference: 'R1', bounds: { x: -2, y: -1, width: 4, height: 2 },
        padOffsets: [{ padId: '1', dx: 2, dy: 1, number: '1' }], pads: new Map() };
    setRefTextGeometryCache(placement, refElement, { bx: -1, by: -1, bw: 2, bh: 2, cx: 0, cy: 0 });
    updatePlacementPadPositions(placement);
    const pad = placement.pads.get('1');
    const track = new Track({ points: [{ x: pad.x, y: pad.y }, { x: 50, y: 60 }],
        padConnections: { n0: { componentId: 'part', pinNumber: '1' } } });
    pcbDocument.tracks.push(track);
    if (saved) pcbDocument.placementState.record('part', placement);
    const offsets = () => ({ refDx: placement.refDx, refDy: placement.refDy });
    const renders = [];
    placement.elements = [{
        setAttribute() { renders.push(offsets()); }, querySelector: () => null, querySelectorAll: () => [],
    }];
    const overlays = [], crosshairs = [];
    let dirty = 0, boardRefreshes = 0;
    const app = { ...pcbEditorStubs(),
        pcbDocument, placementState: pcbDocument.placementState, tracks: pcbDocument.tracks,
        placements: new Map([['part', placement]]), _layerGroups: new Map(),
        currentTool: 'select', history: new CommandHistory(),
        viewport: { svg: { style: { cursor: 'grabbing' } }, snapToGrid: false,
            gridVisible: true, scale: 4, gridSize: 10,
            setCrosshair(point) { crosshairs.push({ ...point }); },
            hideCrosshair() { crosshairs.push(null); },
            addContent(node) {
                const append = node.appendChild;
                node.appendChild = function (child) {
                    if (child.getAttribute?.('class') === 'pcb-ref-component-outline') {
                        overlays.push({ id: 'part', withTether: false, ...offsets() });
                    }
                    return append.call(this, child);
                };
            } },
        getLayerGroup: () => null,
        drawRefOverlay: (id, withTether) => overlays.push({ id, withTether, ...offsets() }),
        markDirty: () => dirty++,
        screenToWorld: event => ({ x: event.clientX, y: event.clientY }),
    };
    setBoardViewPanel(app, { refresh: () => boardRefreshes++ });
    for (const method of ['_worldToPlacementLocal', 'snapToGrid', 'handleKeyDown', '_clearCursorCrosshair']) {
        app[method] = PCBApp.prototype[method];
    }
    app.screenToWorld = event => ({ x: event.clientX, y: event.clientY });
    const adapter = createRefTextSelectionAdapter(app, 'part', 'reftext:part');
    const snapshot = () => ({
        pose: capturePlacementOverride(placement), pads: structuredClone(placement.pads),
        graph: track.captureState(), saved: structuredClone(app.placementState.overrides),
    });
    const begin = (shared = true) => {
        assert.equal(adapter.beginMove({ x: placement.x, y: placement.y }), true);
        if (shared) setPcbInteraction(app, '_pcbSelectionInteraction', { mode: 'move-adapter', entry: adapter });
    };
    return { app, adapter, placement, snapshot, begin, renders, overlays, crosshairs, offsets,
        dirty: () => dirty, boardRefreshes: () => boardRefreshes };
}

for (const saved of [false, true]) for (const shared of [true, false]) {
    for (const side of ['top', 'bottom']) for (const mirror of [false, true]) {
        const f = fixture({ saved, side, mirror });
        const original = f.snapshot();
        f.app.history.execute({ execute() {}, undo() {} });
        f.app.history.undo();
        const redo = [...f.app.history.redoStack];
        f.begin(shared);
        f.adapter.updateMove({ x: 10.123456, y: 20.234567 });
        assert.notEqual(f.placement.refDx, original.pose.refDx);
        assert.deepEqual(f.snapshot().pads, original.pads, 'Reference movement must not move physical pads');
        assert.deepEqual(f.snapshot().graph, original.graph, 'Reference movement must not move bonded copper');
        assert.equal(f.app.handleKeyDown({ key: 'Escape' }), true);
        assert.equal(getRefDrag(f.app), null, 'Escape must end the reference drag, not only its selection interaction');
        assert.equal(getSelectionInteraction(f.app) || null, null);
        assert.deepEqual(f.snapshot(), original, 'Cancel restores offsets without writing a placement override');
        assert.deepEqual(f.renders.at(-1), { refDx: original.pose.refDx, refDy: original.pose.refDy });
        assert.equal(f.overlays.at(-1).withTether, false);
        assert.equal(f.app.viewport.svg.style.cursor, 'default');
        assert.equal(f.app.history.canUndo(), false);
        assert.deepEqual(f.app.history.redoStack, redo);
        assert.equal(f.dirty(), 0);
        assert.equal(f.boardRefreshes(), 0);
    }
}

for (const shared of [true, false]) {
    const f = fixture();
    const original = f.snapshot();
    let prior = 0;
    f.app.history.execute({ execute() { prior = 1; }, undo() { prior = 0; } });
    f.begin(shared);
    f.adapter.updateMove({ x: 10, y: 20 });
    f.app.handleKeyDown({ key: 'z', ctrlKey: true });
    assert.equal(prior, 0);
    assert.deepEqual(f.snapshot(), original, 'Undo cancels the reference preview before undoing prior history');
    assert.equal(getRefDrag(f.app), null);
}

for (const saved of [false, true]) {
    const f = fixture({ saved });
    const original = f.snapshot();
    f.begin(false);
    assert.deepEqual(f.crosshairs.at(-1), refBaselineCenterWorld(f.placement,
        { bx: -1, by: -1, bw: 2, bh: 2, cx: 0, cy: 0 }),
    'Reference drag starts with a crosshair at the horizontal centre of its baseline');
    handleRefDrag(f.app, { clientX: 12.345678, clientY: -9.876543, shiftKey: false });
    assert.deepEqual(f.crosshairs.at(-1), refBaselineCenterWorld(f.placement,
        { bx: -1, by: -1, bw: 2, bh: 2, cx: 0, cy: 0 }),
    'Reference drag keeps the crosshair on the rotated and mirrored baseline centre');
    const final = f.offsets();
    const position = pcbPosition({ x: final.refDx, y: final.refDy });
    const beforeDrop = f.renders.length, beforeOverlays = f.overlays.length;
    f.adapter.endMove(true);
    assert.equal(f.crosshairs.at(-1), null, 'Dropping reference text hides the crosshair');
    assert.deepEqual(f.renders.slice(beforeDrop), [{ refDx: position.x, refDy: position.y }],
        'Drop must render only the committed offsets, never a rollback');
    assert.equal(f.overlays.length - beforeOverlays, 1, 'The command owns the final overlay refresh');
    assert.equal(f.app.history.undoStack.length, 1);
    const committed = f.snapshot();
    f.app.history.undo();
    assert.deepEqual(f.snapshot(), { ...original, saved: new Map([['part', original.pose]]) },
        'Undo restores original offsets and the canonical baseline for an automatic placement');
    f.app.history.redo();
    assert.deepEqual(f.snapshot(), committed);
}

{
    const f = fixture({ saved: false, rotation: 0, side: 'top', mirror: false });
    f.placement.refRot = 0;
    const original = f.snapshot();
    f.begin(false);
    assert.equal(f.crosshairs.at(-1).y, f.placement.y + f.placement.refDy + 0.75
        + 0.313 * (f.placement.refSize || 0.9),
    'Unrotated reference text uses the rendered Hershey baseline, not its layout origin');
    f.adapter.endMove(false);
    assert.deepEqual(f.snapshot(), original);
    assert.equal(f.renders.length, 0, 'A no-op cancel does not redraw the placement');
    f.begin(false);
    f.adapter.endMove(true);
    assert.equal(f.app.history.canUndo(), false, 'A no-op drop does not create history');
    f.begin(false);
    f.app.placements.delete('part');
    f.adapter.endMove(false);
    assert.equal(getRefDrag(f.app), null);
    assert.equal(f.overlays.at(-1).id, null, 'Missing placements clear the reference overlay');
    assert.equal(f.app.placementState.overrides.size, 0);
}

for (const legacy of [false, true]) for (const side of ['top', 'bottom']) {
    for (const mirror of [false, true]) {
        const f = fixture({ side, mirror });
        const original = f.snapshot();
        Object.assign(f.app.viewport, {
            snapToGrid: true, gridSize: 1, getEffectiveGridSize: () => 10,
        });
        f.begin(false);
        const moveTo = (x, y, shift = false) => {
            const point = placementLocalToWorld(f.placement,
                x - original.pose.refDx, y - original.pose.refDy);
            if (legacy) handleRefDrag(f.app, { clientX: point.x, clientY: point.y, shiftKey: shift });
            else {
                f.app.viewport.shiftHeld = shift;
                f.adapter.updateMove(point);
            }
        };
        const box = { bx: -1, by: -1, bw: 2, bh: 2, cx: 0, cy: 0 };
        const rawOffsets = { x: 20, y: 30 };
        const rawCrosshair = refBaselineCenterWorld(
            { ...f.placement, refDx: rawOffsets.x, refDy: rawOffsets.y }, box, 0.75);
        const gridCrosshair = {
            x: Math.round(rawCrosshair.x / 10) * 10,
            y: Math.round(rawCrosshair.y / 10) * 10,
        };
        const localGridDelta = {
            x: worldToPlacementLocal(gridCrosshair, f.placement).x
                - worldToPlacementLocal(rawCrosshair, f.placement).x,
            y: worldToPlacementLocal(gridCrosshair, f.placement).y
                - worldToPlacementLocal(rawCrosshair, f.placement).y,
        };
        const magnetOffsets = {
            x: rawOffsets.x + localGridDelta.x,
            y: rawOffsets.y + localGridDelta.y,
        };
        for (let index = 0; index < 100; index++) {
            moveTo(magnetOffsets.x + index / 1000, magnetOffsets.y + index / 1000);
        }
        const snappedCrosshair = f.crosshairs.at(-1);
        assert.ok(Math.abs(snappedCrosshair.x / 10 - Math.round(snappedCrosshair.x / 10)) < 1e-9
            && Math.abs(snappedCrosshair.y / 10 - Math.round(snappedCrosshair.y / 10)) < 1e-9,
        `Reference drag magnetically snaps its displayed baseline-centre crosshair to the grid: ${JSON.stringify({
            snappedCrosshair, gridCrosshair, magnetOffsets, offsets: f.offsets(),
        })}`);
        assert.equal(f.renders.length, 1, '100 events attracted to one point render the reference pose once');
        assert.equal(f.overlays.length, 2, 'Only pickup and the changed position draw the tether overlay');
        assert.deepEqual(f.snapshot().saved, original.saved);
        assert.deepEqual(f.snapshot().pads, original.pads);
        assert.deepEqual(f.snapshot().graph, original.graph);
        assert.equal(f.app.history.canUndo(), false);
        assert.equal(f.dirty(), 0);
        assert.equal(f.boardRefreshes(), 0);

        for (let index = 0; index < 100; index++) {
            const x = 24 + index / 1000, y = 34 + index / 1000;
            moveTo(x, y, true);
            assert.ok(Math.abs(f.placement.refDx - x) < 1e-12 && Math.abs(f.placement.refDy - y) < 1e-12);
        }
        assert.equal(f.renders.length, 101, 'Every distinct free position still renders immediately');
        assert.equal(f.overlays.length, 102, 'Every distinct free position updates its overlay');
        moveTo(24.099, 34.099, true);
        assert.equal(f.renders.length, 101, 'An identical unsnapped position also reuses its presentation');
        const shiftedOffsets = { x: magnetOffsets.x + 0.1, y: magnetOffsets.y + 0.1 };
        moveTo(shiftedOffsets.x, shiftedOffsets.y, true);
        assert.ok(Math.abs(f.placement.refDx - shiftedOffsets.x) < 1e-12
            && Math.abs(f.placement.refDy - shiftedOffsets.y) < 1e-12);
        moveTo(shiftedOffsets.x, shiftedOffsets.y);
        assert.ok(Math.abs(f.crosshairs.at(-1).x - gridCrosshair.x) < 1e-9
            && Math.abs(f.crosshairs.at(-1).y - gridCrosshair.y) < 1e-9,
        'Releasing Shift re-evaluates the same pointer against the crosshair grid magnet');
        f.app.viewport.gridVisible = false;
        moveTo(shiftedOffsets.x, shiftedOffsets.y);
        assert.ok(Math.abs(f.placement.refDx - shiftedOffsets.x) < 1e-12
            && Math.abs(f.placement.refDy - shiftedOffsets.y) < 1e-12,
            'Hiding the grid releases the same pointer from attraction');
        f.adapter.endMove(false);
        assert.deepEqual(f.snapshot(), original);
        assert.equal(f.overlays.at(-1).withTether, false);

        f.begin(false);
        moveTo(24.123456, 34.234567);
        f.adapter.endMove(true);
        const committed = f.snapshot();
        assert.equal(f.app.history.undoStack.length, 1);
        f.app.history.undo();
        assert.deepEqual(f.snapshot(), original);
        f.app.history.redo();
        assert.deepEqual(f.snapshot(), committed);
    }
}

delete globalThis.window;
console.log('PASS reference drag cancellation, unchanged-pose reuse, free movement, physical isolation and history');
