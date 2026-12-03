/**
 * Arc-edge geometry — shared helpers for PolylineGraph edges that curve.
 *
 * A graph edge `a → b` carries an optional signed `bulge` per-edge attribute
 * (DXF-style ratio, see core/geometry.js `bulgeRatio`/`bulgePointFromRatio`):
 *   - `bulge === 0`  → straight segment
 *   - `bulge !== 0`  → circular arc; sign selects the side, magnitude the
 *                      curvature (clamped to a semicircle, |bulge| ≤ 1).
 *
 * This lets one Polyline hold a mix of straight and curved segments — the
 * data model behind "a polygon with some segments as arcs". It is pure
 * geometry (no DOM, no shape classes) so it is reusable by the PCB editor's
 * future drawing tools as well as the schematic shapes.
 */

import { bulgePointFromRatio, distanceToSegment } from '../core/geometry.js';

/** @typedef {{x:number,y:number}} Point */
/** @typedef {{cx:number,cy:number,radius:number,startAngle:number,endAngle:number,sweep:0|1,largeArc:0|1,bulgePoint:Point}} ArcEdgeGeometry */

/** Below this magnitude a bulge is treated as a straight segment. */
export const BULGE_EPS = 1e-4;

const TWO_PI = Math.PI * 2;
/** @param {number} a */
const mod2pi = (a) => ((a % TWO_PI) + TWO_PI) % TWO_PI;

/**
 * Resolve the circular-arc geometry for an edge `a → b` with a signed bulge.
 * Returns null when the edge is straight or degenerate.
 * @param {Point} a
 * @param {Point} b
 * @param {number} bulge
 * @returns {ArcEdgeGeometry|null}
 */
export function arcFromBulge(a, b, bulge) {
    if (!a || !b || !Number.isFinite(bulge) || Math.abs(bulge) < BULGE_EPS) return null;
    const dx = b.x - a.x, dy = b.y - a.y;
    const chord = Math.hypot(dx, dy);
    if (!Number.isFinite(chord) || chord < 2e-12) return null;
    const ratio = Math.max(-1, Math.min(1, bulge));
    const offset = chord * (ratio * ratio - 1) / (4 * ratio);
    const normalX = -dy / chord, normalY = dx / chord;
    const cx = a.x + dx / 2 + normalX * offset;
    const cy = a.y + dy / 2 + normalY * offset;
    const radius = chord * (1 + ratio * ratio) / (4 * Math.abs(ratio));
    const startAngle = Math.atan2(-dy / 2 - normalY * offset, -dx / 2 - normalX * offset);
    const endAngle = Math.atan2(dy / 2 - normalY * offset, dx / 2 - normalX * offset);
    const bp = bulgePointFromRatio(a, b, ratio);
    const sweep = ratio > 0 ? 0 : 1;
    // Bulge ratio is clamped to ±1 (≤ semicircle), so the large-arc flag is
    // always 0.
    return { cx, cy, radius, startAngle, endAngle, sweep, largeArc: 0, bulgePoint: bp };
}

/**
 * Whether a polar angle (about the arc centre) lies on the drawn arc.
 * Mirrors Arc._isAngleInRange.
 * @param {ArcEdgeGeometry} arc
 * @param {number} angle
 */
function angleInArc(arc, angle) {
    angle = mod2pi(angle);
    if (arc.sweep === 1) {
        const span = mod2pi(arc.endAngle - arc.startAngle);
        return mod2pi(angle - arc.startAngle) <= span;
    }
    const span = mod2pi(arc.startAngle - arc.endAngle);
    return mod2pi(arc.startAngle - angle) <= span;
}

/**
 * Full SVG path data for one edge (starts with its own `M`).
 * @param {Point} a
 * @param {Point} b
 * @param {number} bulge
 * @returns {string}
 */
export function arcEdgePathD(a, b, bulge) {
    const arc = arcFromBulge(a, b, bulge);
    if (!arc) return `M ${a.x} ${a.y} L ${b.x} ${b.y}`;
    return `M ${a.x} ${a.y} A ${arc.radius} ${arc.radius} 0 ${arc.largeArc} ${arc.sweep} ${b.x} ${b.y}`;
}

/**
 * The path command to append to `b` assuming the current point is already `a`
 * (for chaining edges into one continuous outline path). Returns an `L` for
 * straight edges, an `A` for arcs.
 * @param {Point} a
 * @param {Point} b
 * @param {number} bulge
 * @returns {string}
 */
