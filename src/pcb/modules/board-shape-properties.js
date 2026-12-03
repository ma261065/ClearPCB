/**
 * Properties-panel UI for PCB board shapes and the shape drawing tools: builds
 * the panel markup, binds its inputs to live property previews, and commits
 * edits through board-shape commands. Geometry, rendering and interaction stay
 * in board-shapes.js.
 */

import { pcbToolBlockNotice } from './tool-lifecycle.js';
import { pcbSelectionDeleteActions } from './editor-actions.js';
import { bulgePointFromRatio } from '../../core/geometry.js';
import { displayRotationDegrees, formatNumberInputValue, formatPositionInputValue } from '../../core/number-inputs.js';
import { pcbAngle } from '../../shared/pcb/angle.js';
import { canRoundPathNode } from '../../shapes/path-geometry.js';
import { SHAPE_KINDS, applyShapeGeometry, applyShapeSnapshot, captureBoardShapeState as shapeSnapshot, cloneShapeGeometry } from '../../core/pcb-board-shapes.js';
import { exactPcbRectanglePoints } from '../../core/pcb-rectangle-frame.js';
import { isLayerLocked, PCB_LAYERS, pcbLayerOption, setPcbLayerLocked } from './layers.js';
import { boardShapeLocked, lockedProperty } from './object-locks.js';
import { ModifyBoardShapeCommand } from './shape-commands.js';
import { CompoundCommand } from './track-commands.js';
import { getPcbSelection, getPcbSelectionEntries, isPcbSelected, syncPcbSelection } from './selection-registry.js';
import { showPcbSelectionProperties } from './selection-interaction.js';
import { PICTURE_LAYERS } from '../../shared/pcb/picture-raster.js';
import { pictureRefreshHold } from './picture-refresh.js';
import { rotatedImagePoints } from './rotation-handle.js';
import { BULGE_EPS } from '../../shapes/arc-edge.js';
import { boardBoundary, boardOutlineRectangleSize } from '../../shared/pcb/board-outline.js';
import { selectionPropertyTitle } from '../../shared/ui/property-fields.js';
import { getPropertyEditor } from './property-editors.js';
import { normalizeShapeCopperMode, isMaskLayer, rectCornerRadius, polygonCornerRadius, boardShapeNodeCornerRadius, circleFilledRadius, boardShapeSegmentBulge, shapeOutline, boardShapeLineWidthMinimum, normalizedBoardShapeLineWidth, boardShapeSegmentWidth } from '../../shared/pcb/board-shape-geometry.js';
import { copperPathReplacementCommands, selectReplacementTracks } from './track-shape-conversion.js';
import { boardShapeContextActions, canonicalBoardShape, collapseCollinearPolylinePoints, copyBoardShape, createBoardShapePropertyBinding, createBoardShapePropertyPreview, displayedBoardShape, editableShapeBulge, normalizeStraightArc, setBoardShapeNodeCornerRadius, shapeKindLabel, translateShapeGeometry } from './board-shapes.js';
import { pathPropertyActions } from './path-edit.js';
import { getBoardShapeDrag } from './board-shape-drag.js';
import { getShapeDraw, resolveShapeDrawLayer, updateShapeDrawPreview } from './board-shape-draw.js';
import { getBoardShapeNodeFocus, getBoardShapeSegmentFocus, getShapeDefaults } from './board-shape-state.js';
import { getLastCrosshairWorld } from './cursor-state.js';
import { getGroupPreview } from './box-select.js';
/** @typedef {import('./pcb-editor-api.js').PcbEditor} PcbEditor */
/** @typedef {import('../../shared/ui/property-fields.js').PropertyField} PropertyField */
/** @typedef {import('../../shared/ui/property-fields.js').PropertyPanel} PropertyPanel */
/** @typedef {import('../../core/pcb-board-shapes.js').BoardShape} BoardShape */
/** @typedef {import('../../core/pcb-board-shapes.js').BoardImageShape} BoardImageShape */
/** @typedef {import('../../core/pcb-board-shapes.js').BoardPathShape} BoardPathShape */
/** @typedef {import('../../shapes/track.js').Track} Track */
/** @typedef {{x:number,y:number}} Point */
/** @typedef {ReturnType<typeof createBoardShapePropertyBinding>} ShapePropertyBinding */
/** @typedef {ReturnType<typeof createBoardShapePropertyPreview>} ShapePropertyPreview */
/** @typedef {import('../../core/pcb-board-shapes.js').BoardShapeSnapshot} BoardShapeSnapshot */
/** @typedef {'width'|'height'} OutlineDimensionKey */
/** @typedef {'x'|'y'} AxisKey */
/** @typedef {'w'|'h'} BoundaryDimensionKey */

// ── Properties panel ─────────────────────────────────────────────────────────

export const PROP_HIDDEN_LAYERS = new Set([
    'top-paste', 'bottom-paste',
    'top-mask', 'bottom-mask',
    'board-outline', 'vias',
]);

const COPPER_MODE_OPTIONS = [
    { value: 'add', label: 'Add Copper' },
    { value: 'remove-copper', label: 'Remove Copper' },
    { value: 'remove-solder-mask', label: 'Remove Solder Mask' },
    { value: 'remove-copper-mask', label: 'Remove Copper + Mask' },
];

/**
 * Centre of the shapes' combined geometric bounds (line width excluded); the
 * point the X/Y location spinners show and move.
 * @param {BoardShape[]} shapes
 * @returns {Point}
 */
export function boardShapesCentre(shapes) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const shape of shapes) {
        const circle = /** @type {{x:number,y:number,radius:number}} */ (/** @type {unknown} */ (shape));
        const points = shape.kind === 'circle'
            ? [{ x: circle.x - circle.radius, y: circle.y - circle.radius }, { x: circle.x + circle.radius, y: circle.y + circle.radius }]
            : shapeOutline(shape);
        for (const point of points) {
            minX = Math.min(minX, point.x); maxX = Math.max(maxX, point.x);
            minY = Math.min(minY, point.y); maxY = Math.max(maxY, point.y);
        }
    }
    return Number.isFinite(minX) ? { x: (minX + maxX) / 2, y: (minY + maxY) / 2 } : { x: 0, y: 0 };
}

/**
 * Live X/Y spinners that move shapes by the centre of their combined bounds.
 * Edits run through one property preview, so a run of X/Y steps is one undo
 * step and Escape restores the start. Y shows Y-up like the status bar.
 * @param {PcbEditor} app
 * @param {{ids: [string, string], targets: () => BoardShape[], preview: () => ShapePropertyPreview|null,
 *   finish: () => void, cancel: () => boolean, refresh: () => void, disabled: boolean, hold: PropertyField['hold']}} options
 * @returns {PropertyField[]}
 */
