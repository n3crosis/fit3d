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
      if (/\bpush[- ]?up\b/.test(ctx.name)) {
        return {
          archetypeKey: 'bosu_exercise',
          equipmentKind: 'bosuBall',
          params: { variant: 'pushup' },
        };
      }
      if (/\b(crunch|v sit|curl|twist|side bend)\b/.test(ctx.name)) {
        return {
          archetypeKey: 'bosu_exercise',
          equipmentKind: ctx.isDB ? 'bosuBallDumbbells' : 'bosuBall',
          params: { variant: 'crunch' },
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
      // Special dataset quirk: `0847 weighted seated bicep curl (on stability ball)` has raw equipment = medicine ball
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
          cameraOverride: { pos: [2.55, 1.92, 0.35], target: [0.0, 0.42, 0.04] },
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

  // 8. Elastic Resistance Bands (`band` & `resistance band`, priority 77)
  {
    priority: 77,
    test: (ctx) => ctx.isBand && !ctx.isCable,
    compile: (ctx) => {
      const n = ctx.name;
      if (/\b(pull[- ]?apart|reverse fly)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandTwoHand', params: { variant: 'pull_apart' } };
      }
      if (/\b(abduction|adduction|hip internal|hip extension|leg extension|hip lift|hip thrust|kickback|straight leg raise)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandAnkleLoop', params: { variant: 'ankle_kick' } };
      }
      if (/\b(pulldown|pull[- ]?up|triceps|pushdown)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandAnchorHigh', params: { variant: 'pulldown' } };
      }
      if (/\b(crunch|twist|pallof|v-?up|sit-?up|bicycle|jack knife)\b/.test(n) && !/\b(chest press|seated row|overhead press)\b/.test(n)) {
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
      if (/\b(squat|deadlift|pull through|calf|step-?up|lunge)\b/.test(n)) {
        return { archetypeKey: 'band_exercise', equipmentKind: 'bandUnderFoot', params: { variant: 'squat_hinge' } };
      }
      return { archetypeKey: 'band_exercise', equipmentKind: 'bandUnderFoot', params: { variant: 'curl' } };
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
      if (/\b(pike|pull-?in)\b/.test(n)) {
        return { archetypeKey: 'stability_ball_exercise', equipmentKind: 'stabilityBall', params: { variant: 'pike_rollout' } };
      }
      if (/\b(push-?up|dip)\b/.test(n)) {
        return { archetypeKey: 'stability_ball_exercise', equipmentKind: 'stabilityBall', params: { variant: 'pushup' } };
      }
      if (/\b(hamstring curl|leg raise|glute|bridge|diagonal kick|reverse hyper)\b/.test(n)) {
        return { archetypeKey: 'stability_ball_exercise', equipmentKind: 'stabilityBall', params: { variant: 'glute_bridge' } };
      }
      if (/\b(back extension|hyperextension|arm ups|prone|hug|lat stretch)\b/.test(n)) {
        return { archetypeKey: 'stability_ball_exercise', equipmentKind: 'stabilityBall', params: { variant: 'back_extension' } };
      }
      if ((ctx.isDB || ctx.isEzBar) && /\bcurl\b/.test(n)) {
        return {
          archetypeKey: 'stability_ball_exercise',
          equipmentKind: ctx.isEzBar ? 'stabilityBallEzBar' : 'stabilityBallDumbbells',
          params: { variant: 'seated_curl' },
        };
      }
      if ((ctx.isDB || ctx.isEzBar) && /\b(press|fly|pullover|extension|raise|triceps|kickback|row|shrug)\b/.test(n)) {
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
      if (/\b(bench press|jm bench|face press|anti gravity)\b/.test(n)) {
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

  // 12. Handheld Weight Plate & Weighted Plank (`weighted`, priority 73)
  {
    priority: 73,
    test: (ctx) =>
      ctx.isWeighted &&
      /\b(front plank|russian twist|svend press|front raise|round arm|halo|standing curl|hand squeeze|otis up)\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      if (/\bfront plank\b/.test(n)) {
        return { archetypeKey: 'weight_plate_exercise', equipmentKind: 'weightPlateMat', params: { variant: 'weighted_plank' } };
      }
      if (/\brussian twist\b/.test(n)) {
        return {
          archetypeKey: 'weight_plate_exercise',
          equipmentKind: 'weightPlate',
          params: { variant: 'russian_twist' },
          cameraOverride: { pos: [2.45, 1.48, 0.75], target: [0.0, 0.42, 0.04] },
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
];
