# Attribution & License Notice

This project combines open-source 3D anatomical geometry and open fitness exercise metadata under their respective licenses.

## 1. 3D Anatomical Human Body (`public/models/human_body_rigged.glb` & `public/data/muscles.json`)

Licensed under **Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**.
Full text: https://creativecommons.org/licenses/by-sa/4.0/

### Provenance Chain
1. **BodyParts3D / Anatomography** — © The Database Center for Life Science (DBCLS), Japan.
   - https://lifesciencedb.jp/bp3d/
   - https://dbarchive.biosciencedbc.jp/en/bodyparts3d/
   - Licensed under CC BY-SA 2.1 Japan / CC BY 4.0 International. Original model: Kousaku Okubo.
2. **Z-Anatomy** — *The libre 3D atlas of anatomy* by Gauthier Kervyn (design, 3D, anatomy) and Marcin Zielinski (Blender add-on).
   - https://github.com/Z-Anatomy/Models-of-human-anatomy
   - Licensed under CC BY-SA 4.0.
3. **Heatsy Body Model** — Adapted from Z-Anatomy/BodyParts3D by DDDEV LTD (2026).
   - https://github.com/heatsy-app/heatsy-body-model
   - Licensed under CC BY-SA 4.0.
4. **Adaptations in this repository** (`scripts/build_reusable_body.py`):
   - De-quantized `POSITION` from `KHR_mesh_quantization` `INT16` (0.1 mm) into universal standard glTF 2.0 `FLOAT32` meters (`1.71 m` height, feet at `Y = 0`, facing `+Z`).
   - Restored unit-scale `inverseBindMatrices` (`M_bind * IBM = I` to `< 1e-5` error) for standard Three.js/Blender/Unity/Godot compatibility without `KHR_mesh_quantization`.
   - Converted `_FIBER`, `_TENDON`, and `_PART_ID` into standard `FLOAT32` vertex attributes.
   - Computed per-vertex anatomical muscle-seam & concave-crevice attribute (`_SEAM`) from mesh topology and `_PART_ID` boundaries for crisp studio lighting legibility.

## 2. Reference Atlas Inspiration
- **muscle-atlas-3d** — https://github.com/zhangguanghao523/muscle-atlas-3d (BodyParts3D interactive Three.js anatomy viewer reference).

## 3. Exercise Dataset Metadata (`public/data/exercises.json`)
- **exercises-dataset** — https://github.com/hasaneyldrm/exercises-dataset (MIT license for code and JSON exercise data; 1,324 exercises with body part, target muscle, synergist muscles, equipment, and multilingual instructions).
- Note: Third-party GIF/image media from Gym visual is NOT redistributed here; all 3D exercise renderings are synthesized directly with our reusable 3D human rig and 3D equipment models.

## 4. 3D Commercial Gym Equipment Models (`public/models/equipment/*.glb` — 121 Assets)
- Source: Official Technogym glTF 2.0 (`.glb`) 3D models provided via the project Google Drive catalog (`19wrONACMKScxxT8LKlz7wGBnc9JDKTGI`).
- **Original Core Equipment Categories (27 GLBs)**:
  - **Floor Mat** (`floor_mat.glb`)
  - **Pure Strength & Olympic Benches** (`bench_flat`, `bench_incline`, `bench_decline`, `bench_olympic_flat`, `bench_olympic_incline`, `bench_olympic_decline`)
  - **Free Weights & Platform** (`barbell_shaft`, `barbell_plates`, `dumbbell`, `kettlebell`, `deadlift_platform`)
  - **Cable Stations / Pulleys** (`cable_tower`, `cable_carriage`, `dual_pulley`, `pulley_row_machine`, `lat_pulldown_machine` from `Lat Machine Selection 700`, `lat_pulldown_bar`)
  - **Core Machinery & Racks** (`dip_station`, `pullup_rig`, `squat_rack`, `leg_extension_frame/arm`, `leg_curl_frame/arm`, `leg_press_frame/sled`)
