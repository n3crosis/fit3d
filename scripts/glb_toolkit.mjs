/**
 * Shared GLB Processing, Component Extraction, Simplification & Texture Compression Toolkit
 *
 * Designed for official Technogym glTF 2.0 `.glb` assets from Google Drive:
 *   - Parses binary GLB into world-baked triangle primitives preserving POSITION, NORMAL, TEXCOORD_0 & PBR materials
 *     (including `KHR_mesh_quantization` normalized accessors and `EXT_texture_webp` textures)
 *   - Splits multi-object CAD meshes into 3D connected components (for extracting single dumbbells, kettlebells,
 *     barbells, plates, and separating moving machine arms/sleds/bars from static frames)
 *   - Applies exact transforms (rotateY/X/Z, scale, translate, groundY, recenterXZ) baked into vertices
 *   - Simplifies dense CAD geometry cleanly PER CONNECTED COMPONENT with `meshoptimizer` (`MeshoptSimplifier`),
 *     hard per-component triangle floors, strict error cap (<= 0.015), zero sloppy collapse on structural parts,
 *     and automatic surface-area + bounding-extent retention guards
 *   - Automatically repairs geometry integrity (inverted closed-shell winding, flipped vertex normals,
 *     degenerate triangles, and `doubleSided: true` on open thin sheet-metal shells & planar decals)
 *   - Downscales & compresses oversized embedded PNG/JPEG/WebP textures via Python Pillow
 *   - Exports compact, valid glTF 2.0 `.glb` files with native `KHR_mesh_quantization` (zero custom decoders
 *     required in Three.js `GLTFLoader`)
 */

import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import * as THREE from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';

await MeshoptSimplifier.ready;

const COMP_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COMPS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function readAccessor(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const compSize = COMP_BYTES[acc.componentType];
  const numComp = TYPE_COMPS[acc.type];
  const count = acc.count;
  const normalized = acc.normalized === true;
  const isFloatOut = acc.componentType === 5126 || normalized;
  const isSignedIntOut = !isFloatOut && (acc.componentType === 5120 || acc.componentType === 5122);
  const out = isFloatOut
    ? new Float32Array(count * numComp)
    : isSignedIntOut
      ? new Int32Array(count * numComp)
      : new Uint32Array(count * numComp);

  if (acc.bufferView === undefined) return out;

  const bv = gltf.bufferViews[acc.bufferView];
  const stride = bv.byteStride || compSize * numComp;
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);

  for (let i = 0; i < count; i++) {
    const off = base + i * stride;
    for (let k = 0; k < numComp; k++) {
      const p = off + k * compSize;
      let v = 0;
      if (acc.componentType === 5126) v = bin.readFloatLE(p);
      else if (acc.componentType === 5125) v = bin.readUInt32LE(p);
      else if (acc.componentType === 5123) v = bin.readUInt16LE(p);
      else if (acc.componentType === 5121) v = bin.readUInt8(p);
      else if (acc.componentType === 5122) v = bin.readInt16LE(p);
      else if (acc.componentType === 5120) v = bin.readInt8(p);
      if (normalized) {
        if (acc.componentType === 5120) v = Math.max(v / 127.0, -1.0);
        else if (acc.componentType === 5121) v = v / 255.0;
        else if (acc.componentType === 5122) v = Math.max(v / 32767.0, -1.0);
        else if (acc.componentType === 5123) v = v / 65535.0;
      }
      out[i * numComp + k] = v;
    }
  }
  return out;
}

function computeWorldMatrices(gltf) {
  const nodes = gltf.nodes || [];
  const local = nodes.map((n) => {
    const m = new THREE.Matrix4();
    if (n.matrix) {
      m.fromArray(n.matrix);
    } else {
      const p = new THREE.Vector3(...(n.translation || [0, 0, 0]));
      const q = new THREE.Quaternion(...(n.rotation || [0, 0, 0, 1]));
      const s = new THREE.Vector3(...(n.scale || [1, 1, 1]));
      m.compose(p, q, s);
    }
    return m;
  });
  const world = nodes.map(() => new THREE.Matrix4());
  const walk = (idx, parentMat) => {
    world[idx].multiplyMatrices(parentMat, local[idx]);
    for (const c of nodes[idx].children || []) walk(c, world[idx]);
  };
  const sc = (gltf.scenes || [])[gltf.scene || 0];
  const ident = new THREE.Matrix4();
  for (const r of sc?.nodes || []) walk(r, ident);
  return world;
}

export function computeBounds(positions) {
  if (!positions || positions.length === 0) {
    return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0] };
  }
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2];
    if (x < min[0]) min[0] = x;
    if (y < min[1]) min[1] = y;
    if (z < min[2]) min[2] = z;
    if (x > max[0]) max[0] = x;
    if (y > max[1]) max[1] = y;
    if (z > max[2]) max[2] = z;
  }
  if (!Number.isFinite(min[0])) {
    return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0] };
  }
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const center = [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5, (min[2] + max[2]) * 0.5];
  return { min, max, size, center };
}

export function computeDocBounds(doc) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const part of doc.parts) {
    const p = part.positions;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < min[0]) min[0] = p[i];
      if (p[i + 1] < min[1]) min[1] = p[i + 1];
      if (p[i + 2] < min[2]) min[2] = p[i + 2];
      if (p[i] > max[0]) max[0] = p[i];
      if (p[i + 1] > max[1]) max[1] = p[i + 1];
      if (p[i + 2] > max[2]) max[2] = p[i + 2];
    }
  }
  if (!Number.isFinite(min[0])) {
    return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0] };
  }
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const center = [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5, (min[2] + max[2]) * 0.5];
  return { min, max, size, center };
}

/**
 * Computes total triangle surface area (m^2) for indexed triangle geometry.
 */
export function computeIndexedSurfaceArea(positions, indices) {
  let area = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i] * 3;
    const b = indices[i + 1] * 3;
    const c = indices[i + 2] * 3;
    const ux = positions[b] - positions[a];
    const uy = positions[b + 1] - positions[a + 1];
    const uz = positions[b + 2] - positions[a + 2];
    const vx = positions[c] - positions[a];
    const vy = positions[c + 1] - positions[a + 1];
    const vz = positions[c + 2] - positions[a + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    area += 0.5 * Math.hypot(nx, ny, nz);
  }
  return area;
}

/**
 * Computes total triangle surface area (m^2) for a single part.
 */
export function computePartSurfaceArea(part) {
  return computeIndexedSurfaceArea(part.positions, part.indices);
}

/**
 * Computes axis-aligned bounds strictly over vertices referenced by `indices`.
 */
export function computeIndexedBounds(positions, indices) {
  if (!indices || indices.length === 0) {
    return { min: [0, 0, 0], max: [0, 0, 0], size: [0, 0, 0], center: [0, 0, 0] };
  }
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < indices.length; i++) {
    const o = indices[i] * 3;
    const x = positions[o], y = positions[o + 1], z = positions[o + 2];
    if (x < min[0]) min[0] = x;
    if (y < min[1]) min[1] = y;
    if (z < min[2]) min[2] = z;
    if (x > max[0]) max[0] = x;
    if (y > max[1]) max[1] = y;
    if (z > max[2]) max[2] = z;
  }
  const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
  const center = [(min[0] + max[0]) * 0.5, (min[1] + max[1]) * 0.5, (min[2] + max[2]) * 0.5];
  return { min, max, size, center };
}

/**
 * Loads a GLB into an editable world-baked intermediate document:
 * {
 *   parts: [{ name, nodeIndex, materialIndex, positions: Float32Array, normals: Float32Array|null, uvs: Float32Array|null, indices: Uint32Array, bounds }],
 *   materials: Array<object>,
 *   textures: Array<object>,
 *   samplers: Array<object>,
 *   images: Array<{ mimeType: string, data: Buffer }>,
 * }
 */
export function loadGlbDoc(filePath) {
  const buf = fs.readFileSync(filePath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const binOff = 20 + jsonLen;
  const binLen = binOff + 8 <= buf.length ? buf.readUInt32LE(binOff) : 0;
  const bin = binLen > 0 ? buf.subarray(binOff + 8, binOff + 8 + binLen) : Buffer.alloc(0);

  const worldMats = computeWorldMatrices(gltf);
  const nodes = gltf.nodes || [];
  const meshes = gltf.meshes || [];
  const parts = [];
  const v = new THREE.Vector3();
  const nMat = new THREE.Matrix3();

  for (let ni = 0; ni < nodes.length; ni++) {
    const node = nodes[ni];
    if (node.mesh === undefined) continue;
    const mesh = meshes[node.mesh];
    const wMat = worldMats[ni];
    nMat.getNormalMatrix(wMat);
    const det = wMat.determinant();
    const flipWinding = det < 0;

    (mesh.primitives || []).forEach((prim, pi) => {
      if (prim.attributes?.POSITION === undefined) return;
      const rawPos = readAccessor(gltf, bin, prim.attributes.POSITION);
      const vCount = rawPos.length / 3;
      const positions = new Float32Array(vCount * 3);
      for (let i = 0; i < vCount; i++) {
        v.set(rawPos[i * 3], rawPos[i * 3 + 1], rawPos[i * 3 + 2]).applyMatrix4(wMat);
        positions[i * 3] = v.x;
        positions[i * 3 + 1] = v.y;
        positions[i * 3 + 2] = v.z;
      }

      let normals = null;
      if (prim.attributes.NORMAL !== undefined) {
        const rawNorm = readAccessor(gltf, bin, prim.attributes.NORMAL);
        normals = new Float32Array(vCount * 3);
        for (let i = 0; i < vCount; i++) {
          v.set(rawNorm[i * 3], rawNorm[i * 3 + 1], rawNorm[i * 3 + 2]).applyMatrix3(nMat);
          const nl = v.length();
          if (nl > 1e-8) v.divideScalar(nl);
          else v.set(0, 1, 0);
          normals[i * 3] = v.x;
          normals[i * 3 + 1] = v.y;
          normals[i * 3 + 2] = v.z;
        }
      }

      let uvs = null;
      if (prim.attributes.TEXCOORD_0 !== undefined) {
        uvs = new Float32Array(readAccessor(gltf, bin, prim.attributes.TEXCOORD_0));
      }

      let indices;
      if (prim.indices !== undefined) {
        indices = new Uint32Array(readAccessor(gltf, bin, prim.indices));
      } else {
        indices = new Uint32Array(vCount);
        for (let i = 0; i < vCount; i++) indices[i] = i;
      }
      if (flipWinding) {
        for (let i = 0; i < indices.length; i += 3) {
          const tmp = indices[i + 1];
          indices[i + 1] = indices[i + 2];
          indices[i + 2] = tmp;
        }
      }

      const name = (node.name || mesh.name || `node_${ni}`) + (mesh.primitives.length > 1 ? `_p${pi}` : '');
      parts.push({
        name,
        nodeIndex: ni,
        materialIndex: prim.material ?? 0,
        positions,
        normals,
        uvs,
        indices,
        bounds: computeBounds(positions),
      });
    });
  }

  const images = (gltf.images || []).map((img) => {
    const bv = gltf.bufferViews[img.bufferView];
    const data = Buffer.from(bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength));
    return { mimeType: img.mimeType || 'image/png', data };
  });

  // Normalize textures so `tex.source` is always populated even when loaded from `EXT_texture_webp`
  const textures = JSON.parse(JSON.stringify(gltf.textures || [])).map((tex) => {
    if (tex.source === undefined && typeof tex.extensions?.EXT_texture_webp?.source === 'number') {
      tex.source = tex.extensions.EXT_texture_webp.source;
      delete tex.extensions.EXT_texture_webp;
      if (Object.keys(tex.extensions).length === 0) delete tex.extensions;
    }
    return tex;
  });

  return {
    parts,
    materials: JSON.parse(JSON.stringify(gltf.materials || [{ name: 'default' }])),
    textures,
    samplers: JSON.parse(JSON.stringify(gltf.samplers || [])),
    images,
  };
}

export function cloneDoc(doc, parts = null) {
  return {
    parts: (parts || doc.parts).map((p) => ({
      ...p,
      positions: new Float32Array(p.positions),
      normals: p.normals ? new Float32Array(p.normals) : null,
      uvs: p.uvs ? new Float32Array(p.uvs) : null,
      indices: new Uint32Array(p.indices),
      bounds: { ...p.bounds, min: [...p.bounds.min], max: [...p.bounds.max], size: [...p.bounds.size], center: [...p.bounds.center] },
    })),
    materials: JSON.parse(JSON.stringify(doc.materials)),
    textures: JSON.parse(JSON.stringify(doc.textures)),
    samplers: JSON.parse(JSON.stringify(doc.samplers)),
    images: doc.images.map((im) => ({ mimeType: im.mimeType, data: Buffer.from(im.data) })),
  };
}

