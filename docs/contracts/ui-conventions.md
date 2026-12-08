# UI Conventions

Both editors' status bars align labels, monospace values, hints and filenames
on a shared text baseline rather than vertically centering their different font
boxes. The status bar retains its 24 px height.

The component search in each Home ribbon searches the active editor by reference,
value, component name, part number and component properties. Choosing a result
clears the search, selects the component and centers the view on it; PCB results
include only placed footprints.

The PCB status bar shows contextual tips, explicit messages and progress, not
a tool/layer summary. Tips and explicit messages share one status area: a new tip
or message replaces the previous feedback. Repeated refreshes of an unchanged
tip do not overwrite newer messages. Explicit messages expire after 15 seconds
unless replaced; contextual tips remain while applicable. Filenames are not
truncated to make room for a separate export message.

Placing a NetLabel directly on a schematic pin names that pin's PCB net without
requiring a wire. If the pin already has a wire, the label names the connected
wire net too. Same-named labels join their pins, and the label spelling is
preserved in PCB net menus. Moving or removing the label restores the remaining
wire name or the default single-pin net on the next schematic-to-PCB sync.
Dragging a standalone NetLabel by its symbol or connection anchor uses the same
0.5 mm pin snap tolerance as placing a new label or picking up a wire at a pin.
Active wire routing and wire node/segment dragging use a millimetre-based pin
approach radius: 0.5 mm through 1000% zoom, reducing linearly to 0.25 mm at
5000%, and remaining 0.25 mm above that. Component placement retains its
separate magnet.
Snap probes
use the raw projected connection point before grid quantization, exclude the
label's own virtual pin, and move the connection point exactly to the highlighted
target. Already wire-connected whole-label drags retain sticky-wire behavior.
NetLabels directly on component pins follow the pin when the component moves,
rotates or flips, including live drag, Escape and undo/redo. Their visible text
travels once with the label, and wires owned by that label follow afterward.
Contacts are captured from authored geometry before each edit, so dragging a
label off its pin detaches it without persistent attachment metadata.
During component dragging, yellow snap dots indicate potential new connections
for free pins only. Pins already attached to wires, including wires attached
through a direct pin NetLabel, are excluded from the connection magnet; their
sticky wires still follow normally. The component's own pins and other moving
pin owners cannot become snap targets.
Component dragging shows only collinearity feedback when an attached wire's
dogleg straightens and can be eliminated, not H/V indicators for automatically
orthogonal wire stubs. Straightening targets use stationary wire nodes beyond
sticky bridges. Guides are rebuilt after the final snapped movement; moving
owners are not fixed references.
The generated bridge path and the stationary continuation must share the same
straight direction. Aligning a pin stub with a corner that still turns, or
doubles back, does not qualify for collinearity feedback.
When a pin-side dogleg straightens, its indicator covers the complete
straightened prefix, including intermediate stationary nodes. It stops at the
next bend, branch, pin attachment, curved edge or reversal; later unrelated
doglegs do not suppress feedback for that useful straightened section.

Both editors offer only Fit, not a separate Default view action. Outside text
and Properties inputs, Home activates Select, opens the active editor's Home tab and fits its
content using the same operation as the Fit button. Native Home-key cursor
movement and inline text selection remain unchanged.
Help lists Home for Select, Home-tab navigation and Fit. Space does not fit the
view when nothing is selected; its object rotation and routing Via shortcuts
remain unchanged.
Schematic and PCB Fit use the same bottom-left alignment: the left margin is
10 mm from the left ruler's inner edge, and the bottom margin is 10 mm above
the viewport bottom. The origin is included in the fitted bounds, and zoom
selection excludes the ruler area so content remains visible. PCB panels retain
their extra top clearance. An empty schematic retains its 100% initial zoom
with those same margins. With rulers hidden, margins start at the viewport edges.

When only components are selected, both editors show:
“Tip: SPACE to rotate, X for horizontal flip, Y for vertical flip”.
The hint clears or changes when selection changes to other object types.

Object actions offered by a context menu are also available in Properties for
the same object or focused node/segment, with the same eligibility and lock
restrictions, except for whole-object Delete in a focused-node menu.
The two surfaces reuse action builders and command handlers.
This includes splitting nodes/junctions, disconnecting wire pins, converting
segments, deleting a part or the whole object, detaching text and viewing a
component's 3D model. Properties conversions commit the new segment geometry
without picking up its bulge handle; context-menu conversions retain their
existing floating-handle interaction. Split actions retain their drag workflow
from either surface.

Object context menus end with `Delete <object>`, including when the pointer is
on a node or segment. The entry is disabled for locked objects; the PCB board
outline has no whole-object Delete entry. PCB components and their references remain owned
by the schematic, so their Delete entries explain that restriction. Properties
uses the bin icon and `Delete` for whole-object actions, while focused node and
segment actions retain their distinct labels. A direct pin junction is a
derived connection, not a removable wire, so its Delete entry is disabled.

In the schematic, one blank-canvas click clears the selected shape even after
refining its node or segment. Suppression of a refinement's native click is
limited to that gesture, including when rerendering removes the clicked SVG node.

