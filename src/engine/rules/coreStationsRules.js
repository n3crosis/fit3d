/**
 * Wave 2E Modular Classifier Rules — Core & Bench Stations (`coreAndBenchStations.js`)
 *
 * Priorities strictly bounded in [85..92]:
 *   - Higher than `functionalPropsRules` (72..82) and `existingEquipmentRules` (55..68),
 *     so EZ-bar preacher curls (`88`), seated EZ-bar curls/triceps (`86`), and bench dips (`88`)
 *     bind to their dedicated Technogym stations.
 *   - Lower than `upperMachineRules` (93+) & `cardioRules` (94..100), so `leverage machine`
 *     preacher curls yield cleanly to `armCurlMachine`.
 */

const CAM_PREACHER = { pos: [2.45, 1.62, -0.95], target: [0.0, 0.84, 0.16] };
const CAM_ROMAN = { pos: [2.78, 1.50, 1.78], target: [0.0, 0.86, 0.16] };
const CAM_GHD = { pos: [3.22, 1.68, 2.08], target: [0.0, 1.18, 0.08] };
const CAM_AB_CRUNCH = { pos: [2.25, 1.40, 1.98], target: [0.0, 0.94, 0.02] };
const CAM_ROTARY = { pos: [2.25, 1.36, 2.08], target: [0.0, 0.78, 0.14] };
const CAM_LOWER_BACK = { pos: [2.28, 1.32, 1.88], target: [0.0, 0.80, 0.04] };
const CAM_UTILITY = { pos: [2.16, 1.44, 2.08], target: [0.0, 0.94, 0.12] };
const CAM_BENCH_DIP = { pos: [2.02, 1.14, 1.98], target: [0.0, 0.48, 0.08] };

