"""
Convert the Farming Simulator 25 "lizardHLF20" mod into a three.js-ready GLB.

Pipeline:
  1. .i3d XML      -> node hierarchy, transforms, material table (MIT xml_parser)
  2. .i3d.shapes   -> decrypted geometry (i3d_shapes.py, v10 container layout)
  3. GIANTS material conventions -> glTF metallic-roughness PBR
  4. DDS textures  -> embedded JPEG/PNG images

GIANTS is Y-up with the vehicle nose at +Z; three.js wants the nose at -Z,
so the whole hierarchy hangs under one root node with a 180 deg yaw.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import struct
import sys
from pathlib import Path

import numpy as np
from PIL import Image

from .i3d_shapes import parse_external_shapes
from .vendor_giants.xml_parser import parse_i3d

REPO = Path(__file__).resolve().parents[2]
ASSETS = REPO / "assets_src"
OUT_GLB = REPO / "public" / "models" / "lizard_hlf20.glb"
OUT_META = REPO / "public" / "models" / "lizard_hlf20.meta.json"

# ── glTF component types ──
FLOAT, UBYTE, USHORT, UINT = 5126, 5121, 5123, 5125
ARRAY_BUFFER, ELEMENT_ARRAY_BUFFER = 34962, 34963

MAX_TEX = 2048


def quat_mul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz,
    )


def euler_zyx_to_quat(x_deg, y_deg, z_deg):
    """GIANTS uses intrinsic Euler ZY'X'' degrees -> R = Rz @ Ry @ Rx."""
    x, y, z = (math.radians(v) for v in (x_deg, y_deg, z_deg))
    qx = (math.sin(x / 2), 0.0, 0.0, math.cos(x / 2))
    qy = (0.0, math.sin(y / 2), 0.0, math.cos(y / 2))
    qz = (0.0, 0.0, math.sin(z / 2), math.cos(z / 2))
    return quat_mul(quat_mul(qz, qy), qx)


YAW180 = (0.0, 1.0, 0.0, 0.0)   # 180 deg about +Y
YAW180_Q = (0.0, 1.0, 0.0, 0.0)


def yaw_quat():
    return (0.0, 1.0, 0.0, 0.0)   # (x, y, z, w) = 180 deg about Y


class GLTF:
    def __init__(self):
        self.bin = bytearray()
        self.bufferViews = []
        self.accessors = []
        self.meshes = []
        self.materials = []
        self.textures = []
        self.images = []
        self.samplers = []
        self.nodes = []
        self.scenes = []
        self._sampler_default = None

    # ── buffer plumbing ──
    def _view(self, data: bytes, target=None) -> int:
        while len(self.bin) % 4:
            self.bin += b"\x00"
        offset = len(self.bin)
        self.bin += data
        view = {"buffer": 0, "byteOffset": offset, "byteLength": len(data)}
        if target is not None:
            view["target"] = target
        self.bufferViews.append(view)
        return len(self.bufferViews) - 1

    def _accessor(self, arr: np.ndarray, ctype: int, type_: str, target=None, normalized=False) -> int:
        if arr.dtype != np.float32 and ctype == FLOAT:
            arr = arr.astype(np.float32)
        data = np.ascontiguousarray(arr).tobytes()
        view = self._view(data, target)
        ncomp = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[type_]
        count = arr.size // ncomp
        acc = {
            "bufferView": view,
            "componentType": ctype,
            "count": int(count),
            "type": type_,
        }
        if normalized:
            acc["normalized"] = True
        if ctype == FLOAT:
            a = np.asarray(arr, dtype=np.float64).reshape(count, ncomp)
            acc["min"] = [float(v) for v in a.min(axis=0)]
            acc["max"] = [float(v) for v in a.max(axis=0)]
        self.accessors.append(acc)
        return len(self.accessors) - 1

    def add_image(self, data: bytes, mime: str) -> int:
        self.images.append({"bufferView": self._view(data), "mimeType": mime})
        return len(self.images) - 1

    def sampler(self, wrap=10497, mag=9729, minf=9987) -> int:
        s = {"magFilter": mag, "minFilter": minf, "wrapS": wrap, "wrapT": wrap}
        self.samplers.append(s)
        return len(self.samplers) - 1

    def add_texture(self, image: int, sampler: int) -> int:
        self.textures.append({"sampler": sampler, "source": image})
        return len(self.textures) - 1

    def add_material(self, m: dict) -> int:
        self.materials.append(m)
        return len(self.materials) - 1

    def add_mesh(self, primitives: list) -> int:
        self.meshes.append({"primitives": primitives, "name": primitives[0].get("_name", "mesh") if primitives else "mesh"})
        for p in primitives:
            p.pop("_name", None)
        return len(self.meshes) - 1

    def add_node(self, n: dict) -> int:
        self.nodes.append(n)
        return len(self.nodes) - 1

    def build_json(self) -> dict:
        while len(self.bin) % 4:
            self.bin += b"\x00"
        return {
            "asset": {"version": "2.0", "generator": "lizard-hlf20-i3d2gltf"},
            "scene": 0,
            "scenes": [{"nodes": self.scenes}],
            "nodes": self.nodes,
            "meshes": self.meshes,
            "materials": self.materials,
            "textures": self.textures,
            "images": self.images,
            "samplers": self.samplers,
            "accessors": self.accessors,
            "bufferViews": self.bufferViews,
            "buffers": [{"byteLength": len(self.bin)}],
        }

    def write_glb(self, path: Path):
        js = json.dumps(self.build_json(), separators=(",", ":")).encode("utf-8")
        js += b" " * ((4 - len(js) % 4) % 4)
        bin_data = bytes(self.bin)
        bin_data += b"\x00" * ((4 - len(bin_data) % 4) % 4)
        total = 12 + 8 + len(js) + 8 + len(bin_data)
        out = bytearray()
        out += struct.pack("<III", 0x46546C67, 2, total)
        out += struct.pack("<II", len(js), 0x4E4F534A) + js
        out += struct.pack("<II", len(bin_data), 0x004E4942) + bin_data
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(bytes(out))
        return len(out)


