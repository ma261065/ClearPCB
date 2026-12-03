import { pcbCoordinate, pcbPosition } from '../shared/pcb/position.js';
import { canonicalPcbRectangleFrame, committedRectanglePoints, frameMatchesPoints, pcbRectangleFrameFromPoints, pcbRectangleFramePoints } from './pcb-rectangle-frame.js';
import { pointsFormAxisAlignedRect } from '../shapes/path-operations.js';
import { roundedPathCorners } from '../shapes/rounded-path.js';
import { BULGE_EPS, sampleArcEdge } from '../shapes/arc-edge.js';

/** @typedef {import('./geometry.js').Point} Point */
/** @typedef {import('./pcb-board-shapes.js').BoardShapeGeometry} BoardShapeGeometry */

/**
 * @template {{lineWidth?:number, cornerRadius?:number, radius?:number, segmentWidths?:Record<string,number>, nodeCornerRadii?:Record<string,number>}} T
 * @param {T} source
 * @returns {T}
 */
export function roundedShapeDimensions(source) {
    const result = { ...source };
    for (const key of /** @type {const} */ (['lineWidth', 'cornerRadius', 'radius'])) {
        const value = source[key];
        if (typeof value !== 'number') continue;
        const rounded = pcbCoordinate(value);
        if (value > 0 && rounded === 0 && key !== 'cornerRadius') {
            throw new Error(`Cannot apply PCB geometry: rounding collapses ${key}.`);
        }
        result[key] = rounded;
    }
    for (const key of /** @type {const} */ (['segmentWidths', 'nodeCornerRadii'])) {
        const values = source[key];
        if (!values) continue;
        result[key] = Object.fromEntries(Object.entries(values).map(([index, value]) => {
            const rounded = pcbCoordinate(value);
            if (value > 0 && rounded === 0 && key === 'segmentWidths') {
                throw new Error('Cannot apply PCB geometry: rounding collapses a segment width.');
            }
            return [index, rounded];
        }));
    }
    return result;
}

/** @param {{lineWidth?:number, cornerRadius?:number, radius?:number, segmentWidths?:Record<string,number>, nodeCornerRadii?:Record<string,number>}} source */
export function applyRoundedShapeDimensions(source) {
    const rounded = roundedShapeDimensions(source);
    for (const key of /** @type {const} */ (['lineWidth', 'cornerRadius', 'radius', 'segmentWidths', 'nodeCornerRadii'])) {
        if (Object.hasOwn(rounded, key)) Reflect.set(source, key, rounded[key]);
    }
}

/**
 * Convert a loaded rotated rectangle without changing its circular corners into
 * quadratic polygon corners.
 * @param {{kind:string, points:Point[], lineWidth?:number, cornerRadius?:number, nodeCornerRadii?:Record<string,number>, segmentBulges?:Record<string,number>, segmentWidths?:Record<string,number>}} shape
 */