Node dragging can snap both adjoining segments at once: H/V–H/V intersections
and nearby H/V–45° intersections from different neighbours are supported. A mixed
intersection must be within the normal snap distance, so distant intersections
do not pull the node away. Hard connection targets and collinear snapping retain
priority; Shift bypasses alignment snapping.
Wire endpoint dragging composes compatible hard targets with alignment
constraints. For example, snapping onto a horizontal wire segment preserves a
vertical incident-wire guide and lands at the segment/axis intersection.
Yellow hard-target feedback and compatible axis guides remain visible together;
an incompatible point target does not move merely to satisfy an axis guide.
Two schematic wires that cross through both segment interiors show a local
crossover cue on the visually upper wire: two canvas-colored one-screen-pixel
strokes run
parallel just outside its edges. There is no local wire overdraw or foreground
box; the already-rendered wire remains visually continuous during hover/selection.
Normal visual stacking follows document render order, while selecting a wire
raises it and moves the cue to its edges.
Schematic shape hover and selection use a six-screen-pixel margin outside the
rendered geometry at every zoom; there is no additional fixed 0.5 mm margin at
high zoom.
While placing a component-only schematic paste, the normal component-placement
shortcuts remain active: Space rotates right, X flips horizontally and Y flips
vertically. The preview and placed component use the same transform, and each
new paste starts from the copied orientation.
Dragging a wire segment computes collinearity from the rigid translation of
both segment endpoints. When that translation makes the moved segment and an
adjoining stationary segment collinear, the usual blue dotted collinearity
guide is shown; node dragging is not required. If the intervening dogleg
collapses to zero length, the coincident bend remains a valid collinearity
transition and the guide extends through the stationary straight continuation.
Separate side strokes avoid crosswise end caps at every zoom, including 5000%
and 10000%. They span the complete rendered width of the crossed wire rather
than truncating at a fixed screen length. At an angled crossing, each side
stroke is shifted to the actual intersection of that overpass edge with the
crossed wire. The cue is confined to the crossing, ignores pointer input and
does not change connectivity.
Crossings at authored nodes, shared endpoints and T-junctions have no cue.
Direct contact between pins of two physical schematic components shows the same
green junction-dot visual used for wire-to-pin connections. The dot is derived
from the coincident pin geometry, ignores pointer input and disappears when the
components separate.
A NetLabel attached directly to a component pin shows the same green dot at the
pin. It is likewise presentation-only and follows the label's derived geometric
connection.

PCB track net tooltips show the angle of the nearest visible segment before
the net name, for example `45° - Net0001` or `-45° - Net0001`. Angles are counterclockwise from
horizontal in board coordinates, normalized to −90–90° independently of drawing
direction: rising diagonals show 45°, falling diagonals −45°, and verticals 90°.
Angles are rounded to one decimal place when needed. Curved tracks and rounded
corners use the hovered authored edge's endpoints, as does DRC. Other copper
tooltips retain just the net name.