- **Expanded Full-Gym Commercial Categories (94 New Articulated GLBs)**:
  - **Upper-Body Strength Machines (`sm_*.glb` — 34 GLBs, 13 machines)**: Chest Press Pure (`frame + arm_l/r`), Incline Chest Press Pure (`frame + arm_l/r`), Shoulder Press Pure (`frame + arm_l/r`), Dual Pectoral/Reverse Fly Sel 700 (`frame + arm_l/r`), Delts/Lateral Raise Sel 700 (`frame + arm_l/r`), Low Row Pure (`frame + arm_l/r`), T-Row Bar (`frame + arm`), Pulldown Pure (`frame + arm_l/r`), Pullover Pure (`frame + arm`), Biceps Pure (`frame + arm`), Arm Extension Selection 900 (`frame + arm`), Seated Dip Pure (`frame + arm_l/r`), and Kneeling Easy Chin Dip (`frame + pad`).
  - **Lower-Body & Smith Machines (`lm_*.glb` — 22 GLBs, 10 machines)**: Multipower Smith Machine (`frame + bar`), Hack Squat Pure (`frame + sled`), Leg Curl Selection 700 (`frame + arm`), Abductor Selection 900 (`frame + pad_l/r`), Adductor Selection 900 (`frame + pad_l/r`), Seated Calf Pure (`frame + arm`), Standing Calf Sel 900 (`frame + arm`), Rear Kick Pure (`frame + arm`), Hip Thrust Pure (`frame + arm`), and Leverage Deadlift Pure (`frame + arm`).
  - **Cardio & Ergometer Machines (`cm_*.glb` — 19 GLBs, 7 machines)**: Technogym Cycle (`frame + crank + pedal_l/r`), Technogym Elliptical (`frame + arm_l/r + pedal_l/r`), Climb Excite Stepmill (`frame + steps`), My Run Treadmill (`frame` + animated belt), Skillup SkiErg (`frame + handle` + twin live cables), Top Excite Upper Body Ergometer (`frame + crank`), and Skillrow Rowing Ergometer (`frame + seat + handle` + live cable).
  - **Core & Specialty Bench Stations (`cs_*.glb` — 10 GLBs, 7 stations)**: Scott/Preacher Bench (`cs_preacher_bench`), 45° Roman Chair (`cs_roman_chair`), GHD Bench (`cs_ghd_bench`), Abdominal Crunch Selection 700 (`frame + arm`), Rotary Torso Selection 900 (`frame + seat`), Lower Back Selection 700 (`frame + arm`), and Upright Utility/Shoulder Bench (`cs_utility_bench`).
  - **Functional Training Props (`fp_*.glb` — 9 GLBs)**: Cambered EZ-Curl Bar (`fp_ez_bar`, from `Scott Bench Pure`), Hex/Trap Bar (`fp_trap_bar`), Wellness Stability Ball (`fp_stability_ball`), Medicine Ball (`fp_medicine_ball`), BOSU Balance Dome (`fp_bosu_ball`), Foam Roller (`fp_foam_roller`), Plyometric Box (`fp_plyo_box`), Speed/Battle Rope Handle (`fp_rope_handle`), and Single Urethane Grip Plate (`fp_weight_plate`, from `Scott Bench Pure`).
- **Processing & Articulation Pipeline** (`scripts/glb_toolkit.mjs`, `scripts/build_eq_*.mjs`):
  - Selected the cleanest open-frame/basic official `.glb` model per station, stripped static racked barbells/resting handles, extracted individual props from multi-item racks (`Skilltools Storage`, `Scott Bench Pure`, `Plyo Boxes`), and split static machine frames from live articulated moving parts baked at exact mechanical pivot/rail origins.
  - Preserved strict 1:1 uniform CAD meter scaling (`scale = 1.0`), floor grounding (`Y = 0.000 m`), and real adjustable mechanical settings (telescoping seatposts, sliding backrests/rails, thigh-roller height pins, ROM cam start angles); simplified dense CAD geometry via `meshoptimizer` (`MeshoptSimplifier`) with crease-preserving normals and Pillow texture compression (`<= 400 KB` budget per asset) with lazy on-demand runtime loading.