/**
 * Splits a single part into 3D spatially connected components (welding vertices within `weldEps` meters
 * for connectivity while preserving original crisp normals & UVs per vertex!).
 */
export function splitPartComponents(part, weldEps = 1e-4) {
  const { positions, normals, uvs, indices } = part;
  const vCount = positions.length / 3;
  if (vCount === 0 || indices.length === 0) return [];
  const invEps = 1 / weldEps;

  // Map spatially identical vertices to the same canonical union-find node
  const posHash = new Map();
  const vertToCell = new Int32Array(vCount);
  let cellCount = 0;
  for (let i = 0; i < vCount; i++) {
    const kx = Math.round(positions[i * 3] * invEps);
    const ky = Math.round(positions[i * 3 + 1] * invEps);
    const kz = Math.round(positions[i * 3 + 2] * invEps);
    const key = `${kx},${ky},${kz}`;
    let cid = posHash.get(key);
    if (cid === undefined) {
      cid = cellCount++;
      posHash.set(key, cid);
    }
    vertToCell[i] = cid;
  }

  const parent = new Int32Array(cellCount);
  for (let i = 0; i < cellCount; i++) parent[i] = i;
  const find = (x) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  const union = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };

  for (let i = 0; i < indices.length; i += 3) {
    const ca = vertToCell[indices[i]];
    const cb = vertToCell[indices[i + 1]];
    const cc = vertToCell[indices[i + 2]];
    union(ca, cb);
    union(cb, cc);
  }

  const buckets = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const root = find(vertToCell[indices[i]]);
    let arr = buckets.get(root);
    if (!arr) {
      arr = [];
      buckets.set(root, arr);
    }
    arr.push(indices[i], indices[i + 1], indices[i + 2]);
  }

  const results = [];
  let compIdx = 0;
  for (const triList of buckets.values()) {
    const oldToNew = new Map();
    const newToOld = [];
    const compIndices = new Uint32Array(triList.length);
    for (let i = 0; i < triList.length; i++) {
      const ov = triList[i];
      let nv = oldToNew.get(ov);
      if (nv === undefined) {
        nv = newToOld.length;
        oldToNew.set(ov, nv);
        newToOld.push(ov);
      }
      compIndices[i] = nv;
    }
    const nvCount = newToOld.length;
    const cPos = new Float32Array(nvCount * 3);
    const cNorm = normals ? new Float32Array(nvCount * 3) : null;
    const cUv = uvs ? new Float32Array(nvCount * 2) : null;
    for (let n = 0; n < nvCount; n++) {
      const o = newToOld[n];
      cPos[n * 3] = positions[o * 3];
      cPos[n * 3 + 1] = positions[o * 3 + 1];
      cPos[n * 3 + 2] = positions[o * 3 + 2];
      if (cNorm) {
        cNorm[n * 3] = normals[o * 3];
        cNorm[n * 3 + 1] = normals[o * 3 + 1];
        cNorm[n * 3 + 2] = normals[o * 3 + 2];
      }
      if (cUv) {
        cUv[n * 2] = uvs[o * 2];
        cUv[n * 2 + 1] = uvs[o * 2 + 1];
      }
    }
    const comp = {
      name: `${part.name}_c${compIdx++}`,
      nodeIndex: part.nodeIndex,
      materialIndex: part.materialIndex,
      positions: cPos,
      normals: cNorm,
      uvs: cUv,
      indices: compIndices,
      bounds: computeBounds(cPos),
    };
    if (part.forceProtect) comp.forceProtect = true;
    results.push(comp);
  }
  return results;
}

/**
 * Splits ALL parts in a doc into connected components so you can inspect or filter
 * individual pieces (e.g. isolate one dumbbell, one kettlebell, strip a racked barbell,
 * separate a moving leg-extension arm or leg-press sled).
 */
export function explodeDocComponents(doc, weldEps = 1e-4) {
  const newParts = [];
  for (const p of doc.parts) {
    newParts.push(...splitPartComponents(p, weldEps));
  }
  return { ...doc, parts: newParts };
}

/**
 * Filters triangles within each part using a predicate on triangle centroid `(cx, cy, cz, part)`.
 * Great for cleanly slicing off parts (like a racked barbell or moving roller arm) even if CAD
 * shares a node with the frame!
 */
export function filterDocTriangles(doc, keepTriFn) {
  const keptParts = [];
  for (const part of doc.parts) {
    const { positions, normals, uvs, indices } = part;
    const keptIdx = [];
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i], b = indices[i + 1], c = indices[i + 2];
      const cx = (positions[a * 3] + positions[b * 3] + positions[c * 3]) / 3;
      const cy = (positions[a * 3 + 1] + positions[b * 3 + 1] + positions[c * 3 + 1]) / 3;
      const cz = (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2]) / 3;
      if (keepTriFn(cx, cy, cz, part)) {
        keptIdx.push(a, b, c);
      }
    }
    if (keptIdx.length === 0) continue;

    const oldToNew = new Map();
    const newToOld = [];
    const outIndices = new Uint32Array(keptIdx.length);
    for (let i = 0; i < keptIdx.length; i++) {
      const ov = keptIdx[i];
      let nv = oldToNew.get(ov);
      if (nv === undefined) {
        nv = newToOld.length;
        oldToNew.set(ov, nv);
        newToOld.push(ov);
      }
      outIndices[i] = nv;
    }
    const nvCount = newToOld.length;
    const cPos = new Float32Array(nvCount * 3);
    const cNorm = normals ? new Float32Array(nvCount * 3) : null;
    const cUv = uvs ? new Float32Array(nvCount * 2) : null;
    for (let n = 0; n < nvCount; n++) {
      const o = newToOld[n];
      cPos[n * 3] = positions[o * 3];
      cPos[n * 3 + 1] = positions[o * 3 + 1];
      cPos[n * 3 + 2] = positions[o * 3 + 2];
      if (cNorm) {
        cNorm[n * 3] = normals[o * 3];
        cNorm[n * 3 + 1] = normals[o * 3 + 1];
        cNorm[n * 3 + 2] = normals[o * 3 + 2];
      }
      if (cUv) {
        cUv[n * 2] = uvs[o * 2];
        cUv[n * 2 + 1] = uvs[o * 2 + 1];
      }
    }
    keptParts.push({
      ...part,
      positions: cPos,
      normals: cNorm,
      uvs: cUv,
      indices: outIndices,
      bounds: computeBounds(cPos),
    });
  }
  return { ...doc, parts: keptParts };
}

function concatParts(list, name, nodeIndex, materialIndex) {
  const nonEmpty = list.filter((p) => p && p.positions.length > 0 && p.indices.length > 0);
  if (nonEmpty.length === 0) return null;
  if (nonEmpty.length === 1) {
    const p = nonEmpty[0];
    return {
      ...p,
      name,
      nodeIndex,
      materialIndex,
      bounds: computeBounds(p.positions),
    };
  }
  const hasNorm = nonEmpty.every((p) => p.normals);
  const hasUv = nonEmpty.every((p) => p.uvs);
  let totalV = 0, totalI = 0;
  for (const p of nonEmpty) {
    totalV += p.positions.length / 3;
    totalI += p.indices.length;
  }
  const positions = new Float32Array(totalV * 3);
  const normals = hasNorm ? new Float32Array(totalV * 3) : null;
  const uvs = hasUv ? new Float32Array(totalV * 2) : null;
  const indices = new Uint32Array(totalI);
  let vOff = 0, iOff = 0;
  for (const p of nonEmpty) {
    const vc = p.positions.length / 3;
    positions.set(p.positions, vOff * 3);
    if (normals) normals.set(p.normals, vOff * 3);
    if (uvs) uvs.set(p.uvs, vOff * 2);
    for (let k = 0; k < p.indices.length; k++) {
      indices[iOff + k] = p.indices[k] + vOff;
    }
    vOff += vc;
    iOff += p.indices.length;
  }
  return {
    name,
    nodeIndex,
    materialIndex,
    positions,
    normals,
    uvs,
    indices,
    bounds: computeBounds(positions),
  };
}

/**
 * Merges parts sharing the same `materialIndex` to minimize draw calls (1 draw call per material!).
 */
export function mergePartsByMaterial(doc) {
  const groups = new Map();
  for (const part of doc.parts) {
    if (!part.positions.length || !part.indices.length) continue;
    let list = groups.get(part.materialIndex);
    if (!list) {
      list = [];
      groups.set(part.materialIndex, list);
    }
    list.push(part);
  }
  const merged = [];
  for (const [matIdx, list] of groups.entries()) {
    const m = concatParts(list, `mat_${matIdx}`, matIdx, matIdx);
    if (m) merged.push(m);
  }
  return { ...doc, parts: merged };
}

/**
 * Bakes rotation, scale, translation, recentering, and floor grounding directly into vertex positions & normals.
 * Order:
 *   1. Pre-translate (optional, e.g. shift pivot to origin before rotating)
 *   2. Rotate (Euler XYZ in radians: rotateX, rotateY, rotateZ)
 *   3. Scale (scalar or [sx, sy, sz])
 *   4. Optional recenterXZ / recenterXYZ / groundY (shifts min.y to groundY)
 *   5. Post-translate ([tx, ty, tz])
 */
export function transformDoc(doc, opts = {}) {
  const {
    preTranslate = [0, 0, 0],
    rotateX = 0,
    rotateY = 0,
    rotateZ = 0,
    scale = 1,
    recenterXZ = false,
    recenterXYZ = false,
    groundY = null,
    topY = null,
    translate = [0, 0, 0],
  } = opts;

  const sx = Array.isArray(scale) ? scale[0] : scale;
  const sy = Array.isArray(scale) ? scale[1] : scale;
  const sz = Array.isArray(scale) ? scale[2] : scale;

  const m = new THREE.Matrix4();
  const mPre = new THREE.Matrix4().makeTranslation(preTranslate[0], preTranslate[1], preTranslate[2]);
  const mRot = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rotateX, rotateY, rotateZ, 'YXZ'));
  const mScl = new THREE.Matrix4().makeScale(sx, sy, sz);
  m.multiplyMatrices(mScl, mRot).multiply(mPre);

  const flipWinding = m.determinant() < 0;
  const nMat = new THREE.Matrix3().getNormalMatrix(m);
  const v = new THREE.Vector3();

  for (const part of doc.parts) {
    const pos = part.positions;
    const norm = part.normals;
    const vc = pos.length / 3;
    for (let i = 0; i < vc; i++) {
      v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]).applyMatrix4(m);
      pos[i * 3] = v.x;
      pos[i * 3 + 1] = v.y;
      pos[i * 3 + 2] = v.z;
      if (norm) {
        v.set(norm[i * 3], norm[i * 3 + 1], norm[i * 3 + 2]).applyMatrix3(nMat);
        const nl = v.length();
        if (nl > 1e-8) v.divideScalar(nl);
        else v.set(0, 1, 0);
        norm[i * 3] = v.x;
        norm[i * 3 + 1] = v.y;
        norm[i * 3 + 2] = v.z;
      }
    }
    if (flipWinding) {
      const idx = part.indices;
      for (let i = 0; i < idx.length; i += 3) {
        const tmp = idx[i + 1];
        idx[i + 1] = idx[i + 2];
        idx[i + 2] = tmp;
      }
    }
  }

  const b = computeDocBounds(doc);
  let dx = translate[0];
  let dy = translate[1];
  let dz = translate[2];
  if (recenterXYZ) {
    dx -= b.center[0];
    dy -= b.center[1];
    dz -= b.center[2];
  } else if (recenterXZ) {
    dx -= b.center[0];
    dz -= b.center[2];
  }
  if (groundY !== null) dy += groundY - b.min[1];
  if (topY !== null) dy += topY - b.max[1];

  if (dx !== 0 || dy !== 0 || dz !== 0) {
    for (const part of doc.parts) {
      const pos = part.positions;
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] += dx;
        pos[i + 1] += dy;
        pos[i + 2] += dz;
      }
    }
  }

  for (const part of doc.parts) {
    part.bounds = computeBounds(part.positions);
  }
  return doc;
}

/**
 * Recomputes crisp vertex normals with hard-edge crease splitting above `creaseDeg`
 * so simplified CAD cylinders stay silky smooth while flat machined plates stay razor sharp.
 *
 * Uses spatial position cells for incident-face adjacency so lighting flows seamlessly across
 * UV seams, while keying output vertices by original vertex index so UV seams are 100% preserved.
 * Filters zero-area degenerate triangles and strictly guarantees outward agreement with triangle winding.
 */
