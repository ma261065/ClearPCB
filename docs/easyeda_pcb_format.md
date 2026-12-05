# EasyEDA PCB Format Reference

Reference for parsing EasyEDA footprint shape data in ClearPCB's PCB editor.

## Sources

- **Official EasyEDA docs:** https://docs.easyeda.com/en/DocumentFormat/3-EasyEDA-PCB-File-Format/
- **KiCad import docs:** https://dev-docs.kicad.org/en/import-formats/easyeda/
- **Third-party parser:** https://github.com/jvanderberg/kicad_jlcimport/blob/main/src/kicad_jlcimport/easyeda/parser.py

## Coordinate System

All coordinates are in **10-mil units** (1 unit = 10 mils = 0.254 mm).

To convert to mm: `value * 0.254` or equivalently `value / 3.937`.

Coordinates are **absolute board positions** (e.g. ~3900–4100 range is typical),
not relative to the footprint origin. For origin-aware EasyEDA/LCSC footprints,
ClearPCB converts them to footprint-local coordinates by subtracting the original
header origin, so placement X/Y and rotation use the same origin as EasyEDA.
Pads, artwork and 3D model offsets share that frame. Footprints without a retained
source origin keep the legacy pad-bounds-centred frame (or overall parsed bounds
for silk-only footprints).
The original footprint header `head.x`/`head.y` is retained separately as
`footprintOrigin` in those same source units. Pick-and-place export transforms
that origin into board coordinates. Its midpoint is the centre of the
board-space bounding box of pad-centre positions, not the source `BBox` or
copper-pad extents. Existing pad-centred placement coordinates are not migrated
to the source-origin frame; routed layouts can fail pad-bond validation when
using origin-aware footprints and require rebuilding.
Legacy definitions that
lost the header origin must be refreshed before pick-and-place export.

## Layer IDs (EasyEDA Standard)

From the official EasyEDA PCB format docs:

| ID | Name | KiCad Equivalent | ClearPCB Layer |
|----|------|-------------------|----------------|
| 1 | TopLayer | F.Cu | `top-copper` |
| 2 | BottomLayer | B.Cu | `bottom-copper` |
| 3 | TopSilkLayer | F.SilkS | `top-silk` |
| 4 | BottomSilkLayer | B.SilkS | `bottom-silk` |
| 5 | TopPasterLayer | F.Paste | `top-paste` |
| 6 | BottomPasterLayer | B.Paste | `bottom-paste` |
| 7 | TopSolderLayer | F.Mask | `top-mask` |
| 8 | BottomSolderLayer | B.Mask | `bottom-mask` |
| 9 | Ratlines | — | `ratlines` |
| 10 | BoardOutline | Edge.Cuts | `board-outline` |
| 11 | Multi-Layer | Eco1.User | `hole` (for shapes) / `both` (for PADs) |
| 12 | Document | Dwgs.User | Copies on `top-document` and `bottom-document` |
| 13 | — | F.Fab | `top-document` |
| 14 | — | B.Fab | `bottom-document` |
| 21–24 | Inner1–Inner4 | In1.Cu–In4.Cu | (not mapped) |

### EasyEDA Pro Extended Layers

These are **not in the official EasyEDA Standard spec** but appear in EasyEDA Pro / LCSC data:

| ID | Name | ClearPCB Layer |
|----|------|----------------|
| 99 | ComponentShapeLayer | (not rendered) |
| 100 | LeadShapeLayer | (not rendered) |
| 101 | ComponentMarkingLayer | (not rendered) |

Document graphics are design references, not copper or solder-mask openings.
ClearPCB retains them in the editor and PDF/print exports, but excludes them
from fabricated-board previews and Gerbers. Layer 12 is duplicated for every
supported graphic type; layers 13 and 14 remain side-specific. EasyEDA Pro
layers 99/100/101 are skipped by the footprint parser.

### EasyEDA Pro Layer Differences

EasyEDA Pro uses a **different numbering** for paste/mask:
- Standard: 5/6 = paste, 7/8 = mask
- Pro: 5/6 = mask, 7/8 = paste

ClearPCB interprets these layer IDs using the EasyEDA Standard mapping above.
It does not auto-detect and swap the EasyEDA Pro paste/mask numbering.

## Shape Formats

All shapes are tilde-delimited (`~`) strings. The first field is the type prefix.

### PAD

```
PAD~shape~cx~cy~width~height~layer~net~number~holeRadius~polyPoints~rotation~id~holeLength~holePts~plated~pasteExp~maskExp
```

