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

## 4. 3D Commercial Gym Equipment Models (`public/models/equipment/*.glb`)
- Source: Official Technogym glTF 2.0 (`.glb`) 3D models provided via project Google Drive catalog (`Floor Mat`, `Pure Strength / Olympic Benches`, `Free Weights`, `Cable Stations / Selection 900 / Artis Pulleys`, and `Machinery & Racks`).
- Processing & Articulation Pipeline (`scripts/glb_toolkit.mjs`, `scripts/build_eq_*.mjs`):
  - Selected the simplest official `.glb` model per equipment piece, stripped static racked barbells/resting handles, extracted individual free weights (`barbell_shaft`, `barbell_plates`, `dumbbell`, `kettlebell`), and split static machine frames from live articulated moving parts (`cable_carriage`, `lat_pulldown_bar`, `leg_extension_arm`, `leg_curl_arm`, `leg_press_sled`).
  - Normalized scale, floor grounding (`Y = 0.000 m`), pad heights (`Y = 0.460 m`), and pivot origins; simplified dense CAD geometry via `meshoptimizer` (`MeshoptSimplifier`) with crease-preserving normals and Pillow texture compression for fast web delivery.

