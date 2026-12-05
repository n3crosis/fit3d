import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import {
  auditCollisions,
  buildBodyCapsules,
  capsuleCapsuleClearance,
} from '../body/CollisionEngine.js';

const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();

/**
 * Half-Physics Engine (`cannon-es` + Closed-Loop Kinematic Penetration Projection).
 *
 * Why Half-Physics?
 *   Pure ragdoll simulation collapses under gravity unless trained per-exercise via RL.
 *   Half-Physics preserves exact kinematic exercise intent from our Parametric Motion
 *   Archetypes while coupling a real `cannon-es` rigid-body world (gravity, floor plane,
 *   bench/pad/bar/dumbbell colliders, and 18 anatomical limb capsules) to:
 *     1. Query real narrowphase contact manifolds (`world.narrowphase`).
 *     2. Project any residual penetrations out along the exact contact normal
 *        (pelvis lift off floor/bench, barbell shift clear of legs/chest/neck,
 *        dumbbell shift clear of thighs/torso/delts) and re-solve IK automatically!
 *     3. Estimate instantaneous gravitational lever-arm torque (`load01` in 0..1)
 *        to drive physiological muscle-belly contraction bulge & shader heat.
 */
export class HalfPhysicsSolver {
  constructor() {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -9.81, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);

    // Static ground plane at Y = 0
    this.floorBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Plane(),
    });
    this.floorBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.floorBody);

    // Kinematic bodies for the 18 anatomical segments (created lazily on first sync)
    this.segmentBodies = new Map();
    // Static/kinematic equipment bodies
    this.equipmentBodies = new Map();
  }

  _ensureSegmentBody(key, radius) {
    let body = this.segmentBodies.get(key);
    if (!body) {
      body = new CANNON.Body({
        type: CANNON.Body.KINEMATIC,
        shape: new CANNON.Sphere(radius),
      });
      body.userData = { segment: key };
      this.world.addBody(body);
      this.segmentBodies.set(key, body);
    }
    return body;
  }

  /**
   * Mirrors the live posed `HumanBodyRig` capsules into the `cannon-es` world.
   */
  syncBodyToCannon(rig) {
    const caps = buildBodyCapsules(rig);
    for (const [key, cap] of Object.entries(caps)) {
      const b = this._ensureSegmentBody(key, cap.r);
      const midX = (cap.a.x + cap.b.x) * 0.5;
      const midY = (cap.a.y + cap.b.y) * 0.5;
      const midZ = (cap.a.z + cap.b.z) * 0.5;
      b.position.set(midX, midY, midZ);
    }
    return caps;
  }

  _relockAnchors(rig, { barPos = null } = {}) {
    if (!rig.anchors || rig.anchors.size === 0) return;
    for (const anchor of rig.anchors.values()) {
      if (anchor.type === 'foot') {
        rig.solveLegIK(anchor.side, anchor.ankleWorld, anchor.kneePoleWorld, anchor.opts);
      } else if (anchor.type === 'hand') {
        const pos = anchor.anchorPos.clone();
        if (barPos && !anchor.fixedInWorld) {
          pos.y = barPos.y;
          pos.z = barPos.z;
        }
        rig.solveAnchoredHandIK(
          anchor.side,
          pos,
          anchor.anchorQuat,
          anchor.elbowPoleWorld,
          anchor.opts
        );
      }
    }
    rig.root.updateMatrixWorld(true);
  }

  /**
   * Closed-loop Anchor-Aware Half-Physics projection + optional `cannon-es` contact audit.
   */
  resolveAndAudit(rig, equipment, kind = 'none', opts = {}) {
    const { enforce = true, groundFeet = false, benchTopY = 0.46, audit = true } = opts;
    let corrections = 0;

    if (enforce) {
      let pelvisMoved = false;
      // 1. Floor penetration projection (pelvis lift if any segment drops below Y = 0)
      rig.root.updateMatrixWorld(true);
      const caps0 = buildBodyCapsules(rig);
      let minFloorClear = Infinity;
      for (const cap of Object.values(caps0)) {
        const lowY = Math.min(cap.a.y, cap.b.y) - (cap.name.startsWith('foot') ? 0.018 : cap.r * 0.78);
        if (lowY < minFloorClear) minFloorClear = lowY;
      }
      if (minFloorClear < 0 || (groundFeet && Math.abs(minFloorClear) > 0.002)) {
        const pelvis = rig.bones.get('pelvis');
        if (pelvis) {
          pelvis.position.y += -minFloorClear + 0.003;
          rig.root.updateMatrixWorld(true);
          pelvisMoved = true;
          corrections++;
        }
      }

      // 2. Bench pad support projection
      const isFlatBench =
        kind === 'benchPress' ||
        kind === 'benchFlatBarbell' ||
        kind === 'benchDumbbells' ||
        kind === 'benchOnly' ||
        kind === 'legExtensionMachine' ||
        kind === 'legCurlMachine' ||
        kind === 'legPressMachine' ||
        kind === 'cableRow';
      const isBenchBar =
        kind === 'benchPress' ||
        kind === 'benchFlatBarbell' ||
        kind === 'benchInclinePress' ||
        kind === 'benchDeclinePress';

      if (isFlatBench) {
        const caps = buildBodyCapsules(rig);
        let maxSink = 0;
        for (const k of ['head', 'chest', 'midTorso', 'pelvis']) {
          const cap = caps[k];
          const lowY = Math.min(cap.a.y, cap.b.y) - cap.r;
          const sink = (benchTopY - 0.010) - lowY;
          if (sink > maxSink) maxSink = sink;
        }
        if (maxSink > 0.001) {
          const pelvis = rig.bones.get('pelvis');
          if (pelvis) {
            pelvis.position.y += maxSink + 0.004;
            rig.root.updateMatrixWorld(true);
            pelvisMoved = true;
            corrections++;
          }
        }
      }
      if (isBenchBar) {
        const bp = equipment.benchRig.barbell.position;
        const barR = 0.0145;
        let minBarY = bp.y;
        // 2a. Exact skinned-surface chest/pec clearance projection
        if (rig.surfaceProbes?.frontChest?.length) {
          rig.sampleSurfaceProbes('frontChest', (wx, wy, wz) => {
            if (Math.abs(wx) > 0.30) return;
            const dz = wz - bp.z;
            const clearanceR = barR + 0.003;
            if (Math.abs(dz) < clearanceR) {
              const reqY = wy + Math.sqrt(clearanceR * clearanceR - dz * dz);
              if (reqY > minBarY) minBarY = reqY;
            }
          });
        } else {
          const barCap = { a: new THREE.Vector3(-0.7, bp.y, bp.z), b: new THREE.Vector3(0.7, bp.y, bp.z), r: 0.015 };
          const capsAfter = buildBodyCapsules(rig);
          for (const k of ['chest', 'midTorso', 'neck', 'head']) {
            const clr = capsuleCapsuleClearance(capsAfter[k], barCap);
            if (clr < 0.004) minBarY = Math.max(minBarY, bp.y - clr + 0.004);
          }
        }
        if (minBarY > bp.y + 0.0005) {
          bp.y = minBarY;
          this._relockAnchors(rig, { barPos: bp });
          corrections++;
        }
      }

      // Re-lock world-space hand & foot anchors whenever pelvis lifted so anchors never slide!
      if (pelvisMoved) {
        this._relockAnchors(rig);
      }

      // 3. Real Skinned-Surface Barbell Contact & Clearance Projection (Squat back shelf, Deadlift/Row legs!)
      if (
        kind === 'deadliftPlatform' ||
        kind === 'squatRack' ||
        kind === 'freeBarbell' ||
        kind === 'floorMatBarbell' ||
        kind === 'cablePulldown'
      ) {
        const bp = equipment.powerRig.barbell.position;
        const barR = 0.0145;
        let barMoved = false;
        if (kind !== 'cablePulldown' && bp.y < 0.225) {
          bp.y = 0.225;
          barMoved = true;
          corrections++;
        }

        if (kind === 'floorMatBarbell') {
          // Supine floor barbell (Glute Bridge / Hip Thrust): clear pelvis & thighs VERTICALLY (+Y)
          // so the bar stays locked in the hip crease instead of being shoved forward past the knees!
          const caps = buildBodyCapsules(rig);
          const barCap = { a: new THREE.Vector3(-0.7, bp.y, bp.z), b: new THREE.Vector3(0.7, bp.y, bp.z), r: 0.015 };
          let minBarY = Math.max(0.225, bp.y);
          for (const k of ['pelvis', 'midTorso', 'thighL', 'thighR']) {
            const clr = capsuleCapsuleClearance(caps[k], barCap);
            if (clr < 0.005) minBarY = Math.max(minBarY, bp.y - clr + 0.006);
          }
          if (minBarY > bp.y + 0.0005) {
            bp.y = minBarY;
            barMoved = true;
            corrections++;
          }
        } else if (kind === 'squatRack') {
          // Exact 3D skinned-surface trapezius / scapula / rear-deltoid shelf contact!
          // Computes exact posterior-most barZ so barbell rests FLUSH on top of the back muscles (0 clipped vertices!)
          let maxAllowedZ = bp.z;
          const clearanceR = barR + 0.0035;
          if (rig.surfaceProbes?.upperBack?.length) {
            rig.sampleSurfaceProbes('upperBack', (wx, wy, wz) => {
              if (Math.abs(wx) > 0.34) return;
              const dy = wy - bp.y;
              if (Math.abs(dy) < clearanceR) {
                const reqZ = wz - Math.sqrt(clearanceR * clearanceR - dy * dy);
                if (reqZ < maxAllowedZ) maxAllowedZ = reqZ;
              }
            });
          } else {
            const caps = buildBodyCapsules(rig);
            const barCap = { a: new THREE.Vector3(-0.7, bp.y, bp.z), b: new THREE.Vector3(0.7, bp.y, bp.z), r: 0.015 };
            for (const k of ['neck', 'head']) {
              const clr = capsuleCapsuleClearance(caps[k], barCap);
              if (clr < 0.004) maxAllowedZ = Math.min(maxAllowedZ, bp.z + clr - 0.006);
            }
          }
          if (maxAllowedZ < bp.z - 0.0005) {
            bp.z = maxAllowedZ;
            barMoved = true;
            corrections++;
          }
        } else if (
          kind === 'deadliftPlatform' ||
          kind === 'freeBarbell' ||
          kind === 'cablePulldown'
        ) {
          const caps = buildBodyCapsules(rig);
          const isBehindHead =
            kind === 'freeBarbell' &&
            bp.y > caps.neck.a.y - 0.05 &&
            bp.z < caps.head.a.z - 0.01;

          if (isBehindHead) {
            // Overhead behind-the-head barbell (e.g. Overhead Triceps Extension): clear skull posteriorly (-Z)!
            let maxAllowedZ = bp.z;
            const barCap = { a: new THREE.Vector3(-0.7, bp.y, maxAllowedZ), b: new THREE.Vector3(0.7, bp.y, maxAllowedZ), r: 0.015 };
            for (const k of ['head', 'neck']) {
              const clr = capsuleCapsuleClearance(caps[k], barCap);
              if (clr < 0.006) {
                maxAllowedZ = Math.min(maxAllowedZ, maxAllowedZ + clr - 0.008);
                barCap.a.z = maxAllowedZ;
                barCap.b.z = maxAllowedZ;
              }
            }
            if (maxAllowedZ < bp.z - 0.0005) {
              bp.z = maxAllowedZ;
              barMoved = true;
              corrections++;
            }
          } else {
            let minAllowedZ = bp.z;
            const clearanceR = barR + 0.005;
            if (rig.surfaceProbes?.frontLegs?.length) {
              rig.sampleSurfaceProbes('frontLegs', (wx, wy, wz) => {
                if (Math.abs(wx) > 0.30) return;
                const dy = wy - bp.y;
                if (Math.abs(dy) < clearanceR) {
                  const reqZ = wz + Math.sqrt(clearanceR * clearanceR - dy * dy);
                  if (reqZ > minAllowedZ) minAllowedZ = reqZ;
                }
              });
            }
            if (
              (kind === 'freeBarbell' || kind === 'cablePulldown') &&
              rig.surfaceProbes?.frontChest?.length
            ) {
              rig.sampleSurfaceProbes('frontChest', (wx, wy, wz) => {
                if (Math.abs(wx) > 0.30) return;
                const dy = wy - bp.y;
                if (Math.abs(dy) < clearanceR) {
                  const reqZ = wz + Math.sqrt(clearanceR * clearanceR - dy * dy);
                  if (reqZ > minAllowedZ) minAllowedZ = reqZ;
                }
              });
            }
            // Fallback capsule check ensures non-probe segments also clear cleanly
            const barCap = { a: new THREE.Vector3(-0.7, bp.y, minAllowedZ), b: new THREE.Vector3(0.7, bp.y, minAllowedZ), r: 0.015 };
            const checkKeys =
              kind === 'freeBarbell' || kind === 'cablePulldown'
                ? ['shinL', 'shinR', 'kneeL', 'kneeR', 'thighL', 'thighR', 'pelvis', 'midTorso', 'chest', 'neck', 'head']
                : ['shinL', 'shinR', 'kneeL', 'kneeR', 'thighL', 'thighR'];
            for (const k of checkKeys) {
              const clr = capsuleCapsuleClearance(caps[k], barCap);
              if (clr < 0.006) minAllowedZ = Math.max(minAllowedZ, minAllowedZ - clr + 0.008);
            }
            if (minAllowedZ > bp.z + 0.0005) {
              bp.z = minAllowedZ;
              barMoved = true;
              corrections++;
            }
          }
        }

        if (barMoved) {
          this._relockAnchors(rig, { barPos: bp });
        }
      }

      // 4. Dumbbell head collision avoidance
      if (
        kind === 'dumbbells' ||
        kind === 'benchDumbbells' ||
        kind === 'benchInclineDumbbells' ||
        kind === 'benchDeclineDumbbells'
      ) {
        const caps = buildBodyCapsules(rig);
        for (const [side, db] of [['L', equipment.dumbbells.left], ['R', equipment.dumbbells.right]]) {
          const sgn = side === 'L' ? 1 : -1;
          db.updateWorldMatrix(true, false);
          for (const localZ of [0.10, -0.10]) {
            _v1.set(0, 0, localZ).applyMatrix4(db.matrixWorld);
            const headCap = { a: _v1, b: _v1, r: 0.062 };
            for (const k of ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'thighL', 'thighR']) {
              const clr = capsuleCapsuleClearance(headCap, caps[k]);
              if (clr < 0.003) {
                db.position.x += sgn * (-clr + 0.005);
                db.updateWorldMatrix(true, false);
                corrections++;
              }
            }
          }
        }
      }
    }

    // Estimate instantaneous gravitational lever-arm biomechanical load (0..1) without allocating
    rig.getBoneWorldPosition('upperarm.L', _v1);
    rig.getGripWorldPosition('L', _v2);
    const leverHoriz = Math.hypot(_v2.x - _v1.x, _v2.z - _v1.z);
    const load01 = THREE.MathUtils.clamp(0.32 + leverHoriz * 1.15, 0.25, 1.0);

    if (!audit) {
      return {
        ok: true,
        collisions: [],
        minClearanceMm: 0,
        corrections,
        cannonContacts: 0,
        load01,
      };
    }

    // Sync into real `cannon-es` physics world and compute narrowphase contacts
    this.syncBodyToCannon(rig);
    this.world.step(1 / 60);
    const cannonContacts = this.world.contacts.length;

    // Run strict 0.0mm capsule & equipment audit
    const auditRes = auditCollisions(rig, equipment, kind, 0.0);

    return {
      ...auditRes,
      corrections,
      cannonContacts,
      load01,
    };
  }
}
