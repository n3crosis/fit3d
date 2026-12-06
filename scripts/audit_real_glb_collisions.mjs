#!/usr/bin/env node
/**
 * Tier-3 Real 3D GLB Mesh Collision, Physical Linkage, Articulation, Floor-Clearance & Camera-Occlusion Auditor
 *
 * Production-grade headless Chrome CDP (SwiftShader WebGL) auditor running against
 * built `dist/` with real `HumanBodyRig` skinned vertices + all mounted Technogym `.glb`
 * equipment meshes (including lazy-loaded plugin category modules via `collectAuditMeta(kind)`).
 *
 * Module `getAuditMeta(kind)` contract:
 *   - `groundedParts`: string[]      Part groups checked for floor clearance (Y = 0)
 *   - `floorParts`: string[]         Floor mats/platforms (`floor_surface` classification)
 *   - `gripParts`: string[]          ONLY exempts `hand.L`/`hand.R` from collision AND auto-enforces
 *                                    hand-to-grip physical linkage (`<= 30 mm`, unless `skipAutoGripLinkage: true`)
 *   - `footplateParts`: string[]     ONLY exempts `foot.L`/`foot.R` as soft `pad_contact` (never shin/knee)
 *   - `rollerParts` / `cushionMeshes`: string[]
 *                                    Soft flush `pad_contact` ONLY (`<= 16 mm` skin pen, `<= 18 mm` capsule,
 *                                    `pierced === false`) for legitimately supported limbs; never metal struts
 *   - `nonBlockingParts`: string[]   Camera-occlusion rays ONLY (never suppresses physical collisions)
 *   - `noCollisionParts`: string[]   Explicit opt-in for thin non-solid visual cords/straps/bands
 *   - `contactTargets`: Array<{
 *       body: 'hand.L'|'hand.R'|'foot.L'|'foot.R'|'knee.L'|'knee.R'|'thigh.L'|'thigh.R'|
 *             'elbow.L'|'elbow.R'|'upperArm.L'|'upperArm.R'|'forearm.L'|'forearm.R'|
 *             'chest'|'spine_03'|'pelvis'|'shin.L'|'shin.R'|'shoulder.L'|'shoulder.R'|...,
 *       targetParts: string[],       // partGroup or 'Part::mat_X' mesh keys
 *       maxDistMm?: number,          // defaults: 30 hand, 38 foot, 45 pad/roller/saddle
 *       label?: string,
 *       phases?: number[],
 *     }>
 *   - `skipAutoGripLinkage?: boolean`, `autoGripMaxDistMm?: number`, `cushionBodies?: Record<string, string[]>`
 *
 * Modes:
 *   --mode=curated            All curated `COMMERCIAL_GYM_LIBRARY` exercises (default)
 *   --mode=unique             All curated + every unique (pose-hash, equipmentKind, camera) across all 1,324
 *   --mode=full               ALL 1,324 exercises in `public/data/exercises.json`
 *   --ids=0009,0025,...       Explicit exercise ID subset
 *
 * Scaling & Options:
 *   --shards=4                Run N parallel headless Chrome CDP workers over disjoint slices
 *   --phases=0.0,0.25,0.5,0.75
 *   --batch=15                Exercises per CDP evaluate call
 *   --out=/path/report.json   Output JSON path (default: /tmp/fit3d_real_glb_audit.json)
 *   --no-fail                 Print summary and exit 0 even if findings exist
 */

import http from 'http';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { spawn } from 'child_process';
import * as THREE from 'three';
import { HumanBodyRig } from '../src/body/HumanBodyRig.js';
import { GymEquipmentManager } from '../src/equipment/GymEquipment.js';
import { getAuditMeta as getPulleysAuditMeta } from '../src/equipment/categories/pulleys.js';
import { COMMERCIAL_GYM_LIBRARY, COMMERCIAL_BY_ID } from '../src/engine/CommercialGymCatalog.js';
import { compileExerciseAnimation } from '../src/engine/ExerciseCompiler.js';
import { HalfPhysicsSolver } from '../src/physics/HalfPhysicsSolver.js';

const PULLEY_AUDIT_KINDS = [
  'cablePulldown',
  'cableRow',
  'cableFly',
  'cablePushdown',
  'cableRopePushdown',
  'cableOverheadRope',
  'cableCrunch',
  'cableAnkle',
  'cableAnkleOut',
];
const PULLEYS_AUDIT_META = Object.fromEntries(
  PULLEY_AUDIT_KINDS.map((k) => [k, typeof getPulleysAuditMeta === 'function' ? getPulleysAuditMeta(k) : null]).filter(
    ([, v]) => Boolean(v)
  )
);

const REPO_ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const CHROME_BIN = fs.existsSync('/usr/bin/google-chrome-stable')
  ? '/usr/bin/google-chrome-stable'
  : '/usr/bin/google-chrome';

const args = process.argv.slice(2);
function readArg(prefix, fallback = null) {
  const hit = args.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const MODE = (readArg('--mode=', 'curated') || 'curated').toLowerCase();
const SHARDS = Math.max(1, Math.min(8, parseInt(readArg('--shards=', '1'), 10) || 1));
const BATCH_SIZE = Math.max(1, parseInt(readArg('--batch=', '15'), 10) || 15);
const IDS_ARG = readArg('--ids=', null);
const PHASES = (readArg('--phases=', '0.0,0.25,0.5,0.75') || '0.0,0.25,0.5,0.75')
  .split(',')
  .map((s) => parseFloat(s.trim()))
  .filter((n) => !Number.isNaN(n));
const OUT_JSON = path.resolve(readArg('--out=', path.join(os.tmpdir(), 'fit3d_real_glb_audit.json')));
const NO_FAIL = args.includes('--no-fail');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.zbin': 'application/octet-stream',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
};

function startStaticServer(rootDir) {
  const requestLog = [];
  const server = http.createServer((req, res) => {
    const cleanUrl = (req.url || '/').split('?')[0];
    let relPath = decodeURIComponent(cleanUrl);
    if (relPath === '/' || relPath === '') relPath = '/index.html';
    const filePath = path.resolve(rootDir, '.' + relPath);
    if (!filePath.startsWith(path.resolve(rootDir))) {
      res.writeHead(403);
      res.end('Forbidden');
      requestLog.push({ url: cleanUrl, status: 403 });
      return;
    }
    fs.stat(filePath, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404);
        res.end('Not found');
        requestLog.push({ url: cleanUrl, status: 404 });
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Content-Length': st.size,
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(filePath).pipe(res);
      requestLog.push({ url: cleanUrl, status: 200, bytes: st.size });
    });
  });

  return new Promise((resolve, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, requestLog });
    });
  });
}

function launchChrome() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fit3d-glb-audit-'));
  const proc = spawn(
    CHROME_BIN,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--window-size=420,280',
      '--remote-debugging-port=0',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] }
  );

  return new Promise((resolve, reject) => {
    let stderrBuf = '';
    const timeout = setTimeout(() => {
      proc.kill('SIGKILL');
      reject(new Error(`Timed out waiting for Chrome DevTools endpoint. stderr:\n${stderrBuf}`));
    }, 25000);

    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString('utf8');
      const m = stderrBuf.match(/DevTools listening on (ws:\/\/127\.0\.0\.1:(\d+)\/[^\s]+)/);
      if (m) {
        clearTimeout(timeout);
        resolve({
          proc,
          browserWsUrl: m[1],
          cdpPort: Number(m[2]),
          cleanup: () => {
            try { proc.kill('SIGTERM'); } catch {}
            setTimeout(() => {
              try { proc.kill('SIGKILL'); } catch {}
              try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
            }, 350);
          },
        });
      }
    });

    proc.on('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Chrome exited prematurely with code ${code}. stderr:\n${stderrBuf}`));
    });
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', (e) => reject(new Error(`WS error: ${e.message || e}`)));
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ev.data.toString());
      if (msg.id !== undefined) {
        const p = this.pending.get(msg.id);
        if (p) {
          this.pending.delete(msg.id);
          if (msg.error) p.reject(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
          else p.resolve(msg.result);
        }
      } else if (msg.method) {
        const ls = this.listeners.get(msg.method);
        if (ls) for (const fn of ls) fn(msg.params);
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try { this.ws.close(); } catch {}
  }
}

function loadRigInNode(glbPath, musclesPath) {
  const buf = fs.readFileSync(glbPath);
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  const musclesData = JSON.parse(fs.readFileSync(musclesPath, 'utf8'));
  const nodes = gltf.nodes;
  const skin = gltf.skins[0];
  const jointSet = new Set(skin.joints);
  const objects = nodes.map((n, idx) => {
    const obj = jointSet.has(idx) ? new THREE.Bone() : new THREE.Group();
    obj.name = n.name || `node_${idx}`;
    if (n.translation) obj.position.fromArray(n.translation);
    if (n.rotation) obj.quaternion.fromArray(n.rotation);
    if (n.scale) obj.scale.fromArray(n.scale);
    return obj;
  });
  nodes.forEach((n, idx) => {
    for (const c of n.children || []) objects[idx].add(objects[c]);
  });
  const scene = new THREE.Group();
  for (const rootIdx of gltf.scenes[gltf.scene || 0].nodes) scene.add(objects[rootIdx]);
  const bones = skin.joints.map((ni) => objects[ni]);
  const mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial());
  mesh.bind(new THREE.Skeleton(bones));
  scene.add(mesh);
  return new HumanBodyRig({ scene }, musclesData);
}

/**
 * Selects target exercise list according to `--ids` or `--mode=curated|unique|full`.
 * In `--mode=unique`, deduplicates all 1,324 exercises via exact 2-phase (0.0 & 0.5)
 * skeleton pose hash + equipmentKind + camera signature (while always keeping all curated IDs).
 */
function selectTargetExercises() {
  const allRaw = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'public/data/exercises.json'), 'utf8'));
  const byId = new Map(allRaw.map((e) => [e.id, e]));
  const toItem = (ex) => {
    const cur = COMMERCIAL_BY_ID.get(ex.id);
    return {
      id: ex.id,
      title: cur?.title || ex.name,
      equipment: ex.equipment,
    };
  };

  if (IDS_ARG) {
    return IDS_ARG.split(',')
      .map((s) => s.trim())
      .filter((id) => byId.has(id))
      .map((id) => toItem(byId.get(id)));
  }

  if (MODE === 'full') {
    return allRaw.map(toItem);
  }

  if (MODE === 'unique') {
    const rig = loadRigInNode(
      path.join(REPO_ROOT, 'public/models/human_body_rigged.glb'),
      path.join(REPO_ROOT, 'public/data/muscles.json')
    );
    const dummyScene = new THREE.Scene();
    const equipment = new GymEquipmentManager(dummyScene);
    const physics = new HalfPhysicsSolver();
    dummyScene.add(rig.root);

    const hashBones = ['pelvis', 'spine_03', 'head', 'hand.L', 'hand.R', 'foot.L', 'foot.R'];
    const vTmp = new THREE.Vector3();
    const q3 = (n) => Math.round(n * 200); // 5mm quantization

    const picked = [];
    const seenSigs = new Set();
    const seenIds = new Set();

    // Order curated first so curated representatives always anchor each unique trajectory
    const ordered = [
      ...COMMERCIAL_GYM_LIBRARY.map((c) => byId.get(c.id)).filter(Boolean),
      ...allRaw.filter((e) => !COMMERCIAL_BY_ID.has(e.id)),
    ];

    for (const ex of ordered) {
      const spec = compileExerciseAnimation(ex);
      const kind = spec.equipmentKind || 'none';
      equipment.setActive(kind);

      const poseParts = [];
      for (const ph of [0.0, 0.5]) {
        rig.resetPose();
        spec.evaluate(rig, equipment, ph);
        dummyScene.updateMatrixWorld(true);
        physics.resolveAndAudit(rig, equipment, kind, { enforce: true, audit: false });
        equipment.syncDynamicProps(rig, kind);
        dummyScene.updateMatrixWorld(true);
        for (const bn of hashBones) {
          rig.getBoneWorldPosition(bn, vTmp);
          poseParts.push(q3(vTmp.x), q3(vTmp.y), q3(vTmp.z));
        }
      }
      const camStr = spec.camera
        ? [...spec.camera.pos, ...spec.camera.target].map((n) => Math.round(n * 50)).join(',')
        : '';
      const sig = `${spec.archetype}|${kind}|${camStr}|${poseParts.join(',')}`;

      const isCurated = COMMERCIAL_BY_ID.has(ex.id);
      if (isCurated || !seenSigs.has(sig)) {
        seenSigs.add(sig);
        if (!seenIds.has(ex.id)) {
          seenIds.add(ex.id);
          picked.push(toItem(ex));
        }
      }
    }
    return picked;
  }

  // Default: curated
  return COMMERCIAL_GYM_LIBRARY.map((c) => ({
    id: c.id,
    title: c.title,
    equipment: byId.get(c.id)?.equipment || c.equipmentGroup,
  }));
}

/**
 * Browser-side comprehensive real 3D GLB mesh collision, floor clearance,
 * articulation, and camera occlusion audit function.
 */