class Converter:
    def __init__(self, assets: Path = ASSETS):
        self.assets = assets
        self.gltf = GLTF()
        self.tex_cache = {}
        self.mat_cache = {}
        self.node_by_name = {}
        self.node_shape_id = {}
        self.shapes = {}
        self.files = {}
        self.materials = {}
        self.stats = {"meshes": 0, "primitives": 0, "vertices": 0, "triangles": 0,
                     "materials": 0, "textures": 0, "skipped": 0}

    # ── textures ──
    def texture_for(self, file_id):
        if file_id is None or file_id not in self.files:
            return None
        if file_id in self.tex_cache:
            return self.tex_cache[file_id]
        fname = self.files[file_id]
        if fname.startswith("$"):
            self.tex_cache[file_id] = None
            return None
        path = self.assets / fname
        if not path.exists():
            self.tex_cache[file_id] = None
            return None
        try:
            im = Image.open(path)
            im = im.convert("RGBA")
        except Exception as exc:
            print(f"  ! texture {fname}: {exc}")
            self.tex_cache[file_id] = None
            return None
        w, h = im.size
        if max(w, h) > MAX_TEX:
            scale = MAX_TEX / max(w, h)
            im = im.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
        arr = np.asarray(im).astype(np.float32) / 255.0
        alpha = arr[..., 3:4]
        has_alpha = float(alpha.min()) < 0.99
        if has_alpha:
            # GIANTS decal textures are premultiplied: undo that, keep coverage
            safe = np.maximum(alpha, 0.004)
            rgb = np.clip(arr[..., :3] / safe, 0.0, 1.0)
            arr = np.concatenate([rgb, alpha], axis=2)
        img = Image.fromarray((arr * 255).astype(np.uint8), "RGBA")
        if has_alpha:
            data = bytearray()
            import io
            buf = io.BytesIO()
            img.save(buf, format="PNG", optimize=True)
            data = buf.getvalue()
            mime = "image/png"
        else:
            import io
            buf = io.BytesIO()
            img.convert("RGB").save(buf, format="JPEG", quality=86)
            data = buf.getvalue()
            mime = "image/jpeg"
        image = self.gltf.add_image(data, mime)
        sampler = self.gltf.sampler()
        tex = self.gltf.add_texture(image, sampler)
        self.stats["textures"] += 1
        self.tex_cache[file_id] = tex
        return tex

    # ── materials ──
    def material_for(self, mat_id):
        if mat_id in self.mat_cache:
            return self.mat_cache[mat_id]
        m = self.materials.get(mat_id)
        if m is None:
            idx = self.gltf.add_material({"name": f"mat_{mat_id}",
                                          "pbrMetallicRoughness": {"baseColorFactor": [0.8, 0.8, 0.8, 1.0],
                                                                  "metallicFactor": 0.0, "roughnessFactor": 0.6}})
            self.mat_cache[mat_id] = idx
            return idx
        name = (m.name or "").lower()
        cs = m.custom_parameters.get("colorScale")
        color = [0.8, 0.8, 0.8]
        if cs:
            try:
                parts = [float(v) for v in cs.split()]
                color = parts[:3] if len(parts) >= 3 else color
            except ValueError:
                pass
        elif m.diffuse_color:
            color = list(m.diffuse_color[:3])
        if max(color) > 0:
            color = [min(1.0, c * 1.15) for c in color]   # GIANTS colors are dark

        metallic, roughness = 0.0, 0.6
        if any(k in name for k in ("chrome", "galvanized", "metal")):
            metallic, roughness = 0.85, 0.35
        if "bumpy" in name or "checkerplate" in name:
            metallic, roughness = 0.75, 0.5
        if "rubber" in name:
            metallic, roughness = 0.0, 0.92
        if "glass" in name:
            metallic, roughness = 0.0, 0.12
        if "fabric" in name:
            metallic, roughness = 0.0, 0.95
        if "plastic" in name:
            metallic, roughness = 0.0, 0.42
        if "paint" in name or "body" in name:
            metallic, roughness = 0.15, 0.33
        if "reflector" in name:
            metallic, roughness = 0.1, 0.25

        pbr = {"baseColorFactor": color + [1.0], "metallicFactor": metallic, "roughnessFactor": roughness}
        tex = self.texture_for(m.diffuse_file_id)
        if tex is not None:
            pbr["baseColorTexture"] = {"index": tex}
            if name in ("uv_decals",) or "decal" in name:
                pbr["baseColorFactor"] = [1.0, 1.0, 1.0, 1.0]
        nrm = self.texture_for(m.normal_file_id)
        mat = {"name": m.name, "pbrMetallicRoughness": pbr, "doubleSided": False}
        if nrm is not None:
            mat["normalTexture"] = {"index": nrm}
        if "glass" in name or m.custom_shader_variation == "staticLight":
            mat["alphaMode"] = "BLEND"
            mat["doubleSided"] = True
            if tex is not None:
                mat["emissiveTexture"] = {"index": tex}
                mat["emissiveFactor"] = [1.0, 1.0, 1.0]
            else:
                mat["emissiveFactor"] = color
        elif m.custom_shader_variation == "staticLight":
            mat["emissiveFactor"] = color
        idx = self.gltf.add_material(mat)
        self.mat_cache[mat_id] = idx
        self.stats["materials"] += 1
        return idx

    # ── geometry ──
    def mesh_for(self, shape_id, material_ids):
        shape = self.shapes.get(shape_id)
        if shape is None:
            return None
        n = shape.vertex_count
        pos = np.asarray(shape.positions, dtype=np.float32)
        nrm = shape.normals if shape.normals is not None else None
        if nrm is None:
            nrm = np.zeros_like(pos)
        nrm = np.asarray(nrm, dtype=np.float32)
        uv = shape.uv_sets[0] if shape.uv_sets and shape.uv_sets[0] is not None else None
        if uv is None:
            uv = np.zeros((n, 2), dtype=np.float32)
        uv = np.asarray(uv, dtype=np.float32)

        acc_pos = self.gltf._accessor(pos, FLOAT, "VEC3", ARRAY_BUFFER)
        acc_nrm = self.gltf._accessor(nrm, FLOAT, "VEC3", ARRAY_BUFFER)
        acc_uv = self.gltf._accessor(uv, FLOAT, "VEC2", ARRAY_BUFFER)

        idx_all = np.asarray(shape.indices, dtype=np.uint32)
        prims = []
        subsets = shape.subsets or []
        if not subsets:
            subsets = [type("S", (), {"first_vertex": 0, "num_vertices": n,
                                  "first_index": 0, "num_indices": len(idx_all)})()]
        for si, sub in enumerate(subsets):
            mi = material_ids[si] if si < len(material_ids) else (material_ids[0] if material_ids else None)
            mat_idx = self.material_for(mi) if mi is not None else None
            lo = int(sub.first_index)
            hi = lo + int(sub.num_indices)
            if hi > idx_all.size:
                continue
            sub_idx = idx_all[lo:hi]
            if sub_idx.size == 0:
                continue
            if int(sub_idx.max(initial=0)) >= n:
                continue
            use16 = n <= 0xFFFF
            arr = sub_idx.astype(np.uint16 if use16 else np.uint32)
            acc_i = self.gltf._accessor(arr, USHORT if use16 else UINT, "SCALAR", ELEMENT_ARRAY_BUFFER)
            prim = {"attributes": {"POSITION": acc_pos, "NORMAL": acc_nrm, "TEXCOORD_0": acc_uv},
                    "indices": acc_i}
            if mat_idx is not None:
                prim["material"] = mat_idx
            prims.append(prim)
            self.stats["primitives"] += 1
        if not prims:
            return None
        self.stats["meshes"] += 1
        self.stats["vertices"] += n
        self.stats["triangles"] += int(idx_all.size // 3)
        return self.gltf.add_mesh(prims)

    # ── scene graph ──
    def build_nodes(self, xml_node):
        """Returns a LIST of node indices: the node itself plus, when the node
        is skipped (non-renderable collision proxy), its surviving children."""
        children = []
        for child in xml_node.children:
            children.extend(self.build_nodes(child))
        node = {"name": xml_node.name, "children": children}
        if xml_node.kind == "Shape":
            self.node_shape_id[xml_node.name] = xml_node.shape_id
            if xml_node.non_renderable or not xml_node.visibility:
                self.stats["skipped"] += 1
                return children        # keep the subtree, drop only the proxy
            if self._is_static_lens(xml_node):
                self.stats["skipped"] += 1
                return children
            mesh = self.mesh_for(xml_node.shape_id, xml_node.material_ids)
            if mesh is None:
                self.stats["skipped"] += 1
                return children
            node["mesh"] = mesh
        t = xml_node.translation
        node["translation"] = [float(t[0]), float(t[1]), float(t[2])]
        r = euler_zyx_to_quat(*xml_node.rotation)
        if abs(r[0]) + abs(r[1]) + abs(r[2]) + abs(r[3]) > 1e-9:
            node["rotation"] = [round(float(v), 6) for v in r]
        s = xml_node.scale
        if abs(s[0] - 1) + abs(s[1] - 1) + abs(s[2] - 1) > 1e-9:
            node["scale"] = [float(s[0]), float(s[1]), float(s[2])]
        idx = self.gltf.add_node(node)
        self.node_by_name[xml_node.name] = idx
        return [idx]

    # ── FS static lights ──
    # GIANTS renders the "static light" lenses with a custom shader
    # (variation staticLight) in the light rig space. Those shapes are
    # authored relative to the light, not to the vehicle, so in the browser
    # they end up as stray glass strips next to the truck. Drop them.
    STATIC_LENS_NAMES = {"statics", "vis"}

    def _is_static_lens(self, xml_node) -> bool:
        if xml_node.name not in self.STATIC_LENS_NAMES:
            return False
        for mid in xml_node.material_ids:
            m = self.materials.get(mid)
            if m is not None and m.custom_shader_variation == "staticLight":
                return True
        return False

    def world_matrices(self):
        """World matrix per glTF node index (numpy 4x4)."""
        mats = {i: np.eye(4) for i in range(len(self.gltf.nodes))}
        parents = {}
        for ni, nd in enumerate(self.gltf.nodes):
            for ch in nd.get("children", []):
                parents[ch] = ni

        def local_matrix(nd):
            t = nd.get("translation", [0, 0, 0])
            q = nd.get("rotation", [0, 0, 0, 1])
            s = nd.get("scale", [1, 1, 1])
            x, y, z, w = q
            R = np.eye(4)
            R[:3, :3] = np.array([
                [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
            ])
            S = np.diag([float(s[0]), float(s[1]), float(s[2]), 1.0])
            T = np.eye(4)
            T[:3, 3] = [float(t[0]), float(t[1]), float(t[2])]
            return T @ R @ S

        def visit(idx, parent):
            mats[idx] = parent @ local_matrix(self.gltf.nodes[idx])
            for ch in self.gltf.nodes[idx].get("children", []):
                visit(ch, mats[idx])

        for r in self.gltf.scenes:
            visit(r, np.eye(4))
        for i in range(len(self.gltf.nodes)):
            if i not in mats:
                mats[i] = np.eye(4)
        return mats

    def load_scene(self, i3d_path: Path):
        doc = parse_i3d(i3d_path)
        self.files.update({k: v.filename for k, v in doc.files.items()})
        self.materials.update(doc.materials)
        shapes_path = i3d_path.parent / (doc.external_shapes_file or "")
        if shapes_path.exists():
            self.shapes.update(parse_external_shapes(shapes_path))
        roots = []
        for root in doc.scene_roots:
            roots.extend(self.build_nodes(root))
        return roots, doc


def _rot_of(node_index, nodes, parents):
    """World rotation/translation of a node (no scale) for reporting."""
    return nodes[node_index]


# ─────────────────────────────────────────────────────────────────────────
#  layout detection: what is inside an unpacked FS25 mod folder
# ─────────────────────────────────────────────────────────────────────────
def _root_tag(path: Path):
    import xml.etree.ElementTree as ET
    try:
        return ET.parse(path).getroot().tag
    except Exception:
        return None


def _parents_map(gltf):
    parents = {}
    for ni, nd in enumerate(gltf.nodes):
        for ch in nd.get("children", []):
            parents[ch] = ni
    return parents


def _node_local_matrix(nd):
    """Local matrix of a glTF node (TRS or matrix)."""
    if "matrix" in nd:
        return np.array(nd["matrix"], dtype=np.float64).reshape(4, 4)
    t = nd.get("translation", [0, 0, 0])
    q = nd.get("rotation", [0, 0, 0, 1])
    s = nd.get("scale", [1, 1, 1])
    x, y, z, w = q
    R = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)],
    ])
    M = np.eye(4)
    M[:3, :3] = R * np.array([float(s[0]), float(s[1]), float(s[2])])
    M[:3, 3] = [float(t[0]), float(t[1]), float(t[2])]
    return M


