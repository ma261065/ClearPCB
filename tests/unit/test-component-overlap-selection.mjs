import assert from 'node:assert/strict';
import { Component } from '../../src/components/Component.js';
import { SelectionManager } from '../../src/core/SelectionManager.js';
import { CommandHistory } from '../../src/core/CommandHistory.js';
import { ProjectDocument } from '../../src/core/ProjectDocument.js';
import { createRect } from '../../src/shapes/polyline.js';
import { getSelectionInteraction } from '../../src/pcb/modules/selection-interaction.js';
import { getComponentDrag, getHoveredComponent, hitTestComponent } from '../../src/pcb/modules/component-selection.js';
import { Via } from '../../src/shapes/via.js';
import { Track } from '../../src/shapes/track.js';
import { getVertexDrag } from '../../src/pcb/modules/track-drag.js';
import { getTrackEdit } from '../../src/pcb/modules/track-select.js';
import { hoverComponentCandidate, hoverOverlapHitCount, scheduleHoverUpdate, setHoverOverlapHitCount } from '../../src/pcb/modules/pcb-hover.js';
import { fakeElement, installFakeDom } from './helpers/fake-dom.mjs';
import { pcbEditorStubs } from './helpers/pcb-editor-stubs.mjs';

const frames = new Map();
let frameId = 0;
const document = installFakeDom();
const schematicTip = fakeElement('div');
schematicTip.id = 'schematicStatusTip';
schematicTip.hidden = true;
document.body.appendChild(schematicTip);
globalThis.HTMLElement = class {};
globalThis.requestAnimationFrame = callback => { frames.set(++frameId, callback); return frameId; };
globalThis.cancelAnimationFrame = id => frames.delete(id);
const flushFrames = () => {
    const queued = [...frames.values()];
    frames.clear();
    for (const callback of queued) callback();
};

const { default: PCBApp } = await import('../../src/ui/PCBApp.js');
const { default: SchematicApp } = await import('../../src/ui/SchematicApp.js');
const { getOverlapHitCount, setOverlapHitCount } = await import('../../src/schematic/modules/callbacks.js');
const { beginSelectionInteraction, finishSelectionInteraction, updateSelectionInteraction }
    = await import('../../src/pcb/modules/selection-interaction.js');
const { getPcbSelectionHits, getPcbSelectionEntries, setPcbSelection, syncPcbSelection }
    = await import('../../src/pcb/modules/selection-registry.js');
const { pointInBoxSelection } = await import('../../src/pcb/modules/box-select.js');
const { PCB_LAYERS } = await import('../../src/pcb/modules/layers.js');
const { idleState, overlapCycleState, moveDragState } = await import('../../src/schematic/modules/draw-states.js');
const { updateSelectableItems } = await import('../../src/schematic/modules/components.js');
const { setupCallbacks } = await import('../../src/schematic/modules/callbacks.js');

const point = { x: 0, y: 0 };
const definition = { name: 'Overlap', symbol: {
    graphics: [{ type: 'rect', x: -10, y: -10, width: 20, height: 20 }], pins: [],
} };
const component = id => new Component(definition, { id, showReference: false, showValue: false });
const boardShape = () => ({ id: 'shape', kind: 'rect', layer: 'top-silk', filled: true,
    lineWidth: 0.2, points: [{ x: -10, y: -10 }, { x: 10, y: -10 },
        { x: 10, y: 10 }, { x: -10, y: 10 }] });

