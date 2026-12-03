/**
 * Owns autorouter session wiring and route actions.
 */
import { AutorouterSession } from './autorouter-session.js';
import { buildRouteInput } from './route-input.js';
import { hasPcbEditInProgress } from './edit-lifecycle.js';
import { isPcbDrawing } from './pcb-interactions.js';
import { isEditorActive } from './pcb-editor-api.js';
import { reconcileRatsnest } from './ratsnest.js';
import { noteEditSettled } from './refresh-state.js';
import { tracksFromAutorouterResult } from './autorouter-adapter.js';
import { ReplaceRoutesCommand, renderRoutedCopper } from './track-commands.js';
import { lockedRoutedCopper } from './object-locks.js';
/** @typedef {import('./pcb-editor-api.js').PcbEditor} PcbEditor */
/** @typedef {import('./autorouter-common.js').RouteResult} RouteResult */

/** @type {WeakMap<PcbEditor, AutorouterSession>} */
const autorouters = new WeakMap();
/** @param {PcbEditor} app */
export function getAutorouter(app) {
    let autorouter = autorouters.get(app);
    if (!autorouter) {
        autorouter = new AutorouterSession({
            readBoard: () => ({
                active: isEditorActive(app),
                editing: hasPcbEditInProgress(app) || isPcbDrawing(app),
                model: app.pcbDocument,
                placements: app.placements,
                netlist: app.netlist,
                undo: app.history.undoStack,
                redo: app.history.redoStack,
                rules: app.getRoutingParams(),
            }),
            takeRouteInput: () => buildRouteInput(app),
            getRouterMode: () => app.designSettings.values.router,
            adoptResult: result => renderRouteResult(app, /** @type {RouteResult} */ (result)),
            reconcileRatsnest: () => reconcileRatsnest(app),
            sessionEnded: () => noteEditSettled(app),
            setStatus: message => app.setStatus(message),
            presentation: {
                getProgressHost: () => app.status.messageStatus,
                getLayerGroup: id => app.getLayerGroup(id),
                getSvg: () => /** @type {SVGElement|null} */ (app.viewport?.svg),
                getRoutingParams: () => app.getRoutingParams(),
                refreshClearanceHalos: () => app.refreshClearanceHalos(),
            },
        });
        autorouters.set(app, autorouter);
    }
    return autorouter;
}

/** @param {PcbEditor} app */
export function isAutorouterActive(app) {
    return !!autorouters.get(app)?.active;
}

/** @param {PcbEditor} app */
export function runAutoRoute(app) {
    return getAutorouter(app).run();
}

/** @param {PcbEditor} app @param {string|null} [message] */
export function cancelAutoRoute(app, message = null) {
    const autorouter = autorouters.get(app);
    if (autorouter) /** @type {(message?: string|null) => void} */ (autorouter.cancel).call(autorouter, message);
}

/** @param {PcbEditor} app */
export function disposeAutorouter(app) {
    autorouters.get(app)?.dispose();
    autorouters.delete(app);
}

/**
 * Render routing result onto copper layers and hide routed ratlines.
 * @param {PcbEditor} app
 * @param {RouteResult} result
 */
export function renderRouteResult(app, result) {
    const params = app.getRoutingParams();
    const { tracks, vias } = tracksFromAutorouterResult(result, {
        trackWidth: params.trackWidth,
        viaDiameter: params.viaDiameter,
        viaDrill: params.viaDrill,
        placements: app.placements,
    });
    const kept = lockedRoutedCopper(app);
    app.history.execute(new ReplaceRoutesCommand(app, [...kept.tracks, ...tracks], [...kept.vias, ...vias],
        result.failedConnections));
}

/** @param {PcbEditor} app */
export function clearRoutes(app) {
    cancelAutoRoute(app);

    const kept = lockedRoutedCopper(app);
    const command = new ReplaceRoutesCommand(app, kept.tracks, kept.vias);
    command.description = 'Clear routed copper';
    if (app.pcbDocument.tracks.length > kept.tracks.length || app.pcbDocument.vias.length > kept.vias.length) {
        app.history.execute(command);
    } else {
        renderRoutedCopper(app);
    }
    app.setStatus(kept.tracks.length || kept.vias.length ? 'Routes cleared; locked copper kept' : 'Routes cleared');
}