The flat 2D board viewer pans and zooms a cached transparent board image, leaving
its background fixed. Dragging with either the left or right mouse button pans
the view; the right button does not open a browser context menu.
Pointer moves and wheel events coalesce to one
animation-frame bitmap draw and do not rebuild copper, mask, silk or hole
geometry. Zoom keeps the world point under the cursor fixed and scales the
cached image during the gesture. A normal redraw on pan release or after 300 ms
without a zoom change restores full detail. Board/display/resize changes
invalidate the navigation image and cancel pending zoom settlement.
Normal renders retain the transparent artwork, so the first pan or wheel event
does not build a new image. Opening the viewer slides the panel and loading
indicator into view before preparing the initial artwork; selecting a 2D side
updates side and board data in a single render.
The opaque panel backdrop and initial 2D canvas background are painted before
the opening slide, preventing the underlying editor from showing through
behind the loading spinner.
The 2D and 3D views have independent loading overlays. Loading 2D must not
suppress the first 3D build's spinner; switching views hides the other view's
overlay without clearing its pending loading state.
The experimental Render view shares the same panel and starts with an orbitable
wireframe-style edge preview: solid muted board/component shapes occlude hidden
edges; coplanar triangle edges and copper/pad/mask/silkscreen artwork are omitted.
This simplification affects positioning only; rendering retains the full detail.
A labelled Samples slider selects an integer from 1 to 256, defaulting to 200
for a new panel, with a live numeric readout. Output selects 512, 1024 (default)
or 2048 pixels on the longest edge, preserving the preview's aspect ratio and
framing independently of panel size. Optional High Quality (off by default) renders at
twice the width and height, then high-quality downsampling produces a PNG at
the selected output dimensions. This costs approximately four times the work.
Background selects Light or Dark (default). Light uses a reflective grey studio
floor with board reflections; Dark uses a rough charcoal floor bright enough
to retain visible contact shadows. Both floors have a rough-paper texture
with isotropic granular colour, normal and roughness maps, tiled at a fixed
12 mm scale independently of board size. This adds no floor geometry.
The choice is locked during rendering and
survives view switches/pop-out. Changing it in View only affects the next render,
preserving the current image and PNG export; Adjust previews its background.
Floor reflectivity selects 0–100%, default 50%, with a live numeric readout.
It controls the physical floor's reflection strength, independently of roughness:
0 suppresses reflections, while 100 reflects scene geometry. Dark limits
the floor's specular response so the sky fill does not wash charcoal into grey.
This is an artistic
control, not a literal percentage of reflected light. It is greyed out/locked
during rendering, persists within the panel, and affects only the next render
when changed in View. Object materials and lighting are unchanged.
Floor roughness selects 0–100% with a live readout: lower values produce sharper
reflections, higher values a matte floor. The default preserves the current studio
finish (69% Dark, 64% Light) until customized; a custom value survives studio/view
switches and pop-out. At 0%, all floor grain maps are disabled for a flat,
mirror-smooth surface. Above zero, grain maps return and normal-map strength
fades with roughness up to the preset's normal strength. The control is locked while busy,
and changes only the next render when adjusted in View. Board finishes are unchanged.
Soldermask gloss selects 0–100%, from matte to glossier, with a live readout.
The default 50% retains the existing mask finish. This is an artistic control,
not measured reflectance; it adjusts only the Photo View mask finish, without
changing its colour, opacity, copper visibility, or editor materials. It is
locked while busy, persists within the panel, and affects only the next render
when changed in View.
Unsupported GPU dimensions are reported rather than silently reduced.
There is no fixed internal pixel-count cap. Output 2048
with High Quality can therefore trace up to 4096 by 4096 pixels if the GPU's
texture, renderbuffer and viewport dimension limits allow it. Chunking limits
each draw, but full-image buffers still consume memory at the internal output
size; large outputs may exhaust GPU memory or cause a driver reset.
Ray-tracing and final denoising draws cover at most 256 by 256 pixels.
Keep this conservative limit to reduce GPU timeout risk; larger 512-pixel tiles
have caused failures, even though they reduce scheduling overhead.
A cancellable GPU fence is awaited between chunks so the CPU cannot queue up
an unbounded backlog. Final denoising accumulates into a depth-free HDR target
across chunks, with tone mapping applied only when presenting the result.
The rendering canvas does not allocate MSAA buffers: path-traced edge quality
comes from sampling and supersampling, not raster MSAA.
All quality controls are disabled during preparation, sampling and finishing.
Samples, Soldermask gloss, Floor reflectivity and Floor roughness occupy successive slider rows, with Output,
High Quality and Background below them. No separate mode label is displayed.
The samples slider is visibly greyscale/dimmed, including its numeric label. Changing
them after a render affects the next render without discarding the current
image or changing its exported dimensions. Settings survive view switches and
pop-out within that panel.
Render lazily loads the local GPU path tracer and refines an image to the selected
sample count. Only the lightweight positioning preview follows the panel size
(capped at 1024 by 768); returning to positioning restores that smaller buffer.
Stop interrupts preparation or sampling. With at least one sample, it waits
for queued GPU work and runs the final denoise before making the partial image
available as PNG. Progress shows "Finishing up…" while this runs. Save and
interaction remain locked until finishing completes. Saving reuses the
processed result without running another denoise or path-tracing pass.
Naturally completed images with at least four samples receive a small
edge-preserving GPU denoise pass; PNG export uses the same processed image.
The denoiser excludes non-finite input samples and reconstructs invalid centres
from valid nearby pixels. A footprint with no valid samples remains unresolved.
There are three modes: Adjust shows the interactive wireframe; Render draws the
image with the camera locked; View shows the fixed completed or stopped image.
The ribbon group is "Views", with "2D View", "3D View" and "📷 Photo View"
entries, with the visible view's button highlighted; the photo panel action
button is "Render".
The Photo pop-out title is "ClearPCB — Photo View", including after switching
back from another board view.
The Render action button becomes Stop during preparation and sampling, then a disabled
"Finishing…" button during denoising. Another Stop cannot interrupt finishing
or start a second denoise. Stopping before the first sample enters View
immediately and explains that no image is available to save.
From View, Render starts a fresh render with the same camera, while Adjust
discards the image and returns to the wireframe. Adjust and Fit are disabled
during rendering; Fit is also disabled in View. Clicks, drags and wheel events
cannot change the camera or discard an image in Render or View, including any
gesture or eased zoom already in flight when rendering starts.
Resizing preserves render dimensions, framing and mode; the fixed image is
scaled to fit its panel. A board edit invalidates the snapshot and returns to
Adjust. Closing/hiding Photo View stops sampling and hides the window without
waiting for finishing. With at least one sample, queued GPU work and denoising
finish in the background, including after closing a pop-out. Reopening during
finishing shows its progress and keeps Save locked until the image is ready.
Switching to 2D/3D cancels active work, including denoising, without starting
additional GPU work. Returning does not discard an unchanged snapshot.
Progress includes elapsed time as minutes:seconds, starting with preparation
and including sampling and finishing. It updates every second even while
waiting for GPU work, includes finishing after Stop, freezes on completion/error,
and resets for each new
render. Adjust clears the timer. Hiding retains the timer until background
finishing completes; disposing the panel clears it immediately.
The bottom Photo status strip also acts as a subtle progress bar, filling behind
the readable status text in proportion to completed samples, including partial
tile progress. Finishing retains the sampled fraction; a stopped partial image
retains its partial fill. A fully sampled image fills the strip, while Adjust
or an error clears it. The text remains a polite live status announcement.
A small decorative spinner precedes the status text in Render mode, including
preparation and finishing. It disappears in Adjust/View or after failure, and
remains stationary when reduced motion is requested.
The spinner is a persistent, separately composited transform animation; progress
updates replace only the adjacent status text, not the spinner element.
Each GPU wait is limited to 60 seconds, including Stop finishing and denoising.
Sampling or shader compilation that makes no progress for three minutes also
fails visibly, even if GPU fences keep completing. Fractional tile progress
resets that sampling deadline; total render time is not limited.
Failures stop the elapsed timer, unlock Adjust controls and disable saving,
with a visible error suggesting reload, lower resolution or disabling High Quality.
Cancellation removes pending GPU waits without reporting a timeout afterward.
WebGL error flags and context state are checked during render preparation/setup,
before GPU waits and after they complete, and when presenting or exporting a
finished image. Denoising also checks its bound framebuffer for completeness.
Detected errors report the operation, sample count, internal render dimensions
when available, and WebGL error names. They invalidate the image, cancel pending
work and release denoising targets; they are not retried into a potentially
corrupted accumulation. Error-flag draining is bounded to avoid a faulty driver
blocking the UI. These checks do not detect pixel artifacts or invalid shader
calculations that produce no WebGL error.
Render snapshots expand RGB vertex colours to RGBA with alpha 1 before scene
merging. Existing RGBA alpha is preserved, and no colour-space conversion is
performed. This keeps authored board/component colours compatible with the
studio's generated RGBA attributes regardless of mesh ordering; editing
geometry is never modified.
Scene merging must also preserve component material groups and their offsets
in the combined material list, independent of mesh ordering. Metal shells,
plastic inserts and markings must retain their own inferred finishes across
repeated renders.
Hiding or closing the panel stops sampling. Render geometry and approximate
physical materials are independent snapshots: micron-scale paint-layer spacing
for ray tracing must never alter the interactive 3D or fabrication geometry.
The path tracer's coordinate-scaled ray-origin offset must not step across
these layers after transparent solder-mask hits; full copper coverage must
remain visible beneath the mask across the board.
The offset also has a 10 nm minimum to prevent self-shadowing on the floor
near the coordinate origin without crossing micron-spaced layers.
Triangle intersection edge tolerance must not accept hits behind the ray origin:
doing so re-hits the surface near zero coordinates and produces a square shading
artifact on small blank boards. Board and nearby floor shading must remain unchanged when the
board, camera and studio are translated together.
The render uses the selected studio floor with soft contact shadows, three area
softboxes plus a weaker right-edge window, a focused highlight light and a local
procedural HDR environment. The floor is hidden while
positioning and moves behind the board for underside renders; studio geometry
must not affect Fit framing or camera bounds. The broad, slightly warm rear-left
window key stays outside both the direct and floor-reflected camera frames.
Its finite area produces spatial falloff and bright gradients
on metal. A slightly cooler right-edge window adds softer spill at less than half
the left window's source intensity, with a narrower source. Both windows remain
off-camera, including on a mirror-smooth floor. All four area lights move
horizontally outside both frames while retaining their height and distance-compensated
intensity. Window intensity also compensates for the shallower illumination angle
after sideways movement. Windows move outward along their own side, retaining
the rear-left key and rear-right fill directions. A broad, low front fill reveals the front substrate edge and connector
faces without competing with the main windows. Weaker cool fill/rim lights preserve
contact-shadow contrast without competing, similarly strong cast shadows.
The spotlight's reduced intensity and wider source keep it a diffuse accent rather
than the dominant source of board illumination.
Neutral ACES exposure preserves highlight colour and avoids washing out
the mask and metal finishes.
A soft-edged spotlight targets the camera-relative front-right of the viewed
board face. Its direction mirrors the viewing direction about the board normal,
producing a localized specular highlight in the mask's clear coat, not merely
brighter diffuse illumination. Source radius and clear-coat roughness broaden
the visible sheen; widening the beam alone mainly changes the illuminated
footprint. It has no visible rectangular emitter.
The HDR environment supplies smooth hemispherical fill and a subtle warm
directional gradient, not duplicates of the physical light panels. The copper
fill is retained without duplicating the window's energy. The floor retains
board reflections and directional illumination, not rectangular lightbox images.
Render-only physical materials
distinguish satin solder mask with a subtle rough clear coat, exposed metal,
substrate, ink and component surfaces, with subtle procedural normal/roughness
textures at millimetre scale. Solder mask has its own correlated grain in colour,
normal and roughness maps, rather than relying solely on fine normal noise. Its
existing roughness map also includes a subtle, broader 3 mm-scale variation
without changing mask normal detail or opacity.
Each component body's Photo View roughness varies by at most 12% according to
its stable placement ID, consistently across its material groups and repeated
renders. This does not alter editor/3D materials, placement or board finishes.
Render-only mask albedo softening gives green solder mask a muted photographic finish
while retaining the selected hue and editor/fabrication colours. Light passing through
translucent mask is filtered by its colour, so covered copper reads green rather than
bare gold; exposed copper remains unchanged.
Its slightly more reflective, rough clear coat supports a broad localized highlight without
washing out the green mask or changing metal/component textures.
Under-mask track detail comes from the existing copper geometry and the selected
mask opacity, not a rasterized copper-detail bake. Neither wireframe loading nor
render preparation rasterizes copper triangles into additional textures. An
opaque mask naturally hides the underlying copper; solid pours do not acquire
invented trace patterns.
For translucent mask, the editor's one-pass visibility is converted to
per-crossing opacity so incoming and outgoing light together preserve the
intended copper visibility, rather than attenuating it twice. A smooth sky fill
lights flat copper without reintroducing rectangular softbox images on the
floor. The window key retains a directional lighting gradient.
These textures are owned and disposed by the render view.
Dark plastic bodies have a separate, very fine moulded grain without changing
metal or light-coloured component finishes. Plastic and mask grain use 12 mm
texture tiles with stronger relief to help retain surface detail through final
denoising, without reducing noise cleanup globally.
Exposed substrate walls use subtle
layered/fibrous relief and neutral colour variation, retaining the authored FR4
tint. The main edge bands repeat every 0.5 mm so they remain legible across a
thin board edge. Render-copy geometry groups restrict this edge finish to outer walls and
unplated cutouts/bores, not the flat board faces or solder-mask openings.
Component finishes are approximated from imported face colours; existing model
detail is preserved, not replaced with invented connector geometry or markings.
Rendering uses a separate physical camera with a board-scale aperture,
focused toward the camera-facing third of the viewed PCB face. This protects
foreground detail while softening distant background and rear component detail.
The aperture is 1.8% of the board-bounds diagonal, reduced from the overly shallow
3% setting but still three times the initial photographic setting.
The positioning camera remains pinhole;
framing, camera controls and the source viewer are untouched. Aperture units are
converted explicitly because the tracer assumes metres but PCB geometry uses
millimetres. Camera setup is lazy, retaining the lightweight wireframe path.
Photo View requires WebGL2/float-rendering
support, and reports initialization/render failures rather than silently
substituting a normal 3D image. Missing component models retain the existing
box fallback. Rendering does not upload the board to a service.
The first switch from 3D to 2D paints the background and shows the 2D spinner
immediately, yielding through two animation frames before building artwork.
Switching away or closing/hiding the panel cancels that pending first render.
Canvas2D draws traced silkscreen pictures directly from their raw even-odd
rings, just like SVG fill-only rendering. Opening or sharpening the 2D preview
must not trigger the strictly-simple polygon merge used by physical geometry
and fabrication consumers.
At extreme zoom an overscanned viewport is captured instead of allocating an
unbounded board-sized canvas. Overscan is capped at 4096 pixels per side (or the
viewport size if larger), and refreshed when a long pan exhausts its coverage
so newly revealed artwork does not disappear.