export function recomputeCreaseNormals(positions, indices, uvs = null, creaseDeg = 42) {
  const rawTriCount = Math.floor(indices.length / 3);
  const vCount = positions.length / 3;
  if (rawTriCount === 0 || vCount === 0) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      uvs: uvs ? new Float32Array(0) : null,
      indices: new Uint32Array(0),
    };
  }

  // Group spatially coincident vertices (0.2mm) so UV seams share smooth lighting without merging UVs
  const cellMap = new Map();
  const vertToCell = new Int32Array(vCount);
  let cellCount = 0;
  for (let i = 0; i < vCount; i++) {
    const key = `${Math.round(positions[i * 3] * 5000)},${Math.round(positions[i * 3 + 1] * 5000)},${Math.round(positions[i * 3 + 2] * 5000)}`;
    let cid = cellMap.get(key);
    if (cid === undefined) {
      cid = cellCount++;
      cellMap.set(key, cid);
    }
    vertToCell[i] = cid;
  }

  const validTris = [];
  const fNormList = [];
  const fAreaList = [];
  const cellAdj = Array.from({ length: cellCount }, () => []);

  for (let t = 0; t < rawTriCount; t++) {
    const ia = indices[t * 3], ib = indices[t * 3 + 1], ic = indices[t * 3 + 2];
    if (ia === ib || ib === ic || ic === ia) continue;
    const ax = positions[ia * 3], ay = positions[ia * 3 + 1], az = positions[ia * 3 + 2];
    const bx = positions[ib * 3], by = positions[ib * 3 + 1], bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3], cy = positions[ic * 3 + 1], cz = positions[ic * 3 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (!Number.isFinite(len) || len <= 1e-12) continue;

    const ft = validTris.length / 3;
    validTris.push(ia, ib, ic);
    fNormList.push(nx / len, ny / len, nz / len);
    fAreaList.push(len * 0.5);

    const ca = vertToCell[ia], cb = vertToCell[ib], cc = vertToCell[ic];
    cellAdj[ca].push(ft);
    if (cb !== ca) cellAdj[cb].push(ft);
    if (cc !== ca && cc !== cb) cellAdj[cc].push(ft);
  }

  const triCount = validTris.length / 3;
  if (triCount === 0) {
    return {
      positions: new Float32Array(0),
      normals: new Float32Array(0),
      uvs: uvs ? new Float32Array(0) : null,
      indices: new Uint32Array(0),
    };
  }

  // Clamp creaseDeg <= 85 deg so cosThresh > 0 strictly guarantees dot(avgNormal, faceNormal) > 0
  const clampedDeg = Math.min(85, Math.max(0, creaseDeg));
  const cosThresh = Math.cos((clampedDeg * Math.PI) / 180);
  const outPos = [];
  const outNorm = [];
  const outUv = uvs ? [] : null;
  const outIdx = new Uint32Array(triCount * 3);

  // Per-original-vertex normal clusters (preserves unique UVs per original vertex index `vi`)
  const vertCache = Array.from({ length: vCount }, () => []);

  for (let t = 0; t < triCount; t++) {
    const fnx = fNormList[t * 3], fny = fNormList[t * 3 + 1], fnz = fNormList[t * 3 + 2];
    for (let corner = 0; corner < 3; corner++) {
      const vi = validTris[t * 3 + corner];
      const inc = cellAdj[vertToCell[vi]];
      let sx = 0, sy = 0, sz = 0;
      for (let k = 0; k < inc.length; k++) {
        const nt = inc[k];
        const ntx = fNormList[nt * 3], nty = fNormList[nt * 3 + 1], ntz = fNormList[nt * 3 + 2];
        const dot = fnx * ntx + fny * nty + fnz * ntz;
        if (dot >= cosThresh) {
          const w = Math.max(fAreaList[nt], 1e-9);
          sx += ntx * w;
          sy += nty * w;
          sz += ntz * w;
        }
      }
      const sl = Math.hypot(sx, sy, sz);
      if (sl > 1e-12) {
        sx /= sl; sy /= sl; sz /= sl;
      } else {
        sx = fnx; sy = fny; sz = fnz;
      }
      // Guarantee strict outward agreement with this face's geometric normal
      if (sx * fnx + sy * fny + sz * fnz <= 0) {
        sx = fnx; sy = fny; sz = fnz;
      }

      const cache = vertCache[vi];
      let match = -1;
      for (let c = 0; c < cache.length; c++) {
        const entry = cache[c];
        if (entry.nx * sx + entry.ny * sy + entry.nz * sz > 0.992) {
          match = entry.idx;
          break;
        }
      }
      if (match === -1) {
        match = outPos.length / 3;
        outPos.push(positions[vi * 3], positions[vi * 3 + 1], positions[vi * 3 + 2]);
        outNorm.push(sx, sy, sz);
        if (outUv) outUv.push(uvs[vi * 2], uvs[vi * 2 + 1]);
        cache.push({ nx: sx, ny: sy, nz: sz, idx: match });
      }
      outIdx[t * 3 + corner] = match;
    }
  }

  return {
    positions: new Float32Array(outPos),
    normals: new Float32Array(outNorm),
    uvs: outUv ? new Float32Array(outUv) : null,
    indices: outIdx,
  };
}

/**
 * Recomputes crisp crease-split normals on a single part in-place (preserving UVs).
 */
export function recomputePartNormals(part, creaseDeg = 42) {
  const rebuilt = recomputeCreaseNormals(part.positions, part.indices, part.uvs, creaseDeg);
  part.positions = rebuilt.positions;
  part.normals = rebuilt.normals;
  part.uvs = rebuilt.uvs;
  part.indices = rebuilt.indices;
  part.bounds = computeBounds(rebuilt.positions);
  return part;
}

/**
 * Recomputes crisp crease-split normals across every part in a doc in-place.
 */
export function recomputeDocNormals(doc, creaseDeg = 42) {
  for (const part of doc.parts) {
    recomputePartNormals(part, creaseDeg);
  }
  doc.parts = doc.parts.filter((p) => p.indices.length > 0 && p.positions.length > 0);
  return doc;
}

function materialUsesTextures(mat) {
  if (!mat) return false;
  return Boolean(
    mat.pbrMetallicRoughness?.baseColorTexture ||
      mat.pbrMetallicRoughness?.metallicRoughnessTexture ||
      mat.normalTexture ||
      mat.occlusionTexture ||
      mat.emissiveTexture
  );
}

/**
 * Computes hard per-component minimum triangle floor so NO shroud, upright, spine column,
 * base rail, steering stem, bracket, or handle can ever collapse or sever during simplification.
 */
function computeComponentMinFloor(origTris, maxDim, area, hasTex, forceProtect) {
  if (forceProtect) return origTris;
  let floor;
  if (maxDim > 0.40) {
    // Structural >40cm (shrouds, spine columns, upright towers, chassis rails): >= 64 tris, scaling gently with area
    floor = Math.max(64, Math.min(220, Math.round(64 + area * 120)));
  } else if (maxDim > 0.15) {
    // Medium 15-40cm (cushions, seats, stems, cranks, cams, brackets): >= 40 tris
    floor = Math.max(40, Math.min(110, Math.round(40 + area * 120)));
  } else if (maxDim > 0.05) {
    // Small 5-15cm (handles, grips, pulleys, caps): >= 24 tris
    floor = 24;
  } else if (maxDim > 0.025) {
    // Hardware 2.5-5cm (collars, knobs, pins): >= 12 tris
    floor = 12;
  } else {
    // Tiny <=2.5cm fasteners: >= 8 tris
    floor = 8;
  }
  // Protect textured decals & logo plaques from boundary distortion
  if (hasTex && origTris <= 360) {
    floor = Math.max(floor, 64);
  }
  return Math.min(origTris, floor);
}

/**
 * Detects and strips zero-thickness back-to-back duplicate CAD triangles (`(a,b,c)` + `(a,c,b)` at identical
 * spatial coordinates, which Technogym Selection/My-line CAD exports emit across ~50% of all faces to fake
 * double-sided shading) and restores consistent 2-manifold winding via BFS across shared edges + outward
 * signed-volume / centroid orientation.
 *
 * Preserves back-to-back textured faces only if their UV coordinates genuinely differ (e.g. front/back signs).
 */
function deduplicateAndOrientBackToBack(wPos, wIdx, wUv = null) {
  const nTris = Math.floor(wIdx.length / 3);
  const vCount = wPos.length / 3;
  if (nTris === 0 || vCount === 0) {
    return { indices: wIdx, dupCount: 0, dupRatio: 0, openEdgeRatio: 0, wasDoubled: false };
  }

  // Build spatial cell ID per vertex (0.2mm) so back-to-back twins across UV seams are detected cleanly
  const cellMap = new Map();
  const vCell = new Int32Array(vCount);
  let cellCount = 0;
  for (let i = 0; i < vCount; i++) {
    const k = `${Math.round(wPos[i * 3] * 5000)},${Math.round(wPos[i * 3 + 1] * 5000)},${Math.round(wPos[i * 3 + 2] * 5000)}`;
    let cid = cellMap.get(k);
    if (cid === undefined) {
      cid = cellCount++;
      cellMap.set(k, cid);
    }
    vCell[i] = cid;
  }

  const seen = new Map(); // sorted cell triple -> first tri entry [a, b, c, ca, cb, cc]
  const tris = [];
  let dupCount = 0;

  for (let t = 0; t < nTris; t++) {
    const a = wIdx[t * 3], b = wIdx[t * 3 + 1], c = wIdx[t * 3 + 2];
    const ca = vCell[a], cb = vCell[b], cc = vCell[c];
    if (ca === cb || cb === cc || cc === ca) continue;

    let x = ca, y = cb, z = cc;
    if (x > y) { const tmp = x; x = y; y = tmp; }
    if (y > z) { const tmp = y; y = z; z = tmp; }
    if (x > y) { const tmp = x; x = y; y = tmp; }
    const key = `${x},${y},${z}`;

    const prev = seen.get(key);
    if (prev) {
      // If textured, verify UVs at matching spatial corners agree (keep both only if distinct front/back art)
      let sameUv = true;
      if (wUv) {
        const curPairs = [[ca, a], [cb, b], [cc, c]];
        const prevPairs = [[prev[3], prev[0]], [prev[4], prev[1]], [prev[5], prev[2]]];
        for (let i = 0; i < 3 && sameUv; i++) {
          const [cid, vi] = curPairs[i];
          for (let j = 0; j < 3; j++) {
            if (prevPairs[j][0] === cid) {
              const pvi = prevPairs[j][1];
              if (
                Math.abs(wUv[vi * 2] - wUv[pvi * 2]) > 0.015 ||
                Math.abs(wUv[vi * 2 + 1] - wUv[pvi * 2 + 1]) > 0.015
              ) {
                sameUv = false;
              }
              break;
            }
          }
        }
      }
      if (sameUv) {
        dupCount++;
        continue;
      }
    }
    const entry = [a, b, c, ca, cb, cc];
    if (!prev) seen.set(key, entry);
    tris.push(entry);
  }

  const M = tris.length;
  if (dupCount === 0 || M === 0) {
    return { indices: wIdx, dupCount: 0, dupRatio: 0, openEdgeRatio: 0, wasDoubled: false };
  }

  // Build undirected spatial edge -> incident triangle indices
  const edgeToTris = new Map();
  const ek = (u, v) => (u < v ? u * 16777216 + v : v * 16777216 + u);
  for (let t = 0; t < M; t++) {
    const ca = tris[t][3], cb = tris[t][4], cc = tris[t][5];
    const es = [[ca, cb], [cb, cc], [cc, ca]];
    for (let e = 0; e < 3; e++) {
      const k = ek(es[e][0], es[e][1]);
      let arr = edgeToTris.get(k);
      if (!arr) { arr = []; edgeToTris.set(k, arr); }
      arr.push(t);
    }
  }

  // Consistently orient each manifold edge-connected sheet via BFS
  const visited = new Uint8Array(M);
  const bnd = computeBounds(wPos);
  const cx0 = bnd.center[0], cy0 = bnd.center[1], cz0 = bnd.center[2];

  for (let s = 0; s < M; s++) {
    if (visited[s]) continue;
    visited[s] = 1;
    const queue = [s];
    const sheet = [s];
    let qHead = 0;

    while (qHead < queue.length) {
      const t = queue[qHead++];
      const tr = tris[t];
      const es = [[tr[3], tr[4]], [tr[4], tr[5]], [tr[5], tr[3]]];
      for (let e = 0; e < 3; e++) {
        const u = es[e][0], v = es[e][1];
        const inc = edgeToTris.get(ek(u, v));
        if (!inc || inc.length !== 2) continue;
        const nb = inc[0] === t ? inc[1] : inc[0];
        if (visited[nb]) continue;
        const nt = tris[nb];
        const sameDir =
          (nt[3] === u && nt[4] === v) ||
          (nt[4] === u && nt[5] === v) ||
          (nt[5] === u && nt[3] === v);
        if (sameDir) {
          let tmp = nt[1]; nt[1] = nt[2]; nt[2] = tmp;
          tmp = nt[4]; nt[4] = nt[5]; nt[5] = tmp;
        }
        visited[nb] = 1;
        queue.push(nb);
        sheet.push(nb);
      }
    }

    // Orient sheet outward: closed shell -> positive signed volume; open shell -> outward facing centroid
    const sheetEdges = new Map();
    let signedVol = 0;
    let outwardScore = 0;
    for (let i = 0; i < sheet.length; i++) {
      const tr = tris[sheet[i]];
      const ia = tr[0], ib = tr[1], ic = tr[2];
      const ca = tr[3], cb = tr[4], cc = tr[5];
      const es = [[ca, cb], [cb, cc], [cc, ca]];
      for (let e = 0; e < 3; e++) {
        const k = ek(es[e][0], es[e][1]);
        sheetEdges.set(k, (sheetEdges.get(k) || 0) + 1);
      }
      const ax = wPos[ia * 3] - cx0, ay = wPos[ia * 3 + 1] - cy0, az = wPos[ia * 3 + 2] - cz0;
      const bx = wPos[ib * 3] - cx0, by = wPos[ib * 3 + 1] - cy0, bz = wPos[ib * 3 + 2] - cz0;
      const cx = wPos[ic * 3] - cx0, cy = wPos[ic * 3 + 1] - cy0, cz = wPos[ic * 3 + 2] - cz0;
      const ux = bx - ax, uy = by - ay, uz = bz - az;
      const vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      signedVol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
      outwardScore += nx * ((ax + bx + cx) / 3) + ny * ((ay + by + cy) / 3) + nz * ((az + bz + cz) / 3);
    }

    let bEdges = 0;
    for (const c of sheetEdges.values()) if (c === 1) bEdges++;
    const sheetOpenRatio = bEdges / (sheetEdges.size || 1);
    const shouldFlip = sheetOpenRatio < 0.02 ? signedVol < 0 : outwardScore < 0;
    if (shouldFlip) {
      for (let i = 0; i < sheet.length; i++) {
        const tr = tris[sheet[i]];
        let tmp = tr[1]; tr[1] = tr[2]; tr[2] = tmp;
        tmp = tr[4]; tr[4] = tr[5]; tr[5] = tmp;
      }
    }
  }

  let totalB = 0;
  for (const arr of edgeToTris.values()) if (arr.length === 1) totalB++;
  const openEdgeRatio = totalB / (edgeToTris.size || 1);
  const dupRatio = dupCount / Math.max(1, M);

  const outIdx = new Uint32Array(M * 3);
  for (let t = 0; t < M; t++) {
    outIdx[t * 3] = tris[t][0];
    outIdx[t * 3 + 1] = tris[t][1];
    outIdx[t * 3 + 2] = tris[t][2];
  }
  return {
    indices: outIdx,
    dupCount,
    dupRatio,
    openEdgeRatio,
    wasDoubled: dupRatio > 0.20,
  };
}

