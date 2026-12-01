import assert from 'node:assert/strict';
import { Component } from '../../src/components/Component.js';
import { Net } from '../../src/shapes/net.js';
import { Wire } from '../../src/shapes/wire.js';
import { ProjectDocument } from '../../src/core/ProjectDocument.js';
import { extractNetlist, SCHEMATIC_CONNECTION_TOLERANCE } from '../../src/core/netlist.js';
import { collectDirectPinLabelContacts } from '../../src/core/component-pin-connectivity.js';
import { BuiltInComponents } from '../../src/components/BuiltInComponents.js';
import { defaultPcbStackup } from '../../src/core/project-format.js';
import { validateNetNameAtPoint, validateWireNetEdit } from '../../src/schematic/modules/net-validation.js';
import { refreshWireConnections } from '../../src/schematic/modules/wire-reconcile.js';

const definition = BuiltInComponents.find(component => component.name === 'Resistor');
const pinsFor = (state, name) => extractNetlist(state).find(entry => entry.net === name)?.pins;

for (const rotation of [0, 37, 90, 180, 270]) {
    for (const mirror of [false, true]) {
        const component = new Component(definition, { id: 'R1', x: 20, y: -30, reference: 'R1', rotation, mirror });
        const point = component.getPinPosition('1');
        const label = new Net({ ...point, net: 'Gnd' });
        const state = { components: [component], shapes: [label] };
        const before = [component.toJSON(), label.toJSON()];
        assert.equal(collectDirectPinLabelContacts(state.components, state.shapes).length, 1,
            'Direct label-to-pin geometry also drives the junction-dot query');
        assert.deepEqual(pinsFor(state, 'Gnd'), [{ componentId: component.id, pinNumber: '1' }]);
        assert.equal(extractNetlist(state).some(net => net.net === 'R1.1'), false,
            'Named pin must not also receive the default single-pin name');
        assert.deepEqual(pinsFor(state, 'R1.2'), [{ componentId: component.id, pinNumber: '2' }]);
        assert.deepEqual([component.toJSON(), label.toJSON()], before, 'Netlist query does not mutate authored state');
        label.net = 'Ground';
        assert.equal(pinsFor(state, 'Gnd'), undefined);
        assert.deepEqual(pinsFor(state, 'Ground'), [{ componentId: component.id, pinNumber: '1' }],
            'Direct label renames are reflected without cached netlist state');
        label.x += SCHEMATIC_CONNECTION_TOLERANCE + 0.01;
        assert.equal(collectDirectPinLabelContacts(state.components, state.shapes).length, 0);
        assert.equal(pinsFor(state, 'Ground'), undefined, 'Nearby disconnected label is not a pin net');
        assert.deepEqual(pinsFor(state, 'R1.1'), [{ componentId: component.id, pinNumber: '1' }]);
        label.x -= 0.02;
        assert.ok(pinsFor(state, 'Ground'), 'Matching uses the same tolerance as pin-to-wire attachment');
    }
}

{
    const first = new Component(definition, { id: 'first', x: 0, y: 0, reference: 'R1' });
    const second = new Component(definition, { id: 'second', x: 20, y: 0, reference: 'R2' });
    const labels = [first, second].map(component => new Net({ ...component.getPinPosition('1'), net: 'Gnd' }));
    const state = { components: [first, second], shapes: labels };
    assert.deepEqual(pinsFor(state, 'Gnd').sort((a, b) => a.componentId.localeCompare(b.componentId)), [
        { componentId: 'first', pinNumber: '1' }, { componentId: 'second', pinNumber: '1' },
    ], 'Same-named direct labels form one net across components');
    state.shapes.push(new Net({ ...first.getPinPosition('1'), net: 'Gnd' }));
    assert.equal(pinsFor(state, 'Gnd').length, 2, 'Duplicate labels do not duplicate pins');
    state.shapes.push(new Net({ x: 100, y: 100, net: 'Floating' }));
    assert.equal(pinsFor(state, 'Floating'), undefined, 'Floating labels do not invent physical nets');
}

for (const attachment of ['component', 'label']) {
    const first = new Component(definition, { id: 'first', x: 0, y: 0, reference: 'R1' });
    const second = new Component(definition, { id: 'second', x: 20, y: 0, reference: 'R2' });
    const a = first.getPinPosition('1'), b = second.getPinPosition('1');
    const label = new Net({ ...a, net: 'Gnd' });
    const wire = new Wire({ net: 'Net0001', points: [a, b] });
    const [start, end] = [...wire.nodes.keys()];
    wire.pinConnections.set(start, { componentId: attachment === 'label' ? label.id : first.id,
        pinNumber: attachment === 'label' ? 'conn' : '1' });
    wire.pinConnections.set(end, { componentId: second.id, pinNumber: '1' });
    const state = { components: [first, second], shapes: [wire, label] };
    const before = wire.captureState();
    assert.deepEqual(pinsFor(state, 'Gnd').sort((a, b) => a.componentId.localeCompare(b.componentId)), [
        { componentId: first.id, pinNumber: '1' }, { componentId: second.id, pinNumber: '1' },
    ], 'Direct pin label names the whole connected wire net and exports only physical pins');
    assert.equal(pinsFor(state, 'Net0001'), undefined);
    assert.deepEqual(wire.captureState(), before, 'Export resolves names without rewriting wire geometry or attachments');
    const conflict = new Net({ ...b, net: 'Vcc' });
    state.shapes.push(conflict);
    assert.throws(() => extractNetlist(state), /Conflicting Net labels.*(?:Gnd.*Vcc|Vcc.*Gnd)/,
        'Incompatible labels do not silently select a net or assign the pin to both');
}