Track clearance outlines use round polygon offsets of the rendered centreline,
including doubled-back or overlapping runs. Full and live refresh use the same
boundary, respect per-run widths and visible copper layers, and retain inner
boundaries of closed loops. Pad attachment must not change the clearance distance
or introduce diagonal lines across the copper.

Moving a track node does not show a Net Conflict popup solely because the track
already has a short. The popup guards newly made incompatible node connections,
including new Via transitions; edits that retain or remove an existing contact
remain available. Existing and incidental segment-crossing shorts remain DRC
issues rather than blocking unrelated node edits.

Drawing a new track to a yellow node target on the opposite copper layer inserts
an automatic Via at that node. Starting a new track on an opposite-layer node
does the same. Existing Vias are reused; the two track graphs stay on their own
layers, and the draw, Via and any net adoption undo together. A locked or hidden
Via layer refuses the finish with a cursor popup and leaves the drawing intact.
Different-net targets remain rejected.

Part of the [module contracts](../module-contracts.md). Conventions both editors
share: grids, units, the light palette, ribbon height, and the order and labels
of Properties controls.

Both editors use fixed grid dropdowns. The metric list starts with 0.1, 0.25,
0.5 and 1 mm, followed by a nonselectable separator bar, then 0.127,
0.254, 0.635, 1.27 and 2.54 mm. There are no group headings; inch-derived
sizes show their inch and mil values in parentheses, for example `0.127 mm (0.005" / 5 mil)`.
The inch list is 0.005, 0.01, 0.025, 0.05 and 0.1 inch.
All inch presets therefore survive a switch to metric and back exactly.
Per the chosen fixed-list policy, a non-preset saved grid selects the nearest
preset when restored into an editor, even before controls exist; no custom option
is added. This includes the removed 0.0254 mm (1 mil) preset, which restores as
0.1 mm in metric mode or 0.127 mm (5 mil) in inch mode.
Unit changes also select the nearest available preset, so metric-only
sizes can still change when switching to inches. Saving from the editor records
the selected preset. Refreshing an already matching preset does not redraw the grid.

