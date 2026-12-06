import assert from 'node:assert/strict';
import { openPcb } from './helpers/editor-helpers.mjs';

export const scenarios = [{
    name: 'pick-and-place-exports-source-anchors-from-real-editor',
    async run(page, url) {
        await openPcb(page, url);
        await page.evaluate(async () => {
            const { Component } = await import('/src/components/Component.js');
            const { syncFromSchematic } = await import('/src/pcb/modules/schematic-sync.js');
            const app = window.bootstrap.pcbApp;
            const project = app.project;
            project.schematicDocument.components.splice(0, project.schematicDocument.components.length,
                new Component({ name: 'AssemblyProbe', _source: 'LCSC',
                    symbol: { pins: [], graphics: [] }, footprintName: 'ASYM',
                    footprintOrigin: { x: 100, y: 190 },
                    footprintBBox: { x: 95, y: 190, width: 40, height: 30 },
                    footprintShapes: ['PAD~RECT~100~200~2~2~1~~2~0~~0~pad-a~0~~Y',
                        'PAD~RECT~120~200~2~2~1~~1~0~~0~pad-b~0~~Y'],
                }, { id: 'U1', reference: 'U1', value: 'Device' }));
            project.pcbDocument.placementState.record('U1', { x: 20, y: -30, rotation: 90 });
            syncFromSchematic(app);
            window.assemblyDownload = null;
            window.showSaveFilePicker = async () => ({
                createWritable: async () => ({
                    async write(blob) { window.assemblyDownload = await blob.text(); },
                    async close() {},
                }),
            });
        });
        await page.locator('#ribbonPCB [data-tab="pcb-home"]').click();
        await page.locator('#pcbExportPnP').click();
        await page.waitForFunction(() => window.assemblyDownload !== null);
        assert.equal(await page.evaluate(() => window.assemblyDownload),
            'Designator,Footprint,Mid X,Mid Y,Ref X,Ref Y,Pad X,Pad Y,Layer,Rotation,Comment\r\n'
            + 'U1,ASYM,17.46mm,27.46mm,20mm,30mm,17.46mm,24.92mm,T,270,Device\r\n');
        await page.evaluate(() => {
            delete window.bootstrap.pcbApp.project.schematicDocument.components[0].definition.footprintOrigin;
            window.assemblyDownload = null;
        });
        await page.locator('#pcbExportPnP').click();
        await page.locator('.app-modal-overlay').waitFor();
        assert.match(await page.locator('.app-modal-overlay').textContent(),
            /U1.*missing.*Refresh its footprint/s);
        assert.equal(await page.evaluate(() => window.assemblyDownload), null,
            'A legacy footprint reports the missing origin instead of saving an inaccurate PnP file');
    },
}];
