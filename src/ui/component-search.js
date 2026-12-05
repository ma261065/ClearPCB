import { isEditorActive } from '../pcb/modules/pcb-editor-api.js';
import { selectPcbTool } from '../pcb/modules/tool-lifecycle.js';
import { clearSelectionInteractionUi } from '../pcb/modules/selection-interaction.js';
import { getPcbSelectionEntries } from '../pcb/modules/selection-registry.js';
import { refreshBoxSelectionHighlights } from '../pcb/modules/box-select.js';

/** @typedef {import('./AppBootstrap.js').AppBootstrap} AppBootstrap */
/** @typedef {import('../components/Component.js').Component} Component */
/** @typedef {{minX:number, minY:number, maxX:number, maxY:number}} Bounds */

/** @param {import('../core/Viewport.js').Viewport} viewport @param {Bounds} bounds */
function focusBounds(viewport, bounds) {
    const cx = (bounds.minX + bounds.maxX) / 2;
    const cy = (bounds.minY + bounds.maxY) / 2;
    const halfWidth = Math.max(10, (bounds.maxX - bounds.minX) / 2);
    const halfHeight = Math.max(10, (bounds.maxY - bounds.minY) / 2);
    viewport.fitToBounds(cx - halfWidth, cy - halfHeight, cx + halfWidth, cy + halfHeight);
}

/** @param {Component} component @param {string} query */
function matches(component, query) {
    const definition = component.definition;
    return [
        component.reference, component.value, definition.name, definition.mpn,
        definition.lcscPartNumber, definition.supplier_part_numbers?.LCSC,
        ...Object.values(component.properties),
    ].some(value => String(value ?? '').toLowerCase().includes(query));
}

/** @param {AppBootstrap} bootstrap */
export function createComponentSearch(bootstrap) {
    const searches = ['schematic', 'pcb'].flatMap(mode => {
        const container = document.getElementById(`${mode}ComponentSearch`);
        return container ? [bindComponentSearch(bootstrap, container, mode)] : [];
    });
    return { close: () => searches.forEach(search => search.close()) };
}

/** @param {AppBootstrap} bootstrap @param {HTMLElement} container @param {string} mode */
function bindComponentSearch(bootstrap, container, mode) {
    const input = document.createElement('input');
    input.id = `${mode}ComponentSearchInput`;
    input.type = 'search';
    input.placeholder = 'Search Components...';
    container.dataset.placeholder = input.placeholder;
    input.setAttribute('aria-label', 'Search components');
    input.setAttribute('aria-controls', `${mode}ComponentSearchResults`);
    input.autocomplete = 'off';
    const results = document.createElement('div');
    results.id = `${mode}ComponentSearchResults`;
    results.className = 'component-search-results';
    results.hidden = true;
    container.append(input, results);

    const close = () => { results.hidden = true; };
    const pcbActive = () => !!bootstrap.pcbApp && isEditorActive(bootstrap.pcbApp);

    const render = () => {
        const query = input.value.trim().toLowerCase();
        results.replaceChildren();
        if (!query) {
            close();
            return;
        }
        const pcb = pcbActive() ? bootstrap.pcbApp : null;
        const components = (bootstrap.schematicApp?.components || [])
            .filter(component => (!pcb || pcb.placements.has(component.id)) && matches(component, query))
            .sort((a, b) => a.reference.localeCompare(b.reference, undefined, { numeric: true, sensitivity: 'base' }));
        for (const component of components) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = [component.reference, component.value, component.definition.name].filter(Boolean).join(' — ');
            button.addEventListener('click', () => {
                const schematic = bootstrap.schematicApp;
                if (!schematic?.components.includes(component)) {
                    render();
                    return;
                }
                if (pcbActive()) {
                    const app = bootstrap.pcbApp;
                    if (!app?.viewport || !app.placements.has(component.id)) {
                        render();
                        return;
                    }
                    selectPcbTool(app, 'select');
                    clearSelectionInteractionUi(app);
                    refreshBoxSelectionHighlights(app);
                    app.selectComponent(component.id);
                    app.showComponentProperties(component.id);
                    const entry = getPcbSelectionEntries(app).find(item => item.kind === 'component' && item.object === component.id);
                    if (!entry) throw new Error(`Could not select PCB component ${component.reference}`);
                    focusBounds(app.viewport, entry.getBounds());
                } else {
                    schematic.selectTool('select');
                    schematic.selection.select(component, false);
                    schematic.renderShapes(true);
                    schematic.updatePropertiesPanel(schematic.selection.getSelection());
                    const bounds = component.getBounds() || {
                        minX: component.x, minY: component.y, maxX: component.x, maxY: component.y,
                    };
                    focusBounds(schematic.viewport, bounds);
                }
                input.value = '';
                close();
                button.blur();
                input.blur();
            });
            results.appendChild(button);
        }
        if (!components.length) {
            const empty = document.createElement('div');
            empty.className = 'component-search-empty';
            empty.textContent = 'No matching components';
            results.appendChild(empty);
        }
        results.hidden = false;
    };

    input.addEventListener('input', render);
    input.addEventListener('focus', render);
    container.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            input.focus();
            close();
            event.preventDefault();
        } else if (event.target === input && event.key === 'ArrowDown') {
            results.querySelector('button')?.focus();
            event.preventDefault();
        } else if (event.target === input && event.key === 'Enter' && !results.hidden) {
            results.querySelector('button')?.click();
            event.preventDefault();
        }
    });
    container.addEventListener('focusout', () => {
        setTimeout(() => { if (!container.contains(document.activeElement)) close(); }, 0);
    });
    document.addEventListener('pointerdown', event => {
        if (!(event.target instanceof Node) || container.contains(event.target)) return;
        close();
        if (event.target instanceof Element && event.target.closest('.canvas-container')
            && document.activeElement instanceof HTMLElement && container.contains(document.activeElement)) {
            document.activeElement.blur();
        }
    });
    return { close };
}