export function convertRotatedRectangleToPolygon(shape) {
    if (shape.kind !== 'rect' || pointsFormAxisAlignedRect(shape.points)) return false;
    const points = shape.points;
    const radius = Math.max(0, Number(shape.cornerRadius) || 0);
    if (radius && !Object.keys(shape.nodeCornerRadii || {}).length) {
        const sideBulges = points.map((_, index) => {
            const value = Number(shape.segmentBulges?.[index]);
            return Number.isFinite(value) && Math.abs(value) >= BULGE_EPS ? Math.max(-1, Math.min(1, value)) : 0;
        });
        const size = Math.min(Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y),
            Math.hypot(points[3].x - points[0].x, points[3].y - points[0].y));
        const cornerRadius = Math.min(radius, size / 2);
        const corners = roundedPathCorners(points, points.map((_, index) =>
            sideBulges[(index + 3) % 4] || sideBulges[index] || cornerRadius <= 0.001 ? 0 : cornerRadius), true, true, 0);
        corners.forEach((corner, index) => {
            if (!corner.rounded || !corner.bulge) return;
            const midpoint = sampleArcEdge(corner.entry, corner.exit, corner.bulge, 8)[0];
            const entry = pcbPosition(corner.entry), middle = pcbPosition(midpoint), exit = pcbPosition(corner.exit);
            const collapsedHalf = (entry.x === middle.x && entry.y === middle.y)
                || (middle.x === exit.x && middle.y === exit.y);
            const beforeWidth = shape.segmentWidths?.[(index + 3) % 4] ?? shape.lineWidth;
            const afterWidth = shape.segmentWidths?.[index] ?? shape.lineWidth;
            if (collapsedHalf && beforeWidth !== afterWidth) {
                corners[index] = { vertex: corner.vertex, entry: corner.vertex, exit: corner.vertex, rounded: false };
            }
        });
        /** @type {Point[]} */
        const polygon = [];
        /** @type {Record<string, number>} */
        const bulges = {};
        /** @type {Record<string, number>} */
        const widths = {};
        /** @param {Point} start @param {Point} end @param {number} bulge @param {number} originalEdge */
        const addEdge = (start, end, bulge, originalEdge) => {
            const from = pcbPosition(start), to = pcbPosition(end);
            if (from.x === to.x && from.y === to.y) {
                if (bulge) throw new Error('Cannot convert a rotated rectangle: rounding collapses a curved corner.');
                return;
            }
            const index = polygon.length;
            polygon.push(from);
            if (bulge) bulges[index] = bulge;
            if (shape.segmentWidths && Object.hasOwn(shape.segmentWidths, originalEdge)) widths[index] = shape.segmentWidths[originalEdge];
        };
        corners.forEach((corner, index) => {
            if (corner.rounded) {
                if (!corner.bulge) throw new Error('Cannot convert a rotated rectangle with a degenerate rounded corner.');
                const midpoint = sampleArcEdge(corner.entry, corner.exit, corner.bulge, 8)[0];
                const halfBulge = Math.tan(Math.atan(corner.bulge) / 2);
                const entry = pcbPosition(corner.entry), middle = pcbPosition(midpoint), exit = pcbPosition(corner.exit);
                const collapsedHalf = (entry.x === middle.x && entry.y === middle.y)
                    || (middle.x === exit.x && middle.y === exit.y);
                const previous = (index + 3) % 4;
                const beforeWidth = shape.segmentWidths?.[previous] ?? shape.lineWidth;
                const afterWidth = shape.segmentWidths?.[index] ?? shape.lineWidth;
                if (collapsedHalf && beforeWidth === afterWidth) {
                    addEdge(corner.entry, corner.exit, corner.bulge, index);
                } else {
                    addEdge(corner.entry, midpoint, halfBulge, previous);
                    addEdge(midpoint, corner.exit, halfBulge, index);
                }
            }
            addEdge(corner.exit, corners[(index + 1) % 4].entry, sideBulges[index], index);
        });
        shape.kind = 'polygon';
        shape.points = polygon;
        shape.segmentBulges = bulges;
        if (shape.segmentWidths) shape.segmentWidths = widths;
        shape.cornerRadius = 0;
        shape.nodeCornerRadii = {};
    } else {
        shape.kind = 'polygon';
    }
    return true;
}

/** @param {string} kind @param {Point[]} points */
export function roundedShapePoints(kind, points) {
    if ((kind === 'rect' || kind === 'image') && points.length === 4) {
        const centre = points.reduce((sum, point) => ({
            x: sum.x + point.x / 4, y: sum.y + point.y / 4,
        }), { x: 0, y: 0 });
        const rounded = pcbPosition(centre);
        const dx = rounded.x - centre.x, dy = rounded.y - centre.y;
        if (Math.abs(dx) < 1e-12 && Math.abs(dy) < 1e-12) return points.map(point => ({ ...point }));
        return points.map(point => ({ x: point.x + dx, y: point.y + dy }));
    }
    const rounded = points.map(pcbPosition);
    const count = kind === 'polygon' ? rounded.length : Math.max(0, rounded.length - 1);
    for (let index = 0; index < count; index++) {
        const next = (index + 1) % rounded.length;
        if ((points[index].x !== points[next].x || points[index].y !== points[next].y)
            && rounded[index].x === rounded[next].x && rounded[index].y === rounded[next].y) {
            throw new Error('Cannot apply PCB geometry: rounding collapses an edge.');
        }
    }
    return rounded;
}

