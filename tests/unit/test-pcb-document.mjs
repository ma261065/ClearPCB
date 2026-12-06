import assert from 'node:assert/strict';
import { installFakeDom } from './helpers/fake-dom.mjs';
import { ProjectDocument } from '../../src/core/ProjectDocument.js';
import { PcbDocument } from '../../src/core/PcbDocument.js';
import { compactProjectAliases, normalizePcbSection } from '../../src/core/project-field-aliases.js';
import { defaultPcbStackup } from '../../src/core/project-format.js';
import { Track } from '../../src/shapes/track.js';
import { Via } from '../../src/shapes/via.js';
import { Pad } from '../../src/shapes/pad.js';
import { createPcbText, serializePcbText, TEXT_LAYERS } from '../../src/core/pcb-text.js';
import { loadBoardShapeData, serializeBoardShapes } from '../../src/core/pcb-board-shapes.js';
import { CopperFill } from '../../src/shapes/copper-fill.js';
import { boardBoundary, boardDimensions, getBoardOutline, rectangleBoardOutline } from '../../src/shared/pcb/board-outline.js';
import { PANEL_DEFAULTS, panelSettings } from '../../src/core/pcb-panelization.js';
import { buildPanelLayout } from '../../src/pcb/modules/panelization.js';

assert.equal(typeof window, 'undefined');
assert.equal(typeof document, 'undefined');
const project = new ProjectDocument();
const model = project.pcbDocument;
const track = new Track({
    id: 'route-1', net: 'GND', width: 0.234567,
    graphNodes: { n0: { x: 1.234567, y: 2 }, n1: { x: 5, y: 2 }, n2: { x: 5, y: 6 } },
    graphEdges: { e0: { from: 'n0', to: 'n1' }, e1: { from: 'n1', to: 'n2' } },
    edgeWidths: { e1: 0.4 }, edgeLayers: { e1: 'bottom-copper' }, edgeBulges: { e0: 0.25 },
    padConnections: { n0: { componentId: 'U1', pinNumber: '3' } },
});
const via = new Via({ id: 'via_80', x: 5, y: 2, diameter: 0.6, drill: 0.3, net: 'GND' });
const pad = new Pad({ id: 'pad_90', x: 5, y: 6, size: 2, drill: 0.8,
    shape: 'oval', ratio: 2, rotation: 30, layers: 'bottom-copper', net: 'GND', locked: true });
model.tracks.push(track);
model.vias.push(via);
model.pads.push(pad);
const text = createPcbText({ id: 'annotation', content: 'Data', x: 1.234567, y: -2.345678,
    size: 3.456789, rotation: 23.456789, layer: 'bottom-copper', strokeWidth: 0.234567, border: true });
model.texts.set(text.id, text);
const textSnapshot = serializePcbText(text);
assert.deepEqual(textSnapshot, text, 'Undo/clipboard snapshots retain full text precision');
textSnapshot.x = 999;
assert.equal(text.x, 1.234567, 'Snapshots are independent of the model');
const defaults = createPcbText({ layer: 'unknown', content: '' });
assert.equal(createPcbText({ layer: 'top-silkscreen' }).layer, 'top-silk');
assert.equal(createPcbText({ layer: 'bottom-silkscreen' }).layer, 'bottom-silk');
assert.match(defaults.id, /^text-[a-z0-9]+$/);
assert.deepEqual({ ...defaults, id: 'default' }, { id: 'default', content: '', x: 0, y: 0,
    size: 1, rotation: 0, layer: 'top-silk', strokeWidth: 0.15, border: false });
assert.equal('border' in serializePcbText(defaults), false, 'Default border remains omitted');
for (const layer of TEXT_LAYERS) assert.equal(createPcbText({ layer }).layer, layer);
const corners = [{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 2 }, { x: 0, y: 2 }];
loadBoardShapeData(model, [
    { id: 'pshape_40', kind: 'rect', layer: 'top-silk', points: corners, cornerRadius: 0.2 },
    { id: 'pshape_41', kind: 'circle', layer: 'hole', x: 10, y: 10, radius: 1.234567, plated: true },
], { strict: true });
const rectangle = model.boardShapes[0];
const image = { ...rectangle, id: `pshape_${model.shapeIdCounter++}`, kind: 'image', filled: true, name: 'Artwork',
    artwork: { width: 2, height: 1, rectangles: [{ x: 0, y: 0, width: 2, height: 1 }] } };
