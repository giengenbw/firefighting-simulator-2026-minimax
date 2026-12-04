"""GIANTS .i3d.shapes (FS25, container version 10) reader.

The cipher (XOR block cipher + key table) is the vendored MIT code in
vendor_giants/ (ConGan98/I3d-Blender-Addon).  The *shape content*
layout for container version 10 is decoded here, because the upstream
shapes_entity.py only implements the version 2..9 layout and silently
mis-reads v10 subset tables.

v10 shape entity layout (derived empirically from the FS25 assets in
assets_src and validated by the invariants checked in _parse_shape):

    I3DPart header
        u32 name_len, name bytes, align 4, u32 shape_id
    I3DShape
        vec4  bounding_volume  (centre.xyz, radius)
        u32   corner_count
        u32   num_subsets
        u32   vertex_count
        u32   options
        u32   reserved (always 0)
        per subset: u32 first_vertex, u32 num_vertices,
                    u32 first_index, u32 num_indices,
                    f32 uv_density * (number of UV sets present)
        <variable-size block, contents not required by this converter>
        u16 index array (corner_count entries)      [4-byte aligned start]
        align 4
        vec3 position * vertex_count
        vec3 normal  * vertex_count        (if OPT_HAS_NORMALS)
        vec4 tangent * vertex_count        (if OPT_HAS_TANGENTS)
        vec2 uv      * vertex_count * n_uv (UV1..UV4, in order)
        vec4 color   * vertex_count        (if OPT_HAS_VERTEX_COLOR)
        u32   attachment_count (+ attachment payloads)

The variable-size block between the subset table and the index array is
skipped.  The index array start is recovered by scoring every plausible
4-byte aligned candidate: the winner is the one whose triangles agree
with the per-vertex normals, which is an unambiguous signal.
"""
from __future__ import annotations

import struct
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np

from .vendor_giants.shapes_cipher import CipherStream, FileHeader, I3DCipher

# I3DShape option flags
OPT_HAS_NORMALS = 0x001
OPT_HAS_UV1 = 0x002
OPT_HAS_UV2 = 0x004
OPT_HAS_UV3 = 0x008
OPT_HAS_UV4 = 0x010
OPT_HAS_VERTEX_COLOR = 0x020
OPT_HAS_SKINNING = 0x040
OPT_HAS_TANGENTS = 0x080
OPT_SINGLE_BLEND_WEIGHTS = 0x100
OPT_HAS_GENERIC = 0x200

SUPPORTED_VERSIONS = range(2, 11)


@dataclass
class ShapeSubset:
    first_vertex: int
    num_vertices: int
    first_index: int
    num_indices: int
    uv_density: list = field(default_factory=list)


@dataclass
class ShapeData:
    name: str
    shape_id: int
    bounding_volume: tuple
    vertex_count: int
    corner_count: int
    options: int
    subsets: list = field(default_factory=list)
    indices: np.ndarray = None
    positions: np.ndarray = None
    normals: np.ndarray = None
    tangents: np.ndarray = None
    uv_sets: list = field(default_factory=list)
    colors: np.ndarray = None
    agreement: float = 0.0

    @property
    def uv_count(self) -> int:
        return len(self.uv_sets)


def _align4(x: int) -> int:
    return (x + 3) & ~3


def _f32(buf: bytes, off: int, count: int) -> np.ndarray:
    return np.frombuffer(bytes(buf[off:off + count * 4]), dtype="<f4")


def _score(indices, positions, normals) -> float:
    """Fraction of triangles whose geometric normal agrees with the
    per-vertex normals.  1.0 = perfect, ~0.5 = random."""
    if indices.size < 3:
        return 0.0
    t = indices.reshape(-1, 3)
    a = positions[t[:, 0]]
    b = positions[t[:, 1]]
    c = positions[t[:, 2]]
    gn = np.cross(b - a, c - a)
    gl = np.linalg.norm(gn, axis=1)
    ok = gl > 1e-12
    if ok.sum() == 0:
        return 0.0
    if normals is None:
        return float(ok.mean())
    vn = normals[t[:, 0]] + normals[t[:, 1]] + normals[t[:, 2]]
    n = np.linalg.norm(vn, axis=1)
    valid = ok & (n > 1e-9)
    if valid.sum() == 0:
        return 0.0
    vn = vn[valid] / n[valid][:, None]
    g = gn[valid] / gl[valid][:, None]
    dot = np.abs(np.sum(g * vn, axis=1))
    return float((dot > 0.5).sum()) / float(valid.sum())