def _chain_matrix(gltf, node_index, parents):
    """Accumulated matrix of a node up to (excluding) its scene root."""
    M = np.eye(4)
    i = node_index
    while i is not None:
        M = _node_local_matrix(gltf.nodes[i]) @ M
        i = parents.get(i)
    return M


def detect_layout(mod_dir: Path) -> dict:
    """Find the vehicle scene, vehicle XML, wheel scene and wheel config in an
    unpacked FS25 mod folder. Everything is optional except the vehicle scene."""
    vxml = None
    for p in sorted(mod_dir.glob("*.xml")):
        if _root_tag(p) == "vehicle":
            vxml = p
            break
    vi3d = None
    if vxml is not None:
        cand = mod_dir / (vxml.stem + ".i3d")
        if cand.exists():
            vi3d = cand
    if vi3d is None:
        tops = sorted(mod_dir.glob("*.i3d"))
        vi3d = max(tops, key=lambda p: p.stat().st_size) if tops else None
    wxml = wi3d = None
    wdir = mod_dir / "wheels"
    if wdir.is_dir():
        for p in sorted(wdir.glob("*.xml")):
            if _root_tag(p) is not None:
                wxml = p
                break
        tops = sorted(wdir.glob("*.i3d"))
        if tops:
            wi3d = max(tops, key=lambda p: p.stat().st_size)
    shared = {}
    sdir = mod_dir / "shared"
    if sdir.is_dir():
        for sub in sorted(sdir.iterdir()):
            if not sub.is_dir():
                continue
            tops = sorted(sub.glob("*.i3d"))
            if tops:
                shared[sub.name] = max(tops, key=lambda p: p.stat().st_size)
    return {"dir": mod_dir, "vehicle_xml": vxml, "vehicle_i3d": vi3d,
            "wheels_xml": wxml, "wheels_i3d": wi3d, "shared": shared}


