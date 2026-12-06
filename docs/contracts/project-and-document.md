# Project, Document and Files

Part of the [module contracts](../module-contracts.md). How the project
document, the two editors and file storage cooperate: file actions, change
notification, autosave, snapshot readiness, serialization and loading.

## Document Lifecycle, Autosave and Readiness

`ProjectDocument` dispatches successful file-action completion through registered
views' `onDocumentReplaced(reason)` hooks (`new`, `open`, `import`, or `close`). Each editor
owns its own Home-tab navigation; the PCB view also owns new-board setup timing
and disposal of its dimensions dialog. Completion is not emitted for cancelled
or failed file actions. The UI host confirms New; `ProjectDocument.reset()` clears
the schematic and then the PCB through each view's `clearSection()` hook.
The schematic clear boundary first cancels pending Properties, pointer, drawing,
paste and component-placement work and verifies readiness. Failed cleanup stops
before either model or its history is cleared.
`FileManager` adopts the new identity and stores the cleared project's actual
settings for recovery. Reset guards section clearing, not the entire asynchronous
confirmation/picker/adoption lifetime, and does not promise atomic recovery.

Registered editors report changes through `onDocumentChanged()`. The project
advances the revision and calls its UI host's `onProjectChanged()` to refresh
aggregate title/dirty indicators. PCB edits keep their section dirty flag separate
from `FileManager.isDirty`, avoiding schematic-to-PCB refresh notifications.
Undo and redo are edits in both editors: they mark the document unsaved and advance
its revision (the PCB through its history hook, the schematic in
`runSchematicHistoryAction`), so an autosave taken between an undo and a redo is
replaced rather than kept as the current revision.

`AppBootstrap` stores its schematic instance directly; there is no `window.app`
alias. Both editor constructors receive their project owner. PCB file commands
resolve their own `app.project` at invocation time. `window.bootstrap` is a
console-inspection handle only, not a runtime service lookup.

Storage reports autosave failures through `FileManager.onAutoSaveError`; the UI
host shows the shared alert dialog, visible from either editor. Notifications
are once per storage-failure streak, reset after a successful autosave. Storage
and notification failures are logged; error reporting does not discover editors
through globals. Completed document/index writes emit `FileManager.onAutoSaveSuccess`;
the UI host injects `flashAutoSaveIndicator()` from `schematic/modules/ui-utils.js`.
The fixed 4px blue dot uses a 250ms retriggerable visibility window and app
styling. Success-indicator failures are logged separately: they cannot turn a
completed autosave into a storage-failure warning or cause it to be retried.
`onAutoSaveChanged` is the separate size/title update callback.

Storage writes only what the loader accepts. Open and recovery validate a project
with `validateEditableProject` (`project-format.js`); `FileManager` checks every
Save, Save As and autosave with `storableProject`, the same validation, and writes
the compact form it returns, so the check adds no copy. Schematic wire bonds may
target physical component pins or a Net label's virtual `conn` pin at its anchor;
both require an existing target and wire-node coordinates within the editor's shared
0.15 mm schematic connection tolerance (strictly less than the limit). Validation
preserves saved geometry rather than snapping nearby bonded nodes.
PCB pad bonds use the shared `validatePcbPadBonds` check on both open and storage:
the referenced physical pad must exist and its anchored track node must be within
0.001 mm of the pad centre. This also protects autosave from preserving a stale
pad attachment after a node has moved away.
A project that fails is not
written. Save and Save As report the `ProjectIntegrityError` through the save-failure
alert before any permission prompt or file picker, so the file on disk is not changed;
autosave keeps the last good snapshot and the UI host says why, once per failure
streak. Such a failure is an application bug, not a user error: the message carries
the validator's location and snippet for the report. `test-project-write-integrity`
covers these.
Successful Open and Open Recent clean up only the opened file's recovery
snapshot; Import preserves other recovery entries. Unrelated project backups
are never purged as a side effect of adopting another document.
Close is available from either File menu. It offers Save, Don't Save, and Cancel
for a dirty project; a cancelled, failed, or stale save leaves the project open.
Closing clears both editors and only the closed file's recovery snapshot, without
creating an autosave for the resulting empty untitled document. Choosing Don't Save
then returns to the welcome screen.