/**
 * Simplifies a single 3D connected component with:
 *   - Texture-aware spatial vertex welding (0.2mm)
 *   - Automatic zero-thickness back-to-back CAD face deduplication + BFS consistent 2-manifold orientation
 *   - Aspect-ratio-aware Meshopt error strictly capped at `<= maxError` (<= 0.015)
 *   - ZERO `error * 3` retries and ZERO `simplifySloppy` on structural parts (`>= 6 cm`)
 *   - Automatic surface-area retention guard (`<= maxAreaLoss`, default 12%) + structural extent guard (`<= maxExtentShrink`, default 8%)
 *   - Multi-stage safe fallback: Retry A (0.4x error, 2x target, LockBorder) -> Retry B (locked extreme endpoints) -> preserve deduplicated manifold!
 *   - Crisp crease-split normal recomputation
 */
function simplifySingleComponent(
  comp,
  compTarget,
  minFloor,
  hasTex,
  {
    cappedError = 0.015,
    lockBorder = false,
    creaseDeg = 42,
    maxAreaLoss = 0.12,
    maxExtentShrink = 0.08,
  } = {}
) {
  const origTris = comp.indices.length / 3;
  if (origTris <= compTarget || origTris <= minFloor) return false;

  // 1. Weld spatially coincident vertices (preserving UVs if textured)
  const origV = comp.positions.length / 3;
  const weldMap = new Map();
  const remap = new Uint32Array(origV);
  const kept = [];
  for (let i = 0; i < origV; i++) {
    const px = Math.round(comp.positions[i * 3] * 5000);
    const py = Math.round(comp.positions[i * 3 + 1] * 5000);
    const pz = Math.round(comp.positions[i * 3 + 2] * 5000);
    let key = `${px},${py},${pz}`;
    if (hasTex && comp.uvs) {
      const u = Math.round(comp.uvs[i * 2] * 2000);
      const v = Math.round(comp.uvs[i * 2 + 1] * 2000);
      key += `|${u},${v}`;
    }
    let nv = weldMap.get(key);
    if (nv === undefined) {
      nv = kept.length;
      weldMap.set(key, nv);
      kept.push(i);
    }
    remap[i] = nv;
  }

  const wvCount = kept.length;
  const wPos = new Float32Array(wvCount * 3);
  const wUv = hasTex && comp.uvs ? new Float32Array(wvCount * 2) : null;
  for (let n = 0; n < wvCount; n++) {
    const o = kept[n];
    wPos[n * 3] = comp.positions[o * 3];
    wPos[n * 3 + 1] = comp.positions[o * 3 + 1];
    wPos[n * 3 + 2] = comp.positions[o * 3 + 2];
    if (wUv) {
      wUv[n * 2] = comp.uvs[o * 2];
      wUv[n * 2 + 1] = comp.uvs[o * 2 + 1];
    }
  }

  const cleanIdxArr = [];
  for (let i = 0; i < comp.indices.length; i += 3) {
    const a = remap[comp.indices[i]];
    const b = remap[comp.indices[i + 1]];
    const c = remap[comp.indices[i + 2]];
    if (a !== b && b !== c && c !== a) cleanIdxArr.push(a, b, c);
  }
  if (cleanIdxArr.length < 12) return false;
  const rawWIdx = new Uint32Array(cleanIdxArr);

  // 2. Deduplicate zero-thickness back-to-back CAD triangles into a clean 2-manifold shell BEFORE Meshopt!
  const dedup = deduplicateAndOrientBackToBack(wPos, rawWIdx, wUv);
  const wIdx = dedup.indices;
  if (dedup.wasDoubled && dedup.openEdgeRatio > 0.01) {
    comp._needsDoubleSided = true;
  }
  if (wIdx.length < 12) return false;

  // Measure baseline surface area & bounds of this clean 2-manifold component
  const origBounds = computeBounds(wPos);
  const origArea = computeIndexedSurfaceArea(wPos, wIdx);
  const sortedDims = [...origBounds.size].sort((a, b) => a - b); // [minDim, midDim, maxDim]
  const maxDim = Math.max(sortedDims[2], 1e-4);
  const midDim = sortedDims[1];

  const dedupTris = wIdx.length / 3;
  const effectiveMinFloor = Math.min(dedupTris, minFloor);
  let simplified = wIdx;

  if (dedupTris > compTarget && dedupTris > effectiveMinFloor) {
    // Normalize to unit cube around component center for scale-independent Meshopt error
    const normPos = new Float32Array(wvCount * 3);
    for (let i = 0; i < wvCount; i++) {
      normPos[i * 3] = (wPos[i * 3] - origBounds.center[0]) / maxDim;
      normPos[i * 3 + 1] = (wPos[i * 3 + 1] - origBounds.center[1]) / maxDim;
      normPos[i * 3 + 2] = (wPos[i * 3 + 2] - origBounds.center[2]) / maxDim;
    }

    // Aspect-aware error cap: slender beams/tubes/shrouds use tighter relative error so cross-sections never pinch,
    // while NEVER exceeding cappedError (<= 0.015)!
    const aspectScale = Math.sqrt(Math.max(midDim, 0.008) / Math.max(maxDim, 0.008));
    const compError = Math.min(cappedError, Math.max(0.003, cappedError * Math.min(1.0, aspectScale * 1.25)));

    const tgtIdx = Math.min(wIdx.length, Math.max(effectiveMinFloor, compTarget) * 3);
    const baseFlags = lockBorder || hasTex ? ['LockBorder'] : [];

    const passesGuard = (candIdx) => {
      if (!candIdx || candIdx.length < Math.min(12, wIdx.length)) return false;
      const candArea = computeIndexedSurfaceArea(wPos, candIdx);
      if (origArea > 1e-6 && candArea < origArea * (1 - maxAreaLoss)) return false;
      if (maxDim >= 0.12) {
        const cb = computeIndexedBounds(wPos, candIdx);
        for (let k = 0; k < 3; k++) {
          if (origBounds.size[k] > 0.12 && cb.size[k] < origBounds.size[k] * (1 - maxExtentShrink)) {
            return false;
          }
        }
      }
      return true;
    };

    // Attempt 1: Standard Meshopt simplify (strictly capped error <= 0.015, NEVER simplifySloppy on >= 6 cm!)
    [simplified] = MeshoptSimplifier.simplify(wIdx, normPos, 3, tgtIdx, compError, baseFlags);

    // Tiny non-structural untextured hardware STRICTLY < 6 cm (e.g. 1,000-tri 4.9cm washers / 5.5cm coiled springs):
    // if standard <=0.015 simplify couldn't reduce micro-threads/coils below 2.5x target, allow guarded simplifySloppy.
    // NEVER called on any structural component >= 6 cm, textured part, or forceProtect part!
    let usedTinySloppy = false;
    if (
      !hasTex &&
      !comp.forceProtect &&
      maxDim < 0.06 &&
      simplified.length > Math.max(tgtIdx * 2.5, 96 * 3)
    ) {
      const sloppyTgt = Math.min(wIdx.length, Math.max(tgtIdx, 36 * 3));
      const [sloppy] = MeshoptSimplifier.simplifySloppy(wIdx, normPos, 3, null, sloppyTgt, 0.15);
      if (sloppy && sloppy.length >= 24 * 3 && sloppy.length < simplified.length) {
        const sArea = computeIndexedSurfaceArea(wPos, sloppy);
        if (origArea <= 1e-6 || sArea >= origArea * 0.55) {
          simplified = sloppy;
          usedTinySloppy = true;
        }
      }
    }

    // Attempt 2: Surface-area / extent retention guard triggered -> retry with tighter error (0.4x) + doubled target + LockBorder
    if (!usedTinySloppy && !passesGuard(simplified)) {
      const retryTgt = Math.min(wIdx.length, Math.max(tgtIdx * 2, effectiveMinFloor * 6));
      const retryErr = Math.max(0.001, compError * 0.4);
      [simplified] = MeshoptSimplifier.simplify(wIdx, normPos, 3, retryTgt, retryErr, ['LockBorder']);
    }

    // Attempt 3: Still losing area or shrinking (e.g. open-ended curved tubes/panels) -> lock extreme boundary vertices
    if (!usedTinySloppy && !passesGuard(simplified)) {
      const vLock = new Uint8Array(wvCount);
      for (let i = 0; i < wvCount; i++) {
        for (let k = 0; k < 3; k++) {
          if (origBounds.size[k] > 0.10) {
            const val = wPos[i * 3 + k];
            if (val - origBounds.min[k] < 0.004 || origBounds.max[k] - val < 0.004) {
              vLock[i] = 1;
              break;
            }
          }
        }
      }
      const retryTgt3 = Math.min(wIdx.length, Math.max(Math.round((tgtIdx / 3) * 2.5) * 3, effectiveMinFloor * 6));
      const retryErr3 = Math.max(0.0008, compError * 0.35);
      [simplified] = MeshoptSimplifier.simplifyWithAttributes(
        wIdx,
        normPos,
        3,
        new Float32Array(0),
        0,
        [],
        vLock,
        retryTgt3,
        retryErr3,
        ['LockBorder']
      );
    }

    // Attempt 4: Gentle 55% retention at ultra-tight error + LockBorder before falling back to 100% unsimplified
    if (!usedTinySloppy && !passesGuard(simplified) && dedupTris > 240) {
      const gentleTgt = Math.min(wIdx.length, Math.round(dedupTris * 0.55) * 3);
      if (gentleTgt > tgtIdx) {
        [simplified] = MeshoptSimplifier.simplify(
          wIdx,
          normPos,
          3,
          gentleTgt,
          Math.min(compError * 0.25, 0.002),
          ['LockBorder']
        );
      }
    }

    // Fallback: Preserve deduplicated clean 2-manifold unsimplified rather than losing > 12% surface area or collapsing!
    if (!usedTinySloppy && !passesGuard(simplified)) {
      if (!dedup.wasDoubled) return false;
      simplified = wIdx;
    }
  } else if (!dedup.wasDoubled) {
    return false;
  }

  // Compact used vertices
  const oldToNew = new Int32Array(wvCount).fill(-1);
  const newToOld = [];
  const outIdx = new Uint32Array(simplified.length);
  for (let i = 0; i < simplified.length; i++) {
    const ov = simplified[i];
    let nv = oldToNew[ov];
    if (nv === -1) {
      nv = newToOld.length;
      oldToNew[ov] = nv;
      newToOld.push(ov);
    }
    outIdx[i] = nv;
  }
  const nvCount = newToOld.length;
  const cPos = new Float32Array(nvCount * 3);
  const cUv = wUv ? new Float32Array(nvCount * 2) : null;
  for (let n = 0; n < nvCount; n++) {
    const o = newToOld[n];
    cPos[n * 3] = wPos[o * 3];
    cPos[n * 3 + 1] = wPos[o * 3 + 1];
    cPos[n * 3 + 2] = wPos[o * 3 + 2];
    if (cUv) {
      cUv[n * 2] = wUv[o * 2];
      cUv[n * 2 + 1] = wUv[o * 2 + 1];
    }
  }

  const rebuilt = recomputeCreaseNormals(cPos, outIdx, cUv, creaseDeg);
  if (rebuilt.indices.length === 0) return false;
  comp.positions = rebuilt.positions;
  comp.normals = rebuilt.normals;
  comp.uvs = rebuilt.uvs;
  comp.indices = rebuilt.indices;
  comp.bounds = computeBounds(rebuilt.positions);
  return true;
}

