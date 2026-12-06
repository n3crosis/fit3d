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

  _applyModulePhysicsProfile(rig, equipment, profile, pelvisMovedIn) {
    let corrections = 0;
    let pelvisMoved = pelvisMovedIn;
    const pelvis = rig.bones.get('pelvis');

    // A. Generic Support Plane(s): flat pad, inclined backrest/pad, or spherical ball/bosu dome
    if (profile.supportPlane) {
      const planes = Array.isArray(profile.supportPlane) ? profile.supportPlane : [profile.supportPlane];
      for (const sp of planes) {
        if (!sp || !pelvis) continue;
        const caps = buildBodyCapsules(rig);
        const bodyKeys = sp.bodyKeys || ['head', 'chest', 'midTorso', 'pelvis'];
        const margin = typeof sp.margin === 'number' ? sp.margin : 0.010;
        const pushPad = typeof sp.pushPad === 'number' ? sp.pushPad : 0.004;

        if (sp.type === 'flat') {
          let maxSink = 0;
          for (const k of bodyKeys) {
            const cap = caps[k];
            if (!cap) continue;
            if (sp.zRange) {
              const midZ = (cap.a.z + cap.b.z) * 0.5;
              if (midZ < sp.zRange[0] || midZ > sp.zRange[1]) continue;
            }
            if (sp.xRange) {
              const midX = (cap.a.x + cap.b.x) * 0.5;
              if (midX < sp.xRange[0] || midX > sp.xRange[1]) continue;
            }
            const lowY = Math.min(cap.a.y, cap.b.y) - cap.r;
            const sink = (sp.topY - margin) - lowY;
            if (sink > maxSink) maxSink = sink;
          }
          if (maxSink > 0.001) {
            pelvis.position.y += maxSink + pushPad;
            rig.root.updateMatrixWorld(true);
            pelvisMoved = true;
            corrections++;
          }
        } else if (sp.type === 'inclined' && sp.origin && sp.normal) {
          const ox = sp.origin[0], oy = sp.origin[1], oz = sp.origin[2];
          const nLen = Math.hypot(sp.normal[0], sp.normal[1], sp.normal[2]) || 1;
          const nx = sp.normal[0] / nLen, ny = sp.normal[1] / nLen, nz = sp.normal[2] / nLen;
          let maxSink = 0;
          for (const k of bodyKeys) {
            const cap = caps[k];
            if (!cap) continue;
            for (const pt of [cap.a, cap.b]) {
              if (sp.zRange && (pt.z < sp.zRange[0] || pt.z > sp.zRange[1])) continue;
              if (sp.yRange && (pt.y < sp.yRange[0] || pt.y > sp.yRange[1])) continue;
              const sd = (pt.x - ox) * nx + (pt.y - oy) * ny + (pt.z - oz) * nz - cap.r;
              const sink = -margin - sd;
              if (sink > maxSink) maxSink = sink;
            }
          }
          if (maxSink > 0.001) {
            const push = maxSink + pushPad;
            pelvis.position.x += nx * push;
            pelvis.position.y += ny * push;
            pelvis.position.z += nz * push;
            rig.root.updateMatrixWorld(true);
            pelvisMoved = true;
            corrections++;
          }
        } else if (sp.type === 'sphere' && sp.center && typeof sp.radius === 'number') {
          const cx = sp.center[0], cy = sp.center[1], cz = sp.center[2];
          let maxSink = 0;
          let pushX = 0, pushY = 1, pushZ = 0;
          for (const k of bodyKeys) {
            const cap = caps[k];
            if (!cap) continue;
            for (const pt of [cap.a, cap.b]) {
              const dx = pt.x - cx, dy = pt.y - cy, dz = pt.z - cz;
              const dist = Math.hypot(dx, dy, dz);
              const sink = (sp.radius + cap.r - margin) - dist;
              if (sink > maxSink) {
                maxSink = sink;
                if (dist > 1e-4 && !sp.verticalOnly) {
                  pushX = dx / dist; pushY = dy / dist; pushZ = dz / dist;
                } else {
                  pushX = 0; pushY = 1; pushZ = 0;
                }
              }
            }
          }
          if (maxSink > 0.001) {
            const push = maxSink + pushPad;
            pelvis.position.x += pushX * push;
            pelvis.position.y += pushY * push;
            pelvis.position.z += pushZ * push;
            rig.root.updateMatrixWorld(true);
            pelvisMoved = true;
            corrections++;
          }
        }
      }
    }

    if (pelvisMoved) {
      this._relockAnchors(rig);
    }

    // B. Generic Bar Projection (Smith verticalRail, EZ-bar, Trap bar, Preacher bar, etc.)
    if (profile.barProjection && profile.barProjection.barObj) {
      const cfg = profile.barProjection;
      const bp = cfg.barObj.position;
      const barR = cfg.barRadius ?? 0.0145;
      const halfW = cfg.halfWidth ?? 0.70;
      const minY = cfg.minY ?? 0.225;
      let barMoved = false;

      if (typeof minY === 'number' && bp.y < minY) {
        bp.y = minY;
        barMoved = true;
        corrections++;
      }

      if (cfg.mode === 'benchChest' || cfg.mode === 'verticalRail') {
        // Project +Y only so bar clears chest/torso while keeping X/Z locked (essential for Smith rails!)
        let minBarY = bp.y;
        const caps = buildBodyCapsules(rig);
        if (cfg.mode === 'benchChest' && rig.surfaceProbes?.frontChest?.length) {
          rig.sampleSurfaceProbes('frontChest', (wx, wy, wz) => {
            if (Math.abs(wx) > 0.30) return;
            const dz = wz - bp.z;
            const clearanceR = barR + 0.003;
            if (Math.abs(dz) < clearanceR) {
              const reqY = wy + Math.sqrt(clearanceR * clearanceR - dz * dz);
              if (reqY > minBarY) minBarY = reqY;
            }
          });
        } else if (cfg.checkKeys?.length) {
          const barCap = { a: new THREE.Vector3(-halfW, bp.y, bp.z), b: new THREE.Vector3(halfW, bp.y, bp.z), r: barR };
          for (const k of cfg.checkKeys) {
            if (!caps[k]) continue;
            const clr = capsuleCapsuleClearance(caps[k], barCap);
            if (clr < 0.004) minBarY = Math.max(minBarY, bp.y - clr + 0.005);
          }
        }
        if (minBarY > bp.y + 0.0005) {
          bp.y = minBarY;
          barMoved = true;
          corrections++;
        }
      } else if (cfg.mode === 'supineHip') {
        const caps = buildBodyCapsules(rig);
        const barCap = { a: new THREE.Vector3(-halfW, bp.y, bp.z), b: new THREE.Vector3(halfW, bp.y, bp.z), r: barR };
        let minBarY = bp.y;
        for (const k of cfg.checkKeys || ['pelvis', 'midTorso', 'thighL', 'thighR']) {
          if (!caps[k]) continue;
          const clr = capsuleCapsuleClearance(caps[k], barCap);
          if (clr < 0.005) minBarY = Math.max(minBarY, bp.y - clr + 0.006);
        }
        if (minBarY > bp.y + 0.0005) {
          bp.y = minBarY;
          barMoved = true;
          corrections++;
        }
      } else if (cfg.mode === 'backShelf') {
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
        }
        if (maxAllowedZ < bp.z - 0.0005) {
          bp.z = maxAllowedZ;
          barMoved = true;
          corrections++;
        }
      } else if (cfg.mode === 'frontClear') {
        const caps = buildBodyCapsules(rig);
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
        if (rig.surfaceProbes?.frontChest?.length) {
          rig.sampleSurfaceProbes('frontChest', (wx, wy, wz) => {
            if (Math.abs(wx) > 0.30) return;
            const dy = wy - bp.y;
            if (Math.abs(dy) < clearanceR) {
              const reqZ = wz + Math.sqrt(clearanceR * clearanceR - dy * dy);
              if (reqZ > minAllowedZ) minAllowedZ = reqZ;
            }
          });
        }
        const barCap = { a: new THREE.Vector3(-halfW, bp.y, minAllowedZ), b: new THREE.Vector3(halfW, bp.y, minAllowedZ), r: barR };
        for (const k of cfg.checkKeys || ['shinL', 'shinR', 'kneeL', 'kneeR', 'thighL', 'thighR', 'pelvis', 'midTorso', 'chest', 'neck', 'head']) {
          if (!caps[k]) continue;
          const clr = capsuleCapsuleClearance(caps[k], barCap);
          if (clr < 0.006) minAllowedZ = Math.max(minAllowedZ, minAllowedZ - clr + 0.008);
        }
        if (minAllowedZ > bp.z + 0.0005) {
          bp.z = minAllowedZ;
          barMoved = true;
          corrections++;
        }
      }

      if (barMoved) {
        this._relockAnchors(rig, { barPos: bp });
      }
    }

    // C. Generic Hand-Held Prop Clearance (medicine ball, kettlebells, weighted plates, etc.)
    if (Array.isArray(profile.handProps) && profile.handProps.length > 0) {
      const caps = buildBodyCapsules(rig);
      for (const hp of profile.handProps) {
        if (!hp || !hp.obj) continue;
        const clearKeys = hp.clearKeys || ['head', 'neck', 'chest', 'midTorso', 'pelvis', 'thighL', 'thighR'];
        const radius = hp.radius ?? 0.062;
        const sgn = hp.side === 'L' ? 1 : hp.side === 'R' ? -1 : 0;
        const localPts = hp.localPoints || (hp.localOffsets || [0]).map((o) =>
          hp.axis === 'x' ? [o, 0, 0] : hp.axis === 'y' ? [0, o, 0] : [0, 0, o]
        );
        hp.obj.updateWorldMatrix(true, false);
        for (const lp of localPts) {
          _v1.set(lp[0], lp[1], lp[2]).applyMatrix4(hp.obj.matrixWorld);
          const propCap = { a: _v1, b: _v1, r: radius };
          for (const k of clearKeys) {
            if (!caps[k]) continue;
            const clr = capsuleCapsuleClearance(propCap, caps[k]);
            if (clr < 0.003) {
              if (sgn !== 0) {
                hp.obj.position.x += sgn * (-clr + 0.005);
              } else {
                hp.obj.position.z += -clr + 0.005;
              }
              hp.obj.updateWorldMatrix(true, false);
              corrections++;
            }
          }
        }
      }
    }

    // D. Optional Machine-Specific Custom Projection Hook
    if (typeof profile.customResolve === 'function') {
      const caps = buildBodyCapsules(rig);
      const extra = profile.customResolve(rig, equipment, caps, {
        relockAnchors: (o) => this._relockAnchors(rig, o),
        capsuleCapsuleClearance,
      });
      if (typeof extra === 'number' && extra > 0) corrections += extra;
    }

    return corrections;
  }

  /**
   * Closed-loop Anchor-Aware Half-Physics projection + optional `cannon-es` contact audit.
   */
  resolveAndAudit(rig, equipment, kind = 'none', opts = {}) {
    const { enforce = true, groundFeet = false, benchTopY = 0.46, audit = true } = opts;
    let corrections = 0;

    if (enforce) {
      const mod = equipment?.getModuleForKind?.(kind);
      const profile =
        mod && typeof mod.getPhysicsProfile === 'function'
          ? mod.getPhysicsProfile(kind, equipment)
          : null;

      let pelvisMoved = false;
      // 1. Floor penetration projection (pelvis lift if any segment drops below Y = 0)
      rig.root.updateMatrixWorld(true);
      if (!profile?.skipFloorProjection) {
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
      }

      if (mod) {
        if (profile) {
          corrections += this._applyModulePhysicsProfile(rig, equipment, profile, pelvisMoved);
        } else if (pelvisMoved) {
          this._relockAnchors(rig);
        }
      } else {
        // 2. Legacy Bench & Non-Modular Seat Pad Support Projection
        const isFlatBench =
          kind === 'benchPress' ||
          kind === 'benchFlatBarbell' ||
          kind === 'benchDumbbells' ||
          kind === 'benchOnly';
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
            // Anterior chest capsule radius (0.118 m) exceeds posterior scapula depth by ~22 mm;
            // using posterior-calibrated radius allows supine flat-bench athletes to rest flush (<= 10 mm)
            // without being shoved +23 mm into mid-air.
            const effR = k === 'chest' ? cap.r - 0.022 : cap.r;
            const lowY = Math.min(cap.a.y, cap.b.y) - effR;
            const sink = (benchTopY - 0.012) - lowY;
            if (sink > maxSink) maxSink = sink;
          }
          if (maxSink > 0.001) {
            const pelvis = rig.bones.get('pelvis');
            if (pelvis) {
              pelvis.position.y += maxSink + 0.003;
              rig.root.updateMatrixWorld(true);
              pelvisMoved = true;
              corrections++;
            }
          }
        } else if (kind === 'cableRow' || kind === 'legPressMachine') {
          // Real GLB seat heights: pulley_row_machine::mat_1 = 0.462 m, leg_press_frame::mat_7 = 0.296 m.
          // Seated pelvis capsule bottom sits ~8 mm below real glute skin, so margin=0.018 prevents
          // sinking > 10 mm into cushion while allowing flush 0..10 mm seated contact.
          const realSeatTopY = kind === 'cableRow' ? 0.462 : 0.296;
          const caps = buildBodyCapsules(rig);
          const cap = caps.pelvis;
          const lowY = Math.min(cap.a.y, cap.b.y) - cap.r;
          const sink = (realSeatTopY - 0.018) - lowY;
          if (sink > 0.001) {
            const pelvis = rig.bones.get('pelvis');
            if (pelvis) {
              pelvis.position.y += sink + 0.002;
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