{
    const component = new Component(definition, { id: 'resistor', x: 0, y: 0, reference: 'R1' });
    const label = new Net({ ...component.getPinPosition('1'), net: 'Gnd' });
    const project = new ProjectDocument();
    project.schematicDocument.components.push(component);
    project.schematicDocument.shapes.push(label);
    const original = project.getNetlist();
    assert.deepEqual(project.resolvePcbLayout().netlist, original, 'PCB layout gets the same named-pin netlist');
    const copy = new ProjectDocument();
    await copy.load({ ...project.serialize(), pcb: { stackup: defaultPcbStackup(),
        design: project.pcbDocument.designSettings.serialize() } });
    assert.deepEqual(copy.getNetlist(), original, 'Save/open retains direct pin connectivity without a view');
    assert.deepEqual(copy.synchronizePcbLayout().netlist, original);
    copy.schematicDocument.shapes.length = 0;
    assert.equal(copy.getNetlist().some(net => net.net === 'Gnd'), false,
        'Removing the label restores the default pin net');
}

{
    const first = new Component(definition, { id: 'joined-a', x: 0, y: 0, reference: 'R1' });
    const second = new Component(definition, { id: 'joined-b', x: 0, y: 0, reference: 'R2' });
    const point = first.getPinPosition('2');
    const pin = second.getPinPosition('1');
    second.x += point.x - pin.x;
    second.y += point.y - pin.y;
    const remote = new Component(definition, { id: 'remote', x: 100, y: 0, reference: 'R3' });
    const remotePin = remote.getPinPosition('1');
    const attached = new Wire({ net: 'OLD', points: [point, { x: point.x, y: point.y + 10 }] });
    attached.pinConnections.set([...attached.nodes.keys()][0], { componentId: first.id, pinNumber: '2' });
    const unrelated = new Wire({ net: 'OLD', points: [remotePin, { x: remotePin.x, y: remotePin.y + 10 }] });
    unrelated.pinConnections.set([...unrelated.nodes.keys()][0], { componentId: remote.id, pinNumber: '1' });
    const state = { components: [first, second, remote], shapes: [attached, unrelated],
        directPinNets: [{ pins: [{ componentId: first.id, pinNumber: '2' },
            { componentId: second.id, pinNumber: '1' }], net: 'NEW' }] };
    assert.deepEqual(pinsFor(state, 'NEW').map(pin => pin.componentId).sort(), ['joined-a', 'joined-b']);
    assert.deepEqual(pinsFor(state, 'OLD'), [{ componentId: 'remote', pinNumber: '1' }],
        'Renaming a direct contact must not rename another wire just because it had the same old name');
    const app = { components: state.components, shapes: state.shapes,
        document: { directPinNets: state.directPinNets }, updatePropertiesPanel() {} };
    assert.equal(validateNetNameAtPoint(app, point, 'NEW').ok, true);
    assert.equal(validateNetNameAtPoint(app, point, 'LABEL').ok, false,
        'A different label cannot be placed on a named direct contact');
    assert.equal(validateNetNameAtPoint(app, { x: point.x, y: point.y + 10 }, 'LABEL').ok, false,
        'A different label cannot be placed at the far end of an attached wire');
    refreshWireConnections(app, attached);
    assert.equal(attached.net, 'NEW', 'A wire attached to a named contact inherits its name');
    assert.equal(unrelated.net, 'OLD');
    const label = new Net({ x: point.x, y: point.y + 10, net: 'LABEL' });
    state.shapes.push(label);
    assert.equal(validateWireNetEdit(app, attached, 'LABEL').ok, true);
    assert.equal(validateWireNetEdit(app, attached, 'OTHER').ok, false,
        'Editing the attached wire cannot conflict with a far-end label');
    assert.throws(() => extractNetlist(state), /Conflicting Net labels/,
        'A conflicting label at the far end of an attached wire is rejected');
    state.shapes.pop();
    state.shapes.push(new Net({ ...point, net: 'LABEL' }));
    assert.throws(() => extractNetlist(state), /Conflicting Net labels/,
        'A conflicting label directly on the contact is rejected');
    state.shapes.pop();
    state.shapes.push(new Net({ ...point, net: 'new' }));
    assert.deepEqual(pinsFor(state, 'new').map(pin => pin.componentId).sort(), ['joined-a', 'joined-b'],
        'Label validation and netlist extraction agree when names differ only by case');
}

console.log('PASS direct pin NetLabels, pose/mirror/tolerance, shared names, wired labels, model isolation and PCB round trip');