/**
 * Component-aware CAD simplification over an array of parts + materials.
 * Automatically splits merged material groups into 3D connected components BEFORE simplifying,
 * allocates budgets by surface area + bounding-box diagonal with hard per-component triangle floors,
 * eliminates budget starvation, strictly caps Meshopt error <= 0.015, never calls `simplifySloppy` on
 * structural parts (>= 6 cm), and guards every component against > 12% surface area drop or extent collapse.
 */
export function simplifyParts(
  parts,
  materials,
  {
    targetTris = 10000,
    error = 0.015,
    maxError = 0.015,
    lockBorder = false,
    creaseDeg = 42,
    stripUnusedUvs = true,
    weldEps = 2e-4,
    maxAreaLoss = 0.12,
    maxExtentShrink = 0.08,
    preservePartStructure = true,
  } = {}
) {
  const cappedError = Math.min(Math.max(1e-4, error), maxError);

  // 1. Strip unused UVs on untextured materials & split each non-protected part into 3D connected components
  const parentGroups = [];
  const items = [];
  let totalOrigTris = 0;

  for (let pi = 0; pi < parts.length; pi++) {
    const part = parts[pi];
    const mat = materials[part.materialIndex];
    const hasTex = materialUsesTextures(mat);
    if (!hasTex && stripUnusedUvs) {
      part.uvs = null;
    }
    const origTris = part.indices.length / 3;
    totalOrigTris += origTris;

    const comps =
      part.forceProtect || origTris <= 16
        ? [part]
        : splitPartComponents(part, weldEps);
    const groupEntry = { part, comps, modified: false };
    parentGroups.push(groupEntry);

    for (const comp of comps) {
      const cTris = comp.indices.length / 3;
      if (cTris === 0) continue;
      const b = comp.bounds || computeBounds(comp.positions);
      const maxDim = Math.max(b.size[0], b.size[1], b.size[2]);
      const diag = Math.hypot(b.size[0], b.size[1], b.size[2]);
      const area = computePartSurfaceArea(comp);
      const forceProtect = Boolean(part.forceProtect || comp.forceProtect);
      const minFloor = computeComponentMinFloor(cTris, maxDim, area, hasTex, forceProtect);
      // Surface-area + diagonal importance weighting (prevents ultra-dense 4cm CAD bolts from stealing budget from 1.4m shrouds!)
      const weight =
        Math.pow(Math.max(area, 1e-4), 0.55) *
        Math.pow(Math.max(diag, 0.02), 0.45) *
        Math.pow(Math.min(cTris, 6000), 0.25);

      items.push({
        groupEntry,
        comp,
        origTris: cTris,
        area,
        diag,
        maxDim,
        hasTex,
        forceProtect,
        minFloor,
        weight,
      });
    }
  }

  if (totalOrigTris <= targetTris || items.length === 0) {
    return parts;
  }

  // 2. Anti-starvation target lifting + iterative water-filling budget allocation
  let sumFloors = 0;
  for (const it of items) sumFloors += it.minFloor;

  // Defeat callers that starved `denseBudget = Math.max(300, targetTris - protectedTriCount)`
  const antiStarveFloor = items.length > 1 ? Math.round(sumFloors * 1.15) : sumFloors;
  const effectiveTarget = Math.min(totalOrigTris, Math.max(targetTris, antiStarveFloor));

  const budgets = items.map((it) => it.minFloor);
  let remaining = Math.max(0, effectiveTarget - sumFloors);
  const saturated = items.map((it, idx) => it.forceProtect || budgets[idx] >= it.origTris);

  for (let pass = 0; pass < 8 && remaining > 0; pass++) {
    let sumW = 0;
    for (let i = 0; i < items.length; i++) {
      if (!saturated[i]) sumW += items[i].weight;
    }
    if (sumW <= 0) break;

    let newlySaturated = false;
    let allocated = 0;
    for (let i = 0; i < items.length; i++) {
      if (saturated[i]) continue;
      const share = Math.round((items[i].weight / sumW) * remaining);
      const next = budgets[i] + share;
      if (next >= items[i].origTris) {
        allocated += items[i].origTris - budgets[i];
        budgets[i] = items[i].origTris;
        saturated[i] = true;
        newlySaturated = true;
      } else {
        allocated += share;
        budgets[i] = next;
      }
    }
    remaining = Math.max(0, remaining - allocated);
    if (!newlySaturated) break;
  }

  // 3. Simplify each connected component independently with strict guards
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.forceProtect || it.origTris <= budgets[i]) continue;
    const changed = simplifySingleComponent(it.comp, budgets[i], it.minFloor, it.hasTex, {
      cappedError,
      lockBorder,
      creaseDeg,
      maxAreaLoss,
      maxExtentShrink,
    });
    if (it.comp._needsDoubleSided) {
      const mat = materials[it.comp.materialIndex];
      if (mat) mat.doubleSided = true;
      delete it.comp._needsDoubleSided;
    }
    if (changed) it.groupEntry.modified = true;
  }

  // 4. Re-assemble components back into parent parts (100% backward compatible with all callers!)
  if (!preservePartStructure) {
    return items.map((it) => it.comp);
  }

  for (const g of parentGroups) {
    if (!g.modified) continue;
    if (g.comps.length === 1 && g.comps[0] === g.part) continue;
    const reassembled = concatParts(g.comps, g.part.name, g.part.nodeIndex, g.part.materialIndex);
    if (reassembled) {
      g.part.positions = reassembled.positions;
      g.part.normals = reassembled.normals;
      g.part.uvs = reassembled.uvs;
      g.part.indices = reassembled.indices;
      g.part.bounds = reassembled.bounds;
    }
  }

  return parts;
}

/**
 * Simplifies all parts using component-aware texture-safe vertex welding + `meshoptimizer` (`MeshoptSimplifier`)
 * + crisp crease-angle normal recomputation, hitting compact web-ready triangle & KB budgets without ever
 * collapsing or shredding structural components.
 */
export function simplifyDocGeometry(
  doc,
  {
    targetTris = 10000,
    error = 0.015,
    maxError = 0.015,
    lockBorder = false,
    creaseDeg = 42,
    stripUnusedUvs = true,
    weldEps = 2e-4,
    maxAreaLoss = 0.12,
    maxExtentShrink = 0.08,
    preservePartStructure = true,
  } = {}
) {
  const res = simplifyParts(doc.parts, doc.materials, {
    targetTris,
    error,
    maxError,
    lockBorder,
    creaseDeg,
    stripUnusedUvs,
    weldEps,
    maxAreaLoss,
    maxExtentShrink,
    preservePartStructure,
  });
  if (!preservePartStructure) {
    doc.parts = res;
  }
  return doc;
}

/**
 * Automatic geometry integrity repair pass (also called automatically by `saveGlbDoc()`):
 *   1. Cleans NaN vertices and degenerate zero-area triangles
 *   2. Detects closed connected shells with negative signed volume (`signedVol < 0`) and flips
 *      triangle winding + recomputes outward crease normals
 *   3. Detects missing, invalid, or flipped vertex normals (> 5% faces disagreeing with vertex normals)
 *      and recomputes crisp crease normals without breaking UV seams
 *   4. Detects open thin sheet-metal shells, hollow open shells, and planar textured decals
 *      (boundary edges > 5% on thin/decal sheets or > 12% on open shells) and automatically sets
 *      `mat.doubleSided = true`
 */
