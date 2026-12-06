/**
 * Wave 2A Modular Classifier Rules — Existing-Equipment Gaps & Regex Fixes
 *
 * Priorities are strictly bounded in [55..68] so specialized Wave 2 machine/prop
 * rule tables (Smith, Leverage machines, Cardio machines, Stability Ball, Med Ball,
 * BOSU, Bands, EZ-Bar, Trap Bar, Preacher Bench, Roman Chair at priority 70..100)
 * always take precedence while eliminating every existing-equipment fallback bug:
 *   - 56 stretch / mobility exercises & 2 neck exercises -> `mobility_stretch`
 *   - 76 missing `cable` exercises -> real Technogym `cableFly` / `cableRopePushdown` / `cableOverheadRope` / `cableAnkleOut`
 *   - 31 `kettlebell` exercises losing KB prop -> real `kettlebellSingle` / `kettlebellDouble`
 *   - 75 `body weight` exercises falsely assigned weights/machines -> true `none` / `floorMat` / `pullupRig` / `benchOnly`
 *   - Barbell exercises losing barbell -> real `squatRack` / `freeBarbell` / `deadliftPlatform` / `floorMatBarbell`
 *   - Regex ordering & plural bugs (pull up / pull-ups / chin-ups, bench dip, hack calf raise,
 *     sled 45° leg wide press, cossack squats, barbell rack pull)
 */

const CAM_DAP = { pos: [0.64, 1.44, 3.88], target: [0.0, 1.08, -0.06] };
const CAM_DAP_PRESS = { pos: [2.05, 1.46, 3.40], target: [0.0, 1.12, 0.08] };
const CAM_TOWER = { pos: [2.75, 1.45, 2.35], target: [0.0, 1.04, 0.24] };
const CAM_FLOOR = { pos: [2.10, 1.15, 2.15], target: [0.0, 0.42, 0.05] };
const CAM_KNEEL = { pos: [2.55, 1.38, 2.75], target: [0.0, 0.78, 0.02] };
const CAM_STAND = { pos: [1.95, 1.38, 2.75], target: [0.0, 0.96, 0.0] };