model.boardShapes.push(image, { ...image, id: `pshape_${model.shapeIdCounter++}` });
const fill = new CopperFill({ id: 'fill_90', layer: 'top-copper', net: 'GND', outline: corners });
model.boardShapes.push(fill);
const artwork = {};
artwork.self = artwork;
track._svgElements = [artwork];
const saved = model.serializeEntities();
assert.deepEqual(saved.tracks[0].nd.n0, [1.235, 2], 'Track positions save with three-decimal precision');
assert.equal(saved.boardShapes[0].points, undefined, 'Rectangle saves remain parametric');
assert.equal(saved.boardShapes[1].radius, 1.235);
assert.deepEqual(saved.boardShapes[3].artwork, { encoding: 'reference-v1', index: 2 },
    'Repeated image artwork retains deduplicated storage');
assert.equal(model.boardShapes[1].radius, 1.234567, 'Saving leaves live shape geometry unrounded');
assert.deepEqual(saved.texts, [{ id: 'annotation', content: 'Data', x: 1.235, y: -2.346,
    size: 3.457, rotation: 23.46, layer: 'bottom-copper', strokeWidth: 0.235, border: true }]);
assert.equal(text.x, 1.234567, 'File rounding does not mutate live text');
assert.doesNotThrow(() => JSON.stringify(saved), 'Rendering state is never serialized');
assert.equal(track.width, 0.234567, 'Saving leaves live precision untouched');
assert.equal(track.nodes.get('n0').x, 1.234567);
{
    const precision = new PcbDocument();
    precision.vias.push(new Via({ x: 1.23449, y: -2.34549 }));
    precision.pads.push(new Pad({ x: 1.23449, y: -2.34549 }));
    loadBoardShapeData(precision, [
        { kind: 'circle', layer: 'top-silk', x: 1.23449, y: -2.34549, radius: 1 },
        { kind: 'rect', layer: 'top-silk', x: 1.23449, y: -2.34549, width: 4, height: 2, rotation: 0 },
        { kind: 'line', layer: 'top-silk', points: [{ x: 1.23449, y: -2.34549 }, { x: 4.56789, y: -2.34549 }] },
    ], { strict: true });
    const rounded = precision.serializeEntities();
    for (const position of [...rounded.vias, ...rounded.pads, ...rounded.boardShapes.slice(0, 2)]) {
        assert.deepEqual([position.x, position.y], [1.234, -2.345], 'Coordinates round directly, not via four decimals');
    }
    assert.deepEqual(rounded.boardShapes[2].points[0], { x: 1.234, y: -2.345 });
    const legacy = new PcbDocument();
    legacy.load({ stackup: defaultPcbStackup(), vias: [{ type: 'via', x: 12.2, y: 91, d: 0.6, dr: 0.3 }],
        pads: [{ type: 'pad', x: 12.2, y: 91, sh: 'round', s: 1 }],
        boardShapes: [{ kind: 'circle', layer: 'top-silk', x: 12.2, y: 91, radius: 1 }] });
    assert.equal(legacy.vias[0].x, 12.2);
    assert.equal(legacy.pads[0].x, 12.2);
    assert.equal(legacy.boardShapes[0].x, 12.2, 'Two-decimal saved coordinates load without an error');
}
const compact = compactProjectAliases({ pcb: { stackup: defaultPcbStackup(), ...saved } }).pcb;
const reloaded = new PcbDocument();
const arrays = [reloaded.tracks, reloaded.vias, reloaded.pads];
const textMap = reloaded.texts;
const shapeArray = reloaded.boardShapes;
for (const input of [compact, normalizePcbSection(compact)]) {
    const prepared = PcbDocument.prepare(input);
    reloaded.load(input, prepared);
    assert.equal(reloaded.tracks[0], prepared.tracks[0], 'Loading adopts prepared entities without cloning');
    assert.equal(reloaded.vias[0], prepared.vias[0]);
    assert.equal(reloaded.pads[0], prepared.pads[0]);
    assert.equal(reloaded.texts.get(text.id), prepared.texts[0]);
    assert.equal(reloaded.texts, textMap);
    assert.equal(reloaded.boardShapes, shapeArray);
    assert.equal(reloaded.boardShapes[0], prepared.boardShapes[0]);
    assert.equal(reloaded.shapeIdCounter, 44, 'Loaded shape IDs reserve the next generated ID');
    assert.ok(reloaded.boardShapes[4] instanceof CopperFill);
    assert.notEqual(reloaded.boardShapes[2].artwork, reloaded.boardShapes[3].artwork,
        'Referenced image artwork is decoded into independent editable objects');
    assert.deepEqual(reloaded.serializeEntities(), saved, 'Both field formats preserve geometry and metadata');
    assert.equal(reloaded.tracks, arrays[0]);
    assert.equal(reloaded.vias, arrays[1]);
    assert.equal(reloaded.pads, arrays[2]);
}
assert.equal(new Via({ x: 0, y: 0, diameter: 0.6, drill: 0.3 }).id, 'via_81');
assert.equal(new Pad().id, 'pad_91', 'Loading restores ID reservations after clearing');
const before = reloaded.serializeEntities();
assert.throws(() => reloaded.load({ stackup: defaultPcbStackup(), tracks: [{ type: 'circle' }] }), /Invalid PCB track/);
assert.deepEqual(reloaded.serializeEntities(), before, 'Invalid input is rejected before replacing live entities');
assert.throws(() => reloaded.load({ stackup: defaultPcbStackup(), texts: [null] }), TypeError);
assert.deepEqual(reloaded.serializeEntities(), before, 'Invalid text preparation cannot clear live entities');
assert.throws(() => reloaded.load({ stackup: defaultPcbStackup(),
    placements: { part: { x: 0, y: 0, refSize: 0.0001 } } }), /refSize/);