export function ensureGeometryIntegrity(
  doc,
  {
    fixInvertedShells = true,
    fixFlippedNormals = true,
    autoDoubleSided = true,
    cleanDegenerates = true,
    creaseDeg = 44,
    weldEps = 2e-4,
    flippedNormalThreshold = 0.05,
    openEdgeThreshold = 0.05,
  } = {}
) {
  const stats = {
    invertedShellsFixed: 0,
    flippedNormalComponentsFixed: 0,
    doubleSidedMaterialsMarked: 0,
    degenerateTrisRemoved: 0,
  };

  const keptParts = [];

  for (const part of doc.parts) {
    if (!part.positions || !part.indices || part.indices.length === 0) continue;

    // Sanitize NaN / Inf positions or degenerate triangles first
    let partModified = false;
    let workingPart = part;

    if (cleanDegenerates) {
      const pos = part.positions;
      const idx = part.indices;
      let badCount = 0;
      for (let t = 0; t < idx.length; t += 3) {
        const ia = idx[t], ib = idx[t + 1], ic = idx[t + 2];
        if (ia === ib || ib === ic || ic === ia) { badCount++; continue; }
        const ax = pos[ia * 3], ay = pos[ia * 3 + 1], az = pos[ia * 3 + 2];
        const bx = pos[ib * 3], by = pos[ib * 3 + 1], bz = pos[ib * 3 + 2];
        const cx = pos[ic * 3], cy = pos[ic * 3 + 1], cz = pos[ic * 3 + 2];
        if (
          !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
          !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
          !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
        ) {
          badCount++;
          continue;
        }
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        const len = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
        if (!Number.isFinite(len) || len < 1e-11) badCount++;
      }
      if (badCount > 0) {
        const cleanIdx = [];
        for (let t = 0; t < idx.length; t += 3) {
          const ia = idx[t], ib = idx[t + 1], ic = idx[t + 2];
          if (ia === ib || ib === ic || ic === ia) continue;
          const ax = pos[ia * 3], ay = pos[ia * 3 + 1], az = pos[ia * 3 + 2];
          const bx = pos[ib * 3], by = pos[ib * 3 + 1], bz = pos[ib * 3 + 2];
          const cx = pos[ic * 3], cy = pos[ic * 3 + 1], cz = pos[ic * 3 + 2];
          if (
            !Number.isFinite(ax) || !Number.isFinite(ay) || !Number.isFinite(az) ||
            !Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(bz) ||
            !Number.isFinite(cx) || !Number.isFinite(cy) || !Number.isFinite(cz)
          ) {
            continue;
          }
          const ux = bx - ax, uy = by - ay, uz = bz - az;
          const vx = cx - ax, vy = cy - ay, vz = cz - az;
          const len = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
          if (!Number.isFinite(len) || len < 1e-11) continue;
          cleanIdx.push(ia, ib, ic);
        }
        stats.degenerateTrisRemoved += badCount;
        if (cleanIdx.length === 0) continue;
        part.indices = new Uint32Array(cleanIdx);
        partModified = true;
      }
    }

    const comps = splitPartComponents(workingPart, weldEps);
    if (comps.length === 0) continue;

    const mat = doc.materials[part.materialIndex];
    const hasTex = materialUsesTextures(mat);
    let anyCompModified = false;

    for (const comp of comps) {
      if (comp.positions.length === 0 || comp.indices.length === 0) continue;

      // 0. Strip zero-thickness back-to-back duplicate CAD triangles on unsimplified/protected parts too
      let fixedThisComp = false;
      let wasDoubled = false;
      const dedup = deduplicateAndOrientBackToBack(comp.positions, comp.indices, hasTex ? comp.uvs : null);
      if (dedup.wasDoubled && dedup.indices.length >= 12) {
        comp.indices = dedup.indices;
        recomputePartNormals(comp, creaseDeg);
        stats.doubledComponentsCleaned = (stats.doubledComponentsCleaned || 0) + 1;
        anyCompModified = true;
        fixedThisComp = true;
        wasDoubled = true;
      }

      const pos = comp.positions;
      const norm = comp.normals;
      const idx = comp.indices;
      const vCount = pos.length / 3;
      if (vCount === 0 || idx.length === 0) continue;

      // Build spatial vertex weld at 0.25mm for topological edge & signed-volume analysis
      const vMap = new Map();
      const remap = new Int32Array(vCount);
      let nextV = 0;
      let hasInvalidNormal = !norm;
      for (let i = 0; i < vCount; i++) {
        const k = `${Math.round(pos[i * 3] * 4000)},${Math.round(pos[i * 3 + 1] * 4000)},${Math.round(pos[i * 3 + 2] * 4000)}`;
        let id = vMap.get(k);
        if (id === undefined) {
          id = nextV++;
          vMap.set(k, id);
        }
        remap[i] = id;
        if (norm && !hasInvalidNormal) {
          const nx = norm[i * 3], ny = norm[i * 3 + 1], nz = norm[i * 3 + 2];
          if (!Number.isFinite(nx) || !Number.isFinite(ny) || !Number.isFinite(nz) || (nx * nx + ny * ny + nz * nz) < 1e-6) {
            hasInvalidNormal = true;
          }
        }
      }

      const edgeCounts = new Map();
      let signedVol = 0;
      let area = 0;
      let validTris = 0;
      let flippedNormTris = 0;
      const cx0 = comp.bounds.center[0], cy0 = comp.bounds.center[1], cz0 = comp.bounds.center[2];

      for (let t = 0; t < idx.length; t += 3) {
        const ia = idx[t], ib = idx[t + 1], ic = idx[t + 2];
        const ax = pos[ia * 3], ay = pos[ia * 3 + 1], az = pos[ia * 3 + 2];
        const bx = pos[ib * 3], by = pos[ib * 3 + 1], bz = pos[ib * 3 + 2];
        const cx = pos[ic * 3], cy = pos[ic * 3 + 1], cz = pos[ic * 3 + 2];
        const ux = bx - ax, uy = by - ay, uz = bz - az;
        const vx = cx - ax, vy = cy - ay, vz = cz - az;
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz);
        if (len > 1e-10) {
          validTris++;
          area += len * 0.5;
          if (norm) {
            const vnx = norm[ia * 3] + norm[ib * 3] + norm[ic * 3];
            const vny = norm[ia * 3 + 1] + norm[ib * 3 + 1] + norm[ic * 3 + 1];
            const vnz = norm[ia * 3 + 2] + norm[ib * 3 + 2] + norm[ic * 3 + 2];
            const vlen = Math.hypot(vnx, vny, vnz);
            if (vlen > 1e-6 && (nx * vnx + ny * vny + nz * vnz) / (len * vlen) < -0.25) {
              flippedNormTris++;
            }
          }
        }

        const ra = remap[ia], rb = remap[ib], rc = remap[ic];
        if (ra === rb || rb === rc || rc === ra) continue;
        // Pack undirected edge key safely for large vertex counts
        const edges = [
          [ra, rb],
          [rb, rc],
          [rc, ra],
        ];
        for (let e = 0; e < 3; e++) {
          const u = edges[e][0], v = edges[e][1];
          const lo = u < v ? u : v;
          const hi = u < v ? v : u;
          const ek = lo * 16777216 + hi;
          edgeCounts.set(ek, (edgeCounts.get(ek) || 0) + 1);
        }

        const pax = ax - cx0, pay = ay - cy0, paz = az - cz0;
        const pbx = bx - cx0, pby = by - cy0, pbz = bz - cz0;
        const pcx = cx - cx0, pcy = cy - cy0, pcz = cz - cz0;
        signedVol +=
          (pax * (pby * pcz - pbz * pcy) + pay * (pbz * pcx - pbx * pcz) + paz * (pbx * pcy - pby * pcx)) / 6;
      }

      let boundaryEdges = 0;
      for (const c of edgeCounts.values()) {
        if (c === 1) boundaryEdges++;
      }
      const totalEdges = edgeCounts.size || 1;
      const openEdgeRatio = boundaryEdges / totalEdges;
      const areaCm2 = area * 1e4;
      const maxDim = Math.max(comp.bounds.size[0], comp.bounds.size[1], comp.bounds.size[2]);
      const minDim = Math.min(comp.bounds.size[0], comp.bounds.size[1], comp.bounds.size[2]);

      // 1. Repair inverted closed shells (negative signed volume on closed/nearly-closed shells)
      if (fixInvertedShells && openEdgeRatio < 0.02 && signedVol < -1e-6 && areaCm2 >= 10) {
        for (let t = 0; t < idx.length; t += 3) {
          const tmp = idx[t + 1];
          idx[t + 1] = idx[t + 2];
          idx[t + 2] = tmp;
        }
        recomputePartNormals(comp, creaseDeg);
        stats.invertedShellsFixed++;
        anyCompModified = true;
        fixedThisComp = true;
      }

      // 2. Repair missing, invalid, or flipped vertex normals without touching valid smooth CAD normals
      if (
        !fixedThisComp &&
        fixFlippedNormals &&
        (hasInvalidNormal || (validTris > 4 && flippedNormTris / validTris > flippedNormalThreshold))
      ) {
        recomputePartNormals(comp, creaseDeg);
        stats.flippedNormalComponentsFixed++;
        anyCompModified = true;
      }

      // 3. Detect open thin sheet-metal shells, doubled open shells, & planar decals -> set `doubleSided: true`
      if (autoDoubleSided && mat && !mat.doubleSided && maxDim >= 0.03 && areaCm2 >= 15) {
        const isThinOpenSheet = openEdgeRatio > openEdgeThreshold && minDim < 0.03 && areaCm2 >= 25;
        const isLargeOpenShell = openEdgeRatio > 0.12 && areaCm2 >= 100;
        const isOpenDecal = hasTex && openEdgeRatio > openEdgeThreshold && minDim < 0.02 && areaCm2 >= 15;
        const isThinAspectOpen =
          openEdgeRatio > openEdgeThreshold && minDim / Math.max(maxDim, 1e-4) < 0.045 && areaCm2 >= 30;
        const isDoubledOpenShell = wasDoubled && openEdgeRatio > 0.01 && areaCm2 >= 25;
        if (isThinOpenSheet || isLargeOpenShell || isOpenDecal || isThinAspectOpen || isDoubledOpenShell) {
          mat.doubleSided = true;
          stats.doubleSidedMaterialsMarked++;
        }
      }
    }

    if (anyCompModified) {
      const rebuilt = concatParts(comps, part.name, part.nodeIndex, part.materialIndex);
      if (rebuilt) {
        part.positions = rebuilt.positions;
        part.normals = rebuilt.normals;
        part.uvs = rebuilt.uvs;
        part.indices = rebuilt.indices;
        part.bounds = rebuilt.bounds;
        keptParts.push(part);
      }
    } else if (partModified) {
      part.bounds = computeBounds(part.positions);
      keptParts.push(part);
    } else {
      keptParts.push(part);
    }
  }

  doc.parts = keptParts;
  doc._lastIntegrityStats = stats;
  return doc;
}

function aabbGapDist(b1, b2) {
  const dx = Math.max(0, b1.min[0] - b2.max[0], b2.min[0] - b1.max[0]);
  const dy = Math.max(0, b1.min[1] - b2.max[1], b2.min[1] - b1.max[1]);
  const dz = Math.max(0, b1.min[2] - b2.max[2], b2.min[2] - b1.max[2]);
  return Math.hypot(dx, dy, dz);
}

function pointToTriangleDistSq(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz;
  const d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) return apx * apx + apy * apy + apz * apz;

  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz;
  const d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) return bpx * bpx + bpy * bpy + bpz * bpz;

  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) {
    const v = d1 / (d1 - d3);
    const dx = apx - v * abx, dy = apy - v * aby, dz = apz - v * abz;
    return dx * dx + dy * dy + dz * dz;
  }

  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz;
  const d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) return cpx * cpx + cpy * cpy + cpz * cpz;

  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) {
    const w = d2 / (d2 - d6);
    const dx = apx - w * acx, dy = apy - w * acy, dz = apz - w * acz;
    return dx * dx + dy * dy + dz * dz;
  }

  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
    const dx = bpx - w * (cx - bx), dy = bpy - w * (cy - by), dz = bpz - w * (cz - bz);
    return dx * dx + dy * dy + dz * dz;
  }

  const denom = 1 / (va + vb + vc);
  const v = vb * denom, w = vc * denom;
  const dx = apx - abx * v - acx * w;
  const dy = apy - aby * v - acy * w;
  const dz = apz - abz * v - acz * w;
  return dx * dx + dy * dy + dz * dz;
}

/**
 * Clean opt-in helper to remove stray tiny floating CAD dust/bolt specks
 * (`maxDim < 1.8 cm` completely disconnected from every larger solid by `> 2.0 cm`)
 * while preserving textured decals, `forceProtect` parts, and any caller-specified hardware (`keepPredicate`).
 */
export function pruneFloatingDust(
  doc,
  {
    maxDim = 0.018,
    minGap = 0.020,
    weldEps = 2e-4,
    keepTextured = true,
    keepPredicate = null,
    preservePartStructure = true,
  } = {}
) {
  const parentGroups = [];
  const allItems = [];

  for (const part of doc.parts) {
    const mat = doc.materials[part.materialIndex];
    const hasTex = materialUsesTextures(mat);
    const comps = part.forceProtect ? [part] : splitPartComponents(part, weldEps);
    const group = { part, comps, keptComps: [], modified: false };
    parentGroups.push(group);

    for (const comp of comps) {
      const b = comp.bounds || computeBounds(comp.positions);
      const dim = Math.max(b.size[0], b.size[1], b.size[2]);
      const isProtected =
        Boolean(part.forceProtect || comp.forceProtect) ||
        (keepTextured && hasTex) ||
        dim >= maxDim ||
        (typeof keepPredicate === 'function' && Boolean(keepPredicate(comp, mat)));
      allItems.push({ group, comp, bounds: b, dim, isProtected });
    }
  }

  const largeSolids = allItems.filter((it) => it.isProtected);
  if (largeSolids.length === 0) {
    doc._lastPruneDustStats = { removedCount: 0, removedTris: 0 };
    return doc;
  }

  const minGapSq = minGap * minGap;
  let removedCount = 0;
  let removedTris = 0;

  for (const it of allItems) {
    if (it.isProtected) {
      it.group.keptComps.push(it.comp);
      continue;
    }

    // Check if this tiny speck lies within `minGap` of ANY larger solid
    let attached = false;
    const pos = it.comp.positions;
    const vc = pos.length / 3;
    const step = Math.max(1, Math.floor(vc / 12));
    const samplePts = [[it.bounds.center[0], it.bounds.center[1], it.bounds.center[2]]];
    for (let i = 0; i < vc; i += step) {
      samplePts.push([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]);
    }

    for (const solid of largeSolids) {
      if (aabbGapDist(it.bounds, solid.bounds) > minGap) continue;
      const sp = solid.comp.positions;
      const si = solid.comp.indices;
      for (let t = 0; t < si.length && !attached; t += 3) {
        const a = si[t] * 3, b = si[t + 1] * 3, c = si[t + 2] * 3;
        const ax = sp[a], ay = sp[a + 1], az = sp[a + 2];
        const bx = sp[b], by = sp[b + 1], bz = sp[b + 2];
        const cx = sp[c], cy = sp[c + 1], cz = sp[c + 2];
        // Quick triangle AABB check against candidate bounds
        const tMinX = Math.min(ax, bx, cx), tMaxX = Math.max(ax, bx, cx);
        if (tMaxX < it.bounds.min[0] - minGap || tMinX > it.bounds.max[0] + minGap) continue;
        const tMinY = Math.min(ay, by, cy), tMaxY = Math.max(ay, by, cy);
        if (tMaxY < it.bounds.min[1] - minGap || tMinY > it.bounds.max[1] + minGap) continue;
        const tMinZ = Math.min(az, bz, cz), tMaxZ = Math.max(az, bz, cz);
        if (tMaxZ < it.bounds.min[2] - minGap || tMinZ > it.bounds.max[2] + minGap) continue;

        for (let p = 0; p < samplePts.length; p++) {
          const pt = samplePts[p];
          if (pointToTriangleDistSq(pt[0], pt[1], pt[2], ax, ay, az, bx, by, bz, cx, cy, cz) <= minGapSq) {
            attached = true;
            break;
          }
        }
      }
      if (attached) break;
    }

    if (attached) {
      it.group.keptComps.push(it.comp);
    } else {
      it.group.modified = true;
      removedCount++;
      removedTris += it.comp.indices.length / 3;
    }
  }

  if (preservePartStructure) {
    const outParts = [];
    for (const g of parentGroups) {
      if (!g.modified) {
        outParts.push(g.part);
      } else if (g.keptComps.length > 0) {
        const rebuilt = concatParts(g.keptComps, g.part.name, g.part.nodeIndex, g.part.materialIndex);
        if (rebuilt) outParts.push(rebuilt);
      }
    }
    doc.parts = outParts;
  } else {
    doc.parts = parentGroups.flatMap((g) => g.keptComps);
  }

  doc._lastPruneDustStats = { removedCount, removedTris };
  return doc;
}