function shapeLocationFields(app, { ids, targets, preview, finish, cancel, refresh, disabled, hold }) {
    const centre = boardShapesCentre(targets());
    /** @param {AxisKey} axis @param {number} value */
    const move = (axis, value) => {
        const control = preview();
        if (!control || !Number.isFinite(value)) return;
        if (Math.abs(boardShapesCentre(targets())[axis] - value) < 1e-9) return;
        control.update(/** @param {BoardShapeSnapshot[]} _before @param {BoardShape[]} copies */ (_before, copies) => {
            const delta = value - boardShapesCentre(copies)[axis];
            for (const copy of copies) {
                applyShapeGeometry(copy, translateShapeGeometry(cloneShapeGeometry(copy), axis === 'x' ? delta : 0, axis === 'y' ? delta : 0));
            }
        });
        refresh();
    };
    const step = app.viewport?.gridSize || 0.1;
    return [
        { key: 'x', id: ids[0], type: 'number', label: 'X (mm)', value: centre.x, step, hold, disabled,
            numberFormat: 'position', format: formatPositionInputValue, preview: value => move('x', value), commit: finish, cancel },
        { key: 'y', id: ids[1], type: 'number', label: 'Y (mm)', value: -centre.y || 0, step, hold, disabled,
            numberFormat: 'position', format: formatPositionInputValue, preview: value => move('y', -value), commit: finish, cancel },
    ];
}

/**
 * Show Properties-tab controls for the active board-shape tool. These edit
 * creation defaults (and an unfinished draw), rather than a saved shape.
 * @param {PcbEditor} app
 * @param {'line'|'circle'|'rect'|'polygon'|'arc'} kind
 */
export function showBoardShapeToolProperties(app, kind) {
    const defaults = getShapeDefaults(app);
    if (!getShapeDraw(app)) app.activeLayer = resolveShapeDrawLayer(app, app.activeLayer);
    const redraw = () => updateShapeDrawPreview(app, /** @type {Point} */ (getLastCrosshairWorld(app) || getShapeDraw(app)?.points.at(-1)));
    const refresh = () => app.refreshPropertyPanel(describe());
    /** @returns {PropertyPanel} */
    const describe = () => {
        const layer = getShapeDraw(app)?.layer || resolveShapeDrawLayer(app, app.activeLayer);
        const copper = layer === 'top-copper' || layer === 'bottom-copper';
        const showFill = layer !== 'hole' && kind !== 'line';
        const showLineWidth = (layer !== 'hole' || kind === 'line') && !defaults.filled;
        const lineWidthMinimum = boardShapeLineWidthMinimum({ kind, layer });
        const notice = pcbToolBlockNotice(app, kind);
        return {
            title: `New ${shapeKindLabel(kind)}`,
            actions: notice.actions,
            fields: [
                { key: 'layer', id: 'pcbToolShapeLayer', type: 'select', label: 'Layer', value: layer, warning: notice.warning,
                    options: PCB_LAYERS.filter(item => !PROP_HIDDEN_LAYERS.has(item.id))
                        .map(item => pcbLayerOption(item.id, item.name)),
                    commit: next => {
                        if (!next || isLayerLocked(next)) { refresh(); return; }
                        app.activeLayer = next;
                        app.setPcbStatus();
                        const draw = getShapeDraw(app);
                        if (draw?.kind === kind) draw.layer = next;
                        redraw();
                        showBoardShapeToolProperties(app, kind);
                    } },
                ...(copper ? /** @type {PropertyField[]} */ ([{ key: 'copperMode', id: 'pcbToolShapeCopperMode', type: 'select', label: 'Copper Mode',
                    value: normalizeShapeCopperMode(defaults.copperMode), options: COPPER_MODE_OPTIONS, commit: value => {
                        defaults.copperMode = normalizeShapeCopperMode(value);
                        redraw();
                        refresh();
                    } }]) : []),
                ...(copper && normalizeShapeCopperMode(defaults.copperMode) === 'add'
                    ? /** @type {PropertyField[]} */ ([{ key: 'net', id: 'pcbToolShapeNet', type: 'net', label: 'Net', value: defaults.net || '',
                        nets: app.netNames(), commit: value => { defaults.net = value.trim(); } }]) : []),
                ...(showFill ? /** @type {PropertyField[]} */ ([{ key: 'fill', id: 'pcbToolShapeFilled', type: 'checkbox', label: 'Fill', value: !!defaults.filled,
                    commit: value => { defaults.filled = !!value; redraw(); refresh(); } }]) : []),
                ...(layer === 'hole' ? /** @type {PropertyField[]} */ ([{ key: 'plated', id: 'pcbToolShapePlated', type: 'checkbox', label: 'Plated',
                    value: !!defaults.plated, commit: value => { defaults.plated = !!value; } }]) : []),
                ...(showLineWidth ? /** @type {PropertyField[]} */ ([{ key: 'lineWidth', id: 'pcbToolShapeLineWidth', type: 'number', label: 'Line Width (mm)',
                    value: normalizedBoardShapeLineWidth({ kind, layer }, defaults.lineWidth), min: lineWidthMinimum, step: 0.05,
                    format: value => Number(value).toFixed(2), preview: value => {
                        const next = normalizedBoardShapeLineWidth({ kind, layer }, value);
                        if (defaults.lineWidth === next) return;
                        defaults.lineWidth = next;
                        redraw();
                        refresh();
                    }, commit: () => {} }]) : []),
                ...(kind === 'rect' ? /** @type {PropertyField[]} */ ([{ key: 'cornerRadius', id: 'pcbToolShapeCornerRadius', type: 'number',
                    label: 'Corner Radius (mm)', value: Math.max(0, Number(defaults.cornerRadius) || 0), min: 0, max: 25, step: 0.5,
                    format: value => Number(value).toFixed(2), normalize: value => Math.min(25, Math.max(0, value)),
                    preview: value => {
                        const next = Math.min(25, Math.max(0, value));
                        if (defaults.cornerRadius === next) return;
                        defaults.cornerRadius = next;
                        redraw();
                        refresh();
                    }, commit: () => {} }]) : []),
            ],
        };
    };
    if (!app.openPropertyPanel(describe())) return;
    app.setPcbStatus();
}

/**
 * @param {PcbEditor} app
 * @param {BoardShape|null|undefined} shape
 */