function pcbFixture(withShape = false) {
    const project = new ProjectDocument();
    project.schematicDocument.components.push(component('below'), component('top'), component('other'));
    const placement = (x = 0) => ({ x, y: 0, rotation: 0, side: 'top', mirror: false,
        bounds: { x: -10, y: -10, width: 20, height: 20 }, refVisible: false,
        padOffsets: [], pads: new Map(), elements: [] });
    const app = { ...pcbEditorStubs(),
        project, pcbDocument: project.pcbDocument, history: new CommandHistory(),
        placements: new Map([['below', placement()], ['top', placement()], ['other', placement(100)]]),
        tracks: [], vias: [], pads: [], boardShapes: withShape ? [boardShape()] : [], texts: new Map(),
        _shapeElements: new Map(), currentTool: 'select', activeLayer: 'top-copper',
        viewport: { scale: 10, svg: { style: {} }, snapToGrid: false, hideCrosshair() {}, setCrosshair() {},
            getVisibleBounds: () => ({ minX: -100, minY: -100, maxX: 150, maxY: 100 }) },
        status: { messageStatus: { textContent: '' } },
        getLayerGroup: id => id === 'board-outline' ? { querySelector: () => null } : null,
        selectComponent() {}, _selectBoardOutline() {},
        selectText() {}, selectFill() {}, clearProperties() {},
        showMultiSelectionProperties() {}, drawRefOverlay() {},
        updateRatsnest() {},
        markDirty() {}, refreshClearanceHalos() {},
        updateCursorForTool() {},
        _hitTestRefText: () => null,
        screenToWorld: event => ({ x: event.clientX, y: event.clientY }),
    };
    for (const name of ['_worldToPlacementLocal', 'snapToGrid', 'setPcbStatus']) {
        app[name] = PCBApp.prototype[name];
    }
    syncPcbSelection(app);
    return app;
}

const selectedPcb = app => getPcbSelectionEntries(app).map(entry => entry.object);
function cyclePcb(app, additive = false) {
    assert.equal(beginSelectionInteraction(app, point, additive, true), true);
    finishSelectionInteraction(app, true);
}

for (const withShape of [false, true]) {
    const app = pcbFixture(withShape);
    const expected = withShape ? [app.boardShapes[0], 'top', 'below'] : ['top', 'below'];
    assert.equal(hitTestComponent(app, point), 'top', 'Single-hit callers retain topmost ordering');
    assert.deepEqual(hitTestComponent(app, point, true), ['top', 'below']);
    assert.deepEqual(getPcbSelectionHits(app, point).map(hit => hit.object), expected);
    for (const target of [...expected, expected[0]]) {
        cyclePcb(app);
        assert.deepEqual(selectedPcb(app), [target], 'Cycling includes all components and preserves shape priority');
    }
    setPcbSelection(app, [{ kind: 'component', object: 'top' }, { kind: 'component', object: 'other' }]);
    cyclePcb(app, true);
    assert.deepEqual(new Set(selectedPcb(app)), new Set(['below', 'other']),
        'Ctrl+Shift replaces only the selected overlap member');
    assert.equal(pointInBoxSelection(app, point), true, 'An obscured component can pick up a multi-selection');
    assert.equal(beginSelectionInteraction(app, point, false), false, 'Multi-selection still uses group movement');
    setPcbSelection(app, [{ kind: 'component', object: 'below' }]);
    app.placements.get('below').locked = true;
    beginSelectionInteraction(app, point, false);
    assert.deepEqual(selectedPcb(app), withShape ? [app.boardShapes[0]] : ['below'],
        'An object inside the component wins over its selected body');
    if (!withShape) assert.equal(getSelectionInteraction(app), null, 'Locked obscured components remain selectable but cannot move');
    finishSelectionInteraction(app, false);
    assert.equal(getComponentDrag(app), null);
    app.placements.get('below').locked = false;
    setPcbSelection(app, [{ kind: 'component', object: 'below' }]);
    beginSelectionInteraction(app, point, true);
    assert.ok(selectedPcb(app).includes(expected[0]), 'Ctrl still toggles the top-priority hit');
    setPcbSelection(app, [{ kind: 'component', object: 'below' }]);
    cyclePcb(app);
    assert.deepEqual(selectedPcb(app), [expected[0]], 'Cycling wraps after the bottom component');
}