/**
 * Estimates quantized GLB byte size (including embedded images and JSON overhead)
 * so builders can keep 10k-16k-tri machines comfortably <= 400 KB (ideally 150-360 KB).
 */
export function estimateGlbBytes(doc, { quantize = true } = {}) {
  let geomBytes = 0;
  for (const p of doc.parts) {
    const vCount = p.positions.length / 3;
    const iCount = p.indices.length;
    const posB = quantize ? vCount * 8 : vCount * 12;
    const normB = p.normals ? (quantize ? vCount * 4 : vCount * 12) : 0;
    const uvB = p.uvs ? (quantize ? vCount * 4 : vCount * 8) : 0;
    const idxB = vCount <= 65535 ? iCount * 2 : iCount * 4;
    geomBytes += posB + normB + uvB + idxB;
  }
  let imgBytes = 0;
  for (const im of doc.images || []) imgBytes += im.data.length;
  const jsonOverhead = 3072 + doc.parts.length * 420 + (doc.materials?.length || 0) * 260;
  return geomBytes + imgBytes + jsonOverhead;
}

/**
 * Clean component-aware finalize pipeline for equipment builders:
 *   1. Explodes into 3D connected components (unless `alreadyExploded`)
 *   2. Optionally strips microscopic untextured CAD nuts/bolts (`< dropTinyDim`) & floating dust (`pruneDust`)
 *   3. Simplifies PER CONNECTED COMPONENT BEFORE `mergePartsByMaterial()` (zero starvation, strict error <= 0.015,
 *      hard per-component floors, surface-area & extent retention guards)
 *   4. Merges by material for minimal draw calls
 *   5. Runs `ensureGeometryIntegrity()` (inverted closed shells, flipped normals, `doubleSided` open shells)
 *   6. Compresses embedded textures (`compressDocImages`)
 *   7. Applies soft byte-size awareness (`maxKb`, default 380 KB) if still over budget
 */
export function finalizeGlbDoc(
  doc,
  {
    targetTris = 10000,
    error = 0.015,
    maxError = 0.015,
    creaseDeg = 44,
    dropTinyDim = 0.025,
    dropTinyMinTris = 16,
    pruneDust = false,
    pruneDustOpts = {},
    maxDim = 256,
    jpegQuality = 78,
    useWebp = false,
    alreadyExploded = false,
    weldEps = 2e-4,
    maxKb = 360,
    quantize = true,
  } = {}
) {
  let work = alreadyExploded ? doc : explodeDocComponents(doc, weldEps);

  // 1. Optional microscopic untextured CAD nut/bolt filter (never touches textured decals or forceProtect)
  if (dropTinyDim > 0) {
    const kept = [];
    for (const part of work.parts) {
      const mat = work.materials[part.materialIndex];
      const isTex = materialUsesTextures(mat);
      const b = part.bounds || computeBounds(part.positions);
      const maxExt = Math.max(b.size[0], b.size[1], b.size[2]);
      const tris = part.indices.length / 3;
      if (!part.forceProtect && !isTex && maxExt < dropTinyDim && tris >= dropTinyMinTris) {
        continue;
      }
      if (!isTex) part.uvs = null;
      kept.push(part);
    }
    work = { ...work, parts: kept };
  }

  // 2. Optional opt-in floating dust removal
  if (pruneDust) {
    pruneFloatingDust(work, { weldEps, ...pruneDustOpts, preservePartStructure: false });
  }

  // 3. Simplify per connected component BEFORE merging by material!
  simplifyDocGeometry(work, {
    targetTris,
    error,
    maxError,
    creaseDeg,
    stripUnusedUvs: true,
    weldEps,
    preservePartStructure: true,
  });

  // 4. Compress embedded images
  compressDocImages(work, { maxDim, jpegQuality, useWebp });

  // 5. Byte-size awareness: if estimated quantized GLB exceeds `maxKb`, apply a gentle secondary trim
  //    on over-floor non-protected components (still strictly obeying <= 0.015 error & >= 88% area retention!)
  if (maxKb > 0 && estimateGlbBytes(work, { quantize }) > maxKb * 1024) {
    const curBytes = estimateGlbBytes(work, { quantize });
    const imgBytes = (work.images || []).reduce((s, im) => s + im.data.length, 0);
    if (imgBytes > 24 * 1024) {
      compressDocImages(work, { maxDim: Math.min(maxDim, 200), jpegQuality: Math.min(jpegQuality, 70), useWebp });
    }
    const newImgBytes = (work.images || []).reduce((s, im) => s + im.data.length, 0);
    const geomBudgetBytes = Math.max(64 * 1024, maxKb * 1024 - newImgBytes - 8192);
    const geomBytes = Math.max(1, curBytes - imgBytes - 8192);
    const curTris = work.parts.reduce((s, p) => s + p.indices.length / 3, 0);
    const trimmedTarget = Math.max(1200, Math.floor(curTris * (geomBudgetBytes / geomBytes) * 0.92));
    if (trimmedTarget < curTris) {
      simplifyDocGeometry(work, {
        targetTris: trimmedTarget,
        error: Math.min(error, maxError),
        maxError,
        creaseDeg,
        stripUnusedUvs: true,
        weldEps,
        preservePartStructure: true,
      });
    }
  }

  // 6. Merge by material (1 draw call per material) + run automatic geometry integrity repair
  const merged = mergePartsByMaterial(work);
  ensureGeometryIntegrity(merged, { creaseDeg, weldEps });
  return merged;
}

/**
 * Downscales and compresses embedded images in-place using Python Pillow.
 * Preserves alpha channel on PNGs/WebPs (logos/decals), converts opaque oversized PNGs/JPEGs to crisp JPEG (or WebP when `useWebp: true`).
 */
export function compressDocImages(doc, { maxDim = 512, jpegQuality = 82, useWebp = false, webpQuality = 82 } = {}) {
  if (!doc.images.length) return doc;
  const py = `
import sys, io, json, base64
from PIL import Image, features
payload = json.loads(sys.stdin.read())
max_dim = payload["maxDim"]
q = payload["jpegQuality"]
use_webp = bool(payload.get("useWebp", False)) and features.check("webp")
wq = payload.get("webpQuality", 82)
out = []
for item in payload["images"]:
    raw = base64.b64decode(item["b64"])
    im = Image.open(io.BytesIO(raw))
    w, h = im.size
    if max(w, h) > max_dim:
        scale = max_dim / float(max(w, h))
        im = im.resize((max(1, int(round(w * scale))), max(1, int(round(h * scale)))), Image.LANCZOS)
    has_alpha = im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info)
    if has_alpha:
        im_rgba = im.convert("RGBA")
        alpha_extrema = im_rgba.getchannel("A").getextrema()
        if alpha_extrema[0] == 255:
            has_alpha = False
            im = im_rgba.convert("RGB")
        else:
            im = im_rgba
    buf = io.BytesIO()
    if has_alpha:
        im.save(buf, format="PNG", optimize=True)
        mime = "image/png"
    else:
        im.convert("RGB").save(buf, format="JPEG", quality=q, optimize=True)
        mime = "image/jpeg"
    data = buf.getvalue()
    if use_webp:
        wbuf = io.BytesIO()
        (im if has_alpha else im.convert("RGB")).save(wbuf, format="WEBP", quality=wq, method=6)
        wdata = wbuf.getvalue()
        if len(wdata) < len(data) * 0.92:
            data = wdata
            mime = "image/webp"
    # Only replace if smaller (or resized)
    if len(data) < len(raw) or max(w, h) > max_dim:
        out.append({"mimeType": mime, "b64": base64.b64encode(data).decode("ascii")})
    else:
        out.append({"mimeType": item["mimeType"], "b64": item["b64"]})
sys.stdout.write(json.dumps(out))
`;
  const input = JSON.stringify({
    maxDim,
    jpegQuality,
    useWebp,
    webpQuality,
    images: doc.images.map((im) => ({ mimeType: im.mimeType, b64: im.data.toString('base64') })),
  });
  const resStr = execFileSync('python3', ['-c', py], {
    input,
    encoding: 'utf8',
    maxBuffer: 128 * 1024 * 1024,
  });
  const res = JSON.parse(resStr);
  doc.images = res.map((r) => ({ mimeType: r.mimeType, data: Buffer.from(r.b64, 'base64') }));
  return doc;
}

/**
 * Losslessly deduplicates identical vertices (matching position, normal, and UV) within a single part.
 * Cuts bloated raw CAD vertex buffers by 25%-55% without altering any geometry, crease edges, or UV seams!
 */
function deduplicatePartVertices(part) {
  const { positions, normals, uvs, indices } = part;
  const vCount = positions.length / 3;
  if (vCount === 0 || indices.length === 0) return part;

  const map = new Map();
  const remap = new Uint32Array(vCount);
  const kept = [];

  for (let i = 0; i < vCount; i++) {
    let key = `${Math.round(positions[i * 3] * 10000)},${Math.round(positions[i * 3 + 1] * 10000)},${Math.round(positions[i * 3 + 2] * 10000)}`;
    if (normals) {
      key += `|${Math.round(normals[i * 3] * 100)},${Math.round(normals[i * 3 + 1] * 100)},${Math.round(normals[i * 3 + 2] * 100)}`;
    }
    if (uvs) {
      key += `|${Math.round(uvs[i * 2] * 4000)},${Math.round(uvs[i * 2 + 1] * 4000)}`;
    }
    let nv = map.get(key);
    if (nv === undefined) {
      nv = kept.length;
      map.set(key, nv);
      kept.push(i);
    }
    remap[i] = nv;
  }

  // Also compact only referenced vertices
  const used = new Int32Array(kept.length).fill(-1);
  const finalOld = [];
  const outIdx = new Uint32Array(indices.length);
  for (let i = 0; i < indices.length; i++) {
    const mid = remap[indices[i]];
    let fi = used[mid];
    if (fi === -1) {
      fi = finalOld.length;
      used[mid] = fi;
      finalOld.push(kept[mid]);
    }
    outIdx[i] = fi;
  }

  const nvCount = finalOld.length;
  if (nvCount === vCount) return part;

  const outPos = new Float32Array(nvCount * 3);
  const outNorm = normals ? new Float32Array(nvCount * 3) : null;
  const outUv = uvs ? new Float32Array(nvCount * 2) : null;
  for (let n = 0; n < nvCount; n++) {
    const o = finalOld[n];
    outPos[n * 3] = positions[o * 3];
    outPos[n * 3 + 1] = positions[o * 3 + 1];
    outPos[n * 3 + 2] = positions[o * 3 + 2];
    if (outNorm) {
      outNorm[n * 3] = normals[o * 3];
      outNorm[n * 3 + 1] = normals[o * 3 + 1];
      outNorm[n * 3 + 2] = normals[o * 3 + 2];
    }
    if (outUv) {
      outUv[n * 2] = uvs[o * 2];
      outUv[n * 2 + 1] = uvs[o * 2 + 1];
    }
  }
  return {
    ...part,
    positions: outPos,
    normals: outNorm,
    uvs: outUv,
    indices: outIdx,
  };
}

/**
 * Runs automatic geometry integrity repair, strips unused materials/textures/samplers/images,
 * applies lossless vertex deduplication + compact `KHR_mesh_quantization` (zero custom decoders
 * required in Three.js `GLTFLoader`), and writes a clean, valid glTF 2.0 `.glb`.
 */
