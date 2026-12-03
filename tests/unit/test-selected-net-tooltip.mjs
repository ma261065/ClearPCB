import assert from 'node:assert/strict';
import { PcbDocument } from '../../src/core/PcbDocument.js';
import { Track } from '../../src/shapes/track.js';
import { PCB_LAYERS } from '../../src/pcb/modules/layers.js';
import { getNetTooltipElement, updateNetTooltip } from '../../src/pcb/modules/net-tooltip.js';
import { fakeElement, installFakeDom } from './helpers/fake-dom.mjs';

const appended = [];
const document = installFakeDom();
document.createElement = tag => Object.defineProperties(fakeElement(tag), {
    offsetWidth: { value: 80 },
    offsetHeight: { value: 20 },
});
const appendChild = document.body.appendChild.bind(document.body);
document.body.appendChild = element => {
    appended.push(element);
    return appendChild(element);
};
globalThis.window.innerWidth = 1000;
globalThis.window.innerHeight = 800;

const nativeSetTimeout = globalThis.setTimeout;
const nativeClearTimeout = globalThis.clearTimeout;
globalThis.setTimeout = (callback) => {
    callback();
    return 1;
};
globalThis.clearTimeout = () => {};

try {
    const [{ default: PCBApp }, { setPcbSelection }] = await Promise.all([
        import('../../src/ui/PCBApp.js'),
        import('../../src/pcb/modules/selection-registry.js'),
    ]);
    const via = { id: 'via-a', net: 'N1' };
    const app = Object.create(PCBApp.prototype);
    app.pcbDocument = new PcbDocument();
    app.netlist = [];
    app.setPcbStatus = () => {};

    setPcbSelection(app, [{ kind: 'via', object: via }]);
    updateNetTooltip(app, { clientX: 20, clientY: 30 }, { type: 'via', via });

    assert.equal(appended.length, 1, 'selected-object hover creates the net tooltip');
    assert.equal(getNetTooltipElement(app).textContent, 'N1');
    assert.equal(getNetTooltipElement(app).style.display, 'block');
    app.screenToWorld = event => ({ x: event.clientX, y: event.clientY });
    const track = new Track({ net: 'Net0001', points: [
        { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: -10 }, { x: 20, y: -20 },
        { x: 30, y: -10 },
    ] });
    const tooltipAt = (x, y, hoveredTrack = track) => {
        updateNetTooltip(app, { clientX: x, clientY: y }, { type: 'track', track: hoveredTrack });
        return getNetTooltipElement(app).textContent;
    };
    assert.equal(tooltipAt(5, 0), '0\u00b0 - Net0001');
    assert.equal(tooltipAt(15, -5), '45\u00b0 - Net0001', 'Angle follows the hovered segment of a bent track');
    assert.equal(tooltipAt(20, -15), '90\u00b0 - Net0001');
    assert.equal(tooltipAt(25, -15), '-45\u00b0 - Net0001');
    const reversed = new Track({ net: 'Net0001', points: [
        { x: 20, y: -10 }, { x: 10, y: 0 },
    ] });
    assert.equal(tooltipAt(15, -5, reversed), '45\u00b0 - Net0001', 'Drawing direction does not change the angle');
    const reversedFalling = new Track({ net: 'Net0001', points: [
        { x: 30, y: -10 }, { x: 20, y: -20 },
    ] });
    assert.equal(tooltipAt(25, -15, reversedFalling), '-45\u00b0 - Net0001',
        'Falling diagonal stays negative when drawing direction is reversed');
    const reversedVertical = new Track({ net: 'Net0001', points: [
        { x: 20, y: -20 }, { x: 20, y: -10 },
    ] });
    assert.equal(tooltipAt(20, -15, reversedVertical), '90\u00b0 - Net0001',
        'Vertical segments show positive 90 degrees in either drawing direction');
    const noNet = new Track({ points: [{ x: 0, y: 0 }, { x: 10, y: -3 }] });
    assert.equal(tooltipAt(5, -1.5, noNet), '16.7\u00b0 - (no net)');
    const mixed = new Track({ net: 'N2', points: [
        { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: -10 },
    ] });
    mixed.setEdgeAttr('e1', 'layer', 'bottom-copper');
    const bottom = PCB_LAYERS.find(layer => layer.id === 'bottom-copper');
    const visible = bottom.visible;
    try {
        bottom.visible = false;
        assert.equal(tooltipAt(10, -1, mixed), '0\u00b0 - N2',
            'Hidden segments cannot supply the tooltip angle');
    } finally {
        bottom.visible = visible;
    }
    updateNetTooltip(app, { clientX: 20, clientY: 30 }, { type: 'via', via });
    assert.equal(getNetTooltipElement(app).textContent, 'N1', 'Non-track copper still shows only its net');
    console.log('PASS: selected PCB objects still show their net tooltip on hover');
} finally {
    globalThis.setTimeout = nativeSetTimeout;
    globalThis.clearTimeout = nativeClearTimeout;
}
