import * as THREE from 'three';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _v4 = new THREE.Vector3();
const _q = new THREE.Quaternion();

/**
 * Exact shortest distance between 3D line segments (p1, q1) and (p2, q2).
 * Based on Christer Ericson's Real-Time Collision Detection algorithm.
 */
export function segmentSegmentDistSq(p1, q1, p2, q2) {
  const d1x = q1.x - p1.x, d1y = q1.y - p1.y, d1z = q1.z - p1.z;
  const d2x = q2.x - p2.x, d2y = q2.y - p2.y, d2z = q2.z - p2.z;
  const rx = p1.x - p2.x, ry = p1.y - p2.y, rz = p1.z - p2.z;

  const a = d1x * d1x + d1y * d1y + d1z * d1z;
  const e = d2x * d2x + d2y * d2y + d2z * d2z;
  const f = d2x * rx + d2y * ry + d2z * rz;

  let s = 0, t = 0;
  const EPS = 1e-8;

  if (a <= EPS && e <= EPS) {
    return rx * rx + ry * ry + rz * rz;
  }
  if (a <= EPS) {
    t = THREE.MathUtils.clamp(f / e, 0, 1);
  } else {
    const c = d1x * rx + d1y * ry + d1z * rz;
    if (e <= EPS) {
      s = THREE.MathUtils.clamp(-c / a, 0, 1);
    } else {
      const b = d1x * d2x + d1y * d2y + d1z * d2z;
      const denom = a * e - b * b;
      s = denom !== 0 ? THREE.MathUtils.clamp((b * f - c * e) / denom, 0, 1) : 0;
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = THREE.MathUtils.clamp(-c / a, 0, 1);
      } else if (t > 1) {
        t = 1;
        s = THREE.MathUtils.clamp((b - c) / a, 0, 1);
      }
    }
  }

  const c1x = p1.x + d1x * s, c1y = p1.y + d1y * s, c1z = p1.z + d1z * s;
  const c2x = p2.x + d2x * t, c2y = p2.y + d2y * t, c2z = p2.z + d2z * t;
  const dx = c1x - c2x, dy = c1y - c2y, dz = c1z - c2z;
  return dx * dx + dy * dy + dz * dz;
}

export function capsuleCapsuleClearance(capA, capB) {
  const dist = Math.sqrt(segmentSegmentDistSq(capA.a, capA.b, capB.a, capB.b));
  return dist - (capA.r + capB.r);
}

/**
 * Signed distance from a point to an axis-aligned box (negative = inside box).
 */
export function pointBoxSignedDist(p, min, max) {
  const cx = THREE.MathUtils.clamp(p.x, min.x, max.x);
  const cy = THREE.MathUtils.clamp(p.y, min.y, max.y);
  const cz = THREE.MathUtils.clamp(p.z, min.z, max.z);
  const dx = p.x - cx, dy = p.y - cy, dz = p.z - cz;
  const outsideDist = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (outsideDist > 0) return outsideDist;
  // Inside box: return negative distance to nearest face
  const dMinX = p.x - min.x, dMaxX = max.x - p.x;
  const dMinY = p.y - min.y, dMaxY = max.y - p.y;
  const dMinZ = p.z - min.z, dMaxZ = max.z - p.z;
  return -Math.min(dMinX, dMaxX, dMinY, dMaxY, dMinZ, dMaxZ);
}

/**
 * Sampled clearance between a capsule segment (a..b, radius r) and an AABB.
 */
export function capsuleBoxClearance(cap, box) {
  let minClear = Infinity;
  const samples = 5;
  for (let i = 0; i <= samples; i++) {
    const u = i / samples;
    _v1.lerpVectors(cap.a, cap.b, u);
    const sd = pointBoxSignedDist(_v1, box.min, box.max) - cap.r;
    if (sd < minClear) minClear = sd;
  }
  return minClear;
}

/**
 * Computes exact anatomical body capsules from a live posed `HumanBodyRig`.
 * Radii are calibrated directly against vertex surface measurements of
 * `public/models/human_body_rigged.glb`.
 */
