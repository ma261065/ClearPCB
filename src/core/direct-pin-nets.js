import { collectCoincidentComponentPins } from './component-pin-connectivity.js';

/** @typedef {{componentId:string,pinNumber:string}} DirectPinRef */
/** @typedef {{pins:DirectPinRef[],net:string}} DirectPinNet */

/** @param {DirectPinRef[]} pins */
export function directPinKey(pins) {
    return JSON.stringify(pins.map(pin => [pin.componentId, String(pin.pinNumber)])
        .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])));
}

/** @param {ReturnType<typeof collectCoincidentComponentPins>[number]} group */
export function directPinRefs(group) {
    return group.pins.map(({ component, pin }) => ({
        componentId: component.id, pinNumber: String(pin.number),
    }));
}

/** @param {DirectPinNet[]} nets @param {import('../components/Component.js').Component[]} components */
export function connectedDirectPinNets(nets, components) {
    const groups = collectCoincidentComponentPins(components).map(group => new Set(
        directPinRefs(group).map(pin => JSON.stringify([pin.componentId, pin.pinNumber]))));
    return nets.filter(entry => entry.pins.length >= 2 && groups.some(group =>
        entry.pins.every(pin => group.has(JSON.stringify([pin.componentId, pin.pinNumber])))));
}