function buildBrowserAuditExpression(exercises, phases) {
  async function runInBrowser(exerciseList, phaseList, fallbackMetaByKind) {
    const S = window.__STUDIO__;
    if (!S) throw new Error('window.__STUDIO__ not initialized');

    const rig = S.rig;
    const eq = S.equipment;
    const Vec3 = eq.root.position.constructor;
    const Quat = eq.root.quaternion.constructor;
    const Mat4 = eq.root.matrixWorld.constructor;

    function clamp(v, lo, hi) {
      return v < lo ? lo : v > hi ? hi : v;
    }

    function closestPointOnTriSq(px, py, pz, ax, ay, az, bx, by, bz, cx, cy, cz, out) {
      const abx = bx - ax, aby = by - ay, abz = bz - az;
      const acx = cx - ax, acy = cy - ay, acz = cz - az;
      const apx = px - ax, apy = py - ay, apz = pz - az;

      const d1 = abx * apx + aby * apy + abz * apz;
      const d2 = acx * apx + acy * apy + acz * apz;
      if (d1 <= 0 && d2 <= 0) {
        out[0] = ax; out[1] = ay; out[2] = az;
        const dx = px - ax, dy = py - ay, dz = pz - az;
        return dx * dx + dy * dy + dz * dz;
      }

      const bpx = px - bx, bpy = py - by, bpz = pz - bz;
      const d3 = abx * bpx + aby * bpy + abz * bpz;
      const d4 = acx * bpx + acy * bpy + acz * bpz;
      if (d3 >= 0 && d4 <= d3) {
        out[0] = bx; out[1] = by; out[2] = bz;
        const dx = px - bx, dy = py - by, dz = pz - bz;
        return dx * dx + dy * dy + dz * dz;
      }

      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) {
        const v = d1 / (d1 - d3);
        const qx = ax + v * abx, qy = ay + v * aby, qz = az + v * abz;
        out[0] = qx; out[1] = qy; out[2] = qz;
        const dx = px - qx, dy = py - qy, dz = pz - qz;
        return dx * dx + dy * dy + dz * dz;
      }

      const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
      const d5 = abx * cpx + aby * cpy + abz * cpz;
      const d6 = acx * cpx + acy * cpy + acz * cpz;
      if (d6 >= 0 && d5 <= d6) {
        out[0] = cx; out[1] = cy; out[2] = cz;
        const dx = px - cx, dy = py - cy, dz = pz - cz;
        return dx * dx + dy * dy + dz * dz;
      }

      const vb = d5 * d2 - d1 * d6;
      if (vb <= 0 && d2 >= 0 && d6 <= 0) {
        const w = d2 / (d2 - d6);
        const qx = ax + w * acx, qy = ay + w * acy, qz = az + w * acz;
        out[0] = qx; out[1] = qy; out[2] = qz;
        const dx = px - qx, dy = py - qy, dz = pz - qz;
        return dx * dx + dy * dy + dz * dz;
      }

      const va = d3 * d6 - d5 * d4;
      if (va <= 0 && (d4 - d3) >= 0 && (d5 - d6) >= 0) {
        const w = (d4 - d3) / ((d4 - d3) + (d5 - d6));
        const qx = bx + w * (cx - bx), qy = by + w * (cy - by), qz = bz + w * (cz - bz);
        out[0] = qx; out[1] = qy; out[2] = qz;
        const dx = px - qx, dy = py - qy, dz = pz - qz;
        return dx * dx + dy * dy + dz * dz;
      }

      const denom = 1 / (va + vb + vc);
      const v = vb * denom;
      const w = vc * denom;
      const qx = ax + abx * v + acx * w;
      const qy = ay + aby * v + acy * w;
      const qz = az + abz * v + acz * w;
      out[0] = qx; out[1] = qy; out[2] = qz;
      const dx = px - qx, dy = py - qy, dz = pz - qz;
      return dx * dx + dy * dy + dz * dz;
    }

    function segSegDistSq(p1x, p1y, p1z, q1x, q1y, q1z, p2x, p2y, p2z, q2x, q2y, q2z, out2) {
      const d1x = q1x - p1x, d1y = q1y - p1y, d1z = q1z - p1z;
      const d2x = q2x - p2x, d2y = q2y - p2y, d2z = q2z - p2z;
      const rx = p1x - p2x, ry = p1y - p2y, rz = p1z - p2z;
      const a = d1x * d1x + d1y * d1y + d1z * d1z;
      const e = d2x * d2x + d2y * d2y + d2z * d2z;
      const f = d2x * rx + d2y * ry + d2z * rz;
      let s = 0, t = 0;
      const EPS = 1e-8;
      if (a <= EPS && e <= EPS) {
        out2[0] = p2x; out2[1] = p2y; out2[2] = p2z;
        return rx * rx + ry * ry + rz * rz;
      }
      if (a <= EPS) {
        t = clamp(f / e, 0, 1);
      } else {
        const c = d1x * rx + d1y * ry + d1z * rz;
        if (e <= EPS) {
          s = clamp(-c / a, 0, 1);
        } else {
          const b = d1x * d2x + d1y * d2y + d1z * d2z;
          const denom = a * e - b * b;
          s = denom !== 0 ? clamp((b * f - c * e) / denom, 0, 1) : 0;
          t = (b * s + f) / e;
          if (t < 0) { t = 0; s = clamp(-c / a, 0, 1); }
          else if (t > 1) { t = 1; s = clamp((b - c) / a, 0, 1); }
        }
      }
      const c1x = p1x + d1x * s, c1y = p1y + d1y * s, c1z = p1z + d1z * s;
      const c2x = p2x + d2x * t, c2y = p2y + d2y * t, c2z = p2z + d2z * t;
      out2[0] = c2x; out2[1] = c2y; out2[2] = c2z;
      const dx = c1x - c2x, dy = c1y - c2y, dz = c1z - c2z;
      return dx * dx + dy * dy + dz * dz;
    }

    function rayTriIntersect(ox, oy, oz, dx, dy, dz, ax, ay, az, bx, by, bz, cx, cy, cz) {
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az;
      const e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const px = dy * e2z - dz * e2y;
      const py = dz * e2x - dx * e2z;
      const pz = dx * e2y - dy * e2x;
      const det = e1x * px + e1y * py + e1z * pz;
      if (det > -1e-8 && det < 1e-8) return -1;
      const invDet = 1 / det;
      const tx = ox - ax, ty = oy - ay, tz = oz - az;
      const u = (tx * px + ty * py + tz * pz) * invDet;
      if (u < -1e-5 || u > 1 + 1e-5) return -1;
      const qx = ty * e1z - tz * e1y;
      const qy = tz * e1x - tx * e1z;
      const qz = tx * e1y - ty * e1x;
      const v = (dx * qx + dy * qy + dz * qz) * invDet;
      if (v < -1e-5 || u + v > 1 + 1e-5) return -1;
      const t = (e2x * qx + e2y * qy + e2z * qz) * invDet;
      return t >= 0 ? t : -1;
    }

    const _tmpHit = [0, 0, 0];
    function segTriDistSq(p0x, p0y, p0z, p1x, p1y, p1z, ax, ay, az, bx, by, bz, cx, cy, cz, outTri) {
      let bestSq = closestPointOnTriSq(p0x, p0y, p0z, ax, ay, az, bx, by, bz, cx, cy, cz, outTri);
      let dSq = closestPointOnTriSq(p1x, p1y, p1z, ax, ay, az, bx, by, bz, cx, cy, cz, _tmpHit);
      if (dSq < bestSq) { bestSq = dSq; outTri[0] = _tmpHit[0]; outTri[1] = _tmpHit[1]; outTri[2] = _tmpHit[2]; }

      const dx = p1x - p0x, dy = p1y - p0y, dz = p1z - p0z;
      const segLen = Math.hypot(dx, dy, dz);
      if (segLen > 1e-6) {
        const invL = 1 / segLen;
        const tHit = rayTriIntersect(p0x, p0y, p0z, dx * invL, dy * invL, dz * invL, ax, ay, az, bx, by, bz, cx, cy, cz);
        if (tHit >= 0 && tHit <= segLen) {
          outTri[0] = p0x + dx * (tHit * invL);
          outTri[1] = p0y + dy * (tHit * invL);
          outTri[2] = p0z + dz * (tHit * invL);
          return 0;
        }
      }

      dSq = segSegDistSq(p0x, p0y, p0z, p1x, p1y, p1z, ax, ay, az, bx, by, bz, _tmpHit);
      if (dSq < bestSq) { bestSq = dSq; outTri[0] = _tmpHit[0]; outTri[1] = _tmpHit[1]; outTri[2] = _tmpHit[2]; }
      dSq = segSegDistSq(p0x, p0y, p0z, p1x, p1y, p1z, bx, by, bz, cx, cy, cz, _tmpHit);
      if (dSq < bestSq) { bestSq = dSq; outTri[0] = _tmpHit[0]; outTri[1] = _tmpHit[1]; outTri[2] = _tmpHit[2]; }
      dSq = segSegDistSq(p0x, p0y, p0z, p1x, p1y, p1z, cx, cy, cz, ax, ay, az, _tmpHit);
      if (dSq < bestSq) { bestSq = dSq; outTri[0] = _tmpHit[0]; outTri[1] = _tmpHit[1]; outTri[2] = _tmpHit[2]; }
      return bestSq;
    }

    // Persistent page-level cache across batches (massive speedup for full 1,324 audits!)
    if (!window.__GLB_AUDIT_CACHE__) {
      const geom = rig.skinnedMesh?.geometry;
      const skel = rig.skinnedMesh?.skeleton;
      const posAttr = geom?.getAttribute('position');
      const idxAttr = geom?.getAttribute('skinIndex');
      const wtAttr = geom?.getAttribute('skinWeight');
      const bones = skel?.bones || [];
      const regionOfBone = bones.map((b) => {
        const n = b.name.toLowerCase();
        if (n.includes('head')) return 'head';
        if (n.includes('neck')) return 'neck';
        if (n.includes('spine_03') || n.includes('spine03') || n.includes('clavicle')) return 'chest';
        if (n.includes('spine_02') || n.includes('spine02') || n.includes('spine_01') || n.includes('spine01')) return 'midTorso';
        if (n.includes('pelvis')) return 'pelvis';
        if (n.includes('upperarm') && n.endsWith('l')) return 'upperArmL';
        if (n.includes('upperarm') && n.endsWith('r')) return 'upperArmR';
        if (n.includes('forearm') && n.endsWith('l')) return 'forearmL';
        if (n.includes('forearm') && n.endsWith('r')) return 'forearmR';
        if ((n.includes('hand') || n.includes('thumb') || n.includes('index') || n.includes('middle') || n.includes('ring') || n.includes('pinky')) && n.endsWith('l')) return 'handL';
        if ((n.includes('hand') || n.includes('thumb') || n.includes('index') || n.includes('middle') || n.includes('ring') || n.includes('pinky')) && n.endsWith('r')) return 'handR';
        if (n.includes('thigh') && n.endsWith('l')) return 'thighL';
        if (n.includes('thigh') && n.endsWith('r')) return 'thighR';
        if (n.includes('shin') && n.endsWith('l')) return 'shinL';
        if (n.includes('shin') && n.endsWith('r')) return 'shinR';
        if ((n.includes('foot') || n.includes('toes')) && n.endsWith('l')) return 'footL';
        if ((n.includes('foot') || n.includes('toes')) && n.endsWith('r')) return 'footR';
        return 'other';
      });
      const cellMap = new Map();
      if (posAttr && idxAttr && wtAttr) {
        const cellSz = 0.025;
        for (let i = 0; i < posAttr.count; i++) {
          const j0 = idxAttr.getX(i), j1 = idxAttr.getY(i), j2 = idxAttr.getZ(i), j3 = idxAttr.getW(i);
          const w0 = wtAttr.getX(i), w1 = wtAttr.getY(i), w2 = wtAttr.getZ(i), w3 = wtAttr.getW(i);
          let domJ = j0, domW = w0;
          if (w1 > domW) { domJ = j1; domW = w1; }
          if (w2 > domW) { domJ = j2; domW = w2; }
          if (w3 > domW) { domJ = j3; domW = w3; }
          const reg = regionOfBone[domJ] || 'other';
          const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
          const k = `${reg}|${Math.round(x / cellSz)},${Math.round(y / cellSz)},${Math.round(z / cellSz)}`;
          if (!cellMap.has(k)) {
            cellMap.set(k, { reg, x, y, z, j0, j1, j2, j3, w0, w1, w2, w3, wx: 0, wy: 0, wz: 0 });
          }
        }
      }
      const probes = Array.from(cellMap.values());
      const byRegion = {};
      for (const p of probes) {
        if (!byRegion[p.reg]) byRegion[p.reg] = [];
        byRegion[p.reg].push(p);
      }
      window.__GLB_AUDIT_CACHE__ = {
        skinProbeData: { probes, byRegion },
        boneMats: bones.map(() => new Mat4()),
        geomLocalTrisCache: new WeakMap(),
      };
    }

    const { skinProbeData, boneMats, geomLocalTrisCache } = window.__GLB_AUDIT_CACHE__;

    function updateSkinProbesWorld() {
      const skel = rig.skinnedMesh?.skeleton;
      if (!skel) return;
      const bones = skel.bones;
      const invs = skel.boneInverses;
      for (let i = 0; i < bones.length; i++) {
        boneMats[i].multiplyMatrices(bones[i].matrixWorld, invs[i]);
      }
      const probes = skinProbeData.probes;
      for (let i = 0; i < probes.length; i++) {
        const p = probes[i];
        let wx = 0, wy = 0, wz = 0;
        if (p.w0 > 0) { const e = boneMats[p.j0].elements; wx += (e[0]*p.x + e[4]*p.y + e[8]*p.z + e[12]) * p.w0; wy += (e[1]*p.x + e[5]*p.y + e[9]*p.z + e[13]) * p.w0; wz += (e[2]*p.x + e[6]*p.y + e[10]*p.z + e[14]) * p.w0; }
        if (p.w1 > 0) { const e = boneMats[p.j1].elements; wx += (e[0]*p.x + e[4]*p.y + e[8]*p.z + e[12]) * p.w1; wy += (e[1]*p.x + e[5]*p.y + e[9]*p.z + e[13]) * p.w1; wz += (e[2]*p.x + e[6]*p.y + e[10]*p.z + e[14]) * p.w1; }
        if (p.w2 > 0) { const e = boneMats[p.j2].elements; wx += (e[0]*p.x + e[4]*p.y + e[8]*p.z + e[12]) * p.w2; wy += (e[1]*p.x + e[5]*p.y + e[9]*p.z + e[13]) * p.w2; wz += (e[2]*p.x + e[6]*p.y + e[10]*p.z + e[14]) * p.w2; }
        if (p.w3 > 0) { const e = boneMats[p.j3].elements; wx += (e[0]*p.x + e[4]*p.y + e[8]*p.z + e[12]) * p.w3; wy += (e[1]*p.x + e[5]*p.y + e[9]*p.z + e[13]) * p.w3; wz += (e[2]*p.x + e[6]*p.y + e[10]*p.z + e[14]) * p.w3; }
        p.wx = wx; p.wy = wy; p.wz = wz;
      }
    }

    function buildBodyCapsulesLive() {
      const gp = (name) => rig.getBoneWorldPosition(name, new Vec3());
      const pelvis = gp('pelvis');
      const spine1 = gp('spine_01'), spine2 = gp('spine_02'), spine3 = gp('spine_03');
      const neck = gp('neck'), head = gp('head');
      const headBone = rig.bones.get('head');
      const headUp = new Vec3(0, 1, 0);
      if (headBone) {
        const hq = new Quat();
        headBone.getWorldQuaternion(hq);
        headUp.applyQuaternion(hq).normalize();
      }
      const headCenter = head.clone().addScaledVector(headUp, 0.062);
      const uL = gp('upperarm.L'), fL = gp('forearm.L'), hL = gp('hand.L');
      const uR = gp('upperarm.R'), fR = gp('forearm.R'), hR = gp('hand.R');
      const gL = rig.getGripWorldPosition('L', new Vec3());
      const gR = rig.getGripWorldPosition('R', new Vec3());
      const thL = gp('thigh.L'), shL = gp('shin.L'), ftL = gp('foot.L'), toL = gp('toes.L');
      const thR = gp('thigh.R'), shR = gp('shin.R'), ftR = gp('foot.R'), toR = gp('toes.R');
      const inset = (a, b, fA = 0.12, fB = 0.12) => ({ a: a.clone().lerp(b, fA), b: b.clone().lerp(a, fB) });
      return {
        head: { key: 'head', name: 'head', a: headCenter.clone(), b: headCenter.clone().addScaledVector(headUp, 0.015), r: 0.092 },
        neck: { key: 'neck', name: 'neck', a: neck.clone(), b: head.clone(), r: 0.058 },
        chest: { key: 'chest', name: 'chest', a: spine2.clone().lerp(spine3, 0.35), b: spine3.clone().lerp(neck, 0.45), r: 0.118 },
        midTorso: { key: 'midTorso', name: 'midTorso', a: spine1.clone(), b: spine2.clone(), r: 0.108 },
        pelvis: { key: 'pelvis', name: 'pelvis', a: pelvis.clone().lerp(thL, 0.35), b: pelvis.clone().lerp(thR, 0.35), r: 0.102 },
        upperArmL: { key: 'upperArmL', name: 'upperArm.L', ...inset(uL, fL, 0.18, 0.12), r: 0.048 },
        upperArmR: { key: 'upperArmR', name: 'upperArm.R', ...inset(uR, fR, 0.18, 0.12), r: 0.048 },
        forearmL: { key: 'forearmL', name: 'forearm.L', ...inset(fL, hL, 0.14, 0.10), r: 0.038 },
        forearmR: { key: 'forearmR', name: 'forearm.R', ...inset(fR, hR, 0.14, 0.10), r: 0.038 },
        handL: { key: 'handL', name: 'hand.L', a: hL.clone(), b: gL.clone(), r: 0.034 },
        handR: { key: 'handR', name: 'hand.R', a: hR.clone(), b: gR.clone(), r: 0.034 },
        thighL: { key: 'thighL', name: 'thigh.L', ...inset(thL, shL, 0.16, 0.12), r: 0.068 },
        thighR: { key: 'thighR', name: 'thigh.R', ...inset(thR, shR, 0.16, 0.12), r: 0.068 },
        shinL: { key: 'shinL', name: 'shin.L', ...inset(shL, ftL, 0.12, 0.14), r: 0.046 },
        shinR: { key: 'shinR', name: 'shin.R', ...inset(shR, ftR, 0.12, 0.14), r: 0.046 },
        kneeL: { key: 'kneeL', name: 'knee.L', a: shL.clone(), b: shL.clone(), r: 0.056 },
        kneeR: { key: 'kneeR', name: 'knee.R', a: shR.clone(), b: shR.clone(), r: 0.056 },
        footL: { key: 'footL', name: 'foot.L', a: ftL.clone(), b: toL.clone(), r: 0.036 },
        footR: { key: 'footR', name: 'foot.R', a: ftR.clone(), b: toR.clone(), r: 0.036 },
      };
    }

    function getLocalTris(geom) {
      let cached = geomLocalTrisCache.get(geom);
      if (cached) return cached;
      const pos = geom.getAttribute('position');
      if (!pos) return null;
      const idx = geom.getIndex();
      const triCount = idx ? Math.floor(idx.count / 3) : Math.floor(pos.count / 3);
      const tris = new Float32Array(triCount * 9);
      for (let t = 0; t < triCount; t++) {
        const i0 = idx ? idx.getX(t * 3) : t * 3;
        const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
        const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
        const o = t * 9;
        tris[o] = pos.getX(i0); tris[o + 1] = pos.getY(i0); tris[o + 2] = pos.getZ(i0);
        tris[o + 3] = pos.getX(i1); tris[o + 4] = pos.getY(i1); tris[o + 5] = pos.getZ(i1);
        tris[o + 6] = pos.getX(i2); tris[o + 7] = pos.getY(i2); tris[o + 8] = pos.getZ(i2);
      }
      cached = { tris, triCount };
      geomLocalTrisCache.set(geom, cached);
      return cached;
    }

    function getSemanticPartName(mesh) {
      const chain = [];
      let cur = mesh;
      while (cur && cur !== eq.root) {
        if (cur.name && cur.name !== 'Scene' && !/^node_\d+/.test(cur.name) && !/^mat_\d+/.test(cur.name)) {
          chain.push(cur.name);
        }
        cur = cur.parent;
      }
      return {
        partGroup: chain[0] || mesh.name || 'UnnamedMesh',
        topGroup: chain[chain.length - 1] || chain[0] || 'Unnamed',
        chain,
      };
    }

    function collectVisibleEquipmentMeshes() {
      eq.root.updateMatrixWorld(true);
      const meshes = [];
      function walk(obj) {
        if (!obj.visible) return;
        if (obj.isMesh && obj.geometry) {
          const lt = getLocalTris(obj.geometry);
          if (lt && lt.triCount > 0) {
            const e = obj.matrixWorld.elements;
            const src = lt.tris;
            const n = lt.triCount;
            const worldTris = new Float32Array(n * 9);
            const triBounds = new Float32Array(n * 6);
            let minX = Infinity, minY = Infinity, minZ = Infinity;
            let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
            for (let t = 0; t < n; t++) {
              const o = t * 9;
              let tMinX = Infinity, tMinY = Infinity, tMinZ = Infinity;
              let tMaxX = -Infinity, tMaxY = -Infinity, tMaxZ = -Infinity;
              for (let k = 0; k < 3; k++) {
                const j = o + k * 3;
                const lx = src[j], ly = src[j + 1], lz = src[j + 2];
                const wx = e[0]*lx + e[4]*ly + e[8]*lz + e[12];
                const wy = e[1]*lx + e[5]*ly + e[9]*lz + e[13];
                const wz = e[2]*lx + e[6]*ly + e[10]*lz + e[14];
                worldTris[j] = wx; worldTris[j + 1] = wy; worldTris[j + 2] = wz;
                if (wx < tMinX) tMinX = wx; if (wx > tMaxX) tMaxX = wx;
                if (wy < tMinY) tMinY = wy; if (wy > tMaxY) tMaxY = wy;
                if (wz < tMinZ) tMinZ = wz; if (wz > tMaxZ) tMaxZ = wz;
              }
              const bi = t * 6;
              triBounds[bi] = tMinX; triBounds[bi + 1] = tMinY; triBounds[bi + 2] = tMinZ;
              triBounds[bi + 3] = tMaxX; triBounds[bi + 4] = tMaxY; triBounds[bi + 5] = tMaxZ;
              if (tMinX < minX) minX = tMinX; if (tMaxX > maxX) maxX = tMaxX;
              if (tMinY < minY) minY = tMinY; if (tMaxY > maxY) maxY = tMaxY;
              if (tMinZ < minZ) minZ = tMinZ; if (tMaxZ > maxZ) maxZ = tMaxZ;
            }
            const { partGroup, topGroup, chain } = getSemanticPartName(obj);
            meshes.push({
              meshName: obj.name || 'mesh',
              partGroup,
              topGroup,
              chain,
              triCount: n,
              worldTris,
              triBounds,
              aabb: [minX, minY, minZ, maxX, maxY, maxZ],
            });
          }
        }
        for (const ch of obj.children) walk(ch);
      }
      walk(eq.root);
      return meshes;
    }

    const LEGACY_CUSHION_SET = new Set([
      'TechnogymPureFlatBench::node_5',
      'TechnogymAdjustableInclineBench::node_0',
      'TechnogymPureDeclineBench::mat_0',
      'TechnogymPureDeclineBench::mat_6',
      'TechnogymOlympicFlatBench::mat_8',
      'TechnogymOlympicInclineBench::mat_7',
      'TechnogymOlympicDeclineBench::mat_7',
      'LegExtensionFrame::mat_8',
      'LegExtensionArm::mat_8',
      'LegCurlFrame::mat_9',
      'LegCurlArm::mat_9',
      'LegPressFrame::mat_7',
      'TechnogymSelectionRowMachine::mat_1',
      'TechnogymLatPulldownMachine::mat_6',
    ]);

    const LEGACY_GROUNDED_PARTS = new Set([
      'TechnogymDipStation',
      'TechnogymPullUpRig',
      'TechnogymPureFlatBench',
      'TechnogymAdjustableInclineBench',
      'TechnogymPureDeclineBench',
      'TechnogymOlympicFlatBench',
      'TechnogymOlympicInclineBench',
      'TechnogymOlympicDeclineBench',
      'TechnogymSquatRack',
      'TechnogymLatPulldownMachine',
      'LegExtensionFrame',
      'LegCurlFrame',
      'LegPressFrame',
      'CableTowerFrame',
      'DualPulleyFrame',
      'TechnogymSelectionRowMachine',
    ]);

    function isThinDynamicConnector(m, modNonBlocking) {
      if (modNonBlocking && (modNonBlocking.has(m.partGroup) || modNonBlocking.has(`${m.partGroup}::${m.meshName}`))) {
        return true;
      }
      if (
        m.partGroup === 'LatPulldownLiveCable' ||
        m.partGroup === 'CableTowerFeedCable' ||
        m.partGroup === 'TechnogymTricepsRope' ||
        m.partGroup === 'TechnogymCableBarSystem' ||
        m.partGroup === 'TechnogymAnkleCuff' ||
        m.partGroup === 'CableDHandle.L' ||
        m.partGroup === 'CableDHandle.R'
      ) return true;
      if (m.topGroup === 'TechnogymDualPulleySystem' && m.partGroup === 'TechnogymDualPulleySystem') return true;
      return false;
    }

    const ARM_PAD_CUSHION_KINDS = new Set([
      'armCurlMachine',
      'armExtensionMachine',
      'pulloverMachine',
      'lateralRaiseMachine',
      'rotaryTorsoMachine',
      'preacherBenchBarbell',
      'preacherBenchDumbbells',
      'preacherBenchEzBar',
      'preacherBenchCable',
      'utilityBenchDumbbells',
      'utilityBenchBarbell',
      'utilityBenchEzBar',
      'utilityBenchOnly',
      'smithBenchFlat',
      'smithBenchIncline',
      'smithBenchDecline',
      'stabilityBall',
      'stabilityBallDumbbells',
      'stabilityBallEzBar',
      'bosuBall',
      'bosuBallDumbbells',
      'foamRoller',
      'weightPlateMat',
    ]);

    function normalizeBodyKey(bodyName) {
      if (!bodyName) return '';
      const s = String(bodyName).trim();
      const map = {
        handL: 'hand.L',
        handR: 'hand.R',
        footL: 'foot.L',
        footR: 'foot.R',
        toesL: 'toes.L',
        toesR: 'toes.R',
        ankleL: 'ankle.L',
        ankleR: 'ankle.R',
        kneeL: 'knee.L',
        kneeR: 'knee.R',
        thighL: 'thigh.L',
        thighR: 'thigh.R',
        shinL: 'shin.L',
        shinR: 'shin.R',
        elbowL: 'elbow.L',
        elbowR: 'elbow.R',
        upperArmL: 'upperArm.L',
        upperArmR: 'upperArm.R',
        'upperarm.L': 'upperArm.L',
        'upperarm.R': 'upperArm.R',
        forearmL: 'forearm.L',
        forearmR: 'forearm.R',
        shoulderL: 'shoulder.L',
        shoulderR: 'shoulder.R',
        'clavicle.L': 'shoulder.L',
        'clavicle.R': 'shoulder.R',
      };
      return map[s] || s;
    }

    function bodyNameToCapKeys(bodyName) {
      const b = normalizeBodyKey(bodyName);
      switch (b) {
        case 'hand.L': return ['handL'];
        case 'hand.R': return ['handR'];
        case 'foot.L':
        case 'toes.L':
        case 'ankle.L': return ['footL'];
        case 'foot.R':
        case 'toes.R':
        case 'ankle.R': return ['footR'];
        case 'knee.L': return ['kneeL'];
        case 'knee.R': return ['kneeR'];
        case 'thigh.L': return ['thighL'];
        case 'thigh.R': return ['thighR'];
        case 'shin.L': return ['shinL'];
        case 'shin.R': return ['shinR'];
        case 'elbow.L': return ['forearmL', 'upperArmL'];
        case 'elbow.R': return ['forearmR', 'upperArmR'];
        case 'upperArm.L': return ['upperArmL'];
        case 'upperArm.R': return ['upperArmR'];
        case 'forearm.L': return ['forearmL'];
        case 'forearm.R': return ['forearmR'];
        case 'shoulder.L': return ['chest', 'upperArmL'];
        case 'shoulder.R': return ['chest', 'upperArmR'];
        case 'chest':
        case 'spine_03':
        case 'back':
        case 'upperBack': return ['chest', 'midTorso'];
        case 'midTorso':
        case 'spine_02':
        case 'spine_01': return ['midTorso'];
        case 'pelvis':
        case 'hips':
        case 'glutes': return ['pelvis'];
        case 'head': return ['head'];
        case 'neck': return ['neck'];
        default: return [];
      }
    }

    function matchesTargetSpec(m, targetStr) {
      if (!targetStr) return false;
      if (targetStr.includes('::')) {
        if (`${m.partGroup}::${m.meshName}` === targetStr) return true;
        for (let i = 0; i < m.chain.length; i++) {
          if (`${m.chain[i]}::${m.meshName}` === targetStr) return true;
        }
        return false;
      }
      return m.partGroup === targetStr || m.meshName === targetStr || m.chain.includes(targetStr);
    }

    function isBarePartAllowedForPad(part, partMeshCount) {
      // Bare partGroup names in cushionMeshes/rollerParts are ONLY permitted for pure single/prop
      // cushions (e.g. FP_StabilityBall, FP_BosuBall, FP_FoamRoller, RowerSeat). Multi-mesh
      // machine frames/arms/sleds MUST declare exact `Part::mat_X` mesh keys so metal frame
      // struts are NEVER accidentally exempted!
      if (partMeshCount <= 1) return true;
      if (partMeshCount <= 3 && !/(Frame|Arm|Sled|Rack|Tower|Station)/i.test(part)) return true;
      return false;
    }

    function classifyContact(capKey, m, hitPos, kind, exId, modSets, partMeshCount = 1) {
      const isHand = capKey === 'handL' || capKey === 'handR';
      const isFoot = capKey === 'footL' || capKey === 'footR';
      const part = m.partGroup;
      const meshKey = `${part}::${m.meshName}`;
      const [hx, hy, hz] = hitPos;

      // Module-declared audit metadata (Wave 1+ self-contained equipment categories!)
      if (modSets) {
        if (modSets.floorParts.has(part)) return 'floor_surface';

        // Explicit non-solid visual cords (separate from camera-only nonBlockingParts!)
        if (modSets.noCollisionParts.has(part) || modSets.noCollisionParts.has(meshKey)) return 'ignore';

        // gripParts ONLY exempts hand.L / hand.R — NEVER forearm, upperArm, chest, head, thigh, shin!
        if (isHand && (modSets.gripParts.has(part) || modSets.gripParts.has(meshKey))) return 'ignore';
        if (isHand && modSets.gripZones.length > 0) {
          for (const z of modSets.gripZones) {
            if (z.part && z.part !== part) continue;
            if (z.center && typeof z.radius === 'number') {
              if (Math.hypot(hx - z.center[0], hy - z.center[1], hz - z.center[2]) <= z.radius) return 'ignore';
            } else if (z.min && z.max) {
              if (hx >= z.min[0] && hx <= z.max[0] && hy >= z.min[1] && hy <= z.max[1] && hz >= z.min[2] && hz <= z.max[2]) return 'ignore';
            }
          }
        }

        // footplateParts ONLY exempts foot.L / foot.R — NEVER shin or knee!
        if (isFoot && (modSets.footplateParts.has(part) || modSets.footplateParts.has(meshKey))) return 'pad_contact';

        const explicitBodiesForMesh = modSets.contactBodiesByTarget.get(meshKey) || modSets.contactBodiesByTarget.get(part) || null;
        const isExplicitContactBody = Boolean(explicitBodiesForMesh && explicitBodiesForMesh.has(capKey));

        // rollerParts: soft flush contact ONLY for supported leg/roller limbs (or explicit contactTargets),
        // NEVER for metal frame struts or unintended upper-body limbs!
        const matchesRoller =
          modSets.rollerParts.has(meshKey) ||
          (modSets.rollerParts.has(part) && isBarePartAllowedForPad(part, partMeshCount));
        if (matchesRoller) {
          const isRollerLimb =
            capKey === 'shinL' || capKey === 'shinR' ||
            capKey === 'footL' || capKey === 'footR' ||
            capKey === 'thighL' || capKey === 'thighR' ||
            capKey === 'kneeL' || capKey === 'kneeR' ||
            isExplicitContactBody;
          if (isRollerLimb) return 'pad_contact';
        }

        // cushionMeshes: soft flush contact ONLY for limbs legitimately supported by that pad,
        // NEVER for metal frame struts!
        const matchesCushion =
          modSets.cushionMeshes.has(meshKey) ||
          (modSets.cushionMeshes.has(part) && isBarePartAllowedForPad(part, partMeshCount));
        if (matchesCushion) {
          const customAllowed = modSets.cushionBodies.get(meshKey) || modSets.cushionBodies.get(part) || null;
          if (customAllowed) {
            if (customAllowed.has(capKey) || isExplicitContactBody) return 'pad_contact';
          } else {
            const isCoreSupportLimb =
              capKey === 'pelvis' || capKey === 'midTorso' || capKey === 'chest' ||
              capKey === 'head' || capKey === 'neck' ||
              capKey === 'thighL' || capKey === 'thighR' ||
              capKey === 'kneeL' || capKey === 'kneeR';
            const isPureProp = part.startsWith('FP_');
            const isArmSupportLimb =
              (capKey === 'upperArmL' || capKey === 'upperArmR' || capKey === 'forearmL' || capKey === 'forearmR') &&
              (ARM_PAD_CUSHION_KINDS.has(kind) || isPureProp || isExplicitContactBody);
            const isOtherExplicit =
              isExplicitContactBody || (isPureProp && (isHand || isFoot || capKey === 'shinL' || capKey === 'shinR'));
            if (isCoreSupportLimb || isArmSupportLimb || isOtherExplicit) {
              return 'pad_contact';
            }
          }
        }
        // NOTE: modSets.nonBlockingParts is intentionally NOT checked here — it ONLY exempts camera occlusion rays!
      }

      // Legacy classification rules (preserved 100% intact for existing 5 categories)
      if (part === 'TechnogymFloorMat' || part === 'TechnogymDeadliftPlatform') return 'floor_surface';
      if (isHand) {
        if (
          part === 'TechnogymOlympicBarbellShaft' ||
          part === 'TechnogymLatPulldownBar' ||
          part === 'TechnogymCableBarSystem' ||
          part === 'TechnogymTricepsRope' ||
          part === 'CableDHandle.L' ||
          part === 'CableDHandle.R'
        ) return 'ignore';
        if (part === 'Dumbbell.L' || part === 'Dumbbell.R') {
          const sameSide = (capKey === 'handL' && part === 'Dumbbell.L') || (capKey === 'handR' && part === 'Dumbbell.R');
          if (sameSide && m.meshName === 'mat_7') return 'ignore';
          if (sameSide) return 'pad_contact';
        }
        if (part === 'Kettlebell.Center' || part === 'Kettlebell.L' || part === 'Kettlebell.R') {
          const sameSide =
            part === 'Kettlebell.Center' ||
            (capKey === 'handL' && part === 'Kettlebell.L') ||
            (capKey === 'handR' && part === 'Kettlebell.R');
          if (sameSide && m.meshName === 'mat_7') return 'ignore';
        }
        if (part === 'TechnogymDipStation') {
          if (Math.abs(Math.abs(hx) - 0.30) < 0.08 && Math.abs(hy - 1.08) < 0.08 && hz > -0.25 && hz < 0.25) return 'ignore';
        }
        if (part === 'TechnogymPullUpRig') {
          if (hy > 2.10 && hy < 2.26 && hz > 0.06 && hz < 0.28) return 'ignore';
        }
        if (
          (part === 'LegPressFrame' && m.meshName === 'mat_0') ||
          (part === 'LegExtensionFrame' && m.meshName === 'mat_4')
        ) return 'ignore';
        if (part === 'LegExtensionFrame' || part === 'LegCurlFrame' || part === 'LegPressFrame') return 'pad_contact';
      }
      if (part === 'TechnogymAnkleCuff' && (capKey === 'shinR' || capKey === 'footR')) return 'ignore';
      if ((m.partGroup === 'LatPulldownLiveCable' || (m.topGroup === 'TechnogymDualPulleySystem' && m.partGroup === 'TechnogymDualPulleySystem')) && isHand) return 'ignore';
      if (part === 'TechnogymTricepsRope' && (capKey === 'forearmL' || capKey === 'forearmR')) return 'pad_contact';

      if (LEGACY_CUSHION_SET.has(meshKey)) {
        if (part.includes('Bench') || part === 'LegExtensionFrame' || part === 'LegCurlFrame' || part === 'LegPressFrame' || part === 'TechnogymSelectionRowMachine') {
          if (capKey === 'pelvis' || capKey === 'midTorso' || capKey === 'chest' || capKey === 'head' || capKey === 'neck' || capKey === 'thighL' || capKey === 'thighR') return 'pad_contact';
          if ((part === 'TechnogymPureDeclineBench' || part === 'TechnogymOlympicDeclineBench') &&
              (capKey === 'shinL' || capKey === 'shinR' || capKey === 'kneeL' || capKey === 'kneeR' || capKey === 'footL' || capKey === 'footR')) return 'pad_contact';
        }
        if ((part === 'LegExtensionArm' || part === 'LegCurlArm') &&
            (capKey === 'shinL' || capKey === 'shinR' || capKey === 'footL' || capKey === 'footR')) return 'pad_contact';
        if (part === 'TechnogymLatPulldownMachine' && (capKey === 'pelvis' || capKey === 'thighL' || capKey === 'thighR')) return 'pad_contact';
      }
      if (part === 'LegPressSled' && isFoot) return 'pad_contact';
      if (part === 'TechnogymSelectionRowMachine' && isFoot && hz > 0.65 && hy < 0.60) return 'pad_contact';
      if (part === 'TechnogymOlympicBarbellShaft') {
        if ((kind === 'squatRack' || exId === '0042') && (capKey === 'chest' || capKey === 'upperArmL' || capKey === 'upperArmR')) return 'pad_contact';
        if (kind === 'floorMatBarbell' && (capKey === 'pelvis' || capKey === 'thighL' || capKey === 'thighR')) return 'pad_contact';
      }

      return 'collision';
    }

    function getSkinProbesForCapsule(cap) {
      const direct = skinProbeData.byRegion[cap.key];
      if (direct && direct.length > 0) return direct;
      if (cap.key === 'kneeL' || cap.key === 'kneeR') {
        const side = cap.key === 'kneeL' ? 'L' : 'R';
        const srcA = skinProbeData.byRegion[`thigh${side}`] || [];
        const srcB = skinProbeData.byRegion[`shin${side}`] || [];
        const out = [];
        const kx = cap.a.x, ky = cap.a.y, kz = cap.a.z;
        const maxR2 = 0.11 * 0.11;
        for (let i = 0; i < srcA.length; i++) {
          const p = srcA[i];
          const dx = p.wx - kx, dy = p.wy - ky, dz = p.wz - kz;
          if (dx * dx + dy * dy + dz * dz <= maxR2) out.push(p);
        }
        for (let i = 0; i < srcB.length; i++) {
          const p = srcB[i];
          const dx = p.wx - kx, dy = p.wy - ky, dz = p.wz - kz;
          if (dx * dx + dy * dy + dz * dz <= maxR2) out.push(p);
        }
        return out;
      }
      return null;
    }

    function measureSkinPenetrationMm(cap, eqMeshesForPart) {
      const regProbes = getSkinProbesForCapsule(cap);
      if (!regProbes || regProbes.length === 0) return { maxSkinPenMm: 0, clippedVerts: 0 };
      const ax = cap.a.x, ay = cap.a.y, az = cap.a.z;
      const abx = cap.b.x - ax, aby = cap.b.y - ay, abz = cap.b.z - az;
      const abLenSq = abx * abx + aby * aby + abz * abz;
      let maxSkinPenM = 0, clippedVerts = 0;

      for (let pi = 0; pi < regProbes.length; pi++) {
        const p = regProbes[pi];
        const vx = p.wx, vy = p.wy, vz = p.wz;
        const u = abLenSq > 1e-8 ? clamp(((vx - ax) * abx + (vy - ay) * aby + (vz - az) * abz) / abLenSq, 0, 1) : 0;
        const cx = ax + abx * u, cy = ay + aby * u, cz = az + abz * u;
        const dx = vx - cx, dy = vy - cy, dz = vz - cz;
        const rayLen = Math.hypot(dx, dy, dz);
        if (rayLen < 0.01) continue;
        const invL = 1 / rayLen;
        const rdx = dx * invL, rdy = dy * invL, rdz = dz * invL;
        const rMinX = Math.min(cx, vx), rMaxX = Math.max(cx, vx);
        const rMinY = Math.min(cy, vy), rMaxY = Math.max(cy, vy);
        const rMinZ = Math.min(cz, vz), rMaxZ = Math.max(cz, vz);
        let earliestT = Infinity;
        for (let mi = 0; mi < eqMeshesForPart.length; mi++) {
          const m = eqMeshesForPart[mi];
          const b = m.aabb;
          if (rMaxX < b[0] || rMinX > b[3] || rMaxY < b[1] || rMinY > b[4] || rMaxZ < b[2] || rMinZ > b[5]) continue;
          const wt = m.worldTris, tb = m.triBounds, n = m.triCount;
          for (let ti = 0; ti < n; ti++) {
            const bi = ti * 6;
            if (rMaxX < tb[bi] || rMinX > tb[bi + 3] || rMaxY < tb[bi + 1] || rMinY > tb[bi + 4] || rMaxZ < tb[bi + 2] || rMinZ > tb[bi + 5]) continue;
            const o = ti * 9;
            const t = rayTriIntersect(cx, cy, cz, rdx, rdy, rdz, wt[o], wt[o+1], wt[o+2], wt[o+3], wt[o+4], wt[o+5], wt[o+6], wt[o+7], wt[o+8]);
            if (t >= 0 && t < rayLen && t < earliestT) earliestT = t;
          }
        }
        if (earliestT < rayLen) {
          clippedVerts++;
          const pen = rayLen - earliestT;
          if (pen > maxSkinPenM) maxSkinPenM = pen;
        }
      }
      return { maxSkinPenMm: Math.round(maxSkinPenM * 1000), clippedVerts };
    }

    function aabbPointDistSq(px, py, pz, minX, minY, minZ, maxX, maxY, maxZ) {
      const dx = px < minX ? minX - px : px > maxX ? px - maxX : 0;
      const dy = py < minY ? minY - py : py > maxY ? py - maxY : 0;
      const dz = pz < minZ ? minZ - pz : pz > maxZ ? pz - maxZ : 0;
      return dx * dx + dy * dy + dz * dz;
    }

    function aabbSegLowerBoundSq(ax, ay, az, bx, by, bz, minX, minY, minZ, maxX, maxY, maxZ) {
      const sMinX = ax < bx ? ax : bx, sMaxX = ax > bx ? ax : bx;
      const sMinY = ay < by ? ay : by, sMaxY = ay > by ? ay : by;
      const sMinZ = az < bz ? az : bz, sMaxZ = az > bz ? az : bz;
      const dx = sMaxX < minX ? minX - sMaxX : sMinX > maxX ? sMinX - maxX : 0;
      const dy = sMaxY < minY ? minY - sMaxY : sMinY > maxY ? sMinY - maxY : 0;
      const dz = sMaxZ < minZ ? minZ - sMaxZ : sMinZ > maxZ ? sMinZ - maxZ : 0;
      return dx * dx + dy * dy + dz * dz;
    }

    function resolveLinkageBodySpec(rawBody, bodyCaps) {
      const body = normalizeBodyKey(rawBody);
      const gp = (boneName) => rig.getBoneWorldPosition(boneName, new Vec3());

      if (body === 'hand.L' || body === 'hand.R') {
        const side = body === 'hand.L' ? 'L' : 'R';
        const p = rig.getGripWorldPosition(side, new Vec3());
        return { body, mode: 'point', a: p, b: p, r: 0, skinProbes: null, defaultMaxDistMm: 30 };
      }
      if (body === 'foot.L' || body === 'foot.R') {
        const side = body === 'foot.L' ? 'L' : 'R';
        const cap = bodyCaps[`foot${side}`];
        return {
          body, mode: 'capsule', a: cap.a, b: cap.b, r: 0.022,
          skinProbes: skinProbeData.byRegion[`foot${side}`] || null,
          defaultMaxDistMm: 38,
        };
      }
      if (body === 'toes.L' || body === 'toes.R') {
        const p = gp(body);
        return { body, mode: 'point', a: p, b: p, r: 0.020, skinProbes: null, defaultMaxDistMm: 38 };
      }
      if (body === 'ankle.L' || body === 'ankle.R') {
        const p = gp(body === 'ankle.L' ? 'foot.L' : 'foot.R');
        return { body, mode: 'point', a: p, b: p, r: 0.042, skinProbes: null, defaultMaxDistMm: 38 };
      }
      if (body === 'knee.L' || body === 'knee.R') {
        const cap = bodyCaps[body === 'knee.L' ? 'kneeL' : 'kneeR'];
        return { body, mode: 'point', a: cap.a, b: cap.a, r: 0.054, skinProbes: null, defaultMaxDistMm: 45 };
      }
      if (body === 'elbow.L' || body === 'elbow.R') {
        const p = gp(body === 'elbow.L' ? 'forearm.L' : 'forearm.R');
        return { body, mode: 'point', a: p, b: p, r: 0.040, skinProbes: null, defaultMaxDistMm: 45 };
      }
      if (body === 'shoulder.L' || body === 'shoulder.R') {
        const side = body === 'shoulder.L' ? 'L' : 'R';
        const a = gp(`clavicle.${side}`);
        const b = gp(`upperarm.${side}`);
        const mx = (a.x + b.x) * 0.5, my = (a.y + b.y) * 0.5, mz = (a.z + b.z) * 0.5;
        const chestProbes = skinProbeData.byRegion.chest || [];
        const near = [];
        for (let i = 0; i < chestProbes.length; i++) {
          const p = chestProbes[i];
          const dx = p.wx - mx, dy = p.wy - my, dz = p.wz - mz;
          if (dx * dx + dy * dy + dz * dz <= 0.16 * 0.16) near.push(p);
        }
        return { body, mode: 'capsule', a, b, r: 0.058, skinProbes: near.length ? near : null, defaultMaxDistMm: 45 };
      }
      const capMap = {
        'thigh.L': 'thighL', 'thigh.R': 'thighR',
        'shin.L': 'shinL', 'shin.R': 'shinR',
        'upperArm.L': 'upperArmL', 'upperArm.R': 'upperArmR',
        'forearm.L': 'forearmL', 'forearm.R': 'forearmR',
        chest: 'chest', spine_03: 'chest', back: 'chest', upperBack: 'chest',
        midTorso: 'midTorso', spine_02: 'midTorso', spine_01: 'midTorso',
        pelvis: 'pelvis', hips: 'pelvis', glutes: 'pelvis',
        head: 'head', neck: 'neck',
      };
      const capKey = capMap[body];
      if (capKey && bodyCaps[capKey]) {
        const cap = bodyCaps[capKey];
        return {
          body, mode: 'capsule', a: cap.a, b: cap.b, r: cap.r,
          skinProbes: skinProbeData.byRegion[capKey] || null,
          defaultMaxDistMm: 45,
        };
      }
      if (rig.bones.has(rawBody)) {
        const p = gp(rawBody);
        return { body, mode: 'point', a: p, b: p, r: 0.040, skinProbes: null, defaultMaxDistMm: 45 };
      }
      return null;
    }

    function measureLinkageSurfaceDist(bodySpec, targetMeshes) {
      const ax = bodySpec.a.x, ay = bodySpec.a.y, az = bodySpec.a.z;
      const bx = bodySpec.b.x, by = bodySpec.b.y, bz = bodySpec.b.z;
      const midX = (ax + bx) * 0.5, midY = (ay + by) * 0.5, midZ = (az + bz) * 0.5;
      const tmpPt = [0, 0, 0];

      // 1. Check if live socket/capsule center lies directly inside any target mesh
      for (let mi = 0; mi < targetMeshes.length; mi++) {
        const m = targetMeshes[mi];
        if (isPointInsideMesh(midX, midY, midZ, m)) {
          return {
            distM: 0,
            bodyPos: [Number(midX.toFixed(3)), Number(midY.toFixed(3)), Number(midZ.toFixed(3))],
            closestMeshPos: [Number(midX.toFixed(3)), Number(midY.toFixed(3)), Number(midZ.toFixed(3))],
            closestMesh: `${m.partGroup}::${m.meshName}`,
          };
        }
      }

      // 2. Exact closest real triangle to live bone/socket/capsule segment
      let bestCenterDistSq = Infinity;
      let bestTriX = 0, bestTriY = 0, bestTriZ = 0;
      let bestMeshLabel = null;
      const isPoint = bodySpec.mode === 'point';

      for (let mi = 0; mi < targetMeshes.length; mi++) {
        const m = targetMeshes[mi];
        const b = m.aabb;
        const meshLB = isPoint
          ? aabbPointDistSq(ax, ay, az, b[0], b[1], b[2], b[3], b[4], b[5])
          : aabbSegLowerBoundSq(ax, ay, az, bx, by, bz, b[0], b[1], b[2], b[3], b[4], b[5]);
        if (meshLB >= bestCenterDistSq) continue;

        const wt = m.worldTris, tb = m.triBounds, n = m.triCount;
        for (let ti = 0; ti < n; ti++) {
          const bi = ti * 6;
          const triLB = isPoint
            ? aabbPointDistSq(ax, ay, az, tb[bi], tb[bi + 1], tb[bi + 2], tb[bi + 3], tb[bi + 4], tb[bi + 5])
            : aabbSegLowerBoundSq(ax, ay, az, bx, by, bz, tb[bi], tb[bi + 1], tb[bi + 2], tb[bi + 3], tb[bi + 4], tb[bi + 5]);
          if (triLB >= bestCenterDistSq) continue;

          const o = ti * 9;
          const dSq = isPoint
            ? closestPointOnTriSq(ax, ay, az, wt[o], wt[o + 1], wt[o + 2], wt[o + 3], wt[o + 4], wt[o + 5], wt[o + 6], wt[o + 7], wt[o + 8], tmpPt)
            : segTriDistSq(ax, ay, az, bx, by, bz, wt[o], wt[o + 1], wt[o + 2], wt[o + 3], wt[o + 4], wt[o + 5], wt[o + 6], wt[o + 7], wt[o + 8], tmpPt);
          if (dSq < bestCenterDistSq) {
            bestCenterDistSq = dSq;
            bestTriX = tmpPt[0]; bestTriY = tmpPt[1]; bestTriZ = tmpPt[2];
            bestMeshLabel = `${m.partGroup}::${m.meshName}`;
            if (dSq === 0) break;
          }
        }
        if (bestCenterDistSq === 0) break;
      }

      let bestSurfDistM = bestCenterDistSq < Infinity ? Math.max(0, Math.sqrt(bestCenterDistSq) - bodySpec.r) : Infinity;
      let bestBodyPos = [midX, midY, midZ];
      let bestMeshPos = bestCenterDistSq < Infinity ? [bestTriX, bestTriY, bestTriZ] : null;

      // 3. Refine against real posed skin surface probes for asymmetric regions (chest front/back,
      // pelvis/glutes, heel+forefoot sole, thighs, shins, arms) — never used for palm grip sockets!
      const probes = bodySpec.skinProbes;
      if (probes && probes.length > 0 && bestSurfDistM > 0) {
        let bestSkinSq = bestSurfDistM * bestSurfDistM;
        for (let pi = 0; pi < probes.length; pi++) {
          const p = probes[pi];
          const px = p.wx, py = p.wy, pz = p.wz;
          for (let mi = 0; mi < targetMeshes.length; mi++) {
            const m = targetMeshes[mi];
            const b = m.aabb;
            if (aabbPointDistSq(px, py, pz, b[0], b[1], b[2], b[3], b[4], b[5]) >= bestSkinSq) continue;
            const wt = m.worldTris, tb = m.triBounds, n = m.triCount;
            for (let ti = 0; ti < n; ti++) {
              const bi = ti * 6;
              if (aabbPointDistSq(px, py, pz, tb[bi], tb[bi + 1], tb[bi + 2], tb[bi + 3], tb[bi + 4], tb[bi + 5]) >= bestSkinSq) continue;
              const o = ti * 9;
              const dSq = closestPointOnTriSq(px, py, pz, wt[o], wt[o + 1], wt[o + 2], wt[o + 3], wt[o + 4], wt[o + 5], wt[o + 6], wt[o + 7], wt[o + 8], tmpPt);
              if (dSq < bestSkinSq) {
                bestSkinSq = dSq;
                bestSurfDistM = Math.sqrt(dSq);
                bestBodyPos = [px, py, pz];
                bestMeshPos = [tmpPt[0], tmpPt[1], tmpPt[2]];
                bestMeshLabel = `${m.partGroup}::${m.meshName}`;
                if (dSq === 0) break;
              }
            }
            if (bestSkinSq === 0) break;
          }
          if (bestSkinSq === 0) break;
        }
      }

      return {
        distM: bestSurfDistM,
        bodyPos: bestBodyPos.map((v) => Number(v.toFixed(3))),
        closestMeshPos: bestMeshPos ? bestMeshPos.map((v) => Number(v.toFixed(3))) : null,
        closestMesh: bestMeshLabel,
      };
    }

    function splitPairedGripParts(gripPartList) {
      const set = new Set(gripPartList);
      const left = [];
      const right = [];
      for (const item of gripPartList) {
        const sep = item.indexOf('::');
        const base = sep >= 0 ? item.slice(0, sep) : item;
        const suffix = sep >= 0 ? item.slice(sep) : '';
        if (base.endsWith('L') && set.has(`${base.slice(0, -1)}R${suffix}`)) {
          left.push(item);
        } else if (base.endsWith('R') && set.has(`${base.slice(0, -1)}L${suffix}`)) {
          right.push(item);
        } else if (base.endsWith('.L') && set.has(`${base.slice(0, -2)}.R${suffix}`)) {
          left.push(item);
        } else if (base.endsWith('.R') && set.has(`${base.slice(0, -2)}.L${suffix}`)) {
          right.push(item);
        }
      }
      if (left.length > 0 && right.length > 0) {
        return { left, right };
      }
      return { left: gripPartList, right: gripPartList };
    }

    function auditBarbellVsStaticFrames(barbellObj, staticMeshes) {
      if (!barbellObj || !barbellObj.visible || staticMeshes.length === 0) return [];
      barbellObj.updateMatrixWorld(true);
      const invMat = barbellObj.matrixWorld.clone().invert();
      const ie = invMat.elements;
      const eFwd = barbellObj.matrixWorld.elements;
      const toLocal = (wx, wy, wz) => [ie[0]*wx + ie[4]*wy + ie[8]*wz + ie[12], ie[1]*wx + ie[5]*wy + ie[9]*wz + ie[13], ie[2]*wx + ie[6]*wy + ie[10]*wz + ie[14]];
      const toWorld = (lx, ly, lz) => [eFwd[0]*lx + eFwd[4]*ly + eFwd[8]*lz + eFwd[12], eFwd[1]*lx + eFwd[5]*ly + eFwd[9]*lz + eFwd[13], eFwd[2]*lx + eFwd[6]*ly + eFwd[10]*lz + eFwd[14]];
      const byPart = new Map();
      for (const m of staticMeshes) {
        if (!byPart.has(m.partGroup)) byPart.set(m.partGroup, []);
        byPart.get(m.partGroup).push(m);
      }
      const results = [];
      const outTri = [0, 0, 0];
      for (const [partGroup, meshes] of byPart.entries()) {
        let bestShaftPen = 0, bestShaftHit = null, bestShaftMesh = null;
        let bestPlatePen = 0, bestPlateHit = null, bestPlateMesh = null;
        for (const m of meshes) {
          const wt = m.worldTris, n = m.triCount;
          for (let ti = 0; ti < n; ti++) {
            const o = ti * 9;
            const [ax, ay, az] = toLocal(wt[o], wt[o+1], wt[o+2]);
            const [bx, by, bz] = toLocal(wt[o+3], wt[o+4], wt[o+5]);
            const [cx, cy, cz] = toLocal(wt[o+6], wt[o+7], wt[o+8]);
            const tMinX = Math.min(ax, bx, cx), tMaxX = Math.max(ax, bx, cx);
            const tMinY = Math.min(ay, by, cy), tMaxY = Math.max(ay, by, cy);
            const tMinZ = Math.min(az, bz, cz), tMaxZ = Math.max(az, bz, cz);
            if (tMaxX < -1.14 || tMinX > 1.14 || tMaxY < -0.25 || tMinY > 0.25 || tMaxZ < -0.25 || tMinZ > 0.25) continue;
            if (tMaxY > -0.04 && tMinY < 0.04 && tMaxZ > -0.04 && tMinZ < 0.04) {
              const d = Math.sqrt(segTriDistSq(-1.10, 0, 0, 1.10, 0, 0, ax, ay, az, bx, by, bz, cx, cy, cz, outTri));
              const rBar = Math.abs(outTri[0]) > 0.665 ? 0.025 : 0.0145;
              const pen = rBar - d;
              if (pen > bestShaftPen) { bestShaftPen = pen; bestShaftHit = toWorld(outTri[0], outTri[1], outTri[2]); bestShaftMesh = m.meshName; }
            }
            const hitsPosX = tMaxX >= 0.702 && tMinX <= 0.782;
            const hitsNegX = tMaxX >= -0.782 && tMinX <= -0.702;
            if (hitsPosX || hitsNegX) {
              const pMinX = hitsPosX ? 0.707 : -0.777;
              const pMaxX = hitsPosX ? 0.777 : -0.707;
              segTriDistSq(pMinX, 0, 0, pMaxX, 0, 0, ax, ay, az, bx, by, bz, cx, cy, cz, outTri);
              if (outTri[0] >= pMinX - 0.002 && outTri[0] <= pMaxX + 0.002) {
                const pen = 0.220 - Math.hypot(outTri[1], outTri[2]);
                if (pen > bestPlatePen) { bestPlatePen = pen; bestPlateHit = toWorld(outTri[0], outTri[1], outTri[2]); bestPlateMesh = m.meshName; }
              }
            }
          }
        }
        if (bestShaftPen > 0.005) {
          results.push({ bodyPart: 'barbellShaft', eqPart: partGroup, hitMesh: bestShaftMesh, penetrationMm: Math.round(bestShaftPen * 1000), skinPenMm: Math.round(bestShaftPen * 1000), pierced: bestShaftPen >= 0.014, hitPos: bestShaftHit.map((v) => Number(v.toFixed(3))), category: 'barbell_vs_frame' });
        }
        if (bestPlatePen > 0.005) {
          results.push({ bodyPart: 'barbellPlates', eqPart: partGroup, hitMesh: bestPlateMesh, penetrationMm: Math.round(bestPlatePen * 1000), skinPenMm: Math.round(bestPlatePen * 1000), pierced: bestPlatePen >= 0.020, hitPos: bestPlateHit.map((v) => Number(v.toFixed(3))), category: 'barbell_vs_frame' });
        }
      }
      return results;
    }

    function checkCameraOcclusion(camPosArr, targetBoneName, visibleMeshes, modNonBlocking) {
      const targetPos = rig.getBoneWorldPosition(targetBoneName, new Vec3());
      const ox = camPosArr[0], oy = camPosArr[1], oz = camPosArr[2];
      const vx = targetPos.x - ox, vy = targetPos.y - oy, vz = targetPos.z - oz;
      const dist = Math.hypot(vx, vy, vz);
      if (dist < 0.05) return null;
      const dx = vx / dist, dy = vy / dist, dz = vz / dist;
      const maxT = dist - 0.14;
      const rMinX = Math.min(ox, targetPos.x), rMaxX = Math.max(ox, targetPos.x);
      const rMinY = Math.min(oy, targetPos.y), rMaxY = Math.max(oy, targetPos.y);
      const rMinZ = Math.min(oz, targetPos.z), rMaxZ = Math.max(oz, targetPos.z);
      let closestStructural = null, closestAny = null;

      for (const m of visibleMeshes) {
        if (m.partGroup === 'TechnogymFloorMat' || m.partGroup === 'TechnogymDeadliftPlatform') continue;
        const b = m.aabb;
        if (rMaxX < b[0] || rMinX > b[3] || rMaxY < b[1] || rMinY > b[4] || rMaxZ < b[2] || rMinZ > b[5]) continue;
        const wt = m.worldTris, tb = m.triBounds, n = m.triCount;
        let meshMinT = Infinity;
        for (let ti = 0; ti < n; ti++) {
          const bi = ti * 6;
          if (rMaxX < tb[bi] || rMinX > tb[bi + 3] || rMaxY < tb[bi + 1] || rMinY > tb[bi + 4] || rMaxZ < tb[bi + 2] || rMinZ > tb[bi + 5]) continue;
          const o = ti * 9;
          const t = rayTriIntersect(ox, oy, oz, dx, dy, dz, wt[o], wt[o+1], wt[o+2], wt[o+3], wt[o+4], wt[o+5], wt[o+6], wt[o+7], wt[o+8]);
          if (t > 0.02 && t < maxT && t < meshMinT) meshMinT = t;
        }
        if (meshMinT < Infinity) {
          const rec = {
            partGroup: m.partGroup,
            meshName: m.meshName,
            hitDistM: Number(meshMinT.toFixed(3)),
            targetDistM: Number(dist.toFixed(3)),
            isThinProp:
              isThinDynamicConnector(m, modNonBlocking) ||
              m.partGroup === 'TechnogymOlympicBarbellShaft' ||
              m.partGroup === 'TechnogymLatPulldownBar' ||
              m.partGroup === 'FP_EzBar' ||
              m.partGroup === 'FP_WeightPlate' ||
              m.partGroup === 'FP_MedicineBall' ||
              m.partGroup === 'CS_EzBar' ||
              m.partGroup.startsWith('Dumbbell.') ||
              m.partGroup.startsWith('Kettlebell.'),
          };
          if (!closestAny || meshMinT < closestAny.hitDistM) closestAny = rec;
          if (!rec.isThinProp && (!closestStructural || meshMinT < closestStructural.hitDistM)) closestStructural = rec;
        }
      }
      return { structural: closestStructural, any: closestAny };
    }

    function isPointInsideMesh(px, py, pz, m) {
      const b = m.aabb;
      if (px < b[0] || px > b[3] || py < b[1] || py > b[4] || pz < b[2] || pz > b[5]) return false;
      const wt = m.worldTris, tb = m.triBounds, n = m.triCount;
      let hitsX = 0, hitsY = 0;
      for (let ti = 0; ti < n; ti++) {
        const bi = ti * 6, o = ti * 9;
        if (tb[bi + 3] >= px && py >= tb[bi + 1] && py <= tb[bi + 4] && pz >= tb[bi + 2] && pz <= tb[bi + 5]) {
          if (rayTriIntersect(px, py, pz, 1, 0, 0, wt[o], wt[o+1], wt[o+2], wt[o+3], wt[o+4], wt[o+5], wt[o+6], wt[o+7], wt[o+8]) > 1e-4) hitsX++;
        }
        if (tb[bi + 4] >= py && px >= tb[bi] && px <= tb[bi + 3] && pz >= tb[bi + 2] && pz <= tb[bi + 5]) {
          if (rayTriIntersect(px, py, pz, 0, 1, 0, wt[o], wt[o+1], wt[o+2], wt[o+3], wt[o+4], wt[o+5], wt[o+6], wt[o+7], wt[o+8]) > 1e-4) hitsY++;
        }
      }
      return (hitsX % 2 === 1) && (hitsY % 2 === 1);
    }

    const emptyEquipmentErrors = [];
    const floorIssues = [];
    const collisionFindings = [];
    const linkageFindings = [];
    const anchorResidualFindings = [];
    const seatHoverFindings = [];
    const syncLagFindings = [];
    const padContactNotes = [];
    const cameraOcclusions = [];
    const articulationErrors = [];
    const articulationData = {};
    const tmpTriPt = [0, 0, 0];

    const NON_SEAT_HOVER_KINDS = new Set([
      'none', 'floorMat', 'floorMatWide', 'floorMatBarbell',
      'assistedPullupMachine', 'assistedDipMachine', 'tbarRowMachine',
      'romanChair', 'ghdBench', 'standingCalfMachine', 'rearKickMachine',
      'leverageDeadliftMachine', 'hackSquatMachine', 'bosuBall', 'bosuBallDumbbells',
      'foamRoller', 'plyoBox', 'plyoBoxDumbbells', 'abWheel', 'dipTower', 'pullupRig',
      'squatRack', 'deadliftPlatform', 'freeBarbell', 'dumbbells', 'kettlebellSingle', 'kettlebellDouble',
      'cableFly', 'cablePushdown', 'cableRopePushdown', 'cableOverheadRope', 'cableCrunch', 'cableAnkle', 'cableAnkleOut',
    ]);
    const INCREMENTAL_SYNC_KINDS = new Set([
      'stepmillMachine', 'treadmillMachine', 'stationaryBike', 'upperBodyErg', 'abCrunchMachine',
    ]);

    for (const ex of exerciseList) {
      const exId = ex.id;
      let exKind = 'none';
      const phaseTransforms = [];
      let movingTrack = [];

      for (let pi = 0; pi < phaseList.length; pi++) {
        const phase = phaseList[pi];
        if (pi === 0) {
          if (typeof S.selectExerciseByIdAsync === 'function') {
            await S.selectExerciseByIdAsync(exId, phase);
          } else {
            S.selectExerciseById(exId, phase);
            await eq.whenReady(eq.activeKind);
          }
        } else {
          S.setPhase(phase);
        }
        eq.root.updateMatrixWorld(true);
        rig.root.updateMatrixWorld(true);

        exKind = eq.activeKind;
        const spec = S.state.activeExerciseSpec;
        const modMeta =
          (eq.collectAuditMeta ? eq.collectAuditMeta(exKind) : null) ||
          (fallbackMetaByKind ? fallbackMetaByKind[exKind] : null) ||
          null;
        let modSets = null;
        if (modMeta) {
          const contactTargets = Array.isArray(modMeta.contactTargets) ? modMeta.contactTargets : [];
          const contactBodiesByTarget = new Map();
          for (const ct of contactTargets) {
            if (!ct || !ct.body) continue;
            const tList = Array.isArray(ct.targetParts) ? ct.targetParts : ct.targetParts ? [ct.targetParts] : [];
            const capKeys = bodyNameToCapKeys(ct.body);
            for (const t of tList) {
              if (!contactBodiesByTarget.has(t)) contactBodiesByTarget.set(t, new Set());
              const s = contactBodiesByTarget.get(t);
              for (const ck of capKeys) s.add(ck);
            }
          }
          const cushionBodies = new Map();
          if (modMeta.cushionBodies && typeof modMeta.cushionBodies === 'object') {
            for (const [k, bodies] of Object.entries(modMeta.cushionBodies)) {
              const s = new Set();
              for (const b of Array.isArray(bodies) ? bodies : [bodies]) {
                for (const ck of bodyNameToCapKeys(b)) s.add(ck);
              }
              cushionBodies.set(k, s);
            }
          }
          modSets = {
            groundedParts: new Set(modMeta.groundedParts || []),
            floorParts: new Set(modMeta.floorParts || []),
            cushionMeshes: new Set(modMeta.cushionMeshes || []),
            cushionBodies,
            gripParts: new Set(modMeta.gripParts || []),
            gripZones: Array.isArray(modMeta.gripZones) ? modMeta.gripZones : [],
            footplateParts: new Set(modMeta.footplateParts || []),
            rollerParts: new Set([...(modMeta.rollerParts || []), ...(modMeta.anklePadParts || [])]),
            nonBlockingParts: new Set(modMeta.nonBlockingParts || []),
            noCollisionParts: new Set(modMeta.noCollisionParts || []),
            contactTargets,
            contactBodiesByTarget,
            skipAutoGripLinkage: Boolean(modMeta.skipAutoGripLinkage),
            autoGripMaxDistMm: typeof modMeta.autoGripMaxDistMm === 'number' ? modMeta.autoGripMaxDistMm : 30,
          };
        }

        if (pi === 0 && modMeta?.movingParts?.length) {
          movingTrack = modMeta.movingParts
            .filter((mp) => mp && typeof mp === 'object' && mp.ref)
            .map((mp) => ({
              name: mp.name,
              ref: mp.ref,
              expectedAxis: mp.expectedAxis || 'pos',
              minDelta: mp.minDelta ?? 0.01,
              initPos: null,
              initQuat: null,
              maxPosDelta: 0,
              maxRotDelta: 0,
              hasNaN: false,
            }));
        }

        const visibleMeshes = collectVisibleEquipmentMeshes();
        const totalTris = visibleMeshes.reduce((acc, m) => acc + m.triCount, 0);

        if (exKind !== 'none' && (visibleMeshes.length === 0 || totalTris === 0)) {
          emptyEquipmentErrors.push({ id: exId, title: ex.title, phase, kind: exKind });
        }

        const meshesByPart = new Map();
        for (const m of visibleMeshes) {
          if (!meshesByPart.has(m.partGroup)) meshesByPart.set(m.partGroup, []);
          meshesByPart.get(m.partGroup).push(m);
        }

        // Floor clearance check (legacy + module groundedParts)
        for (const [partGroup, pMeshes] of meshesByPart.entries()) {
          let minY = Infinity, maxY = -Infinity;
          for (const m of pMeshes) {
            if (m.aabb[1] < minY) minY = m.aabb[1];
            if (m.aabb[4] > maxY) maxY = m.aabb[4];
          }
          const isModGrounded = Boolean(modSets?.groundedParts.has(partGroup));
          const isLegacyGrounded = LEGACY_GROUNDED_PARTS.has(partGroup);
          if (isLegacyGrounded || isModGrounded) {
            const tol = isModGrounded ? 0.015 : 0.005;
            if (minY < -tol || minY > tol) {
              floorIssues.push({
                id: exId, title: ex.title, phase, kind: exKind, partGroup,
                issue: minY < -tol ? 'sinks_below_floor' : 'floats_above_floor',
                minYMm: Math.round(minY * 1000), maxYMm: Math.round(maxY * 1000),
              });
            }
          } else if (partGroup === 'TechnogymFloorMat' || partGroup === 'TechnogymDeadliftPlatform' || modSets?.floorParts.has(partGroup)) {
            if (maxY > 0.005) {
              floorIssues.push({
                id: exId, title: ex.title, phase, kind: exKind, partGroup,
                issue: 'mat_or_platform_above_floor',
                minYMm: Math.round(minY * 1000), maxYMm: Math.round(maxY * 1000),
              });
            }
          } else if (partGroup === 'TechnogymUrethanePlates') {
            if (minY < -0.002) {
              floorIssues.push({
                id: exId, title: ex.title, phase, kind: exKind, partGroup,
                issue: 'barbell_plates_below_floor',
                minYMm: Math.round(minY * 1000), maxYMm: Math.round(maxY * 1000),
              });
            }
          }
        }

        // Track module moving parts across phases
        const tf = { phase, kind: exKind };
        for (const mt of movingTrack) {
          if (!mt.ref) continue;
          const wp = mt.ref.getWorldPosition(new Vec3());
          const wq = mt.ref.getWorldQuaternion(new Quat());
          if (Number.isNaN(wp.x) || Number.isNaN(wp.y) || Number.isNaN(wp.z) || Number.isNaN(wq.w)) {
            mt.hasNaN = true;
          } else if (!mt.initPos) {
            mt.initPos = wp.clone();
            mt.initQuat = wq.clone();
          } else {
            mt.maxPosDelta = Math.max(mt.maxPosDelta, wp.distanceTo(mt.initPos));
            mt.maxRotDelta = Math.max(mt.maxRotDelta, wq.angleTo(mt.initQuat));
          }
          tf[mt.name] = [Number(wp.x.toFixed(3)), Number(wp.y.toFixed(3)), Number(wp.z.toFixed(3))];
        }
        phaseTransforms.push(tf);

        // Real 3D Body-vs-Equipment Triangle Penetration Audit
        const bodyCaps = buildBodyCapsulesLive();
        updateSkinProbesWorld();

        for (const [partGroup, pMeshes] of meshesByPart.entries()) {
          let pMinX = Infinity, pMinY = Infinity, pMinZ = Infinity;
          let pMaxX = -Infinity, pMaxY = -Infinity, pMaxZ = -Infinity;
          for (const m of pMeshes) {
            if (m.aabb[0] < pMinX) pMinX = m.aabb[0];
            if (m.aabb[1] < pMinY) pMinY = m.aabb[1];
            if (m.aabb[2] < pMinZ) pMinZ = m.aabb[2];
            if (m.aabb[3] > pMaxX) pMaxX = m.aabb[3];
            if (m.aabb[4] > pMaxY) pMaxY = m.aabb[4];
            if (m.aabb[5] > pMaxZ) pMaxZ = m.aabb[5];
          }
          const partMeshCount = pMeshes.length;

          for (const cap of Object.values(bodyCaps)) {
            const margin = 0.02;
            const cMinX = Math.min(cap.a.x, cap.b.x) - cap.r - margin;
            const cMaxX = Math.max(cap.a.x, cap.b.x) + cap.r + margin;
            const cMinY = Math.min(cap.a.y, cap.b.y) - cap.r - margin;
            const cMaxY = Math.max(cap.a.y, cap.b.y) + cap.r + margin;
            const cMinZ = Math.min(cap.a.z, cap.b.z) - cap.r - margin;
            const cMaxZ = Math.max(cap.a.z, cap.b.z) + cap.r + margin;
            if (cMaxX < pMinX || cMinX > pMaxX || cMaxY < pMinY || cMinY > pMaxY || cMaxZ < pMinZ || cMinZ > pMaxZ) continue;

            let bestCollision = null;
            let bestPad = null;
            const midX = (cap.a.x + cap.b.x) * 0.5;
            const midY = (cap.a.y + cap.b.y) * 0.5;
            const midZ = (cap.a.z + cap.b.z) * 0.5;

            for (const m of pMeshes) {
              const b = m.aabb;
              if (cMaxX < b[0] || cMinX > b[3] || cMaxY < b[1] || cMinY > b[4] || cMaxZ < b[2] || cMinZ > b[5]) continue;
              const wt = m.worldTris, tb = m.triBounds, n = m.triCount;
              const searchRSq = (cap.r + margin) * (cap.r + margin);
              let meshBestDistSq = searchRSq;
              let meshHitX = 0, meshHitY = 0, meshHitZ = 0;
              let hitAny = false;

              for (let ti = 0; ti < n; ti++) {
                const bi = ti * 6;
                if (cMaxX < tb[bi] || cMinX > tb[bi + 3] || cMaxY < tb[bi + 1] || cMinY > tb[bi + 4] || cMaxZ < tb[bi + 2] || cMinZ > tb[bi + 5]) continue;
                const o = ti * 9;
                const dSq = segTriDistSq(cap.a.x, cap.a.y, cap.a.z, cap.b.x, cap.b.y, cap.b.z, wt[o], wt[o+1], wt[o+2], wt[o+3], wt[o+4], wt[o+5], wt[o+6], wt[o+7], wt[o+8], tmpTriPt);
                if (dSq < meshBestDistSq) {
                  meshBestDistSq = dSq;
                  meshHitX = tmpTriPt[0]; meshHitY = tmpTriPt[1]; meshHitZ = tmpTriPt[2];
                  hitAny = true;
                  if (dSq === 0) break;
                }
              }

              let insideSolid = false;
              if (!hitAny || meshBestDistSq > cap.r * cap.r) {
                insideSolid = isPointInsideMesh(midX, midY, midZ, m);
              }
              if (!hitAny && !insideSolid) continue;

              const hitPos = insideSolid ? [midX, midY, midZ] : [meshHitX, meshHitY, meshHitZ];
              const cls = classifyContact(cap.key, m, hitPos, exKind, exId, modSets, partMeshCount);
              if (cls === 'ignore') continue;

              const distM = insideSolid ? -0.05 : Math.sqrt(meshBestDistSq);
              const penM = cap.r - distM;
              if (penM <= 0.005) continue;

              if (cls === 'floor_surface') {
                const capLowY = Math.min(cap.a.y, cap.b.y) - (cap.key.startsWith('foot') ? 0.018 : cap.r * 0.78);
                if (capLowY < -0.008) {
                  const floorPenMm = Math.round(-capLowY * 1000);
                  if (!bestCollision || floorPenMm > bestCollision.penetrationMm) {
                    bestCollision = { penetrationMm: floorPenMm, pierced: capLowY < -0.020, hitMesh: m.meshName, hitPos: hitPos.map((v) => Number(v.toFixed(3))), category: 'floor_sink' };
                  }
                }
                continue;
              }

              const rec = {
                penetrationMm: Math.round(penM * 1000),
                pierced: insideSolid || meshBestDistSq < 1e-8,
                hitMesh: m.meshName,
                hitPos: hitPos.map((v) => Number(v.toFixed(3))),
                category: insideSolid ? 'inside_solid' : cls,
              };
              if (cls === 'pad_contact') {
                if (!bestPad || rec.penetrationMm > bestPad.penetrationMm) bestPad = rec;
              } else {
                if (!bestCollision || rec.penetrationMm > bestCollision.penetrationMm) bestCollision = rec;
              }
            }

            if (bestCollision && (bestCollision.penetrationMm >= 8 || bestCollision.pierced)) {
              const skin = measureSkinPenetrationMm(cap, pMeshes.filter((m) => m.meshName === bestCollision.hitMesh));
              collisionFindings.push({
                id: exId, title: ex.title, phase, kind: exKind, bodyPart: cap.name, eqPart: partGroup,
                hitMesh: bestCollision.hitMesh, penetrationMm: bestCollision.penetrationMm,
                skinPenMm: skin.maxSkinPenMm, clippedVerts: skin.clippedVerts, pierced: bestCollision.pierced,
                hitPos: bestCollision.hitPos, category: bestCollision.category,
              });
            }

            if (bestPad && (bestPad.penetrationMm >= 8 || bestPad.pierced)) {
              const padMeshes = pMeshes.filter((m) => m.meshName === bestPad.hitMesh);
              const skin = measureSkinPenetrationMm(cap, padMeshes);
              const hasSkinProbes = Boolean(getSkinProbesForCapsule(cap)?.length);
              const isTorsoCap = cap.key === 'chest' || cap.key === 'midTorso' || cap.key === 'pelvis';
              const maxCapPenMm = hasSkinProbes && isTorsoCap ? 34 : 18;
              if (bestPad.pierced || skin.maxSkinPenMm > 16 || bestPad.penetrationMm > maxCapPenMm) {
                collisionFindings.push({
                  id: exId, title: ex.title, phase, kind: exKind, bodyPart: cap.name, eqPart: partGroup,
                  hitMesh: bestPad.hitMesh, penetrationMm: bestPad.penetrationMm,
                  skinPenMm: skin.maxSkinPenMm, clippedVerts: skin.clippedVerts, pierced: bestPad.pierced,
                  hitPos: bestPad.hitPos, category: 'deep_pad_sink',
                });
              } else {
                padContactNotes.push({
                  id: exId, title: ex.title, phase, kind: exKind, bodyPart: cap.name, eqPart: partGroup,
                  hitMesh: bestPad.hitMesh, capsulePenMm: bestPad.penetrationMm, skinPenMm: skin.maxSkinPenMm,
                });
              }
            }
          }
        }

        // Strict Physical Linkage / Contact Verification (contactTargets + auto-gripParts)
        if (modSets) {
          const effectiveTargets = [];
          let hasExplicitHandTarget = false;
          for (const ct of modSets.contactTargets) {
            if (!ct || !ct.body) continue;
            const normBody = normalizeBodyKey(ct.body);
            if (normBody === 'hand.L' || normBody === 'hand.R') hasExplicitHandTarget = true;
            effectiveTargets.push(ct);
          }

          if (modSets.gripParts.size > 0 && !modSets.skipAutoGripLinkage && !hasExplicitHandTarget) {
            const gripList = Array.from(modSets.gripParts);
            const { left, right } = splitPairedGripParts(gripList);
            effectiveTargets.push(
              { body: 'hand.L', targetParts: left, maxDistMm: modSets.autoGripMaxDistMm, label: 'auto_gripParts' },
              { body: 'hand.R', targetParts: right, maxDistMm: modSets.autoGripMaxDistMm, label: 'auto_gripParts' }
            );
          }

          for (const ct of effectiveTargets) {
            if (Array.isArray(ct.phases) && ct.phases.length > 0) {
              if (!ct.phases.some((ep) => Math.abs(ep - phase) < 1e-4)) continue;
            }
            const targetParts = Array.isArray(ct.targetParts)
              ? ct.targetParts
              : ct.targetParts
                ? [ct.targetParts]
                : [];
            const bodySpec = resolveLinkageBodySpec(ct.body, bodyCaps);
            if (!bodySpec) {
              linkageFindings.push({
                id: exId, title: ex.title, phase, kind: exKind,
                body: String(ct.body), targetParts,
                label: ct.label || `${ct.body} (unknown_body_key)`,
                distMm: 9999,
                maxDistMm: typeof ct.maxDistMm === 'number' ? ct.maxDistMm : 45,
                bodyPos: null, closestMeshPos: null, closestMesh: null,
              });
              continue;
            }
            const maxDistMm = typeof ct.maxDistMm === 'number' ? ct.maxDistMm : bodySpec.defaultMaxDistMm;
            const label = ct.label || `${bodySpec.body}->${targetParts.join(',')}`;
            const targetMeshes = visibleMeshes.filter((m) => targetParts.some((t) => matchesTargetSpec(m, t)));
            if (targetMeshes.length === 0) {
              const bx = (bodySpec.a.x + bodySpec.b.x) * 0.5;
              const by = (bodySpec.a.y + bodySpec.b.y) * 0.5;
              const bz = (bodySpec.a.z + bodySpec.b.z) * 0.5;
              linkageFindings.push({
                id: exId, title: ex.title, phase, kind: exKind,
                body: bodySpec.body, targetParts,
                label: `${label} (target_mesh_not_found)`,
                distMm: 9999, maxDistMm,
                bodyPos: [Number(bx.toFixed(3)), Number(by.toFixed(3)), Number(bz.toFixed(3))],
                closestMeshPos: null, closestMesh: null,
              });
              continue;
            }
            const res = measureLinkageSurfaceDist(bodySpec, targetMeshes);
            const distMm = Number.isFinite(res.distM) ? Math.round(res.distM * 1000) : 9999;
            if (distMm > maxDistMm) {
              linkageFindings.push({
                id: exId, title: ex.title, phase, kind: exKind,
                body: bodySpec.body, targetParts, label,
                distMm, maxDistMm,
                bodyPos: res.bodyPos,
                closestMeshPos: res.closestMeshPos,
                closestMesh: res.closestMesh,
              });
            }
          }
        }

        // Strict IK Hand-Anchor Residual Check (<= 12 mm — catches maxBendDeg / overstretch grip detachments!)
        if (rig.anchors && rig.anchors.size > 0) {
          for (const [aKey, anchor] of rig.anchors.entries()) {
            if (!anchor || anchor.type !== 'hand' || !anchor.anchorPos) continue;
            const liveGrip = rig.getGripWorldPosition(anchor.side, new Vec3());
            const resMm = Math.round(liveGrip.distanceTo(anchor.anchorPos) * 1000);
            if (resMm > 12) {
              anchorResidualFindings.push({
                id: exId, title: ex.title, phase, kind: exKind,
                hand: aKey, residualMm: resMm, maxResidualMm: 12,
                gripPos: [Number(liveGrip.x.toFixed(3)), Number(liveGrip.y.toFixed(3)), Number(liveGrip.z.toFixed(3))],
                targetPos: [Number(anchor.anchorPos.x.toFixed(3)), Number(anchor.anchorPos.y.toFixed(3)), Number(anchor.anchorPos.z.toFixed(3))],
              });
            }
          }
        }

        // Strict Seated / Lying Vertical Seat-Hover Check (<= 20 mm above cushion top directly under glutes!)
        const pelvPosNow = rig.getBoneWorldPosition('pelvis', new Vec3());
        const hasPelvisCT = Boolean(modSets?.contactTargets?.some((ct) => normalizeBodyKey(ct.body) === 'pelvis'));
        const isStandingBenchSquat = spec?.archetype === 'squat' && /bench/i.test(exKind);
        const torsoBoneNow = rig.bones.get('spine_02') || rig.bones.get('pelvis');
        const torsoFrontY = torsoBoneNow
          ? new Vec3(0, 0, 1).applyQuaternion(torsoBoneNow.getWorldQuaternion(new Quat())).y
          : 0;
        const isProneBenchPosture = /bench|ezBarIncline|ezBarDecline/i.test(exKind) && torsoFrontY < -0.35;
        if (!NON_SEAT_HOVER_KINDS.has(exKind) && !isStandingBenchSquat && !isProneBenchPosture && pelvPosNow.y < 0.80) {
          const cushionMeshes = visibleMeshes.filter((m) => {
            const mk = `${m.partGroup}::${m.meshName}`;
            return (modSets && (modSets.cushionMeshes.has(mk) || modSets.cushionMeshes.has(m.partGroup))) || LEGACY_CUSHION_SET.has(mk);
          });
          const pelvProbes = skinProbeData.byRegion.pelvis || [];
          if (cushionMeshes.length > 0 && pelvProbes.length > 0) {
            let minGluteY = Infinity;
            for (let i = 0; i < pelvProbes.length; i++) {
              if (pelvProbes[i].wy < minGluteY) minGluteY = pelvProbes[i].wy;
            }
            let bestGapM = Infinity;
            let matchedSeatY = null;
            let matchedMeshKey = null;
            let directHits = 0;
            for (let i = 0; i < pelvProbes.length; i++) {
              const p = pelvProbes[i];
              if (p.wy > minGluteY + 0.050) continue;
              const vx = p.wx, vy = p.wy, vz = p.wz;
              let topY = -Infinity;
              let hitKey = null;
              for (let mi = 0; mi < cushionMeshes.length; mi++) {
                const m = cushionMeshes[mi];
                const b = m.aabb;
                if (vx < b[0] - 0.005 || vx > b[3] + 0.005 || vz < b[2] - 0.005 || vz > b[5] + 0.005) continue;
                const wt = m.worldTris, tb = m.triBounds, tc = m.triCount;
                for (let ti = 0; ti < tc; ti++) {
                  const bi = ti * 6;
                  if (vx < tb[bi] - 1e-4 || vx > tb[bi + 3] + 1e-4 || vz < tb[bi + 2] - 1e-4 || vz > tb[bi + 5] + 1e-4) continue;
                  const o = ti * 9;
                  const ax = wt[o], ay = wt[o + 1], az = wt[o + 2];
                  const bx = wt[o + 3], by = wt[o + 4], bz = wt[o + 5];
                  const cx = wt[o + 6], cy = wt[o + 7], cz = wt[o + 8];
                  const nx = (by - ay) * (cz - az) - (bz - az) * (cy - ay);
                  const ny = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
                  const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
                  const nLen = Math.hypot(nx, ny, nz);
                  if (nLen < 1e-9 || ny / nLen < 0.35) continue;
                  const v0x = cx - ax, v0z = cz - az, v1x = bx - ax, v1z = bz - az, v2x = vx - ax, v2z = vz - az;
                  const det = v0x * v1z - v1x * v0z;
                  if (Math.abs(det) < 1e-12) continue;
                  const inv = 1 / det;
                  const u = (v2x * v1z - v1x * v2z) * inv;
                  const v = (v0x * v2z - v2x * v0z) * inv;
                  if (u >= -1e-4 && v >= -1e-4 && u + v <= 1 + 1e-4) {
                    const yHit = ay + u * (cy - ay) + v * (by - ay);
                    if (yHit < vy + 0.12 && yHit > topY) {
                      topY = yHit;
                      hitKey = `${m.partGroup}::${m.meshName}`;
                    }
                  }
                }
              }
              if (topY > -Infinity) {
                directHits++;
                const gap = vy - topY;
                if (gap < bestGapM) {
                  bestGapM = gap;
                  matchedSeatY = topY;
                  matchedMeshKey = hitKey;
                }
              }
            }
            if (directHits > 0 && Number.isFinite(bestGapM)) {
              const gapMm = Math.round(bestGapM * 1000);
              if (gapMm > 20) {
                seatHoverFindings.push({
                  id: exId, title: ex.title, phase, kind: exKind,
                  gapMm, maxHoverMm: 20,
                  minGluteY: Number(minGluteY.toFixed(4)),
                  seatTopY: Number(matchedSeatY.toFixed(4)),
                  meshKey: matchedMeshKey,
                });
              }
            } else if (hasPelvisCT && directHits === 0) {
              let bestD = Infinity, nearKey = null, nearY = null;
              for (const m of cushionMeshes) {
                const wt = m.worldTris, tc = m.triCount;
                for (let ti = 0; ti < tc; ti++) {
                  const o = ti * 9;
                  const dSq = closestPointOnTriSq(pelvPosNow.x, minGluteY, pelvPosNow.z, wt[o], wt[o+1], wt[o+2], wt[o+3], wt[o+4], wt[o+5], wt[o+6], wt[o+7], wt[o+8], tmpTriPt);
                  if (dSq < bestD) { bestD = dSq; nearKey = `${m.partGroup}::${m.meshName}`; nearY = tmpTriPt[1]; }
                }
              }
              const gapMm = bestD < Infinity ? Math.round(Math.sqrt(bestD) * 1000) : 9999;
              if (gapMm > 20) {
                seatHoverFindings.push({
                  id: exId, title: ex.title, phase, kind: exKind,
                  gapMm, maxHoverMm: 20,
                  minGluteY: Number(minGluteY.toFixed(4)),
                  seatTopY: nearY !== null ? Number(nearY.toFixed(4)) : null,
                  meshKey: nearKey,
                });
              }
            }
          }
        }

        // Strict 1-Frame Moving-Part Synchronization Lag Check (live main.js order vs clean reference order)
        if (pi === 1 && spec && S.physics && !INCREMENTAL_SYNC_KINDS.has(exKind)) {
          const syncBones = ['pelvis', 'hand.L', 'hand.R', 'foot.L', 'foot.R'];
          const snapLiveBones = syncBones.map((bn) => rig.getBoneWorldPosition(bn, new Vec3()));
          const snapLiveParts = movingTrack.map((mt) => ({
            name: mt.name,
            pos: mt.ref.getWorldPosition(new Vec3()),
            quat: mt.ref.getWorldQuaternion(new Quat()),
          }));

          rig.resetPose();
          spec.evaluate(rig, eq, phase);
          S.scene.updateMatrixWorld(true);
          eq.syncDynamicProps(rig, exKind);
          S.scene.updateMatrixWorld(true);
          S.physics.resolveAndAudit(rig, eq, exKind, { enforce: true, audit: false });
          eq.syncDynamicProps(rig, exKind);
          S.scene.updateMatrixWorld(true);

          let maxBoneDriftMm = 0, worstBone = null;
          for (let bi = 0; bi < syncBones.length; bi++) {
            const pRef = rig.getBoneWorldPosition(syncBones[bi], new Vec3());
            const dMm = pRef.distanceTo(snapLiveBones[bi]) * 1000;
            if (dMm > maxBoneDriftMm) { maxBoneDriftMm = dMm; worstBone = syncBones[bi]; }
          }
          let maxPartPosMm = 0, maxPartRotDeg = 0, worstPart = null;
          for (let mi = 0; mi < snapLiveParts.length; mi++) {
            const mt = movingTrack[mi];
            const lp = snapLiveParts[mi];
            const pRef = mt.ref.getWorldPosition(new Vec3());
            const qRef = mt.ref.getWorldQuaternion(new Quat());
            const dMm = pRef.distanceTo(lp.pos) * 1000;
            const dot = Math.min(1, Math.abs(qRef.dot(lp.quat)));
            const rDeg = (2 * Math.acos(dot) * 180) / Math.PI;
            if (dMm > maxPartPosMm || rDeg > maxPartRotDeg) {
              if (dMm > maxPartPosMm) maxPartPosMm = dMm;
              if (rDeg > maxPartRotDeg) maxPartRotDeg = rDeg;
              worstPart = lp.name;
            }
          }
          if (maxBoneDriftMm > 5.0 || maxPartPosMm > 5.0 || maxPartRotDeg > 2.0) {
            syncLagFindings.push({
              id: exId, title: ex.title, phase, kind: exKind,
              bone: worstBone, boneDriftMm: Number(maxBoneDriftMm.toFixed(1)),
              part: worstPart, partPosDriftMm: Number(maxPartPosMm.toFixed(1)),
              partRotDriftDeg: Number(maxPartRotDeg.toFixed(1)),
            });
          }

          // Restore exact live frame state for remaining checks
          S.setPhase(phase);
          eq.root.updateMatrixWorld(true);
          rig.root.updateMatrixWorld(true);
        }

        // Barbell vs Static Bench/Rack Frame Check
        const isBenchBar = exKind === 'benchPress' || exKind === 'benchInclinePress' || exKind === 'benchDeclinePress';
        if (isBenchBar) {
          const benchFrames = visibleMeshes.filter(
            (m) => m.partGroup === 'TechnogymOlympicFlatBench' || m.partGroup === 'TechnogymOlympicInclineBench' || m.partGroup === 'TechnogymOlympicDeclineBench'
          );
          for (const h of auditBarbellVsStaticFrames(eq.benchRig.barbell, benchFrames)) {
            collisionFindings.push({ id: exId, title: ex.title, phase, kind: exKind, ...h });
          }
        } else if (exKind === 'squatRack') {
          const rackMeshes = visibleMeshes.filter((m) => m.partGroup === 'TechnogymSquatRack');
          for (const h of auditBarbellVsStaticFrames(eq.powerRig.barbell, rackMeshes)) {
            collisionFindings.push({ id: exId, title: ex.title, phase, kind: exKind, ...h });
          }
        }

        // Hero Camera Occlusion (4 torso/head rays)
        if (spec?.camera?.pos && visibleMeshes.length > 0) {
          const spineHit = checkCameraOcclusion(spec.camera.pos, 'spine_02', visibleMeshes, modSets?.nonBlockingParts);
          const chestHit = checkCameraOcclusion(spec.camera.pos, 'spine_03', visibleMeshes, modSets?.nonBlockingParts);
          const pelvisHit = checkCameraOcclusion(spec.camera.pos, 'pelvis', visibleMeshes, modSets?.nonBlockingParts);
          const headHit = checkCameraOcclusion(spec.camera.pos, 'head', visibleMeshes, modSets?.nonBlockingParts);
          if (spineHit?.structural || chestHit?.structural || pelvisHit?.structural || headHit?.structural) {
            cameraOcclusions.push({
              id: exId, title: ex.title, phase, kind: exKind, camPos: spec.camera.pos,
              spine02Structural: spineHit?.structural || null,
              chestStructural: chestHit?.structural || null,
              pelvisStructural: pelvisHit?.structural || null,
              headStructural: headHit?.structural || null,
            });
          }
        }
      }

      // Finalize module moving-part articulation checks across phases
      for (const mt of movingTrack) {
        if (mt.hasNaN) {
          articulationErrors.push({ id: exId, title: ex.title, kind: exKind, part: mt.name, issue: 'nan_transform' });
        } else if (phaseList.length > 1 && mt.minDelta > 0) {
          const measured = mt.expectedAxis === 'rot' ? mt.maxRotDelta : mt.maxPosDelta;
          if (measured < mt.minDelta) {
            articulationErrors.push({
              id: exId, title: ex.title, kind: exKind, part: mt.name,
              issue: 'static_moving_part',
              measured: Number(measured.toFixed(4)),
              minDelta: mt.minDelta,
            });
          }
        }
      }
      if (movingTrack.length > 0) {
        articulationData[exId] = { id: exId, title: ex.title, kind: exKind, phases: phaseTransforms };
      }
    }

    return {
      exercisesTested: exerciseList.length,
      phasesPerExercise: phaseList.length,
      skinProbesUsed: skinProbeData.probes.length,
      emptyEquipmentErrors,
      floorIssues,
      collisionFindings,
      linkageFindings,
      anchorResidualFindings,
      seatHoverFindings,
      syncLagFindings,
      padContactNotes,
      cameraOcclusions,
      articulationErrors,
      articulationData,
    };
  }

  return `(${runInBrowser.toString()})(${JSON.stringify(exercises)}, ${JSON.stringify(phases)}, ${JSON.stringify(PULLEYS_AUDIT_META)})`;
}