for (const withShape of [false, true]) for (const shiftDrag of [false, true]) {
    const app = pcbFixture(withShape);
    setPcbSelection(app, [{ kind: 'component', object: 'top' }]);
    cyclePcb(app);
    assert.deepEqual(selectedPcb(app), ['below']);
    const pickup = withShape ? { x: 5, y: 0 } : point;
    if (withShape) app.boardShapes[0].points = [
        { x: -2, y: -2 }, { x: 2, y: -2 }, { x: 2, y: 2 }, { x: -2, y: 2 },
    ];
    assert.equal(beginSelectionInteraction(app, pickup, false, shiftDrag), true);
    updateSelectionInteraction(app, { x: pickup.x + 30, y: 0 });
    assert.equal(getComponentDrag(app).compId, 'below', 'Pickup retains the selected component beneath the stack');
    assert.equal(app.placements.get('below').x, 30, 'Real component drag moves the obscured placement');
    assert.equal(app.placements.get('top').x, 0, 'The covering component stays still');
    finishSelectionInteraction(app, true);
    assert.equal(app.history.undoStack.length, 1);
    app.history.undo();
    assert.equal(app.placements.get('below').x, 0, 'The chosen component movement is undoable');
    app.history.redo();
    assert.equal(app.placements.get('below').x, 30);
}

{
    const app = pcbFixture();
    const pickup = { x: 3, y: 0 };
    const placement = app.placements.get('top');
    placement.elements = [fakeElement('g')];
    placement.padOffsets = [{ padId: '1', number: '1', width: 2, height: 2, layer: 'top' }];
    placement.pads.set('1', pickup);
    const track = new Track({ layer: 'top-copper',
        points: [{ x: -6, y: 0 }, { x: 6, y: 0 }, { x: 6, y: 6 }] });
    app.tracks = app.pcbDocument.tracks;
    app.tracks.push(track);
    setPcbSelection(app, [{ kind: 'track', object: track }]);
    scheduleHoverUpdate(app, { clientX: pickup.x, clientY: pickup.y });
    flushFrames();
    assert.equal(getHoveredComponent(app), null, 'Selected track copper wins over an underlying pin');
    assert.equal(app.viewport.svg.style.cursor, 'move');
    assert.equal(beginSelectionInteraction(app, pickup, false), true);
    assert.equal(getVertexDrag(app)?.mode, 'move', 'Unrefined track copper starts a whole-track move');
    updateSelectionInteraction(app, { x: 3, y: 3 });
    assert.deepEqual([...getVertexDrag(app).track.nodes.values()],
        [{ x: -6, y: 3 }, { x: 6, y: 3 }, { x: 6, y: 9 }]);
    finishSelectionInteraction(app, false);
    assert.equal(app.history.undoStack.length, 0);
    beginSelectionInteraction(app, pickup, false);
    finishSelectionInteraction(app, true);
    assert.equal(getTrackEdit(app)?.edgeId, track.edges.keys().next().value,
        'Click-release refines the selected track to the segment over the pin');
    beginSelectionInteraction(app, pickup, false);
    assert.equal(getVertexDrag(app)?.mode, 'segment', 'Refined segment copper keeps its drag action over a pin');
    finishSelectionInteraction(app, false);
    setPcbSelection(app, []);
    beginSelectionInteraction(app, pickup, false);
    assert.deepEqual(selectedPcb(app), ['top'], 'Deselecting the track restores normal pin priority');
    finishSelectionInteraction(app, false);
}

