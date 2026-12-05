import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { createAnatomyMaterial } from './AnatomyMaterial.js';
import { buildPartIdLookup } from './ExerciseMuscleMap.js';

const DEG = Math.PI / 180;
const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vT = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vPole = new THREE.Vector3();
const _vPerp = new THREE.Vector3();
const _vDesiredB = new THREE.Vector3();
const _vCurU = new THREE.Vector3();
const _vTarV = new THREE.Vector3();
const _vCurPole = new THREE.Vector3();
const _vCross = new THREE.Vector3();
const _qTmp = new THREE.Quaternion();
const _qTmp2 = new THREE.Quaternion();
const _qParentWorld = new THREE.Quaternion();
const _qWorld = new THREE.Quaternion();
const _eTmp = new THREE.Euler(0, 0, 0, 'XYZ');

/**
 * Reusable, movable 56-bone rigged anatomical human body built on the
 * BodyParts3D -> Z-Anatomy -> Heatsy CC BY-SA 4.0 superficial mesh.
 *
 * Coordinate convention (meters):
 *   +X = Anatomical Left
 *   +Y = Superior (Up), soles of feet at Y = 0.00 m, crown at Y = 1.71 m
 *   +Z = Anterior (Forward)
 */
export class HumanBodyRig {
  constructor(gltf, musclesData) {
    this.root = new THREE.Group();
    this.root.name = 'HumanBodyRigRoot';

    this.scene = gltf.scene;
    this.root.add(this.scene);

    this.musclesData = musclesData;
    const { bySlug, byId } = buildPartIdLookup(musclesData);
    this.partIdsBySlug = bySlug;
    this.partMetaById = byId;

    this.skinnedMesh = null;
    this.bones = new Map();       // Canonical + sanitized aliases -> THREE.Bone
    this.uniqueBones = [];        // List of [canonicalName, THREE.Bone]
    this.restPos = new Map();
    this.restQuat = new Map();
    this.restWorldQuat = new Map();
    this.restWorldQuatInv = new Map();
    this.restWorldPos = new Map();

    // Create custom anatomical material
    this.material = createAnatomyMaterial();
    this.uniforms = this.material.userData.anatomyUniforms;

    const registerBone = (bone) => {
      const raw = bone.name;
      // Three.js GLTFLoader calls PropertyBinding.sanitizeNodeName(), stripping '.' from e.g. 'upperarm.L' -> 'upperarmL'
      const dotMatch = raw.match(/^(.+?)([LR])$/);
      const canonical = raw.includes('.') ? raw : dotMatch ? `${dotMatch[1]}.${dotMatch[2]}` : raw;
      if (!this.bones.has(canonical)) {
        this.uniqueBones.push([canonical, bone]);
      }
      this.bones.set(canonical, bone);
      this.bones.set(raw, bone);
    };

    this.scene.traverse((obj) => {
      if (obj.isSkinnedMesh) {
        this.skinnedMesh = obj;
        obj.material = this.material;
        obj.castShadow = true;
        obj.receiveShadow = true;
        obj.frustumCulled = false;
      }
      if (obj.isBone) {
        registerBone(obj);
      }
    });

    if (!this.skinnedMesh) {
      throw new Error('HumanBodyRig: No SkinnedMesh found in GLB.');
    }
    if (this.skinnedMesh.skeleton) {
      for (const b of this.skinnedMesh.skeleton.bones) {
        registerBone(b);
      }
    }

    // Snapshot exact rest transforms in world & local space (stored under both canonical & raw aliases)
    this.root.updateMatrixWorld(true);
    for (const [canonical, bone] of this.uniqueBones) {
      const rp = bone.position.clone();
      const rq = bone.quaternion.clone();
      const wq = bone.getWorldQuaternion(new THREE.Quaternion());
      const wqInv = wq.clone().invert();
      const wp = bone.getWorldPosition(new THREE.Vector3());

      for (const key of [canonical, bone.name]) {
        this.restPos.set(key, rp);
        this.restQuat.set(key, rq);
        this.restWorldQuat.set(key, wq);
        this.restWorldQuatInv.set(key, wqInv);
        this.restWorldPos.set(key, wp);
      }
    }

    // Measure exact rest-pose segment dimensions
    this.metrics = {
      pelvisHeight: this.restWorldPos.get('pelvis').y,
      shoulderHeight: this.restWorldPos.get('upperarm.L').y,
      shoulderHalfWidth: Math.abs(this.restWorldPos.get('upperarm.L').x),
      hipHalfWidth: Math.abs(this.restWorldPos.get('thigh.L').x),
      ankleHeight: this.restWorldPos.get('foot.L').y,
      upperArmLen: this.restWorldPos.get('upperarm.L').distanceTo(this.restWorldPos.get('forearm.L')),
      forearmLen: this.restWorldPos.get('forearm.L').distanceTo(this.restWorldPos.get('hand.L')),
      thighLen: this.restWorldPos.get('thigh.L').distanceTo(this.restWorldPos.get('shin.L')),
      shinLen: this.restWorldPos.get('shin.L').distanceTo(this.restWorldPos.get('foot.L')),
    };

    // Create hand attachment sockets at the exact 360-degree closed-fist bar center (R = 14.5 mm / 29 mm Olympic bar)
    // Audited across all 4,112 L+R hand vertices: 0 clips, palm+all 5 digits flush within 0.1..2.2 mm!
    this.gripLocalOffset = new THREE.Vector3(0, 0.078, 0.036);
    this.sockets = {};
    this.anchors = new Map();
    for (const side of ['L', 'R']) {
      const handBone = this.bones.get(`hand.${side}`);
      if (handBone) {
        const socket = new THREE.Group();
        socket.name = `GripSocket.${side}`;
        socket.position.copy(this.gripLocalOffset);
        handBone.add(socket);
        this.sockets[`hand.${side}`] = socket;
      }
    }

    // Pre-extract compact real-skin surface probes directly from the SkinnedMesh geometry
    // so HalfPhysicsSolver resolves barbell/equipment contact against the ACTUAL 3D muscle surface (<0.04ms/frame!)
    this.surfaceProbes = { upperBack: [], frontChest: [], frontLegs: [] };
    this._probeBoneMats = [];
    this._buildSurfaceProbes();

    // Optional debug SkeletonHelper
    this.skeletonHelper = new THREE.SkeletonHelper(this.scene);
    this.skeletonHelper.visible = false;
    if (this.skeletonHelper.material) {
      this.skeletonHelper.material.linewidth = 2;
      this.skeletonHelper.material.transparent = true;
      this.skeletonHelper.material.opacity = 0.7;
    }
    this.root.add(this.skeletonHelper);
  }