export function showImageProperties(app, shape) {
    if (getPropertyEditor(app, 'boardShape')?.committing) return;
    shape = canonicalBoardShape(app, shape || null);
    if (!shape) return;
    /** @type {ShapePropertyBinding|null} */
    let binding = null;
    /** @type {ShapePropertyPreview|null} */
    let widthPreview = null;
    /** @type {ShapePropertyPreview|null} */
    let heightPreview = null;
    /** @type {ShapePropertyPreview|null} */
    let rotationPreview = null;
    /** @type {ShapePropertyPreview|null} */
    let movePreview = null;
    const hold = pictureRefreshHold(app);
    /** @returns {{width:number,height:number,rotation:number}} */
    const geometryValues = () => {
        const displayed = displayedBoardShape(app, shape);
        const points = exactPcbRectanglePoints(displayed.rectangleFrame, displayed.points);
        return {
            width: Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y),
            height: Math.hypot(points[3].x - points[0].x, points[3].y - points[0].y),
            rotation: ((-Math.atan2(points[1].y - points[0].y,
                points[1].x - points[0].x) * 180 / Math.PI) % 360 + 360) % 360,
        };
    };
    const lockEntries = [{ kind: 'shape', object: shape }];
    const refresh = () => { if (!binding?.disposed) app.refreshPropertyPanel(describe()); };
    /** @param {(candidate: BoardShape) => void} mutate */
    const commit = mutate => {
        if (!binding?.prepare()) return;
        const before = shapeSnapshot(shape);
        const candidate = copyBoardShape(shape);
        mutate(candidate);
        const after = shapeSnapshot(candidate);
        if (JSON.stringify(before) !== JSON.stringify(after)) app.history.execute(new ModifyBoardShapeCommand(app, shape, before, after));
        refresh();
    };
    /** @param {ShapePropertyPreview|null|undefined} preview */
    const finishPreview = preview => {
        if (!preview || binding?.disposed) return;
        preview.commit({ rebuild: false });
        refresh();
    };
    /** @param {ShapePropertyPreview|null|undefined} preview */
    const cancelPreview = preview => {
        const active = preview?.cancel() || false;
        refresh();
        return active;
    };
    /** @param {OutlineDimensionKey} axis @param {number} value */
    const previewResize = (axis, value) => {
            if (binding?.disposed) return;
            const { width, height } = geometryValues();
            const dimension = axis === 'width' ? width : height;
            const factor = value / dimension;
            if (!Number.isFinite(factor) || value < 0.1 || Math.max(width, height) * factor > 500) return;
            const current = /** @type {BoardImageShape} */ (displayedBoardShape(app, shape));
            const edge = axis === 'width' ? 1 : 3;
            const currentPoints = exactPcbRectanglePoints(current.rectangleFrame, current.points);
            if (Math.abs(Math.hypot(currentPoints[edge].x - currentPoints[0].x,
                currentPoints[edge].y - currentPoints[0].y) - value) < 1e-9) return;
            const resizePreview = axis === 'width' ? widthPreview : heightPreview;
            if (!resizePreview) return;
            resizePreview.update(/** @param {BoardShapeSnapshot[]} before @param {BoardShape[]} copies */ (before, copies) => {
                const candidate = /** @type {BoardShape} */ (copies[0]);
                applyShapeSnapshot(candidate, before[0]);
                const points = exactPcbRectanglePoints(before[0].geom.frame, /** @type {Point[]} */ (candidate.points));
                const baseline = Math.hypot(points[edge].x - points[0].x,
                    points[edge].y - points[0].y);
                const scale = value / baseline;
                const center = { x: (points[0].x + points[2].x) / 2, y: (points[0].y + points[2].y) / 2 };
                if (scale !== 1) candidate.points = points.map((/** @type {Point} */ point) => ({ x: center.x + (point.x - center.x) * scale,
                    y: center.y + (point.y - center.y) * scale }));
            });
            refresh();
    };
    /** @param {number} value */
    const previewRotation = value => {
        if (binding?.disposed) return;
        if (!Number.isFinite(value)) return;
        const next = pcbAngle(value);
        const current = /** @type {BoardImageShape} */ (displayedBoardShape(app, shape));
        const currentPoints = exactPcbRectanglePoints(current.rectangleFrame, current.points);
        const currentAngle = ((-Math.atan2(currentPoints[1].y - currentPoints[0].y,
            currentPoints[1].x - currentPoints[0].x) * 180 / Math.PI) % 360 + 360) % 360;
        if (Math.abs(next - currentAngle) < 1e-9) return;
        if (!rotationPreview) return;
        rotationPreview.update(/** @param {BoardShapeSnapshot[]} before @param {BoardShape[]} copies */ (before, copies) => {
            const candidate = /** @type {BoardShape} */ (copies[0]);
            applyShapeSnapshot(candidate, before[0]);
            const points = exactPcbRectanglePoints(before[0].geom.frame, /** @type {Point[]} */ (candidate.points));
            const baseline = ((-Math.atan2(points[1].y - points[0].y,
                points[1].x - points[0].x) * 180 / Math.PI) % 360 + 360) % 360;
            const center = { x: (points[0].x + points[2].x) / 2,
                y: (points[0].y + points[2].y) / 2 };
            if (next !== baseline) candidate.points = rotatedImagePoints(points, center, next - baseline);
        });
        refresh();
    };
    /** @returns {PropertyPanel} */
    const describe = () => {
        const imageShape = /** @type {BoardImageShape} */ (shape);
        const { width, height, rotation } = geometryValues();
        const names = [...new Set([...app.netNames(), String(shape.net || '')])].filter(Boolean).sort();
        // Read on every description: locking the picture from this panel changes it.
        const lock = lockedProperty(app, lockEntries);
        const readOnly = lock.readOnly;
        return {
            title: 'Image',
            actions: pcbSelectionDeleteActions(app, lockEntries),
            fields: [
                { ...lock.field, commit: value => { /** @type {PropertyField & {commit: (value: unknown) => void}} */ (lock.field).commit(value); refresh(); } },
                { key: 'layer', id: 'pcbPropImageLayer', type: 'select', label: 'Layer', value: shape.layer, disabled: readOnly,
                    options: PCB_LAYERS.filter(layer => PICTURE_LAYERS.includes(layer.id)).map(layer => pcbLayerOption(layer.id, layer.name)),
                    commit: value => {
                        if (!PICTURE_LAYERS.includes(value) || isLayerLocked(value)) { refresh(); return; }
                        commit(candidate => { candidate.layer = value; });
                    } },
                ...(shape.layer.endsWith('copper') ? /** @type {PropertyField[]} */ ([{ key: 'net', id: 'pcbPropImageNet', type: 'select', label: 'Net',
                    value: shape.net || '', disabled: readOnly, options: [{ value: '', label: 'Unassigned' },
                        ...names.map(name => ({ value: name, label: name }))],
                    commit: value => commit(candidate => { candidate.net = value.trim(); }) }]) : []),
                ...shapeLocationFields(app, { ids: ['pcbPropImageX', 'pcbPropImageY'],
                    targets: () => [getGroupPreview(app)?.copies.get(shape) || displayedBoardShape(app, shape)], preview: () => movePreview,
                    finish: () => finishPreview(movePreview), cancel: () => cancelPreview(movePreview),
                    refresh, disabled: readOnly || isLayerLocked(shape.layer), hold }),
                { key: 'width', id: 'pcbPropImageWidth', type: 'number', label: 'Width (mm)', value: width, min: 0.1, max: 500,
                    step: 0.1, hold, format: value => Number(value).toFixed(2), disabled: readOnly,
                    preview: value => previewResize('width', value), commit: () => finishPreview(widthPreview),
                    cancel: () => cancelPreview(widthPreview) },
                { key: 'height', id: 'pcbPropImageHeight', type: 'number', label: 'Height (mm)', value: height, min: 0.1, max: 500,
                    step: 0.1, hold, format: value => Number(value).toFixed(2), disabled: readOnly,
                    preview: value => previewResize('height', value), commit: () => finishPreview(heightPreview),
                    cancel: () => cancelPreview(heightPreview) },
                { key: 'rotation', id: 'pcbPropImageRot', type: 'number', label: 'Rotation (°)', value: pcbAngle(rotation),
                    step: 1, numberFormat: 'rotation', hold, format: displayRotationDegrees, disabled: readOnly,
                    normalize: pcbAngle,
                    preview: previewRotation, commit: () => finishPreview(rotationPreview),
                    cancel: () => cancelPreview(rotationPreview) },
                { key: 'flipHorizontal', id: 'pcbPropImageFlipHorizontal', type: 'checkbox', label: 'Flip Horizontal',
                    value: !!imageShape.artwork.flipHorizontal, disabled: readOnly,
                    commit: value => commit(candidate => {
                        const image = /** @type {BoardImageShape} */ (candidate);
                        image.artwork = { ...image.artwork, flipHorizontal: value };
                    }) },
                { key: 'flipVertical', id: 'pcbPropImageFlipVertical', type: 'checkbox', label: 'Flip Vertical',
                    value: !!imageShape.artwork.flipVertical, disabled: readOnly,
                    commit: value => commit(candidate => {
                        const image = /** @type {BoardImageShape} */ (candidate);
                        image.artwork = { ...image.artwork, flipVertical: value };
                    }) },
                { key: 'invert', id: 'pcbPropImageInvert', type: 'checkbox', label: 'Invert',
                    value: !!imageShape.artwork.invert, disabled: readOnly,
                    commit: value => commit(candidate => {
                        const image = /** @type {BoardImageShape} */ (candidate);
                        image.artwork = { ...image.artwork, invert: value };
                    }) },
            ],
        };
    };
    if (!app.openPropertyPanel(describe(), shape)) return;
    openShapePanels.set(app, { id: shape.id, refresh, live: () => !binding?.disposed });
    binding = createBoardShapePropertyBinding(app);
    widthPreview = createBoardShapePropertyPreview(app, [shape], { liveDrag: true });
    heightPreview = createBoardShapePropertyPreview(app, [shape], { liveDrag: true });
    rotationPreview = createBoardShapePropertyPreview(app, [shape], { liveDrag: true });
    movePreview = createBoardShapePropertyPreview(app, [shape], { liveDrag: true });
    refresh();
}