assert.deepEqual(reloaded.serializeEntities(), before, 'Invalid reference dimensions cannot clear live entities');
reloaded.designSettings.update({ viaDiameter: 1, viaDrill: 0.5 });
assert.throws(() => reloaded.load({ stackup: defaultPcbStackup(), design: { viaDiameter: 0.3 } }), /Via Diameter/);
assert.deepEqual(reloaded.serializeEntities(), before, 'Invalid merged design settings cannot clear live entities');
assert.throws(() => reloaded.load({ stackup: {
    copperLayers: ['top-copper', 'inner-copper-1', 'inner-copper-2', 'bottom-copper'],
} }), /two-layer/);
assert.deepEqual(reloaded.serializeEntities(), before);
for (const boardShapes of [
    [{ kind: 'unknown' }],
    [{ kind: 'line', layer: 'board-outline', points: [{ x: 0, y: 0 }, { x: 2, y: 0 }] }],
    [1, 2].map(index => ({ id: `outline-${index}`, kind: 'circle', layer: 'board-outline', x: 0, y: 0, radius: 2 })),
]) {
    assert.throws(() => reloaded.load({ stackup: defaultPcbStackup(), boardShapes }),
        /Unknown board shape|one closed/);
    assert.deepEqual(reloaded.serializeEntities(), before, 'Invalid shape/outline preparation cannot replace live entities');
    assert.equal(reloaded.shapeIdCounter, 44);
}
saved.vias[0].x = 999;
assert.equal(via.x, 5, 'Serialized snapshots do not alias live objects');
assert.equal(reloaded.vias[0].x, 5, 'Loaded data does not alias its input');
saved.texts[0].x = 999;
assert.equal(text.x, 1.234567);
assert.equal(reloaded.texts.get(text.id).x, 1.235, 'Loaded text does not alias its input');
reloaded.clear();
assert.deepEqual(reloaded.serializeEntities(), { boardShapes: [], tracks: [], vias: [], pads: [], texts: [] });
assert.equal(reloaded.tracks, arrays[0], 'Clearing retains collection identity');
assert.equal(reloaded.texts, textMap);
assert.equal(reloaded.boardShapes, shapeArray);
assert.equal(reloaded.shapeIdCounter, 1);
assert.equal(model.tracks[0], track, 'Separate project models are independent');
console.log('PASS headless PCB copper/text ownership, alias compatibility, precision, defaults, topology and ID restoration');

const dimensionsModel = new PcbDocument();
const dimensions = dimensionsModel.board;
const preciseDimensions = { width: 37.123456, height: 21.234567, radius: 2.345678 };
const normalizedDimensions = { width: 37.123, height: 21.235, radius: 2.346 };
const legacyBoard = { stackup: defaultPcbStackup(), board: preciseDimensions };
Object.assign(dimensions, preciseDimensions);
assert.deepEqual(boardBoundary(dimensionsModel), { x: 0, y: -preciseDimensions.height,
    w: preciseDimensions.width, h: preciseDimensions.height, r: preciseDimensions.radius, points: null },
    'Geometry queries recognize neutral model dimensions before an outline is initialized');