def _parse_shape(buf, file_version, name, shape_id, bounding, corner_count,
                 num_subsets, vertex_count, options) -> "ShapeData":
    """Parse a v10 shape entity payload (already decrypted)."""
    size = len(buf)
    has_normals = bool(options & OPT_HAS_NORMALS)
    has_tangents = bool(options & OPT_HAS_TANGENTS)
    has_color = bool(options & OPT_HAS_VERTEX_COLOR)
    uv_present = [bool(options & (OPT_HAS_UV1 << i)) for i in range(4)]
    n_uv = sum(uv_present)

    if corner_count % 3:
        raise ValueError(f"shape {name!r}: corner_count {corner_count} not divisible by 3")

    # --- subset table -------------------------------------------------
    name_len = struct.unpack_from("<i", buf, 0)[0]
    off = _align4(4 + name_len) + 4 + 16 + 16
    off += 4  # reserved u32
    subsets = []
    for _ in range(num_subsets):
        fv, nv, fi, ni = struct.unpack_from("<IIII", buf, off)
        off += 16
        uvd = []
        for i in range(4):
            if uv_present[i]:
                uvd.append(struct.unpack_from("<f", buf, off)[0])
                off += 4
        subsets.append(ShapeSubset(fv, nv, fi, ni, uvd))

    # --- stream geometry ----------------------------------------------
    idx_bytes = 2 if vertex_count <= 0x10000 else 4
    tri_count = corner_count // 3
    index_bytes = tri_count * 3 * idx_bytes
    pos_bytes = vertex_count * 12
    norm_bytes = vertex_count * 12 if has_normals else 0
    tan_bytes = vertex_count * 16 if has_tangents else 0
    uv_bytes = vertex_count * 8 * n_uv
    col_bytes = vertex_count * 16 if has_color else 0
    stream_bytes = pos_bytes + norm_bytes + tan_bytes + uv_bytes + col_bytes

    # --- locate the index array ----------------------------------------
    # An unknown-size block sits between the subset table and the index
    # array.  Try every plausible 4-byte aligned start and keep the one
    # whose triangles agree with the vertex normals.
    best = None
    for idx_start in range(off, off + 257, 4):
        pos_start = _align4(idx_start + index_bytes)
        if pos_start + stream_bytes > size:
            continue
        if idx_bytes == 2:
            probe = np.frombuffer(bytes(buf[idx_start:idx_start + index_bytes]), dtype="<u2")
        else:
            probe = np.frombuffer(bytes(buf[idx_start:idx_start + index_bytes]), dtype="<u4")
        if probe.size != corner_count or (probe.size and int(probe.max()) >= vertex_count):
            continue
        pos = _f32(buf, pos_start, vertex_count * 3).reshape(-1, 3).astype(np.float64)
        if not np.isfinite(pos).all():
            continue
        nrm = None
        if has_normals:
            nrm = _f32(buf, pos_start + pos_bytes, vertex_count * 3).reshape(-1, 3).astype(np.float64)
            if not np.isfinite(nrm).all():
                continue
        sc = _score(probe.astype(np.uint32), pos, nrm)
        if best is None or sc > best[0]:
            best = (sc, idx_start, pos_start, probe.astype(np.uint32))
        if sc > 0.995:
            break
    if best is None or best[0] < 0.35:
        raise ValueError(f"shape {name!r}: cannot locate vertex streams (size={size})")
    agreement, idx_start, pos_start, indices = best

    # --- vertex streams ------------------------------------------------
    p = pos_start
    positions = _f32(buf, p, vertex_count * 3).reshape(-1, 3).astype(np.float64)
    p += pos_bytes
    normals = None
    if has_normals:
        normals = _f32(buf, p, vertex_count * 3).reshape(-1, 3).astype(np.float64)
        p += norm_bytes
    tangents = None
    if has_tangents:
        tangents = _f32(buf, p, vertex_count * 4).reshape(-1, 4).astype(np.float64)
        p += tan_bytes
    uv_sets = []
    for i in range(4):
        if not uv_present[i]:
            uv_sets.append(None)
            continue
        uv_sets.append(_f32(buf, p, vertex_count * 2).reshape(-1, 2).astype(np.float64))
        p += vertex_count * 8
    colors = None
    if has_color:
        colors = _f32(buf, p, vertex_count * 4).reshape(-1, 4).astype(np.float64)
        p += col_bytes

    # --- validation -----------------------------------------------------
    problems = []
    if indices.size != corner_count:
        problems.append(f"index count {indices.size} != corners {corner_count}")
    if indices.size and int(indices.max()) >= vertex_count:
        problems.append(f"index out of range (max {int(indices.max())} >= {vertex_count})")
    if not np.isfinite(positions).all():
        problems.append("non-finite positions")
    if subsets:
        if sum(s.num_vertices for s in subsets) != vertex_count:
            problems.append("subset vertex counts do not sum to vertex_count")
        if sum(s.num_indices for s in subsets) != corner_count:
            problems.append("subset index counts do not sum to corner_count")
    if p > size:
        problems.append(f"vertex streams overrun entity ({p} > {size})")
    if problems:
        raise ValueError(f"shape {name!r}: " + "; ".join(problems))

    return ShapeData(
        name=name, shape_id=shape_id, bounding_volume=bounding,
        vertex_count=vertex_count, corner_count=corner_count, options=options,
        subsets=subsets, indices=indices, positions=positions, normals=normals,
        tangents=tangents, uv_sets=uv_sets, colors=colors, agreement=agreement,
    )


def parse_external_shapes(path) -> dict:
    """Parse a .i3d.shapes file -> {shape_id: ShapeData}."""
    path = Path(path)
    shapes = {}
    with open(path, "rb") as f:
        header = FileHeader.read(f)
        if header.version not in SUPPORTED_VERSIONS:
            raise ValueError(f"{path}: unsupported container version {header.version}")
        stream = CipherStream(f, I3DCipher(header.seed))
        count = struct.unpack("<I", stream.read(4))[0]
        if not (0 <= count <= 1_000_000):
            raise ValueError(f"{path}: insane entity count {count}")
        for i in range(count):
            etype = struct.unpack("<I", stream.read(4))[0]
            size = struct.unpack("<I", stream.read(4))[0]
            data = stream.read(size)
            if len(data) != size:
                raise ValueError(f"{path}: truncated entity #{i}")
            if etype != 1:
                continue
            name_len = struct.unpack_from("<i", data, 0)[0]
            name = data[4:4 + name_len].decode("ascii", errors="replace")
            base = _align4(4 + name_len)
            shape_id = struct.unpack_from("<I", data, base)[0]
            bounding = struct.unpack_from("<ffff", data, base + 4)
            cc, ns, vc, opt = struct.unpack_from("<IIII", data, base + 20)
            shapes[shape_id] = _parse_shape(data, header.version, name, shape_id,
                                            bounding, cc, ns, vc, opt)
    return shapes
