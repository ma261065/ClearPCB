import { Wire, bumpNetNameCounter } from '../../shapes/wire.js';
import { directPinKey, directPinRefs } from '../../core/direct-pin-nets.js';
import { extractNetlist } from '../../core/netlist.js';
import { SCHEMATIC_CONNECTION_TOLERANCE } from '../../core/component-pin-connectivity.js';
import { isWireItem } from '../../core/schematic-items.js';

/** @typedef {import('./schematic-editor-api.js').SchematicEditor} SchematicEditor */
/** @typedef {ReturnType<import('../../core/component-pin-connectivity.js').collectCoincidentComponentPins>[number]} PinGroup */

export class DirectPinJunction extends Wire {
    /** @param {PinGroup} group @param {string} net */
    constructor(group, net) {
        const pins = directPinRefs(group);
        super({ id: `direct-pin:${directPinKey(pins)}`, net, wireLabel: '@direct-pin' });
        this.pins = pins;
        this.point = group.point;
    }

    /** @override */
    getPropertyDescriptors() { return []; }
    /** @override */
    getAnchors() { return []; }
    /** @override */
    hitTestAnchor() { return null; }
    /** @override */
    getBounds() {
        return { minX: this.point.x, minY: this.point.y, maxX: this.point.x, maxY: this.point.y };
    }
    getHitBounds() {
        return { minX: this.point.x - 0.4, minY: this.point.y - 0.4,
            maxX: this.point.x + 0.4, maxY: this.point.y + 0.4 };
    }
    /** @override @param {{x:number,y:number}} point @param {number} [tolerance] */
    hitTest(point, tolerance = 0) {
        return Math.hypot(point.x - this.point.x, point.y - this.point.y) <= Math.max(tolerance, 0.4);
    }
}

/** @type {WeakMap<SchematicEditor, Map<string, DirectPinJunction>>} */
const junctions = new WeakMap();

/** @param {SchematicEditor} app @param {PinGroup[]} groups */
export function updateDirectPinJunctions(app, groups) {
    if (!app.selection || !app.document) return;
    const previous = junctions.get(app) || new Map();
    const next = new Map();
    for (const group of groups) {
        if (group.pins.filter(({ pin }) => !pin.hidden).length < 2) continue;
        const pins = directPinRefs(group);
        const key = directPinKey(pins);
        const entry = app.document.directPinNets.find(item =>
            item.pins.every(pin => pins.some(other =>
                pin.componentId === other.componentId && pin.pinNumber === other.pinNumber)));
        const label = app.shapes.find(shape => shape.type === 'net'
            && Math.hypot(shape.x - group.point.x, shape.y - group.point.y) < SCHEMATIC_CONNECTION_TOLERANCE);
        const wire = app.shapes.find(shape => shape.type === 'wire'
            && [...shape.pinConnections.values()].some(conn => pins.some(pin =>
                pin.componentId === conn.componentId && pin.pinNumber === String(conn.pinNumber))));
        const net = entry?.net || (label?.type === 'net' ? label.net : null)
            || (wire?.type === 'wire' ? wire.net : null)
            || `${group.pins[0].component.reference || 'U?'}.${group.pins[0].pin.number}`;
        const junction = previous.get(key) || new DirectPinJunction(group, net);
        junction.point = group.point;
        junction.net = net;
        next.set(key, junction);
    }
    const changed = previous.size !== next.size || [...previous.keys()].some(key => !next.has(key));
    junctions.set(app, next);
    if (!changed) return;
    for (const [key, junction] of previous) {
        if (!next.has(key)) app.selection.deselect(junction);
    }
    app.selection.setShapes([...app.components, ...app.shapes, ...next.values()]);
}

/** @param {SchematicEditor} app */
export function directPinJunctions(app) {
    return [...(junctions.get(app)?.values() || [])];
}

/** @param {SchematicEditor} app @param {DirectPinJunction} junction @param {string} net */
export function renameDirectPinJunction(app, junction, net) {
    const name = net.trim();
    if (!name || name === junction.net || !app.document) {
        app.updatePropertiesPanel(app.selection.getSelection());
        return;
    }
    const before = structuredClone(app.document.directPinNets);
    const currentPins = new Set(junction.pins.map(pin => JSON.stringify([pin.componentId, pin.pinNumber])));
    const after = before.filter(entry => !entry.pins.every(pin =>
        currentPins.has(JSON.stringify([pin.componentId, pin.pinNumber]))));
    after.push({ pins: structuredClone(junction.pins), net: name });
    try {
        extractNetlist({ components: app.components, shapes: app.shapes, directPinNets: after });
    } catch (error) {
        if (!(error instanceof Error) || !error.message.startsWith('Conflicting ')) throw error;
        app.alert(error.message, { title: 'Net Conflict' });
        app.updatePropertiesPanel(app.selection.getSelection());
        return;
    }
    const wires = app.shapes.filter(isWireItem).filter(shape => (
        [...shape.pinConnections.values()].some(conn => junction.pins.some(pin =>
            pin.componentId === conn.componentId && pin.pinNumber === String(conn.pinNumber)))
        || [...shape.nodes.values()].some(node =>
            Math.hypot(node.x - junction.point.x, node.y - junction.point.y) < SCHEMATIC_CONNECTION_TOLERANCE)));
    const wireNets = wires.map(wire => wire.net);
    const document = app.document;
    const apply = /** @param {typeof before} value @param {boolean} renamed */ (value, renamed) => {
        document.directPinNets = structuredClone(value);
        for (const entry of value) bumpNetNameCounter(entry.net);
        wires.forEach((wire, index) => {
            wire.net = renamed ? name : wireNets[index];
            bumpNetNameCounter(wire.net);
            wire.invalidate();
        });
        app.fileManager.setDirty(true);
        app.renderShapes(true);
        app.updatePropertiesPanel(app.selection.getSelection());
    };
    const command = {
        description: 'Rename direct pin net',
        lockTargets: () => [],
        execute: () => apply(after, true),
        undo: () => apply(before, false),
    };
    app.history.execute(command);
}

/** @param {SchematicEditor} app @param {{x:number,y:number}} point */
export function directPinJunctionAt(app, point) {
    const tolerance = 6 / (app.viewport?.scale || 1);
    return directPinJunctions(app).find(junction => junction.hitTest(point, tolerance)) || null;
}