for (const data of [legacyBoard, compactProjectAliases({ pcb: legacyBoard }).pcb]) {
    dimensionsModel.load(data);
    assert.equal(dimensionsModel.board, dimensions, 'Loading retains dimension-object identity');
    assert.deepEqual(dimensions, normalizedDimensions, 'Legacy dimensions use the authoritative rectangle frame');
    const savedDimensions = dimensionsModel.serializeBoardDimensions();
    assert.deepEqual(savedDimensions, normalizedDimensions);
    savedDimensions.width = 999;
    assert.deepEqual(dimensions, normalizedDimensions, 'Save snapshots do not alias live dimensions');
    const outline = getBoardOutline(dimensionsModel);
    assert.equal(outline.rectangleFrame.width, normalizedDimensions.width);
    assert.equal(outline.rectangleFrame.height, normalizedDimensions.height);
    assert.equal(dimensionsModel.boardShapes.length, 1, 'Both field formats normalize into one outline');
    const bounds = boardBoundary(dimensionsModel);
    assert.equal(bounds.w, Math.max(...outline.points.map(point => point.x)) - Math.min(...outline.points.map(point => point.x)));
    assert.equal(bounds.h, Math.max(...outline.points.map(point => point.y)) - Math.min(...outline.points.map(point => point.y)));
    const copy = new PcbDocument();
    copy.load(dimensionsModel.serialize());
    assert.deepEqual(copy.board, normalizedDimensions,
        'Save/reopen preserves frame dimensions and radius');
    const restoredBounds = boardBoundary(copy);
    for (const key of ['x', 'y', 'w', 'h']) assert.equal(restoredBounds[key], bounds[key],
        'Save/reopen preserves physical bounds');
}
for (const [outline, expected] of [
    [rectangleBoardOutline(12, 7, 1), { width: 12, height: 7, radius: 1 }],
    [{ id: 'board-outline', kind: 'polygon', layer: 'board-outline',
        points: [{ x: 0, y: 0 }, { x: 19, y: 0 }, { x: 0, y: -9 }] }, { width: 19, height: 9, radius: 0 }],
    [{ id: 'board-outline', kind: 'circle', layer: 'board-outline', x: 3, y: 7, radius: 4 },
        { width: 8, height: 8, radius: 0 }],
]) {
    dimensionsModel.load({ ...legacyBoard, boardShapes: [outline] });
    assert.deepEqual(dimensions, expected, 'Actual outline bounds override saved dimension metadata');
    assert.deepEqual(dimensionsModel.serializeBoardDimensions(), expected);
}
{
    const vertical = { ...rectangleBoardOutline(12.3456, 7.6543),
        points: [{ x: 0, y: 0 }, { x: 0, y: 12.3456 }, { x: -7.6543, y: 12.3456 }, { x: -7.6543, y: 0 }] };
    dimensionsModel.load({ ...legacyBoard, boardShapes: [vertical] });
    assert.deepEqual(dimensions, { width: 7.654, height: 12.346, radius: 0 },
        'A vertical frame maps its height to the board width');
    const copy = new PcbDocument();
    copy.load(dimensionsModel.serialize());
    assert.deepEqual(copy.board, dimensions, 'Vertical frame dimensions survive reopening');
}
{
    const curved = { ...rectangleBoardOutline(20, 10), segmentBulges: { 0: 0.25 } };
    dimensionsModel.load({ ...legacyBoard, boardShapes: [curved] });
    const bounds = boardBoundary(dimensionsModel);
    assert.deepEqual(dimensions, { width: bounds.w, height: bounds.h, radius: 0 },
        'Curved sides use their physical outline bounds rather than the rectangular frame');
}
for (const data of [null, { stackup: defaultPcbStackup() },
    { stackup: defaultPcbStackup(), board: { width: 0, height: 25, radius: 2 } }]) {
    dimensionsModel.load(data);
    assert.deepEqual(dimensions, { width: 100, height: 80, radius: 0 },
        'Missing or incomplete legacy dimensions keep the existing New-board defaults');
}
Object.assign(dimensions, preciseDimensions);
dimensionsModel.clear();
assert.equal(dimensionsModel.board, dimensions);
assert.deepEqual(dimensions, { width: 100, height: 80, radius: 0 });
console.log('PASS headless board dimensions, outline precedence, default restoration, geometry queries and save precision');

const panelModel = new PcbDocument();
assert.equal(panelModel.serializePanelization(), null);
const panelInput = { rows: 3, rowSpacing: 2.123456, verticalTabOffset: -0.123456,
    horizontalPositioningHoles: true, noteCreated: true };