export function buildBodyCapsules(rig) {
  const p = (name) => rig.getBoneWorldPosition(name, new THREE.Vector3());

  const pelvis = p('pelvis');
  const spine1 = p('spine_01');
  const spine2 = p('spine_02');
  const spine3 = p('spine_03');
  const neck = p('neck');
  const head = p('head');

  // Head crown extends ~0.15 m above head bone along head +Y
  const headBone = rig.bones.get('head');
  const headUp = new THREE.Vector3(0, 1, 0);
  if (headBone) {
    headBone.getWorldQuaternion(_q);
    headUp.applyQuaternion(_q).normalize();
  }
  const headCenter = head.clone().addScaledVector(headUp, 0.062);

  const uL = p('upperarm.L'), fL = p('forearm.L'), hL = p('hand.L');
  const uR = p('upperarm.R'), fR = p('forearm.R'), hR = p('hand.R');
  const gL = rig.getGripWorldPosition('L', new THREE.Vector3());
  const gR = rig.getGripWorldPosition('R', new THREE.Vector3());

  const thL = p('thigh.L'), shL = p('shin.L'), ftL = p('foot.L'), toL = p('toes.L');
  const thR = p('thigh.R'), shR = p('shin.R'), ftR = p('foot.R'), toR = p('toes.R');

  // Slight inset from joints on limb capsules so adjacent parent/child bones don't self-flag
  const inset = (a, b, fracA = 0.12, fracB = 0.12) => ({
    a: a.clone().lerp(b, fracA),
    b: b.clone().lerp(a, fracB),
  });

  const capsules = {
    head: { name: 'head', a: headCenter.clone(), b: headCenter.clone().addScaledVector(headUp, 0.015), r: 0.092 },
    neck: { name: 'neck', a: neck.clone(), b: head.clone(), r: 0.058 },
    chest: { name: 'chest', a: spine2.clone().lerp(spine3, 0.35), b: spine3.clone().lerp(neck, 0.45), r: 0.118 },
    midTorso: { name: 'midTorso', a: spine1.clone(), b: spine2.clone(), r: 0.108 },
    pelvis: { name: 'pelvis', a: pelvis.clone().lerp(thL, 0.35), b: pelvis.clone().lerp(thR, 0.35), r: 0.102 },

    upperArmL: { name: 'upperArm.L', ...inset(uL, fL, 0.18, 0.12), r: 0.048 },
    upperArmR: { name: 'upperArm.R', ...inset(uR, fR, 0.18, 0.12), r: 0.048 },
    forearmL: { name: 'forearm.L', ...inset(fL, hL, 0.14, 0.10), r: 0.038 },
    forearmR: { name: 'forearm.R', ...inset(fR, hR, 0.14, 0.10), r: 0.038 },
    handL: { name: 'hand.L', a: hL.clone(), b: gL.clone(), r: 0.034 },
    handR: { name: 'hand.R', a: hR.clone(), b: gR.clone(), r: 0.034 },

    thighL: { name: 'thigh.L', ...inset(thL, shL, 0.16, 0.12), r: 0.068 },
    thighR: { name: 'thigh.R', ...inset(thR, shR, 0.16, 0.12), r: 0.068 },
    shinL: { name: 'shin.L', ...inset(shL, ftL, 0.12, 0.14), r: 0.046 },
    shinR: { name: 'shin.R', ...inset(shR, ftR, 0.12, 0.14), r: 0.046 },
    kneeL: { name: 'knee.L', a: shL.clone(), b: shL.clone(), r: 0.056 },
    kneeR: { name: 'knee.R', a: shR.clone(), b: shR.clone(), r: 0.056 },
    footL: { name: 'foot.L', a: ftL.clone(), b: toL.clone(), r: 0.036 },
    footR: { name: 'foot.R', a: ftR.clone(), b: toR.clone(), r: 0.036 },
  };

  return capsules;
}

/**
 * Extracts world-space collision primitives for the currently active gym equipment.
 */
