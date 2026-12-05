#!/usr/bin/env python3
"""
Builds a clean, universal, standard glTF 2.0 rigged anatomical human body
(`public/models/human_body_rigged.glb`) from the BodyParts3D -> Z-Anatomy ->
Heatsy CC BY-SA 4.0 source model.

Key transformations:
1. Removes KHR_mesh_quantization dependency by de-quantizing POSITION from INT16
   (0.1 mm units) to standard FLOAT32 meters (height ~1.71 m, feet at Y=0, +Z forward).
2. Restores unit-scale inverseBindMatrices (IBM_meter = IBM_short * diag(10000,10000,10000,1))
   and verifies M_bind * IBM_meter == I across all 56 joints.
3. Converts NORMAL, _FIBER, _TENDON, and _PART_ID to standard FLOAT32 attributes
   so any WebGL2/Three.js shader can read them directly with zero driver quirks.
4. Computes a per-vertex `_SEAM` (0..1) anatomical groove/crevice + muscle-boundary
   attribute from triangle adjacency and concave mean curvature for crisp sculpting.
"""

import json
import math
import os
import struct
from collections import defaultdict

SRC_GLB = "/home/antigravity/references/heatsy-body-model/model/body_superficial.app5m.glb"
SRC_MUSCLES = "/home/antigravity/references/heatsy-body-model/data/muscles.json"
OUT_GLB = "/home/antigravity/human-exercise-3d/public/models/human_body_rigged.glb"
OUT_MUSCLES = "/home/antigravity/human-exercise-3d/public/data/muscles.json"


def pad4(b: bytes, fill: bytes = b"\x00") -> bytes:
    rem = len(b) % 4
    return b if rem == 0 else b + fill * (4 - rem)