# ─────────────────────────────────────────────────────────────────────────
#  rim geometry helpers: which way does the axle point, and where are the discs
# ─────────────────────────────────────────────────────────────────────────
def detect_axle(positions) -> int:
    """Axis (0/1/2) of the wheel axle in a rim's local frame.

    A rim is a disc: the cross-section perpendicular to the axle is a circle.
    We test every axis by how circular that cross-section is and pick the one
    whose radius spread is smallest."""
    best_axis, best_score = 0, None
    for axis in range(3):
        other = [a for a in range(3) if a != axis]
        pts = positions[:, other]
        centre = pts.mean(axis=0)
        radii = np.linalg.norm(pts - centre, axis=1)
        spread = float(radii.std())
        # the cross-section must also be much larger than the axle thickness
        thin = float(positions[:, axis].max() - positions[:, axis].min())
        flat = float(max(pts[:, 0].max() - pts[:, 0].min(),
                         pts[:, 1].max() - pts[:, 1].min()))
        if flat <= 0:
            continue
        score = spread / flat + thin / flat
        if best_score is None or score < best_score:
            best_score, best_axis = score, axis
    return best_axis


def cluster_centres(values, gap=0.08) -> list:
    """Split 1D values into clusters separated by gaps > gap and return the
    cluster centres (used to find the discs of a dual wheel)."""
    v = np.sort(np.asarray(values, dtype=np.float64))
    if v.size == 0:
        return []
    out, start, prev = [], v[0], v[0]
    for x in v[1:]:
        if x - prev > gap:
            out.append((start + prev) * 0.5)
            start = x
        prev = x
    out.append((start + prev) * 0.5)
    return [float(c) for c in out]