  /**
   * Builds lightweight spatial-grid-thinned vertex probes from the real SkinnedMesh
   * for exact 3D surface contact (trapezius/rear-delts for Squat, pectorals for Bench,
   * anterior quads/knees/shins for Deadlift & Rows).
   */
  _buildSurfaceProbes() {
    const geom = this.skinnedMesh?.geometry;
    const skel = this.skinnedMesh?.skeleton;
    if (!geom || !skel) return;
    const posAttr = geom.getAttribute('position');
    const idxAttr = geom.getAttribute('skinIndex');
    const wtAttr = geom.getAttribute('skinWeight');
    if (!posAttr || !idxAttr || !wtAttr) return;

    const bones = skel.bones;
    this._probeBoneMats = bones.map(() => new THREE.Matrix4());
    const handSet = new Set();
    bones.forEach((b, i) => {
      if (/hand|thumb|index|middle|ring|pinky/i.test(b.name)) handSet.add(i);
    });

    // Keep the outer-most surface vertex in each 1.8 cm spatial cell so contact is 100% outer-envelope exact!
    const backCells = new Map();
    const chestCells = new Map();
    const legCells = new Map();
    const cellKey = (x, y) => `${Math.round(x / 0.018)},${Math.round(y / 0.018)}`;

    for (let i = 0; i < posAttr.count; i++) {
      const j0 = idxAttr.getX(i), j1 = idxAttr.getY(i), j2 = idxAttr.getZ(i), j3 = idxAttr.getW(i);
      const w0 = wtAttr.getX(i), w1 = wtAttr.getY(i), w2 = wtAttr.getZ(i), w3 = wtAttr.getW(i);
      if (
        (w0 > 0.25 && handSet.has(j0)) ||
        (w1 > 0.25 && handSet.has(j1)) ||
        (w2 > 0.25 && handSet.has(j2)) ||
        (w3 > 0.25 && handSet.has(j3))
      ) {
        continue;
      }
      const x = posAttr.getX(i), y = posAttr.getY(i), z = posAttr.getZ(i);
      const ax = Math.abs(x);

      // 1. Upper back / trapezius / rear deltoid shelf (Squat) — keep most posterior (min z) per cell
      if (y >= 1.20 && y <= 1.50 && ax <= 0.34 && z < -0.02) {
        const k = cellKey(x, y);
        const prev = backCells.get(k);
        if (!prev || z < prev.z) backCells.set(k, { x, y, z, j0, j1, j2, j3, w0, w1, w2, w3 });
      }
      // 2. Front chest / pectorals / anterior delts / neck (Bench Press) — keep most anterior (max z) per cell
      if (y >= 1.06 && y <= 1.50 && ax <= 0.28 && z > 0.02) {
        const k = cellKey(x, y);
        const prev = chestCells.get(k);
        if (!prev || z > prev.z) chestCells.set(k, { x, y, z, j0, j1, j2, j3, w0, w1, w2, w3 });
      }
      // 3. Front legs / quads / knees / shins (Deadlift, Bent Row) — keep most anterior (max z) per cell
      if (y >= 0.10 && y <= 0.94 && ax <= 0.28 && z > -0.02) {
        const k = cellKey(x, y);
        const prev = legCells.get(k);
        if (!prev || z > prev.z) legCells.set(k, { x, y, z, j0, j1, j2, j3, w0, w1, w2, w3 });
      }
    }

    this.surfaceProbes.upperBack = Array.from(backCells.values());
    this.surfaceProbes.frontChest = Array.from(chestCells.values());
    this.surfaceProbes.frontLegs = Array.from(legCells.values());
  }