/** @param {string} kind @param {BoardShapeGeometry} geometry @returns {BoardShapeGeometry} */
export function roundedShapeGeometry(kind, geometry) {
    const result = { ...geometry };
    if (result.points && (kind === 'rect' || kind === 'image')) {
        const frame = geometry.frame && frameMatchesPoints(geometry.frame, geometry.points)
            ? canonicalPcbRectangleFrame(geometry.frame) : pcbRectangleFrameFromPoints(result.points);
        result.frame = frame;
        result.points = pcbRectangleFramePoints(frame);
    } else if (result.points) result.points = roundedShapePoints(kind, result.points);
    if (result.start) result.start = pcbPosition(result.start);
    if (result.end) result.end = pcbPosition(result.end);
    if (result.bulge) result.bulge = pcbPosition(result.bulge);
    if (result.startWorld) result.startWorld = pcbPosition(result.startWorld);
    if (typeof result.radius === 'number') {
        const radius = pcbCoordinate(result.radius);
        if (result.radius > 0 && radius === 0) throw new Error('Cannot apply PCB geometry: rounding collapses a radius.');
        result.radius = radius;
    }
    if (typeof result.x === 'number' && typeof result.y === 'number') {
        Object.assign(result, pcbPosition({ x: result.x, y: result.y }));
    }
    if (geometry.start && geometry.end && result.start && result.end
        && (geometry.start.x !== geometry.end.x || geometry.start.y !== geometry.end.y)
        && result.start.x === result.end.x && result.start.y === result.end.y) {
        throw new Error('Cannot apply PCB geometry: rounding collapses an arc.');
    }
    return result;
}

/** @param {string} kind @param {BoardShapeGeometry} before @param {BoardShapeGeometry} after */
export function committedShapeGeometry(kind, before, after) {
    const beforePoints = before.points, afterPoints = after.points;
    if ((kind === 'rect' || kind === 'image') && before.frame && beforePoints?.length === 4 && afterPoints?.length === 4) {
        const dx = afterPoints[0].x - beforePoints[0].x, dy = afterPoints[0].y - beforePoints[0].y;
        if (afterPoints.every((point, index) => Math.abs(point.x - beforePoints[index].x - dx) < 1e-9
            && Math.abs(point.y - beforePoints[index].y - dy) < 1e-9)) {
            const frame = canonicalPcbRectangleFrame({ ...before.frame, x: before.frame.x + dx, y: before.frame.y + dy });
            return { points: pcbRectangleFramePoints(frame), frame };
        }
    }
    return roundedShapeGeometry(kind, after);
}

/** @param {import('../shapes/copper-fill.js').CopperFill} fill @param {ReturnType<import('../shapes/copper-fill.js').CopperFill['captureState']>} state */
export function commitFillState(fill, state) {
    if (Object.getOwnPropertyDescriptor(fill, 'outline')?.get) {
        Reflect.deleteProperty(fill, 'outline');
        delete fill.rectangleFrame;
    }
    fill.applyState(state);
    if (fill.kind !== 'rect') {
        delete fill.rectangleFrame;
        return;
    }
    const frame = state.frame && frameMatchesPoints(state.frame, state.outline)
        ? canonicalPcbRectangleFrame(state.frame) : pcbRectangleFrameFromPoints(state.outline);
    fill.rectangleFrame = Object.freeze(frame);
    Object.defineProperty(fill, 'outline', {
        configurable: true,
        enumerable: true,
        get() { return committedRectanglePoints(/** @type {import('./pcb-rectangle-frame.js').PcbRectangleFrame} */ (fill.rectangleFrame)); },
        set(points) {
            if (fill.kind === 'rect') fill.rectangleFrame = Object.freeze(pcbRectangleFrameFromPoints(points));
            else {
                delete fill.rectangleFrame;
                Object.defineProperty(fill, 'outline', { value: points.map((/** @type {Point} */ point) => ({ ...point })),
                    writable: true, enumerable: true, configurable: true });
            }
        },
    });
}

/** @param {import('../shapes/copper-fill.js').CopperFill} fill */
export function normalizeFillPositions(fill) {
    const state = roundedShapeDimensions(fill.captureState());
    const geometry = roundedShapeGeometry(state.kind, { points: state.outline, frame: state.frame });
    state.outline = geometry.points || [];
    state.frame = geometry.frame;
    Object.assign(state, pcbPosition(state));
    commitFillState(fill, state);
}