Restored file handles can leave Edge's write-permission query pending indefinitely.
Save bounds this query to five seconds, releases the operation guard on timeout,
and offers Save As through the file-access dialog. No write starts, and dirty state
and recovery data are retained. The subsequent user permission prompt is not timed
out. Recent-handle persistence failures are logged separately from document saves.

Browser idle time is not an edit-completion signal. Registered views may report
`isSectionEditing()`; `ProjectDocument.canSerialize()` uses that neutral readiness
contract without inspecting editor fields. Pending PCB and schematic edits block project
snapshots rather than silently saving committed geometry that differs from the
displayed preview. Autosave uses its idle scheduling and rechecks readiness
both before scheduling and at idle execution, leaving the pending revision
unsaved until commit/cancel makes it safe. Timer-only browsers use the same guard.
Manual Save/Save As report a snapshot failure through the save-failure UI
without opening or writing a file. Headless serialization is available.
This readiness policy is independent of the detached per-family preview
ownership described in [pcb-editing.md](pcb-editing.md#previews-and-projections).

The schematic view includes reversible numeric Properties previews, pointer
edits, pre-threshold splits, drawing, placement and inline text in this readiness
query. Numeric ownership is per editor rather than per DOM root, so replacing
Properties cannot hide an unfinished edit from save or history. Schematic
keyboard and ribbon Undo/Redo share a completion boundary: restore numeric and
pointer previews before advancing history, cancel placement/inline text without
advancing history, and leave in-progress drawing alone. Failed rollback prevents
history traversal. Escape, history and tool switches reuse the same pointer
rollback, including linked-wire snapshots and provisional shape conversions.

## Section Callbacks and Renames

Schematic history/dirty callbacks update their own UI, then call
`ProjectDocument.notifySchematicChanged()`. The project calls the registered
PCB's `onSchematicChanged()`; PCB never replaces another editor's callbacks.
Active edits use the 300 ms debounce, while hidden boards defer rebuilds.
Synchronization reads `project.schematicDocument`, not a schematic editor.
A missing project leaves synchronization pending; a project-owned model can
synchronize even without a registered schematic view. PCB-only edits do not
send schematic-change notifications.

PCB reference editing and footprint inspection use the project's narrow component
interface: `getComponentInfo()`, `validateComponentReference()`,
`createReferenceRenameCommand()` and `getNetlist()`. Queries return detached data;
rename commands expose only `execute()`/`undo()`, not an editor or live component.
`core/SchematicDocument.js`, owned by `ProjectDocument.schematicDocument`, owns
the schematic collections, component lookup/validation/rename, connectivity
queries and data-only loading/serialization. Editor `shapes`/`components`
accessors alias those collections, including replacements during load and clear;
there is no second entity store. Schematic property commands reuse the same
reference/field-text mutation helper.

Project rename commands perform the model operation and then notify the
schematic adapter to invalidate/render. PCB owns its dialogs, preview, history
entry and derived-display updates. The model can load, rename/undo, derive
connectivity and serialize without either editor or a DOM. Pure connectivity
queries live in `core/netlist.js`.
Netlist extraction resolves Net labels directly at posed component pins using
the shared schematic attachment tolerance. The component's model transform
accounts for rotation and mirroring. A direct label names the pin and its wired
net, suppresses that pin's default net and merges with other pins bearing the
same label. Wire attachment records referring to virtual Net-label pins are
not physical export pins; a coincident labeled component pin is recovered from
wire-node geometry. Queries do not rewrite authored wires or labels, and
conflicting direct labels surface an explicit error rather than picking a net.
Direct labels survive headless save/load and feed the same PCB pad-net and
dropdown sources as wired labels.
Explicitly named coincident pin contacts are stored in the optional
`schematic.directPinNets` array as `{ pins: [{ componentId, pinNumber }], net }`.
Only still-coincident contacts are saved; separating the pins removes the
name, and undo restores it. A named contact and its attached wire feed the same
netlist and PCB synchronization. Conflicting Net labels are rejected.
Component editing captures direct-label pin contacts before movement, retaining
those links only for the gesture or undo command. Labels and their field texts
follow posed pins before wires update; cancellation restores their before
states. Moving a label alone does not create a persistent cached attachment, so
the next component edit derives attachment from the label's current position.

## Serialization and Loading

`serialize(settings)` assembles the complete authored PCB section: stackup,
dimensions, design settings, optional panelization, entities and saved placements.
It applies compact aliases and save-boundary precision, returning a detached
snapshot; committed PCB positions already use 0.001 mm precision. Viewport preferences are an explicit
optional argument; the adapter's `serializePcb()` supplies them from the viewport,
but no editor-owned authored aliases are read. With no explicit preferences it
uses a detached snapshot retained during loading, preserving absent settings
without inventing defaults. Live viewport edits still belong to the view; the
loaded snapshot is a persistence fallback, not a second live viewport.

`ProjectDocument` always serializes schematic entities from `SchematicDocument`
and authored PCB state from `PcbDocument`. Registered views contribute only
`getViewSettings()`: current persisted view settings, or undefined before viewport
creation so loaded settings remain the fallback. A view cannot suppress or replace
model content by returning its own serialized section. The direct editor
serialization APIs remain available and delegate to their models.

The schematic model assembles shapes, components and deduplicated embedded
definitions. Same-name definitions share a saved entry only when their serialized
content matches. Imported and current-library symbol variants get distinct
project-local definition keys, preserving each instance's pin geometry, footprint
and model without renaming live library definitions. Generated keys avoid other
definition names and cannot shadow bundled components. The keys and original
library names survive save/reopen; the file format is unchanged.
Its view-settings adapter captures grid, paper size/orientation and
title-block settings, including detached title-block data. Current settings
override the loaded fallback only for the saved snapshot; saving does not mutate
either the fallback or live entities. Loading restores a file's title-block data
whether or not it has a paper size, so a project never keeps another project's
title block. Direct schematic serialization and combined
project serialization use the same model codec.
The registered schematic view implements `prepareSection()` using the model's
preflight and adopts those prepared entities during loading. Missing component
definitions therefore fail before document adoption, preserving the current
undo/redo stacks instead of reloading an unchanged document through rollback.
EasyEDA import emits native component types and maps part metadata to canonical
`defaultProperties.mpn` and `footprintName`, preserving it through native ZIP
and autosave round trips.

For preparation, load and reset, `ProjectDocument` uses the PCB model directly
when no PCB view is registered; registered adapters own model adoption and
presentation dispatch without double loading/clearing.
This works both with neither editor and with only the schematic editor.
`PcbDocument.serializeSection()` omits a genuinely absent/cleared PCB, but
preserves an explicitly loaded section even if it only contains metadata.
Fresh authored entities, placements, panelization or nondefault dimensions also
make a section persistable; retained design defaults alone do not. Supplying
current view preferences preserves settings-only section behavior
for an empty board whose viewport has been created, including after New.
Saving neither creates a viewport nor writes current preferences back into the
loaded fallback. The project saves current model state rather than caching a
serialized PCB. Best-effort serialized recovery uses the same model-owned
snapshot and captured view preferences; it is serialized recovery, not exact
rollback.

Attaching a PCB editor preserves already supplied design settings rather than
replacing them with local defaults. `PcbDesignSettings.hasAppliedSettings` records
successful updates; rejected updates do not suppress default restoration, and
New keeps the marker with the last-used values. A fresh model accepts
local defaults, including display-unit values from saved data. Binding always displays
the model's values without reading rounded controls back.
The same-footprint pad clearance exclusion is an optional boolean Design field
(`epc` in compact files). Files without it load with exclusion off instead of
inheriting an exclusion from the previously open project.
The optional `checkAngles` boolean (`ca` in compact files) similarly persists
the DRC angle checkbox; files without it load with angle checking enabled.
The first viewport restores the model's loaded grid preferences. Controls bound
before or after viewport creation synchronize from the live viewport, selecting
the nearest fixed grid preset. Later viewport checks do not
reapply the loaded snapshot. Initial control edits capture the requested value
before viewport creation can refresh the controls. A metadata-only loaded PCB is serializable through an attached editor before a
viewport exists.

## Export Naming and Open Rollback

PDF, Gerber, BOM and pick-and-place naming share `projectBaseName()` from
`pcb/modules/pcb-export.js`, using the owning project's `FileManager`. Unnamed
exports use `pcb` for PDF and `untitled` for manufacturing exports.
BOM and pick-and-place CSV downloads include a UTF-8 byte-order mark so
spreadsheet applications recognize Unicode values and manufacturer names.
BOM, Gerber, DSN and pick-and-place export failures (including empty exports) show an
error dialog. Successful exports use the shared status-message area, replaced by
new feedback or cleared after 15 seconds; cancelling a save dialog
shows neither an error nor a success message.
File Save and Save As keep their success toast rather than a status message.
Save failures show a dialog, including unexpected preparation/write failures;
the existing file-access recovery dialog still offers Save As.

BOM CSV follows EasyEDA's column order without Price: ID, Name, Designator,
Footprint, Quantity, Manufacturer Part, Manufacturer, Supplier, Supplier Part,
JLCPCB Part Class.
Placed parts are grouped by value, footprint and purchasing metadata, with
naturally sorted designators. Metadata comes from their schematic component
definitions and survives project save/load. Unknown fields stay blank; part
classes are stored snapshots. Prices are neither exported nor used for grouping.

Pick-and-place CSV follows EasyEDA's column order: Designator, Footprint,
Mid X, Mid Y, Ref X, Ref Y, Pad X, Pad Y, Layer, Rotation, Comment.
It resolves a detached layout from committed project placements, rather than
reading transient renderer data. Mid is the centre of the board-space bounding
box of pad-centre positions (ignoring pad sizes and non-pad artwork),
Ref is the original footprint origin (not its reference text), and Pad is the
pad with the lowest pad-number string, compared lexicographically as in EasyEDA
(for example, `10` precedes `2`; source record order is not used).
EasyEDA/LCSC header origins are retained in source units as `footprintOrigin`
and used as the footprint-local placement and rotation origin. Placement X/Y
therefore identify the same physical point as EasyEDA's Ref coordinates.
Pads, artwork and 3D model offsets are expressed in that same frame. Existing
pad-centred placement coordinates are not migrated. Older routed layouts using
origin-aware footprints can fail physical pad-bond validation and require
rebuilding in the source-origin frame. Older EasyEDA/LCSC footprints without
source origin data must be refreshed before exporting; missing geometry
or pads also fail explicitly instead of producing invented coordinates.
Coordinates are rounded to two decimal places, as in EasyEDA, and include an
`mm` suffix. Layer uses `T`/`B`, and Comment uses the
component value. The file remains comma-separated UTF-8 with a BOM, rather
than EasyEDA's UTF-16 tab-separated encoding.
The exporter converts the editor's Y-down coordinates and clockwise
rotation to Y-up coordinates and counter-clockwise rotation on both board sides.
Angles are rounded to two decimals and normalized to [0, 360). Bottom placement
is identified by the Layer column without additionally mirroring board coordinates;
user-mirrored parts are rejected. Assembly
suppliers may still require part-specific rotation corrections when their
library's zero orientation differs from the footprint's.

Open uses best-effort serialized rollback if a registered section fails to load
after preflight. The rollback can round or normalize geometry and does not
preserve Undo or selection, so load failures are still reported instead of being
treated as transparent recovery.
