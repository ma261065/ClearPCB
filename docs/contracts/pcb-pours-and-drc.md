# Copper Pours, Ratsnest and DRC

Part of the [module contracts](../module-contracts.md). Copper-pour commands and
live computation, ratsnest traversal, DRC checking and the DRC panel.

The authored object is `CopperFill`, and the UI/tool names use **Fill**. This
contract uses **fill** for the authored outline and **pour** for the computed
copper polygons derived from it.

Copper-fill add/remove/modify operations live in `core/pcb-fill-commands.js`.
Collection commands use the model-owned `PcbDocument.boardShapes` array;
modification applies authored state to a `CopperFill`. Undo snapshots deeply copy
outline points, per-node radii and per-segment curvature. These commands do not
calculate pours or update connectivity. The
`pcb/modules/copper-fill-commands.js` adapters synchronously refresh pours,
selection and Properties after accepted fill commands by calling the fill owner
modules directly. `copper-fill-edit.js` owns selected-fill Properties rendering
and refresh, while `fill-refresh.js` owns computed-pour scheduling, terminal
disposal, cached rerenders and clearing the rendered fill layers.

`commitFillEdit` in `pcb/modules/copper-fill-edit.js` is the
command-preparation helper for fill-specific callers. Interactive fill editing
uses the shared board-shape edit profile rather than a separate path editor.
`pcb/modules/board-shapes.js` owns the edit profile and displayed-copy maps;
`board-shape-drag.js` owns vertex, segment, bulge, circle-handle and
whole-object drags; `board-shape-properties.js` owns shared property-preview
transactions; `board-shape-render.js` owns shape rendering; and
`track-shape-conversion.js` owns track/shape conversion. The fill profile supplies
only the `CopperFill` copy/snapshot, fill lock/visibility checks,
`ModifyFillCommand` / `RemoveFillCommand`, copper-layer rendering and fill
validation. Pointer and property previews operate on detached `CopperFill`
copies resolved through the same displayed-copy maps as board shapes, so
`boardShapes` and the computed-pour weak map are canonical. Overlay deferral
suppresses computed-pour rerenders during previews; accepted fill geometry
settles into one `ModifyFillCommand`, and cancellation, no-op, invalid edits,
command rejection, deactivation/load and missing targets restore or remove
preview artwork without authored rollback. Grouped fills use the shared
mixed-group projection described in
[pcb-editing.md](pcb-editing.md#previews-and-projections).

The fill panel's number fields (corner radius, size, diameter, node radius,
bulge and geometry kind) use the shared board-shape property-preview transaction
with fill-specific field IDs/labels. Each spinner step redraws the dashed outline
from a detached copy, while the copper waits under the same overlay deferral.
The settled run commits one `ModifyFillCommand` and the pour is recomputed then.
The panel's `fill` property editor commits or cancels a live outline when the
panel is replaced, the layer is locked or the editor is left, so the deferral is
never left on (`test-fill-property-preview`).

Overlapping pours on the same layer never share copper unless they are on the same
named net, which merges them. Otherwise the earlier pour in document order (the older
one) keeps the overlap, and a later pour flows around the copper the earlier one
actually poured, keeping the clearance. A later pour can therefore still reach its own
net's copper inside an earlier pour's clearance holes. Two pours without a net count
as different nets. `computeFillPolygonsInOrder` (`copper-fill-geom.js`) computes pours
in that order and hands each one its predecessors' results (`ctx.poured`). The live
refresh, the fill worker and fabrication snapshots all use it; a pour computed
alone avoids its predecessors' outlines (`test-copper-review`).

Stroke clearance capsules from each track, curved board shape or copper text
are unioned in batches of at most 32 before the board-wide pour difference.
This preserves the authored stroke widths and clearance margins while avoiding
hundreds of thousands of overlapping clip vertices on boards with dense copper
text or sampled curves. Text clearance halos use the same batching helper.
`test-fill-stroke-batching` checks the clip workload reduction and compares the
poured region against the original individual-capsule calculation.

A pour voids other-net pads with their clearance. A pad on the pour's own net gets a
thermal relief: its clearance ring is voided too, except for four spokes along the
pad's own axes. The spokes follow its width, height and rotation, so each one reaches
the pour past the pad's edge whatever its aspect ratio or angle
(`test-thermal-relief-pad-axes`). A spoke is kept only if its copper runs unbroken
from the pad out past the relief rings into pour copper. A spoke that would end in
another net's clearance, a cutout or beyond the pour outline is voided with the ring,
so the pad never carries a dangling stub. A pad none of whose spokes can connect is
simply isolated by its ring. Pours read pad layers from `resolveCopperPads`, which
gives footprint and free pads the same board copper-layer ids, so free SMD pads receive
the same relief or clearance on their copper layer (`test-free-smd-pad-pour-layers`).

