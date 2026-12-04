# Harness Prompt 01 — Convert the FS25 ".i3d" fire-truck mod into a browser-ready GLB

## Objective
Convert the Farming Simulator 25 mod `lizardHLF20` (a LIZARD "HLF 20" German rescue fire truck)
from GIANTS' proprietary `.i3d` + encrypted `.i3d.shapes` format into a single **glTF 2.0 binary (.glb)**
that loads in three.js r180, plus a machine-readable **meta JSON** describing the wheel/light nodes so the
game can animate steering, wheel spin, and emergency beacons.

This is the ONLY source of the hero vehicle art for the game. A placeholder box-truck is not acceptable.

## Environment (Windows, PowerShell 5.1)
- Repo root: `D:\firefighting-simulator-2026-minimax` (git repo, currently empty of code)
- Python 3.13 with **Pillow 12.3** and **numpy 2.5** available. Pillow can decode DDS (BC1/BC3).
- **NO node, NO npm, NO Blender, NO 7z.** Pure Python only.
- Network via `python -c "import urllib.request; urllib.request.urlopen(url,timeout=60).read()"` works.

## Input assets (already extracted, read-only — do not modify)
Under `assets_src/`:
| File | Purpose |
|---|---|
| `lizardHLF20.i3d` + `lizardHLF20.i3d.shapes` | main truck body (184 KB XML / 14.8 MB binary) |
| `wheels/wheels_lizardHLF20.i3d` + `.i3d.shapes` + `.xml` | wheels / rims (separate scene) |
| `shared/beaconlights/beaconLights.i3d` + `.shapes` + `.xml` | blue rotating beacons |
| `shared/frontblitzer/Hella_BST.i3d` + `.shapes` + `.xml` | blue flashers / blitzer |
| `textures/*.dds`, `shared/beaconlights/*.dds`, `shared/frontblitzer/*.dds` | DDS textures |
| `lizardHLF20.xml` | vehicle definition: size, mass 12800 kg, wheel configs, node ids |

Reference the vehicle XML for ground truth: `<size width="2.6" length="8" height="3.3"/>`, 4 wheel configs
(front-left, front-right, rear-left **dual**, rear-right **dual**).

## Reference implementation to use (MIT licensed — reuse it, don't reinvent)
`https://github.com/ConGan98/I3d-Blender-Addon` (MIT). Fetch raw files and VENDOR them into
`tools/i3d2gltf/vendor_giants/` with a header noting origin + MIT license:
- `io_import_i3d/importer/shapes_cipher.py` (decrypts the FS25 v10 cipher)
- `io_import_i3d/importer/shapes_entity.py` (shape entity layout)
- `io_import_i3d/importer/shapes_keyconst.py` (key tables)
- `io_import_i3d/importer/shapes_reader.py`
- `io_import_i3d/importer/xml_parser.py`

Raw URL pattern: `https://raw.githubusercontent.com/ConGan98/I3d-Blender-Addon/main/<path>`.
ALTERNATIVE (GPL-3.0 — do NOT copy code from it, may only read it for understanding):
`https://github.com/nadine-brinkmann/blender-i3d-importer` (`_cipher_keys.py`, `i3d_shapes_reader.py`).

The repo must stay permissively licensed, so: vendor the MIT code, keep a `tools/i3d2gltf/ATTRIBUTION.md`
listing every upstream file, its URL and license.

## Deliverables (exact paths)
1. `tools/i3d2gltf/convert.py` — standalone, run from repo root with **no arguments**:
   `python tools/i3d2gltf/convert.py`
   It must re-generate outputs deterministically from `assets_src/`.
2. `tools/i3d2gltf/validate_glb.py` — standalone GLB validator: parses the GLB container
   (12-byte header, JSON chunk, BIN chunk), validates every accessor/bufferView/primitive/material/image
   offset+length bounds, checks accessors fit their view, checks PNG/JPEG magic bytes on decoded images,
   and prints a summary. Exit code 0 = valid, 1 = invalid. **Run it as part of your own acceptance.**
3. `tools/i3d2gltf/ATTRIBUTION.md` — upstream sources + licenses.
4. `public/models/lizard_hlf20.glb` — the converted truck.
5. `public/models/lizard_hlf20.meta.json` — game-facing metadata.

## Output contract — GLB
- glTF 2.0 binary, `.glb`, embedded buffers. Units = metres. **Y-up.**
- **Orientation (critical):** GIANTS source is Y-up, forward = +Z, +X = left.
  Convert with a **180° yaw about Y**: `gltf = (-src.x, src.y, -src.z)`.
  Result: nose points **-Z** (three.js forward convention), up = +Y, truck's left = -X.
  Do NOT mirror (that flips winding); use the rotation above.
