/** Normalize a committed PCB rotation to hundredths of a degree. @param {number} value */
export function pcbAngle(value) {
    if (!Number.isFinite(value)) return value;
    const degrees = ((value % 360) + 360) % 360;
    const scaled = degrees * 100;
    const tolerance = Number.EPSILON * Math.max(1, Math.abs(scaled)) * 4;
    const rounded = Math.round(scaled + tolerance) % 36000;
    return rounded / 100;
}
