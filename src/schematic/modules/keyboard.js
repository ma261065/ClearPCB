import { SCHEMATIC_TOOL_KEYS, finishSchematicDrawInPlace } from './schematic-tools.js';
import { ModifyPropertyCommand, MoveShapesCommand } from './commands.js';
import { rotateNetOrientation } from '../../shapes/net.js';
import { resolveWireSnapPosition, PIN_SNAP_TOL } from './wire-snap.js';
import { updateToolGhost } from './tool.js';
import { ModalManager } from '../../core/ModalManager.js';
import { flipComponentH, flipComponentV, isPlacingComponent, rotateComponentRight } from './components.js';
import { endTextEdit, handleTextEditKey, hasSchematicTextEdit } from './text-edit.js';
import {
    beginPastePreview, cutSelection, flipPastePreviewHorizontal, flipPastePreviewVertical,
    isTransformingPastedComponents, rotatePastePreviewRight,
} from './clipboard.js';
import {
    canRunSchematicSelectionAction, runSchematicDeleteAction, runSchematicEscapeAction, runSchematicHistoryAction,
} from './editor-actions.js';
import { isSchematicLocked } from '../../shapes/lock-owner.js';
import { isSchematicDrawingActive } from './drawing.js';
import { isComponentItem, isNetItem, isTextItem } from '../../core/schematic-items.js';
import { dismissAnchorContextMenu } from './context-menu.js';
import { DirectPinJunction } from './direct-pin-junction.js';
/** @typedef {import('./schematic-editor-api.js').SchematicEditor} SchematicEditor */
/** @typedef {import('../../core/SchematicDocument.js').SchematicItem} SchematicItem */
/** @typedef {import('../../components/Component.js').Component} Component */
/** @typedef {import('../../shapes/net.js').Net} Net */
/** @typedef {import('../../shapes/net.js').NetOrientation} NetOrientation */
/** @typedef {import('../../shapes/text.js').Text} Text */
/** @typedef {import('../../ui/SchematicApp.js').SchematicToolOptions} KeyboardToolOptions */


/**
 * True when keyboard actions that operate on the current selection
 * (flip, rotate, etc.) are allowed: select tool active and nothing in progress.
 * @param {SchematicEditor} app
 */
function canActOnSelection(app) {
    return canRunSchematicSelectionAction(app) && app.currentTool === 'select';
}

/**
 * True when a printable character typed into a focused Properties control
 * belongs to the inline text edit instead. Clicking a control such as the Text
 * Size spinner takes the keyboard, but the inline editor stays open, so
 * characters the control cannot use go back to the text being edited and
 * typing resumes without a trip back to the canvas. Number fields keep their
 * own digits and signs; real text-entry fields keep everything.
 * Mirrors the PCB editor's behaviour in text-inline-edit.js.
 * @param {SchematicEditor} app
 * @param {KeyboardEvent} e
 * @param {Element|null} targetElement
 */
function shouldRoutePropertyKeyToTextEdit(app, e, targetElement) {
    if (!hasSchematicTextEdit(app)) return false;
    if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return false;
    if (!targetElement?.closest?.('#propertiesPanel')) return false;
    const el = /** @type {Element & {type?: string, isContentEditable?: boolean}} */ (targetElement);
    if (el.isContentEditable || el.tagName === 'TEXTAREA') return false;
    if (el.tagName === 'INPUT') {
        const type = (el.type || 'text').toLowerCase();
        if (type === 'text' || type === 'search' || type === 'email'
            || type === 'url' || type === 'password' || type === 'tel') return false;
        if (type === 'number' && /[0-9.,+\-]/.test(e.key)) return false;
    }
    return true;
}

/**
 * Flip the placing component / selected components horizontally.
 * @param {SchematicEditor} app
 * @param {KeyboardEvent} e
 */
function handleFlipHorizontal(app, e) {
    if (!hasSchematicTextEdit(app) && isTransformingPastedComponents(app)) {
        flipPastePreviewHorizontal(app);
        e.preventDefault();
        return true;
    }
    if (!hasSchematicTextEdit(app) && isPlacingComponent(app)) {
        flipComponentH(app);
        e.preventDefault();
        return true;
    }
    if (canActOnSelection(app) && app.selection.getSelection().some(isComponentItem)) {
        flipComponentH(app);
        e.preventDefault();
        return true;
    }
    return false;
}