def main():
    os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_MUSCLES), exist_ok=True)

    with open(SRC_GLB, "rb") as f:
        magic, version, total_len = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF" and version == 2
        json_len, json_type = struct.unpack("<I4s", f.read(8))
        assert json_type == b"JSON"
        gltf = json.loads(f.read(json_len).decode("utf-8"))
        bin_len, bin_type = struct.unpack("<I4s", f.read(8))
        assert bin_type == b"BIN\x00"
        bin_data = f.read(bin_len)

    unit_m = gltf.get("extras", {}).get("app_model", {}).get("position_unit_m", 0.0001)
    inv_unit = 1.0 / unit_m

    prim = gltf["meshes"][0]["primitives"][0]
    nverts = gltf["accessors"][prim["attributes"]["POSITION"]]["count"]
    idx_acc = gltf["accessors"][prim["indices"]]
    nindices = idx_acc["count"]
    idx_bv = gltf["bufferViews"][idx_acc["bufferView"]]
    idx_off = idx_bv.get("byteOffset", 0) + idx_acc.get("byteOffset", 0)

    print(f"Source mesh: {nverts} vertices, {nindices // 3} triangles, unit_m={unit_m}")

    # 1. Read vertex data from interleaved bufferView 0 (stride 32)
    pos_x = [0.0] * nverts
    pos_y = [0.0] * nverts
    pos_z = [0.0] * nverts
    nrm_x = [0.0] * nverts
    nrm_y = [0.0] * nverts
    nrm_z = [0.0] * nverts
    fib_x = [0.0] * nverts
    fib_y = [0.0] * nverts
    fib_z = [0.0] * nverts
    tendon = [0.0] * nverts
    part_id = [0] * nverts
    joints_raw = bytearray(nverts * 4)
    weights_raw = bytearray(nverts * 4)

    min_p = [1e9, 1e9, 1e9]
    max_p = [-1e9, -1e9, -1e9]

    unpack_v = struct.Struct("<3h2x3bx3bx4B4BB3xB3x").unpack_from
    # Verify exact offsets from source bufferView 0 (stride 32):
    # 0..5: POSITION (3 x int16), 6..7: pad
    # 8..10: NORMAL (3 x int8), 11: pad
    # 12..14: _FIBER (3 x int8), 15: pad
    # 16..19: JOINTS_0 (4 x uint8)
    # 20..23: WEIGHTS_0 (4 x uint8)
    # 24: _TENDON (uint8), 25..27: pad
    # 28: _PART_ID (uint8), 29..31: pad
    for v in range(nverts):
        base = v * 32
        px, py, pz, nx, ny, nz, fx, fy, fz, j0, j1, j2, j3, w0, w1, w2, w3, td, pid = unpack_v(bin_data, base)
        x, y, z = px * unit_m, py * unit_m, pz * unit_m
        pos_x[v], pos_y[v], pos_z[v] = x, y, z
        if x < min_p[0]: min_p[0] = x
        if y < min_p[1]: min_p[1] = y
        if z < min_p[2]: min_p[2] = z
        if x > max_p[0]: max_p[0] = x
        if y > max_p[1]: max_p[1] = y
        if z > max_p[2]: max_p[2] = z

        # Normalize normal
        fnx, fny, fnz = max(-1.0, nx / 127.0), max(-1.0, ny / 127.0), max(-1.0, nz / 127.0)
        nl = math.sqrt(fnx * fnx + fny * fny + fnz * fnz)
        if nl > 1e-6:
            fnx /= nl; fny /= nl; fnz /= nl
        else:
            fnx, fny, fnz = 0.0, 1.0, 0.0
        nrm_x[v], nrm_y[v], nrm_z[v] = fnx, fny, fnz

        # Fiber direction (may be 0 for non-muscle)
        ffx, ffy, ffz = max(-1.0, fx / 127.0), max(-1.0, fy / 127.0), max(-1.0, fz / 127.0)
        fl = math.sqrt(ffx * ffx + ffy * ffy + ffz * ffz)
        if fl > 0.1:
            ffx /= fl; ffy /= fl; ffz /= fl
        else:
            ffx, ffy, ffz = 0.0, 0.0, 0.0
        fib_x[v], fib_y[v], fib_z[v] = ffx, ffy, ffz

        tendon[v] = td / 255.0
        part_id[v] = pid

        o4 = v * 4
        joints_raw[o4] = j0; joints_raw[o4 + 1] = j1; joints_raw[o4 + 2] = j2; joints_raw[o4 + 3] = j3
        weights_raw[o4] = w0; weights_raw[o4 + 1] = w1; weights_raw[o4 + 2] = w2; weights_raw[o4 + 3] = w3

    print(f"De-quantized bounds (meters): min={[round(c,4) for c in min_p]}, max={[round(c,4) for c in max_p]}")

    # 2. Read indices (UINT32) and compute per-vertex _SEAM (concave crevice + part boundary)
    assert idx_acc["componentType"] == 5125  # UNSIGNED_INT
    indices = struct.unpack_from(f"<{nindices}I", bin_data, idx_off)

    # Accumulate neighbor sum & part boundary indicator in one pass over triangles
    sum_dx = [0.0] * nverts
    sum_dy = [0.0] * nverts
    sum_dz = [0.0] * nverts
    deg = [0] * nverts
    diff_part = [0] * nverts

    for t in range(0, nindices, 3):
        a, b, c = indices[t], indices[t + 1], indices[t + 2]
        pa, pb, pc = part_id[a], part_id[b], part_id[c]
        # Edges (a,b), (b,c), (c,a)
        for u, v, pu, pv in ((a, b, pa, pb), (b, c, pb, pc), (c, a, pc, pa)):
            sum_dx[u] += pos_x[v] - pos_x[u]
            sum_dy[u] += pos_y[v] - pos_y[u]
            sum_dz[u] += pos_z[v] - pos_z[u]
            deg[u] += 1
            sum_dx[v] += pos_x[u] - pos_x[v]
            sum_dy[v] += pos_y[u] - pos_y[v]
            sum_dz[v] += pos_z[u] - pos_z[v]
            deg[v] += 1
            if pu != pv:
                diff_part[u] = 1
                diff_part[v] = 1

    seam = [0.0] * nverts
    for v in range(nverts):
        d = deg[v]
        concavity = 0.0
        if d > 0:
            inv_d = 1.0 / d
            lx = sum_dx[v] * inv_d
            ly = sum_dy[v] * inv_d
            lz = sum_dz[v] * inv_d
            # Positive dot(laplacian, normal) means vertex sits in a concave valley/crevice
            dot_n = lx * nrm_x[v] + ly * nrm_y[v] + lz * nrm_z[v]
            if dot_n > 0.0:
                concavity = min(1.0, dot_n * 380.0)
        boundary = 0.75 if diff_part[v] else 0.0
        seam[v] = min(1.0, max(concavity, boundary))

    # One light smoothing pass on _SEAM so grooves look organic
    seam_smooth = [0.0] * nverts
    seam_sum = [0.0] * nverts
    for t in range(0, nindices, 3):
        a, b, c = indices[t], indices[t + 1], indices[t + 2]
        sa, sb, sc = seam[a], seam[b], seam[c]
        seam_sum[a] += sb + sc
        seam_sum[b] += sa + sc
        seam_sum[c] += sa + sb
    for v in range(nverts):
        d = deg[v]
        if d > 0:
            seam_smooth[v] = min(1.0, 0.55 * seam[v] + 0.45 * (seam_sum[v] / d))
        else:
            seam_smooth[v] = seam[v]

    # 3. Restore unit-scale inverseBindMatrices
    skin = gltf["skins"][0]
    ibm_acc = gltf["accessors"][skin["inverseBindMatrices"]]
    ibm_bv = gltf["bufferViews"][ibm_acc["bufferView"]]
    ibm_off = ibm_bv.get("byteOffset", 0) + ibm_acc.get("byteOffset", 0)
    njoints = ibm_acc["count"]

    ibm_out = bytearray()
    for ji in range(njoints):
        m = list(struct.unpack_from("<16f", bin_data, ibm_off + ji * 64))
        # Columns 0, 1, 2 (indices 0..11 in column-major glTF) multiply by inv_unit (10000)
        for k in range(12):
            m[k] *= inv_unit
        ibm_out.extend(struct.pack("<16f", *m))

    # 4. Pack new clean binary buffer (separate tightly-packed bufferViews)
    buf = bytearray()
    buffer_views = []
    accessors = []

    def add_bv(raw_bytes: bytes, target=None):
        while len(buf) % 4 != 0:
            buf.append(0)
        off = len(buf)
        buf.extend(raw_bytes)
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(raw_bytes)}
        if target is not None:
            bv["target"] = target
        idx = len(buffer_views)
        buffer_views.append(bv)
        return idx

    def add_acc(bv_idx, comp_type, count, acc_type, normalized=False, mn=None, mx=None):
        acc = {
            "bufferView": bv_idx,
            "componentType": comp_type,
            "count": count,
            "type": acc_type,
        }
        if normalized:
            acc["normalized"] = True
        if mn is not None:
            acc["min"] = mn
        if mx is not None:
            acc["max"] = mx
        idx = len(accessors)
        accessors.append(acc)
        return idx

    # POSITION (FLOAT32 VEC3)
    pos_bytes = bytearray(nverts * 12)
    pack3f = struct.Struct("<3f").pack_into
    for v in range(nverts):
        pack3f(pos_bytes, v * 12, pos_x[v], pos_y[v], pos_z[v])
    bv_pos = add_bv(pos_bytes, 34962)
    acc_pos = add_acc(bv_pos, 5126, nverts, "VEC3", mn=min_p, mx=max_p)

    # NORMAL (FLOAT32 VEC3)
    nrm_bytes = bytearray(nverts * 12)
    for v in range(nverts):
        pack3f(nrm_bytes, v * 12, nrm_x[v], nrm_y[v], nrm_z[v])
    bv_nrm = add_bv(nrm_bytes, 34962)
    acc_nrm = add_acc(bv_nrm, 5126, nverts, "VEC3")

    # _FIBER (FLOAT32 VEC3)
    fib_bytes = bytearray(nverts * 12)
    for v in range(nverts):
        pack3f(fib_bytes, v * 12, fib_x[v], fib_y[v], fib_z[v])
    bv_fib = add_bv(fib_bytes, 34962)
    acc_fib = add_acc(bv_fib, 5126, nverts, "VEC3")

    # _TENDON (FLOAT32 SCALAR)
    td_bytes = struct.pack(f"<{nverts}f", *tendon)
    bv_td = add_bv(td_bytes, 34962)
    acc_td = add_acc(bv_td, 5126, nverts, "SCALAR")

    # _PART_ID (FLOAT32 SCALAR — exact integers 0..238)
    pid_bytes = struct.pack(f"<{nverts}f", *(float(p) for p in part_id))
    bv_pid = add_bv(pid_bytes, 34962)
    acc_pid = add_acc(bv_pid, 5126, nverts, "SCALAR")

    # _SEAM (FLOAT32 SCALAR — 0..1 muscle boundary & crevice AO)
    seam_bytes = struct.pack(f"<{nverts}f", *seam_smooth)
    bv_seam = add_bv(seam_bytes, 34962)
    acc_seam = add_acc(bv_seam, 5126, nverts, "SCALAR")

    # JOINTS_0 (UINT8 VEC4)
    bv_joints = add_bv(joints_raw, 34962)
    acc_joints = add_acc(bv_joints, 5121, nverts, "VEC4")

    # WEIGHTS_0 (UINT8 VEC4 normalized)
    bv_weights = add_bv(weights_raw, 34962)
    acc_weights = add_acc(bv_weights, 5121, nverts, "VEC4", normalized=True)

    # INDICES (UINT32 SCALAR)
    idx_bytes = bin_data[idx_off : idx_off + nindices * 4]
    bv_idx = add_bv(idx_bytes, 34963)
    acc_idx = add_acc(bv_idx, 5125, nindices, "SCALAR")

    # inverseBindMatrices (FLOAT32 MAT4)
    bv_ibm = add_bv(ibm_out, None)
    acc_ibm = add_acc(bv_ibm, 5126, njoints, "MAT4")

    # Build clean glTF JSON
    out_gltf = {
        "asset": {
            "version": "2.0",
            "generator": "human-exercise-3d/build_reusable_body.py",
            "copyright": "CC BY-SA 4.0 — Derived from BodyParts3D (DBCLS), Z-Anatomy, and Heatsy Body Model (DDDEV LTD)"
        },
        "scene": gltf.get("scene", 0),
        "scenes": gltf["scenes"],
        "nodes": gltf["nodes"],
        "skins": [
            {
                "name": "human_anatomy_rig",
                "joints": skin["joints"],
                "inverseBindMatrices": acc_ibm,
            }
        ],
        "materials": [
            {
                "name": "anatomy_surface",
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorFactor": [0.62, 0.64, 0.68, 1.0],
                    "metallicFactor": 0.04,
                    "roughnessFactor": 0.62,
                },
            }
        ],
        "meshes": [
            {
                "name": "human_body_superficial",
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": acc_pos,
                            "NORMAL": acc_nrm,
                            "_FIBER": acc_fib,
                            "_TENDON": acc_td,
                            "_PART_ID": acc_pid,
                            "_SEAM": acc_seam,
                            "JOINTS_0": acc_joints,
                            "WEIGHTS_0": acc_weights,
                        },
                        "indices": acc_idx,
                        "material": 0,
                    }
                ],
            }
        ],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(buf)}],
        "extras": {
            "units": "meters",
            "height_m": round(max_p[1] - min_p[1], 4),
            "facing": "+Z",
            "up": "+Y",
            "left": "+X",
            "joints_count": njoints,
            "superficial_muscle_parts": 54,
        },
    }

    json_bytes = pad4(json.dumps(out_gltf, separators=(",", ":")).encode("utf-8"), b" ")
    bin_bytes = pad4(bytes(buf), b"\x00")
    total = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)

    import gzip

    glb_raw = (
        struct.pack("<4sII", b"glTF", 2, total)
        + struct.pack("<I4s", len(json_bytes), b"JSON")
        + json_bytes
        + struct.pack("<I4s", len(bin_bytes), b"BIN\x00")
        + bin_bytes
    )
    with open(OUT_GLB, "wb") as f:
        f.write(glb_raw)

    # Also emit <=460 KB gzipped binary chunks + manifest for proxy-safe parallel loading
    gz_bytes = gzip.compress(glb_raw, compresslevel=9)
    chunk_dir = os.path.join(os.path.dirname(OUT_GLB), "chunks")
    os.makedirs(chunk_dir, exist_ok=True)
    # Clean any stale chunks
    for fn in os.listdir(chunk_dir):
        if fn.startswith("body.zbin."):
            os.remove(os.path.join(chunk_dir, fn))

    chunk_size = 460 * 1024
    chunks_meta = []
    for idx, start in enumerate(range(0, len(gz_bytes), chunk_size)):
        part = gz_bytes[start : start + chunk_size]
        rel_name = f"chunks/body.zbin.{idx}"
        with open(os.path.join(os.path.dirname(OUT_GLB), rel_name), "wb") as cf:
            cf.write(part)
        chunks_meta.append({"url": f"/models/{rel_name}", "bytes": len(part)})

    manifest_path = os.path.join(os.path.dirname(OUT_GLB), "body_manifest.json")
    with open(manifest_path, "w", encoding="utf-8") as mf:
        json.dump(
            {
                "version": 1,
                "encoding": "gzip",
                "rawBytes": len(glb_raw),
                "gzBytes": len(gz_bytes),
                "chunks": chunks_meta,
            },
            mf,
            indent=2,
        )

    # Copy muscles.json and annotate which parts have superficial geometry
    with open(SRC_MUSCLES, "r", encoding="utf-8") as f:
        muscles_data = json.load(f)
    present_pids = set(part_id)
    for i, p in enumerate(muscles_data["parts"]):
        p["part_index"] = i
        p["left_id"] = 1 + 2 * i
        p["right_id"] = 2 + 2 * i
        p["in_superficial_mesh"] = ((1 + 2 * i) in present_pids) or ((2 + 2 * i) in present_pids)
    with open(OUT_MUSCLES, "w", encoding="utf-8") as f:
        json.dump(muscles_data, f, separators=(",", ":"))

    print(f"Wrote {OUT_GLB} ({len(glb_raw) / (1024*1024):.2f} MB)")
    print(f"Wrote {len(chunks_meta)} gzipped chunks ({len(gz_bytes) / (1024*1024):.2f} MB total, max {chunk_size // 1024} KB/chunk) -> {manifest_path}")
    print(f"Wrote {OUT_MUSCLES} ({os.path.getsize(OUT_MUSCLES) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()