export function buildEquipmentColliders(equipment, kind) {
  if (equipment?.root?.updateMatrixWorld) {
    equipment.root.updateMatrixWorld(true);
  }
  const mod = equipment?.getModuleForKind?.(kind);
  if (mod && typeof mod.getColliders === 'function') {
    const res = mod.getColliders(kind, equipment) || {};
    return {
      boxes: Array.isArray(res.boxes) ? res.boxes : [],
      capsules: Array.isArray(res.capsules) ? res.capsules : [],
      customAudit: typeof res.audit === 'function' ? res.audit : null,
      fromModule: true,
    };
  }

  const boxes = [];
  const capsules = [];

  const isFlatBench =
    kind === 'benchPress' ||
    kind === 'benchFlatBarbell' ||
    kind === 'benchDumbbells' ||
    kind === 'benchOnly';
  const isLegacySeatMachine =
    kind === 'legExtensionMachine' ||
    kind === 'legCurlMachine' ||
    kind === 'legPressMachine' ||
    kind === 'cableRow';
  const isAngledBench =
    kind === 'benchInclinePress' ||
    kind === 'benchInclineDumbbells' ||
    kind === 'benchDeclinePress' ||
    kind === 'benchDeclineDumbbells';
  const isBenchBar =
    kind === 'benchPress' ||
    kind === 'benchFlatBarbell' ||
    kind === 'benchInclinePress' ||
    kind === 'benchDeclinePress';
  const isBenchDB =
    kind === 'benchDumbbells' || kind === 'benchInclineDumbbells' || kind === 'benchDeclineDumbbells';

  if (kind === 'dipTower') {
    // Minimal floating parallel dip handles (X = ±0.30, Y = 1.08, Z = -0.12..+0.28, r = 15.5 mm)
    capsules.push(
      { name: 'dipHandle.L', a: new THREE.Vector3(0.30, 1.08, -0.12), b: new THREE.Vector3(0.30, 1.08, 0.28), r: 0.0155, side: 'L' },
      { name: 'dipHandle.R', a: new THREE.Vector3(-0.30, 1.08, -0.12), b: new THREE.Vector3(-0.30, 1.08, 0.28), r: 0.0155, side: 'R' }
    );
  } else if (kind === 'pullupRig') {
    capsules.push({
      name: 'pullupBar',
      a: new THREE.Vector3(-0.70, 2.18, 0.16),
      b: new THREE.Vector3(0.70, 2.18, 0.16),
      r: 0.021,
    });
  } else if (isLegacySeatMachine) {
    // Calibrated real-GLB seat surface heights (never hardcoded to flat bench 0.46 m!)
    const seatSpec =
      kind === 'legPressMachine'
        ? { topY: 0.296, zMin: 0.05, zMax: 0.46, halfW: 0.19 }
        : kind === 'cableRow'
          ? { topY: 0.462, zMin: -0.41, zMax: 0.49, halfW: 0.13 }
          : kind === 'legExtensionMachine'
            ? { topY: 0.580, zMin: -0.28, zMax: 0.48, halfW: 0.22 }
            : { topY: 0.620, zMin: -0.58, zMax: 0.75, halfW: 0.22 };
    boxes.push({
      name: 'seatPad',
      min: new THREE.Vector3(-seatSpec.halfW, seatSpec.topY - 0.068, seatSpec.zMin),
      max: new THREE.Vector3(seatSpec.halfW, seatSpec.topY, seatSpec.zMax),
    });
  } else if (isFlatBench || isAngledBench) {
    if (isFlatBench) {
      boxes.push({
        name: 'benchPad',
        min: new THREE.Vector3(-0.155, 0.46 - 0.068, -0.73),
        max: new THREE.Vector3(0.155, 0.46, 0.45),
      });
    }
    if (isBenchBar) {
      const bp = equipment.benchRig.barbell.position;
      capsules.push({
        name: 'barbellShaft',
        a: new THREE.Vector3(-0.70, bp.y, bp.z),
        b: new THREE.Vector3(0.70, bp.y, bp.z),
        r: 0.015,
      });
    } else if (isBenchDB) {
      for (const [side, db] of [['L', equipment.dumbbells.left], ['R', equipment.dumbbells.right]]) {
        if (!db || !db.visible) continue;
        db.updateWorldMatrix(true, false);
        const headA = new THREE.Vector3(0, 0, 0.105).applyMatrix4(db.matrixWorld);
        const headB = new THREE.Vector3(0, 0, -0.105).applyMatrix4(db.matrixWorld);
        capsules.push(
          { name: `dumbbellHeadA.${side}`, a: headA, b: headA.clone(), r: 0.064, side },
          { name: `dumbbellHeadB.${side}`, a: headB, b: headB.clone(), r: 0.064, side }
        );
      }
    }
  } else if (
    kind === 'squatRack' ||
    kind === 'deadliftPlatform' ||
    kind === 'freeBarbell' ||
    kind === 'floorMatBarbell' ||
    kind === 'cablePulldown'
  ) {
    const bp = equipment.powerRig.barbell.position;
    capsules.push({
      name: 'barbellShaft',
      a: new THREE.Vector3(-0.70, bp.y, bp.z),
      b: new THREE.Vector3(0.70, bp.y, bp.z),
      r: 0.015,
    });
  } else if (kind === 'dumbbells') {
    for (const [side, db] of [['L', equipment.dumbbells.left], ['R', equipment.dumbbells.right]]) {
      if (!db || !db.visible) continue;
      db.updateWorldMatrix(true, false);
      const headA = new THREE.Vector3(0, 0, 0.105).applyMatrix4(db.matrixWorld);
      const headB = new THREE.Vector3(0, 0, -0.105).applyMatrix4(db.matrixWorld);
      capsules.push({
        name: `dumbbellHeadA.${side}`,
        a: headA,
        b: headA.clone(),
        r: 0.064,
        side,
      });
      capsules.push({
        name: `dumbbellHeadB.${side}`,
        a: headB,
        b: headB.clone(),
        r: 0.064,
        side,
      });
    }
  }

  return { boxes, capsules, customAudit: null, fromModule: false };
}