/**
 * Flip the placing component / selected components vertically.
 * @param {SchematicEditor} app
 * @param {KeyboardEvent} e
 */
function handleFlipVertical(app, e) {
    if (!hasSchematicTextEdit(app) && isTransformingPastedComponents(app)) {
        flipPastePreviewVertical(app);
        e.preventDefault();
        return;
    }
    if (!hasSchematicTextEdit(app) && isPlacingComponent(app)) {
        flipComponentV(app);
        e.preventDefault();
        return;
    }
    if (canActOnSelection(app) && app.selection.getSelection().some(isComponentItem)) {
        flipComponentV(app);
        e.preventDefault();
    }
}

/**
 * Spacebar: rotate the placing component, the selected components, the
 * active Net tool's orientation, or selected Net/Text shapes.
 * @param {SchematicEditor} app
 * @param {KeyboardEvent} e
 */
function handleSpaceRotate(app, e) {
    if (!hasSchematicTextEdit(app) && isTransformingPastedComponents(app)) {
        rotatePastePreviewRight(app);
        e.preventDefault();
        return;
    }
    // Rotate component while placing.
    if (!hasSchematicTextEdit(app) && isPlacingComponent(app)) {
        rotateComponentRight(app);
        e.preventDefault();
        return;
    }
    // Rotate selected component(s).
    if (canActOnSelection(app) && app.selection.getSelection().some(isComponentItem)) {
        rotateComponentRight(app);
        e.preventDefault();
        return;
    }
    // Rotate Net orientation while the Net tool is active.
    if (!hasSchematicTextEdit(app) && app.currentTool === 'net') {
        const current = /** @type {NetOrientation} */ (/** @type {KeyboardToolOptions} */ (app.toolOptions)?.netOrientation || 'E');
        app.updateToolOptions({ netOrientation: rotateNetOrientation(current) });
        const world = app.viewport.currentMouseWorld;
        if (world) {
            const resolved = resolveWireSnapPosition(app, world, { pinTolerance: PIN_SNAP_TOL });
            updateToolGhost(app, { x: resolved.x, y: resolved.y });
        }
        e.preventDefault();
        return;
    }
    // Rotate selected Net / Text shapes.
    if (canActOnSelection(app)) {
        const sel = app.selection.getSelection();

        const netShapes = sel.filter(/** @param {SchematicItem} s @returns {s is Net} */ s => isNetItem(s) && !isSchematicLocked(s));
        if (netShapes.length > 0) {
            const newOrientation = rotateNetOrientation(netShapes[0].orientation || 'E');
            app.history.execute(new ModifyPropertyCommand(app, netShapes, 'orientation', newOrientation));
            app.renderShapes(true);
            app.updatePropertiesPanel(sel);
            e.preventDefault();
            return;
        }

        const textShapes = sel.filter(/** @param {SchematicItem} s @returns {s is Text} */ s => isTextItem(s) && !isSchematicLocked(s));
        if (textShapes.length > 0) {
            const newRot = (textShapes[0].rotation + 90) % 360;
            app.history.execute(new ModifyPropertyCommand(app, textShapes, 'rotation', newRot));
            app.renderShapes(true);
            app.updatePropertiesPanel(sel);
            e.preventDefault();
        }
    }
}

/**
 * Registers global keyboard event listeners for all shortcuts
 * (Ctrl+S/O/N/Z/Y/A/C/X/V/P, tool keys, Enter, Delete, Escape, etc.).
 * @param {SchematicEditor} app
 * @returns {Function} Cleanup function that removes the keyboard listeners.
 */
