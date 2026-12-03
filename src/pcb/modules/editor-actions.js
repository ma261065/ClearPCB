import { cancelPcbPosePreviews, cancelPcbPropertyPreview, hasPcbInteractionInProgress } from './edit-lifecycle.js';
import { finishSelectionInteraction, clearSelectionInteractionUi, setSelectionInteraction, showPcbSelectionProperties } from './selection-interaction.js';
import { beginGroupDrag, updateGroupDrag, endGroupDrag, cancelGroupDrag, clearBoxSelection, getGroupDrag, hasBoxSelection, deleteBoxSelection, isBoxSelectArmed, isBoxSelecting } from './box-select.js';
import { clearCursorCrosshair } from './cursor-state.js';
import { getBoardDimensionPreview, endBoardOutlineResize, finishBoardDimensionPreview, getBoardOutlineResize } from './board-outline-resize.js';
import { getBoardShapeDrag, endBoardShapeDrag } from './board-shape-drag.js';
import { getBoardShapeRotationPreview, finishBoardShapeRotationPreview, deleteFocusedBoardShape } from './board-shapes.js';
import { cancelVertexDrag, getVertexDrag, setSegmentClickEdgeId } from './track-drag.js';
import { cancelViaDrag, getViaDrag } from './terminal-drag.js';
import { getPcbSelection, getPcbSelectionEntries } from './selection-registry.js';
import { getSelectedTrack, getSelectedVia, clearTrackSelection, deleteSelectedTrack, getTrackEdit } from './track-select.js';
import { canEditFill, deleteFocusedFillPart } from './copper-fill-edit.js';
import { resetPcbTool } from './tool-lifecycle.js';
import { isPcbDrawing } from './pcb-interactions.js';
import { getPropertyEditor } from './property-editors.js';
import { isEditorActive } from './pcb-editor-api.js';
import { flushSettledChanges } from '../../shared/ui/settled-input.js';
import { cancelPcbPaste, isPcbPasteActive } from './pcb-paste.js';
import { endComponentDrag, getComponentDrag, showComponentPopup } from './component-selection.js';
import { endRefDrag, getRefDrag, selectRefText } from './ref-text-selection.js';
import { showSaveToast } from './save-toast.js';
import { isPcbObjectLocked } from './object-locks.js';
import { errorMessage, isAbortError } from '../../core/errors.js';
/** @typedef {import('./pcb-editor-api.js').PcbEditor} PcbEditor */
/** @typedef {import('./selection-registry.js').PcbSelectionEntry} SelectionEntry */

/**
 * Delete the current refinement or selection, retaining drawing/paste ownership
 * and the schematic's ownership of components.
 * @param {PcbEditor} app
 */
export function runPcbDeleteAction(app) {
    if (!isEditorActive(app) || isPcbDrawing(app)) return false;
    if (isPcbPasteActive(app)) { cancelPcbPaste(app); return true; }
    if (getGroupDrag(app)) cancelPcbPosePreviews(app);
    getPropertyEditor(app, 'boardShape')?.cancel();
    getPropertyEditor(app, 'track')?.cancel();
    if (deleteFocusedBoardShape(app)) return true;
    const focusedFill = getPcbSelection(app, 'fill')[0];
    if (focusedFill && canEditFill(focusedFill) && deleteFocusedFillPart(app, focusedFill)) return true;
    // Track refinement is narrower than whole-object selection deletion.
    const trackEdit = getTrackEdit(app);
    if (trackEdit && getPcbSelection(app).length === 1 && getSelectedTrack(app) === trackEdit.track) {
        deleteSelectedTrack(app);
        return true;
    }
    const componentId = getPcbSelection(app, 'component')[0] || getPcbSelection(app, 'reftext')[0];
    const deleted = deleteBoxSelection(app);
    if (componentId) {
        showComponentPopup(app, componentId, 'Delete components from the schematic editor');
        return true;
    }
    return deleted;
}

/**
 * @param {PcbEditor} app
 * @param {import('./selection-registry.js').PcbSelectionValue[]} entries
 * @returns {import('../../shared/ui/property-fields.js').PropertyActionGroup[]}
 */
export function pcbSelectionDeleteActions(app, entries) {
    if (!entries.length) return [];
    const canDelete = entries.some(({ kind, object }) =>
        !(kind === 'shape' && object.layer === 'board-outline') && !isPcbObjectLocked(app, kind, object));
    const isCurrent = () => {
        const selected = getPcbSelectionEntries(app);
        return selected.length === entries.length && entries.every(entry =>
            selected.some(current => current.kind === entry.kind && current.object === entry.object));
    };
    return [{ title: 'Actions', actions: [{
        id: 'pcbPropDelete', label: '🗑 Delete', title: 'Delete (Del)', disabled: !canDelete,
        run: () => {
            if (!isEditorActive(app) || !isCurrent()) return;
            flushSettledChanges();
            if (isCurrent()) runPcbDeleteAction(app);
        },
    }] }];
}

/**
 * Move a selected group by one keyboard step using the existing pose/history
 * path. Group pickup owns committing pending numeric-property previews.
 * @param {PcbEditor} app
 * @param {'ArrowUp'|'ArrowDown'|'ArrowLeft'|'ArrowRight'} key
 */