for (const midpoint of [false, true]) {
    const app = pcbFixture();
    const placement = app.placements.get('top');
    placement.elements = [fakeElement('g')];
    placement.padOffsets = [{ padId: '1', number: '1', width: 2, height: 2, layer: 'top' }];
    placement.pads.set('1', point);
    const track = new Track({ layer: 'top-copper',
        points: [{ x: midpoint ? -4 : 0, y: 0 }, { x: midpoint ? 4 : 8, y: 0 }] });
    app.tracks = app.pcbDocument.tracks;
    app.tracks.push(track);
    setPcbSelection(app, []);
    beginSelectionInteraction(app, point, false);
    assert.deepEqual(selectedPcb(app), ['top'], 'Without an edit handle, the pin still selects its component');
    finishSelectionInteraction(app, false);
    setPcbSelection(app, [{ kind: 'track', object: track }]);
    scheduleHoverUpdate(app, { clientX: 0, clientY: 0 });
    flushFrames();
    assert.equal(getHoveredComponent(app), null, 'A selected track handle suppresses component hover');
    assert.equal(app.viewport.svg.style.cursor, midpoint ? 'copy' : 'nwse-resize');
    assert.equal(beginSelectionInteraction(app, point, false), true);
    assert.deepEqual(getPcbSelectionEntries(app).map(entry => [entry.kind, entry.object.id]),
        [['track', track.id]], 'Clicking a track handle over a pad retains the track');
    assert.equal(getSelectionInteraction(app)?.mode, 'anchor');
    assert.equal(getVertexDrag(app)?.track.nodes.size, midpoint ? 3 : 2);
    assert.equal(track.nodes.size, 2, 'Handle pickup leaves the authored track unchanged');
    finishSelectionInteraction(app, true);
    if (midpoint) {
        assert.equal(getSelectionInteraction(app)?.mode, 'floating-anchor', 'Midpoint pickup follows the pointer');
        finishSelectionInteraction(app, false);
    } else {
        assert.ok(getTrackEdit(app)?.nodeId, 'Click-release selects the track node over the pin');
    }
    assert.equal(getVertexDrag(app), null);
    assert.equal(track.nodes.size, 2);
    assert.equal(app.history.undoStack.length, 0, 'Cancelling pickup does not add history');
}

for (const pin of [false, true]) for (const initiallySelected of ['component', 'via']) {
    const app = pcbFixture();
    app.placements.get('below').side = 'bottom';
    for (const id of ['below', 'top']) app.placements.get(id).elements = [fakeElement('g')];
    if (pin) {
        const placement = app.placements.get('top');
        placement.padOffsets = [{ padId: '1', number: '1', width: 2, height: 2, layer: 'top' }];
        placement.pads.set('1', point);
    }
    const via = new Via({ x: 0, y: 0, diameter: 1, drill: 0.4 });
    app.vias = app.pcbDocument.vias;
    app.vias.push(via);
    setPcbSelection(app, [{ kind: initiallySelected, object: initiallySelected === 'via' ? via : 'below' }]);
    scheduleHoverUpdate(app, { clientX: 0, clientY: 0 });
    flushFrames();
    assert.equal(getHoveredComponent(app), pin ? 'top' : null,
        'Only a component pin, not a via inside the body, shows a component outline');
    assert.equal(beginSelectionInteraction(app, point, false), true);
    assert.deepEqual(selectedPcb(app), [pin ? 'top' : via], 'Click follows the same pin/object priority as hover');
    finishSelectionInteraction(app, false);
    cyclePcb(app);
    assert.notDeepEqual(selectedPcb(app), [pin ? 'top' : via], 'Shift+Click still cycles the complete overlap list');
    if (pin) {
        setPcbSelection(app, [{ kind: 'via', object: via }]);
        beginSelectionInteraction(app, point, true);
        assert.deepEqual(new Set(selectedPcb(app)), new Set([via, 'top']), 'Ctrl-click on a pin toggles its component');
        beginSelectionInteraction(app, point, true);
        assert.deepEqual(selectedPcb(app), [via], 'A second Ctrl-click removes only the pin owner');
    }
}