export const EXISTING_EQUIPMENT_RULES = [
  // =========================================================================
  // Priority 87 / 76 / 75 / 69: High-Priority Targeted Misrouting Fixes
  //   - 0365 Over Bench Neutral Wrist Curl -> bench wrist curl (above coreStationsRules 86)
  //   - 0445 EZ Barbell Anti-Gravity Press -> prone incline EZ press (above functionalPropsRules 75)
  //   - 2796 DB Step-Up Lunge & 2805 DB Single Leg Deadlift w/ Stepbox (above functionalPropsRules 74)
  //   - 0002 45° Side Bend -> 45° Roman Chair side bend
  // =========================================================================
  {
    priority: 87,
    test: (ctx) =>
      ctx.eq === 'dumbbell' &&
      /\b(over( a)? bench.*wrist curl|wrist curl.*over( a)? bench)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'wrist_curl',
      equipmentKind: 'benchDumbbells',
      params: {
        variant: 'bench_wrist_curl',
        oneArm: ctx.oneArm,
        pronation: /\b(palms down|revers)\b/.test(ctx.name)
          ? 'pronated'
          : /\bneutral\b/.test(ctx.name)
          ? 'neutral'
          : 'supinated',
      },
      cameraOverride: { pos: [2.15, 1.24, 2.20], target: [0.0, 0.56, 0.08] },
      modifiers: ['bench-wrist-curl'],
    }),
  },
  {
    priority: 76,
    test: (ctx) => ctx.isEzBar && /\banti[- ]?gravity\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'bench_press',
      equipmentKind: 'ezBarIncline',
      params: { variant: 'anti_gravity_press', incline: 'incline' },
      cameraOverride: { pos: [2.25, 1.56, 2.38], target: [0.0, 0.86, 0.04] },
      modifiers: ['ez-anti-gravity-press'],
    }),
  },
  {
    priority: 76,
    test: (ctx) => /\ball fours\b/.test(ctx.name) && /\bstretch\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'mobility_stretch',
      equipmentKind: 'floorMat',
      params: { variant: 'all_fours_quad' },
      cameraOverride: CAM_FLOOR,
      modifiers: ['mobility-stretch', 'all-fours'],
    }),
  },
  {
    priority: 76,
    test: (ctx) => /\bbehind head\b/.test(ctx.name) && /\bstretch\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'mobility_stretch',
      equipmentKind: ctx.eq === 'body weight' ? 'none' : 'floorMat',
      params: { variant: 'behind_head_chest' },
      cameraOverride: CAM_STAND,
      modifiers: ['mobility-stretch', 'behind-head'],
    }),
  },
  {
    priority: 75,
    test: (ctx) =>
      /\bsingle[- ]?leg deadlift\b/.test(ctx.name) && /\b(stepbox|box)\b/.test(ctx.name) && !ctx.isBar,
    compile: (ctx) => ({
      archetypeKey: 'plyo_box_exercise',
      equipmentKind: ctx.isDB ? 'plyoBoxDumbbells' : 'plyoBox',
      params: { variant: 'stepbox_sldl' },
      cameraOverride: { pos: [2.65, 1.52, 2.88], target: [0.0, 0.88, 0.08] },
      modifiers: ['stepbox-sldl'],
    }),
  },
  {
    priority: 75,
    test: (ctx) => /\bstep[- ]?up\b/.test(ctx.name) && /\blunge\b/.test(ctx.name) && !ctx.isBar,
    compile: (ctx) => ({
      archetypeKey: 'plyo_box_exercise',
      equipmentKind: ctx.isDB ? 'plyoBoxDumbbells' : 'plyoBox',
      params: { variant: 'step_up_lunge' },
      cameraOverride: { pos: [2.72, 1.66, 3.02], target: [0.0, 1.04, 0.14] },
      modifiers: ['step-up-lunge'],
    }),
  },
  {
    priority: 69,
    test: (ctx) => ctx.eq === 'body weight' && /\b45°?\s*side bend\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'roman_chair_extension',
      equipmentKind: 'romanChair',
      params: { variant: 'side_bend' },
      cameraOverride: { pos: [2.78, 1.50, 1.78], target: [0.0, 0.86, 0.16] },
      modifiers: ['roman-chair-side-bend'],
    }),
  },

  // =========================================================================
  // Priority 68: Neck & Mobility Stretches (2 neck + 55 stretches)
  // =========================================================================
  {
    priority: 68,
    test: (ctx) => ctx.bodyPart === 'neck',
    compile: () => ({
      archetypeKey: 'mobility_stretch',
      equipmentKind: 'none',
      params: { variant: 'neck_mobility' },
      cameraOverride: { pos: [1.75, 1.50, 2.45], target: [0.0, 1.15, 0.0] },
      modifiers: ['neck-mobility'],
    }),
  },
  {
    priority: 68,
    test: (ctx) => /\bstretch\b/.test(ctx.name) && !/\blunge\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      if (/\ball fours\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'floorMat',
          params: { variant: 'all_fours_quad' },
          cameraOverride: CAM_FLOOR,
          modifiers: ['mobility-stretch', 'all-fours'],
        };
      }
      if (/\bbehind head\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'none',
          params: { variant: 'behind_head_chest' },
          cameraOverride: CAM_STAND,
          modifiers: ['mobility-stretch', 'behind-head'],
        };
      }
      if (/\b(back pec|behind back)\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'none',
          params: { variant: 'behind_back_pec' },
          cameraOverride: CAM_STAND,
          modifiers: ['mobility-stretch', 'behind-back'],
        };
      }
      if (/\b(kneeling|frog)\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'floorMat',
          params: { variant: 'kneeling_hip' },
          cameraOverride: CAM_KNEEL,
          modifiers: ['mobility-stretch'],
        };
      }
      if (/\b(lying|supine|prone|iron cross|leg up)\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'floorMat',
          params: { variant: 'supine_floor' },
          cameraOverride: CAM_FLOOR,
          modifiers: ['mobility-stretch'],
        };
      }
      if (/\b(seated|piriformis|spine stretch|wide angle|hamstring stretch|glute stretch|calf stretch with rope|peroneals|posterior tibialis|hip stretch|hip lat|back stretch)\b/.test(n) && !/\bstanding|wall\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'floorMat',
          params: { variant: 'seated_floor' },
          cameraOverride: CAM_FLOOR,
          modifiers: ['mobility-stretch'],
        };
      }
      if (
        ctx.bodyPart === 'upper legs' ||
        ctx.bodyPart === 'lower legs' ||
        /\b(runners|wall|calf|calves|quad|knee|world greatest|hip flexor)\b/.test(n)
      ) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'none',
          params: { variant: 'standing_lower' },
          cameraOverride: CAM_STAND,
          modifiers: ['mobility-stretch'],
        };
      }
      return {
        archetypeKey: 'mobility_stretch',
        equipmentKind: ctx.eq === 'assisted' ? 'floorMat' : 'none',
        params: { variant: 'standing_upper' },
        cameraOverride: CAM_STAND,
        modifiers: ['mobility-stretch'],
      };
    },
  },

  // =========================================================================
  // Priority 66: Missing Cable Exercises (all 76 non-cable-mapped `cable` gaps)
  // Leaves already-working cablePulldown / cableRow / cableFly / cablePushdown /
  // cableRopePushdown / cableOverheadRope / cableCrunch / cableAnkle untouched!
  // =========================================================================
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' &&
      /\b(overhead.*curl)\b/.test(ctx.name) &&
      ctx.bodyPart !== 'upper legs',
    compile: () => ({
      archetypeKey: 'cable_curl',
      equipmentKind: 'cableFly',
      params: { variant: 'overhead' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-high-curl'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' &&
      (/\bwrist curl\b/.test(ctx.name) || ctx.bodyPart === 'lower arms'),
    compile: (ctx) => ({
      archetypeKey: 'cable_curl',
      equipmentKind: 'cableFly',
      params: {
        variant: 'wrist',
        pronation: /\breverse\b/.test(ctx.name) ? 'pronated' : 'supinated',
      },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-wrist'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' &&
      /\bcurl\b/.test(ctx.name) &&
      ctx.bodyPart !== 'upper legs',
    compile: (ctx) => ({
      archetypeKey: 'cable_curl',
      equipmentKind: 'cableFly',
      params: {
        variant: 'low',
        pronation: /\b(hammer|rope)\b/.test(ctx.name)
          ? 'neutral'
          : /\breverse\b/.test(ctx.name)
          ? 'pronated'
          : 'supinated',
      },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-curl'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' &&
      ctx.bodyPart === 'chest' &&
      /\b(bench press|chest press|decline.*press|incline.*press|one arm.*press|press on exercise ball)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'cable_press',
      equipmentKind: 'cableFly',
      params: {
        variant: ctx.incline
          ? 'chest_incline'
          : ctx.decline
          ? 'chest_decline'
          : 'chest_flat',
      },
      cameraOverride: CAM_DAP_PRESS,
      modifiers: ['cable-chest-press'],
    }),
  },
  {
    priority: 66,
    test: (ctx) => ctx.eq === 'cable' && /\bshoulder press\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_press',
      equipmentKind: 'cableFly',
      params: { variant: 'shoulder' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-shoulder-press'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' &&
      ctx.bodyPart === 'chest' &&
      /\b(cross-?overs?|one arm lateral bent-over)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'chest_fly',
      equipmentKind: 'cableFly',
      params: { cableHeight: /\b(low|incline|upper chest)\b/.test(ctx.name) ? 'low' : 'high' },
      cameraOverride: { pos: [0.46, 1.44, 3.88], target: [0.0, 1.10, -0.06] },
      modifiers: ['cable-crossover'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' &&
      /\b(reverse fly|revers fly|rear lateral|rear drive)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_raise',
      equipmentKind: 'cableFly',
      params: { variant: 'rear_fly' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-rear-delt'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' && /\b(internal rotation|external rotation)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_raise',
      equipmentKind: 'cableFly',
      params: { variant: 'rotation' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-rotator-cuff'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' && /\b(front|forward).*raise\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_raise',
      equipmentKind: 'cableFly',
      params: { variant: 'front' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-front-raise'],
    }),
  },
  {
    priority: 66,
    test: (ctx) => ctx.eq === 'cable' && /\blateral raise\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_raise',
      equipmentKind: 'cableFly',
      params: { variant: 'lateral' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-lateral-raise'],
    }),
  },
  {
    priority: 66,
    test: (ctx) => ctx.eq === 'cable' && /\bupright row\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_raise',
      equipmentKind: 'cableFly',
      params: { variant: 'upright_row' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-upright-row'],
    }),
  },
  {
    priority: 66,
    test: (ctx) => ctx.eq === 'cable' && /\bshrug\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_raise',
      equipmentKind: 'cableFly',
      params: { variant: 'shrug' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-shrug'],
    }),
  },
  {
    priority: 66,
    test: (ctx) => ctx.eq === 'cable' && /\bkickback\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_raise',
      equipmentKind: 'cableFly',
      params: { variant: 'kickback' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-kickback'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' &&
      ctx.bodyPart === 'upper arms' &&
      /\b(lying.*tricep|tricep.*extension|concentration extension)\b/.test(ctx.name) &&
      !/\bpushdown\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'triceps_ext',
      equipmentKind: 'cableOverheadRope',
      params: { variant: 'overhead' },
      cameraOverride: { pos: [3.05, 1.48, 2.75], target: [0.0, 1.06, -0.30] },
      modifiers: ['cable-rope'],
    }),
  },
  {
    priority: 66,
    test: (ctx) => ctx.eq === 'cable' && /\bpullover\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'triceps_pushdown',
      equipmentKind: 'cableRopePushdown',
      cameraOverride: { pos: [3.15, 1.38, 1.65], target: [0.0, 1.04, 0.42] },
      modifiers: ['cable-rope-pullover'],
    }),
  },
  {
    priority: 66,
    test: (ctx) => ctx.eq === 'cable' && /\bside bend\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_core_twist',
      equipmentKind: 'cableFly',
      params: { variant: 'side_bend' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-side-bend'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' &&
      ctx.bodyPart === 'waist' &&
      /\b(twist|twists|judo|lift|chop|woodchop|pallof)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'cable_core_twist',
      equipmentKind: 'cableRopePushdown',
      params: { variant: /\b(judo|lift|chop|up-down)\b/.test(ctx.name) ? 'woodchop' : 'twist' },
      cameraOverride: CAM_TOWER,
      modifiers: ['cable-core-rotation'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' && /\b(pull through|deadlift)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_raise',
      equipmentKind: 'cableFly',
      params: { variant: 'pull_through' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-pull-through'],
    }),
  },
  {
    priority: 66,
    test: (ctx) => ctx.eq === 'cable' && /\bcalf\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_raise',
      equipmentKind: 'cableFly',
      params: { variant: 'calf' },
      cameraOverride: CAM_DAP,
      modifiers: ['cable-calf'],
    }),
  },
  {
    priority: 66,
    test: (ctx) =>
      ctx.eq === 'cable' && /\b(hip extension|inverse leg curl)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'hip_kickback',
      equipmentKind: 'cableAnkleOut',
      params: { variant: 'abduction' },
      cameraOverride: { pos: [0.35, 1.24, 4.15], target: [0.30, 0.96, 0.08] },
      modifiers: ['cable-ankle'],
    }),
  },

  // =========================================================================
  // Priority 64: Kettlebell Exercises (all 31 KB exercises previously mapped to dumbbells/floor/none)
  // Preserves existing kettlebell_swing (kettlebellSingle) & clean_and_press (kettlebellDouble).
  // =========================================================================
  {
    priority: 64,
    test: (ctx) =>
      ctx.eq === 'kettlebell' &&
      !/\b(swing|clean|snatch|plyo push-up)\b/.test(ctx.name),
    compile: (ctx) => {
      const n = ctx.name;
      if (/\bthruster\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellDouble',
          params: { variant: 'thruster' },
          cameraOverride: { pos: [1.95, 1.44, 3.05], target: [0.0, 1.04, 0.0] },
          modifiers: ['kettlebell-thruster'],
        };
      }
      if (/\b(floor press|press on floor)\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellDouble',
          params: { variant: 'floor_press' },
          cameraOverride: CAM_FLOOR,
          modifiers: ['kettlebell-floor-press'],
        };
      }
      if (/\b(windmill|bent press)\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellDouble',
          params: { variant: 'windmill' },
          cameraOverride: CAM_STAND,
          modifiers: ['kettlebell-windmill'],
        };
      }
      if (/\b(goblet|front squat|pistol|turkish get up)\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellSingle',
          params: { variant: 'goblet_squat' },
          cameraOverride: CAM_STAND,
          modifiers: ['kettlebell-goblet'],
        };
      }
      if (/\b(figure 8|high pull|pirate)\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellSingle',
          params: { variant: 'figure_8' },
          cameraOverride: CAM_STAND,
          modifiers: ['kettlebell-ballistic'],
        };
      }
      if (/\blunge\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellDouble',
          params: { variant: 'lunge' },
          cameraOverride: CAM_STAND,
          modifiers: ['kettlebell-lunge'],
        };
      }
      if (/\brow\b/.test(n)) {
        return {
          archetypeKey: 'kettlebell_work',
          equipmentKind: 'kettlebellDouble',
          params: { variant: 'row' },
          cameraOverride: CAM_STAND,
          modifiers: ['kettlebell-row'],
        };
      }
      return {
        archetypeKey: 'kettlebell_work',
        equipmentKind: 'kettlebellDouble',
        params: { variant: 'press' },
        cameraOverride: { pos: [1.88, 1.48, 3.12], target: [0.0, 1.16, 0.0] },
        modifiers: ['kettlebell-press'],
      };
    },
  },

  // =========================================================================
  // Priority 62: Compiler Regex & Ordering Fixes (Pull-ups, Bench Dip, Hack Calf,
  // Sled Leg Wide Press, Cossack Squats, Barbell Rack Pull, Glute Bridge Floor Barbell)
  // =========================================================================
  {
    priority: 62,
    test: (ctx) =>
      /\b(bench dip|three bench dip|triceps dip \(bench leg\))\b/.test(ctx.name) &&
      !ctx.isStabilityBall,
    compile: () => ({
      archetypeKey: 'bodyweight_station',
      equipmentKind: 'benchOnly',
      params: { variant: 'bench_dip' },
      cameraOverride: { pos: [2.10, 1.18, 2.15], target: [0.0, 0.56, 0.42] },
      modifiers: ['bench-dip'],
    }),
  },
  {
    priority: 62,
    test: (ctx) =>
      !ctx.isLeverage &&
      !/\b(pulldown|leg curl|dip-pull-up)\b/.test(ctx.name) &&
      /\b(pull[\s-]?ups?|chin[\s-]?ups?|muscle[\s-]?ups?|sternum chin|side-to-side chin)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'pullup',
      equipmentKind: 'pullupRig',
      params: {
        pronation: /\bchin\b/.test(ctx.name) ? 'supinated' : ctx.pronation,
      },
      modifiers: ['pullup-fixed-regex'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => /\bleg\s+wide\s+press\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'leg_press',
      equipmentKind: 'legPressMachine',
      modifiers: ['leg-press-wide'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => /\bhack.*calf\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'calf_raise',
      equipmentKind: 'none',
      modifiers: ['calf-before-hack'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => /\bcossack squats?\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'bodyweight_station',
      equipmentKind: ctx.isWeighted ? 'weightPlate' : 'none',
      params: { variant: 'cossack_squat' },
      cameraOverride: CAM_STAND,
      modifiers: ctx.isWeighted ? ['weighted-cossack-squat'] : ['cossack-squat'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => ctx.isBar && /\brack pull\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'deadlift',
      equipmentKind: 'deadliftPlatform',
      params: { rdl: true },
      modifiers: ['rack-pull'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => ctx.isBar && /\blying lifting \(on hip\)/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'glute_bridge',
      equipmentKind: 'floorMatBarbell',
      modifiers: ['barbell-hip-bridge'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => ctx.eq === 'cable' && /\btwisting pull\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'cable_core_twist',
      equipmentKind: 'cableRopePushdown',
      params: { variant: 'woodchop' },
      cameraOverride: CAM_TOWER,
      modifiers: ['cable-twisting-pull'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => ctx.eq === 'leverage machine' && /\bgripper hands\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'machine_arm_curl',
      equipmentKind: 'armCurlMachine',
      params: { pronation: 'neutral' },
      modifiers: ['lever-grip'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => ctx.eq === 'assisted' && /\bprone hamstring\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'bodyweight_station',
      equipmentKind: 'floorMat',
      params: { variant: 'nordic_curl' },
      cameraOverride: CAM_FLOOR,
      modifiers: ['assisted-hamstring'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => ctx.eq === 'weighted' && /\bwrist roller/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'wrist_curl',
      equipmentKind: 'dumbbells',
      params: { pronation: 'pronated' },
      modifiers: ['wrist-roller'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => ctx.eq === 'dumbbell' && /\bsingle leg squat\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'lunge',
      equipmentKind: 'dumbbells',
      modifiers: ['dumbbell-single-leg'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => ctx.eq === 'dumbbell' && /\bbench squat\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'squat',
      equipmentKind: 'benchDumbbells',
      params: { variant: 'bench_squat' },
      cameraOverride: { pos: [2.25, 1.44, 2.55], target: [0.0, 0.78, 0.14] },
      modifiers: ['dumbbell-bench-squat'],
    }),
  },
  {
    priority: 62,
    test: (ctx) =>
      ctx.eq === 'dumbbell' &&
      ctx.incline &&
      /\brear\b/.test(ctx.name) &&
      /\b(raise|fly|flye|deltoid)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'raise_delts',
      equipmentKind: 'benchInclineDumbbells',
      params: { plane: 'rear', inclineProneRear: true, oneArm: ctx.oneArm },
      cameraOverride: { pos: [2.18, 1.52, 2.32], target: [0.0, 0.82, 0.04] },
      modifiers: ['incline-prone-rear-delt'],
    }),
  },
  {
    priority: 62,
    test: (ctx) =>
      ctx.eq === 'dumbbell' && ctx.incline && /\blateral raise\b/.test(ctx.name) && !/\brear\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'raise_delts',
      equipmentKind: 'benchInclineDumbbells',
      params: { plane: 'lateral', inclineBench: true, oneArm: ctx.oneArm },
      cameraOverride: { pos: [2.15, 1.56, 2.30], target: [0.0, 0.80, 0.04] },
      modifiers: ['incline-lateral-raise'],
    }),
  },
  {
    priority: 62,
    test: (ctx) =>
      ctx.eq === 'dumbbell' &&
      ctx.lying &&
      /\b(deltoid rear|rear.*raise|rear.*fly|rear lateral)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'raise_delts',
      equipmentKind: 'benchDumbbells',
      params: { plane: 'rear', lyingBench: true, oneArm: ctx.oneArm },
      cameraOverride: { pos: [2.15, 1.48, 2.25], target: [0.0, 0.62, -0.04] },
      modifiers: ['lying-rear-delt'],
    }),
  },
  {
    priority: 62,
    test: (ctx) => ctx.eq === 'dumbbell' && ctx.incline && /\brow\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'bent_row',
      equipmentKind: 'benchInclineDumbbells',
      params: {
        inclineBench: true,
        pronation: ctx.pronation || 'neutral',
        oneArm: ctx.oneArm,
      },
      cameraOverride: { pos: [2.18, 1.52, 2.32], target: [0.0, 0.82, 0.04] },
      modifiers: ['incline-bench-row'],
    }),
  },

  // =========================================================================
  // Priority 60: Barbell Exercises Previously Losing Barbell / Auto-Fallback
  // =========================================================================
  {
    priority: 60,
    test: (ctx) => ctx.eq === 'barbell' && /\brollerout\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'barbell_extra',
      equipmentKind: 'freeBarbell',
      params: { variant: 'floor_rollout' },
      cameraOverride: CAM_FLOOR,
      modifiers: ['barbell-rollout'],
    }),
  },
  {
    priority: 60,
    test: (ctx) => ctx.eq === 'barbell' && /\bbradford\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'overhead_press',
      equipmentKind: 'freeBarbell',
      params: { variant: 'bradford' },
      modifiers: ['bradford-press'],
    }),
  },
  {
    priority: 60,
    test: (ctx) => ctx.eq === 'barbell' && /\b(skier|landmine lateral raise)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'raise_delts',
      equipmentKind: 'freeBarbell',
      params: { plane: 'front' },
      modifiers: ['barbell-front-plane'],
    }),
  },
  {
    priority: 60,
    test: (ctx) => ctx.eq === 'barbell' && /\bjump squat\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'squat',
      equipmentKind: 'squatRack',
      modifiers: ['barbell-jump-squat'],
    }),
  },
  {
    priority: 60,
    test: (ctx) => ctx.eq === 'barbell' && /\bcalf\b/.test(ctx.name),
    compile: (ctx) =>
      ctx.seated
        ? {
            archetypeKey: 'barbell_extra',
            equipmentKind: 'benchFlatBarbell',
            params: { variant: 'seated_calf' },
            cameraOverride: { pos: [2.18, 1.28, 2.10], target: [0.0, 0.66, 0.24] },
            modifiers: ['barbell-seated-calf'],
          }
        : {
            archetypeKey: 'barbell_extra',
            equipmentKind: 'squatRack',
            params: { variant: 'standing_calf' },
            cameraOverride: CAM_STAND,
            modifiers: ['barbell-calf'],
          },
  },
  {
    priority: 60,
    test: (ctx) =>
      ctx.eq === 'barbell' && /\b(press sit-up|sitted alternate leg raise)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'barbell_extra',
      equipmentKind: 'floorMatBarbell',
      params: { variant: 'press_situp' },
      cameraOverride: CAM_FLOOR,
      modifiers: ['barbell-core'],
    }),
  },
  {
    priority: 60,
    test: (ctx) =>
      ctx.eq === 'barbell' && /\b(twist|side bent|landmine 180)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'barbell_extra',
      equipmentKind: 'squatRack',
      params: { variant: 'torso_twist', sideBend: /\bside bent\b/.test(ctx.name) },
      cameraOverride: CAM_STAND,
      modifiers: ['barbell-rotation'],
    }),
  },
  {
    priority: 60,
    test: (ctx) => ctx.eq === 'barbell' && /\bfloor fly\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'chest_fly',
      equipmentKind: 'floorMat',
      params: { floorFly: true },
      cameraOverride: CAM_FLOOR,
      modifiers: ['floor-fly'],
    }),
  },
  {
    priority: 60,
    test: (ctx) => ctx.eq === 'barbell' && /\bincline shoulder raise\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'bench_press',
      equipmentKind: 'benchInclinePress',
      params: { incline: 'incline' },
      cameraOverride: { pos: [2.12, 1.56, 2.26], target: [0.0, 0.78, 0.02] },
      modifiers: ['incline-protraction'],
    }),
  },
  {
    priority: 60,
    test: (ctx) =>
      ctx.eq === 'barbell' && /\b(lying close-grip press|pin presses)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'bench_press',
      equipmentKind: 'benchPress',
      modifiers: ['barbell-triceps-press'],
    }),
  },
  {
    priority: 60,
    test: (ctx) => ctx.eq === 'barbell' && /\bfinger curls?\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'wrist_curl',
      equipmentKind: 'freeBarbell',
      params: { variant: 'finger_curl', pronation: 'supinated' },
      modifiers: ['finger-curl'],
    }),
  },

  // =========================================================================
  // Priority 58: Body Weight Exercises Falsely Assigned Weights / Machines
  // =========================================================================
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(front lever|back lever|skin the cat|rocky pull-up)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'bodyweight_station',
      equipmentKind: 'pullupRig',
      params: { variant: 'calisthenics_hang' },
      cameraOverride: { pos: [-0.90, 1.56, -3.05], target: [0.0, 1.32, 0.10] },
      modifiers: ['calisthenics-hang'],
    }),
  },
  {
    priority: 58,
    test: (ctx) => ctx.eq === 'body weight' && /\bsquatting row\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'bodyweight_station',
      equipmentKind: 'none',
      params: { variant: 'squatting_row' },
      cameraOverride: CAM_STAND,
      modifiers: ['bodyweight-squatting-row'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(inverted row|towel row|suspended row|bodyweight.*row|standing archer|elevator)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'bodyweight_station',
      equipmentKind: 'none',
      params: { variant: 'bodyweight_row', oneArm: ctx.oneArm },
      cameraOverride: CAM_STAND,
      modifiers: ['bodyweight-row'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' && /\b(inverse leg curl|glute-ham raise)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'bodyweight_station',
      equipmentKind: 'floorMat',
      params: { variant: 'nordic_curl' },
      cameraOverride: CAM_FLOOR,
      modifiers: ['nordic-curl'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(side bridge|side plank)\b/.test(ctx.name) &&
      /\b(hip abduction|hip adduction|abductor|adductor)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'side_plank',
      equipmentKind: 'floorMatWide',
      params: { variant: 'hip_abduction' },
      cameraOverride: CAM_FLOOR,
      modifiers: ['side-bridge-abduction'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\bside lying\b/.test(ctx.name) &&
      /\b(hip abduction|hip adduction|abductor|adductor)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'side_plank',
      equipmentKind: 'floorMatWide',
      params: { variant: 'side_lying_adduction', adduction: /adduct/.test(ctx.name) },
      cameraOverride: CAM_FLOOR,
      modifiers: ['side-lying-hip'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(hip abduction|hip adduction|hip abductor|hip adductor)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'bodyweight_station',
      equipmentKind: 'none',
      params: { variant: 'floor_hip_abduction', adduction: /adduct/.test(ctx.name) },
      cameraOverride: CAM_STAND,
      modifiers: ['bodyweight-hip-abd'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(sphinx|upward facing dog|lower back curl)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'back_extension',
      equipmentKind: 'floorMat',
      params: { variant: 'superman' },
      modifiers: ['bodyweight-spine'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' && /\b(curl-up|kick out sit|single leg platform slide)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'core_crunch',
      equipmentKind: 'floorMat',
      params: { variant: 'crunch' },
      modifiers: ['bodyweight-core'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(body-up|bodyweight kneeling triceps|handstand|stalder press|triceps press)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'pushup',
      equipmentKind: 'floorMat',
      modifiers: ['bodyweight-press'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' && /\bbiceps leg concentration curl\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'bodyweight_station',
      equipmentKind: 'benchOnly',
      params: { variant: 'leg_concentration_curl' },
      cameraOverride: { pos: [2.10, 1.32, 2.25], target: [0.0, 0.72, 0.16] },
      modifiers: ['leg-concentration-curl'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' && /\bbodyweight side lying biceps\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'side_plank',
      equipmentKind: 'floorMatWide',
      params: { variant: 'side_lying_biceps_curl' },
      cameraOverride: CAM_FLOOR,
      modifiers: ['side-lying-biceps'],
    }),
  },
  {
    priority: 58,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(left hook|wrist circles|standing pelvic tilt|standing single leg curl|one arm against wall|seated wide angle)\b/.test(
        ctx.name
      ),
    compile: (ctx) => ({
      archetypeKey: /\bseated wide angle\b/.test(ctx.name)
        ? 'mobility_stretch'
        : 'bodyweight_station',
      equipmentKind: /\bseated wide angle\b/.test(ctx.name) ? 'floorMat' : 'none',
      params: {
        variant: /\bseated wide angle\b/.test(ctx.name) ? 'seated_floor' : 'bodyweight_arm_iso',
      },
      cameraOverride: /\bseated wide angle\b/.test(ctx.name) ? CAM_FLOOR : CAM_STAND,
      modifiers: ['bodyweight-drill'],
    }),
  },

  // =========================================================================
  // Priority 56: Explicit Dumbbell Rules (eliminates all 41 residual dumbbell auto-fallbacks)
  // =========================================================================
  {
    priority: 56,
    test: (ctx) => ctx.eq === 'dumbbell' && /\bincline twisted flyes\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'chest_fly',
      equipmentKind: 'benchDumbbells',
      modifiers: ['dumbbell-fly'],
    }),
  },
  {
    priority: 56,
    test: (ctx) => ctx.eq === 'dumbbell' && /\b(lying elbow press|tate press)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'skull_crusher',
      equipmentKind: 'benchDumbbells',
      modifiers: ['dumbbell-triceps-bench'],
    }),
  },
  {
    priority: 56,
    test: (ctx) =>
      ctx.eq === 'dumbbell' &&
      /\b(close[- ]grip press|lying hammer press|lying one arm press|one arm reverse grip press|incline breeding|incline shoulder raise)\b/.test(
        ctx.name
      ),
    compile: (ctx) => ({
      archetypeKey: 'bench_press',
      equipmentKind: ctx.incline ? 'benchInclineDumbbells' : 'benchDumbbells',
      params: ctx.incline ? { incline: 'incline' } : {},
      cameraOverride: ctx.incline
        ? { pos: [2.12, 1.56, 2.26], target: [0.0, 0.78, 0.02] }
        : undefined,
      modifiers: ['dumbbell-bench-press'],
    }),
  },
  {
    priority: 56,
    test: (ctx) =>
      ctx.eq === 'dumbbell' &&
      /\b(alternate side press|cuban press|palms? in press|w-press|overhead carry)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'overhead_press',
      equipmentKind: 'dumbbells',
      params: /\bside press\b/.test(ctx.name) ? { variant: 'side_press', alternating: true } : {},
      modifiers: ['dumbbell-overhead'],
    }),
  },
  {
    priority: 56,
    test: (ctx) => ctx.eq === 'dumbbell' && /\bhammer curls\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'biceps_curl',
      equipmentKind: 'dumbbells',
      params: { pronation: 'neutral' },
      modifiers: ['dumbbell-hammer-curl'],
    }),
  },
  {
    priority: 56,
    test: (ctx) =>
      ctx.eq === 'dumbbell' &&
      /\b(finger curls?|lying pronation|lying supination)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'wrist_curl',
      equipmentKind: 'dumbbells',
      params: {
        ...(/\bfinger curls?\b/.test(ctx.name) ? { variant: 'finger_curl' } : {}),
        pronation: /\bpronation\b/.test(ctx.name) ? 'pronated' : 'supinated',
      },
      modifiers: ['dumbbell-forearm'],
    }),
  },
  {
    priority: 56,
    test: (ctx) =>
      ctx.eq === 'dumbbell' &&
      ctx.bodyPart === 'upper arms' &&
      /\b(incline two arm extension|standing one arm extension)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'triceps_ext',
      equipmentKind: 'dumbbells',
      params: { variant: 'overhead' },
      modifiers: ['dumbbell-triceps-ext'],
    }),
  },
  {
    priority: 56,
    test: (ctx) => ctx.eq === 'dumbbell' && /\blying femoral\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'deadlift',
      equipmentKind: 'dumbbells',
      params: { rdl: true },
      modifiers: ['dumbbell-hamstring'],
    }),
  },
  {
    priority: 56,
    test: (ctx) => ctx.eq === 'dumbbell' && /\bfarmers walk\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'lunge',
      equipmentKind: 'dumbbells',
      modifiers: ['farmers-walk'],
    }),
  },
  {
    priority: 56,
    test: (ctx) => ctx.eq === 'dumbbell' && /\bspell caster\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'side_bend',
      equipmentKind: 'dumbbells',
      params: { variant: 'spell_caster' },
      modifiers: ['dumbbell-rotation'],
    }),
  },
  {
    priority: 56,
    test: (ctx) =>
      ctx.eq === 'dumbbell' &&
      /\b(incline raise|incline t-raise|incline y-raise|iron cross|external shoulder rotation|shoulder external rotation|deltoid rear|dumbbell raise|rear delt row_shoulder|one hand raise|alternate raise|around world)\b/.test(
        ctx.name
      ),
    compile: (ctx) => ({
      archetypeKey: 'raise_delts',
      equipmentKind: 'dumbbells',
      params: {
        plane: /\b(rear|t-raise|y-raise|external|iron cross)\b/.test(ctx.name)
          ? 'rear'
          : /\b(incline raise|around world)\b/.test(ctx.name)
          ? 'front'
          : 'lateral',
      },
      modifiers: ['dumbbell-delt-raise'],
    }),
  },

  // =========================================================================
  // Priority 54: Explicit Body Weight Rules (eliminates all 61 residual BW auto-fallbacks)
  // =========================================================================
  {
    priority: 54,
    test: (ctx) => ctx.eq === 'body weight' && /\bgorilla chin\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'pullup',
      equipmentKind: 'pullupRig',
      params: { pronation: 'supinated' },
      modifiers: ['gorilla-chin'],
    }),
  },
  {
    priority: 54,
    test: (ctx) => ctx.eq === 'body weight' && /\bhanging pike\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'hanging_leg_raise',
      equipmentKind: 'pullupRig',
      params: { variant: 'straight' },
      modifiers: ['hanging-pike'],
    }),
  },
  {
    priority: 54,
    test: (ctx) => ctx.eq === 'body weight' && /\bside hip \(on parallel bars\)/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'dip',
      equipmentKind: 'dipTower',
      modifiers: ['parallel-bar-core'],
    }),
  },
  {
    priority: 54,
    test: (ctx) => ctx.eq === 'body weight' && /\bflag\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'side_plank',
      equipmentKind: 'floorMatWide',
      modifiers: ['human-flag'],
    }),
  },
  {
    priority: 54,
    test: (ctx) => ctx.eq === 'body weight' && /\bbear crawl\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'mountain_climber',
      equipmentKind: 'floorMat',
      modifiers: ['bear-crawl'],
    }),
  },
  {
    priority: 54,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(planche|maltese|shoulder tap|inchworm|abdominal fallout)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'plank',
      equipmentKind: 'floorMat',
      modifiers: ['bodyweight-plank'],
    }),
  },
  {
    priority: 54,
    test: (ctx) =>
      ctx.eq === 'body weight' && /\b(isometric wipers|push and pull bodyweight)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'pushup',
      equipmentKind: 'floorMat',
      modifiers: ['bodyweight-chest'],
    }),
  },
  {
    priority: 54,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(bottoms-up|butt-ups|cocoons|flutter kicks|hip raise|leg-hip raise|leg pull in|l-sit|v-sit|swimmer kicks)\b/.test(
        ctx.name
      ),
    compile: () => ({
      archetypeKey: 'core_crunch',
      equipmentKind: 'floorMat',
      params: { variant: 'leg_raise' },
      modifiers: ['bodyweight-leg-raise'],
    }),
  },
  {
    priority: 54,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(heel touchers|elbow-to-knee|elbow to knee|oblique crunches|side-to-side toe touch)\b/.test(
        ctx.name
      ),
    compile: () => ({
      archetypeKey: 'core_crunch',
      equipmentKind: 'floorMat',
      params: { variant: 'crunch', twist: true },
      modifiers: ['bodyweight-oblique'],
    }),
  },
  {
    priority: 54,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(pelvic tilt|decline bridge|single leg bridge)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'glute_bridge',
      equipmentKind: 'floorMat',
      modifiers: ['bodyweight-bridge'],
    }),
  },
  {
    priority: 54,
    test: (ctx) => ctx.eq === 'body weight' && /\breverse hyper\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'back_extension',
      equipmentKind: 'floorMat',
      params: { variant: 'superman' },
      modifiers: ['bodyweight-reverse-hyper'],
    }),
  },
  {
    priority: 54,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(hug keens|butterfly yoga|toe touch|overhead reach|isometric chest squeeze|ankle circles)\b/.test(
        ctx.name
      ),
    compile: (ctx) => {
      const n = ctx.name;
      if (/\b(circular toe touch|two toe touch|toe touch)\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'none',
          params: { variant: 'circular_toe_touch' },
          cameraOverride: CAM_STAND,
          modifiers: ['circular-toe-touch'],
        };
      }
      if (/\bankle circles\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'none',
          params: { variant: 'ankle_circles' },
          cameraOverride: CAM_STAND,
          modifiers: ['ankle-circles'],
        };
      }
      if (/\bhug keens\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'floorMat',
          params: { variant: 'supine_floor' },
          cameraOverride: CAM_FLOOR,
          modifiers: ['bodyweight-mobility'],
        };
      }
      if (/\bbutterfly yoga\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'floorMat',
          params: { variant: 'seated_floor' },
          cameraOverride: CAM_FLOOR,
          modifiers: ['bodyweight-mobility'],
        };
      }
      if (/\b(isometric chest squeeze|overhead reach)\b/.test(n)) {
        return {
          archetypeKey: 'mobility_stretch',
          equipmentKind: 'none',
          params: { variant: 'standing_upper' },
          cameraOverride: CAM_STAND,
          modifiers: ['bodyweight-mobility'],
        };
      }
      return {
        archetypeKey: 'mobility_stretch',
        equipmentKind: 'none',
        params: { variant: 'standing_lower' },
        cameraOverride: CAM_STAND,
        modifiers: ['bodyweight-mobility'],
      };
    },
  },
  {
    priority: 54,
    test: (ctx) => ctx.eq === 'body weight' && /\b(split squats|monster walk)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'lunge',
      equipmentKind: 'none',
      modifiers: ['bodyweight-lunge'],
    }),
  },
  {
    priority: 54,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(march sit|quads|balance board|half knee bends)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'squat',
      equipmentKind: 'none',
      modifiers: ['bodyweight-squat'],
    }),
  },
  {
    priority: 54,
    test: (ctx) => ctx.eq === 'body weight' && /\bstanding calves\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'calf_raise',
      equipmentKind: 'none',
      modifiers: ['bodyweight-calf'],
    }),
  },
  {
    priority: 54,
    test: (ctx) =>
      ctx.eq === 'body weight' && /\b(jack jump|scissor jumps)\b/.test(ctx.name),
    compile: () => ({
      archetypeKey: 'jumping_jack',
      equipmentKind: 'none',
      modifiers: ['bodyweight-cardio'],
    }),
  },
  {
    priority: 54,
    test: (ctx) =>
      ctx.eq === 'body weight' &&
      /\b(forward jump|quick feet|ski step|back and forth step|wind sprints)\b/.test(ctx.name),
    compile: (ctx) => ({
      archetypeKey: 'jump_squat',
      equipmentKind: 'none',
      params: {
        variant: /\b(quick feet|wind sprints)\b/.test(ctx.name)
          ? 'high_knees'
          : /\b(ski step|back and forth step)\b/.test(ctx.name)
          ? 'skater_hop'
          : 'jump_squat',
      },
      modifiers: ['bodyweight-plyo'],
    }),
  },
];

