/** @typedef {{x: number, y: number}} Point */
/** @typedef {{x: number, y: number, width: number, height: number, rotation: number, reversed?: boolean}} RectangleFrame */

/** @param {number} value */
const round4 = value => {
    const rounded = Math.round(value * 10000) / 10000;
    return rounded === 0 ? 0 : rounded;
};
const frameFields = ['x', 'y', 'width', 'height', 'rotation'];
export const RECTANGLE_CLASSIFICATION_TOLERANCE = 0.005;

/**
 * Resolve a corner against the rectangle's own axes.
 * @param {Point[]} points
 * @param {number} handle
 * @param {Point} point
 */
function rectangleCornerSpans(points, handle, point) {
    if (!Array.isArray(points) || points.length !== 4) return null;
    const opposite = points[(handle + 2) % 4];
    const along = points[(handle + 1) % 4];
    const across = points[(handle + 3) % 4];
    if (!opposite || !along || !across) return null;
    const alongLength = Math.hypot(along.x - opposite.x, along.y - opposite.y);
    const acrossLength = Math.hypot(across.x - opposite.x, across.y - opposite.y);
    if (alongLength < 1e-9 || acrossLength < 1e-9) return null;
    const alongUnit = { x: (along.x - opposite.x) / alongLength, y: (along.y - opposite.y) / alongLength };
    const acrossUnit = { x: (across.x - opposite.x) / acrossLength, y: (across.y - opposite.y) / acrossLength };
    const dx = point.x - opposite.x, dy = point.y - opposite.y;
    return {
        opposite, alongUnit, acrossUnit,
        along: dx * alongUnit.x + dy * alongUnit.y,
        across: dx * acrossUnit.x + dy * acrossUnit.y,
    };
}

/** @param {Point[]} points @param {number} handle @param {Point} point */
export function rectangleCornerFormsSquare(points, handle, point) {
    const spans = rectangleCornerSpans(points, handle, point);
    return !!spans && Math.abs(Math.abs(spans.along) - Math.abs(spans.across)) < 1e-9;
}

/**
 * Nearest corner placement that makes a rectangle square.
 * @param {Point[]} points
 * @param {number} handle
 * @param {Point} point
 * @returns {Point|null}
 */
export function squareRectangleCorner(points, handle, point) {
    const spans = rectangleCornerSpans(points, handle, point);
    if (!spans) return null;
    const side = (Math.abs(spans.along) + Math.abs(spans.across)) / 2;
    if (side < 1e-6) return null;
    const along = spans.along < 0 ? -side : side;
    const across = spans.across < 0 ? -side : side;
    return {
        x: spans.opposite.x + spans.alongUnit.x * along + spans.acrossUnit.x * across,
        y: spans.opposite.y + spans.alongUnit.y * along + spans.acrossUnit.y * across,
    };
}

/** @param {unknown} value */
export function hasRectangleFrame(value) {
    if (!value || typeof value !== 'object') return false;
    return ['width', 'height', 'rotation', 'reversed'].some(key => Object.hasOwn(value, key));
}

/** @param {unknown} frame */
export function validateRectangleFrame(frame) {
    const candidate = /** @type {Partial<RectangleFrame>|null|undefined} */ (frame);
    if (!candidate || !frameFields.every(key => Number.isFinite(candidate[/** @type {keyof RectangleFrame} */ (key)]))
        || !Number.isFinite(candidate.width) || !Number.isFinite(candidate.height)
        || /** @type {number} */ (candidate.width) <= 0 || /** @type {number} */ (candidate.height) <= 0
        || (candidate.reversed !== undefined && typeof candidate.reversed !== 'boolean')) {
        throw new Error('Rectangle frame requires finite centre coordinates, positive width/height and a finite rotation.');
    }
}

/** Reconstruct source-corner order; reversed winding must not mirror image artwork or edge metadata. */
/** @param {unknown} frame - checked by validateRectangleFrame */
export function rectangleFramePoints(frame) {
    validateRectangleFrame(frame);
    const rect = /** @type {RectangleFrame} */ (frame);
    const angle = -(rect.rotation % 360) * Math.PI / 180;
    const cosine = Math.cos(angle), sine = Math.sin(angle);
    const direction = rect.reversed ? -1 : 1;
    const ux = cosine * rect.width / 2, uy = sine * rect.width / 2;
    const vx = -sine * rect.height / 2 * direction, vy = cosine * rect.height / 2 * direction;
    const points = [
        { x: rect.x - ux - vx, y: rect.y - uy - vy },
        { x: rect.x + ux - vx, y: rect.y + uy - vy },
        { x: rect.x + ux + vx, y: rect.y + uy + vy },
        { x: rect.x - ux + vx, y: rect.y - uy + vy },
    ];
    validateRectanglePoints(points);
    return points;
}