{
    const app = pcbFixture();
    for (const [id, side] of [['below', 'bottom'], ['top', 'top']]) {
        const placement = app.placements.get(id);
        placement.elements = [fakeElement('g')];
        placement.side = side;
        placement.padOffsets = [{ padId: '1', number: '1', width: 2, height: 2, layer: side }];
        placement.pads.set('1', { x: 12, y: 0 });
    }
    for (const [layer, expected] of [['top-copper', 'top'], ['bottom-copper', 'below']]) {
        app.activeLayer = layer;
        setPcbSelection(app, []);
        scheduleHoverUpdate(app, { clientX: 12, clientY: 0 });
        flushFrames();
        assert.equal(getHoveredComponent(app), expected, 'Overlapping pins prefer the active copper side');
        assert.equal(beginSelectionInteraction(app, { x: 12, y: 0 }, false), true);
        assert.deepEqual(selectedPcb(app), [expected], 'A pin selects its component even outside its stored body bounds');
        finishSelectionInteraction(app, false);
    }
    const topCopper = PCB_LAYERS.find(layer => layer.id === 'top-copper');
    const visible = topCopper.visible;
    try {
        topCopper.visible = false;
        app.activeLayer = 'top-copper';
        setPcbSelection(app, []);
        scheduleHoverUpdate(app, { clientX: 12, clientY: 0 });
        flushFrames();
        assert.equal(getHoveredComponent(app), 'below', 'A hidden copper pin cannot win over a visible pin');
        beginSelectionInteraction(app, { x: 12, y: 0 }, false);
        assert.deepEqual(selectedPcb(app), ['below']);
        finishSelectionInteraction(app, false);
    } finally {
        topCopper.visible = visible;
    }
    setPcbSelection(app, []);
    scheduleHoverUpdate(app, { clientX: 12, clientY: 0 });
    flushFrames();
    beginSelectionInteraction(app, { x: 100, y: 0 }, false);
    assert.deepEqual(selectedPcb(app), ['other'], 'An old hover outline cannot steal a click at a different position');
    finishSelectionInteraction(app, false);
}

{
    const app = pcbFixture(true);
    const silk = PCB_LAYERS.find(layer => layer.id === 'top-silk');
    const wasVisible = silk.visible;
    try {
        silk.visible = false;
        assert.deepEqual(getPcbSelectionHits(app, point).map(hit => hit.object), ['top', 'below'],
            'Hidden shapes do not enter the component overlap cycle');
    } finally {
        silk.visible = wasVisible;
    }
    setPcbSelection(app, [{ kind: 'component', object: 'below' }]);
    const entry = getPcbSelectionEntries(app)[0];
    const anchor = entry.getAnchors()[0];
    assert.equal(beginSelectionInteraction(app, anchor, false), true);
    assert.equal(getSelectionInteraction(app).mode, 'anchor', 'Selected component rotation anchors retain priority');
    finishSelectionInteraction(app, false);
}

{
    const app = pcbFixture();
    for (const placement of app.placements.values()) {
        placement.rotation = 90;
        placement.mirror = true;
        placement.side = 'bottom';
        placement.bounds = { x: -8, y: -2, width: 16, height: 4 };
    }
    assert.deepEqual(getPcbSelectionHits(app, { x: 0, y: 6 }).map(hit => hit.object), ['top', 'below']);
    assert.deepEqual(getPcbSelectionHits(app, { x: 6, y: 0 }), [],
        'Overlap membership uses transformed geometry, not only its broad bounds');
    for (const id of ['below', 'top']) {
        const placement = app.placements.get(id);
        delete placement.bounds;
        placement.padOffsets = [{ padId: '1', width: 2, height: 2 }];
        placement.pads.set('1', { x: 8, y: 4 });
    }
    assert.deepEqual(getPcbSelectionHits(app, { x: 8, y: 4 }).map(hit => hit.object), ['top', 'below'],
        'Footprints with pad-only fallback extents participate in cycling away from their origin');
}

{
    const app = pcbFixture();
    setPcbSelection(app, [{ kind: 'component', object: 'below' }]);
    scheduleHoverUpdate(app, { clientX: 0, clientY: 0 });
    flushFrames();
    assert.equal(hoverOverlapHitCount(app), 2);
    assert.match(app.status.messageStatus.textContent, /SPACE to rotate/);
    assert.equal(hoverComponentCandidate(app), 'below', 'Hover follows the component that will be dragged');
    assert.equal(app.viewport.svg.style.cursor, 'move');
    scheduleHoverUpdate(app, { clientX: 100, clientY: 0 });
    flushFrames();
    assert.equal(hoverOverlapHitCount(app), 1);
    assert.match(app.status.messageStatus.textContent, /SPACE to rotate/,
        'Selected components retain their shortcut tip away from overlaps');
    setPcbSelection(app, []);
    scheduleHoverUpdate(app, { clientX: 0, clientY: 0 });
    flushFrames();
    assert.match(app.status.messageStatus.textContent, /Shift\+Click/, 'Unselected overlaps still advertise cycling');
    scheduleHoverUpdate(app, { clientX: 100, clientY: 0 });
    flushFrames();
    assert.equal(app.status.messageStatus.textContent, '', 'Unselected PCB overlap tip disappears away from overlaps');
    setHoverOverlapHitCount(app, 2);
    app.currentTool = 'pan';
    app.setPcbStatus();
    assert.equal(app.status.messageStatus.textContent, '', 'PCB overlap tip is select-tool-only');
}