Viewport display conversions and inch ruler spacing use `1 / 25.4` rather than a
rounded reciprocal. Ruler label precision follows the selected tick spacing,
including all digits in 1/8-inch (`0.125"`) and 1/16-inch (`0.0625"`) ticks.
With a visible grid, ruler labels use 1-2-5 multiples of the grid spacing to
maintain at least 80 screen pixels between major labels. Thus a 0.1-inch grid
labels 0.1-inch intervals when zoom permits, rather than unrelated fractional
intervals. Both ruler axes remain aligned to displayed grid lines, including when
the tick limit requires skipping more lines. With the grid hidden, unit-based
spacing is used. Changing grid size or visibility refreshes the
rulers; ordinary panning still translates cached ticks without rebuilding them.
Metric labels omit trailing zeros, and extreme-zoom output stays bounded.
These presentation changes do not alter
authored geometry, grid presets or file-save precision.

Both editors share the viewport's light-mode palette: a white canvas, subtle
gray grid, medium-gray origin axes and pale-gray rulers. The `--bg-ruler` token
separates ruler shading from the rest of the UI; without it, rulers retain the
`--bg-primary` background. Dark mode and electrical layer/net colors keep their
own palettes.

The PCB Design tab's DRC status button has a fixed 160 px width across checking,
clear, error, warning and failure states so status updates do not shift the
ribbon. Long status counts ellipsize without shrinking the status icon.