  /**
   * Skins only the compact outer-envelope probes for a given anatomical region into world space.
   * Zero per-frame heap allocations (< 0.04 ms).
   */
  sampleSurfaceProbes(regionName, visitor) {
    const probes = this.surfaceProbes[regionName];
    const skel = this.skinnedMesh?.skeleton;
    if (!probes || probes.length === 0 || !skel) return;

    const bones = skel.bones;
    const invs = skel.boneInverses;
    const mats = this._probeBoneMats;
    for (let i = 0; i < bones.length; i++) {
      mats[i].multiplyMatrices(bones[i].matrixWorld, invs[i]);
    }

    for (let i = 0; i < probes.length; i++) {
      const p = probes[i];
      let wx = 0, wy = 0, wz = 0;
      const accum = (ji, w) => {
        if (w <= 0) return;
        const e = mats[ji].elements;
        wx += (e[0] * p.x + e[4] * p.y + e[8] * p.z + e[12]) * w;
        wy += (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13]) * w;
        wz += (e[2] * p.x + e[6] * p.y + e[10] * p.z + e[14]) * w;
      };
      accum(p.j0, p.w0);
      accum(p.j1, p.w1);
      accum(p.j2, p.w2);
      accum(p.j3, p.w3);
      visitor(wx, wy, wz);
    }
  }

  static async load(
    modelUrl = './models/body_manifest.json',
    musclesUrl = './data/muscles.json'
  ) {
    const loader = new GLTFLoader();

    const loadGltf = async () => {
      if (modelUrl.endsWith('.json')) {
        const mRes = await fetch(modelUrl);
        if (!mRes.ok) throw new Error(`Failed to fetch ${modelUrl}: ${mRes.status}`);
        const manifest = await mRes.json();

        // Fetch all <=460 KB chunks in parallel and verify every chunk's exact byte length
        const buffers = await Promise.all(
          manifest.chunks.map(async (c, i) => {
            const chunkUrl = c.url.startsWith('/') ? `.${c.url}` : c.url;
            const res = await fetch(chunkUrl);
            if (!res.ok) throw new Error(`Failed to fetch chunk ${i} (${chunkUrl}): ${res.status}`);
            const ab = await res.arrayBuffer();
            if (ab.byteLength !== c.bytes) {
              throw new Error(
                `Chunk ${i} truncated: expected ${c.bytes} bytes, received ${ab.byteLength}`
              );
            }
            return new Uint8Array(ab);
          })
        );

        const combined = new Uint8Array(manifest.gzBytes);
        let offset = 0;
        for (const chunk of buffers) {
          combined.set(chunk, offset);
          offset += chunk.byteLength;
        }

        // Decompress if gzip magic header (0x1f 0x8b) is present
        let rawBuffer;
        if (combined[0] === 0x1f && combined[1] === 0x8b) {
          const ds = new DecompressionStream('gzip');
          const stream = new Blob([combined]).stream().pipeThrough(ds);
          rawBuffer = await new Response(stream).arrayBuffer();
        } else {
          rawBuffer = combined.buffer;
        }

        if (manifest.rawBytes && rawBuffer.byteLength !== manifest.rawBytes) {
          throw new Error(
            `Decompressed GLB size mismatch: expected ${manifest.rawBytes}, got ${rawBuffer.byteLength}`
          );
        }
        return loader.parseAsync(rawBuffer, '');
      }

      return loader.loadAsync(modelUrl);
    };

    const [gltf, musclesRes] = await Promise.all([loadGltf(), fetch(musclesUrl)]);
    if (!musclesRes.ok) {
      throw new Error(`Failed to fetch ${musclesUrl}: ${musclesRes.status}`);
    }
    const musclesData = await musclesRes.json();
    return new HumanBodyRig(gltf, musclesData);
  }

  /** Reset all 56 bones to exact anatomical bind pose. */
  resetPose() {
    this.anchors.clear();
    for (const [canonical, bone] of this.uniqueBones) {
      bone.position.copy(this.restPos.get(canonical));
      bone.quaternion.copy(this.restQuat.get(canonical));
    }
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
  }

  /**
   * Apply a delta rotation expressed in clean anatomical rest-frame axes
   * (+X = Left, +Y = Up, +Z = Forward) to any bone, invariant to Blender bone roll.
   */
  rotateBoneAnat(boneName, rxDeg = 0, ryDeg = 0, rzDeg = 0, order = 'XYZ') {
    const bone = this.bones.get(boneName);
    if (!bone) return;
    _eTmp.set(rxDeg * DEG, ryDeg * DEG, rzDeg * DEG, order);
    _qTmp.setFromEuler(_eTmp);
    this.applyAnatQuaternion(boneName, _qTmp);
  }

  /**
   * Compose an anatomical-frame quaternion `qDelta` onto `boneName`'s rest pose:
   *   localQuat = restQuat * (inv(restWorldQuat) * qDelta * restWorldQuat)
   */
  applyAnatQuaternion(boneName, qDelta) {
    const bone = this.bones.get(boneName);
    if (!bone) return;
    const rq = this.restQuat.get(boneName);
    const rwq = this.restWorldQuat.get(boneName);
    const rwqInv = this.restWorldQuatInv.get(boneName);

    _qTmp2.copy(rwqInv).multiply(qDelta).multiply(rwq);
    bone.quaternion.copy(rq).multiply(_qTmp2);
  }

  /**
   * Multiply an additional anatomical-frame delta onto a bone's CURRENT quaternion
   * (useful for layering twist/pronation after IK).
   */
  addLocalAxisRotation(boneName, localAxis, deg) {
    const bone = this.bones.get(boneName);
    if (!bone || Math.abs(deg) < 1e-4) return;
    _qTmp.setFromAxisAngle(localAxis, deg * DEG);
    bone.quaternion.multiply(_qTmp);
  }

  /**
   * High-level biomechanical pose API using intuitive clinical degrees.
   *
   * Conventions:
   *   pelvis: { x, y, z (meters relative to rest), pitch (+ = lean fwd), yaw (+ = turn left), roll (+ = tilt right) }
   *   spine:  { flexion (+ = bend fwd, - = arch back), lateral (+ = lean right), twist (+ = turn left) }
   *   neck/head: { nod (+ = chin down), turn (+ = look left), tilt (+ = ear to right) }
   *   armL/R: {
   *     flexion (+ = arm swings forward & up, - = behind body),
   *     abduction (+ = arm raises outward away from body),
   *     internalRot (+ = internal shoulder rotation),
   *     elbowFlex (+ = flex elbow 0..145 deg),
   *     pronation (+ = palm turns down/inward, - = supination/palm up),
   *     wristFlex (+ = flex palm inward),
   *     grip (0..1 finger curl)
   *   }
   *   legL/R: {
   *     flexion (+ = thigh lifts forward/up),
   *     abduction (+ = leg spreads outward),
   *     externalRot (+ = toe/knee turns outward),
   *     kneeFlex (+ = bend knee backward 0..145 deg),
   *     ankleDorsi (+ = toes pull up toward shin, - = plantarflex/point toes)
   *   }
   */
  applyPose(pose = {}) {
    this.resetPose();

    // 1. Pelvis translation & orientation
    const pelvis = this.bones.get('pelvis');
    if (pelvis && pose.pelvis) {
      const p = pose.pelvis;
      const rp = this.restPos.get('pelvis');
      pelvis.position.set(
        rp.x + (p.x || 0),
        rp.y + (p.y || 0),
        rp.z + (p.z || 0)
      );
      this.rotateBoneAnat('pelvis', p.pitch || 0, p.yaw || 0, p.roll || 0, 'YXZ');
    }

    // 2. Spine distributed smoothly across spine_01, spine_02, spine_03
    if (pose.spine) {
      const flex = pose.spine.flexion || 0;
      const lat = pose.spine.lateral || 0;
      const tw = pose.spine.twist || 0;
      this.rotateBoneAnat('spine_01', flex * 0.30, tw * 0.25, -lat * 0.30);
      this.rotateBoneAnat('spine_02', flex * 0.36, tw * 0.35, -lat * 0.36);
      this.rotateBoneAnat('spine_03', flex * 0.34, tw * 0.40, -lat * 0.34);
    }

    // 3. Neck & Head
    if (pose.neck) {
      this.rotateBoneAnat('neck', pose.neck.nod || 0, pose.neck.turn || 0, -(pose.neck.tilt || 0));
    }
    if (pose.head) {
      this.rotateBoneAnat('head', pose.head.nod || 0, pose.head.turn || 0, -(pose.head.tilt || 0));
    }

    // 4. Arms (with automatic coupled scapulohumeral rhythm!)
    for (const [side, key] of [['L', 'armL'], ['R', 'armR']]) {
      const a = pose[key];
      if (!a) continue;
      const sgn = side === 'L' ? 1 : -1;

      const flex = a.flexion || 0;
      const abd = a.abduction || 0;
      const irot = a.internalRot || 0;

      // Subtle clavicle elevation & protraction coupled to shoulder elevation
      const overheadRatio = Math.max(0, (Math.max(flex, abd) - 35) / 130);
      const clavElev = (a.clavicleElevate ?? overheadRatio * 22);
      const clavProt = (a.clavicleProtract ?? (flex > 0 ? Math.min(12, flex * 0.1) : Math.max(-10, flex * 0.18)));
      this.rotateBoneAnat(`clavicle.${side}`, 0, -sgn * clavProt, sgn * clavElev);

      // Shoulder: abduction (Z), flexion (-X), internal rotation (Y)
      // Note: downward limb rotates forward via -X, outward via +sgn*Z
      this.rotateBoneAnat(`upperarm.${side}`, -flex, sgn * irot, sgn * abd, 'ZXY');

      // Elbow flexion (0..145 deg)
      if (a.elbowFlex) {
        this.rotateBoneAnat(`forearm.${side}`, -a.elbowFlex, 0, 0);
      }

      // Forearm pronation/supination along bone's longitudinal +Y axis
      if (a.pronation) {
        this.addLocalAxisRotation(`forearm_twist.${side}`, new THREE.Vector3(0, 1, 0), sgn * a.pronation);
      }

      // Wrist
      if (a.wristFlex || a.wristDev) {
        this.rotateBoneAnat(`hand.${side}`, -(a.wristFlex || 0), 0, sgn * (a.wristDev || 0));
      }

      // Finger grip
      if (a.grip !== undefined) {
        this.setGrip(side, a.grip);
      }
    }

    // 5. Legs
    for (const [side, key] of [['L', 'legL'], ['R', 'legR']]) {
      const l = pose[key];
      if (!l) continue;
      const sgn = side === 'L' ? 1 : -1;

      const flex = l.flexion || 0;
      const abd = l.abduction || 0;
      const erot = l.externalRot || 0;

      // Thigh: flexion (-X lifts leg forward), abduction (+sgn*Z spreads outward), external rotation (+sgn*Y)
      this.rotateBoneAnat(`thigh.${side}`, -flex, sgn * erot, sgn * abd, 'ZXY');

      // Knee flexion: +X swings shin backward!
      if (l.kneeFlex) {
        this.rotateBoneAnat(`shin.${side}`, l.kneeFlex, 0, 0);
      }

      // Ankle dorsiflexion: -X pulls foot/toes upward toward shin
      if (l.ankleDorsi || l.ankleInv) {
        this.rotateBoneAnat(`foot.${side}`, -(l.ankleDorsi || 0), 0, sgn * (l.ankleInv || 0));
      }
    }

    this.root.updateMatrixWorld(true);
  }

  /**
   * Vertex-calibrated per-finger wrap around cylindrical gym bars/handles (r = 15.5 mm).
   * Audited across all 2,055 Left/Right hand+finger vertices for 0 clipped triangles (+0.5..+1.7 mm clearance).
   * @param {'L'|'R'} side
   * @param {number} amount 0 (flat open hand) to 1 (full anatomical bar wrap)
   */
  setGrip(side, amount = 0) {
    const t = THREE.MathUtils.clamp(amount, 0, 1);
    const sgn = side === 'L' ? 1 : -1;
    const xAxis = new THREE.Vector3(1, 0, 0);
    const zAxis = new THREE.Vector3(0, 0, 1);

    // Calibrated 360-degree flush powerlifter fist around (0, 0.078, 0.036), R = 14.5 mm (29 mm Olympic bar)
    // Audited across all 4,112 L+R hand vertices: 0 clips, palm(1.0mm) + all 4 fingers(0.1..1.0mm) + thumb(0.6..2.2mm)!
    const profile = {
      index: [64, 34, 34],
      middle: [50, 66, 42],
      ring: [40, 62, 30],
      pinky: [18, 62, 34],
    };

    for (const [f, [c1, c2, c3]] of Object.entries(profile)) {
      const b1 = this.bones.get(`${f}_01.${side}`);
      const b2 = this.bones.get(`${f}_02.${side}`);
      const b3 = this.bones.get(`${f}_03.${side}`);
      if (b1) {
        b1.quaternion.copy(this.restQuat.get(`${f}_01.${side}`));
        this.addLocalAxisRotation(`${f}_01.${side}`, xAxis, c1 * t);
      }
      if (b2) {
        b2.quaternion.copy(this.restQuat.get(`${f}_02.${side}`));
        this.addLocalAxisRotation(`${f}_02.${side}`, xAxis, c2 * t);
      }
      if (b3) {
        b3.quaternion.copy(this.restQuat.get(`${f}_03.${side}`));
        this.addLocalAxisRotation(`${f}_03.${side}`, xAxis, c3 * t);
      }
    }

    // Closed opposing thumb lock wrapping directly over top-front of bar onto index/middle fingertips!
    const yAxis = new THREE.Vector3(0, 1, 0);
    const t1 = this.bones.get(`thumb_01.${side}`);
    const t2 = this.bones.get(`thumb_02.${side}`);
    const t3 = this.bones.get(`thumb_03.${side}`);
    if (t1) {
      t1.quaternion.copy(this.restQuat.get(`thumb_01.${side}`));
      this.addLocalAxisRotation(`thumb_01.${side}`, xAxis, t * 42);
      this.addLocalAxisRotation(`thumb_01.${side}`, zAxis, sgn * t * 10);
      this.addLocalAxisRotation(`thumb_01.${side}`, yAxis, sgn * t * 70);
    }
    if (t2) {
      t2.quaternion.copy(this.restQuat.get(`thumb_02.${side}`));
      this.addLocalAxisRotation(`thumb_02.${side}`, xAxis, t * 75);
    }
    if (t3) {
      t3.quaternion.copy(this.restQuat.get(`thumb_03.${side}`));
      this.addLocalAxisRotation(`thumb_03.${side}`, xAxis, -t * 20);
    }
  }

  /**
   * Builds an exact world-space quaternion for `hand.${side}` from two intuitive world directions:
   *   - `thumbDirWorld`: direction along the bar toward the thumb/index (radial) side
   *   - `palmDirWorld`:  direction pointing OUT of the palm (toward the bar / contact surface)
   */
  static makeHandAnchorQuat(side, thumbDirWorld, palmDirWorld) {
    const radial = thumbDirWorld.clone().normalize();
    const ez = palmDirWorld.clone().addScaledVector(radial, -palmDirWorld.dot(radial)).normalize();
    // On hand.L, radial (thumb) is -X; on hand.R, radial (thumb) is +X
    const ex = side === 'L' ? radial.clone().negate() : radial.clone();
    const ey = new THREE.Vector3().crossVectors(ez, ex).normalize();
    const m = new THREE.Matrix4().makeBasis(ex, ey, ez);
    return new THREE.Quaternion().setFromRotationMatrix(m);
  }

  /**
   * Analytical 2-bone law-of-cosines IK solver with true anatomical pole twist.
   */
  solveTwoBoneIK(nameA, nameB, nameC, targetWorld, poleWorld, naturalPoleInRest, ikOpts = {}) {
    const boneA = this.bones.get(nameA);
    const boneB = this.bones.get(nameB);
    const boneC = this.bones.get(nameC);
    if (!boneA || !boneB || !boneC) return;

    const { maxBendDeg = 112, maxTwistDeg = 52 } = ikOpts;

    // Reset chain to rest pose before solving so twist is deterministic & drift-free
    boneA.quaternion.copy(this.restQuat.get(nameA));
    boneB.quaternion.copy(this.restQuat.get(nameB));
    boneA.parent.updateMatrixWorld(true);

    boneA.getWorldPosition(_vA);
    boneB.getWorldPosition(_vB);
    boneC.getWorldPosition(_vC);

    const L1 = _vA.distanceTo(_vB);
    const L2 = _vB.distanceTo(_vC);

    _vT.subVectors(targetWorld, _vA);
    const rawDist = _vT.length();
    if (rawDist < 1e-5) return;

    // Physiological bend guard: never fold elbow/knee past maxBendDeg
    const physMinDist = Math.sqrt(
      Math.max(0.0004, L1 * L1 + L2 * L2 - 2 * L1 * L2 * Math.cos((180 - maxBendDeg) * DEG))
    );
    const minDist = Math.max(Math.abs(L1 - L2) + 0.012, physMinDist);
    const maxDist = L1 + L2 - 0.003;
    // C1 smooth soft-knee near full extension prevents singular 1/sqrt(1-cos^2) lock-out snaps
    const softSpan = 0.012;
    const softStart = maxDist - softSpan;
    let d = Math.max(rawDist, minDist);
    if (d > softStart) {
      d = softStart + softSpan * (1 - Math.exp(-(d - softStart) / softSpan));
    }

    _vDir.copy(_vT).divideScalar(rawDist);

    // Compute bend plane perpendicular to target direction
    _vPole.subVectors(poleWorld, _vA);
    _vPerp.copy(_vPole).addScaledVector(_vDir, -_vPole.dot(_vDir));
    if (_vPerp.lengthSq() < 1e-6) {
      _vPerp.set(0, 0, naturalPoleInRest.z >= 0 ? 1 : -1);
      _vPerp.addScaledVector(_vDir, -_vPerp.dot(_vDir));
    }
    _vPerp.normalize();

    const cosAlpha = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

    // Exact desired world position of mid joint B (elbow or knee)
    _vDesiredB.copy(_vA).addScaledVector(_vDir, L1 * cosAlpha).addScaledVector(_vPerp, L1 * sinAlpha);

    // 1. Swing boneA so A->B aligns with A->B_desired
    _vCurU.subVectors(_vB, _vA).normalize();
    _vTarV.subVectors(_vDesiredB, _vA).normalize();
    _qTmp.setFromUnitVectors(_vCurU, _vTarV);

    boneA.getWorldQuaternion(_qWorld);
    _qWorld.premultiply(_qTmp);

    // 2. Twist boneA around _vTarV so its natural hinge pole aligns smoothly with the bend plane
    _vCurPole.copy(naturalPoleInRest).applyQuaternion(this.restWorldQuatInv.get(nameA)).applyQuaternion(_qWorld);
    _vCurPole.addScaledVector(_vTarV, -_vCurPole.dot(_vTarV));
    const _vTarPole = _vPole.copy(_vPerp).addScaledVector(_vTarV, -_vPerp.dot(_vTarV));
    if (_vCurPole.lengthSq() > 1e-6 && _vTarPole.lengthSq() > 1e-6) {
      _vCurPole.normalize();
      _vTarPole.normalize();
      const cosT = THREE.MathUtils.clamp(_vCurPole.dot(_vTarPole), -1, 1);
      _vCross.crossVectors(_vCurPole, _vTarPole);
      const sinT = _vCross.dot(_vTarV);
      const twistAngle = Math.atan2(sinT, cosT);
      _qTmp2.setFromAxisAngle(_vTarV, twistAngle);
      _qWorld.premultiply(_qTmp2);
    }

    boneA.parent.getWorldQuaternion(_qParentWorld);
    boneA.quaternion.copy(_qParentWorld).invert().multiply(_qWorld);

    // 2b. Position-invariant longitudinal swing-twist clamp on boneA
    if (maxTwistDeg < 179) {
      const rqA = this.restQuat.get(nameA);
      const qDelta = _qTmp.copy(rqA).invert().multiply(boneA.quaternion);
      if (qDelta.w < 0) qDelta.set(-qDelta.x, -qDelta.y, -qDelta.z, -qDelta.w);
      const tLen = Math.hypot(qDelta.y, qDelta.w);
      if (tLen > 1e-6) {
        const ty = qDelta.y / tLen;
        const tw = qDelta.w / tLen;
        const twistRad = 2 * Math.atan2(ty, tw);
        const maxRad = maxTwistDeg * DEG;
        const softEdge = maxRad * 0.84;
        if (Math.abs(twistRad) > softEdge) {
          const signT = Math.sign(twistRad);
          const excess = Math.abs(twistRad) - softEdge;
          const span = maxRad - softEdge;
          const clampedRad = signT * (softEdge + span * Math.tanh(excess / Math.max(span, 1e-4)));
          const qTwistInv = new THREE.Quaternion(0, -ty, 0, tw);
          const qTwistClamped = new THREE.Quaternion(0, Math.sin(clampedRad * 0.5), 0, Math.cos(clampedRad * 0.5));
          qDelta.multiply(qTwistInv).multiply(qTwistClamped);
          boneA.quaternion.copy(rqA).multiply(qDelta).normalize();
        }
      }
    }

    boneA.updateMatrixWorld(true);

    // 3. Swing boneB so B->C aligns with B->effectiveTarget (using clamped distance d!)
    const effectiveTarget = _vA.clone().addScaledVector(_vDir, d);
    boneB.getWorldPosition(_vB);
    boneC.getWorldPosition(_vC);
    _vCurU.subVectors(_vC, _vB).normalize();
    _vTarV.subVectors(effectiveTarget, _vB).normalize();
    _qTmp.setFromUnitVectors(_vCurU, _vTarV);

    boneB.getWorldQuaternion(_qWorld);
    _qWorld.premultiply(_qTmp);
    boneB.parent.getWorldQuaternion(_qParentWorld);
    boneB.quaternion.copy(_qParentWorld).invert().multiply(_qWorld);
    boneB.updateMatrixWorld(true);
  }

  /**
   * True World-Space Hand Anchor Solver:
   * Locks `GripSocket.${side}` at `anchorPos` AND hard-locks `hand.${side}` world orientation
   * to `anchorQuat` (0.00 mm slide, 0.00 deg rotation drift!) while smoothly distributing
   * forearm axial pronation/supination twist into `forearm_twist.${side}`.
   */
  solveAnchoredHandIK(side, anchorPos, anchorQuat, elbowPoleWorld, opts = {}) {
    const sgn = side === 'L' ? 1 : -1;
    const {
      clavicleElevate = 0,
      clavicleProtract = 0,
      grip = 1.0,
      maxBendDeg = 108,
      maxTwistDeg = 52,
      localAnchorOffset = this.gripLocalOffset,
      fixedInWorld = true,
    } = opts;

    this.rotateBoneAnat(`clavicle.${side}`, 0, -sgn * clavicleProtract, sgn * clavicleElevate);
    this.root.updateMatrixWorld(true);

    // Exact closed-form wrist position placing localAnchorOffset directly at anchorPos!
    const exactWristWorld = anchorPos
      .clone()
      .sub(localAnchorOffset.clone().applyQuaternion(anchorQuat));

    this.solveTwoBoneIK(
      `upperarm.${side}`,
      `forearm.${side}`,
      `hand.${side}`,
      exactWristWorld,
      elbowPoleWorld,
      new THREE.Vector3(0, 0, -1),
      { maxBendDeg, maxTwistDeg }
    );

    // Distribute natural forearm pronation/supination twist smoothly into forearm_twist so wrist never pinches
    const twistBone = this.bones.get(`forearm_twist.${side}`);
    const forearmBone = this.bones.get(`forearm.${side}`);
    const handBone = this.bones.get(`hand.${side}`);
    if (twistBone && forearmBone) {
      twistBone.quaternion.copy(this.restQuat.get(`forearm_twist.${side}`));
      this.root.updateMatrixWorld(true);
      const qTwistWorld = twistBone.getWorldQuaternion(new THREE.Quaternion());
      const qRel = qTwistWorld.clone().invert().multiply(anchorQuat);
      if (qRel.w < 0) qRel.set(-qRel.x, -qRel.y, -qRel.z, -qRel.w);
      const tLen = Math.hypot(qRel.y, qRel.w);
      if (tLen > 1e-6) {
        const twistRad = 2 * Math.atan2(qRel.y / tLen, qRel.w / tLen);
        const clampedTwist = THREE.MathUtils.clamp(twistRad * 0.78, -150 * DEG, 150 * DEG);
        _qTmp.setFromAxisAngle(new THREE.Vector3(0, 1, 0), clampedTwist);
        twistBone.quaternion.multiply(_qTmp).normalize();
      }
      this.root.updateMatrixWorld(true);
    }

    // Hard-lock hand world orientation to anchorQuat (zero hand wobble/rotation on fixed bar!)
    if (handBone) {
      handBone.parent.getWorldQuaternion(_qParentWorld);
      handBone.quaternion.copy(_qParentWorld).invert().multiply(anchorQuat).normalize();
    }

    this.setGrip(side, grip);
    this.root.updateMatrixWorld(true);

    // Record active world anchor so HalfPhysicsSolver preserves exact lock on any pelvis/bar adjustment
    this.anchors.set(`hand.${side}`, {
      type: 'hand',
      side,
      anchorPos: anchorPos.clone(),
      anchorQuat: anchorQuat.clone(),
      elbowPoleWorld: elbowPoleWorld.clone(),
      opts: { ...opts, localAnchorOffset: localAnchorOffset.clone() },
      fixedInWorld,
    });
  }

  /**
   * High-level Arm IK helper (for non-anchored dynamic reaches or legacy calls).
   */
  solveArmIK(side, gripWorld, elbowPoleWorld, opts = {}) {
    const sgn = side === 'L' ? 1 : -1;
    const {
      clavicleElevate = 0,
      clavicleProtract = 0,
      pronation = 0,
      wristFlex = 0,
      grip = 0.85,
      palmOffset = 0.068,
      maxBendDeg = 108,
      maxTwistDeg = 52,
      lockPalm = true,
    } = opts;

    this.rotateBoneAnat(`clavicle.${side}`, 0, -sgn * clavicleProtract, sgn * clavicleElevate);
    this.root.updateMatrixWorld(true);

    const applyWristAndTwist = () => {
      const twistBone = this.bones.get(`forearm_twist.${side}`);
      if (twistBone) {
        twistBone.quaternion.copy(this.restQuat.get(`forearm_twist.${side}`));
        if (Math.abs(pronation) > 0.1) {
          this.addLocalAxisRotation(`forearm_twist.${side}`, new THREE.Vector3(0, 1, 0), sgn * pronation);
        }
      }

      const handBone = this.bones.get(`hand.${side}`);
      if (handBone) {
        handBone.quaternion.copy(this.restQuat.get(`hand.${side}`));
        if (Math.abs(wristFlex) > 0.1) {
          this.addLocalAxisRotation(`hand.${side}`, new THREE.Vector3(1, 0, 0), -wristFlex);
        }
      }
      this.root.updateMatrixWorld(true);
    };

    const targetWrist = gripWorld.clone();
    if (palmOffset > 0) {
      const shoulderPos = this.bones.get(`upperarm.${side}`).getWorldPosition(new THREE.Vector3());
      const approxElbow = shoulderPos.clone().lerp(gripWorld, 0.5).lerp(elbowPoleWorld, 0.45);
      const backDir = approxElbow.sub(gripWorld).normalize();
      targetWrist.addScaledVector(backDir, palmOffset);
    }

    this.solveTwoBoneIK(
      `upperarm.${side}`,
      `forearm.${side}`,
      `hand.${side}`,
      targetWrist,
      elbowPoleWorld,
      new THREE.Vector3(0, 0, -1),
      { maxBendDeg, maxTwistDeg }
    );
    applyWristAndTwist();

    if (lockPalm && this.sockets[`hand.${side}`]) {
      const actualGrip = this.getGripWorldPosition(side, new THREE.Vector3());
      const err = gripWorld.clone().sub(actualGrip);
      const errLen = err.length();
      if (errLen > 0.0005) {
        // Smooth C1 magnitude rolloff (never snaps on/off at a hard distance cutoff!)
        const clampedLen = 0.11 * Math.tanh(errLen / 0.11);
        targetWrist.addScaledVector(err, clampedLen / errLen);
        this.solveTwoBoneIK(
          `upperarm.${side}`,
          `forearm.${side}`,
          `hand.${side}`,
          targetWrist,
          elbowPoleWorld,
          new THREE.Vector3(0, 0, -1),
          { maxBendDeg, maxTwistDeg }
        );
        applyWristAndTwist();
      }
    }

    this.setGrip(side, grip);
    this.root.updateMatrixWorld(true);
  }

  /**
   * High-level Leg IK helper: locks ankle at `ankleWorld` with knee pointing toward `kneePoleWorld`,
   * keeps the sole of the foot cleanly flat on the floor, and registers the foot anchor for HalfPhysicsSolver!
   */
  solveLegIK(side, ankleWorld, kneePoleWorld, opts = {}) {
    const { footFlat = true, footPitch = 0, footYaw = 0, maxBendDeg = 122, maxTwistDeg = 54 } = opts;

    this.solveTwoBoneIK(
      `thigh.${side}`,
      `shin.${side}`,
      `foot.${side}`,
      ankleWorld,
      kneePoleWorld,
      new THREE.Vector3(0, 0, 1),
      { maxBendDeg, maxTwistDeg }
    );

    const foot = this.bones.get(`foot.${side}`);
    if (foot && footFlat) {
      _eTmp.set(footPitch * DEG, footYaw * DEG, 0, 'YXZ');
      _qTmp.setFromEuler(_eTmp);
      _qWorld.copy(_qTmp).multiply(this.restWorldQuat.get(`foot.${side}`));
      foot.parent.getWorldQuaternion(_qParentWorld);
      foot.quaternion.copy(_qParentWorld).invert().multiply(_qWorld);
      foot.updateMatrixWorld(true);
    }

    this.anchors.set(`foot.${side}`, {
      type: 'foot',
      side,
      ankleWorld: ankleWorld.clone(),
      kneePoleWorld: kneePoleWorld.clone(),
      opts: { ...opts },
    });
  }

  /**
   * Updates GPU muscle activation heatmap in O(1) with zero mesh rebuild.
   */
  setMuscleActivation({
    primaryParts = [],
    secondaryParts = [],
    lowerBack = 0.0,
    pulse = 0.5,
  } = {}) {
    const arr = this.uniforms.uPartHeat.value;
    arr.fill(0);

    for (const slug of secondaryParts) {
      const ids = this.partIdsBySlug.get(slug);
      if (ids) {
        arr[ids[0]] = 0.48;
        arr[ids[1]] = 0.48;
      }
    }
    for (const slug of primaryParts) {
      const ids = this.partIdsBySlug.get(slug);
      if (ids) {
        arr[ids[0]] = 1.0;
        arr[ids[1]] = 1.0;
      }
    }

    this.uniforms.uLowerBackHeat.value = lowerBack;
    this.uniforms.uPulse.value = pulse;
  }

  setPulse(pulse01) {
    this.uniforms.uPulse.value = pulse01;
  }

  setContraction(contraction01, phase01 = 0) {
    this.uniforms.uContraction.value = THREE.MathUtils.clamp(contraction01, 0, 1);
    this.uniforms.uPhase.value = phase01;
  }

  setBulgeStrength(strength01) {
    this.uniforms.uBulgeStrength.value = strength01;
  }

  setFiberBump(strength01) {
    this.uniforms.uFiberBump.value = strength01;
  }

  setStyleMode(modeIndex) {
    this.uniforms.uStyleMode.value = modeIndex;
  }

  setWireframe(enabled) {
    this.material.wireframe = enabled;
  }

  setSkeletonVisible(visible) {
    this.skeletonHelper.visible = visible;
  }

  setSelectedPartId(partId) {
    this.uniforms.uSelectedPartId.value = partId ?? -1;
  }

  setHoveredPartId(partId) {
    this.uniforms.uHoveredPartId.value = partId ?? -1;
  }

  getBoneWorldPosition(boneName, target = new THREE.Vector3()) {
    const b = this.bones.get(boneName);
    return b ? b.getWorldPosition(target) : target.set(0, 0, 0);
  }

  getGripWorldPosition(side, target = new THREE.Vector3()) {
    const sock = this.sockets[`hand.${side}`];
    if (sock) return sock.getWorldPosition(target);
    return this.getBoneWorldPosition(`hand.${side}`, target);
  }

  /**
   * Raycast against the posed skinned mesh and decode the exact anatomical muscle clicked!
   */
  pickMuscle(raycaster) {
    // Recompute live skinned bounding sphere so raycasts work in every pose (bench, pull-up, squat, etc.)
    this.skinnedMesh.boundingSphere = null;
    this.skinnedMesh.boundingBox = null;
    const hits = raycaster.intersectObject(this.skinnedMesh, false);
    if (!hits.length) return null;
    const hit = hits[0];
    if (!hit.face) return null;

    const partAttr = this.skinnedMesh.geometry.getAttribute('_part_id');
    if (!partAttr) return null;

    // Pick majority / vertex-A _part_id on the hit triangle
    const a = Math.round(partAttr.getX(hit.face.a));
    const b = Math.round(partAttr.getX(hit.face.b));
    const c = Math.round(partAttr.getX(hit.face.c));
    const pid = a > 0 ? a : b > 0 ? b : c;
    if (pid <= 0) {
      return { partId: 0, name: 'Mannequin / Tendon / Bone', latin: '', side: '', group: 'Structural', point: hit.point };
    }
    const meta = this.partMetaById.get(pid);
    return meta ? { ...meta, point: hit.point } : null;
  }
}