const expectedPanel = { ...PANEL_DEFAULTS, ...panelInput, rowSpacing: 2.123, verticalTabOffset: -0.123 };
panelModel.loadPanelization(panelInput);
panelInput.rows = 9;
assert.deepEqual(panelModel.panelization, expectedPanel, 'Loading normalizes a detached settings object');
assert.equal(panelModel.texts.size, 0, 'Model loading never generates presentation notes');
const savedPanel = panelModel.serializePanelization();
assert.deepEqual(savedPanel, expectedPanel, 'Panel dimensions save at committed precision');
savedPanel.columns = 10;
assert.deepEqual(panelModel.panelization, expectedPanel, 'Saved panel snapshots cannot mutate live settings');
const previousPanel = panelModel.panelization;
for (const invalid of [{ rows: 0 }, { rows: 20, columns: 20 }, { verticalTabOffset: 101 },
    { holePitch: 0.5, holeDiameter: 0.5 }, { horizontalFiducials: 'yes' }]) {
    assert.throws(() => panelModel.loadPanelization(invalid));
    assert.equal(panelModel.panelization, previousPanel, 'Invalid changes cannot partially replace panel state');
}
const panelData = { stackup: defaultPcbStackup(), panelization: expectedPanel };
const preparedPanel = PcbDocument.prepare(compactProjectAliases({ pcb: panelData }).pcb);
assert.deepEqual(preparedPanel.panelization, expectedPanel);
panelModel.loadContent(panelData, preparedPanel);
assert.equal(panelModel.panelization, null, 'Content restoration leaves panel installation to the explicit load phase');
panelModel.loadPanelization(preparedPanel.panelization);
preparedPanel.panelization.rows = 8;
assert.deepEqual(panelModel.serializePanelization(), expectedPanel);
assert.throws(() => panelModel.load({ ...panelData, panelization: { rows: 0 } }), /whole numbers/);
assert.deepEqual(panelModel.panelization, expectedPanel, 'Preflight rejects invalid settings before document replacement');
panelModel.loadPanelization(null);
assert.equal(panelModel.serializePanelization(), null);
panelModel.loadPanelization({});
assert.deepEqual(panelModel.serializePanelization(), PANEL_DEFAULTS, 'Legacy panels retain defaults without inventing noteCreated');
panelModel.load({ stackup: defaultPcbStackup(), boardShapes: [rectangleBoardOutline(20, 10)] });
panelModel.loadPanelization(PANEL_DEFAULTS);
assert.equal(buildPanelLayout(panelModel).instances.length, 4, 'Panel layout can be derived directly from the headless model');
assert.equal(panelModel.texts.size, 0, 'Layout derivation does not create authored note texts');
panelModel.clear();
assert.equal(panelModel.panelization, null);
console.log('PASS headless panel settings, validation, snapshots, precision and explicit installation');

const snapshotModel = new PcbDocument();
snapshotModel.load({ stackup: defaultPcbStackup(), ...model.serializeEntities() });
Object.assign(snapshotModel.board, preciseDimensions);
snapshotModel.ensureBoardOutline();
snapshotModel.designSettings.update({ clearance: 0.123456, units: 'inch', router: 'pathfinder' });
snapshotModel.placementState.record('U1', { x: 3.123456, y: -4.234567, rotation: 90,
    side: 'bottom', refVisible: false, refDx: 0.123456 });
snapshotModel.loadPanelization(expectedPanel);
const grid = { gridSize: 0.123456, gridStyle: 'dots', units: 'inch', gridVisible: false, snapToGrid: false };
const expectedSnapshot = compactProjectAliases({ pcb: {
    stackup: defaultPcbStackup(), board: normalizedDimensions,
    design: { trackWidth: 0.2, clearance: 0.123, viaDiameter: 0.3, viaDrill: 0.15, units: 'inch', router: 'pathfinder',
        excludeSameFootprintPadClearance: false, checkAngles: true },
    panelization: expectedPanel, settings: grid, ...snapshotModel.serializeEntities(),
    placements: { U1: { x: 3.123, y: -4.235, rotation: 90, side: 'bottom', refVisible: false, refDx: 0.123 } },
} }).pcb;
const snapshot = snapshotModel.serialize(grid);
assert.equal(typeof document, 'undefined', 'Complete authored serialization needs no editor or DOM');
assert.deepEqual(snapshot, expectedSnapshot, 'Model saves retain the complete existing compact PCB section');
assert.deepEqual(Object.keys(snapshot).sort(), ['stackup', 'board', 'design', 'panelization', 'settings',
    'boardShapes', 'tracks', 'vias', 'pads', 'texts', 'placements'].sort());