Live computed pour polygons belong to `pcb/modules/computed-fill-cache.js`,
an identity-keyed weak map outside authored `CopperFill` entities. SVG, flat 2D,
3D, DRC, routing contacts, net propagation and ratsnest consumers read the same
results. Null means no completed result; an empty array means a successfully
computed empty pour. Previews retain the previous complete result, and so do
outstanding refreshes of a pour whose own geometry has not changed (a neighbour
moved, or the pour changed net or lock). A `ModifyFillCommand` that reshapes or
moves the pour, on its layer, clearance or any other copper-affecting setting, drops
its result instead, so copper computed for the old outline is never drawn at the new
one: until the recompute lands the pour shows its outline
(`test-fill-copper-invalidation`). Failed computations retain settled artwork, leave
refresh debt pending and report the error rather than displaying an empty or partial
pour.

A pour drag moves only the outline: ratlines and connectivity keep reading the
canonical pour's computed copper, which stays put until the drop recomputes it, so
the drag does not rebuild ratlines on each move (the board-shape profile names the
nets a copper shape's drag session redraws; the fill profile names none). The drop's command
recomputes the pour and redraws every net (`test-pour-drag-ratsnest`). Pours loaded
from a file are computed in the fill worker, so the main thread loads its geometry
library lazily; a pour drag starts that load, so the first drop after opening a
board does not wait for it.
Clones and loaded replacements do not inherit results, even with equal IDs.
Detached fabrication snapshots intentionally retain their own `_computed`
transfer field and recompute from captured authored geometry rather than using
the live preview cache. Entity-level presentation methods and other derived
caches stay separate from the computed-pour weak map.

Scheduled live pours use `pcb/modules/fill-worker-client.js` and the module
worker `fill-worker.js`. `fill-worker-geometry.js` captures detached,
full-precision model inputs; image artwork is represented by its physical frame,
matching the computed-pour engine. The service allows one active job and one
replaceable pending job. Generations, document/fill identities and lifecycle
cancellation reject stale results; preview deferral retains settled holes.
`fill-refresh.js` stages complete SVG results off-DOM before handing them over,
owns the terminal disposed state after `PCBApp.dispose()`, and reuses cached
results for selection-only rerenders.
Direct command recomputation is synchronous; missing Worker support and
reported transport failures use the synchronous fallback. Deactivation/load
cancel live work, while terminal disposal prevents restarting the service.
Snapshot capture, rendering and derived connectivity still run on the main
thread; offloading clipping alone is not an end-to-end latency guarantee.
The worker also transfers full-precision region/triangle bounds and earcut
indices. Validated preparations attach only to the exact successfully adopted
region identities; mutable authored shapes retain value validation, and
unprepared synchronous regions retain lazy triangulation. DRC reports pending
or failed refreshes even when settled display geometry is retained, rather than
treating that older cache as a current successful pour.
Shared spatial pair sweeps compact expired entries in their active
arrays instead of allocating filtered arrays for every item. Stable pair order,
one bounds lookup per input and inclusive clearance/tolerance comparisons are
preserved for both single-set and cross-set consumers.

Ratsnest and bonded-Net traversal prepare contact geometry once per synchronous
pass and share it between spatial filtering and exact contact tests. Resolved
track segments use pass-local contact descriptors without authored-shape cache
snapshots. Mutable board shapes still use value-validated cached geometry.
Physical pad/via contacts also reuse detached contours and lazy triangulation
across passes after exact posed-outline, position, radius, drill and slot
comparisons. The app-owned weak cache retains only the latest completed pass,
rejects reuse across document identities and drops absent terminals. Net and
layer membership are rebuilt separately; matching terminal IDs alone never
establish geometry validity. Prospective boards from `copperBoardWith` seed their
contact pass from the source editor, retaining the same exact-input checks.
Validated worker regions and internally owned terminal regions additionally
retain weakly cached spatial ordering for their immutable triangle contacts.
Prepared cross-sweeps merge these orders without repeatedly boxing or sorting
the same triangles, while sharing the generic sweep's expiry/overlap logic.
Reinstalling prepared geometry invalidates its ordering; arbitrary mutable
contacts still use the ordinary lazy-capture sweep.
Region/region checks conservatively filter ordered triangles against the other
contact's bounds before sweeping. Fully contained orders bypass filtering;
candidate arrays contain the records being swept, and no persistent candidate cache or
additional worker payload is introduced.
Immutable regions also cache contour-boundary orders. A region or single stroked
segment wholly inside a hole is proven disconnected before triangle comparison
when no boundary contact is possible. Overlapping edge bounds use the existing
exact segment contact test, including stroke width and contact tolerance.
Boundary contacts and outlying bores retain the exact triangle narrow phase.
This avoids expensive pad/pour triangle scans across existing clearance holes
without changing layer, Net or contact decisions.

Each DRC distance checker owns one immutable physical snapshot. It caches hole
bounds to reject unrelated contours and prepared boundary-edge ordering to avoid
Cartesian edge scans. Candidate queries conservatively include outlying bore
edges; equal-distance markers retain the original edge-pair order even though
the sweep visits candidates spatially. Short connectivity is skipped only when
fewer than two named nets exist; clearance, unassigned copper, ring validity and
unrouted checks still run.

Short detection uses physical copper contact for every feature family, whether
or not copper-removal artwork is present. Track segment interiors and stroke
edges touching a different named net report a short, not zero clearance.
The same distance checker covers pads, Via annuli, curves, shapes, pictures and
computed pours; opposite copper sides do not connect without a plated bond.
Net hover likewise joins coincident track nodes only on a shared incident edge
layer, unless a Via bridges the layers.
One short report represents each physically connected group of distinct named
nets. Disconnected groups with the same net names have distinct result IDs;
clipped islands sharing primitive IDs retain their identities when unchanged
tracks or removal shapes are reordered.
Same-footprint pad clearance is checked by default. The checkbox at the top of the DRC panel
sets `excludeSameFootprintPadClearance`, persisted in project Design settings
(compact key `epc`). Older files missing the field load with exclusion off,
independently of the previously open project's preference. Direct checks, worker
snapshots and live pair markers use the same rule. Enabling exclusion skips
clearance only between pads with the same non-null component identity, including
their surviving copper-removal fragments. Standalone pads, external copper and
shorts are never exempted by this setting. The panel discloses the exclusion even
when the result is otherwise clear.
Named-net contacts in a shorted group are not repeated as zero-clearance
errors, but positive-gap violations and unassigned-copper clearance remain.
No Net copper can bridge named nets without being assigned a new net.
Full and live pair markers share physical-witness selection and prefer the
contact nearest the selected short when an entity pair has multiple contacts.

The Design tab's Track Width, Via Diameter and Via Drill values also define
minimum sizes for DRC. An undersized authored track edge produces one error,
including curved edges with many sampled segments; its actual per-edge width
takes precedence over the track-wide default. Via diameter and drill are checked
independently, alongside the existing annular-ring checks. Equal-to-minimum sizes
pass within the shared 0.0001 mm numerical tolerance. These checks inspect
authored dimensions, not copper-removal fragments, and do not resize the objects.
The problem list groups these errors under Minimum Sizes with location markers.
Direct callers may omit size rules to run only the existing checks; a supplied
size rule must be a positive finite number. Scheduled and direct editor checks
always use all routing values in millimetres, regardless of display units, and
worker snapshots retain their full precision.

With Check Angles enabled (the default), DRC reports an Angles warning for each
authored track edge whose endpoint direction is between 0.05° and 3° inclusive
from horizontal, vertical or a 45° diagonal. Smaller deviations pass, and
warnings show the track angle in the same signed, one-decimal format as the
tooltip, followed by its deviation from the nearest alignment. Curved edges use the direction
between their endpoints, while their marker sits on the rendered track. The
check does not modify track geometry and runs in direct and worker checks. The
checkbox at the top of the Angles results section persists with the project and
as the last-used design default. Disabling it immediately removes angle warnings
without restarting an unrelated check; any in-flight result also respects the
current setting. Re-enabling it schedules a fresh check.

The 0.050 mm minimum Via annular ring is shared with Design validation and the
autorouter. Settings updates and loaded settings require diameter >= drill +
0.100 mm; invalid combinations are rejected atomically, not migrated or clamped.
The routing session validates before consuming input or launching a worker.
The result adapter also rejects incompatible requested Via dimensions before
building model objects, preventing the Via constructor's drill clamp from
turning a requested drill into an undersized, ringless result.

Scheduled live DRC uses `drc-refresh.js` and a module worker. The
results panel keeps all category headers visible even when empty, with the
same-footprint exclusion under Clearance and Check Angles under Angles. Track
labels in results identify the affected edge's Top or Bottom layer. It
counts errors and warnings together as problems in both the ribbon button and
the results panel, without severity-specific colors or icons. All findings have
red list dots; both status indicators show a red cross for any problems.
The count remains in
the fixed-height summary row. The summary count has a green circled tick for
zero problems or a red circled cross for any problems, including warnings;
the icon remains blank until the first result. The panel shows a checking spinner
while a check is pending, keeps previous findings available and labels their
count as previous during checks or failures. Before the first result it reports
that there are no results yet. Failures are shown instead of spinning
indefinitely. The
`drc-worker-inputs.js` capture supplies detached, full-precision physical geometry
and neutral ratline data; the worker imports no editor, storage or network code.
Ratsnest rendering publishes that neutral data instead of making DRC recover
connectivity from SVG attributes. One active and one replaceable pending request
bound queued work. Revision, document/collection, pour-cache and ratline ownership
checks reject obsolete results; previews and unsettled pours defer adoption.
The UI explicitly shows checking or failure while retaining settled results and
selection. Replacement/deactivation cancel work; terminal disposal prevents
restart. Direct checks, missing Worker support and reported worker failures use
the same synchronous calculation. Failed capture/calculation does not replace
previous results with an empty successful report. Capture, transfer and result
rendering remain main-thread work, so offloading is not a zero-latency guarantee.

`pcb/modules/drc-state.js` owns the editor-scoped DRC presentation, ratline
cache and disposal flag. The editor creates the `DrcPresentation` once, in
`initDrc`, and the module supplies its capabilities. The presentation owns the
DRC button's live label, icon and expanded state: ordinary ribbon refreshes must
not restore its initial Checking text or collapse its accessibility state.
Refresh, status and
marker paths use it only if it exists (`peekDrcPresentation`), so code that
never set DRC up (fixtures, hidden loads) has no DRC to update. `pcb/modules/drc-presentation.js` owns the DRC panel, grouped
list, selected violation identity, collapsed groups, pending/error display and
viewport markers. It also owns Design-tab activity, DOM listeners and
suspension/disposal. Its capabilities request refreshes, resolve the selected
copper pair, collect neutral ratlines, clear board selection and access layer
groups and the limited viewport
navigation interface.
The owner accepts injected DOM for independent tests and never receives
`PCBApp`. The scheduler/checker publishes through thin editor adapters; it does not own
list selection or marker elements. Calculation and worker generation rules stay
in the DRC modules.

Selected short/clearance markers also have a lightweight live-preview path.
Their reports carry a serializable pair of stable copper-entity references.
`resolveDrcPairMarker` reads the displayed preview collections, resolves only that
pair's copper (plus applicable copper-removal artwork), and reuses the full DRC
distance checker, layers and clearance tolerance. The marker follows the current
contact or insufficient gap, disappears when the pair clears, and reappears if
the conflict returns. A short's marker also stays visible while the pair separates but
still violates clearance. Unsettled selected pours have no live marker until
usable geometry is available; the full result remains pending.
`DrcPresentation` coalesces marker checks to one animation frame and keeps the
preview separate from the authoritative results/list/status. Closing, replacing
results, deactivation and disposal cancel queued marker work. Pan/zoom uses the
same preview marker and cannot resurrect a temporarily resolved conflict.
The leader SVG lives outside the translated pan wrapper. Its endpoint uses
world-to-screen coordinates relative to the fixed canvas host, and the viewport's
pan-frame callback refreshes it without redrawing the board SVG.
Normal DRC still rechecks the complete board after commit/cancel and pour
settlement. Incomplete-connection markers retain their ratline-follow
path; this does not perform whole-board DRC on every pointer event.

Published fill-region identities are preserved, so their triangle contacts and
bounds can be reused rather than rebuilt for every candidate pair or unchanged
connectivity pass. A newly computed region has a new identity; replacing a
shape's region also invalidates its resolved contact. Hole geometry and physical
contact tolerances keep the same inclusive comparisons.

`CopperFill.captureCopperGeometry()` captures the model's resolved boundary as
detached, full-precision data. It reuses `getOutline()` for circles, rounded
corners and bulged edges rather than substituting the authored control polygon
or the file serializer's rounded coordinates. Fabrication adds its `_computed`
field after capture; the model neither reads live pour caches nor computes pours.
Boundary snapshots can be edited or transferred without changing the live fill.