| Index | Field | Description |
|-------|-------|-------------|
| 0 | `PAD` | Type prefix |
| 1 | shape | `ELLIPSE`, `RECT`, `OVAL`, `POLYGON` |
| 2 | cx | Center X (10-mil units) |
| 3 | cy | Center Y (10-mil units) |
| 4 | width | Pad width (10-mil units) |
| 5 | height | Pad height (10-mil units) |
| 6 | layer | Layer ID (1=front SMD, 2=back SMD, 11=through-hole) |
| 7 | net | Net name (empty in footprint defs) |
| 8 | number | **Pad number** (e.g. "1", "2", "A", "K") |
| 9 | holeRadius | Hole radius (10-mil units). 0 for SMD pads |
| 10 | polyPoints | Polygon outline points (space-separated, for POLYGON shape) |
| 11 | rotation | Rotation in degrees (0–360) |
| 12 | id | Shape ID (e.g. "gge409") |
| 13 | holeLength | Slot hole length (10-mil, for oval drill slots) |
| 14 | holePts | Slot hole from/to points |
| 15 | plated | `Y` (plated) / `N` (non-plated) |

> **Drill field:** ClearPCB treats EasyEDA field [9] as a radius and converts it
> to an internal drill diameter. KiCad-derived `PAD` records are different: they
> carry drill diameter in field [10].

### TRACK

```
TRACK~strokeWidth~layer~net~points~id~locked
```

| Index | Field | Description |
|-------|-------|-------------|
| 0 | `TRACK` | Type prefix |
| 1 | strokeWidth | Stroke width (10-mil units) |
| 2 | layer | Layer ID |
| 3 | net | Net name |
| 4 | points | Space-separated coordinate pairs: `x1 y1 x2 y2 ...` |
| 5 | id | Shape ID |
| 6 | locked | Lock flag |

### CIRCLE

```
CIRCLE~cx~cy~radius~strokeWidth~layer~id~locked
```

| Index | Field | Description |
|-------|-------|-------------|
| 0 | `CIRCLE` | Type prefix |
| 1 | cx | Center X (10-mil units) |
| 2 | cy | Center Y (10-mil units) |
| 3 | radius | Radius (10-mil units) |
| 4 | strokeWidth | Stroke width (10-mil units) |
| 5 | layer | Layer ID |
| 6 | id | Shape ID |
| 7 | locked | Lock flag |

**Filled detection:** When `strokeWidth >= 2 * radius`, the circle is filled (stroke covers entire area).

### ARC

```
ARC~strokeWidth~layer~net~pathData~helperDots~id~locked
```

| Index | Field | Description |
|-------|-------|-------------|
| 0 | `ARC` | Type prefix |
| 1 | strokeWidth | Stroke width (10-mil units) |
| 2 | layer | Layer ID |
| 3 | net | Net name |
| 4 | pathData | SVG path: `M sx,sy A rx,ry rotation large-arc sweep ex,ey` |
| 5 | helperDots | Editor helper dots (ignored) |
| 6 | id | Shape ID |
| 7 | locked | Lock flag |

### RECT

```
RECT~x~y~width~height~layer~id~locked
```

| Index | Field | Description |
|-------|-------|-------------|
| 0 | `RECT` | Type prefix |
| 1 | x | Top-left X (10-mil units) |
| 2 | y | Top-left Y (10-mil units) |
| 3 | width | Width (10-mil units) |
| 4 | height | Height (10-mil units) |
| 5 | layer | Layer ID |
| 6 | id | Shape ID |
| 7 | locked | Lock flag |

> **Note:** The KiCad import docs show additional fields: `RECT~x~y~width~height~layer~strokeWidth~fillColor~~netname`. Some footprints may have the extended format.

### SOLIDREGION

```
SOLIDREGION~layer~net~pathData~type~id~locked
```

| Index | Field | Description |
|-------|-------|-------------|
| 0 | `SOLIDREGION` | Type prefix |
| 1 | layer | Layer ID |
| 2 | net | Net name |
| 3 | pathData | SVG-style path: `M x y L x y ... Z` (may contain A arcs) |
| 4 | type | `solid` (filled), `cutout` (zone cutout), `npth` (board cutout) |
| 5 | id | Shape ID |
| 6 | locked | Lock flag |

**Filled detection:** `type === "solid"` means the region is filled.

### HOLE

```
HOLE~cx~cy~radius~id~locked
```

| Index | Field | Description |
|-------|-------|-------------|
| 0 | `HOLE` | Type prefix |
| 1 | cx | Center X (10-mil units) |
| 2 | cy | Center Y (10-mil units) |
| 3 | radius | Hole **radius** (10-mil units) — NOT diameter |
| 4 | id | Shape ID |
| 5 | locked | Lock flag |