/**
 * @param {Point[]} points
 * @param {{coordinateTolerance?: number}} [options]
 * @returns {string|null}
 */
function rectanglePointsError(points, { coordinateTolerance = 0 } = {}) {
    if (!Array.isArray(points) || points.length !== 4
        || !points.every(point => point && Number.isFinite(point.x) && Number.isFinite(point.y))) {
        return 'Rectangle bounds require four finite corners.';
    }
    const u = { x: points[1].x - points[0].x, y: points[1].y - points[0].y };
    const v = { x: points[3].x - points[0].x, y: points[3].y - points[0].y };
    const width = Math.hypot(u.x, u.y), height = Math.hypot(v.x, v.y);
    const edgeError = 2 * Math.SQRT2 * coordinateTolerance;
    const cross = u.x * v.y - u.y * v.x;
    if (!Number.isFinite(width + height) || width < 1e-9 || height < 1e-9 || Math.abs(cross) <= 1e-12 * width * height
        || Math.abs(u.x * v.x + u.y * v.y) > 1e-6 * width * height + edgeError * (width + height) + edgeError ** 2
        || Math.hypot(points[2].x - points[1].x - v.x, points[2].y - points[1].y - v.y)
            > 1e-6 * Math.max(width, height) + 2 * edgeError) {
        return 'Rectangle bounds must form a nonempty rectangle.';
    }
    return null;
}

/** @param {Point[]} points @param {{coordinateTolerance?: number}} [options] */
export function pointsFormRectangle(points, options = {}) {
    return rectanglePointsError(points, options) === null;
}

/**
 * @param {Point[]} points
 * @param {{coordinateTolerance?: number}} [options]
 */
export function validateRectanglePoints(points, options = {}) {
    const error = rectanglePointsError(points, options);
    if (error) throw new Error(error);
}

/**
 * @param {Point[]} points
 * @param {{coordinateTolerance?: number}} [options]
 */
export function normalizeRectanglePoints(points, options = {}) {
    validateRectanglePoints(points, options);
    const horizontal = {
        x: ((points[1].x - points[0].x) + (points[2].x - points[3].x)) / 2,
        y: ((points[1].y - points[0].y) + (points[2].y - points[3].y)) / 2,
    };
    const vertical = {
        x: ((points[3].x - points[0].x) + (points[2].x - points[1].x)) / 2,
        y: ((points[3].y - points[0].y) + (points[2].y - points[1].y)) / 2,
    };
    const width = Math.hypot(horizontal.x, horizontal.y);
    const height = Math.hypot(vertical.x, vertical.y);
    const unitX = { x: horizontal.x / width, y: horizontal.y / width };
    const direction = horizontal.x * vertical.y - horizontal.y * vertical.x < 0 ? -1 : 1;
    const unitY = { x: -unitX.y * direction, y: unitX.x * direction };
    const center = points.reduce((result, point) => ({
        x: result.x + point.x / 4, y: result.y + point.y / 4,
    }), { x: 0, y: 0 });
    const halfX = { x: unitX.x * width / 2, y: unitX.y * width / 2 };
    const halfY = { x: unitY.x * height / 2, y: unitY.y * height / 2 };
    return [
        { x: center.x - halfX.x - halfY.x, y: center.y - halfX.y - halfY.y },
        { x: center.x + halfX.x - halfY.x, y: center.y + halfX.y - halfY.y },
        { x: center.x + halfX.x + halfY.x, y: center.y + halfX.y + halfY.y },
        { x: center.x - halfX.x + halfY.x, y: center.y - halfX.y + halfY.y },
    ];
}

/** Fit only rectangular corners, allowing the bounded noise in legacy four-decimal records. */
/** @param {Point[]} points @param {number} [coordinateDigits] */
export function rectangleFrameFromPoints(points, coordinateDigits = 4) {
    const normalized = normalizeRectanglePoints(points, { coordinateTolerance: 0.0001 });
    const horizontal = { x: normalized[1].x - normalized[0].x, y: normalized[1].y - normalized[0].y };
    const vertical = { x: normalized[3].x - normalized[0].x, y: normalized[3].y - normalized[0].y };
    const frame = {
        x: Number(points.reduce((sum, point) => sum + point.x / 4, 0).toFixed(coordinateDigits)),
        y: Number(points.reduce((sum, point) => sum + point.y / 4, 0).toFixed(coordinateDigits)),
        width: round4(Math.hypot(horizontal.x, horizontal.y)),
        height: round4(Math.hypot(vertical.x, vertical.y)),
        rotation: round4(((-Math.atan2(horizontal.y, horizontal.x) * 180 / Math.PI) % 360 + 360) % 360) % 360,
        ...(horizontal.x * vertical.y - horizontal.y * vertical.x < 0 ? { reversed: true } : {}),
    };
    rectangleFramePoints(frame);
    return frame;
}