export function arcEdgeContinuation(a, b, bulge) {
    const arc = arcFromBulge(a, b, bulge);
    if (!arc) return `L ${b.x} ${b.y}`;
    return `A ${arc.radius} ${arc.radius} 0 ${arc.largeArc} ${arc.sweep} ${b.x} ${b.y}`;
}

/**
 * Shortest distance from a point to an edge (segment or arc).
 * @param {Point} point
 * @param {Point} a
 * @param {Point} b
 * @param {number} bulge
 * @returns {number}
 */
export function distanceToArcEdge(point, a, b, bulge) {
    const arc = arcFromBulge(a, b, bulge);
    if (!arc) return distanceToSegment(point, a, b);
    const d = Math.hypot(point.x - arc.cx, point.y - arc.cy);
    const ang = Math.atan2(point.y - arc.cy, point.x - arc.cx);
    if (angleInArc(arc, ang)) return Math.abs(d - arc.radius);
    return Math.min(
        Math.hypot(point.x - a.x, point.y - a.y),
        Math.hypot(point.x - b.x, point.y - b.y),
    );
}

/**
 * @param {Point} point
 * @param {Point} start
 * @param {Point} end
 * @param {number} bulge
 * @returns {Point}
 */
export function closestPointOnArcEdge(point, start, end, bulge) {
    const arc = arcFromBulge(start, end, bulge);
    if (arc) {
        const angle = Math.atan2(point.y - arc.cy, point.x - arc.cx);
        if (angleInArc(arc, angle)) return { x: arc.cx + arc.radius * Math.cos(angle), y: arc.cy + arc.radius * Math.sin(angle) };
        return Math.hypot(point.x - start.x, point.y - start.y) < Math.hypot(point.x - end.x, point.y - end.y) ? { ...start } : { ...end };
    }
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    const fraction = lengthSquared ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared)) : 0;
    return { x: start.x + dx * fraction, y: start.y + dy * fraction };
}

/**
 * Sample points along an edge for fill/halo/bounds approximation. Excludes the
 * start point `a`; the final sample is the end point `b`. Straight edges return
 * just `[b]`.
 * @param {Point} a
 * @param {Point} b
 * @param {number} bulge
 * @param {number} [segments] Target subdivisions for a full circle.
 * @returns {Point[]}
 */
export function sampleArcEdge(a, b, bulge, segments = 32) {
    const arc = arcFromBulge(a, b, bulge);
    if (!arc) return [{ x: b.x, y: b.y }];
    let span, dir;
    if (arc.sweep === 1) { span = mod2pi(arc.endAngle - arc.startAngle); dir = 1; }
    else { span = mod2pi(arc.startAngle - arc.endAngle); dir = -1; }
    const n = Math.max(2, Math.ceil((segments * span) / TWO_PI - 1e-10));
    /** @type {Point[]} */
    const pts = [];
    for (let i = 1; i <= n; i++) {
        if (i === n) {
            pts.push({ ...b });
            continue;
        }
        const ang = arc.startAngle + dir * (span * (i / n));
        pts.push({ x: arc.cx + arc.radius * Math.cos(ang), y: arc.cy + arc.radius * Math.sin(ang) });
    }
    return pts;
}

/**
 * Axis-aligned bounds of an edge (segment or arc), including the arc bulge.
 * @param {Point} a
 * @param {Point} b
 * @param {number} bulge
 * @returns {{minX:number,minY:number,maxX:number,maxY:number}}
 */
export function arcEdgeBounds(a, b, bulge) {
    let minX = Math.min(a.x, b.x), maxX = Math.max(a.x, b.x);
    let minY = Math.min(a.y, b.y), maxY = Math.max(a.y, b.y);
    const arc = arcFromBulge(a, b, bulge);
    if (arc) {
        // Cardinal extrema of the circle that fall on the drawn arc.
        for (const ang of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
            if (!angleInArc(arc, ang)) continue;
            const px = arc.cx + arc.radius * Math.cos(ang);
            const py = arc.cy + arc.radius * Math.sin(ang);
            if (px < minX) minX = px; if (px > maxX) maxX = px;
            if (py < minY) minY = py; if (py > maxY) maxY = py;
        }
    }
    return { minX, minY, maxX, maxY };
}