export function bindKeyboardShortcuts(app) {
    /** @type {(e: KeyboardEvent) => void} */
    const onKeyDown = (e) => {
        // PCB mode owns the keyboard. AppBootstrap's window-capture
        // dispatcher runs first; if it consumed the key it already
        // called stopImmediatePropagation and we never see it. If PCB
        // is active and the key wasn't consumed, we still bail so we
        // don't accidentally fire schematic-scoped tool shortcuts
        // (e.g. 'V' switching to the select tool) while the user is
        // in PCB mode.
        const pcbApp = /** @type {{bootstrap?: {pcbApp?: {isActive?: () => boolean}}}} */ (globalThis).bootstrap?.pcbApp;
        if (pcbApp?.isActive?.()) return;

        const topModal = ModalManager.top();
        if (topModal && topModal.id !== 'text-edit' && topModal.id !== 'componentPicker') {
            return;
        }
        const target = /** @type {(EventTarget & {tagName?: string, type?: string, isContentEditable?: boolean})|null} */ (e.target);
        const targetElement = e.target instanceof Element ? e.target : null;
        // Save is editor-global, including while a ribbon or Properties
        // control has focus. Handle it before those controls' focus guards so
        // the browser never receives Ctrl/Cmd+S as "Save page as…".
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            if (e.altKey) app.saveFileAs();
            else app.saveFile();
            return;
        }
        if (targetElement?.closest('.component-search')) return;
        // A Properties control that took the keyboard mid-edit hands back the
        // characters it cannot use, so the user can keep typing the text.
        if (shouldRoutePropertyKeyToTextEdit(app, e, targetElement)
            && /** @type {{handleTextEditKey?: Function}} */ (app).handleTextEditKey
            && handleTextEditKey(app, e)) {
            return;
        }
        // This window listener runs in the capture phase, before the control's
        // keydown listener can stop propagation. Enter belongs to the focused
        // Properties control. For Escape, defer text cancellation until the
        // control has canceled and restored its own preview.
        if (targetElement?.closest?.('#propertiesPanel')) {
            if (e.key === 'Escape' && hasSchematicTextEdit(app)) {
                queueMicrotask(() => {
                    if (hasSchematicTextEdit(app)) endTextEdit(app, false);
                });
            }
            if (e.key === 'Enter' || e.key === 'Escape') return;
        }
        // Allow shortcuts through for non-text inputs (checkboxes, buttons, etc.)
        // Only block when user is actively typing in a text field
        if (target) {
            const tag = target.tagName;
            if ((tag === 'TEXTAREA' || tag === 'SELECT') && e.key !== 'Escape' && e.key !== 'Enter') return;
            if (tag === 'INPUT') {
                const inputType = (target.type || 'text').toLowerCase();
                // Block shortcuts only for text-entry inputs
                if (inputType !== 'checkbox' && inputType !== 'radio' && inputType !== 'button' && e.key !== 'Escape' && e.key !== 'Enter') return;
            }
        }
        if (e.defaultPrevented && e.key !== 'Escape' && e.key !== 'Enter') return;

        // Text edit has absolute priority for Escape and Enter
        if (hasSchematicTextEdit(app)) {
            if (e.key === 'Escape' || e.key === 'Enter') {
                if (/** @type {{handleTextEditKey?: Function}} */ (app).handleTextEditKey && handleTextEditKey(app, e)) {
                    return;
                }
            }
        }

        if (/** @type {{handleTextEditKey?: Function}} */ (app).handleTextEditKey && handleTextEditKey(app, e)) {
            return;
        }

        if (e.ctrlKey || e.metaKey) {
            switch (e.key.toLowerCase()) {
                case 'p':
                    if (e.shiftKey) {
                        e.preventDefault();
                        app.savePdf();
                    } else {
                        e.preventDefault();
                        app.print();
                    }
                    break;
                case 'o':
                    e.preventDefault();
                    app.openFile();
                    break;
                case 'n':
                    e.preventDefault();
                    app.newFile();
                    break;
                case 'z':
                    e.preventDefault();
                    runSchematicHistoryAction(app, e.shiftKey ? 'redo' : 'undo');
                    break;
                case 'y':
                    e.preventDefault();
                    runSchematicHistoryAction(app, 'redo');
                    break;
                case 'a':
                    e.preventDefault();
                    if (!canRunSchematicSelectionAction(app)) break;
                    app.selection.selectAll();
                    app.renderShapes(true);
                    break;
                case 'c':
                    e.preventDefault();
                    app.copySelection();
                    break;
                case 'x':
                    e.preventDefault();
                    if (canRunSchematicSelectionAction(app)) cutSelection(app);
                    break;
                case 'v':
                    e.preventDefault();
                    if (canRunSchematicSelectionAction(app)) beginPastePreview(app);
                    break;
            }
        } else {
            switch (e.key) {
                case 'Escape': {
                    // All cancellation precedence lives in runSchematicEscapeAction.
                    // Escape is always consumed in schematic mode.
                    dismissAnchorContextMenu();
                    runSchematicEscapeAction(app);
                    e.preventDefault();
                    e.stopPropagation();
                    e.stopImmediatePropagation();
                    break;
                }
                case 'Enter':
                    if (isSchematicDrawingActive(app)) {
                        finishSchematicDrawInPlace(app);
                        e.preventDefault();
                    }
                    break;
                case 'Delete':
                case 'Backspace':
                    runSchematicDeleteAction(app);
                    break;
                case 'x':
                case 'X':
                    // X: flip horizontally (placing/selected component) else
                    // select the no-connect tool.
                    if (handleFlipHorizontal(app, e)) break;
                    app.selectTool('noconnect');
                    break;
                case 'y':
                case 'Y':
                    // Y: flip vertically (placing/selected component). No tool.
                    handleFlipVertical(app, e);
                    break;
                case ' ':
                    if (target?.isContentEditable) break;
                    handleSpaceRotate(app, e);
                    break;
                case 'f':
                case 'F':
                    app.fitToContent();
                    break;
                case 'Home':
                    e.preventDefault();
                    app.selectTool('select');
                    app.setActiveRibbonTab('home');
                    app.fitToContent();
                    break;
                case '+':
                case '=':
                    e.preventDefault();
                    app.viewport.zoomIn();
                    break;
                case '-':
                case '_':
                    e.preventDefault();
                    app.viewport.zoomOut();
                    break;
                case 'ArrowUp':
                case 'ArrowDown':
                case 'ArrowLeft':
                case 'ArrowRight': {
                    if (hasSchematicTextEdit(app)) break;
                    e.preventDefault();
                    const step = app.viewport.snapToGrid ? app.viewport.gridSize / 4 : 1;
                    let dx = 0, dy = 0;
                    if (e.key === 'ArrowUp') dy = -step;
                    else if (e.key === 'ArrowDown') dy = step;
                    else if (e.key === 'ArrowLeft') dx = -step;
                    else if (e.key === 'ArrowRight') dx = step;

                    const sel = app.selection.getSelection();
                    if (sel.length > 0) {
                        if (!canRunSchematicSelectionAction(app)) break;
                        // Locked objects stay put; the rest of the selection moves.
                        const movable = sel.filter(item => !(item instanceof DirectPinJunction) && !isSchematicLocked(item));
                        if (!movable.length) break;
                        const cmd = new MoveShapesCommand(app, movable, dx, dy);
                        app.history.execute(cmd);
                        app.updatePropertiesPanel(sel);
                    } else {
                        const panAmount = 20 / app.viewport.scale;
                        app.viewport.viewBox.x += dx > 0 ? panAmount : dx < 0 ? -panAmount : 0;
                        app.viewport.viewBox.y += dy > 0 ? panAmount : dy < 0 ? -panAmount : 0;
                        app.viewport._updateViewBox();
                        app.viewport._notifyViewChanged();
                    }
                    break;
                }
                default: {
                    // Single-letter tool shortcuts, from each tool's entry in schematic-tools.js
                    // (X, which also flips, and Y and Space are handled above).
                    const tool = Object.hasOwn(SCHEMATIC_TOOL_KEYS, e.key.toLowerCase()) ? SCHEMATIC_TOOL_KEYS[e.key.toLowerCase()] : null;
                    if (tool) {
                        e.preventDefault();
                        app.selectTool(tool);
                    }
                    break;
                }
            }
        }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });

    // Return cleanup function
    return function destroyKeyboardShortcuts() {
        window.removeEventListener('keydown', onKeyDown, { capture: true });
    };
}
