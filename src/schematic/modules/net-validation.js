import { findNearbyWirePoint } from './wire-snap.js';
import { VERTEX_EPSILON } from './wire.js';
import { isWireItem as isWireShape, isNetItem as isNetShape } from '../../core/schematic-items.js';
import { collectCoincidentComponentPins, SCHEMATIC_CONNECTION_TOLERANCE } from '../../core/component-pin-connectivity.js';
import { directPinRefs } from '../../core/direct-pin-nets.js';
/** @typedef {import('./schematic-editor-api.js').SchematicEditor} SchematicEditor */
/** @typedef {import('../../shapes/wire.js').Wire} Wire */
/** @typedef {import('../../shapes/net.js').Net} Net */
/** @typedef {{x: number, y: number}} Point */
/** @param {string|null|undefined} name */
function normalizeNetName(name) {
    return String(name || '').trim().toUpperCase();
}

/**
 * @param {SchematicEditor} app
 * @param {Point} point
 * @returns {Wire|null}
 */
function getAttachedWire(app, point) {
    const hit = findNearbyWirePoint(app, point, VERTEX_EPSILON);
    if (!hit || hit.wire?.type !== 'wire') return null;
    return /** @type {Wire} */ (hit.wire);
}

/**
 * @param {SchematicEditor} app
 * @param {Wire} seedWire
 * @returns {Set<Wire>}
 */
function getConnectedWires(app, seedWire) {
    const visited = new Set([seedWire]);
    const queue = [seedWire];

    while (queue.length > 0) {
        const wire = /** @type {Wire} */ (queue.shift());
        for (const pos of wire.nodes.values()) {
            for (const other of app.shapes) {
                if (!isWireShape(other) || visited.has(other)) continue;
                if (other.nodeAt(pos, VERTEX_EPSILON)) {
                    visited.add(other);
                    queue.push(other);
                }
            }
        }
    }

    return visited;
}

/** @param {SchematicEditor} app @param {Wire} wire @param {string} proposedName */
export function validateWireNetEdit(app, wire, proposedName) {
    const connected = getConnectedWires(app, wire);
    const hasNamedContact = collectCoincidentComponentPins(app.components || []).some(group => {
        const refs = directPinRefs(group);
        const named = (app.document?.directPinNets || []).some(entry => entry.pins.every(pin =>
            refs.some(ref => pin.componentId === ref.componentId && pin.pinNumber === ref.pinNumber)));
        return named && [...connected].some(item =>
            [...item.nodes.values()].some(node =>
                Math.hypot(node.x - group.point.x, node.y - group.point.y) < SCHEMATIC_CONNECTION_TOLERANCE)
            || [...item.pinConnections.values()].some(conn => refs.some(pin =>
                pin.componentId === conn.componentId && pin.pinNumber === String(conn.pinNumber))));
    });
    if (!hasNamedContact) return { ok: true };
    for (const shape of app.shapes) {
        if (!isNetShape(shape) || normalizeNetName(shape.net) === normalizeNetName(proposedName)) continue;
        const attached = getAttachedWire(app, { x: shape.x, y: shape.y });
        if (attached && connected.has(attached)) return { ok: false, conflictWith: shape.net };
    }
    return { ok: true };
}

/**
 * Validate whether a Net name can be used at a point.
 * If the point is attached to a wire-network, all existing nets on that
 * connected network must either be absent or have the same net name.
 *
 * @param {SchematicEditor} app
 * @param {{x:number,y:number}} point
 * @param {string} proposedName
 * @param {string|null} [excludeNetId]
 * @returns {{ ok: boolean, attached: boolean, conflictWith?: string }}
 */
export function validateNetNameAtPoint(app, point, proposedName, excludeNetId = null) {
    const attachedWire = getAttachedWire(app, point);
    const connected = attachedWire ? getConnectedWires(app, attachedWire) : new Set();
    const proposed = normalizeNetName(proposedName);
    const existingNames = new Set();
    let attached = !!attachedWire;

    for (const group of collectCoincidentComponentPins(app.components || [])) {
        const refs = directPinRefs(group);
        const atPoint = Math.hypot(group.point.x - point.x, group.point.y - point.y) < SCHEMATIC_CONNECTION_TOLERANCE;
        const onWire = [...connected].some(wire =>
            [...wire.nodes.values()].some(node =>
                Math.hypot(node.x - group.point.x, node.y - group.point.y) < SCHEMATIC_CONNECTION_TOLERANCE)
            || [...wire.pinConnections.values()].some(conn => refs.some(pin =>
                pin.componentId === conn.componentId && pin.pinNumber === String(conn.pinNumber))));
        if (!atPoint && !onWire) continue;
        attached = true;
        for (const entry of app.document?.directPinNets || []) {
            if (entry.pins.every(pin => refs.some(ref =>
                pin.componentId === ref.componentId && pin.pinNumber === ref.pinNumber))) {
                existingNames.add(normalizeNetName(entry.net));
            }
        }
    }

    for (const shape of app.shapes) {
        if (!isNetShape(shape)) continue;
        if (excludeNetId && shape.id === excludeNetId) continue;

        const otherWire = getAttachedWire(app, { x: shape.x, y: shape.y });
        if (!otherWire || !connected.has(otherWire)) continue;

        const nameNorm = normalizeNetName(shape.net);
        if (nameNorm) existingNames.add(nameNorm);
    }

    if (existingNames.size === 0 || (existingNames.size === 1 && existingNames.has(proposed))) {
        return { ok: true, attached };
    }

    return { ok: false, attached, conflictWith: Array.from(existingNames)[0] || '' };
}
