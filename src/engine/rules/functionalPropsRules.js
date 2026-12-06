/**
 * Modular Equipment-First Classifier Rules for Functional Props & Tools (Wave 2B)
 *
 * Priorities strictly in [73 .. 82] so specialized bench/station rules (e.g. preacher EZ-bar at 86)
 * take precedence when applicable, while functional-prop exercises take precedence over generic
 * existing-equipment rules (55..68) and legacy regex fallbacks (<= 50).
 *
 * Covers:
 *   - Trap Bar (`trap bar`)
 *   - Sledgehammer & Tire (`hammer`, `tire`)
 *   - Ab Wheel / Wheel Rollout (`wheel roller`, `wheel rollerout`, `wheel run`)
 *   - Foam Roller (`roller`)
 *   - BOSU Balance Dome (`bosu ball` + cross-equipment BOSU exercises)
 *   - Medicine Ball (`medicine ball`)
 *   - Ropes (`rope`: battle rope, jump rope, rope climb, stretch strap)
 *   - Resistance Bands (`band` + `resistance band` — all 61 exercises)
 *   - Stability / Wellness Ball (`stability ball` + ball-based DB/EZ/weighted exercises)
 *   - EZ-Curl Barbell (`ez barbell` — non-preacher curls, skullcrushers, presses, rows, pullovers)
 *   - Plyo Box (`box jump`, `on box`, `stepbox`, `step-up`)
 *   - Weight Plate (`weighted` plate raises, Svend press, Russian twists, halos, weighted plank)
 */