- Apply each source node's translation/rotation/scale into the node hierarchy so the game can find and
  animate named nodes. Preserve source node names verbatim.
- Merge the wheels scene, the beacon scene and the blitzer scene into the **same GLB** as separate nodes
  (the game will parent the beacon meshes to the truck body at runtime, so their **world-space offsets
  relative to the truck root** must be correct and reported in meta).
- Every mesh needs POSITION, NORMAL, and TEXCOORD_0 where the source provides UVs. Indices as
  `UNSIGNED_INT`. If source normals are missing, compute them.
- Materials: map GIANTS material slots to glTF PBR metallic-roughness:
  diffuse → baseColorTexture, normal map → normalTexture, specular → metallicRoughness
  (roughness ≈ 1 - specular, metallic from the material's metalness flag), emissive → emissiveTexture.
  Keep source material names.
- Textures: decode DDS with Pillow, then encode **JPEG quality 85** (PNG only if the source has alpha),
  max edge 2048 px. Embed in the GLB. Target GLB size under 25 MB.

## Output contract — meta JSON (`public/models/lizard_hlf20.meta.json`)
```json
{
  "generated": "<iso timestamp>",
  "bbox": { "min": [x,y,z], "max": [x,y,z] },
  "stats": { "meshes": 0, "primitives": 0, "vertices": 0, "triangles": 0, "materials": 0, "textures": 0, "glbBytes": 0 },
  "nodes": { "<source node name>": "<glb node name>" },
  "wheels": [
    { "id": "FL", "node": "<glb node name>", "position": [x,y,z], "radius": 0.5, "width": 0.32,
      "steer": true,  "drive": true  },
    { "id": "FR", ... },
    { "id": "RL", "position": [x,y,z], "steer": false, "drive": true, "dual": true },
    { "id": "RR", ... }
  ],
  "beacons": [ { "node": "<glb node name>", "position": [x,y,z], "color": [r,g,b] } ],
  "blitzers": [ { "node": "<glb node name>", "position": [x,y,z], "color": [r,g,b] } ]
}
```
Wheel `position` = centre of the wheel in truck-root space (Y-up, after the yaw conversion).
Wheel radius/width from `wheels/wheels_lizardHLF20.xml` if present, otherwise measured from the mesh
bounding box — state which you used.

## Acceptance criteria (all must be true when you finish)
1. `python tools/i3d2gltf/convert.py` exits 0 from a clean checkout and prints a summary
   (meshes, vertices, triangles, materials, textures, GLB size, wheel count).
2. `python tools/i3d2gltf/validate_glb.py public/models/lizard_hlf20.glb` exits 0.
3. GLB geometry sanity: truck bounding box length ≈ 8 m (±0.6), width ≈ 2.6 m (±0.6),
   height ≈ 3.3 m (±0.6). Triangle count > 50 000 (it is a detailed truck; if you got far less,
   you dropped geometry — investigate).
4. Exactly 4 logical wheels (FL, FR, RL, RR) are located with sensible positions:
   front wheels ~2.5 m forward of root centre, rear ~-1.9 m, left/right ≈ ∓0.9 m, radius 0.45–0.65 m.
5. No vertex has NaN/Inf; no index out of range; no zero-area-only meshes.
6. Textures decode to real images (not blank/uniform colour). Check at least
   `hlf20_vmask.dds` and `decalsFWGelb.dds` visually via mean/std-dev of decoded pixels —
   a uniform texture means a wrong channel/format decode.
7. `lizard_hlf20.meta.json` is valid JSON and lists 4 wheels + beacon + blitzer nodes.

## Rules
- **Only** create/modify files under `tools/i3d2gltf/` and `public/models/`.
  Do NOT touch `src/`, `public/index.html`, `public/vendor/`, `prompts/`, `tests/`, or `assets_src/`.
- Do not delete or re-download `assets_src/`.
- Prefer finishing a working pipeline over a perfect one; but the truck MUST look like the real mod truck
  (body, cab, wheels, blue beacons, yellow-green chevron decals), not a grey blob.
- If a specific piece of the format proves impossible to decode, ship the rest and document the gap in
  your final report — do not silently drop geometry.

## Report back (this is what the parent agent sees)
1. Exact command(s) to regenerate the assets.
2. The printed summary stats + validator output.
3. The wheel/beacon node names and world positions you found.
4. Any limitations, and any place where you deviated from this prompt.
