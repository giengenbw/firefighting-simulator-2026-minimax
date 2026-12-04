import sys, time
import numpy as np
sys.path.insert(0, 'tools')
from i3d2gltf.i3d_shapes import parse_external_shapes

FILES = [
    r'assets_src/lizardHLF20.i3d.shapes',
    r'assets_src/wheels/wheels_lizardHLF20.i3d.shapes',
    r'assets_src/shared/beaconlights/beaconLights.i3d.shapes',
    r'assets_src/shared/frontblitzer/Hella_BST.i3d.shapes',
]
grand_v = grand_t = 0
for path in FILES:
    t0 = time.time()
    try:
        shapes = parse_external_shapes(path)
    except Exception as e:
        print('FAIL', path, type(e).__name__, e)
        continue
    v = sum(s.vertex_count for s in shapes.values())
    t = sum(s.corner_count // 3 for s in shapes.values())
    grand_v += v; grand_t += t
    # geometric normal agreement metric
    agree = []
    for s in shapes.values():
        if s.normals is None or s.indices.size == 0:
            continue
        idx = s.indices.reshape(-1, 3)
        p = s.positions
        a = p[idx[:,0]]; b = p[idx[:,1]]; c = p[idx[:,2]]
        gn = np.cross(b-a, c-a)
        gl = np.linalg.norm(gn, axis=1)
        ok = gl > 1e-12
        if ok.sum() == 0:
            continue
        vn = s.normals[idx[:,0]] + s.normals[idx[:,1]] + s.normals[idx[:,2]]
        vn = vn / np.maximum(np.linalg.norm(vn, axis=1, keepdims=True), 1e-12)
        dot = np.abs(np.sum((gn[ok]/gl[ok,None]) * vn[ok], axis=1))
        agree.append(float((dot > 0.5).mean()))
    agree = np.array(agree)
    print('%-52s shapes=%3d verts=%7d tris=%7d  agree mean=%.4f min=%.4f  (%.1fs)' % (
        path, len(shapes), v, t, agree.mean(), agree.min(), time.time()-t0))
print('TOTAL verts', grand_v, 'tris', grand_t)