export const FUNCTIONAL_PROPS_RULES = [
  // 1. Trap / Hex Bar (priority 82)
  {
    priority: 82,
    test: (ctx) => ctx.isTrapBar,
    compile: (ctx) => ({
      archetypeKey: 'trap_bar_deadlift',
      equipmentKind: 'trapBar',
      params: {
        variant: /\bshrug\b/.test(ctx.name) ? 'shrug' : 'deadlift',
      },
    }),
  },

  // 2. Tractor Tire & Sledgehammer (priority 82)
  {
    priority: 82,
    test: (ctx) => ctx.isTire || ctx.isHammer,
    compile: (ctx) => {
      const isFlip = ctx.isTire && !ctx.isHammer;
      return {
        archetypeKey: 'tire_hammer_exercise',
        equipmentKind: isFlip ? 'tireFlip' : 'tireHammer',
        params: {
          variant: isFlip ? 'tire_flip' : 'sledgehammer_slam',
        },
      };
    },
  },

  // 3. Ab Wheel / Wheel Rollout (priority 81)
  {
    priority: 81,
    test: (ctx) =>
      ctx.isWheelRoller || /\b(wheel rollerout|ab rollerout|wheel run)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'ab_wheel_rollout',
      equipmentKind: 'abWheel',
      params: {},
    }),
  },

  // 4. Foam Roller (priority 80)
  {
    priority: 80,
    test: (ctx) => ctx.isRoller,
    compile: (ctx) => {
      let variant = 'back_roll';
      if (/\b(body saw|reverse crunch)\b/.test(ctx.name)) variant = 'body_saw';
      else if (/\bhip\b/.test(ctx.name) && !/\blat\b/.test(ctx.name)) variant = 'hip_roll';
      return {
        archetypeKey: 'foam_roller_exercise',
        equipmentKind: 'foamRoller',
        params: { variant },
      };
    },
  },

  // 5. BOSU Balance Dome (priority 80)
  {
    priority: 80,
    test: (ctx) => ctx.isBosu,
    compile: (ctx) => {
      const n = ctx.name;
      if (/\bpush[- ]?up\b/.test(n)) {
        return {
          archetypeKey: 'bosu_exercise',
          equipmentKind: 'bosuBall',
          params: { variant: 'pushup' },
        };
      }
      if (/\bv[- ]?sit\b/.test(n) && /\bcurl\b/.test(n)) {
        return {
          archetypeKey: 'bosu_exercise',
          equipmentKind: ctx.isDB ? 'bosuBallDumbbells' : 'bosuBall',
          params: { variant: 'vsit_curl' },
          cameraOverride: { pos: [2.25, 1.18, 2.55], target: [0.0, 0.56, 0.06] },
        };
      }
      if (/\bside bend\b/.test(n)) {
        return {
          archetypeKey: 'bosu_exercise',
          equipmentKind: 'bosuBall',
          params: { variant: 'side_bend' },
          cameraOverride: { pos: [2.35, 1.24, 2.75], target: [0.0, 0.62, 0.06] },
        };
      }
      if (/\b(crunch|v sit|curl|twist)\b/.test(n)) {
        return {
          archetypeKey: 'bosu_exercise',
          equipmentKind: ctx.isDB ? 'bosuBallDumbbells' : 'bosuBall',
          params: { variant: 'crunch' },
          cameraOverride: { pos: [2.25, 1.18, 2.55], target: [0.0, 0.56, 0.06] },
        };
      }
      return {
        archetypeKey: 'bosu_exercise',
        equipmentKind: ctx.isDB ? 'bosuBallDumbbells' : 'bosuBall',
        params: { variant: 'squat' },
      };
    },
  },

  // 6. Medicine Ball (priority 79)
  {
    priority: 79,
    test: (ctx) => ctx.isMedBall,
    compile: (ctx) => {
      if (/\bbicep curl\b/.test(ctx.name) && /\bstability ball\b/.test(ctx.name)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: 'stabilityBallDumbbells',
          params: { variant: 'seated_curl' },
        };
      }
      if (/\bpush[- ]?up\b/.test(ctx.name)) {
        return {
          archetypeKey: 'medicine_ball_exercise',
          equipmentKind: 'medicineBallMat',
          params: { variant: 'pushup' },
        };
      }
      if (/\b(russian twist|twist)\b/.test(ctx.name)) {
        return {
          archetypeKey: 'medicine_ball_exercise',
          equipmentKind: 'medicineBall',
          params: { variant: 'russian_twist' },
          cameraOverride: { pos: [2.35, 1.38, 1.75], target: [0.0, 0.36, 0.06] },
        };
      }
      if (/\b(chest pass|chest push|chest throw)\b/.test(ctx.name)) {
        return {
          archetypeKey: 'medicine_ball_exercise',
          equipmentKind: 'medicineBall',
          params: { variant: 'chest_pass' },
        };
      }
      if (/\b(overhead throw|catch)\b/.test(ctx.name)) {
        return {
          archetypeKey: 'medicine_ball_exercise',
          equipmentKind: 'medicineBall',
          params: { variant: 'overhead_throw' },
        };
      }
      return {
        archetypeKey: 'medicine_ball_exercise',
        equipmentKind: 'medicineBall',
        params: { variant: 'slam' },
      };
    },
  },

  // 7. Battle Rope, Jump Rope, Climbing Rope & Stretch Strap (priority 78)
  {
    priority: 78,
    test: (ctx) => ctx.isRope && !ctx.isCable,
    compile: (ctx) => {
      if (/\bbattl/.test(ctx.name)) {
        return {
          archetypeKey: 'rope_exercise',
          equipmentKind: 'battleRope',
          params: { variant: 'battle_rope' },
        };
      }
      if (/\bjump rope\b/.test(ctx.name)) {
        return {
          archetypeKey: 'rope_exercise',
          equipmentKind: 'jumpRope',
          params: { variant: 'jump_rope' },
          cameraOverride: { pos: [2.25, 1.48, 3.15], target: [0.0, 1.04, 0.04] },
        };
      }
      if (/\brope climb\b/.test(ctx.name)) {
        return {
          archetypeKey: 'rope_exercise',
          equipmentKind: 'ropeClimb',
          params: { variant: 'rope_climb' },
        };
      }
      return {
        archetypeKey: 'rope_exercise',
        equipmentKind: 'stretchStrap',
        params: { variant: 'stretch_strap' },
      };
    },
  },

  // 7b. EZ-Bar Prone Incline Anti-Gravity Press (`0445`, priority 78 — flush on +30° incline bench, 0mm seat hover!)
  {
    priority: 78,
    test: (ctx) => ctx.isEzBar && /\banti[- ]?gravity\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'ez_bar_triceps',
      equipmentKind: 'ezBarIncline',
      params: { variant: 'incline_anti_gravity' },
      cameraOverride: { pos: [2.25, 1.56, 2.38], target: [0.0, 0.86, 0.04] },
    }),
  },

  // 8. Elastic Resistance Bands (`band` & `resistance band`, priority 77)
  {
    priority: 77,
    test: (ctx) => ctx.isBand && !ctx.isCable,
    compile: (ctx) => {
      const n = ctx.name;
      if (/\b(pull[- ]?apart|reverse fly)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandTwoHand', params: { variant: 'pull_apart' } };
      }
      if (/\bpull[- ]?up\b/.test(n)) {
        return {
          archetypeKey: 'band_exercise',
          equipmentKind: 'bandAnchorHigh',
          params: { variant: 'assisted_pullup' },
          cameraOverride: { pos: [2.45, 1.56, 3.15], target: [0.0, 1.26, 0.14] },
        };
      }
      if (/\b(v-?up|sit-?up|jack knife|bicycle)\b/.test(n)) {
        return {
          archetypeKey: 'band_exercise',
          equipmentKind: 'bandTwoHand',
          params: { variant: 'band_vup' },
          cameraOverride: { pos: [2.15, 1.18, 2.15], target: [0.0, 0.36, 0.04] },
        };
      }
      if (/\b(bent[- ]?over.*hip extension|hip extension|kickback)\b/.test(n) && ctx.bodyPart !== 'upper arms') {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandAnkleLoop', params: { variant: 'bent_over_hip_ext' } };
      }
      if (/\b(abduction|adduction|hip internal|leg extension|hip lift|hip thrust|straight leg raise)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandAnkleLoop', params: { variant: 'ankle_kick' } };
      }
      if (/\b(pulldown|triceps|pushdown)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandAnchorHigh', params: { variant: 'pulldown' } };
      }
      if (/\bpallof\b/.test(n)) {
        return {
          archetypeKey: 'band_exercise',
          equipmentKind: 'bandAnchorMid',
          params: { variant: 'pallof_press' },
          cameraOverride: { pos: [2.25, 1.48, 2.75], target: [0.22, 1.06, 0.24] },
        };
      }
      if (/\b(crunch|twist)\b/.test(n) && !/\b(chest press|seated row|overhead press)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandAnchorHigh', params: { variant: 'core_crunch' } };
      }
      if (/\b(row|rear delt)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandAnchorMid', params: { variant: 'row' } };
      }
      if (/\b(chest press|bench press|push-?up)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandAnchorMid', params: { variant: 'chest_press' } };
      }
      if (/\b(shoulder press|overhead press)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandUnderFoot', params: { variant: 'press' } };
      }
      if (/\b(lateral raise|front raise|y-?raise|shrug)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandUnderFoot', params: { variant: 'lateral_raise' } };
      }
      if (/\b(split squat|lunge)\b/.test(n)) {
        return {
          archetypeKey: 'band_exercise',
          equipmentKind: 'bandUnderFoot',
          params: { variant: 'split_squat', oneArm: /\b(one[- ]?arm|single[- ]?arm)\b/.test(n) },
        };
      }
      if (/\b(squat|deadlift|pull through|calf|step-?up)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandUnderFoot', params: { variant: 'squat_hinge' } };
      }
      return {
        archetypeKey: 'band_exercise',
        equipmentKind: 'bandUnderFoot',
        params: { variant: 'curl', alternating: ctx.alternating },
      };
    },
  },

  // 9. Stability / Wellness Ball (`stability ball` + ball-based DB/EZ/weighted exercises, priority 76)
  {
    priority: 76,
    test: (ctx) =>
      ctx.eq === 'stability ball' ||
      (ctx.isStabilityBall && !ctx.isCable && !/\bpreacher\b/.test(ctx.name)),
    compile: (ctx) => {
      const n = ctx.name;
      if (/\bwall\b/.test(n) && /\bcalf\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: ctx.isDB ? 'stabilityBallDumbbells' : 'stabilityBall',
          params: { variant: 'wall_calf_raise' },
          cameraOverride: { pos: [2.25, 1.38, 2.75], target: [0.0, 0.94, -0.06] },
        };
      }
      if (/\bprone\b/.test(n) && /\bleg raise\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: 'stabilityBall',
          params: { variant: 'prone_leg_raise' },
          cameraOverride: { pos: [2.25, 1.15, 2.25], target: [0.0, 0.56, -0.06] },
        };
      }
      if (/\b(pike|pull-?in)\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: 'stabilityBall',
          params: { variant: 'pike_rollout', withPushup: /\bpush[- ]?up\b/.test(n) },
        };
      }
      if (/\bdip\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: 'stabilityBall',
          params: { variant: 'dip' },
          cameraOverride: { pos: [2.25, 1.18, 2.38], target: [0.0, 0.56, 0.14] },
        };
      }
      if (/\bpush[- ]?up\b/.test(n)) {
        return { archetypeKey: 'stability_ball_exercise', equipmentKind: 'stabilityBall', params: { variant: 'pushup' } };
      }
      if (/\b(hamstring curl|leg raise|glute|bridge|diagonal kick|reverse hyper)\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: 'stabilityBall',
          params: {
            variant: 'glute_bridge',
            singleLeg: /\b(one[- ]?leg|single[- ]?leg|diagonal kick)\b/.test(n),
          },
        };
      }
      if (/\b(back extension|hyperextension|arm ups|prone|hug|lat stretch)\b/.test(n)) {
        return { archetypeKey: 'stability_ball_exercise', equipmentKind: 'stabilityBall', params: { variant: 'back_extension' } };
      }
      if ((ctx.isDB || ctx.isEzBar) && /\b(french press|triceps? extension|skull|overhead.*tricep)\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: ctx.isEzBar ? 'stabilityBallEzBar' : 'stabilityBallDumbbells',
          params: { variant: 'french_press' },
          cameraOverride: { pos: [2.42, 1.48, 2.86], target: [0.0, 1.06, 0.02] },
        };
      }
      if ((ctx.isDB || ctx.isEzBar) && /\bcurl\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: ctx.isEzBar ? 'stabilityBallEzBar' : 'stabilityBallDumbbells',
          params: {
            variant: 'seated_curl',
            alternating: ctx.alternating,
            legRaised: /\bleg raised\b/.test(n),
          },
        };
      }
      if ((ctx.isDB || ctx.isEzBar) && /\bfly\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: ctx.isEzBar ? 'stabilityBallEzBar' : 'stabilityBallDumbbells',
          params: { variant: 'supine_fly' },
          cameraOverride: { pos: [2.25, 1.38, 2.55], target: [0.0, 0.72, 0.06] },
        };
      }
      if ((ctx.isDB || ctx.isEzBar) && /\bpullover\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: ctx.isEzBar ? 'stabilityBallEzBar' : 'stabilityBallDumbbells',
          params: { variant: 'supine_pullover' },
        };
      }
      if ((ctx.isDB || ctx.isEzBar) && /\bpress\b/.test(n) && !/\b(shoulder|military|arnold)\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: ctx.isEzBar ? 'stabilityBallEzBar' : 'stabilityBallDumbbells',
          params: { variant: 'supine_press' },
          cameraOverride: { pos: [2.25, 1.38, 2.55], target: [0.0, 0.72, 0.06] },
        };
      }
      if ((ctx.isDB || ctx.isEzBar) && /\b(press|extension|raise|triceps|kickback|row|shrug)\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: ctx.isEzBar ? 'stabilityBallEzBar' : 'stabilityBallDumbbells',
          params: { variant: 'seated_press' },
        };
      }
      return { archetypeKey: 'stability_ball_exercise', equipmentKind: 'stabilityBall', params: { variant: 'crunch' } };
    },
  },

  // 10. EZ-Curl Barbell (priority 75; preacher EZ-bar curls handled higher at 86 by coreStationsRules)
  {
    priority: 75,
    test: (ctx) => ctx.isEzBar && !/\bpreacher\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      if (/\banti gravity\b/.test(n)) {
        return {
          archetypeKey: 'ez_bar_triceps',
          equipmentKind: 'ezBarIncline',
          params: { variant: 'incline_anti_gravity' },
        };
      }
      if (ctx.decline && /\bface press\b/.test(n)) {
        return {
          archetypeKey: 'ez_bar_triceps',
          equipmentKind: 'ezBarDecline',
          params: { variant: 'decline_face_press' },
        };
      }
      if (/\b(bench press|jm bench|face press)\b/.test(n)) {
        const eqKind = ctx.decline ? 'ezBarDecline' : ctx.incline ? 'ezBarIncline' : 'ezBarBench';
        return {
          archetypeKey: 'bench_press',
          equipmentKind: eqKind,
          params: {
            incline: ctx.decline ? 'decline' : ctx.incline ? 'incline' : 'flat',
            gripWidth: ctx.gripWidth,
          },
        };
      }
      if (/\bpullover\b/.test(n)) {
        return { archetypeKey: 'pullover', equipmentKind: 'ezBarBench', params: {} };
      }
      if (/\brow\b/.test(n)) {
        return {
          archetypeKey: 'bent_row',
          equipmentKind: 'ezBar',
          params: { pronation: ctx.pronation || 'supinated', gripWidth: ctx.gripWidth },
        };
      }
      if (/\b(triceps|french press|skull|extension)\b/.test(n)) {
        const isStanding = ctx.standing || (/\bfrench press\b/.test(n) && !ctx.lying);
        if (isStanding) {
          return { archetypeKey: 'triceps_ext', equipmentKind: 'ezBar', params: {} };
        }
        if (ctx.incline || ctx.decline) {
          return {
            archetypeKey: 'ez_bar_triceps',
            equipmentKind: ctx.decline ? 'ezBarDecline' : 'ezBarIncline',
            params: { variant: ctx.decline ? 'decline' : 'incline' },
          };
        }
        return { archetypeKey: 'skull_crusher', equipmentKind: 'ezBarBench', params: {} };
      }
      return {
        archetypeKey: 'biceps_curl',
        equipmentKind: 'ezBar',
        params: {
          pronation: ctx.pronation || 'supinated',
          gripWidth: ctx.gripWidth,
        },
      };
    },
  },

  // 10b. Specialized Kettlebell Movements (priority 75 — precedes generic KB rules at 64 & legacy clean_and_press!)
  {
    priority: 75,
    test: (ctx) =>
      ctx.eq === 'kettlebell' &&
      (/\b(renegade row|hang clean|two arm clean|clean from the hang|arnold press|lunge pass through|seesaw press)\b/.test(ctx.name) ||
        (/\b(one[- ]?arm|single[- ]?arm)\b/.test(ctx.name) && /\b(clean and jerk|snatch|clean and press)\b/.test(ctx.name))),
    compile: (ctx) => {
      const n = ctx.name;
      if (/\b(one[- ]?arm|single[- ]?arm)\b/.test(n) && /\b(clean and jerk|snatch|clean and press)\b/.test(n)) {
        return {
          archetypeKey: 'clean_and_press',
          equipmentKind: 'kettlebellDouble',
          params: { isSnatch: /\bsnatch\b/.test(n), oneArm: true },
        };
      }
      if (/\brenegade row\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellDouble',
          params: { variant: 'renegade_row', alternating: true },
          cameraOverride: { pos: [2.05, 0.96, 1.98], target: [0.0, 0.36, -0.02] },
        };
      }
      if (/\b(hang clean|two arm clean|clean from the hang)\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellDouble',
          params: { variant: 'hang_clean', alternating: ctx.alternating },
        };
      }
      if (/\barnold press\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellDouble',
          params: { variant: 'arnold_press' },
        };
      }
      if (/\blunge pass through\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellDouble',
          params: { variant: 'lunge_pass' },
        };
      }
      return {
        archetypeKey: 'kettlebell_work',
        equipmentKind: 'kettlebellDouble',
        params: { variant: 'press', alternating: true },
      };
    },
  },

  // 11. Plyometric Box / Step-Up (priority 74)
  {
    priority: 74,
    test: (ctx) => /\b(box jump|on box|stepbox|step[- ]up)\b/.test(ctx.name) && !ctx.isBand && !ctx.isBar,
    compile: (ctx) => {
      const n = ctx.name;
      if (/\bincline push-?up\b/.test(n)) {
        return { archetypeKey: 'plyo_box_exercise', equipmentKind: 'plyoBox', params: { variant: 'incline_pushup' } };
      }
      if (/\bbox jump\b/.test(n)) {
        return { archetypeKey: 'plyo_box_exercise', equipmentKind: 'plyoBox', params: { variant: 'box_jump' } };
      }
      if (/\b(split squat|lunge)\b/.test(n)) {
        return {
          archetypeKey: 'plyo_box_exercise',
          equipmentKind: ctx.isDB ? 'plyoBoxDumbbells' : 'plyoBox',
          params: { variant: 'split_squat' },
        };
      }
      return {
        archetypeKey: 'plyo_box_exercise',
        equipmentKind: ctx.isDB ? 'plyoBoxDumbbells' : 'plyoBox',
        params: { variant: 'step_up' },
      };
    },
  },

  // 12. Handheld Weight Plate, Weighted Cossack & Weighted Plank (`weighted`, priority 73)
  {
    priority: 73,
    test: (ctx) =>
      ctx.isWeighted &&
      /\b(front plank|russian twist|svend press|front raise|round arm|halo|standing curl|hand squeeze|otis up|cossack)\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      if (/\bcossack\b/.test(n)) {
        return {
          archetypeKey: 'weight_plate_exercise',
          equipmentKind: 'weightPlate',
          params: { variant: 'cossack_squat' },
          cameraOverride: { pos: [1.95, 1.38, 2.75], target: [0.0, 0.88, 0.0] },
        };
      }
      if (/\bfront plank\b/.test(n)) {
        return { archetypeKey: 'weight_plate_exercise', equipmentKind: 'weightPlateMat', params: { variant: 'weighted_plank' } };
      }
      if (/\brussian twist\b/.test(n)) {
        return {
          archetypeKey: 'weight_plate_exercise',
          equipmentKind: 'weightPlate',
          params: { variant: 'russian_twist' },
          cameraOverride: { pos: [2.25, 1.32, 1.78], target: [0.0, 0.36, 0.06] },
        };
      }
      if (/\bsvend press\b/.test(n)) {
        return { archetypeKey: 'weight_plate_exercise', equipmentKind: 'weightPlate', params: { variant: 'svend_press' } };
      }
      if (/\b(round arm|halo)\b/.test(n)) {
        return { archetypeKey: 'weight_plate_exercise', equipmentKind: 'weightPlate', params: { variant: 'halo' } };
      }
      return { archetypeKey: 'weight_plate_exercise', equipmentKind: 'weightPlate', params: { variant: 'front_raise' } };
    },
  },

  // 13. Dedicated Floor Mat Core & Mobility Distinctions (priority 73 — cleanly above generic 62/68 floor fallbacks!)
  {
    priority: 73,
    test: (ctx) =>
      (ctx.eq === 'body weight' &&
        /\b(air bike|bicycle crunch|elbow-to-knee|cross body crunch|heel touch|glute bridge march|butterfly yoga|all fours.*stretch|side bridge hip abduction|side lying hip adduction|side plank hip adduction)\b/.test(ctx.name)) ||
      (ctx.eq === 'body weight' && /\bsit-?up\b/.test(ctx.name) && !/\b(janda|decline|incline|hanging|bench|stability|ball)\b/.test(ctx.name)) ||
      (ctx.eq === 'assisted' && /\b(lying calves? stretch|prone hamstring|behind head chest stretch)\b/.test(ctx.name)),
    compile: (ctx) => {
      const n = ctx.name;
      if (/\bheel touch\b/.test(n)) {
        return { archetypeKey: 'core_crunch', equipmentKind: 'floorMat', params: { variant: 'heel_touch' } };
      }
      if (/\b(air bike|bicycle crunch|elbow-to-knee|cross body crunch)\b/.test(n)) {
        return { archetypeKey: 'core_crunch', equipmentKind: 'floorMat', params: { variant: 'air_bike' } };
      }
      if (/\bglute bridge march\b/.test(n)) {
        return { archetypeKey: 'glute_bridge_march', equipmentKind: 'floorMat', params: {} };
      }
      if (/\bsit-?up\b/.test(n)) {
        return { archetypeKey: 'core_crunch', equipmentKind: 'floorMat', params: { variant: 'situp' } };
      }
      if (/\bside bridge hip abduction\b/.test(n)) {
        return { archetypeKey: 'floor_mobility_exercise', equipmentKind: 'floorMatWide', params: { variant: 'side_hip_abduction' } };
      }
      if (/\b(side lying hip adduction|side plank hip adduction)\b/.test(n)) {
        return { archetypeKey: 'floor_mobility_exercise', equipmentKind: 'floorMatWide', params: { variant: 'side_hip_adduction' } };
      }
      if (/\bbutterfly yoga\b/.test(n)) {
        return { archetypeKey: 'floor_mobility_exercise', equipmentKind: 'floorMat', params: { variant: 'butterfly' } };
      }
      if (/\blying calves? stretch\b/.test(n)) {
        return { archetypeKey: 'floor_mobility_exercise', equipmentKind: 'floorMat', params: { variant: 'lying_calf_stretch' } };
      }
      if (/\bprone hamstring\b/.test(n)) {
        return { archetypeKey: 'floor_mobility_exercise', equipmentKind: 'floorMat', params: { variant: 'prone_hamstring' } };
      }
      if (/\bbehind head chest stretch\b/.test(n)) {
        return { archetypeKey: 'floor_mobility_exercise', equipmentKind: 'floorMat', params: { variant: 'behind_head_chest' } };
      }
      return { archetypeKey: 'floor_mobility_exercise', equipmentKind: 'floorMat', params: { variant: 'all_fours_stretch' } };
    },
  },
];