assert.equal(snapshotModel.board.width, normalizedDimensions.width);
assert.equal(snapshotModel.designSettings.values.clearance, 0.123);
assert.equal(snapshotModel.placementState.overrides.get('U1').x, 3.123);
assert.equal(snapshotModel.serialize().settings, undefined, 'Headless saves do not invent viewport preferences');
assert.equal('settings' in JSON.parse(JSON.stringify(snapshotModel.serialize())), false);
assert.deepEqual(grid, { gridSize: 0.123456, gridStyle: 'dots', units: 'inch', gridVisible: false, snapToGrid: false });
snapshot.settings.gs = 999;
snapshot.placements.U1.x = 999;
snapshot.board.w = 999;
snapshot.design.cl = 999;
snapshot.tracks.length = 0;
snapshotModel.serialize().stackup.cl.push('inner-copper-1');
assert.deepEqual(snapshotModel.serialize(grid), expectedSnapshot, 'Snapshots are detached from model and viewport data');
assert.equal(grid.gridSize, 0.123456);
for (const input of [expectedSnapshot, normalizePcbSection(expectedSnapshot)]) {
    const prepared = PcbDocument.prepare(input);
    const copy = new PcbDocument();
    copy.load(input);
    assert.deepEqual(copy.serialize(prepared.data.settings), expectedSnapshot, 'Complete load prepares its own input');
    copy.load(input, prepared);
    assert.deepEqual(copy.serialize(prepared.data.settings), expectedSnapshot, 'Both field formats round-trip headlessly');
    assert.equal(copy.tracks[0], prepared.tracks[0], 'Complete load adopts prepared objects');
    assert.equal(copy.texts.size, prepared.texts.length, 'Complete load does not generate panel notes');
    prepared.data.placements.U1.x = 999;
    prepared.data.design.clearance = 999;
    prepared.panelization.rows = 9;
    assert.deepEqual(copy.serialize(grid), expectedSnapshot, 'Design, placements and panels do not alias prepared data');
    for (const design of [{ clearance: 0 }, { viaDiameter: Infinity }, { units: 'unknown' }, { router: 'unknown' }]) {
        const invalid = { ...input, design };
        assert.throws(() => PcbDocument.prepare(invalid), /positive finite|units|router/);
        assert.throws(() => snapshotModel.load(invalid), /positive finite|units|router/);
        assert.deepEqual(snapshotModel.serialize(grid), expectedSnapshot, 'Design preflight cannot replace live data');
    }
}
assert.equal(PcbDocument.prepare(null).data, null);
snapshotModel.loadPanelization(null);
assert.equal('panelization' in snapshotModel.serialize(), false);
console.log('PASS headless authored PCB snapshots, compact field shape, detached state, round-trips and design preflight');

const loadingModel = new PcbDocument();
const designState = loadingModel.designSettings;
const placementState = loadingModel.placementState;
const overrideMap = placementState.overrides;
const contentArrays = [loadingModel.tracks, loadingModel.vias, loadingModel.pads, loadingModel.boardShapes];
const loadingTexts = loadingModel.texts;
const loadingBoard = loadingModel.board;
const loadedDesign = normalizePcbSection(expectedSnapshot).design;
for (const empty of [null, { stackup: defaultPcbStackup() }]) {
    loadingModel.load(expectedSnapshot);
    loadingModel.load(empty);
    assert.deepEqual(loadingModel.designSettings.values, loadedDesign,
        'New and missing design retain last-used settings, matching the editor');
    assert.equal(loadingModel.placementState.overrides.size, 0, 'Missing placements remove previous overrides');
    assert.equal(loadingModel.panelization, null);
    assert.deepEqual(loadingModel.board, { width: 100, height: 80, radius: 0 });
    assert.deepEqual(loadingModel.serializeEntities(), { boardShapes: [], tracks: [], vias: [], pads: [], texts: [] });
}
loadingModel.load(expectedSnapshot);
loadingModel.load({ stackup: defaultPcbStackup(), design: { trackWidth: 0.345678 } });
assert.deepEqual(loadingModel.designSettings.values, { ...loadedDesign, trackWidth: 0.346 },
    'Partial design sections merge with canonical dimensions');
loadingModel.load(expectedSnapshot);
loadingModel.clear();
assert.equal(loadingModel.designSettings, designState);
assert.equal(loadingModel.placementState, placementState);
assert.equal(loadingModel.placementState.overrides, overrideMap);
assert.equal(overrideMap.size, 0);
assert.deepEqual(loadingModel.designSettings.values, loadedDesign, 'Explicit clearing also retains design preferences');
for (const [index, field] of ['tracks', 'vias', 'pads', 'boardShapes'].entries()) {
    assert.equal(loadingModel[field], contentArrays[index], 'Load and clear retain editor collection aliases');
    assert.equal(loadingModel[field].length, 0);
}
assert.equal(loadingModel.texts, loadingTexts);
assert.equal(loadingModel.texts.size, 0);
assert.equal(loadingModel.board, loadingBoard);
assert.equal(typeof document, 'undefined');
assert.equal(typeof localStorage, 'undefined', 'Model loading has no preferences-storage side effects');
console.log('PASS headless full load, clear, partial design, retained defaults and stable model identities');

installFakeDom();
const { default: PCBApp } = await import('../../src/ui/PCBApp.js');
const { CommandHistory } = await import('../../src/core/CommandHistory.js');
const { AddTrackCommand, AddViaCommand, RemoveTrackCommand, RemoveViaCommand } =
    await import('../../src/pcb/modules/track-commands.js');
const { AddPadCommand, RemovePadCommand, MovePadCommand } = await import('../../src/pcb/modules/pad-commands.js');
const { cancelPictureCopperRefresh } = await import('../../src/pcb/modules/picture-refresh.js');
const { AddTextCommand, RemoveTextCommand, MoveTextCommand, EditTextCommand } =
    await import('../../src/pcb/modules/text-commands.js');
