/**
 * Smith Machine, Sled Machine & Lower-Body Leverage Machine Classifier Rules (Wave 2D)
 *
 * Priorities: 84..93 (above upperMachineRules 70..83 & existingEquipmentRules 58..68,
 * below cardioRules 94..100).
 *
 * Covers:
 *   - 48/48 `smith machine` exercises -> `smith_exercise` on `smithMachine` / `smithBenchFlat/Incline/Decline`
 *   - 15/15 `sled machine` exercises  -> `hack_squat` (`hackSquatMachine`) for hack squats & angled sled calves,
 *                                        and existing `leg_press` (`legPressMachine`) for 45° leg/calf presses
 *   - Lower-body & hinge `leverage machine` exercises:
 *       * Seated / kneeling leg curl   -> `seated_leg_curl` (`seatedLegCurlMachine`)
 *       * Hip abduction / adduction    -> `hip_abductor_machine` / `hip_adductor_machine`
 *       * Seated / rotary calf raise   -> `seated_calf_machine` (`seatedCalfMachine`)
 *       * Standing / donkey calf raise -> `standing_calf_machine` (`standingCalfMachine`)
 *       * Rear kick / hip extension    -> `rear_kick_machine` (`rearKickMachine`)
 *       * Machine hip thrust           -> `hip_thrust_machine` (`hipThrustMachine`)
 *       * Leverage deadlift / shrug / seated good morning -> `leverage_deadlift` (`leverageDeadliftMachine`)
 *       * Alternate / horizontal leg press -> `leg_press` (`legPressMachine`)
 *       * Preserves existing curated `lever leg extension` (`legExtensionMachine`) and
 *         `lever lying leg curl` (`legCurlMachine`) untouched!
 */

const SMITH_BENCH_CAM = { pos: [2.10, 2.25, 1.95], target: [0.0, 0.78, -0.12] };

