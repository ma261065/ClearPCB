import { exactRectangleFrameFromPoints, pointsFormRectangle, rectangleFramePoints, rectangleFromRoundedPoints } from '../shapes/rectangle-frame.js';
import { resizeRectanglePoints } from '../shapes/path-operations.js';
import { resizePicturePoints } from '../shared/pcb/picture-raster.js';
import { pcbCoordinate, pcbPosition } from '../shared/pcb/position.js';
import { pcbAngle } from '../shared/pcb/angle.js';

/** @typedef {import('../shapes/rectangle-frame.js').RectangleFrame} RectangleFrame */
/** @typedef {import('./geometry.js').Point} Point */
/** @typedef {RectangleFrame} PcbRectangleFrame */

/** @type {WeakMap<PcbRectangleFrame, Point[]>} */
const rectanglePointCache = new WeakMap();

/** @param {PcbRectangleFrame} frame */
export function committedRectanglePoints(frame) {
    let points = rectanglePointCache.get(frame);
    if (!points) {
        points = pcbRectangleFramePoints(frame);
        points.forEach(Object.freeze);
        Object.freeze(points);
        rectanglePointCache.set(frame, points);
    }
    return points;
}

/** @param {PcbRectangleFrame|undefined} frame @param {Point[]|undefined} points */
export function frameMatchesPoints(frame, points) {
    return !!frame && points?.length === 4 && pcbRectangleFramePoints(frame).every((point, index) =>
        point.x === points[index].x && point.y === points[index].y);
}

/** @param {PcbRectangleFrame|undefined} frame @param {Point[]} points */
export function exactPcbRectanglePoints(frame, points) {
    return frame && frameMatchesPoints(frame, points) ? rectangleFramePoints(frame) : points;
}

/** @param {PcbRectangleFrame} source @returns {PcbRectangleFrame} */
export function canonicalPcbRectangleFrame(source) {
    const frame = {
        ...source,
        ...pcbPosition(source),
        width: pcbCoordinate(source.width),
        height: pcbCoordinate(source.height),
        rotation: pcbAngle(source.rotation),
    };
    pcbRectangleFramePoints(frame);
    return frame;
}

/** @param {Point[]} points @returns {PcbRectangleFrame} */
export function pcbRectangleFrameFromPoints(points) {
    const source = pointsFormRectangle(points)
        ? points : rectangleFromRoundedPoints(points) || points;
    const exact = exactRectangleFrameFromPoints(source);
    return canonicalPcbRectangleFrame(exact);
}

/** @param {PcbRectangleFrame} frame @returns {Point[]} */
export function pcbRectangleFramePoints(frame) {
    const position = pcbPosition(frame);
    if (!Number.isFinite(frame.x) || !Number.isFinite(frame.y)
        || position.x !== frame.x || position.y !== frame.y) {
        throw new Error('Rectangle frame requires a three-decimal centre position.');
    }
    const result = rectangleFramePoints(frame).map(pcbPosition);
    if (result.some((point, index) => {
        const next = result[(index + 1) % result.length];
        return point.x === next.x && point.y === next.y;
    })) throw new Error('Cannot apply PCB rectangle: rounding collapses an edge.');
    return result;
}

/**
 * Resize a frame using the existing rectangle or image corner behaviour.
 * @param {PcbRectangleFrame} frame
 * @param {number} handle
 * @param {Point} target
 * @param {'rect'|'image'} kind
 * @returns {PcbRectangleFrame}
 */
export function resizePcbRectangleFrame(frame, handle, target, kind) {
    if ((kind !== 'rect' && kind !== 'image') || !Number.isInteger(handle) || handle < 0 || handle > 3
        || !Number.isFinite(target.x) || !Number.isFinite(target.y)) {
        throw new Error('Rectangle resize requires a valid corner and target.');
    }
    const points = rectangleFramePoints(frame);
    const snapped = pcbPosition(target);
    const resized = kind === 'image' ? resizePicturePoints(points, handle, snapped)
        : resizeRectanglePoints(points, handle, snapped);
    return pcbRectangleFrameFromPoints(resized);
}
