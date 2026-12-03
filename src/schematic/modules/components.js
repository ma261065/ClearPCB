import { Component } from '../../components/index.js';
import { AddComponentCommand, TransformComponentCommand } from './commands.js';
import { needsValueDialog, showValueDialog } from './value-dialog.js';
import { componentPreviewElement } from './schematic-view.js';
import { getSchematicInteraction, setSchematicInteraction } from './schematic-interactions.js';
import { directPinJunctions } from './direct-pin-junction.js';
/** @typedef {import('./schematic-editor-api.js').SchematicEditor} SchematicEditor */
/** @typedef {import('../../components/Component.js').ComponentDefinition} ComponentDefinition */
/** @typedef {{x: number, y: number}} Point */
/** @typedef {{previewHidden: boolean}} ComponentUiState */

/** @type {WeakMap<SchematicEditor, ComponentUiState>} */
const componentState = new WeakMap();

/** @param {SchematicEditor} app @returns {ComponentDefinition|null} */
export function getPlacingComponent(app) {
    return /** @type {ComponentDefinition|null} */ (getSchematicInteraction(app, 'placingComponent'));
}

/** @param {SchematicEditor} app */
export function isPlacingComponent(app) {
    return !!getPlacingComponent(app);
}

/**
 * @param {SchematicEditor} app
 * @param {ComponentDefinition|null} definition
 */
function setPlacingComponent(app, definition) {
    setSchematicInteraction(app, 'placingComponent', definition);
}

/** @param {SchematicEditor} app @returns {ComponentUiState} */
function stateFor(app) {
    let state = componentState.get(app);
    if (!state) {
        state = { previewHidden: false };
        componentState.set(app, state);
    }
    return state;
}

/**
 * Returns the topmost component at a world coordinate, or null.
 * @param {SchematicEditor} app
 * @param {Point} point
 * @returns {Component|null}
 */
export function findComponentAt(app, point) {
    for (let i = app.components.length - 1; i >= 0; i--) {
        const comp = app.components[i];
        if (!comp?.visible) continue;
        if (comp.hitTest(point, 0.5)) {
            return comp;
        }
    }
    return null;
}

/**
 * Rebuilds the selection manager's list of selectable items by merging
 * `app.components` and `app.shapes`.
 * @param {SchematicEditor} app
 */
export function updateSelectableItems(app) {
    const items = [...app.components, ...app.shapes, ...directPinJunctions(app)];
    app.selection.setShapes(items);
}

/**
 * Generates the next unique reference designator (e.g. `R3`, `U5`) for a
 * component definition by scanning existing components.
 * @param {SchematicEditor} app
 * @param {ComponentDefinition} definition - Component definition with `defaultReference`.
 * @returns {string} Next available reference designator.
 */
export function generateReference(app, definition) {
    let prefix = definition.defaultReference || 'U?';
    prefix = prefix.replace(/[0-9?]+$/, '');

    let maxNum = 0;
    for (const comp of app.components) {
        if (comp.reference.startsWith(prefix)) {
            const num = parseInt(comp.reference.slice(prefix.length)) || 0;
            maxNum = Math.max(maxNum, num);
        }
    }

    return `${prefix}${maxNum + 1}`;
}

/**
 * Filters the current selection to return only `Component` instances.
 * @param {SchematicEditor} app
 * @returns {import('../../components/Component.js').Component[]} Selected components.
 */
export function getSelectedComponents(app) {
    return app.selection.getSelection().filter(item => item instanceof Component);
}

/**
 * Handles a component definition being chosen from the picker — sets placement
 * mode, creates a preview, and sets crosshair cursor.
 * @param {SchematicEditor} app
 * @param {ComponentDefinition} definition - The selected component definition.
 */
export function onComponentDefinitionSelected(app, definition) {
    app.cancelDrawing();

    const activeEl = document.activeElement;
    if (activeEl instanceof HTMLElement && activeEl.classList.contains('cp-search-input')) {
        activeEl.blur();
    }

    setPlacingComponent(app, definition);
    app.currentTool = 'component';
    app.interactionState = 'placing';

    app.refreshRibbon?.();
    app.updateShapePanelOptions(app.selection.getSelection(), 'component');

    createComponentPreview(app, definition);

    app.viewport.svg.style.cursor = 'crosshair';

}

/**
 * Creates a semi-transparent SVG element showing the component symbol
 * under the cursor during placement.
 * @param {SchematicEditor} app
 * @param {ComponentDefinition} definition - Component definition to preview.
 */
export function createComponentPreview(app, definition) {
    if (app.componentPreview) {
        app.componentPreview.remove();
    }

    const tempComponent = new Component(definition, {
        x: 0,
        y: 0,
        rotation: app.componentRotation,
        mirror: app.componentMirror,
        reference: definition.defaultReference || 'U?'
    });

    app.componentPreview = componentPreviewElement(tempComponent);
    app.componentPreview.style.opacity = '0.6';
    app.componentPreview.style.pointerEvents = 'none';
    app.componentPreview.classList.add('component-preview');

    // Hide until mouse enters the canvas so it doesn't flash at 0,0
    app.componentPreview.style.display = 'none';
    stateFor(app).previewHidden = true;

    app.viewport.componentLayer.appendChild(app.componentPreview);
}

/**
 * Moves the component placement preview to follow the cursor, applying
 * current rotation and mirror transforms.
 * @param {SchematicEditor} app
 * @param {{x: number, y: number}} worldPos - Cursor position in world coordinates.
 */