/** The open board-shape panel per editor: its target id and in-place refresh. */
const openShapePanels = new WeakMap();

/**
 * Re-describe the open board-shape panel in place when it shows `shape` (a drag or
 * preview changed values it displays). Opening a new panel each pointer move would
 * churn editors and focus.
 * @param {PcbEditor} app
 * @param {BoardShape|null|undefined} shape
 */
export function syncBoardShapePanel(app, shape) {
    const panel = openShapePanels.get(app);
    if (!shape || !panel || panel.id !== shape.id) return;
    // A gesture can retire the panel's editors; reopen once, then refresh in place.
    if (panel.live()) panel.refresh();
    else showBoardShapeProperties(app, shape);
}

/**
 * @param {PcbEditor} app
 * @param {BoardShape|null|undefined} shape
 */
export function showBoardShapeProperties(app, shape) {
    if (getPropertyEditor(app, 'boardShape')?.committing) return;
    shape = canonicalBoardShape(app, shape || null);
    const drag = getBoardShapeDrag(app);
    if (drag?.original === shape) shape = drag.shape;
    if (!shape) return;
    syncPcbSelection(app);
    app.setPcbStatus();

    const selectedTargets = getPcbSelection(app, 'shape');
    /** @type {BoardShape[]} */
    const propertyOriginals = (selectedTargets.length > 0 ? selectedTargets : [shape])
        .map((/** @type {BoardShape} */ target) => canonicalBoardShape(app, target));
    /** @returns {BoardShape[]} */
    const propertyTargets = () => propertyOriginals.map(target => getGroupPreview(app)?.copies.get(target) || displayedBoardShape(app, target));
    const initialTargets = propertyTargets();
    const outlineTarget = initialTargets.length === 1 && shape.layer === 'board-outline';
    const hasOutline = initialTargets.some(target => target.layer === 'board-outline');
    if (initialTargets.some(target => target.kind === 'image')) {
        if (initialTargets.length === 1) showImageProperties(app, shape);
        else app.showMultiSelectionProperties(
            initialTargets.map((object) => ({ kind: 'shape', object })),
        );
        return;
    }
    const segmentFocus = getBoardShapeSegmentFocus(app);
    const selectedSegment = initialTargets.length === 1 && segmentFocus?.shapeId === shape.id
        && (shape.kind === 'arc' || shape.points?.[segmentFocus.segment])
        ? segmentFocus.segment : null;
    const nodeFocus = getBoardShapeNodeFocus(app);
    const selectedNode = initialTargets.length === 1
        && nodeFocus?.shapeId === shape.id
        && shape.points?.[nodeFocus.index]
        ? nodeFocus.index
        : null;
    const panelTitle = () => {
        const labels = initialTargets.map(target => target.layer === 'board-outline' ? 'Board Outline' : shapeKindLabel(target.kind));
        const mixedKind = labels.some(label => label !== labels[0]);
        const segmentLabel = shape.kind === 'arc' || boardShapeSegmentBulge(shape, selectedSegment) ? 'Arc' : 'Line';
        const standalone = shape.kind === 'arc' || (shape.kind === 'line' && shape.points.length === 2);
        return outlineTarget
        ? selectedNode != null ? 'Board Outline Node'
            : selectedSegment != null ? 'Board Outline Segment'
                : 'Board Outline'
        : selectedNode != null ? `${shapeKindLabel(shape.kind)} Node`
            : selectedSegment != null ? `${segmentLabel}${standalone ? '' : ' Segment'}`
                : selectionPropertyTitle(mixedKind ? 'Mixed' : labels[0], initialTargets.length);
    };
    const diameterMinimum = () => Number(Math.max(...propertyTargets().map(
        (target) => boardShapeLineWidthMinimum(target) + 0.1,
    )).toFixed(6));
    const allCircleTargets = initialTargets.every((target) => target.kind === 'circle');
    const allRoundedTargets = initialTargets.every((target) => ['line', 'rect', 'polygon'].includes(target.kind));
    /** @param {BoardShape} target */
    const targetCornerRadius = (target) => target.kind === 'rect'
        ? rectCornerRadius(target)
        : polygonCornerRadius(target);
    /** @param {unknown} id */
    const isCopperLayer = (id) => id === 'top-copper' || id === 'bottom-copper';
    const lockEntries = selectedNode == null && selectedSegment == null && !hasOutline
        ? propertyOriginals.map(object => ({ kind: 'shape', object })) : [];
    const lock = lockEntries.length ? lockedProperty(app, lockEntries) : null;
    const hold = pictureRefreshHold(app);
    /** @type {ShapePropertyBinding|null} */
    let binding = null;
    /** @type {ShapePropertyPreview|null} */
    let lineWidthPreview = null;
    /** @type {ShapePropertyPreview|null} */
    let diameterPreview = null;
    /** @type {ShapePropertyPreview|null} */
    let cornerRadiusPreview = null;
    /** @type {ShapePropertyPreview|null} */
    let nodeCornerRadiusPreview = null;
    /** @type {ShapePropertyPreview|null} */
    let bulgePreview = null;
    /** @type {ShapePropertyPreview|null} */
    let movePreview = null;
    const refresh = () => { if (!binding?.disposed) app.refreshPropertyPanel(describe()); };

    /** Apply an edit; returns true when it turned the shapes into Tracks (the shape panel is then stale). */
    /** @param {(target: BoardShape) => void} mutate */
    const commit = (mutate) => {
        if (!binding?.prepare()) return false;
        /** @type {Track[]} */
        const tracks = [];
        const commands = propertyTargets().flatMap((displayed) => {
            const target = canonicalBoardShape(app, displayed);
            const before = shapeSnapshot(target), candidate = copyBoardShape(target);
            mutate(candidate);
            if (isMaskLayer(candidate.layer)) candidate.filled = true;
            candidate.copperMode = normalizeShapeCopperMode(candidate.copperMode);
            const after = shapeSnapshot(candidate);
            if (JSON.stringify(before) === JSON.stringify(after)) return [];
            // An edit that makes the shape a copper path (unfilled, additive,
            // on copper) turns it into a Track in the same undo step.
            const replacement = copperPathReplacementCommands(app, target, candidate);
            if (!replacement) return [new ModifyBoardShapeCommand(app, target, before, after)];
            tracks.push(replacement.track);
            return replacement.commands;
        });
        if (!commands.length) return false;
        app.history.execute(commands.length === 1 ? commands[0] : new CompoundCommand(commands));
        if (tracks.length) {
            selectReplacementTracks(app, tracks);
            return true;
        }
        app.refreshSelectionHighlights();
        return false;
    };
    /** @param {ShapePropertyPreview|null|undefined} preview */
    const finishPreview = preview => {
        if (!preview || binding?.disposed) return;
        preview.commit({ rebuild: false });
        refresh();
    };
    /** @param {ShapePropertyPreview|null|undefined} preview */
    const cancelPreview = preview => {
        const active = preview?.cancel() || false;
        refresh();
        return active;
    };
    /** @param {number} value */
    const previewCornerRadius = value => {
        if (binding?.disposed) return;
        const radius = Math.min(25, Math.max(0, value));
        const targets = propertyTargets().filter((target) => ['line', 'rect', 'polygon'].includes(target.kind));
        if (targets.every((target) => Math.abs(targetCornerRadius(target) - radius) < 1e-9
            && !Object.keys(target.nodeCornerRadii || {}).length)) return;
        if (!cornerRadiusPreview) return;
        cornerRadiusPreview.update(/** @param {BoardShapeSnapshot[]} _before @param {BoardShape[]} copies */ (_before, copies) => {
            for (const target of copies) {
                target.cornerRadius = radius;
                target.nodeCornerRadii = {};
            }
        });
        refresh();
    };

    /** @param {number} value */
    const previewNodeCornerRadius = value => {
        if (binding?.disposed || selectedNode == null) return;
        const radius = Math.min(25, Math.max(0, value));
        if (Math.abs(boardShapeNodeCornerRadius(displayedBoardShape(app, shape), selectedNode) - radius) < 1e-9) return;
        if (!nodeCornerRadiusPreview) return;
        nodeCornerRadiusPreview.update(/** @param {BoardShapeSnapshot[]} _before @param {BoardShape[]} copies */ (_before, copies) => {
            const candidate = /** @type {BoardShape} */ (copies[0]);
            setBoardShapeNodeCornerRadius(candidate, selectedNode, radius);
        });
        refresh();
    };

    /** @param {number} value */
    const previewDiameter = value => {
        if (binding?.disposed) return;
        const diameter = Number(value.toFixed(6));
        if (diameter < diameterMinimum()) return;
        const targets = propertyTargets().filter((target) => target.kind === 'circle');
        if (targets.every((target) => Math.abs(circleFilledRadius(target) * 2 - diameter) < 1e-9)) return;
        if (!diameterPreview) return;
        diameterPreview.update(/** @param {BoardShapeSnapshot[]} before @param {BoardShape[]} copies */ (before, copies) => {
            copies.forEach((target, index) => {
                target.lineWidth = Math.min(normalizedBoardShapeLineWidth(target, before[index].lineWidth), diameter / 2);
                target.radius = Math.max(0.05, diameter / 2);
            });
        });
        refresh();
    };

    /** @param {number} value */
    const previewLineWidth = value => {
        if (binding?.disposed) return;
        const targets = propertyTargets();
        const minimum = Math.max(...targets.map((target) => boardShapeLineWidthMinimum(target)));
        const maximum = selectedSegment == null
            ? Math.min(...targets.map((target) => target.kind === 'circle' ? circleFilledRadius(target) : Infinity))
            : Infinity;
        const v = Math.max(minimum, Math.min(maximum, value));
        if (selectedSegment != null && Math.abs(v - boardShapeSegmentWidth(displayedBoardShape(app, shape), selectedSegment)) < 1e-9) return;
        if (selectedSegment == null
            && targets.every((target) => Math.abs(v - (Number(target.lineWidth) || 0.2)) < 1e-9
                && !Object.keys(target.segmentWidths || {}).length)) return;
        if (!lineWidthPreview) return;
        lineWidthPreview.update(/** @param {BoardShapeSnapshot[]} _before @param {BoardShape[]} copies */ (_before, copies) => {
            for (const target of copies) {
                if (selectedSegment != null && target.kind !== 'arc') {
                    target.segmentWidths ||= {};
                    if (Math.abs(v - normalizedBoardShapeLineWidth(target, target.lineWidth)) < 1e-9) {
                        delete target.segmentWidths[selectedSegment];
                    } else {
                        target.segmentWidths[selectedSegment] = v;
                    }
                } else {
                    target.lineWidth = v;
                    target.segmentWidths = {};
                }
            }
        });
        refresh();
    };
    /** @param {number} value */
    const previewBulge = value => {
        if (binding?.disposed) return;
        value = Number(formatNumberInputValue(Math.max(-1, Math.min(1, value))));
        if (value === editableShapeBulge(displayedBoardShape(app, shape), selectedSegment)) return;
        if (!bulgePreview) return;
        bulgePreview.update(/** @param {BoardShapeSnapshot[]} _before @param {BoardShape[]} copies */ (_before, copies) => {
            const candidate = /** @type {BoardShape} */ (copies[0]);
            if (candidate.kind === 'arc') candidate.bulge = bulgePointFromRatio(candidate.start, candidate.end, value);
            else if (selectedSegment != null) {
                candidate.segmentBulges ||= {};
                candidate.segmentBulges[selectedSegment] = value;
            }
        });
        refresh();
    };
    const commitBulge = () => {
        if (binding?.disposed) return;
        if (!bulgePreview) return;
        if (!bulgePreview.active && Math.abs(editableShapeBulge(displayedBoardShape(app, shape), selectedSegment)) < BULGE_EPS) {
            bulgePreview.update(() => {});
        }
        finishPreview(bulgePreview);
    };
    /** @param {(target: BoardShape) => void} mutate @param {boolean} [rebuild] */
    const commitAndRefresh = (mutate, rebuild = false) => {
        const replaced = commit(mutate);
        if (!replaced) (rebuild ? showBoardShapeProperties(app, shape) : refresh());
        return replaced;
    };
    // Board outline width/height scale the outline about its bounds; each step previews it live.
    /** @type {Partial<Record<OutlineDimensionKey, ShapePropertyPreview>>} */
    const outlineDimensionPreviews = {};
    /**
     * @param {OutlineDimensionKey} key @param {string} id @param {string} label
     * @param {AxisKey} axis @param {BoundaryDimensionKey} dimension
     * @returns {PropertyField}
     */
    const outlineDimensionField = (key, id, label, axis, dimension) => ({
        key, id, type: 'number', label, value: boardOutlineRectangleSize(displayedBoardShape(app, shape))?.[key]
            ?? boardBoundary(app)?.[dimension] ?? 0, min: 0.1, step: 1,
        format: formatNumberInputValue, disabled: isLayerLocked(shape.layer), hold,
        normalize: value => (value < 0.1 ? NaN : value),
        preview: value => {
            const preview = outlineDimensionPreviews[key];
            if (binding?.disposed || !preview || isLayerLocked(shape.layer)) return;
            preview.update(/** @param {BoardShapeSnapshot[]} before @param {BoardShape[]} copies */ (before, copies) => {
                const candidate = /** @type {BoardShape} */ (copies[0]);
                // Scale from the outline as it was before this run.
                applyShapeSnapshot(candidate, before[0]);
                const rectangular = boardOutlineRectangleSize(candidate);
                const points = rectangular && candidate.kind === 'rect'
                    ? exactPcbRectanglePoints(candidate.rectangleFrame, candidate.points)
                    : /** @type {Point[]} */ (candidate.points);
                const coords = (rectangular ? points : shapeOutline(candidate))
                    .map((/** @type {Point} */ point) => point[axis]);
                const start = Math.min(...coords), size = Math.max(...coords) - start;
                if (!(size > 0)) return;
                const factor = value / size;
                candidate.points = points.map((/** @type {Point} */ point) => ({ ...point, [axis]: start + (point[axis] - start) * factor }));
            });
        },
        commit: () => finishPreview(outlineDimensionPreviews[key]),
        cancel: () => cancelPreview(outlineDimensionPreviews[key]),
    });
    /** @returns {PropertyPanel} */
    const describe = () => {
        const targets = propertyTargets();
        const readOnly = propertyOriginals.some(boardShapeLocked);
        const lineWidthMinimum = Math.max(...targets.map((target) => boardShapeLineWidthMinimum(target)));
        const initialLineWidth = selectedSegment == null
            ? normalizedBoardShapeLineWidth(targets[0], targets[0].lineWidth)
            : boardShapeSegmentWidth(displayedBoardShape(app, shape), selectedSegment);
        const mixedLineWidth = selectedSegment == null && targets.some(
            (target) => Math.abs(normalizedBoardShapeLineWidth(target, target.lineWidth) - initialLineWidth) >= 1e-9,
        );
        const mixedFill = targets.some((target) => !!target.filled !== !!targets[0].filled);
        const initialDiameter = allCircleTargets ? circleFilledRadius(targets[0]) * 2 : 0;
        const mixedDiameter = allCircleTargets && targets.some(
            (target) => Math.abs(circleFilledRadius(target) * 2 - initialDiameter) >= 1e-9,
        );
        const initialCornerRadius = allRoundedTargets ? targetCornerRadius(targets[0]) : 0;
        const mixedCornerRadius = allRoundedTargets && targets.some(
            (target) => Math.abs(targetCornerRadius(target) - initialCornerRadius) >= 1e-9,
        );
        const currentLayer = String(targets[0].layer || 'top-silk');
        const mixedLayer = targets.some((target) => String(target.layer || 'top-silk') !== currentLayer);
        const holeTargets = targets.filter((target) => target.layer === 'hole');
        const showFill = !hasOutline && targets.every((target) => target.layer !== 'hole' && target.kind !== 'line');
        const showLineWidth = !hasOutline && targets.every(
            (target) => (target.layer !== 'hole' || target.kind === 'line') && !target.filled,
        );
        const showPlated = targets.every((target) => target.layer === 'hole');
        const mixedPlated = holeTargets.some((target) => !!target.plated !== !!holeTargets[0]?.plated);
        const hasCopperTarget = targets.some((target) => isCopperLayer(target.layer));
        const showCopperMode = hasCopperTarget;
        const allCopperTargets = targets.every((target) => isCopperLayer(target.layer));
        const initialCopperMode = normalizeShapeCopperMode(targets[0].copperMode);
        const mixedCopperMode = targets.some(
            (target) => normalizeShapeCopperMode(target.copperMode) !== initialCopperMode,
        );
        const initialNet = String(targets[0].net || '');
        const mixedNet = targets.some((target) => String(target.net || '') !== initialNet);
        const showNet = allCopperTargets && targets.every(
            (target) => normalizeShapeCopperMode(target.copperMode) === 'add',
        );
        const showBulge = targets.length === 1 && selectedNode == null
            && (shape.kind === 'arc' || (selectedSegment != null && boardShapeSegmentBulge(displayedBoardShape(app, shape), selectedSegment) !== 0));
        /** @type {PropertyField[]} */
        const fields = [];
        if (selectedNode != null) {
            const pathShape = /** @type {BoardPathShape} */ (shape);
            fields.push(
                { key: 'x', id: 'pcbPropShapeNodeX', type: 'readout', label: 'X (mm)', value: formatNumberInputValue(pathShape.points[selectedNode].x) },
                { key: 'y', id: 'pcbPropShapeNodeY', type: 'readout', label: 'Y (mm)', value: formatNumberInputValue(-pathShape.points[selectedNode].y || 0) },
            );
            if (canRoundPathNode(shape, selectedNode)) fields.push({ key: 'cornerRadius', id: 'pcbPropShapeNodeCornerRadius',
                type: 'number', label: 'Corner Radius (mm)', value: boardShapeNodeCornerRadius(displayedBoardShape(app, shape), selectedNode),
                min: 0, max: 25, step: 0.5, hold, format: formatNumberInputValue,
                normalize: value => Math.min(25, Math.max(0, value)), preview: previewNodeCornerRadius,
                commit: () => finishPreview(nodeCornerRadiusPreview), cancel: () => cancelPreview(nodeCornerRadiusPreview) });
        } else if (selectedSegment != null) {
            if (!hasOutline) fields.push({ key: 'lineWidth', id: 'pcbPropShapeLineWidth', type: 'number',
                label: 'Line Width (mm)', value: initialLineWidth, min: lineWidthMinimum, step: 0.05, hold,
                format: value => Number(value).toFixed(2), formatStepped: true,
                preview: previewLineWidth, commit: () => finishPreview(lineWidthPreview), cancel: () => cancelPreview(lineWidthPreview) });
            if (showBulge) fields.push({ key: 'bulge', id: 'pcbPropShapeBulge', type: 'number', label: 'Bulge',
                value: editableShapeBulge(displayedBoardShape(app, shape), selectedSegment), min: -1, max: 1, step: 0.05, hold,
                format: formatNumberInputValue, normalize: value => Math.max(-1, Math.min(1, value)),
                preview: previewBulge, commit: commitBulge, cancel: () => cancelPreview(bulgePreview) });
        } else {
            if (lock) fields.push({ ...lock.field, commit: value => { /** @type {PropertyField & {commit: (value: unknown) => void}} */ (lock.field).commit(value); showBoardShapeProperties(app, shape); } });
            if (outlineTarget) {
                fields.push(
                    { key: 'locked', id: 'pcbPropOutlineLocked', type: 'checkbox', label: 'Locked',
                        value: isLayerLocked('board-outline'), commit: value => { setPcbLayerLocked(app, 'board-outline', value); refresh(); } },
                    { key: 'outline', id: 'pcbPropOutlineKind', type: 'select', label: 'Outline', value: shape.kind,
                        disabled: isLayerLocked(shape.layer), options: ['rect', 'polygon', 'circle']
                            .map(kind => ({ value: kind, label: shapeKindLabel(kind) })),
                        commit: value => {
                            if (isLayerLocked(shape.layer) || shape.kind === value || !['rect', 'polygon', 'circle'].includes(value)) return;
                            const bounds = boardBoundary(app);
                            const keepCorners = shape.kind === 'rect' && value === 'polygon';
                            const points = keepCorners ? (/** @type {BoardPathShape} */ (shape)).points.map((/** @type {Point} */ point) => ({ ...point })) : shapeOutline(shape);
                            commitAndRefresh(candidate => {
                                candidate.kind = value;
                                if (!keepCorners) {
                                    candidate.segmentBulges = {};
                                    candidate.nodeCornerRadii = {};
                                    candidate.cornerRadius = 0;
                                }
                                applyShapeGeometry(candidate, candidate.kind === 'circle'
                                    ? { x: bounds.x + bounds.w / 2, y: bounds.y + bounds.h / 2, radius: Math.min(bounds.w, bounds.h) / 2 }
                                    : { points: candidate.kind === 'polygon' ? points : [
                                        { x: bounds.x, y: bounds.y }, { x: bounds.x + bounds.w, y: bounds.y },
                                        { x: bounds.x + bounds.w, y: bounds.y + bounds.h }, { x: bounds.x, y: bounds.y + bounds.h }] });
                            }, true);
                        } },
                );
            }
            if (!hasOutline) fields.push({ key: 'layer', id: 'pcbPropShapeLayer', type: 'select', label: 'Layer',
                value: currentLayer, mixed: mixedLayer, disabled: readOnly,
                options: [
                    ...(!mixedLayer && PROP_HIDDEN_LAYERS.has(currentLayer) ? [{ value: currentLayer, label: '' }] : []),
                    ...PCB_LAYERS.filter((l) => !PROP_HIDDEN_LAYERS.has(l.id)).map((l) => pcbLayerOption(l.id, l.name)),
                ],
                commit: next => {
                    if (!next || targets.every((target) => next === target.layer)) return;
                    if (isLayerLocked(next)) { refresh(); return; }
                    const replaced = commit((target) => {
                        target.layer = next;
                        target.lineWidth = normalizedBoardShapeLineWidth(target, target.lineWidth);
                    });
                    if (!replaced) showBoardShapeProperties(app, shape);
                } });
            fields.push(...shapeLocationFields(app, { ids: ['pcbPropShapeX', 'pcbPropShapeY'], targets: propertyTargets,
                preview: () => movePreview, finish: () => finishPreview(movePreview), cancel: () => cancelPreview(movePreview),
                refresh, disabled: readOnly || targets.some(target => isLayerLocked(target.layer)), hold }));;
            if (showCopperMode) fields.push({ key: 'copperMode', id: 'pcbPropShapeCopperMode', type: 'select', label: 'Copper Mode',
                value: initialCopperMode, mixed: mixedCopperMode, disabled: readOnly || !allCopperTargets,
                options: COPPER_MODE_OPTIONS, commit: value => {
                    const next = normalizeShapeCopperMode(value);
                    if (!value || targets.every((target) => next === normalizeShapeCopperMode(target.copperMode))) return;
                    if (!commit((target) => { target.copperMode = next; })) showBoardShapeProperties(app, shape);
                } });
            if (showNet) fields.push({ key: 'net', id: 'pcbPropShapeNet', type: 'net', label: 'Net', value: initialNet,
                mixed: mixedNet, disabled: readOnly, nets: app.netNames(),
                commit: value => {
                    const next = value.trim();
                    if (targets.every((target) => String(target.net || '') === next)) return;
                    commitAndRefresh((target) => { target.net = next; });
                } });
            if (showFill) fields.push({ key: 'fill', id: 'pcbPropShapeFilled', type: 'checkbox', label: 'Fill',
                value: !!targets[0].filled, mixed: mixedFill, disabled: readOnly,
                commit: value => {
                    if (targets.every((target) => value === !!target.filled)) return;
                    commitAndRefresh((target) => { target.filled = value; }, true);
                } });
            if (showPlated) fields.push({ key: 'plated', id: 'pcbPropShapePlated', type: 'checkbox', label: 'Plated',
                value: !!holeTargets[0]?.plated, mixed: mixedPlated, disabled: readOnly,
                commit: plated => {
                    if (targets.filter((target) => target.layer === 'hole').every((target) => plated === !!target.plated)) return;
                    commitAndRefresh((target) => { if (target.layer === 'hole') target.plated = plated; });
                } });
            if (outlineTarget && shape.kind === 'rect') {
                fields.push(
                    outlineDimensionField('width', 'pcbPropOutlineWidth', 'Width (mm)', 'x', 'w'),
                    outlineDimensionField('height', 'pcbPropOutlineHeight', 'Height (mm)', 'y', 'h'),
                );
            }
            if (showLineWidth) fields.push({ key: 'lineWidth', id: 'pcbPropShapeLineWidth', type: 'number',
                label: 'Line Width (mm)', value: initialLineWidth, mixed: mixedLineWidth, min: lineWidthMinimum, step: 0.05,
                hold, format: value => Number(value).toFixed(2), formatStepped: true,
                seedMixed: () => initialLineWidth, disabled: readOnly,
                preview: previewLineWidth, commit: () => finishPreview(lineWidthPreview), cancel: () => cancelPreview(lineWidthPreview) });
            if (allCircleTargets) fields.push({ key: 'outerDiameter', id: 'pcbPropShapeDiameter', type: 'number',
                label: 'Outer Diameter (mm)', value: initialDiameter, mixed: mixedDiameter, min: diameterMinimum(), step: 0.05,
                hold, format: value => Number(value).toFixed(2), formatStepped: true, seedMixed: () => initialDiameter,
                disabled: readOnly, preview: previewDiameter,
                commit: value => {
                    if (Number.isFinite(value)) previewDiameter(Number(Math.max(diameterMinimum(), value).toFixed(2)));
                    finishPreview(diameterPreview);
                },
                cancel: () => cancelPreview(diameterPreview) });
            if (allRoundedTargets) fields.push({ key: 'cornerRadius', id: 'pcbPropShapeCornerRadius', type: 'number',
                label: 'Corner Radius (mm)', value: initialCornerRadius, mixed: mixedCornerRadius, min: 0, max: 25, step: 0.5,
                hold, format: value => Number(value).toFixed(2), disabled: readOnly,
                normalize: value => Math.min(25, Math.max(0, value)), preview: previewCornerRadius,
                commit: () => finishPreview(cornerRadiusPreview), cancel: () => cancelPreview(cornerRadiusPreview) });
            if (showBulge) fields.push({ key: 'bulge', id: 'pcbPropShapeBulge', type: 'number', label: 'Bulge',
                value: editableShapeBulge(displayedBoardShape(app, shape), selectedSegment), min: -1, max: 1, step: 0.05,
                hold, format: formatNumberInputValue, normalize: value => Math.max(-1, Math.min(1, value)),
                disabled: readOnly, preview: previewBulge, commit: commitBulge, cancel: () => cancelPreview(bulgePreview) });
        }
        for (const field of fields) if (field.key !== 'locked' && field.type !== 'readout') field.disabled ||= readOnly;
        const node = getBoardShapeNodeFocus(app), segment = getBoardShapeSegmentFocus(app);
        return { title: panelTitle(), fields, actions: targets.length > 1 || (shape.kind === 'circle' && !outlineTarget)
            ? pcbSelectionDeleteActions(app,
            propertyOriginals.map(object => ({ kind: 'shape', object }))) : pathPropertyActions(boardShapeContextActions(app, shape,
            node?.shapeId === shape.id ? node.index : null,
            segment?.shapeId === shape.id ? segment.segment : shape.kind === 'arc' ? 0 : null), 'pcbShapeAction',
            () => {
                if (!binding || binding.disposed || boardShapeLocked(shape)) return false;
                binding.commit();
                return true;
            }) };
    };
    if (!app.openPropertyPanel(describe(), shape)) return;
    openShapePanels.set(app, { id: shape.id, refresh, live: () => !binding?.disposed });
    binding = createBoardShapePropertyBinding(app);
    lineWidthPreview = createBoardShapePropertyPreview(app, propertyTargets());
    diameterPreview = createBoardShapePropertyPreview(app, propertyTargets().filter(target => target.kind === 'circle'));
    cornerRadiusPreview = createBoardShapePropertyPreview(app, propertyTargets().filter(target => ['line', 'rect', 'polygon'].includes(target.kind)));
    nodeCornerRadiusPreview = createBoardShapePropertyPreview(app, [shape]);
    movePreview = createBoardShapePropertyPreview(app, propertyTargets(), { liveDrag: true });
    if (outlineTarget) {
        outlineDimensionPreviews.width = createBoardShapePropertyPreview(app, [shape], { liveDrag: true });
        outlineDimensionPreviews.height = createBoardShapePropertyPreview(app, [shape], { liveDrag: true });
    }
    bulgePreview = createBoardShapePropertyPreview(app, [shape], {
        liveDrag: true,
        beforeCommit: ([candidate]) => {
            const straight = Math.abs(editableShapeBulge(candidate, selectedSegment)) < BULGE_EPS;
            normalizeStraightArc(candidate, selectedSegment);
            if (straight) collapseCollinearPolylinePoints(candidate);
            return straight;
        },
    });
    refresh();
}

/**
 * @param {PcbEditor} app
 * @param {BoardShape|null|undefined} shape
 */
export function syncShapeBulgeProperty(app, shape) {
    syncBoardShapePanel(app, shape);
}

/**
 * @param {PcbEditor} app
 * @param {BoardShape|null|undefined} shape
 */
export function syncCircleDiameterProperty(app, shape) {
    if (shape?.kind === 'circle') syncBoardShapePanel(app, shape);
}

/**
 * @param {PcbEditor} app
 * @param {BoardShape|null|undefined} shape
 */
export function refreshBoardShapeProperties(app, shape) {
    if (!shape || !isPcbSelected(app, 'shape', shape)) return;
    // A multi-selection may be showing the shared panel (mixed kinds or locked members).
    if (getPcbSelectionEntries(app).length > 1) showPcbSelectionProperties(app);
    else showBoardShapeProperties(app, shape);
}