export const CORE_STATIONS_RULES = [
  // =========================================================================
  // Priority 91: Articulated Artis Core Strength Machines
  //   - Abdominal Crunch Machine (`abCrunchMachine`)
  //   - Rotary Torso Machine (`rotaryTorsoMachine`)
  //   - Lower Back Extension Machine (`lowerBackMachine`)
  // =========================================================================
  {
    priority: 91,
    test: (ctx) => ctx.isLeverage && /\bcrunch\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      const variant = /leg raise/.test(n)
        ? 'leg_raise_crunch'
        : /chest pad/.test(n)
          ? 'chest_pad'
          : 'overhead_handle';
      return {
        archetypeKey: 'ab_crunch_machine',
        equipmentKind: 'abCrunchMachine',
        params: { variant },
        cameraOverride: CAM_AB_CRUNCH,
        modifiers: ['artis-ab-crunch'],
      };
    },
  },
  {
    priority: 91,
    test: (ctx) => ctx.isLeverage && /\b(twist|rotary torso|torso rotation|oblique)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'rotary_torso_machine',
      equipmentKind: 'rotaryTorsoMachine',
      params: {},
      cameraOverride: CAM_ROTARY,
      modifiers: ['artis-rotary-torso'],
    }),
  },
  {
    priority: 91,
    test: (ctx) =>
      ctx.isLeverage &&
      /\bback extension\b/.test(ctx.name) &&
      !/reverse/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'lower_back_machine',
      equipmentKind: 'lowerBackMachine',
      params: {},
      cameraOverride: CAM_LOWER_BACK,
      modifiers: ['artis-lower-back'],
    }),
  },

  // =========================================================================
  // Priority 90: Glute-Ham Developer (GHD) Bench (`ghdBench`)
  //   - Glute-Ham Raise (`3193`), Reverse Hyperextension (`0593`), GHD Sit-Up
  // =========================================================================
  {
    priority: 90,
    test: (ctx) =>
      !ctx.isStabilityBall &&
      /\b(glute[- ]ham|ghd|reverse hyperextension)\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      const variant = /reverse hyper/.test(n)
        ? 'reverse_hyper'
        : /sit[- ]?up/.test(n)
          ? 'ghd_situp'
          : 'glute_ham_raise';
      return {
        archetypeKey: 'ghd_exercise',
        equipmentKind: 'ghdBench',
        params: { variant },
        cameraOverride: CAM_GHD,
        modifiers: ['ghd-bench'],
      };
    },
  },

  // =========================================================================
  // Priority 89: 45° Roman Chair / Hyperextension Bench (`romanChair`)
  //   - Bodyweight / Bench / Weighted Hyperextensions (`0489`, `0488`)
  //   - Excludes stability ball hyperextensions (`functionalPropsRules`)
  // =========================================================================
  {
    priority: 89,
    test: (ctx) =>
      !ctx.isStabilityBall &&
      !ctx.isLeverage &&
      !ctx.isBand &&
      /\b(hyperextension|roman chair)\b/.test(ctx.name) &&
      !/reverse/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'roman_chair_extension',
      equipmentKind: 'romanChair',
      params: { variant: /side bend/.test(ctx.name) ? 'side_bend' : 'hyperextension' },
      cameraOverride: CAM_ROMAN,
      modifiers: ['roman-chair'],
    }),
  },

  // =========================================================================
  // Priority 88: Preacher / Scott Curl Bench (`preacherBench*`)
  //   - Covers ALL 22 free-weight, EZ-bar, dumbbell & cable preacher curls
  //   - Yields `leverage machine` preacher curls to `upperMachineRules` (93+)
  //   - Excludes `stability ball` preacher curls & `dumbbell scott press`
  // =========================================================================
  {
    priority: 88,
    test: (ctx) =>
      !ctx.isLeverage &&
      !ctx.isStabilityBall &&
      !ctx.isBand &&
      /\bpreacher\b/.test(ctx.name),
    compile: (ctx) => {
      const equipmentKind = ctx.isEzBar
        ? 'preacherBenchEzBar'
        : ctx.isCable
          ? 'preacherBenchCable'
          : ctx.eq === 'barbell' || ctx.isOlympicBar
            ? 'preacherBenchBarbell'
            : 'preacherBenchDumbbells';
      const isOneArm = /\b(one arm|single arm)\b/.test(ctx.name) && equipmentKind === 'preacherBenchDumbbells';
      return {
        archetypeKey: 'preacher_curl',
        equipmentKind,
        params: {
          equipmentKind,
          oneArm: isOneArm,
          alternating: isOneArm ? false : ctx.alternating,
          pronation: ctx.pronation || (/zottman/.test(ctx.name) ? 'supinated' : null),
          gripWidth: ctx.gripWidth,
        },
        cameraOverride: CAM_PREACHER,
        modifiers: ['scott-preacher-bench'],
      };
    },
  },

  // =========================================================================
  // Priority 88: Bench Dip Station (`benchDip` — transverse `bench_flat.glb`)
  //   - Covers ALL 6 bench dip / three bench dip / weighted bench dip exercises
  // =========================================================================
  {
    priority: 88,
    test: (ctx) =>
      !ctx.isStabilityBall &&
      !ctx.isMachine &&
      (/\bbench dips?\b/.test(ctx.name) || /\btriceps dip \(bench/.test(ctx.name)),
    compile: (ctx) => ({
      archetypeKey: 'bench_dip_station',
      equipmentKind: 'benchDip',
      params: {
        variant: /knees bent/.test(ctx.name) ? 'knees_bent' : 'legs_extended',
        gripWidth: ctx.gripWidth,
      },
      cameraOverride: CAM_BENCH_DIP,
      modifiers: ['transverse-bench-dip'],
    }),
  },

  // =========================================================================
  // Priority 86: Seated Utility / Shoulder Bench (`utilityBench*`, 80° upright)
  //   - Seated DB / Barbell / EZ-Bar shoulder presses, Arnold/Scott/Bradford presses,
  //     seated curls, concentration curls, seated lateral/front raises, seated overhead
  //     triceps extensions, seated kickbacks, and seated/over-bench wrist curls.
  // =========================================================================
  {
    priority: 86,
    test: (ctx) => {
      if (
        ctx.isMachine ||
        ctx.isCable ||
        ctx.isBand ||
        ctx.isStabilityBall ||
        ctx.isBosu ||
        ctx.isMedBall ||
        ctx.isKB
      ) {
        return false;
      }
      const isFreeEq =
        ctx.eq === 'dumbbell' || ctx.eq === 'barbell' || ctx.eq === 'ez barbell' || ctx.eq === 'olympic barbell';
      if (!isFreeEq) return false;
      const n = ctx.name;
      if (/\b(stretch|calf|calves|good morning|twist|preacher|incline|decline|lying|standing|squat|lunge|deadlift|row|fly|pullover)\b/.test(n)) {
        return false;
      }
      // Explicitly seated upper-body exercises, Arnold/Scott press, concentration curl, or over-bench wrist curls
      const isSeatedUpper =
        ctx.seated ||
        /\b(arnold press|scott press|concentration curl)\b/.test(n) ||
        /\bover( a)? bench\b.*wrist curl|\bwrist curl over( a)? bench\b/.test(n);
      if (!isSeatedUpper) return false;

      return (
        /\b(press|shoulder|curls?|raise|triceps?|extension|kickback|wrist|rotate|shrug)\b/.test(n) ||
        ctx.bodyPart === 'shoulders' ||
        ctx.bodyPart === 'upper arms' ||
        ctx.bodyPart === 'lower arms'
      );
    },
    compile: (ctx) => {
      const n = ctx.name;
      const equipmentKind = ctx.isEzBar
        ? 'utilityBenchEzBar'
        : ctx.eq === 'barbell' || ctx.isOlympicBar
          ? 'utilityBenchBarbell'
          : 'utilityBenchDumbbells';

      const isOneArm =
        equipmentKind === 'utilityBenchDumbbells' &&
        (/\b(one arm|single arm)\b/.test(n) || /\bconcentration curl\b/.test(n));

      let variant = 'shoulder_press';
      const params = {
        equipmentKind,
        oneArm: isOneArm,
        alternating: isOneArm ? false : ctx.alternating,
        pronation: ctx.pronation,
        gripWidth: ctx.gripWidth,
      };

      if (/\b(wrist curls?|one arm rotate)\b/.test(n)) {
        variant = 'wrist_curl';
        if (/palms down|revers/.test(n)) params.pronation = 'pronated';
        else if (/neutral/.test(n)) params.pronation = 'neutral';
        else if (/palms up/.test(n)) params.pronation = 'supinated';
        if (/rotate/.test(n)) params.rotate = true;
      } else if (/\bkickback\b/.test(n)) {
        variant = 'kickback';
      } else if (/\b(triceps?|bench extension)\b/.test(n) || (ctx.target === 'triceps' && /\bextension\b/.test(n))) {
        variant = 'overhead_triceps';
        if (/behind neck|behind head/.test(n)) params.behindNeck = true;
      } else if (/\barnold press\b/.test(n)) {
        variant = 'arnold_press';
      } else if (/\bcurls? to shoulder press\b/.test(n)) {
        variant = 'biceps_curl';
        params.curlToPress = true;
      } else if (/\bconcentration curls?\b/.test(n)) {
        variant = 'concentration_curl';
      } else if (/\bcurls?\b/.test(n)) {
        variant = 'biceps_curl';
      } else if (/\blateral raise\b/.test(n)) {
        variant = 'lateral_raise';
        if (/bent arm/.test(n)) params.bentArm = true;
      } else if (/\bfront raise\b/.test(n)) {
        variant = 'front_raise';
      } else if (/\bshrug\b/.test(n)) {
        variant = 'shrug';
      } else {
        variant = 'shoulder_press';
        if (/behind head|behind neck|bradford/.test(n)) params.behindNeck = true;
      }

      params.variant = variant;

      return {
        archetypeKey: 'utility_bench_seated',
        equipmentKind,
        params,
        cameraOverride: CAM_UTILITY,
        modifiers: ['utility-bench-80deg'],
      };
    },
  },
];