async function runShard(shardIdx, totalShards, slice, port) {
  const chrome = await launchChrome();
  const consoleErrors = [];
  const pageExceptions = [];
  const logErrors = [];
  const networkFailures = [];
  const merged = {
    exercisesTested: 0,
    phasesPerExercise: PHASES.length,
    skinProbesUsed: 0,
    emptyEquipmentErrors: [],
    floorIssues: [],
    collisionFindings: [],
    linkageFindings: [],
    anchorResidualFindings: [],
    seatHoverFindings: [],
    syncLagFindings: [],
    padContactNotes: [],
    cameraOcclusions: [],
    articulationErrors: [],
    articulationData: {},
  };

  try {
    const targets = await (await fetch(`http://127.0.0.1:${chrome.cdpPort}/json/list`)).json();
    const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
    const cdp = new CDPClient(pageTarget.webSocketDebuggerUrl);
    await cdp.ready;

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Log.enable');

    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error' || p.type === 'assert') {
        const text = (p.args || []).map((a) => a.value ?? a.description ?? a.type).join(' ');
        consoleErrors.push({ shard: shardIdx, type: p.type, text });
      }
    });
    cdp.on('Runtime.exceptionThrown', (p) => {
      const desc = p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'Unknown exception';
      pageExceptions.push({ shard: shardIdx, desc });
    });
    cdp.on('Log.entryAdded', (p) => {
      if (p.entry?.level === 'error') {
        logErrors.push({ shard: shardIdx, source: p.entry.source, text: p.entry.text, url: p.entry.url });
      }
    });
    cdp.on('Network.responseReceived', (p) => {
      if ((p.response?.status || 0) >= 400) {
        networkFailures.push({ shard: shardIdx, url: p.response.url, status: p.response.status });
      }
    });
    cdp.on('Network.loadingFailed', (p) => {
      if (!p.canceled) networkFailures.push({ shard: shardIdx, requestId: p.requestId, errorText: p.errorText });
    });

    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${port}/` });

    const waitStart = Date.now();
    let ready = false;
    while (Date.now() - waitStart < 60000) {
      const check = await cdp.send('Runtime.evaluate', {
        expression: `Boolean(window.__STUDIO__ && window.__STUDIO__.rig && window.__STUDIO__.equipment)`,
        returnByValue: true,
      });
      if (check?.result?.value === true) {
        ready = true;
        break;
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!ready) throw new Error(`Shard ${shardIdx}: timed out waiting for window.__STUDIO__`);

    await cdp.send('Runtime.evaluate', {
      expression: `(async () => { window.__STUDIO__.setPhase(0.0); await window.__STUDIO__.equipment.whenReady(); return true; })()`,
      awaitPromise: true,
      returnByValue: true,
    });

    const totalBatches = Math.ceil(slice.length / BATCH_SIZE);
    for (let b = 0; b < slice.length; b += BATCH_SIZE) {
      const batch = slice.slice(b, b + BATCH_SIZE);
      const t0 = Date.now();
      const evalRes = await cdp.send('Runtime.evaluate', {
        expression: buildBrowserAuditExpression(batch, PHASES),
        awaitPromise: true,
        returnByValue: true,
      });
      if (evalRes.exceptionDetails) {
        throw new Error(
          `Shard ${shardIdx} batch ${b}: ${evalRes.exceptionDetails.exception?.description || evalRes.exceptionDetails.text}`
        );
      }
      const part = evalRes.result.value;
      merged.exercisesTested += part.exercisesTested;
      merged.skinProbesUsed = part.skinProbesUsed;
      merged.emptyEquipmentErrors.push(...part.emptyEquipmentErrors);
      merged.floorIssues.push(...part.floorIssues);
      merged.collisionFindings.push(...part.collisionFindings);
      merged.linkageFindings.push(...part.linkageFindings);
      merged.anchorResidualFindings.push(...(part.anchorResidualFindings || []));
      merged.seatHoverFindings.push(...(part.seatHoverFindings || []));
      merged.syncLagFindings.push(...(part.syncLagFindings || []));
      merged.padContactNotes.push(...part.padContactNotes);
      merged.cameraOcclusions.push(...part.cameraOcclusions);
      merged.articulationErrors.push(...part.articulationErrors);
      Object.assign(merged.articulationData, part.articulationData);
      console.log(
        `  [shard ${shardIdx + 1}/${totalShards}] batch ${Math.floor(b / BATCH_SIZE) + 1}/${totalBatches} (${merged.exercisesTested}/${slice.length}) in ${((Date.now() - t0) / 1000).toFixed(1)}s`
      );
    }

    cdp.close();
  } finally {
    chrome.cleanup();
  }

  return { merged, consoleErrors, pageExceptions, logErrors, networkFailures };
}

async function main() {
  if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    throw new Error('dist/index.html missing. Run `npm run build` first.');
  }

  const tStart = Date.now();
  const targetList = selectTargetExercises();
  const effectiveShards = Math.min(SHARDS, Math.max(1, targetList.length));

  console.log(
    `[1/3] Real 3D GLB Mesh Audit — mode=${MODE}, exercises=${targetList.length}, phases=${PHASES.length} (${targetList.length * PHASES.length} frames), shards=${effectiveShards}`
  );

  const { server, port, requestLog } = await startStaticServer(DIST_DIR);
  console.log(`[2/3] Serving dist/ on http://127.0.0.1:${port}/`);

  const slices = Array.from({ length: effectiveShards }, () => []);
  targetList.forEach((item, idx) => slices[idx % effectiveShards].push(item));

  let shardResults;
  try {
    shardResults = await Promise.all(
      slices.map((slice, idx) => runShard(idx, effectiveShards, slice, port))
    );
  } finally {
    server.close();
  }

  const merged = {
    exercisesTested: 0,
    phasesPerExercise: PHASES.length,
    skinProbesUsed: 0,
    emptyEquipmentErrors: [],
    floorIssues: [],
    collisionFindings: [],
    linkageFindings: [],
    anchorResidualFindings: [],
    seatHoverFindings: [],
    syncLagFindings: [],
    padContactNotes: [],
    cameraOcclusions: [],
    articulationErrors: [],
    articulationData: {},
  };
  const consoleErrors = [];
  const pageExceptions = [];
  const logErrors = [];
  const networkFailures = [];

  for (const r of shardResults) {
    merged.exercisesTested += r.merged.exercisesTested;
    merged.skinProbesUsed = Math.max(merged.skinProbesUsed, r.merged.skinProbesUsed);
    merged.emptyEquipmentErrors.push(...r.merged.emptyEquipmentErrors);
    merged.floorIssues.push(...r.merged.floorIssues);
    merged.collisionFindings.push(...r.merged.collisionFindings);
    merged.linkageFindings.push(...r.merged.linkageFindings);
    merged.anchorResidualFindings.push(...(r.merged.anchorResidualFindings || []));
    merged.seatHoverFindings.push(...(r.merged.seatHoverFindings || []));
    merged.syncLagFindings.push(...(r.merged.syncLagFindings || []));
    merged.padContactNotes.push(...r.merged.padContactNotes);
    merged.cameraOcclusions.push(...r.merged.cameraOcclusions);
    merged.articulationErrors.push(...r.merged.articulationErrors);
    Object.assign(merged.articulationData, r.merged.articulationData);
    consoleErrors.push(...r.consoleErrors);
    pageExceptions.push(...r.pageExceptions);
    logErrors.push(...r.logErrors);
    networkFailures.push(...r.networkFailures);
  }

  const distGlbDir = path.join(DIST_DIR, 'models/equipment');
  const distGlbs = fs.existsSync(distGlbDir)
    ? fs.readdirSync(distGlbDir).filter((f) => f.endsWith('.glb')).sort()
    : [];
  const requestedGlbs = new Map();
  for (const r of requestLog) {
    if (r.url.startsWith('/models/equipment/') && r.url.endsWith('.glb')) {
      const name = path.basename(r.url);
      if (!requestedGlbs.has(name) || r.status >= 400) requestedGlbs.set(name, r.status);
    }
  }
  const badGlbRequests = Array.from(requestedGlbs.entries()).filter(([, st]) => st !== 200);
  const server4xx5xx = requestLog.filter((r) => r.status >= 400);

  const output = {
    timestamp: new Date().toISOString(),
    mode: MODE,
    shards: effectiveShards,
    elapsedSec: Number(((Date.now() - tStart) / 1000).toFixed(1)),
    health: {
      exercisesTested: merged.exercisesTested,
      phasesPerExercise: merged.phasesPerExercise,
      totalFramesAudited: merged.exercisesTested * merged.phasesPerExercise,
      skinProbesUsed: merged.skinProbesUsed,
      distGlbCount: distGlbs.length,
      requestedGlbCount: requestedGlbs.size,
      badGlbRequests,
      consoleErrors,
      pageExceptions,
      logErrors,
      networkFailures,
      server4xx5xx,
      emptyEquipmentErrors: merged.emptyEquipmentErrors,
    },
    floorIssues: merged.floorIssues,
    articulationErrors: merged.articulationErrors,
    collisionFindings: merged.collisionFindings,
    linkageFindings: merged.linkageFindings,
    anchorResidualFindings: merged.anchorResidualFindings,
    seatHoverFindings: merged.seatHoverFindings,
    syncLagFindings: merged.syncLagFindings,
    padContactNotes: merged.padContactNotes,
    cameraOcclusions: merged.cameraOcclusions,
    articulationData: merged.articulationData,
  };

  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, JSON.stringify(output, null, 2));

  console.log('\n========================================================================');
  console.log(`  [3/3] REAL 3D GLB MESH COLLISION & LINKAGE AUDIT — SUMMARY (${output.elapsedSec}s)`);
  console.log('========================================================================');
  console.log(`Mode / Exercises:        ${MODE} — ${merged.exercisesTested} ex × ${PHASES.length} phases (${output.health.totalFramesAudited} frames)`);
  console.log(`GLBs HTTP 200:           ${requestedGlbs.size - badGlbRequests.length}/${requestedGlbs.size} requested (${distGlbs.length} total in dist/)`);
  console.log(`Console / Page / Net:    ${consoleErrors.length} / ${pageExceptions.length} / ${networkFailures.length} (HTTP>=400: ${server4xx5xx.length})`);
  console.log(`Empty equipment:         ${merged.emptyEquipmentErrors.length}`);
  console.log(`Floor issues:            ${merged.floorIssues.length}`);
  console.log(`Articulation errors:     ${merged.articulationErrors.length}`);
  console.log(`Collision / deep sink:   ${merged.collisionFindings.length}`);
  console.log(`Physical linkage fails:  ${merged.linkageFindings.length}`);
  console.log(`Anchor residual (>12mm): ${merged.anchorResidualFindings.length}`);
  console.log(`Seat hover (>20mm):      ${merged.seatHoverFindings.length}`);
  console.log(`1-frame sync lag:        ${merged.syncLagFindings.length}`);
  console.log(`Camera occlusions:       ${merged.cameraOcclusions.length}`);
  console.log(`Full JSON saved to:      ${OUT_JSON}`);

  if (merged.collisionFindings.length > 0) {
    console.log('\n  Top Collision / Deep-Sink Findings:');
    for (const f of merged.collisionFindings.slice(0, 12)) {
      console.log(
        `    - [${f.id} p=${f.phase}] ${f.kind} | ${f.bodyPart} vs ${f.eqPart}::${f.hitMesh} (${f.category}) pen=${f.penetrationMm}mm skin=${f.skinPenMm}mm pierced=${f.pierced}`
      );
    }
    if (merged.collisionFindings.length > 12) {
      console.log(`    ... +${merged.collisionFindings.length - 12} more in ${OUT_JSON}`);
    }
  }

  if (merged.linkageFindings.length > 0) {
    console.log('\n  Top Physical Linkage / Contact Failures:');
    for (const f of merged.linkageFindings.slice(0, 12)) {
      console.log(
        `    - [${f.id} p=${f.phase}] ${f.kind} | ${f.body} -> [${f.targetParts.join(', ')}] (${f.label}) dist=${f.distMm}mm > max=${f.maxDistMm}mm`
      );
    }
    if (merged.linkageFindings.length > 12) {
      console.log(`    ... +${merged.linkageFindings.length - 12} more in ${OUT_JSON}`);
    }
  }

  if (merged.anchorResidualFindings.length > 0) {
    console.log('\n  Top IK Anchor Residual Failures (>12mm):');
    for (const f of merged.anchorResidualFindings.slice(0, 12)) {
      console.log(`    - [${f.id} p=${f.phase}] ${f.kind} | ${f.hand} residual=${f.residualMm}mm > 12mm`);
    }
  }

  if (merged.seatHoverFindings.length > 0) {
    console.log('\n  Top Seated / Lying Seat-Hover Failures (>20mm):');
    for (const f of merged.seatHoverFindings.slice(0, 12)) {
      console.log(`    - [${f.id} p=${f.phase}] ${f.kind} | gluteY=${f.minGluteY} vs seatY=${f.seatTopY} hover=+${f.gapMm}mm (${f.meshKey})`);
    }
  }

  if (merged.syncLagFindings.length > 0) {
    console.log('\n  Top 1-Frame Sync-Lag Failures:');
    for (const f of merged.syncLagFindings.slice(0, 12)) {
      console.log(`    - [${f.id} p=${f.phase}] ${f.kind} | bone=${f.bone}:${f.boneDriftMm}mm part=${f.part}:${f.partPosDriftMm}mm/${f.partRotDriftDeg}deg`);
    }
  }

  const totalHardIssues =
    badGlbRequests.length +
    consoleErrors.length +
    pageExceptions.length +
    logErrors.length +
    networkFailures.length +
    server4xx5xx.length +
    merged.emptyEquipmentErrors.length +
    merged.floorIssues.length +
    merged.articulationErrors.length +
    merged.collisionFindings.length +
    merged.linkageFindings.length +
    merged.anchorResidualFindings.length +
    merged.seatHoverFindings.length +
    merged.syncLagFindings.length +
    merged.cameraOcclusions.length;

  console.log(totalHardIssues === 0 ? '\nRESULT: PASS — ZERO REAL-GLB ISSUES!' : `\nRESULT: FAIL — ${totalHardIssues} issue(s) found.`);
  process.exit(NO_FAIL || totalHardIssues === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('REAL GLB AUDIT FAILED:', err);
  process.exit(1);
});