const textView = await import('../../src/pcb/modules/pcb-text.js');
const panelLayout = await import('../../src/pcb/modules/panelization.js');
const { serializePcb, preparePcb } = await import('../../src/pcb/modules/project-state.js');
const snapshotApp = { pcbDocument: snapshotModel, viewport: grid };
assert.deepEqual(serializePcb(snapshotApp), snapshotModel.serialize(grid),
    'Save adapter needs only the canonical model and viewport, not editor-owned authored aliases');
assert.deepEqual(serializePcb({ pcbDocument: snapshotModel }), snapshotModel.serialize());
assert.deepEqual(preparePcb(expectedSnapshot).data, PcbDocument.prepare(expectedSnapshot).data);
assert.throws(() => preparePcb({ ...expectedSnapshot, design: { clearance: 0 } }), /positive finite/);
assert.equal(panelLayout.panelSettings, panelSettings);
assert.equal(panelLayout.PANEL_DEFAULTS, PANEL_DEFAULTS, 'Existing panel module imports reuse neutral definitions');
const { AddBoardShapeCommand, RemoveBoardShapeCommand } = await import('../../src/pcb/modules/shape-commands.js');
const { AddFillCommand, RemoveFillCommand } = await import('../../src/pcb/modules/copper-fill-commands.js');
assert.equal(textView.createPcbText, createPcbText, 'Existing renderer-module imports reuse the neutral data helper');
assert.equal(textView.serializePcbText, serializePcbText);
assert.equal(textView.TEXT_LAYERS, TEXT_LAYERS);
track._svgElements = [];
Object.assign(model.board, preciseDimensions);
model.loadPanelization(expectedPanel);
const app = new PCBApp(project);
assert.deepEqual(app.panelization, expectedPanel, 'Constructing an editor preserves loaded panel settings');
assert.equal(app.panelization, model.panelization);
assert.throws(() => { app.panelization = { rows: 0 }; }, /whole numbers/);
assert.deepEqual(model.panelization, expectedPanel);
assert.deepEqual(model.board, preciseDimensions, 'Constructing an editor must not reset loaded dimensions');
assert.deepEqual(Object.values(boardDimensions(app)),
    [preciseDimensions.width, preciseDimensions.height, preciseDimensions.radius]);