The top of the DRC panel includes "Exclude clearance between pads in the same footprint",
unchecked by default. All different-net pad pairs are checked unless this
project setting is enabled; enabling it skips only internal footprint pad
clearance, not shorts or clearance to tracks, Vias or other components.
The DRC panel visibly states "Same-footprint pad clearance excluded" while enabled,
including when there are no reported problems. Toggling it reruns DRC without
altering authored copper or routing parameters.
The checkbox and exclusion notice remain above the scrolling results, not in the
Design ribbon.

Via Diameter and Via Drill settings must retain a minimum 0.050 mm annular ring:
diameter must be at least drill plus 0.100 mm. Both Design fields and New Via
Properties reject incompatible edits with validation feedback instead of
silently clamping the drill. Validated dimensions remain in millimetres regardless
of display units. The settings model rejects incompatible saved values; there is
no compatibility fallback or automatic resizing. Auto Route checks the same rule
before starting, and route adoption refuses invalid Via sizes.

Both editors use `shared/ui/ribbon-height.js` to retain the tallest static
ribbon panel. A cached container width and retained style avoid cycling every
tab through forced layout on each activation or tab change. Width changes and
font completion trigger fresh measurements; hidden ribbons retain their last
valid height until shown, and resize requests share one animation-frame callback.
Schematic reactivation also rechecks the cache after resizing while hidden.
Panel classes and height are restored if measurement fails. Flex layout,
inactive-panel hiding and maximum-height behavior continue to apply.

### Ribbon: description, renderer

The schematic and PCB ribbons are described as plain data in
`schematic/modules/ribbon-description.js` and `pcb/modules/ribbon-description.js`.
A description lists tabs, panels, titled groups and items; items cover the shared
control shapes currently used by both editors: buttons, tool buttons, checkboxes,
selects, dropdowns, split buttons, menu items and generic structured elements for
rich help/flyout content. Items also carry their behaviour (`run`, `onChange` and
`onInput`) and state accessors (`active`, `disabled`, `checked`, `value`,
dynamic labels and dynamic options). `shared/ui/ribbon.js` is the only module
that turns those descriptions into ribbon DOM, binds those handlers and refreshes
state; `index.html` keeps only the empty `#ribbonSchematic` and `#ribbonPCB`
hosts.

Ribbons keep stable IDs, classes, `data-*` attributes, titles, labels and order so
controller code and browser scenarios can wire behaviour by ID. The renderer
exposes a refresh API for description-owned state accessors
(`active`, `disabled`, `checked`, `value`), so a visual redesign should change the
renderer rather than rewriting either editor's description. Its attribute-only
refresh updates dependent input bounds without overwriting an in-progress entry
or unrelated control state; Via Design handlers use it after validated changes.
Truly custom or
externally populated areas remain slots: recent-file menus, the schematic shape
options container, the PCB layer picker/panel, DRC status, and the schematic/PCB
Properties hosts (`#propertiesPanel`, `#pcbPropertiesPanel`, `#pcbPropsItems`).
`test-ribbons-logic-only` enforces that ribbon descriptions do not touch the DOM
and that `index.html` contains no static ribbon controls.

Every Properties panel, in both editors, lists its controls in one order
defined by `PROPERTY_ORDER` in `shared/ui/property-order.js`. Panels show only
the rows that apply; whatever is shown keeps its place:

1. Locked
2. What it is: Reference, Show Reference, Ref Visible, Value, Show Value, text,
   Insert, pad Shape, Shape Kind, Outline, part source, supplier part number and
   package
