import assert from 'node:assert/strict';
import { clickWorld, dragWorld, openSchematic, screenPoint, viewCentre, viewportSettled, waitForPage } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'direct-component-pin-contact-shows-junction-dot',
    async run(page, url) {
        await openSchematic(page, url);
        const setup = await page.evaluate(async centre => {
            const app = window.bootstrap.schematicApp;
            const { Component } = await import('/src/components/Component.js');
            const { BuiltInComponents } = await import('/src/components/BuiltInComponents.js');
            const { mountComponent } = await import('/src/schematic/modules/schematic-view.js');
            const definition = BuiltInComponents.find(component => component.name === 'Resistor');
            const first = new Component(definition, { id: 'pin-join-first', reference: 'R1', ...centre });
            const second = new Component(definition, { id: 'pin-join-second', reference: 'R2', ...centre });
            const target = first.getPinPosition('2');
            const moving = second.getPinPosition('1');
            second.x += target.x - moving.x;
            second.y += target.y - moving.y;
            app.components.push(first, second);
            mountComponent(app, first);
            mountComponent(app, second);
            app.updateSelectableItems();
            app.renderShapes(true);
            return { target, secondId: second.id };
        }, await viewCentre(page));
        await waitForPage(page, () => document.querySelectorAll('.direct-pin-junction-dot').length === 1);
        const result = await page.evaluate(async target => {
            const app = window.bootstrap.schematicApp;
            const dot = document.querySelector('.direct-pin-junction-dot');
            const net = window.bootstrap.project.getNetlist().find(net =>
                net.pins.some(pin => pin.componentId === 'pin-join-first' && pin.pinNumber === '2'));
            return {
                dot: {
                    x: Number(dot.getAttribute('cx')),
                    y: Number(dot.getAttribute('cy')),
                    fill: getComputedStyle(dot).fill,
                    pointerEvents: getComputedStyle(dot).pointerEvents,
                    radiusPx: Number(dot.getAttribute('r')) * app.viewport.scale,
                },
                target,
                pins: net?.pins,
            };
        }, setup.target);
        assert.deepEqual({ x: result.dot.x, y: result.dot.y }, result.target);
        assert.equal(result.dot.fill, 'rgb(0, 204, 102)');
        assert.equal(result.dot.pointerEvents, 'none');
        assert.ok(result.dot.radiusPx >= 2.5);
        assert.deepEqual(result.pins, [
            { componentId: 'pin-join-first', pinNumber: '2' },
            { componentId: 'pin-join-second', pinNumber: '1' },
        ]);
        await clickWorld(page, 'schematic', setup.target.x, setup.target.y, { button: 'right' });
        const junctionDelete = page.locator('#schematicContextMenu').getByText('Delete wire', { exact: true });
        assert.equal(await junctionDelete.getAttribute('aria-disabled'), 'true',
            'a derived direct-pin junction cannot be deleted as a wire');
        await page.keyboard.press('Escape');

        await page.evaluate(id => {
            const app = window.bootstrap.schematicApp;
            const component = app.components.find(item => item.id === id);
            component.x += 2;
            component.invalidate();
            app.renderShapes(true);
        }, setup.secondId);
        assert.equal(await page.locator('.direct-pin-junction-dot').count(), 0);
    },
}, {
    name: 'direct-pin-junction-selection-net-rename-and-split',
    async run(page, url) {
        await openSchematic(page, url);
        const setup = await page.evaluate(async centre => {
            const app = window.bootstrap.schematicApp;
            const { Component } = await import('/src/components/Component.js');
            const { BuiltInComponents } = await import('/src/components/BuiltInComponents.js');
            const { mountComponent } = await import('/src/schematic/modules/schematic-view.js');
            const definition = BuiltInComponents.find(component => component.name === 'Resistor');
            const first = new Component(definition, { id: 'named-first', reference: 'R1', ...centre });
            const second = new Component(definition, { id: 'named-second', reference: 'R2', ...centre });
            const point = first.getPinPosition('2');
            const secondPin = second.getPinPosition('1');
            second.x += point.x - secondPin.x;
            second.y += point.y - secondPin.y;
            app.components.push(first, second);
            mountComponent(app, first);
            mountComponent(app, second);
            app.updateSelectableItems();
            app.selectTool('select');
            app.selection.select(second);
            app.viewport.snapToGrid = false;
            app.viewport.zoomIn();
            app.viewport.zoomIn();
            app.renderShapes(true);
            return { point, second: { x: second.x, y: second.y } };
        }, await viewCentre(page));
        await viewportSettled(page, 'schematic');
        const screen = await screenPoint(page, 'schematic', setup.point.x, setup.point.y);
        await page.mouse.move(screen.x, screen.y);
        await waitForPage(page, () => document.querySelector('.direct-pin-junction-dot')?.getAttribute('opacity') === '0.35');
        await clickWorld(page, 'schematic', setup.point.x, setup.point.y);
        assert.equal(await page.locator('.direct-pin-junction-dot').getAttribute('fill'), '#e94560');
        await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Control+x');
        assert.equal(await page.evaluate(() => window.bootstrap.schematicApp.components.length), 2,
            'A derived dot cannot be moved or cut as an authored shape');
        await page.locator('#prop_net').fill('SIGNAL');
        await page.locator('#prop_net').press('Enter');
        const snapshot = await page.evaluate(() => {
            const project = window.bootstrap.project;
            return { data: project.serialize(), nets: project.getNetlist(),
                pcb: project.synchronizePcbLayout().netlist };
        });
        const signal = snapshot.nets.find(net => net.net === 'SIGNAL');
        assert.deepEqual(signal?.pins, [
            { componentId: 'named-first', pinNumber: '2' },
            { componentId: 'named-second', pinNumber: '1' },
        ]);
        assert.deepEqual(snapshot.pcb, snapshot.nets);
        await page.evaluate(() => window.bootstrap.schematicApp.history.undo());
        assert.equal(await page.evaluate(() => window.bootstrap.project.getNetlist().some(net => net.net === 'SIGNAL')), false);
        await page.evaluate(() => window.bootstrap.schematicApp.history.redo());
        assert.equal(await page.evaluate(() => window.bootstrap.project.getNetlist().some(net => net.net === 'SIGNAL')), true);
        await page.evaluate(async data => window.bootstrap.project.load(data), snapshot.data);
        assert.equal(await page.evaluate(() => window.bootstrap.project.getNetlist().some(net => net.net === 'SIGNAL')), true,
            'The direct-pin name survives project save and load');
        await page.evaluate(() => {
            const app = window.bootstrap.schematicApp;
            app.selectTool('select');
            app.selection.select(app.components.find(component => component.id === 'named-second'));
        });
        await viewportSettled(page, 'schematic');
        await dragWorld(page, 'schematic', setup.second, { x: setup.second.x + 10, y: setup.second.y });
        assert.equal(await page.evaluate(() => window.bootstrap.project.getNetlist().some(net => net.net === 'SIGNAL')), false,
            'Separating the pins removes the direct connection name');
        await page.evaluate(() => window.bootstrap.schematicApp.history.undo());
        assert.equal(await page.evaluate(() => window.bootstrap.project.getNetlist().some(net => net.net === 'SIGNAL')), true,
            'Undo restores the named connection');
        await page.evaluate(() => window.bootstrap.schematicApp.history.redo());
        assert.equal(await page.evaluate(() => window.bootstrap.project.getNetlist().some(net => net.net === 'SIGNAL')), false);
        await page.evaluate(() => {
            const app = window.bootstrap.schematicApp;
            app.selection.select(app.components.find(component => component.id === 'named-second'));
        });
        await dragWorld(page, 'schematic', { x: setup.second.x + 10, y: setup.second.y }, setup.second);
        assert.equal(await page.evaluate(() => window.bootstrap.project.getNetlist().some(net => net.net === 'SIGNAL')), false,
            'Rejoining the pins does not resurrect a removed name');
    },
}, {
    name: 'direct-pin-net-follows-attached-wire-edits',
    async run(page, url) {
        await openSchematic(page, url);
        const point = await page.evaluate(async centre => {
            const app = window.bootstrap.schematicApp;
            const { Component } = await import('/src/components/Component.js');
            const { BuiltInComponents } = await import('/src/components/BuiltInComponents.js');
            const { Wire } = await import('/src/shapes/wire.js');
            const { mountComponent } = await import('/src/schematic/modules/schematic-view.js');
            const definition = BuiltInComponents.find(component => component.name === 'Resistor');
            const first = new Component(definition, { id: 'wire-contact-a', reference: 'R1', ...centre });
            const second = new Component(definition, { id: 'wire-contact-b', reference: 'R2', ...centre });
            const contact = first.getPinPosition('2');
            const secondPin = second.getPinPosition('1');
            second.x += contact.x - secondPin.x;
            second.y += contact.y - secondPin.y;
            app.components.push(first, second);
            mountComponent(app, first);
            mountComponent(app, second);
            const wire = new Wire({ id: 'contact-wire', net: 'OLD',
                points: [contact, { x: contact.x, y: contact.y + 10 }] });
            wire.pinConnections.set([...wire.nodes.keys()][0], { componentId: first.id, pinNumber: '2' });
            app.addShape(wire);
            app.updateSelectableItems();
            app.selectTool('select');
            app.renderShapes(true);
            return contact;
        }, await viewCentre(page));
        await viewportSettled(page, 'schematic');
        await clickWorld(page, 'schematic', point.x, point.y);
        await page.locator('#prop_net').fill('NEW');
        await page.locator('#prop_net').press('Enter');
        const state = () => page.evaluate(() => ({
            wire: window.bootstrap.schematicApp.shapes.find(shape => shape.id === 'contact-wire').net,
            net: window.bootstrap.project.getNetlist().find(net =>
                net.pins.some(pin => pin.componentId === 'wire-contact-a' && pin.pinNumber === '2')).net,
        }));
        assert.deepEqual(await state(), { wire: 'NEW', net: 'NEW' });
        await page.evaluate(() => window.bootstrap.schematicApp.history.undo());
        assert.deepEqual(await state(), { wire: 'OLD', net: 'OLD' });
        await page.evaluate(() => window.bootstrap.schematicApp.history.redo());
        assert.deepEqual(await state(), { wire: 'NEW', net: 'NEW' });
        await page.evaluate(async () => {
            const app = window.bootstrap.schematicApp;
            const { ModifyPropertyCommand } = await import('/src/schematic/modules/commands.js');
            const wire = app.shapes.find(shape => shape.id === 'contact-wire');
            app.history.execute(new ModifyPropertyCommand(app, [wire], 'net', 'EDITED'));
        });
        assert.deepEqual(await state(), { wire: 'EDITED', net: 'EDITED' });
        await page.evaluate(() => window.bootstrap.schematicApp.history.undo());
        assert.deepEqual(await state(), { wire: 'NEW', net: 'NEW' });
        await page.evaluate(() => window.bootstrap.schematicApp.history.redo());
        assert.deepEqual(await state(), { wire: 'EDITED', net: 'EDITED' });
    },
}, {
    name: 'wire-connection-dots-follow-wire-hover-and-selection',
    async run(page, url) {
        await openSchematic(page, url);
        const setup = await page.evaluate(async centre => {
            const app = window.bootstrap.schematicApp;
            const { Component } = await import('/src/components/Component.js');
            const { BuiltInComponents } = await import('/src/components/BuiltInComponents.js');
            const { Wire } = await import('/src/shapes/wire.js');
            const { mountComponent } = await import('/src/schematic/modules/schematic-view.js');
            const component = new Component(BuiltInComponents[0], { ...centre, reference: 'R1' });
            app.components.push(component);
            mountComponent(app, component);
            app.updateSelectableItems();
            const pin = component.getPinPosition('1');
            const wire = new Wire({ points: [pin, { x: pin.x - 15, y: pin.y }] });
            wire.pinConnections.set([...wire.nodes.keys()][0], { componentId: component.id, pinNumber: '1' });
            app.addShape(wire);
            app.selectTool('select');
            app.renderShapes(true);
            return { id: wire.id, point: { x: pin.x - 7, y: pin.y } };
        }, await viewCentre(page));
        await viewportSettled(page, 'schematic');
        const point = await screenPoint(page, 'schematic', setup.point.x, setup.point.y);
        await page.mouse.move(point.x, point.y);
        await waitForPage(page, id => window.bootstrap.schematicApp.selection.hovered === id, setup.id);
        assert.equal(await page.locator('.pin-connection-dot').getAttribute('fill'), 'var(--sch-selection, #3399ff)');
        assert.equal(await page.locator('.pin-connection-dot').getAttribute('opacity'), '0.35');
        await page.mouse.click(point.x, point.y);
        await waitForPage(page, id => window.bootstrap.schematicApp.selection.isSelected(id), setup.id);
        assert.equal(await page.locator('.pin-connection-dot').getAttribute('fill'), '#e94560');
        assert.equal(await page.locator('.pin-connection-dot').getAttribute('opacity'), null);
    },
}, {
    name: 'replacing-direct-pin-contact-preserves-unrelated-wire-nets',
    async run(page, url) {
        await openSchematic(page, url);
        const setup = await page.evaluate(async centre => {
            const app = window.bootstrap.schematicApp;
            const { Component } = await import('/src/components/Component.js');
            const { BuiltInComponents } = await import('/src/components/BuiltInComponents.js');
            const { Wire } = await import('/src/shapes/wire.js');
            const { mountComponent } = await import('/src/schematic/modules/schematic-view.js');
            const definition = BuiltInComponents.find(component => component.name === 'Resistor');
            const first = new Component(definition, { id: 'net-first', reference: 'R1', ...centre });
            const second = new Component(definition, { id: 'net-second', reference: 'R2', ...centre });
            const target = first.getPinPosition('2');
            const moving = second.getPinPosition('1');
            second.x += target.x - moving.x;
            second.y += target.y - moving.y;
            app.components.push(first, second);
            mountComponent(app, first);
            mountComponent(app, second);
            app.updateSelectableItems();
            const pin = first.getPinPosition('1');
            const wire = new Wire({ net: 'IMPORTED_SIGNAL',
                points: [pin, { x: pin.x - 10, y: pin.y }] });
            wire.pinConnections.set([...wire.nodes.keys()][0], { componentId: first.id, pinNumber: '1' });
            app.addShape(wire);
            app.selectTool('select');
            app.selection.select(second);
            app.viewport.snapToGrid = false;
            app.viewport.zoomIn();
            app.viewport.zoomIn();
            app.renderShapes(true);
            return { id: second.id, wireId: wire.id, from: { x: second.x, y: second.y } };
        }, await viewCentre(page));
        await viewportSettled(page, 'schematic');
        await dragWorld(page, 'schematic', setup.from, { x: setup.from.x + 10, y: setup.from.y });
        const pins = await page.evaluate(({ id, wireId }) => {
            const app = window.bootstrap.schematicApp;
            const first = app.components.find(component => component.id === 'net-first');
            const second = app.components.find(component => component.id === id);
            return { start: first.getPinPosition('2'), end: second.getPinPosition('1'),
                wireNet: app.shapes.find(shape => shape.id === wireId).net };
        }, setup);
        assert.ok(Math.hypot(pins.end.x - pins.start.x, pins.end.y - pins.start.y) > 5);
        assert.equal(pins.wireNet, 'IMPORTED_SIGNAL', 'Moving a component does not rename other wires');
        await page.evaluate(() => window.bootstrap.schematicApp.selectTool('wire'));
        await clickWorld(page, 'schematic', pins.start.x, pins.start.y);
        await clickWorld(page, 'schematic', pins.end.x, pins.end.y);
        const result = await page.evaluate(wireId => {
            const app = window.bootstrap.schematicApp;
            return { wireNet: app.shapes.find(shape => shape.id === wireId).net,
                joined: window.bootstrap.project.getNetlist().some(net =>
                    net.pins.some(pin => pin.componentId === 'net-first' && pin.pinNumber === '2')
                    && net.pins.some(pin => pin.componentId === 'net-second' && pin.pinNumber === '1')) };
        }, setup.wireId);
        assert.equal(result.wireNet, 'IMPORTED_SIGNAL', 'Drawing a wire does not rename other wires');
        assert.equal(result.joined, true, 'The replacement wire reconnects the original pins');
    },
}];