Creates a non-plated through-hole (NPTH). Note field [3] is a radius, matching
the PAD hole-radius convention (`EeFootprintHole.radius` in easyeda2kicad).

### TEXT

```
TEXT~type~x~y~strokeWidth~rotation~mirror~layer~net~fontSize~text~svgPath~display~id~locked
```

| Index | Field | Description |
|-------|-------|-------------|
| 0 | `TEXT` | Type prefix |
| 1 | type | `L` (label) / `P` (prefix/reference) |
| 2 | x | Position X |
| 3 | y | Position Y |
| 4 | strokeWidth | Stroke width |
| 5 | rotation | Rotation degrees |
| 6 | mirror | Mirror flag (`none` = no mirror) |
| 7 | layer | Layer ID |
| 8 | net | Net name |
| 9 | fontSize | Font size (10-mil units, height) |
| 10 | text | Display text string |
| 11 | svgPath | SVG stroke path (M/L commands for text outlines) |
| 12 | display | Visibility (`none` = hidden) |
| 13 | id | Shape ID |
| 14 | locked | Lock flag |

> **ClearPCB skips `TEXT` records.** Rendering them would require stroke path
> rendering.

### SVGNODE

```
SVGNODE~{jsonData}
```

Contains EasyEDA SVG JSON. ClearPCB's footprint renderer does not draw it as 2D
PCB artwork. When the payload has `attrs.c_etype === "outline3D"`, the parser
uses the child outline points to position an already-associated 3D model relative
to the pads. The LCSC component fetcher may separately read `attrs.uuid` from an
SVGNODE to fetch the OBJ model, but the footprint renderer itself does not fetch
models from SVGNODE records.

## Paste & Solder Mask

EasyEDA **does not store** paste mask and solder mask openings as explicit shapes. They are auto-generated from pad geometry:

- **Paste mask:** Same size as the pad
- **Solder mask:** Pad size + ClearPCB's fixed `MASK_EXPANSION` (`0.05` mm per side)

The PAD format has optional `pasteExpansion` and `maskExpansion` fields at
positions [16] and [17], but ClearPCB ignores them and generates these shapes
from pad data.

## Implementation Notes

### Data Flow

1. LCSC fetcher stores `detail.packageDetail.dataStr.shape` array as `footprintShapes` on the component definition
2. KiCad fetcher generates `PAD~`, `HOLE~` and `SILK~` strings via `_parseFootprintPreview`
3. `footprint.js` `generateFromShapes()` parses both formats
4. `renderFootprint()` returns a `Map<layerId, SVGGElement>` for per-layer rendering
5. `pcb/modules/schematic-sync.js` `placeFootprints()` distributes layer groups to the correct SVG layer

### KiCad Mechanical Holes

The KiCad-derived format is distinct from EasyEDA's records above.
Non-plated round and slotted holes use
`HOLE~cx~cy~diameter~slotLength~slotAngle`, with dimensions in millimetres and
angles in radians. These are mechanical holes, not electrical copper pads.
KiCad-derived plated `PAD` records optionally retain slot length and angle at
fields [11] and [12]. Footprint transforms, copper clearance and fabrication
snapshots preserve the complete hole geometry.

Footprints whose stored shape strings lack plating or slot metadata cannot
recover that information automatically; reimport them from the source library.

### Placement Origin

EasyEDA uses absolute board coordinates (~3900–4100 range). After parsing, the
parser offsets pads, paste apertures and rendered graphics to footprint-local
coordinates using the retained EasyEDA header origin as local `(0, 0)`. Rotation,
mirroring, placement X/Y and pick-and-place Ref coordinates use this origin.
The 3D model's body-centre offset is shifted into the same frame as the pads.
Without a retained source origin, the parser keeps its legacy copper-pad bounds
centre (or overall parsed bounds for silk-only footprints); such EasyEDA/LCSC
footprints must be refreshed before pick-and-place export.

### Scaling Detection

If any pad coordinate or dimension exceeds 50, the data is assumed to be in 10-mil units and scaled by 0.254 to convert to mm. Built-in component data (which is already in mm) has small values and skips scaling.

### SVG Path Handling

EasyEDA arc paths use standard SVG arc commands (`A rx ry rotation large-arc sweep x y`). The parser uses `_tokenisePath()` and `_scalePath()` to properly scale coordinates without corrupting arc flags (which must remain 0 or 1).