function schematicFixture(withShape = false) {
    const app = { ...pcbEditorStubs(),
        components: [component('below'), component('top'), component('other')],
        shapes: withShape ? [createRect({ id: 'shape', x: -10, y: -10, width: 20, height: 20, fill: true })] : [],
        selection: new SelectionManager({ getScale: () => 10 }),
        interactionState: 'idle', currentTool: 'select', renderShapes() {},
        viewport: { scale: 10, svg: { style: {} }, getSnappedPosition: point => ({ ...point }),
            formatValue: value => String(value), layers: new Map() },
        ui: {}, eventBus: { on() {} }, fileManager: { setDirty() {} },
        updateShapeSelectionTip: SchematicApp.prototype.updateShapeSelectionTip,
    };
    app.components[2].x = 100;
    updateSelectableItems(app);
    setupCallbacks(app);
    return app;
}
const positions = p => ({ worldPos: p, snapped: p, screenPos: { x: p.x * 10, y: p.y * 10 } });
const event = modifiers => ({ button: 0, preventDefault() {}, ...modifiers });
function cycleSchematic(app, additive = false) {
    idleState.mousedown(app, event({ shiftKey: true, ctrlKey: additive }), positions(point));
    overlapCycleState.mouseup(app, event(), positions(point));
}

for (const withShape of [false, true]) {
    const app = schematicFixture(withShape);
    const expected = withShape ? [app.shapes[0], app.components[1], app.components[0]] : [app.components[1], app.components[0]];
    assert.deepEqual(app.selection.hitTest(point, true), expected);
    for (const target of [...expected, expected[0]]) {
        cycleSchematic(app);
        assert.deepEqual(app.selection.getSelection(), [target]);
    }
    app.selection.selectMultiple([app.components[1], app.components[2]]);
    cycleSchematic(app, true);
    assert.deepEqual(new Set(app.selection.getSelection()), new Set([app.components[0], app.components[2]]));
    app.selection.select(app.components[0], false);
    idleState.mousedown(app, event(), positions(point));
    assert.equal(app.interactionState, 'moveDrag');
    moveDragState.mousemove(app, event(), positions({ x: 30, y: 0 }));
    assert.equal(app.components[0].x, 30, 'Real schematic Component beneath the stack moves');
    assert.equal(app.components[1].x, 0);
}

{
    const app = schematicFixture();
    app.viewport.onMouseMove(point, point);
    flushFrames();
    assert.equal(getOverlapHitCount(app), 2);
    assert.equal(schematicTip.hidden, false);
    assert.match(schematicTip.textContent, /Shift\+Click/);
    app.viewport.onMouseMove({ x: 100, y: 0 }, { x: 100, y: 0 });
    flushFrames();
    assert.equal(schematicTip.hidden, true, 'Schematic overlap tip disappears at a single component');
    setOverlapHitCount(app, 2);
    app.currentTool = 'pan';
    app.updateShapeSelectionTip();
    assert.equal(schematicTip.hidden, true);
    app.currentTool = 'select';
    app.components[1].visible = false;
    app.selection._invalidateHitTestCache();
    cycleSchematic(app);
    assert.deepEqual(app.selection.getSelection(), [app.components[0]], 'Hidden components are excluded');
    app.components[0].locked = true;
    idleState.mousedown(app, event(), positions(point));
    assert.equal(app.interactionState, 'idle', 'Locked selected schematic components do not start a drag');
}

console.log('PASS: actual PCB/schematic component overlap order, additive cycling, hidden/locked/anchor precedence, obscured drag/undo, transformed and pad fallback hits, hover and status tips');