3. Layer (a pad's copper sides), then Copper Mode, then Net
4. Fill, Plated
5. Position and size: X, Y, Width, Height, Size, Ratio, text size, Diameter, Drill
6. Line width, then a stroked circle's outer diameter (it includes the line
   width), Corner radius, Bulge
7. Rotation, Flip Horizontal, Flip Vertical, Orientation
8. Border, Invert, Style

Controls that decide which other controls apply come first (Locked disables the
rest; Layer decides Copper Mode and Net; Fill decides the line width). Every row
carries `data-prop` with its key, and the renderer (below) shows fields in this
order by their `prop` (or `key`), so no panel orders its own rows; a schematic
descriptor's `orderKey` becomes the field's `prop`, ranking it as a related
property. `test-property-order` checks every key is ranked and every row is tagged;
the `properties-panels-share-one-control-order-and-labels` browser scenario
renders each panel and checks the order and that each property has one label.

### Properties panels: description, renderer, host

A Properties panel is logic only. It describes itself as a `PropertyPanel`
(`shared/ui/property-fields.js`): a title, fields and action groups. A field has a
key, a type (number, select, checkbox, text, net or readout), a label and its
value, plus Mixed and disabled state, limits and options. Its edit hooks are
`normalize`, `preview`, `commit`, `cancel` and `hold`. Action groups are titled
buttons such as Transform. `renderPropertyFields` and `renderPropertyActions` are
the only code that builds the controls.

With no selection and no drawing-tool defaults to edit, both editors show
`Click an object to see its properties` using the shared muted-grey placeholder.

Each editor has a small host that decides where a description appears. The PCB
host is `openPropertyPanel` / `refreshPropertyPanel` in `PCBApp`; the schematic
host is `schematic/modules/property-host.js`. A new look for the panels (for
example a redesigned ribbon) changes only the renderer and the hosts. Panel
modules never touch the DOM; `test-property-panels-logic-only` enforces this.

A panel updates by describing itself again, never by patching controls. The
renderer reconciles rows by key and updates them in place, and a focused field
with unsaved edits keeps what the user is typing. Limits that follow another value
(a via's drill follows its diameter) and rows that come and go (a pad's Ratio)
are simply part of the next description.

The renderer owns the edit protocol, the same in every panel:

- **Number fields:** `input` and `change` normalize the entry (clamp or wrap; NaN
  rejects it) and call `preview`. The run commits once with `commit`, as described
  below. An invalid entry cancels the preview and restores the field. Escape calls
  `cancel` and is consumed only when something was undone. Holding a spinner (the
  pointer or an Arrow key) brackets the run with `hold.begin` and `hold.end`. Values
  show two decimals, including when updated in place, unless the field keeps its own
  digits (`numberFormat` rotation, integer, precise or position, or its own `format`). Text the
  renderer showed is not an edit, so leaving or "changing" an untouched field never
  rounds the model to the displayed digits.
- **Select, checkbox, text and net fields** commit on `change`. A net field's menu
  lists the current nets.
- **Mixed values** (the selected objects disagree) show an empty field with a
  `Mixed` placeholder, a disabled `Mixed` option or an indeterminate checkbox, in
  both editors.
- **Locked or layer-locked objects** use the native `disabled` attribute. The
  PCB's `lockedProperty(app, entries)` gives each panel its Locked field and
  read-only state. Unavailable fields have a muted label, tinted control,
  reduced opacity and a not-allowed cursor; disabled net controls retain a
  muted dropdown indicator. Clicking a layer-disabled field or action shows a
  short-lived "<layer name> layer locked" bubble beside the pointer, including
  copper-fill row locks and focused track-node/segment locks. The own-object
  Locked checkbox stays usable; clicking it never reports a layer lock.
  Cut is disabled when every copyable selected object is locked, in both Home
  and Properties; Copy remains available. Mixed selections can still cut their
  unlocked members without modifying locked objects.

Home drawing buttons are disabled only when all layers supported by that tool
are locked. Clicking a disabled drawing button shows a brief popup listing its
blocking layer locks (including Copper Fill rows), without an unlock action.
The popup grows to fit its text, wrapping only at the window-width limit, and
stays inside the window edges.
Tool selection defaults to the active supported unlocked layer, or
the first unlocked layer in dropdown order. Locked layer choices are disabled
and display a grey monochrome lock icon; Both-side pads require both copper
layers, and fills require the copper layer and its Copper Fill row unlocked.
Drawing Properties has no Unlock/Show section or button, and there is no
cursor-following unlock popup or blocked-tool badge. Refused placement reports
the reason in the status bar; existing object/property lock feedback is unchanged.
Attempting to draw on a hidden layer also shows a brief cursor popup naming
the hidden layer (including a hidden Copper Fill row), without a Show/Unlock
action or placing an invisible object.
Locked drawing-layer assignments do not add a yellow outline or warning-label
highlight to the dropdown; normal focus styling and the grey lock indicator remain.
The Import Picture dialog uses the same grey monochrome lock marker for locked
layer options. Locked and hidden layers remain unavailable as import destinations.
Across Properties and dialogs, the closed dropdown also shows an unavailable
selected value in grey, while remaining usable to choose an available value.
Available entries retain their normal colour in the open list. Image-dialog
layer choices update when layer locks or visibility change.
While a PCB drawing tool is active, moving the pointer back onto the canvas
releases focus from a Properties dropdown so Escape can cancel the tool or
drawing. Text and number fields retain their native editing focus and key handling.

