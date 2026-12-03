import assert from 'node:assert/strict';
import { openPcb } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'via-design-fields-reject-drills-without-enough-copper-ring',
    async run(page, url) {
        await openPcb(page, url);
        await page.locator('#ribbonPCB [data-tab="pcb-design"]').click();
        await page.evaluate(() => {
            const app = window.bootstrap.pcbApp;
            app.designSettings.update({ viaDiameter: 0.6, viaDrill: 0.3, units: 'mm' });
            app.refreshPcbRibbon();
        });
        const drill = page.locator('#pcbViaDrill'), diameter = page.locator('#pcbViaDiameter');
        await drill.fill('0.7');
        assert.match(await drill.evaluate(input => input.validationMessage), /at least 0.800 mm/);
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.getRoutingParams().viaDrill), 0.3);
        await diameter.fill('0.3');
        assert.match(await diameter.evaluate(input => input.validationMessage), /at least 0.400 mm/);
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.getRoutingParams().viaDiameter), 0.6);
        await diameter.fill('0.8');
        assert.equal(await diameter.evaluate(input => input.validationMessage), '');
        assert.equal(await diameter.inputValue(), '0.8', 'Valid typing is not interrupted by a ribbon refresh');
        await drill.fill('0.7');
        assert.equal(await drill.evaluate(input => input.validationMessage), '');
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.getRoutingParams().viaDrill), 0.7);
        const generated = await page.evaluate(async () => {
            const { tracksFromAutorouterResult } = await import('/src/pcb/modules/autorouter-adapter.js');
            const { runDRC } = await import('/src/pcb/modules/drc.js');
            const rules = window.bootstrap.pcbApp.getRoutingParams();
            const result = tracksFromAutorouterResult({ tracks: [], vias: [{ x: 5, y: -5, net: 'N' }] }, rules);
            return { diameter: result.vias[0].diameter, drill: result.vias[0].drill,
                violations: runDRC({ placements: new Map(), tracks: [], vias: result.vias,
                    boardShapes: [], texts: new Map() }, rules).violations };
        });
        assert.deepEqual(generated, { diameter: 0.8, drill: 0.7, violations: [] });
        await page.locator('#pcbRouteUnits').selectOption('inch');
        await drill.fill(String(0.75 / 25.4));
        assert.match(await drill.evaluate(input => input.validationMessage), /at least 0.850 mm/);
        assert.equal(await page.evaluate(() => window.bootstrap.pcbApp.getRoutingParams().viaDrill), 0.7);
        await drill.fill(String(0.7 / 25.4));
        assert.equal(await drill.evaluate(input => input.validity.customError), false,
            'Exact unit conversion clears the Via dimension validation error');
    },
}, {
    name: 'pcb-pad-via-position-properties-move-connected-tracks',
    async run(page, url) {
        await openPcb(page, url);
        for (const kind of ['pad', 'via']) {
            await page.evaluate(async kind => {
                const app = window.bootstrap.pcbApp;
                const { Pad } = await import('/src/shapes/pad.js');
                const { Via } = await import('/src/shapes/via.js');
                const { Track } = await import('/src/shapes/track.js');
                const { setPcbSelection } = await import('/src/pcb/modules/selection-registry.js');
                const { showPcbSelectionProperties } = await import('/src/pcb/modules/selection-interaction.js');
                const terminal = kind === 'pad'
                    ? new Pad({ id: 'position-pad', x: 8, y: -9, net: 'N' })
                    : new Via({ id: 'position-via', x: 8, y: -9, net: 'N' });
                app.pcbDocument[kind === 'pad' ? 'pads' : 'vias'].push(terminal);
                app.pcbDocument.tracks.push(new Track({ id: `position-track-${kind}`, net: 'N',
                    points: [{ x: 8, y: -9 }, { x: 5, y: -9 }] }));
                setPcbSelection(app, [{ kind, object: terminal }]);
                showPcbSelectionProperties(app);
            }, kind);
            const prefix = kind === 'pad' ? 'Pad' : 'Via';
            const x = page.locator(`#pcbProp${prefix}X`), y = page.locator(`#pcbProp${prefix}Y`);
            assert.equal(await x.inputValue(), '8.000');
            assert.equal(await y.inputValue(), '9.000', 'Y is displayed in the PCB Y-up convention');
            await x.fill('-4');
            await x.press('Enter');
            await y.fill('3');
            await y.press('Enter');
            const position = () => page.evaluate(kind => {
                const app = window.bootstrap.pcbApp;
                const object = app.pcbDocument[kind === 'pad' ? 'pads' : 'vias'].find(item => item.id === `position-${kind}`);
                const track = app.pcbDocument.tracks.find(item => item.id === `position-track-${kind}`);
                const node = [...track.nodes.values()][0];
                return { terminal: [object.x, object.y], node: [node.x, node.y] };
            }, kind);
            assert.deepEqual(await position(), { terminal: [-4, -3], node: [-4, -3] });
            await page.evaluate(() => { window.bootstrap.pcbApp.history.undo(); window.bootstrap.pcbApp.history.undo(); });
            assert.deepEqual(await position(), { terminal: [8, -9], node: [8, -9] });
            await page.evaluate(() => { window.bootstrap.pcbApp.history.redo(); window.bootstrap.pcbApp.history.redo(); });
            assert.deepEqual(await position(), { terminal: [-4, -3], node: [-4, -3] });
        }
    },
}];
