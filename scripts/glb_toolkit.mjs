/**
 * Shared GLB Processing, Component Extraction, Simplification & Texture Compression Toolkit
 *
 * Designed for official Technogym glTF 2.0 `.glb` assets from Google Drive:
 *   - Parses binary GLB into world-baked triangle primitives preserving POSITION, NORMAL, TEXCOORD_0 & PBR materials
 *   - Splits multi-object CAD meshes into 3D connected components (for extracting single dumbbells, kettlebells,
 *     barbells, plates, and separating moving machine arms/sleds/bars from static frames)
 *   - Applies exact transforms (rotateY/X/Z, scale, translate, groundY, recenterXZ) baked into vertices
 *   - Simplifies dense CAD geometry cleanly with `meshoptimizer` (`MeshoptSimplifier`)
 *   - Downscales & compresses oversized embedded PNG/JPEG textures via Python Pillow
 *   - Exports clean, valid standard glTF 2.0 `.glb` files (zero custom decoders required in Three.js)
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
  const bv = gltf.bufferViews[acc.bufferView];
  const compSize = COMP_BYTES[acc.componentType];
  const numComp = TYPE_COMPS[acc.type];
  const stride = bv.byteStride || compSize * numComp;
  const base = (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const count = acc.count;
  const out = acc.componentType === 5126 ? new Float32Array(count * numComp) : new Uint32Array(count * numComp);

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
          v.set(rawNorm[i * 3], rawNorm[i * 3 + 1], rawNorm[i * 3 + 2]).applyMatrix3(nMat).normalize();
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

  return {
    parts,
    materials: JSON.parse(JSON.stringify(gltf.materials || [{ name: 'default' }])),
    textures: JSON.parse(JSON.stringify(gltf.textures || [])),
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
    results.push({
      name: `${part.name}_c${compIdx++}`,
      nodeIndex: part.nodeIndex,
      materialIndex: part.materialIndex,
      positions: cPos,
      normals: cNorm,
      uvs: cUv,
      indices: compIndices,
      bounds: computeBounds(cPos),
    });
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

/**
 * Merges parts sharing the same `materialIndex` to minimize draw calls (1 draw call per material!).
 */