assert.equal(app.pcbDocument, model);
assert.equal(app.tracks[0], track, 'Constructing a view must not clear an already-loaded model');
assert.equal(app.vias[0], via);
assert.equal(app.pads[0], pad);
assert.equal(app.texts.get(text.id), text, 'Constructing the editor preserves preloaded text');
assert.equal(app.texts, model.texts);
assert.equal(app.boardShapes[0], rectangle, 'Constructing a view must not clear preloaded board shapes');
assert.equal(app.boardShapes, model.boardShapes);
assert.equal(app.pcbDocument.shapeIdCounter, model.shapeIdCounter);
app.pcbDocument.shapeIdCounter++;
assert.equal(model.shapeIdCounter, 45, 'Editor ID allocation updates the model counter');
assert.equal(app.placementState, model.placementState);
assert.equal(app.designSettings, model.designSettings);
assert.notEqual(new PCBApp().pcbDocument, model, 'Standalone views retain independent models');
app.getLayerGroup = () => null;
app.refreshClearanceHalos = () => {};
app.refreshFills = () => {};
app._refreshBoardShapeClearance = () => {};
app.updateRatsnest = () => {};
app._recomputeFillsNow = () => false;
app.updateCopperCuts = () => {};
const history = new CommandHistory();
const padCollection = model.pads;
const viaCollection = model.vias;
const trackCollection = model.tracks;
try {
    for (const [key, object, Add, Remove] of [
        ['tracks', track, AddTrackCommand, RemoveTrackCommand],
        ['vias', via, AddViaCommand, RemoveViaCommand],
        ['pads', pad, AddPadCommand, RemovePadCommand],
    ]) {
        history.execute(new Remove(app, object));
        assert.equal(model[key].length, 0, `${key} removal mutates the authoritative collection`);
        if (key === 'pads') assert.equal(model.pads, padCollection, 'Pad removal preserves model collection identity');
        if (key === 'vias') assert.equal(model.vias, viaCollection, 'Via removal preserves model collection identity');
        if (key === 'tracks') assert.equal(model.tracks, trackCollection, 'Track removal preserves model collection identity');
        history.undo();
        assert.equal(model[key][0], object);
        history.redo();
        assert.equal(model[key].length, 0);
        history.execute(new Add(app, object));
        assert.equal(model[key][0], object);
        history.undo();
        assert.equal(model[key].length, 0);
        history.redo();
        assert.equal(model[key][0], object, `${key} redo retains entity identity`);
        assert.equal(app[key], model[key], 'Array replacement must not detach the view from the model');
        if (key === 'pads') assert.equal(model.pads, padCollection, 'Pad history retains the canonical collection');
        if (key === 'vias') assert.equal(model.vias, viaCollection, 'Via history retains the canonical collection');
        if (key === 'tracks') assert.equal(model.tracks, trackCollection, 'Track history retains the canonical collection');
    }
    history.execute(new MovePadCommand(app, pad, { x: 5, y: 6 }, { x: 12, y: 18 }));
    assert.equal(model.serializeEntities().pads[0].x, 12);
    history.undo();
    assert.equal(model.serializeEntities().pads[0].x, 5);
    history.redo();
    assert.equal(model.serializeEntities().pads[0].x, 12);
    model.tracks = [];
    assert.equal(app.tracks.length, 0, 'Model-side array replacement is visible to the editor');
    history.execute(new AddTrackCommand(app, track, [via]));
    assert.equal(model.tracks[0], track);
    assert.equal(model.vias.length, 1, 'Adding a route does not duplicate an existing associated via');
    history.undo();
    assert.equal(model.tracks.length, 0);
    assert.equal(model.vias.length, 0);
    history.redo();
    assert.equal(model.tracks[0], track);
    assert.equal(model.vias[0], via);
    for (const [shape, Add, Remove] of [
        [rectangle, AddBoardShapeCommand, RemoveBoardShapeCommand],
        [fill, AddFillCommand, RemoveFillCommand],
    ]) {
        const count = model.boardShapes.length;
        history.execute(new Remove(app, shape));
        assert.equal(model.boardShapes.includes(shape), false);
        assert.equal(model.boardShapes.length, count - 1);
        history.undo();
        assert.equal(model.boardShapes.includes(shape), true);
        history.redo();
        assert.equal(model.boardShapes.includes(shape), false);
        history.execute(new Add(app, shape));
        assert.equal(model.boardShapes.includes(shape), true);
        history.undo();
        assert.equal(model.boardShapes.includes(shape), false);
        history.redo();
        assert.equal(model.boardShapes.includes(shape), true);
        assert.equal(model.boardShapes.length, count, 'Shape/fill undo/redo preserves identity without duplication');
    }
    const added = createPcbText({ ...text, id: 'edited-text' });
    history.execute(new AddTextCommand(app, added));
    assert.equal(model.texts.get(added.id), added);
    history.undo();
    assert.equal(model.texts.has(added.id), false);
    history.redo();
    assert.equal(model.texts.get(added.id), added, 'Adding text keeps entity identity through undo/redo');
    const originalTextPosition = { x: added.x, y: added.y };
    history.execute(new MoveTextCommand(app, added.id, added.x, added.y, Math.PI, -Math.PI));
    assert.equal(model.texts.get(added.id).x, 3.142);
    assert.equal(model.texts.get(added.id).y, -3.142);
    history.undo();
    assert.deepEqual({ x: added.x, y: added.y }, originalTextPosition);
    history.redo();
    assert.equal(added.x, 3.142, 'Move undo/redo preserves the committed position');
    const beforeEdit = serializePcbText(added);
    history.execute(new EditTextCommand(app, added.id, {
        content: '', size: Math.PI, strokeWidth: 0.123456, rotation: 90.123456, layer: 'top-silk', border: false,
    }));
    const afterEdit = serializePcbText(added);
    assert.equal(afterEdit.rotation, 90.12);
    assert.equal(afterEdit.size, 3.142);
    assert.equal(afterEdit.border, undefined);
    history.undo();
    assert.deepEqual(serializePcbText(added), beforeEdit);
    history.redo();
    assert.deepEqual(serializePcbText(added), afterEdit);
    history.execute(new RemoveTextCommand(app, added.id));
    assert.equal(model.texts.has(added.id), false);
    history.undo();
    assert.deepEqual(serializePcbText(model.texts.get(added.id)), afterEdit,
        'Delete undo restores the full-precision snapshot with its original ID');
    history.redo();
    assert.equal(model.texts.has(added.id), false);
    history.undo();
    history.undo();
    assert.deepEqual(serializePcbText(model.texts.get(added.id)), beforeEdit,
        'Earlier edits still undo correctly after delete/restore replaces the text object');
    app.texts = new Map([[text.id, text]]);
    assert.equal(model.texts, app.texts, 'Editor-side map replacement updates the model');
    model.texts = new Map();
    assert.equal(app.texts.size, 0, 'Model-side map replacement is visible to the editor');
    app.boardShapes = [fill];
    assert.equal(model.boardShapes, app.boardShapes);
    assert.deepEqual(app.copperFills, [fill], 'Pour queries use the authoritative board-shape collection');
} finally {
    cancelPictureCopperRefresh(app);
}
console.log('PASS real PCB construction and copper/text command execute/undo/redo update the project model');