export function saveGlbDoc(
  doc,
  outPath,
  { ensureIntegrity = true, integrityOpts = {}, quantize = true, deduplicate = true } = {}
) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  // 0. Automatic geometry integrity pass (inverted closed shells, flipped normals, doubleSided open shells)
  if (ensureIntegrity) {
    ensureGeometryIntegrity(doc, integrityOpts);
  }

  // Filter any empty parts
  const activeParts = doc.parts.filter((p) => p.positions && p.positions.length > 0 && p.indices && p.indices.length > 0);

  // 1. Prune unused materials/textures/images/samplers
  const usedMats = new Map();
  const newMaterials = [];
  for (const part of activeParts) {
    if (!usedMats.has(part.materialIndex)) {
      usedMats.set(part.materialIndex, newMaterials.length);
      const srcMat = doc.materials[part.materialIndex] || { name: 'default' };
      newMaterials.push(JSON.parse(JSON.stringify(srcMat)));
    }
  }

  const usedTextures = new Map();
  const newTextures = [];
  const visitMatTex = (mat) => {
    const texSlots = [
      mat.pbrMetallicRoughness?.baseColorTexture,
      mat.pbrMetallicRoughness?.metallicRoughnessTexture,
      mat.normalTexture,
      mat.occlusionTexture,
      mat.emissiveTexture,
    ];
    for (const slot of texSlots) {
      if (!slot || typeof slot.index !== 'number') continue;
      const oldTi = slot.index;
      if (!usedTextures.has(oldTi)) {
        usedTextures.set(oldTi, newTextures.length);
        newTextures.push(JSON.parse(JSON.stringify(doc.textures[oldTi])));
      }
      slot.index = usedTextures.get(oldTi);
    }
  };
  newMaterials.forEach(visitMatTex);

  const usedImages = new Map();
  const newImages = [];
  const usedSamplers = new Map();
  const newSamplers = [];
  let usesWebp = false;

  for (const tex of newTextures) {
    const srcImgIdx =
      typeof tex.source === 'number'
        ? tex.source
        : typeof tex.extensions?.EXT_texture_webp?.source === 'number'
          ? tex.extensions.EXT_texture_webp.source
          : undefined;
    if (typeof srcImgIdx === 'number') {
      if (!usedImages.has(srcImgIdx)) {
        usedImages.set(srcImgIdx, newImages.length);
        newImages.push(doc.images[srcImgIdx]);
      }
      const mappedImgIdx = usedImages.get(srcImgIdx);
      const imgMime = newImages[mappedImgIdx]?.mimeType || 'image/png';
      if (imgMime === 'image/webp') {
        delete tex.source;
        tex.extensions = { ...(tex.extensions || {}), EXT_texture_webp: { source: mappedImgIdx } };
        usesWebp = true;
      } else {
        tex.source = mappedImgIdx;
        if (tex.extensions?.EXT_texture_webp) {
          delete tex.extensions.EXT_texture_webp;
          if (Object.keys(tex.extensions).length === 0) delete tex.extensions;
        }
      }
    }
    if (typeof tex.sampler === 'number') {
      if (!usedSamplers.has(tex.sampler)) {
        usedSamplers.set(tex.sampler, newSamplers.length);
        newSamplers.push(doc.samplers[tex.sampler]);
      }
      tex.sampler = usedSamplers.get(tex.sampler);
    }
  }

  // 2. Pack binary buffers
  const binChunks = [];
  let byteCursor = 0;
  const bufferViews = [];
  const accessors = [];

  const pushBuffer = (buf, target = undefined, byteStride = undefined) => {
    const pad = (4 - (byteCursor % 4)) % 4;
    if (pad) {
      binChunks.push(Buffer.alloc(pad));
      byteCursor += pad;
    }
    const bvIdx = bufferViews.length;
    const bv = { buffer: 0, byteOffset: byteCursor, byteLength: buf.length };
    if (target) bv.target = target;
    if (byteStride) bv.byteStride = byteStride;
    bufferViews.push(bv);
    binChunks.push(buf);
    byteCursor += buf.length;
    return bvIdx;
  };

  const pushTyped = (typed, componentType, type, target, { minMax = null, normalized = false, byteStride = undefined, countOverride = undefined } = {}) => {
    const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    const bvIdx = pushBuffer(buf, target, byteStride);
    const acc = {
      bufferView: bvIdx,
      componentType,
      count: countOverride !== undefined ? countOverride : typed.length / TYPE_COMPS[type],
      type,
    };
    if (normalized) acc.normalized = true;
    if (minMax) {
      acc.min = minMax.min;
      acc.max = minMax.max;
    }
    const idx = accessors.length;
    accessors.push(acc);
    return idx;
  };

  const gltfImages = newImages.map((im) => {
    const bvIdx = pushBuffer(im.data);
    return { bufferView: bvIdx, mimeType: im.mimeType };
  });

  const gltfMeshes = [];
  const gltfNodes = [];
  let usesMeshQuantization = false;
  let totalTris = 0;

  for (const rawPart of activeParts) {
    const part = deduplicate ? deduplicatePartVertices(rawPart) : rawPart;
    const vCount = part.positions.length / 3;
    totalTris += part.indices.length / 3;
    const b = computeBounds(part.positions);
    const halfSpan = Math.max(b.size[0], b.size[1], b.size[2]) * 0.5;

    let posAcc;
    let nodeTranslation = null;
    let nodeScale = null;

    if (quantize && halfSpan > 1e-6) {
      // KHR_mesh_quantization: INT16 normalized POSITION (byteStride=8, 30-micron precision on 2m machine!)
      // Uniform node scale `[s, s, s]` keeps the normal matrix strictly identity!
      const qPos = new Int16Array(vCount * 4);
      const qMin = [32767, 32767, 32767];
      const qMax = [-32767, -32767, -32767];
      const cx = b.center[0], cy = b.center[1], cz = b.center[2];
      const invS = 32767 / halfSpan;
      for (let i = 0; i < vCount; i++) {
        const qx = Math.max(-32767, Math.min(32767, Math.round((part.positions[i * 3] - cx) * invS)));
        const qy = Math.max(-32767, Math.min(32767, Math.round((part.positions[i * 3 + 1] - cy) * invS)));
        const qz = Math.max(-32767, Math.min(32767, Math.round((part.positions[i * 3 + 2] - cz) * invS)));
        qPos[i * 4] = qx;
        qPos[i * 4 + 1] = qy;
        qPos[i * 4 + 2] = qz;
        qPos[i * 4 + 3] = 0;
        if (qx < qMin[0]) qMin[0] = qx;
        if (qy < qMin[1]) qMin[1] = qy;
        if (qz < qMin[2]) qMin[2] = qz;
        if (qx > qMax[0]) qMax[0] = qx;
        if (qy > qMax[1]) qMax[1] = qy;
        if (qz > qMax[2]) qMax[2] = qz;
      }
      posAcc = pushTyped(qPos, 5122, 'VEC3', 34962, {
        minMax: { min: qMin, max: qMax },
        normalized: true,
        byteStride: 8,
        countOverride: vCount,
      });
      nodeTranslation = [cx, cy, cz];
      nodeScale = [halfSpan, halfSpan, halfSpan];
      usesMeshQuantization = true;
    } else {
      posAcc = pushTyped(part.positions, 5126, 'VEC3', 34962, { minMax: { min: b.min, max: b.max } });
    }

    const attributes = { POSITION: posAcc };

    if (part.normals) {
      if (quantize) {
        // KHR_mesh_quantization: INT8 normalized NORMAL (byteStride=4 -> 3x smaller than Float32!)
        const qNorm = new Int8Array(vCount * 4);
        for (let i = 0; i < vCount; i++) {
          let nx = part.normals[i * 3], ny = part.normals[i * 3 + 1], nz = part.normals[i * 3 + 2];
          const nl = Math.hypot(nx, ny, nz);
          if (nl > 1e-8) {
            nx /= nl; ny /= nl; nz /= nl;
          } else {
            nx = 0; ny = 1; nz = 0;
          }
          qNorm[i * 4] = Math.max(-127, Math.min(127, Math.round(nx * 127)));
          qNorm[i * 4 + 1] = Math.max(-127, Math.min(127, Math.round(ny * 127)));
          qNorm[i * 4 + 2] = Math.max(-127, Math.min(127, Math.round(nz * 127)));
          qNorm[i * 4 + 3] = 0;
        }
        attributes.NORMAL = pushTyped(qNorm, 5120, 'VEC3', 34962, {
          normalized: true,
          byteStride: 4,
          countOverride: vCount,
        });
        usesMeshQuantization = true;
      } else {
        attributes.NORMAL = pushTyped(part.normals, 5126, 'VEC3', 34962);
      }
    }

    if (part.uvs) {
      let uvInUnitRange = quantize;
      if (uvInUnitRange) {
        for (let i = 0; i < part.uvs.length; i++) {
          const v = part.uvs[i];
          if (!Number.isFinite(v) || v < 0 || v > 1) {
            uvInUnitRange = false;
            break;
          }
        }
      }
      if (uvInUnitRange) {
        const qUv = new Uint16Array(part.uvs.length);
        for (let i = 0; i < part.uvs.length; i++) {
          qUv[i] = Math.max(0, Math.min(65535, Math.round(part.uvs[i] * 65535)));
        }
        attributes.TEXCOORD_0 = pushTyped(qUv, 5123, 'VEC2', 34962, { normalized: true });
      } else {
        attributes.TEXCOORD_0 = pushTyped(part.uvs, 5126, 'VEC2', 34962);
      }
    }

    // Use Uint16 indices whenever vCount <= 65535 (cuts index buffer size in HALF!)
    let idxAcc;
    if (vCount <= 65535) {
      const u16 = new Uint16Array(part.indices.length);
      for (let i = 0; i < part.indices.length; i++) u16[i] = part.indices[i];
      idxAcc = pushTyped(u16, 5123, 'SCALAR', 34963);
    } else {
      idxAcc = pushTyped(part.indices, 5125, 'SCALAR', 34963);
    }

    const meshIdx = gltfMeshes.length;
    gltfMeshes.push({
      name: part.name,
      primitives: [
        {
          attributes,
          indices: idxAcc,
          material: usedMats.get(part.materialIndex),
        },
      ],
    });
    const nodeObj = { name: part.name, mesh: meshIdx };
    if (nodeTranslation) nodeObj.translation = nodeTranslation;
    if (nodeScale) nodeObj.scale = nodeScale;
    gltfNodes.push(nodeObj);
  }

  const endPad = (4 - (byteCursor % 4)) % 4;
  if (endPad) {
    binChunks.push(Buffer.alloc(endPad));
    byteCursor += endPad;
  }
  const binBuf = Buffer.concat(binChunks);

  // Detect glTF 2.0 extensions actually used
  const matJsonCheck = JSON.stringify(newMaterials);
  const usesTexTransform = matJsonCheck.includes('KHR_texture_transform');
  const extensionsUsed = [];
  const extensionsRequired = [];
  if (usesMeshQuantization) {
    extensionsUsed.push('KHR_mesh_quantization');
    extensionsRequired.push('KHR_mesh_quantization');
  }
  if (usesTexTransform) {
    extensionsUsed.push('KHR_texture_transform');
  }
  if (usesWebp) {
    extensionsUsed.push('EXT_texture_webp');
    extensionsRequired.push('EXT_texture_webp');
  }

  const gltf = {
    asset: { version: '2.0', generator: 'fit3d-glb-toolkit' },
    scene: 0,
    scenes: [{ nodes: gltfNodes.map((_, i) => i) }],
    nodes: gltfNodes,
    meshes: gltfMeshes,
    materials: newMaterials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.length }],
  };
  if (newTextures.length) gltf.textures = newTextures;
  if (gltfImages.length) gltf.images = gltfImages;
  if (newSamplers.length) gltf.samplers = newSamplers;
  if (extensionsUsed.length) gltf.extensionsUsed = extensionsUsed;
  if (extensionsRequired.length) gltf.extensionsRequired = extensionsRequired;

  let jsonStr = JSON.stringify(gltf);
  const jsonPad = (4 - (Buffer.byteLength(jsonStr, 'utf8') % 4)) % 4;
  if (jsonPad) jsonStr += ' '.repeat(jsonPad);
  const jsonBuf = Buffer.from(jsonStr, 'utf8');

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(0x46546c67, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  out.writeUInt32LE(jsonBuf.length, 12);
  out.writeUInt32LE(0x4e4f534a, 16);
  jsonBuf.copy(out, 20);
  out.writeUInt32LE(binBuf.length, 20 + jsonBuf.length);
  out.writeUInt32LE(0x004e4942, 24 + jsonBuf.length);
  binBuf.copy(out, 28 + jsonBuf.length);

  fs.writeFileSync(outPath, out);

  const b = computeDocBounds(doc);
  return {
    outPath,
    kb: Math.round(out.length / 1024),
    tris: totalTris,
    parts: activeParts.length,
    images: gltfImages.length,
    bounds: b,
    integrity: doc._lastIntegrityStats || null,
  };
}