export function mergePartsByMaterial(doc) {
  const groups = new Map();
  for (const part of doc.parts) {
    let list = groups.get(part.materialIndex);
    if (!list) {
      list = [];
      groups.set(part.materialIndex, list);
    }
    list.push(part);
  }
  const merged = [];
  for (const [matIdx, list] of groups.entries()) {
    const hasNorm = list.every((p) => p.normals);
    const hasUv = list.every((p) => p.uvs);
    let totalV = 0, totalI = 0;
    for (const p of list) {
      totalV += p.positions.length / 3;
      totalI += p.indices.length;
    }
    const positions = new Float32Array(totalV * 3);
    const normals = hasNorm ? new Float32Array(totalV * 3) : null;
    const uvs = hasUv ? new Float32Array(totalV * 2) : null;
    const indices = new Uint32Array(totalI);
    let vOff = 0, iOff = 0;
    for (const p of list) {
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
    merged.push({
      name: `mat_${matIdx}`,
      nodeIndex: matIdx,
      materialIndex: matIdx,
      positions,
      normals,
      uvs,
      indices,
      bounds: computeBounds(positions),
    });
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
        v.set(norm[i * 3], norm[i * 3 + 1], norm[i * 3 + 2]).applyMatrix3(nMat).normalize();
        norm[i * 3] = v.x;
        norm[i * 3 + 1] = v.y;
        norm[i * 3 + 2] = v.z;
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
 */
function recomputeCreaseNormals(positions, indices, uvs = null, creaseDeg = 42) {
  const triCount = indices.length / 3;
  const fNorm = new Float32Array(triCount * 3);
  const fArea = new Float32Array(triCount);
  const vCount = positions.length / 3;
  const adj = Array.from({ length: vCount }, () => []);

  for (let t = 0; t < triCount; t++) {
    const ia = indices[t * 3], ib = indices[t * 3 + 1], ic = indices[t * 3 + 2];
    const ax = positions[ia * 3], ay = positions[ia * 3 + 1], az = positions[ia * 3 + 2];
    const bx = positions[ib * 3], by = positions[ib * 3 + 1], bz = positions[ib * 3 + 2];
    const cx = positions[ic * 3], cy = positions[ic * 3 + 1], cz = positions[ic * 3 + 2];
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cx - ax, vy = cy - ay, vz = cz - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 1e-12) {
      fNorm[t * 3] = nx / len;
      fNorm[t * 3 + 1] = ny / len;
      fNorm[t * 3 + 2] = nz / len;
      fArea[t] = len * 0.5;
    } else {
      fNorm[t * 3 + 1] = 1;
      fArea[t] = 0;
    }
    adj[ia].push(t);
    adj[ib].push(t);
    adj[ic].push(t);
  }

  const cosThresh = Math.cos((creaseDeg * Math.PI) / 180);
  const outPos = [];
  const outNorm = [];
  const outUv = uvs ? [] : null;
  const outIdx = new Uint32Array(indices.length);

  // Per-vertex clusters of triangles with compatible face normals
  const vertCache = Array.from({ length: vCount }, () => []);

  for (let t = 0; t < triCount; t++) {
    const fnx = fNorm[t * 3], fny = fNorm[t * 3 + 1], fnz = fNorm[t * 3 + 2];
    for (let corner = 0; corner < 3; corner++) {
      const vi = indices[t * 3 + corner];
      // Average normals of all incident faces within crease angle of face t
      let sx = 0, sy = 0, sz = 0;
      const inc = adj[vi];
      for (let k = 0; k < inc.length; k++) {
        const nt = inc[k];
        const dot = fnx * fNorm[nt * 3] + fny * fNorm[nt * 3 + 1] + fnz * fNorm[nt * 3 + 2];
        if (dot >= cosThresh) {
          const w = Math.max(fArea[nt], 1e-9);
          sx += fNorm[nt * 3] * w;
          sy += fNorm[nt * 3 + 1] * w;
          sz += fNorm[nt * 3 + 2] * w;
        }
      }
      const sl = Math.hypot(sx, sy, sz);
      if (sl > 1e-12) {
        sx /= sl; sy /= sl; sz /= sl;
      } else {
        sx = fnx; sy = fny; sz = fnz;
      }

      // Reuse output vertex if same vi already emitted a nearly identical normal
      const cache = vertCache[vi];
      let match = -1;
      for (let c = 0; c < cache.length; c++) {
        const entry = cache[c];
        if (entry.nx * sx + entry.ny * sy + entry.nz * sz > 0.996) {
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
 * Simplifies all parts using texture-aware vertex welding + `meshoptimizer` (`MeshoptSimplifier`)
 * + crisp crease-angle normal recomputation, hitting compact web-ready triangle & KB budgets.
 */
export function simplifyDocGeometry(
  doc,
  { targetTris = 10000, error = 0.025, lockBorder = false, creaseDeg = 42, stripUnusedUvs = true } = {}
) {
  let totalTris = 0;
  for (const p of doc.parts) totalTris += p.indices.length / 3;

  const globalRatio = totalTris > targetTris ? targetTris / totalTris : 1.0;
  const flags = lockBorder ? ['LockBorder'] : [];

  for (const part of doc.parts) {
    const mat = doc.materials[part.materialIndex];
    const hasTex = materialUsesTextures(mat);
    if (!hasTex && stripUnusedUvs) {
      part.uvs = null;
    }

    const origTris = part.indices.length / 3;
    if (globalRatio >= 1.0 || origTris <= 140) continue;

    const partTarget = Math.max(80, Math.round(origTris * globalRatio));
    if (partTarget >= origTris) continue;

    // Weld duplicate vertices: preserve UVs if textured, weld by position (0.2mm) if untextured
    const origV = part.positions.length / 3;
    const weldMap = new Map();
    const remap = new Uint32Array(origV);
    const kept = [];
    for (let i = 0; i < origV; i++) {
      const px = Math.round(part.positions[i * 3] * 5000);
      const py = Math.round(part.positions[i * 3 + 1] * 5000);
      const pz = Math.round(part.positions[i * 3 + 2] * 5000);
      let key = `${px},${py},${pz}`;
      if (hasTex && part.uvs) {
        const u = Math.round(part.uvs[i * 2] * 2000);
        const v = Math.round(part.uvs[i * 2 + 1] * 2000);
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
    const wNorm = part.normals ? new Float32Array(wvCount * 3) : null;
    const wUv = part.uvs ? new Float32Array(wvCount * 2) : null;
    for (let n = 0; n < wvCount; n++) {
      const o = kept[n];
      wPos[n * 3] = part.positions[o * 3];
      wPos[n * 3 + 1] = part.positions[o * 3 + 1];
      wPos[n * 3 + 2] = part.positions[o * 3 + 2];
      if (wNorm) {
        wNorm[n * 3] = part.normals[o * 3];
        wNorm[n * 3 + 1] = part.normals[o * 3 + 1];
        wNorm[n * 3 + 2] = part.normals[o * 3 + 2];
      }
      if (wUv) {
        wUv[n * 2] = part.uvs[o * 2];
        wUv[n * 2 + 1] = part.uvs[o * 2 + 1];
      }
    }

    // Filter degenerate triangles formed by welding
    const cleanIdxArr = [];
    for (let i = 0; i < part.indices.length; i += 3) {
      const a = remap[part.indices[i]];
      const b = remap[part.indices[i + 1]];
      const c = remap[part.indices[i + 2]];
      if (a !== b && b !== c && c !== a) cleanIdxArr.push(a, b, c);
    }
    if (cleanIdxArr.length === 0) continue;
    const wIdx = new Uint32Array(cleanIdxArr);

    // Normalize positions to unit cube for scale-independent error threshold
    const b = part.bounds;
    const maxDim = Math.max(b.size[0], b.size[1], b.size[2], 1e-4);
    const normPos = new Float32Array(wvCount * 3);
    for (let i = 0; i < wvCount; i++) {
      normPos[i * 3] = (wPos[i * 3] - b.center[0]) / maxDim;
      normPos[i * 3 + 1] = (wPos[i * 3 + 1] - b.center[1]) / maxDim;
      normPos[i * 3 + 2] = (wPos[i * 3 + 2] - b.center[2]) / maxDim;
    }

    const tgtIdx = Math.min(wIdx.length, partTarget * 3);
    let [simplified] = MeshoptSimplifier.simplify(wIdx, normPos, 3, tgtIdx, error, flags);

    // Retry with relaxed error or sloppy ONLY if ultra-dense CAD still far exceeds target
    if (simplified.length > tgtIdx * 2.0 && origTris > 8000) {
      [simplified] = MeshoptSimplifier.simplify(wIdx, normPos, 3, tgtIdx, Math.max(error * 3, 0.08), flags);
    }
    if (!hasTex && simplified.length > tgtIdx * 2.5 && origTris > 20000) {
      const [sloppy] = MeshoptSimplifier.simplifySloppy(wIdx, normPos, 3, null, tgtIdx, 0.05);
      if (sloppy.length >= 36) simplified = sloppy;
    }
    if (simplified.length === 0) continue;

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
    const cNorm = wNorm ? new Float32Array(nvCount * 3) : null;
    const cUv = wUv ? new Float32Array(nvCount * 2) : null;
    for (let n = 0; n < nvCount; n++) {
      const o = newToOld[n];
      cPos[n * 3] = wPos[o * 3];
      cPos[n * 3 + 1] = wPos[o * 3 + 1];
      cPos[n * 3 + 2] = wPos[o * 3 + 2];
      if (cNorm) {
        cNorm[n * 3] = wNorm[o * 3];
        cNorm[n * 3 + 1] = wNorm[o * 3 + 1];
        cNorm[n * 3 + 2] = wNorm[o * 3 + 2];
      }
      if (cUv) {
        cUv[n * 2] = wUv[o * 2];
        cUv[n * 2 + 1] = wUv[o * 2 + 1];
      }
    }

    // Recompute crisp crease-split normals whenever we welded across hard edges
    const rebuilt = recomputeCreaseNormals(cPos, outIdx, cUv, creaseDeg);
    part.positions = rebuilt.positions;
    part.normals = rebuilt.normals;
    part.uvs = rebuilt.uvs;
    part.indices = rebuilt.indices;
    part.bounds = computeBounds(rebuilt.positions);
  }
  return doc;
}

/**
 * Downscales and compresses embedded images in-place using Python Pillow.
 * Preserves alpha channel on PNGs (logos/decals), converts opaque oversized PNGs/JPEGs to crisp JPEG.
 */
export function compressDocImages(doc, { maxDim = 512, jpegQuality = 82 } = {}) {
  if (!doc.images.length) return doc;
  const py = `
import sys, io, json, base64
from PIL import Image
payload = json.loads(sys.stdin.read())
max_dim = payload["maxDim"]
q = payload["jpegQuality"]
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
 * Strips unused materials, textures, samplers, and images and writes a clean, valid standard glTF 2.0 `.glb`.
 */
export function saveGlbDoc(doc, outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  // 1. Prune unused materials/textures/images/samplers
  const usedMats = new Map();
  const newMaterials = [];
  for (const part of doc.parts) {
    if (!usedMats.has(part.materialIndex)) {
      usedMats.set(part.materialIndex, newMaterials.length);
      const srcMat = doc.materials[part.materialIndex] || { name: 'default' };
      newMaterials.push(JSON.parse(JSON.stringify(srcMat)));
    }
  }

  const usedTextures = new Map();
  const newTextures = [];
  const remapTexRef = (obj) => {
    if (!obj || typeof obj !== 'object') return;
    if (typeof obj.index === 'number' && obj._isTex) {
      delete obj._isTex;
    }
  };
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
  for (const tex of newTextures) {
    if (typeof tex.source === 'number') {
      if (!usedImages.has(tex.source)) {
        usedImages.set(tex.source, newImages.length);
        newImages.push(doc.images[tex.source]);
      }
      tex.source = usedImages.get(tex.source);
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

  const pushBuffer = (buf, target = undefined) => {
    const pad = (4 - (byteCursor % 4)) % 4;
    if (pad) {
      binChunks.push(Buffer.alloc(pad));
      byteCursor += pad;
    }
    const bvIdx = bufferViews.length;
    const bv = { buffer: 0, byteOffset: byteCursor, byteLength: buf.length };
    if (target) bv.target = target;
    bufferViews.push(bv);
    binChunks.push(buf);
    byteCursor += buf.length;
    return bvIdx;
  };

  const pushTyped = (typed, componentType, type, target, minMax = null) => {
    const buf = Buffer.from(typed.buffer, typed.byteOffset, typed.byteLength);
    const bvIdx = pushBuffer(buf, target);
    const acc = {
      bufferView: bvIdx,
      componentType,
      count: typed.length / TYPE_COMPS[type],
      type,
    };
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

  for (const part of doc.parts) {
    const vCount = part.positions.length / 3;
    const b = computeBounds(part.positions);
    const posAcc = pushTyped(part.positions, 5126, 'VEC3', 34962, { min: b.min, max: b.max });
    const attributes = { POSITION: posAcc };
    if (part.normals) {
      attributes.NORMAL = pushTyped(part.normals, 5126, 'VEC3', 34962);
    }
    if (part.uvs) {
      attributes.TEXCOORD_0 = pushTyped(part.uvs, 5126, 'VEC2', 34962);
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
    gltfNodes.push({ name: part.name, mesh: meshIdx });
  }

  const endPad = (4 - (byteCursor % 4)) % 4;
  if (endPad) {
    binChunks.push(Buffer.alloc(endPad));
    byteCursor += endPad;
  }
  const binBuf = Buffer.concat(binChunks);

  // Detect if KHR_texture_transform is actually used in any surviving material
  const matJsonCheck = JSON.stringify(newMaterials);
  const usesTexTransform = matJsonCheck.includes('KHR_texture_transform');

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
  if (usesTexTransform) gltf.extensionsUsed = ['KHR_texture_transform'];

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

  let tris = 0;
  for (const p of doc.parts) tris += p.indices.length / 3;
  const b = computeDocBounds(doc);
  return {
    outPath,
    kb: Math.round(out.length / 1024),
    tris,
    parts: doc.parts.length,
    images: gltfImages.length,
    bounds: b,
  };
}