/**
 * Runs a full physical collision & penetration audit on the current posed rig + equipment.
 *
 * Returns:
 *   {
 *     collisions: Array<{ pair: string, penetrationMm: number }>,
 *     minClearanceMm: number,
 *     ok: boolean
 *   }
 *
 * Note: Intentional contact zones (e.g. hands gripping bar/dumbbells, feet on floor)
 * are excluded from collision flags, while penetrations into forbidden surfaces
 * (barbell into chest/neck/shins, dumbbells into thighs/torso/delts/head, body below
 * floor, head into pullup bar, spine into bench pad, limbs into torso) are strictly checked!
 */
export function auditCollisions(rig, equipment, kind = 'none', toleranceM = -0.008) {
  const body = buildBodyCapsules(rig);
  const eq = buildEquipmentColliders(equipment, kind);
  const collisions = [];
  let minClearance = Infinity;

  const check = (pair, clearanceM) => {
    if (clearanceM < minClearance) minClearance = clearanceM;
    if (clearanceM < toleranceM) {
      collisions.push({
        pair,
        penetrationMm: Math.round(-clearanceM * 1000),
      });
    }
  };

  // 1. Floor penetration check (Y >= 0 for all segments; GLB toe bone sits 0.018m above real sole at Y=0.004m)
  for (const cap of Object.values(body)) {
    const lowY = Math.min(cap.a.y, cap.b.y) - (cap.name.startsWith('foot') ? 0.018 : cap.r * 0.75);
    check(`${cap.name} vs floor`, lowY);
  }

  // 2. Self-collision checks (non-adjacent body pairs!)
  const selfPairs = [
    ['handL', 'head'], ['handR', 'head'],
    ['handL', 'chest'], ['handR', 'chest'],
    ['handL', 'midTorso'], ['handR', 'midTorso'],
    ['handL', 'thighL'], ['handR', 'thighR'],
    ['forearmL', 'chest'], ['forearmR', 'chest'],
    ['forearmL', 'midTorso'], ['forearmR', 'midTorso'],
    ['forearmL', 'head'], ['forearmR', 'head'],
    ['kneeL', 'kneeR'],
    ['thighL', 'thighR'],
    ['handL', 'handR'],
  ];
  for (const [kA, kB] of selfPairs) {
    check(`${body[kA].name} vs ${body[kB].name}`, capsuleCapsuleClearance(body[kA], body[kB]));
  }

  // 3. Equipment-specific collision checks
  if (eq.fromModule) {
    if (eq.customAudit) {
      eq.customAudit(body, check, {
        boxes: eq.boxes,
        capsules: eq.capsules,
        capsuleCapsuleClearance,
        capsuleBoxClearance,
        equipment,
        kind,
      });
    } else {
      const defaultKeys = ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'thighL', 'thighR', 'shinL', 'shinR'];
      for (const box of eq.boxes) {
        const exclude = new Set(box.excludeKeys || []);
        const keys = box.checkKeys || defaultKeys;
        const margin = typeof box.margin === 'number' ? box.margin : 0;
        for (const k of keys) {
          if (exclude.has(k) || !body[k]) continue;
          check(`${body[k].name} vs ${box.name || 'equipmentBox'}`, capsuleBoxClearance(body[k], box) + margin);
        }
      }
      for (const cap of eq.capsules) {
        const exclude = new Set(cap.excludeKeys || []);
        const keys = cap.checkKeys || defaultKeys;
        const margin = typeof cap.margin === 'number' ? cap.margin : 0;
        for (const k of keys) {
          if (exclude.has(k) || !body[k]) continue;
          check(`${body[k].name} vs ${cap.name || 'equipmentCap'}`, capsuleCapsuleClearance(body[k], cap) + margin);
        }
      }
    }
  } else if (kind === 'dipTower') {
    for (const handle of eq.capsules) {
      check(`chest vs ${handle.name}`, capsuleCapsuleClearance(body.chest, handle));
      check(`midTorso vs ${handle.name}`, capsuleCapsuleClearance(body.midTorso, handle));
      check(`pelvis vs ${handle.name}`, capsuleCapsuleClearance(body.pelvis, handle));
      check(`thighL vs ${handle.name}`, capsuleCapsuleClearance(body.thighL, handle));
      check(`thighR vs ${handle.name}`, capsuleCapsuleClearance(body.thighR, handle));
    }
    // Wrist must stay cleanly ON/ABOVE minimal dip handle (Y >= 1.08 + 0.015) so hands never poke beneath the bar!
    check('wrist.L above dipHandle', body.handL.a.y - 1.095);
    check('wrist.R above dipHandle', body.handR.a.y - 1.095);
  } else if (kind === 'pullupRig') {
    const bar = eq.capsules[0];
    if (bar) {
      check('head vs pullupBar', capsuleCapsuleClearance(body.head, bar));
      check('neck vs pullupBar', capsuleCapsuleClearance(body.neck, bar));
      check('chest vs pullupBar', capsuleCapsuleClearance(body.chest, bar));
    }
  } else if (
    kind === 'legExtensionMachine' ||
    kind === 'legCurlMachine' ||
    kind === 'legPressMachine' ||
    kind === 'cableRow'
  ) {
    const pad = eq.boxes[0];
    if (pad) {
      const cap = body.pelvis;
      const lowY = Math.min(cap.a.y, cap.b.y) - cap.r;
      check(`${cap.name} vs seatPad`, lowY - (pad.max.y - 0.020));
    }
  } else if (
    kind === 'benchPress' ||
    kind === 'benchFlatBarbell' ||
    kind === 'benchDumbbells' ||
    kind === 'benchOnly' ||
    kind === 'benchInclinePress' ||
    kind === 'benchInclineDumbbells' ||
    kind === 'benchDeclinePress' ||
    kind === 'benchDeclineDumbbells'
  ) {
    const pad = eq.boxes[0];
    if (pad) {
      for (const k of ['head', 'chest', 'midTorso', 'pelvis']) {
        const cap = body[k];
        const effR = k === 'chest' ? cap.r - 0.022 : cap.r;
        const lowY = Math.min(cap.a.y, cap.b.y) - effR;
        check(`${cap.name} vs benchPad`, lowY - (pad.max.y - 0.014));
      }
    }
    if (
      kind === 'benchPress' ||
      kind === 'benchFlatBarbell' ||
      kind === 'benchInclinePress' ||
      kind === 'benchDeclinePress'
    ) {
      const bar = eq.capsules[0];
      if (bar) {
        check('head vs barbell', capsuleCapsuleClearance(body.head, bar));
        check('neck vs barbell', capsuleCapsuleClearance(body.neck, bar));
        check('chest vs barbell', capsuleCapsuleClearance(body.chest, bar));
        check('midTorso vs barbell', capsuleCapsuleClearance(body.midTorso, bar));
      }
    } else if (
      kind === 'benchDumbbells' ||
      kind === 'benchInclineDumbbells' ||
      kind === 'benchDeclineDumbbells'
    ) {
      for (const headCap of eq.capsules) {
        for (const k of ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'thighL', 'thighR']) {
          check(`${headCap.name} vs ${body[k].name}`, capsuleCapsuleClearance(headCap, body[k]));
        }
      }
      const leftHeads = eq.capsules.filter((c) => c.side === 'L');
      const rightHeads = eq.capsules.filter((c) => c.side === 'R');
      for (const lCap of leftHeads) {
        for (const rCap of rightHeads) {
          check(`${lCap.name} vs ${rCap.name}`, capsuleCapsuleClearance(lCap, rCap));
        }
      }
    }
  } else if (kind === 'squatRack') {
    const bar = eq.capsules[0];
    if (bar) {
      check('head vs barbell', capsuleCapsuleClearance(body.head, bar));
      check('neck vs barbell', capsuleCapsuleClearance(body.neck, bar));
    }
  } else if (
    kind === 'deadliftPlatform' ||
    kind === 'freeBarbell' ||
    kind === 'floorMatBarbell' ||
    kind === 'cablePulldown'
  ) {
    const bar = eq.capsules[0];
    if (bar) {
      if (kind !== 'cablePulldown') {
        check('barbellPlates vs floor', bar.a.y - 0.225);
      }
      const keys =
        kind === 'freeBarbell' || kind === 'floorMatBarbell' || kind === 'cablePulldown'
          ? ['shinL', 'shinR', 'kneeL', 'kneeR', 'thighL', 'thighR', 'pelvis', 'midTorso', 'chest', 'neck', 'head']
          : ['shinL', 'shinR', 'kneeL', 'kneeR', 'thighL', 'thighR'];
      for (const k of keys) {
        check(`${body[k].name} vs barbell`, capsuleCapsuleClearance(body[k], bar));
      }
    }
  } else if (kind === 'dumbbells') {
    for (const headCap of eq.capsules) {
      for (const k of ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'thighL', 'thighR', 'upperArmL', 'upperArmR']) {
        check(`${headCap.name} vs ${body[k].name}`, capsuleCapsuleClearance(headCap, body[k]));
      }
    }
    const leftHeads = eq.capsules.filter((c) => c.side === 'L');
    const rightHeads = eq.capsules.filter((c) => c.side === 'R');
    for (const lCap of leftHeads) {
      for (const rCap of rightHeads) {
        check(`${lCap.name} vs ${rCap.name}`, capsuleCapsuleClearance(lCap, rCap));
      }
    }
  }

  return {
    collisions,
    minClearanceMm: Math.round(minClearance * 1000),
    ok: collisions.length === 0,
  };
}