export function updateComponentPreview(app, worldPos) {
    if (!app.componentPreview || !isPlacingComponent(app)) return;

    // Show preview on first mouse move over canvas (hidden initially to avoid flash at 0,0)
    if (stateFor(app).previewHidden) {
        app.componentPreview.style.display = '';
        stateFor(app).previewHidden = false;
    }

    if (app.componentRotation === undefined) app.componentRotation = 0;
    if (app.componentMirror === undefined) app.componentMirror = false;

    const parts = [`translate(${worldPos.x}, ${worldPos.y})`];
    if (app.componentRotation !== 0) {
        parts.push(`rotate(${app.componentRotation})`);
    }

    app.componentPreview.setAttribute('transform', parts.join(' '));
}

/**
 * Instantiates a `Component` at the given position, executes an
 * `AddComponentCommand`, and optionally shows a value dialog for passive
 * components (R/C/L).
 * @param {SchematicEditor} app
 * @param {{x: number, y: number}} worldPos - Placement position in world coordinates.
 */
export async function placeComponent(app, worldPos) {
    const definition = getPlacingComponent(app);
    if (!definition) return;
    const ref = generateReference(app, definition);

    const component = new Component(definition, {
        x: worldPos.x,
        y: worldPos.y,
        rotation: app.componentRotation,
        mirror: app.componentMirror,
        reference: ref
    });

    const command = new AddComponentCommand(app, component);
    app.history.execute(command);


    // Show value dialog for passive components (R, C, L)
    if (needsValueDialog(definition)) {
        const screenPos = app.viewport.worldToScreen(worldPos);
        const value = await showValueDialog(definition, screenPos.x, screenPos.y);
        if (value !== null && component.valueText) {
            component.value = value;
            component.valueText.text = value;
            component.valueText.invalidate();
            app.renderShapes(true);
        }
    }
}

/**
 * Rotates the placement preview +90°, or rotates all selected components
 * right via `TransformComponentCommand`.
 * @param {SchematicEditor} app
 */
export function rotateComponentRight(app) {
    const placing = getPlacingComponent(app);
    if (placing) {
        app.componentRotation = (app.componentRotation + 90) % 360;
        createComponentPreview(app, placing);
        if (app.lastCrosshairWorld) {
            updateComponentPreview(app, app.lastCrosshairWorld);
        }
    } else {
        const selected = getSelectedComponents(app).filter(component => !component.locked);
        if (selected.length > 0) {
            const command = new TransformComponentCommand(app, selected, 'RotateRight');
            app.history.execute(command);
        }
    }
}

/**
 * Rotates the placement preview −90°, or rotates all selected components
 * left via `TransformComponentCommand`.
 * @param {SchematicEditor} app
 */
export function rotateComponentLeft(app) {
    const placing = getPlacingComponent(app);
    if (placing) {
        app.componentRotation = (app.componentRotation - 90 + 360) % 360;
        createComponentPreview(app, placing);
        if (app.lastCrosshairWorld) {
            updateComponentPreview(app, app.lastCrosshairWorld);
        }
    } else {
        const selected = getSelectedComponents(app).filter(component => !component.locked);
        if (selected.length > 0) {
            const command = new TransformComponentCommand(app, selected, 'RotateLeft');
            app.history.execute(command);
        }
    }
}

/**
 * Toggles horizontal mirror on the placement preview, or flips selected
 * components horizontally via `TransformComponentCommand`.
 * @param {SchematicEditor} app
 */
export function flipComponentH(app) {
    const placing = getPlacingComponent(app);
    if (placing) {
        // Flip across the world vertical axis regardless of current rotation.
        app.componentRotation = (360 - (app.componentRotation || 0)) % 360;
        app.componentMirror = !app.componentMirror;
        createComponentPreview(app, placing);
        if (app.lastCrosshairWorld) {
            updateComponentPreview(app, app.lastCrosshairWorld);
        }
    } else {
        const selected = getSelectedComponents(app).filter(component => !component.locked);
        if (selected.length > 0) {
            const command = new TransformComponentCommand(app, selected, 'FlipH');
            app.history.execute(command);
        }
    }
}

/**
 * Flips selected components vertically via `TransformComponentCommand`
 * (no effect during placement).
 * @param {SchematicEditor} app
 */
export function flipComponentV(app) {
    const placing = getPlacingComponent(app);
    if (placing) {
        // Flip across the world horizontal axis regardless of current rotation.
        app.componentRotation = (180 - (app.componentRotation || 0) + 360) % 360;
        app.componentMirror = !app.componentMirror;
        createComponentPreview(app, placing);
        if (app.lastCrosshairWorld) {
            updateComponentPreview(app, app.lastCrosshairWorld);
        }
    } else {
        const selected = getSelectedComponents(app).filter(component => !component.locked);
        if (selected.length > 0) {
            const command = new TransformComponentCommand(app, selected, 'FlipV');
            app.history.execute(command);
        }
    }
}

/**
 * Removes the placement preview, resets rotation/mirror state, and switches
 * back to the select tool.
 * @param {SchematicEditor} app
 */
export function cancelComponentPlacement(app) {
    if (app.componentPreview) {
        app.componentPreview.remove();
        app.componentPreview = null;
    }
    setPlacingComponent(app, null);
    app.componentRotation = 0;
    app.componentMirror = false;

    if (app.currentTool === 'component') {
        app.currentTool = 'select';
        app.interactionState = 'idle';
        app.viewport.svg.style.cursor = 'default';
        app.refreshRibbon?.();
        app.updateShapePanelOptions(app.selection.getSelection(), 'select');
    }
}
