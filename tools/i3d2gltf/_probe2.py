import sys, struct
import numpy as np
sys.path.insert(0, 'tools')
from i3d2gltf.vendor_giants.shapes_cipher import CipherStream, FileHeader, I3DCipher

path = r'assets_src/lizardHLF20.i3d.shapes'
f = open(path,'rb'); hdr = FileHeader.read(f)
stream = CipherStream(f, I3DCipher(hdr.seed))
n = struct.unpack('<I', stream.read(4))[0]
for e in range(n):
    et = struct.unpack('<I', stream.read(4))[0]
    sz = struct.unpack('<I', stream.read(4))[0]
    buf = stream.read(sz)
    if et != 1: continue
    nl = struct.unpack_from('<i', buf, 0)[0]
    name = buf[4:4+nl].decode('ascii','replace')
    if name != 'Cube.241': continue
    base = ((4+nl+3)//4)*4
    cc, ns, vc, opt = struct.unpack_from('<IIII', buf, base+20)
    index_bytes = (cc//3)*3*2
    stream_bytes = vc*12 + vc*12 + vc*16 + vc*8
    print('cc=%d ns=%d vc=%d size=%d index_bytes=%d stream_bytes=%d' % (cc,ns,vc,sz,index_bytes,stream_bytes))
    for idx_start in range(88, 112):
        pos_start = (idx_start + index_bytes + 3) & ~3
        if pos_start + stream_bytes > sz: continue
        probe = np.frombuffer(bytes(buf[idx_start:idx_start+index_bytes]), dtype='<u2')
        inrange = float((probe < vc).mean())
        nrm = np.frombuffer(bytes(buf[pos_start+vc*12: pos_start+vc*24]), dtype='<f4').reshape(-1,3)
        frac = float((np.abs(np.linalg.norm(nrm,axis=1)-1.0) <= 1e-2).mean())
        end = pos_start + stream_bytes
        print('  idx_start=%3d pos_start=%4d end=%5d leftover=%2d idx_inrange=%.3f maxidx=%6d normfrac=%.3f' % (
            idx_start, pos_start, end, sz-end, inrange, int(probe.max()), frac))
    # raw bytes 88..130
    print('  u16 from 88:', struct.unpack_from('<21H', buf, 88))
    break