/**
 * Optional 3D wireframe visual overlay of the live anatomical collision capsules
 * (can be toggled on in the studio to visually verify clearances!).
 */
export class CollisionDebugOverlay {
  constructor(parentScene) {
    this.group = new THREE.Group();
    this.group.name = 'CollisionDebugOverlay';
    this.group.visible = false;
    parentScene.add(this.group);

    this.okMat = new THREE.MeshBasicMaterial({
      color: 0x3ee69a,
      wireframe: true,
      transparent: true,
      opacity: 0.24,
    });
    this.hitMat = new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      wireframe: true,
      transparent: true,
      opacity: 0.65,
    });
    this.meshes = new Map();
  }

  setVisible(vis) {
    this.group.visible = vis;
  }

  update(rig, equipment, kind, auditResult) {
    if (!this.group.visible) return;
    const body = buildBodyCapsules(rig);
    const collidingNames = new Set();
    for (const c of auditResult?.collisions || []) {
      const parts = c.pair.split(' vs ');
      parts.forEach((n) => collidingNames.add(n));
    }

    for (const [key, cap] of Object.entries(body)) {
      let mesh = this.meshes.get(key);
      const len = cap.a.distanceTo(cap.b);
      if (!mesh) {
        mesh = new THREE.Mesh(new THREE.CapsuleGeometry(cap.r, Math.max(0.001, len), 4, 10), this.okMat);
        this.group.add(mesh);
        this.meshes.set(key, mesh);
      }
      mesh.material = collidingNames.has(cap.name) ? this.hitMat : this.okMat;
      mesh.position.lerpVectors(cap.a, cap.b, 0.5);
      if (len > 1e-4) {
        _v2.subVectors(cap.b, cap.a).normalize();
        mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v2);
      } else {
        mesh.quaternion.identity();
      }
    }
  }
}