export const SMITH_AND_LOWER_MACHINE_RULES = [
  // ==========================================================================
  // 1. ALL 48 SMITH MACHINE EXERCISES (Priority 92)
  // ==========================================================================
  {
    priority: 92,
    test: (ctx) => ctx.isSmith,
    compile(ctx) {
      const n = ctx.name;
      const baseParams = {
        gripWidth: ctx.gripWidth,
        pronation: ctx.pronation,
        sumo: ctx.sumo,
        singleLeg: ctx.singleLeg,
        alternating: ctx.alternating,
      };

      // A. Smith Decline Bench Presses (including close-grip & reverse-grip decline)
      if (ctx.decline && /\b(bench|press|tricep|extension)\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithBenchDecline',
          params: { ...baseParams, variant: 'bench_decline' },
          cameraOverride: SMITH_BENCH_CAM,
        };
      }

      // B. Smith Incline Bench Presses, Shoulder Raises & Incline Triceps Extension
      if (ctx.incline && /\b(bench|press|shoulder raises?|tricep|extension)\b/.test(n)) {
        const isTri = /\b(tricep|extension)\b/.test(n);
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithBenchIncline',
          params: {
            ...baseParams,
            variant: 'bench_incline',
            gripWidth: isTri ? 0.72 : ctx.gripWidth,
          },
          cameraOverride: SMITH_BENCH_CAM,
        };
      }

      // C. Smith Seated Shoulder Press (on incline/upright Smith bench)
      if (ctx.seated && /\b(shoulder press|military press|overhead press)\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithBenchIncline',
          params: { ...baseParams, variant: 'seated_press' },
          cameraOverride: SMITH_BENCH_CAM,
        };
      }

      // D. Smith Flat Bench Presses (flat, wide, close-grip, reverse-grip)
      if (/\b(bench press|reverse-grip press)\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithBenchFlat',
          params: { ...baseParams, variant: 'bench_flat' },
          cameraOverride: SMITH_BENCH_CAM,
        };
      }

      // E. Smith Hip Raise (waist / abs)
      if (/\bhip raise\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithBenchFlat',
          params: { ...baseParams, variant: 'hip_raise' },
          cameraOverride: SMITH_BENCH_CAM,
        };
      }

      // F. Smith Behind-Neck / Behind-Head Press
      if (/\bbehind (neck|head)\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: { ...baseParams, variant: 'behind_neck_press' },
        };
      }

      // G. Smith Standing Overhead / Shoulder / Military Press
      if (/\b(shoulder press|military press|overhead press)\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: { ...baseParams, variant: 'overhead_press' },
        };
      }

      // H. Smith Calf Raises & Toe Raises (standing, reverse, seated-on-smith, one-leg)
      if (/\b(calf|toe raise)\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: { ...baseParams, variant: 'calf_raise' },
        };
      }

      // I. Smith Lunges & Split Squats
      if (/\b(lunge|split squat)\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: { ...baseParams, variant: 'lunge' },
        };
      }

      // J. Smith Front Squat
      if (/\bfront squat\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: { ...baseParams, variant: 'front_squat' },
        };
      }

      // K. Smith Good Morning
      if (/\bgood morning\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: { ...baseParams, variant: 'good_morning' },
        };
      }

      // L. Smith Squats & Smith Leg Press (squat, full squat, low bar, chair, hack, sumo, leg press)
      if (/\b(squat|leg press)\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: {
            ...baseParams,
            variant: 'squat',
            narrow: /\b(chair|narrow|closer)\b/.test(n),
          },
        };
      }

      // M. Smith Deadlift
      if (/\bdeadlift\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: { ...baseParams, variant: 'deadlift' },
        };
      }

      // N. Smith Upright Row
      if (/\bupright row\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: { ...baseParams, variant: 'upright_row' },
        };
      }

      // O. Smith Bent-Over / Narrow / One-Arm / Rear-Delt / Reverse-Grip Rows
      if (/\brow\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: { ...baseParams, variant: 'bent_row' },
        };
      }

      // P. Smith Wrist Curl (seated or standing behind back)
      if (/\bwrist curl\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: {
            ...baseParams,
            variant: 'wrist_curl',
            behindBack: /\bback\b/.test(n),
          },
        };
      }

      // Q. Smith Bicep Drag Curl
      if (/\b(bicep|curl)\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: { ...baseParams, variant: 'drag_curl' },
        };
      }

      // R. Smith Shrug (front or behind-back)
      if (/\bshrug\b/.test(n)) {
        return {
          archetypeKey: 'smith_exercise',
          equipmentKind: 'smithMachine',
          params: {
            ...baseParams,
            variant: 'shrug',
            behindBack: /\bback\b/.test(n),
          },
        };
      }

      // Default safety fallback for any future Smith exercise
      return {
        archetypeKey: 'smith_exercise',
        equipmentKind: 'smithMachine',
        params: { ...baseParams, variant: 'squat' },
      };
    },
  },

  // ==========================================================================
  // 2. SLED MACHINE — HACK SQUAT & ANGLED SLED CALF RAISES (Priority 90)
  //    (45° leg press & calf-press-on-leg-press remain on `legPressMachine`!)
  // ==========================================================================
  {
    priority: 90,
    test: (ctx) =>
      ctx.isSled &&
      (/\b(hack|lying squat|forward angled calf)\b/.test(ctx.name) ||
        (/\bhack\b/.test(ctx.name) && /\bcalf\b/.test(ctx.name))),
    compile(ctx) {
      const n = ctx.name;
      const isCalf = /\bcalf\b/.test(n);
      const isSingle = ctx.singleLeg || /\bone leg\b/.test(n);
      const isNarrow = /\b(closer|narrow|close)\b/.test(n);
      return {
        archetypeKey: 'hack_squat',
        equipmentKind: 'hackSquatMachine',
        params: {
          variant: isCalf ? (isSingle ? 'single_leg_calf' : 'calf_raise') : isNarrow ? 'narrow_squat' : 'squat',
        },
      };
    },
  },
  // Remaining Sled 45° Leg Press / Lying Calf Press on Leg Press -> existing 45° `legPressMachine`
  {
    priority: 89,
    test: (ctx) => ctx.isSled,
    compile(ctx) {
      return {
        archetypeKey: 'leg_press',
        equipmentKind: 'legPressMachine',
        params: {
          singleLeg: ctx.singleLeg || /\bone leg\b/.test(ctx.name),
          wide: /\bwide\b/.test(ctx.name),
        },
      };
    },
  },

  // ==========================================================================
  // 3. LOWER-BODY LEVERAGE MACHINES (Priorities 85..88)
  // ==========================================================================

  // 3a. Seated & Kneeling Leverage Leg Curl -> `seatedLegCurlMachine`
  //     (Prone `lever lying leg curl` stays on existing `legCurlMachine`!)
  {
    priority: 88,
    test: (ctx) =>
      ctx.isLeverage && /\bleg curl\b/.test(ctx.name) && !/\b(lying|prone)\b/.test(ctx.name),
    compile(ctx) {
      return {
        archetypeKey: 'seated_leg_curl',
        equipmentKind: 'seatedLegCurlMachine',
        params: {
          singleLeg: ctx.kneeling || ctx.singleLeg,
        },
      };
    },
  },

  // 3b. Seated Hip Abductor Machine -> `hipAbductorMachine`
  {
    priority: 88,
    test: (ctx) => ctx.isLeverage && /\bhip abduction\b|\babductor\b/.test(ctx.name),
    compile() {
      return {
        archetypeKey: 'hip_abductor_machine',
        equipmentKind: 'hipAbductorMachine',
        params: {},
      };
    },
  },

  // 3c. Seated Hip Adductor Machine -> `hipAdductorMachine`
  {
    priority: 88,
    test: (ctx) => ctx.isLeverage && /\bhip adduction\b|\badductor\b/.test(ctx.name),
    compile() {
      return {
        archetypeKey: 'hip_adductor_machine',
        equipmentKind: 'hipAdductorMachine',
        params: {},
      };
    },
  },

  // 3d. Standing & Donkey Leverage Calf Raise -> `standingCalfMachine`
  {
    priority: 87,
    test: (ctx) =>
      ctx.isLeverage && /\bcalf\b/.test(ctx.name) && /\b(standing|donkey)\b/.test(ctx.name),
    compile(ctx) {
      return {
        archetypeKey: 'standing_calf_machine',
        equipmentKind: 'standingCalfMachine',
        params: {
          variant: /\bdonkey\b/.test(ctx.name) ? 'donkey' : 'standing',
        },
      };
    },
  },

  // 3e. Seated / Rotary / Press Leverage Calf Raise -> `seatedCalfMachine`
  //     (Keep `on leg press machine` on `legPressMachine`!)
  {
    priority: 86,
    test: (ctx) =>
      ctx.isLeverage &&
      /\bcalf\b/.test(ctx.name) &&
      !/\b(standing|donkey|leg press)\b/.test(ctx.name),
    compile() {
      return {
        archetypeKey: 'seated_calf_machine',
        equipmentKind: 'seatedCalfMachine',
        params: {},
      };
    },
  },

  // 3f. Machine Hip Thrust -> `hipThrustMachine`
  {
    priority: 87,
    test: (ctx) => ctx.isLeverage && /\b(hip thrust|glute thrust|glute bridge)\b/.test(ctx.name),
    compile() {
      return {
        archetypeKey: 'hip_thrust_machine',
        equipmentKind: 'hipThrustMachine',
        params: {},
      };
    },
  },

  // 3g. Glute Rear Kick / Leverage Hip Extension / Reverse Hyper -> `rearKickMachine`
  {
    priority: 86,
    test: (ctx) =>
      ctx.isLeverage && /\b(rear kick|glute kick|hip extension|reverse hyperextension)\b/.test(ctx.name),
    compile() {
      return {
        archetypeKey: 'rear_kick_machine',
        equipmentKind: 'rearKickMachine',
        params: {},
      };
    },
  },

  // 3h. Leverage Deadlift, Shrug, Gripless Shrug & Seated Good Morning -> `leverageDeadliftMachine`
  {
    priority: 86,
    test: (ctx) =>
      ctx.isLeverage && /\b(deadlift|shrug|good morning)\b/.test(ctx.name),
    compile(ctx) {
      const n = ctx.name;
      const variant = /\bshrug\b/.test(n)
        ? 'shrug'
        : /\bgood morning\b/.test(n)
          ? 'good_morning'
          : 'deadlift';
      return {
        archetypeKey: 'leverage_deadlift',
        equipmentKind: 'leverageDeadliftMachine',
        params: { variant },
      };
    },
  },

  // 3i. Remaining Leverage Horizontal / Alternate Leg Press & Leg-Press Calf Raise -> `legPressMachine`
  {
    priority: 85,
    test: (ctx) => ctx.isLeverage && /\bleg press\b/.test(ctx.name),
    compile(ctx) {
      return {
        archetypeKey: 'leg_press',
        equipmentKind: 'legPressMachine',
        params: {
          singleLeg: ctx.singleLeg || /\bone leg\b/.test(ctx.name),
          alternating: ctx.alternating,
        },
      };
    },
  },
];