While routing, Space can insert a Via and switch copper sides only when both
the Via layer and destination copper layer are unlocked and visible. A blocked
transition shows a brief non-actionable popup at the cursor naming the blocking
layers, without adding a waypoint, Via or locked-layer preview. Changing the
layer dropdown during an active route enforces the same transition checks.

Labels use Title Case with units on measured values, and a property has the
same label everywhere: Line Width (mm), Corner Radius (mm), Text Size (mm),
Rotation (°), Outer Diameter (mm) for a stroked circle, Layer (including a
pad's copper sides) and Net. Tracks label their width "Width (mm)" because a
track's line is its width; field text is named for its field (Reference,
Value, Label).

In both editors, the Properties group title for a multi-selection shows the
object type or `Mixed`, followed by the count, such as `Pad (2 selected)` or
`Mixed (2 selected)`. Single-selection titles are unchanged.
The schematic Properties fields do not repeat the selection count.

PCB X (mm) / Y (mm) fields use the status bar's convention: Y grows upward on
screen, the inverse of the stored board Y. Components show their origin;
track nodes show their vertex position;
board shapes, images and the board outline show the centre of their geometric
bounds (the combined bounds for a multi-selection, a circle's exact centre).
Editable location spinners step by the PCB grid and preview the move live, like
a canvas drag. Directly typed coordinates may fall between grid steps; the grid
increment constrains the spinner and Arrow keys, not number-field validity.
PCB component, pad, via, track-node, board-shape, image and outline X/Y positions display
exactly three decimal places, padded with zeros. They follow drag previews live.
Clicking a position field preserves its formatted display without replacing an
in-progress typed edit.
Track-node position edits preview the connected segments without changing the
saved graph until committed, and support cancellation and undo/redo. Moving a
pad-connected node away disconnects its pad link, just like dragging it.
PCB board-shape and track-arc Bulge spinners follow their dragged bulge handles
live; cancellation and undo/redo restore the displayed value without extra edits.
Committed PCB positions use 0.001 mm precision in the model and saved projects.
Drag previews may use temporary extra precision; group movement rounds one shared
delta so connected objects remain coincident. Rotated footprint pad centres are
rounded to the same precision as track endpoints.
Committed via diameters and drills use three-decimal millimetre precision.

Pop-up menus (context menus and the lock icon's unlock menu) come from
`shared/ui/context-menu.js` in both editors: opened at the pointer, one per id,
closed by choosing an item, an outside press or Escape. PCB track/object menus
also close on pan/zoom gestures and view-navigation shortcuts, but not on deferred
viewport refreshes caused by Properties ribbon layout changes. Every Properties number
field, in both editors, commits through `shared/ui/settled-input.js`, so a run of
spinner clicks is one undo step and one pour/DRC refresh: the commit comes after a
quiet period, or at once on Enter or when the field loses focus. Fields with a live
preview keep showing each step while the run settles; Escape discards it. Undo/redo,
save/open/new, PCB fabrication export and switching editors call
`flushSettledChanges()` first, so a run still settling is committed rather than
lost or refused.
Right-clicking a schematic wire selects the whole wire in red and keeps that
selection while the menu is open or the pointer leaves it. Hovering **Delete
Segment** draws a blue border around the exact straight or curved target edge;
hovering **Delete Wire** borders every edge. The red selected wire remains the
foreground in both previews. Leaving the item or dismissing the menu by any
route removes the preview before an action runs. Deleting a segment selects the
first surviving wire/shape fragment.
PCB track menus use the same targeted delete preview: hovering **Delete
segment** borders only that edge, while **Delete track** borders every edge.
For a track containing only one segment, the equivalent **Delete segment**
action is omitted and only **Delete track** is offered.
The inner preview follows each edge's actual top/bottom copper color, and menu
dismissal removes it.
Right-click edge targeting runs before the broader anchor-handle hit area
outside the node target. Ordinary nodes have a six-screen-pixel minimum target;
nodes showing a junction or pin-connection dot use the full rendered dot radius
plus three pixels. Thus exposed portions of short segments still offer **Delete
Segment**, while **Delete point**, **Split** and related node actions
remain easy to target.
Schematic junction, wire-to-pin, direct-pin and direct-NetLabel dots use a
0.4 mm radius, with a 2.5-screen-pixel minimum at low zoom. They retain their
physical size and therefore continue scaling on screen as the view zooms in.
**Split** on a wire node detaches only the chosen branch and starts dragging its
new endpoint. Other wire graphs touching the original point remain stationary;
their Net labels therefore cannot be carried into a false merge conflict.
After Split/anchor/segment reconciliation, pin/NetLabel connections, undo
diffing and Net conflict validation run only for the affected wire network,
including newly created fragments. Junction Split snapshots only the original
wire and those fragments; unrelated pre-existing conflicts elsewhere cannot
reject the edit.
