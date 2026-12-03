/** @param {number} value */
export function pcbCoordinate(value) {
    if (!Number.isFinite(value)) return value;
    const scaled = value * 1000;
    const tolerance = Number.EPSILON * Math.max(1, Math.abs(scaled)) * 4;
    const rounded = Math.round(scaled + tolerance) / 1000;
    return rounded === 0 ? 0 : rounded;
}

/** @param {{x:number,y:number}} point */
export function pcbPosition(point) {
    return { x: pcbCoordinate(point.x), y: pcbCoordinate(point.y) };
}

/** @param {number} value */
export function pcbDelta(value) {
    return Math.sign(value) * pcbCoordinate(Math.abs(value));
}

/**
 * @template {{x?:number,y?:number}} T
 * @param {T} value
 * @returns {T}
 */
export function pcbPositionFields(value) {
    const result = { ...value };
    if (typeof value.x === 'number') result.x = pcbCoordinate(value.x);
    if (typeof value.y === 'number') result.y = pcbCoordinate(value.y);
    return result;
}