# ─────────────────────────────────────────────────────────────────────────
#  main
# ─────────────────────────────────────────────────────────────────────────
def main(argv=None):
    ap = argparse.ArgumentParser(
        description="Convert an unpacked FS25 mod into a three.js GLB vehicle pack")
    ap.add_argument("--mod", default=str(ASSETS), help="unpacked FS25 mod folder")
    ap.add_argument("--vehicle-id", default="lizard_hlf20",
                    help="vehicle pack id; also names the GLB and the manifest")
    ap.add_argument("--out-glb", default=None)
    ap.add_argument("--out-meta", default=None)
    ap.add_argument("--name-zh", default="", help="Chinese display name")
    ap.add_argument("--description", default="")
    ap.add_argument("--no-manifest", action="store_true",
                    help="only write the GLB and the meta json")
    args = ap.parse_args(argv)

    mod_dir = Path(args.mod).resolve()
    layout = detect_layout(mod_dir)
    if not layout["vehicle_i3d"]:
        print("! no vehicle .i3d found in", mod_dir)
        return 1
    out_glb = Path(args.out_glb) if args.out_glb else REPO / "public" / "models" / (args.vehicle_id + ".glb")
    out_meta = Path(args.out_meta) if args.out_meta else REPO / "public" / "models" / (args.vehicle_id + ".meta.json")

    conv = Converter(mod_dir)
    print("converting", layout["vehicle_i3d"])
    truck_roots, truck_doc = conv.load_scene(layout["vehicle_i3d"])

    # ── wheels: attach the rims from the wheel scene to the truck pivots ──
    rim_nodes, rim_positions, rim_geom = {}, {}, {}
    if layout["wheels_i3d"]:
        saved = (dict(conv.files), dict(conv.materials), dict(conv.shapes))
        conv.files, conv.materials, conv.shapes = {}, {}, {}
        wheel_roots, _ = conv.load_scene(layout["wheels_i3d"])
        conv.files, conv.materials, conv.shapes = saved
        parents = _parents_map(conv.gltf)
        for nm, idx in conv.node_by_name.items():
            if nm.lower().startswith("rim"):
                rim_nodes[nm] = idx
                sid = conv.node_shape_id.get(nm)
                shp = conv.shapes.get(sid)
                if shp is None or getattr(shp, "positions", None) is None:
                    continue
                # the rim geometry lives in the shape's own space: the axle axis,
                # the disc centres (a dual wheel has two) and the disc centre
                # itself, which is where the wheel really sits
                pos = np.asarray(shp.positions, dtype=np.float64)
                axis = detect_axle(pos)
                centres = cluster_centres(pos[:, axis])
                rim_geom[nm] = (pos, axis, centres)
                centre = np.zeros(3)
                for a in range(3):
                    if a != axis:
                        centre[a] = float(pos[:, a].mean())
                if centres:
                    centre[axis] = sum(centres) / len(centres)
                M = _chain_matrix(conv.gltf, idx, parents)
                world = M @ np.append(centre, 1.0)
                rim_positions[nm] = [float(v) for v in world[:3]]
        rim_ids = set(rim_nodes.values())
        for r in wheel_roots:
            conv.gltf.nodes[r]["children"] = [
                c for c in conv.gltf.nodes[r].get("children", []) if c not in rim_ids]

    # pivot positions in the GIANTS vehicle frame (no yaw yet)
    conv.gltf.scenes = list(truck_roots)
    WM_truck = conv.world_matrices()
    pivots = {}
    for nm, idx in conv.node_by_name.items():
        if nm.lower().startswith("wheel") and nm.lower().endswith("_rot"):
            pivots[nm] = idx
    # match every rim to the closest pivot
    rim_to_pivot = {}
    for rim, pos in rim_positions.items():
        best, bd = None, None
        for pn, pidx in pivots.items():
            pp = WM_truck[pidx][:3, 3]
            d = float(np.linalg.norm(np.asarray(pos) - pp))
            if bd is None or d < bd:
                best, bd = pn, d
        if best and bd is not None and bd < 3.0:
            rim_to_pivot[rim] = best
    for rim, pivot in rim_to_pivot.items():
        r_idx, p_idx = rim_nodes.get(rim), conv.node_by_name.get(pivot)
        if r_idx is None or p_idx is None:
            continue
        conv.gltf.nodes[p_idx].setdefault("children", []).append(r_idx)
    print("  rims matched to pivots:", json.dumps(rim_to_pivot))

    # ── beacons + front flashers (shared assets, optional) ──
    def add_shared(i3d_rel: Path, node_name: str, positions):
        """Load a shared asset once per placement so every instance owns its
        own node subtree (a glTF node may only have one parent)."""
        if not i3d_rel or not i3d_rel.exists():
            return []
        out = []
        for pos in positions:
            saved = (dict(conv.files), dict(conv.materials), dict(conv.shapes))
            conv.files, conv.materials, conv.shapes = {}, {}, {}
            roots, _ = conv.load_scene(i3d_rel)
            conv.files, conv.materials, conv.shapes = saved
            for r in roots:
                t = conv.gltf.nodes[r].get("translation", [0, 0, 0])
                conv.gltf.nodes[r]["translation"] = [t[0] + pos[0], t[1] + pos[1], t[2] + pos[2]]
                conv.gltf.nodes[r]["name"] = f"{node_name}_{len(out)}"
                out.append(r)
        return out

    beacon_src = layout["shared"].get("beaconlights")
    blitzer_src = layout["shared"].get("frontblitzer")
    beacon_ids = add_shared(beacon_src, "Beacon", [(-0.72, 0, 0), (0.72, 0, 0)]) if beacon_src else []
    blitzer_ids = add_shared(blitzer_src, "Blitzer", [(-0.95, 0, 0), (0.95, 0, 0)]) if blitzer_src else []

    # the GIANTS frame is Y-up with the nose at +Z; three.js wants -Z
    scene_children = list(truck_roots) + list(beacon_ids) + list(blitzer_ids)
    root = conv.gltf.add_node({"name": args.vehicle_id, "rotation": list(yaw_quat()),
                                "children": scene_children})
    conv.gltf.scenes = [root]

    # place the shared assets on the cab roof / front bumper (GIANTS frame:
    # +X = left, +Z = nose)
    for i, idx in enumerate(beacon_ids):
        conv.gltf.nodes[idx]["translation"] = [-0.72 if i == 0 else 0.72, 3.02, 2.45]
    for i, idx in enumerate(blitzer_ids):
        conv.gltf.nodes[idx]["translation"] = [-0.95 if i == 0 else 0.95, 1.12, 4.02]

    WM = conv.world_matrices()
    size = conv.gltf.write_glb(out_glb)
    print(f"wrote {out_glb} ({size/1e6:.2f} MB)")

    # ── meta ──
    def world_pos(name):
        """Position of a node in the truck-root space. The world matrices
        already include the root 180 deg yaw, so this is the three.js frame
        (nose towards -Z, +X = right)."""
        idx = conv.node_by_name.get(name)
        if idx is None:
            return None
        p = WM[idx][:3, 3]
        return [float(p[0]), float(p[1]), float(p[2])]

    # corner order: front left/right, rear left/right (GIANTS +X = left)
    CORNERS = (("FL", "wheel_VL", True), ("FR", "wheel_VR", True),
               ("RL", "wheel_HL", False), ("RR", "wheel_HR", False))
    wheels = []
    for wid, knuckle, steer in CORNERS:
        pivot_name = knuckle + "_rot"
        p = world_pos(knuckle)
        pv = world_pos(pivot_name)
        if p is None:
            # fall back to any pivot that starts with the knuckle name
            alt = [n for n in conv.node_by_name if n.lower().startswith(knuckle.lower())]
            if alt:
                p = world_pos(alt[0])
                pivot_name = alt[0]
        if p is None:
            continue
        entry = {
            "id": wid, "node": pivot_name, "knuckle": knuckle,
            "position": [round(v, 4) for v in p],
            "radius": 0.456, "width": 0.305,
            "steer": steer, "drive": True,
        }
        if pv:
            entry["pivot"] = [round(v, 4) for v in pv]
        # which rim belongs to this pivot?
        rim = next((r for r, pn in rim_to_pivot.items() if pn == pivot_name), None)
        if rim:
            entry["rim"] = rim
            geom = rim_geom.get(rim)
            if geom is not None:
                _pos, axis, centres = geom
                entry["axleAxis"] = "xyz"[axis]
                if len(centres) > 1:
                    entry["dualOffsets"] = [round(c, 4) for c in centres]
        wheels.append(entry)

    beacons = []
    for i, idx in enumerate(beacon_ids):
        p = WM[idx][:3, 3]
        beacons.append({"node": conv.gltf.nodes[idx]["name"],
                        "position": [round(float(p[0]), 4), round(float(p[1]), 4), round(float(p[2]), 4)],
                        "color": [0.16, 0.42, 1.0]})
    blitzers = []
    for i, idx in enumerate(blitzer_ids):
        p = WM[idx][:3, 3]
        blitzers.append({"node": conv.gltf.nodes[idx]["name"],
                         "position": [round(float(p[0]), 4), round(float(p[1]), 4), round(float(p[2]), 4)],
                         "color": [0.2, 0.5, 1.0]})

    lo = np.array([1e9, 1e9, 1e9])
    hi = -lo
    for idx, nd in enumerate(conv.gltf.nodes):
        if "mesh" not in nd:
            continue
        m = WM[idx]
        c = m[:3, 3]
        lo = np.minimum(lo, c)
        hi = np.maximum(hi, c)
    if np.all(lo > 1e8):
        bbox = {"min": [0, 0, 0], "max": [0, 0, 0]}
    else:
        bbox = {"min": [round(float(v), 3) for v in lo],
                "max": [round(float(v), 3) for v in hi]}

    meta = {
        "generated": "i3d2gltf",
        "bbox": bbox,
        "stats": dict(conv.stats, glbBytes=size),
        "nodes": conv.node_by_name,
        "wheels": wheels,
        "beacons": beacons,
        "blitzers": blitzers,
    }
    out_meta.parent.mkdir(parents=True, exist_ok=True)
    out_meta.write_text(json.dumps(meta, indent=1), encoding="utf-8")
    print("wrote", out_meta)
    print("stats:", json.dumps(meta["stats"]))
    print("bbox:", bbox)

    # ── vehicle pack manifest ──
    if not args.no_manifest:
        from .vehicle_manifest import (build_manifest, parse_vehicle_xml,
                                       parse_wheel_config, write_manifest, register_vehicle)
        vxml = parse_vehicle_xml(layout["vehicle_xml"]) if layout["vehicle_xml"] else {}
        wcfg = parse_wheel_config(layout["wheels_xml"]) if layout["wheels_xml"] else {}
        vid = args.vehicle_id
        manifest = build_manifest(
            vid, vxml, wcfg, meta,
            model_url=f"./models/{vid}.glb",
            model_meta=f"./models/{vid}.meta.json",
            name_zh=args.name_zh,
            description=args.description,
            source=(f"FS25 mod: {layout['vehicle_xml'].stem}" if layout["vehicle_xml"] else ""),
            mod_name=(layout["vehicle_xml"].stem if layout["vehicle_xml"] else f"FS25_{vid}"),
        )
        mpath = REPO / "public" / "vehicles" / (vid + ".json")
        write_manifest(mpath, manifest)
        print("wrote", mpath)
        register_vehicle(REPO / "public" / "vehicles" / "index.json", {
            "id": vid,
            "name": manifest["name"],
            "nameZh": manifest["nameZh"],
            "description": manifest["description"],
            "manifest": vid + ".json",
        }, make_default=(vid == "lizard_hlf20"))
        print("registered", vid)
    return 0


if __name__ == "__main__":
    sys.exit(main())