export function runPcbNudgeAction(app, key) {
    const viewport = app.viewport;
    if (!isEditorActive(app) || app.currentTool !== 'select'
        || isPcbDrawing(app)
        || hasPcbInteractionInProgress(app) || isBoxSelectArmed(app)
        || isBoxSelecting(app) || !viewport || viewport.isPanning) return false;
    const selected = /** @type {SelectionEntry[]} */ (getPcbSelectionEntries(app));
    // Locked members stay put (the group drag skips them); one movable member is enough.
    if (!selected.some(entry => !entry.locked) || selected.some(entry => entry.visible === false
        || entry.kind === 'reftext')) return false;
    const step = viewport.snapToGrid ? viewport.gridSize / 4 : 1;
    const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0;
    const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0;
    beginGroupDrag(app, { x: 0, y: 0 });
    updateGroupDrag(app, { x: dx, y: dy }, { snap: false });
    endGroupDrag(app);
    showPcbSelectionProperties(app);
    return true;
}

/**
 * Unwind one level after drawing-mode keys have been handled: preview, pointer,
 * tool, then selection. Unlike full lifecycle cleanup, Escape retains controls.
 * @param {PcbEditor} app
 */
export function runPcbEscapeAction(app) {
    if (!isEditorActive(app)) return false;
    if (cancelPcbPropertyPreview(app)) return true;
    if (getBoardOutlineResize(app)) {
        endBoardOutlineResize(app, false);
        if (app.viewport) app.viewport.svg.style.cursor = 'default';
        return true;
    }
    if (getPropertyEditor(app, 'boardDimension')?.active) {
        getPropertyEditor(app, 'boardDimension')?.cancel();
        return true;
    }
    if (finishSelectionInteraction(app, false)) {
        clearCursorCrosshair(app);
        return true;
    }
    if (getComponentDrag(app)) {
        endComponentDrag(app, false);
        clearCursorCrosshair(app);
        return true;
    }
    if (getRefDrag(app)) {
        endRefDrag(app, false);
        clearCursorCrosshair(app);
        return true;
    }
    if (getGroupDrag(app)) {
        cancelGroupDrag(app);
        if (app.viewport) app.viewport.svg.style.cursor = 'default';
        return true;
    }
    if (isPcbPasteActive(app)) {
        cancelPcbPaste(app);
        return true;
    }
    if (getVertexDrag(app)) {
        cancelVertexDrag(app);
        app.viewport?.hideCrosshair();
        // No mouse-up cleanup follows a cancelled drag.
        setSegmentClickEdgeId(app, null);
        return true;
    }
    if (getViaDrag(app)) { cancelViaDrag(app); return true; }
    if (app.currentTool !== 'select') {
        clearSelectionInteractionUi(app);
        clearBoxSelection(app);
        app.clearProperties();
        resetPcbTool(app);
        app.setActiveRibbonTab('pcb-home');
        return true;
    }
    if (hasBoxSelection(app)) {
        clearBoxSelection(app);
        clearSelectionInteractionUi(app);
        return true;
    }
    if (getPcbSelection(app, 'text').length) {
        app.selectText(null);
        app.clearProperties();
        app.setActiveRibbonTab('pcb-home');
        return true;
    }
    if (getSelectedTrack(app) || getSelectedVia(app)) {
        clearTrackSelection(app);
        app.clearProperties();
        return true;
    }
    if (getPcbSelection(app, 'fill').length) {
        app.selectFill(null);
        app.clearProperties();
        return true;
    }
    if (getPcbSelection(app, 'reftext').length) {
        selectRefText(app, null);
        app.clearProperties();
        app.setActiveRibbonTab('pcb-home');
        return true;
    }
    app.setActiveRibbonTab('pcb-home');
    return true;
}

/**
 * Apply the PCB keyboard history policy to every UI entry point.
 * Returns whether the request was consumed, not whether a history entry existed.
 * @param {PcbEditor} app
 * @param {'undo'|'redo'} action
 */
export function runPcbHistoryAction(app, action) {
    if (!isEditorActive(app) || isPcbDrawing(app)) return false;
    // A spinner run still settling becomes its own undo step first.
    flushSettledChanges();
    if (isPcbPasteActive(app)) {
        cancelPcbPaste(app);
        return true;
    }
    if (getBoardDimensionPreview(app) || getBoardOutlineResize(app)) {
        getPropertyEditor(app, 'boardDimension')?.cancel();
        endBoardOutlineResize(app, false);
        finishBoardDimensionPreview(app);
        return true;
    }
    if (getGroupDrag(app)) {
        if (action === 'undo') {
            cancelGroupDrag(app);
            setSelectionInteraction(app, null);
        } else cancelPcbPosePreviews(app);
        return true;
    }
    if (action === 'undo') {
        finishSelectionInteraction(app, false);
        if (getComponentDrag(app)) endComponentDrag(app, false);
        if (getRefDrag(app)) endRefDrag(app, false);
        if (getVertexDrag(app)) { cancelVertexDrag(app); app.viewport?.hideCrosshair(); }
        if (getViaDrag(app)) cancelViaDrag(app);
        if (getBoardShapeDrag(app)) {
            endBoardShapeDrag(app, false);
            clearCursorCrosshair(app);
        }
    } else if (getBoardShapeRotationPreview(app)) {
        if (!finishSelectionInteraction(app, false)) finishBoardShapeRotationPreview(app);
    }
    app.history[action]();
    return true;
}

/**
 * The editor's project owns save readiness, I/O and ordinary failure reporting.
 * @param {PcbEditor} app
 * @param {boolean} [saveAs]
 */
export async function savePcbProject(app, saveAs = false) {
    try {
        const project = app.project;
        if (!project) throw new Error('Cannot save PCB without its project.');
        const result = await (saveAs ? project.saveAs() : project.save());
        if (result?.success) showSaveToast(app, 'Saved');
        return result;
    } catch (error) {
        if (isAbortError(error)) return { success: false, cancelled: true };
        console.error('Save failed:', error);
        app.alert(`Failed to save: ${errorMessage(error)}`, { title: 'Save Failed' });
        return { success: false, error: errorMessage(error) };
    }
}
