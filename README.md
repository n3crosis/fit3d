# fit3d — Interactive 3D Anatomical Exercise Studio

An interactive, real-time 3D anatomical exercise studio built with **Three.js**, **GLSL anatomical muscle shaders**, a **skinned-surface contact & anchor-aware half-physics solver**, and **@ui-sdk/web** (`vercel-labs/ui`).

## Highlights
- **Reusable 56-Bone Rigged Anatomical Figure** (`public/models/human_body_rigged.glb`, 52k border-locked triangles across 108 bilateral superficial muscles, sculpted athletic V-taper proportions, and proxy-safe gzip chunk delivery).
- **1,324 Exercises Covered** via 7 studio-calibrated flagship animations + 15 generalized parametric biomechanical motion archetypes (`src/engine/MotionArchetypes.js`, `src/engine/ExerciseCompiler.js`) mapped from `hasaneyldrm/exercises-dataset` (EN / ZH instructions).
- **True World-Space Anchors & Skinned-Surface Contact** (`src/body/HumanBodyRig.js`, `src/physics/HalfPhysicsSolver.js`):
  - Closed-form fixed hand anchors (`0.00 mm` slide on Chest Dip, Pull-Up, Push-Up) and rigid barbell/dumbbell anchors.
  - Vertex-calibrated 360° closed-fist finger & opposing thumb wrap (`0 / 4,112` clipped hand vertices around unified 29 mm Olympic grips).
  - Real-time skinned-surface outer-envelope probes (`upperBack`, `frontChest`, `frontLegs`) keeping barbells flush on the sculpted trapezius, chest, and quads/shins.
- **Anti-Aliased Anatomical GLSL Shader** (`src/body/AnatomyMaterial.js`): `fwidth()`-bandlimited fiber striations, subtle contraction fullness, SSS glow, and 3 studio modes (`Studio`, `Écorché`, `X-Ray`).

## Getting Started

```bash
npm install
npm run dev
```

### Production Build & Automated Biomechanical Audit

```bash
# Run the 8-gate, 1,353-frame collision, anchor, stutter & grip audit
node scripts/audit_collisions.mjs

# Build production bundle
npm run build
```

## License & Attribution
See [NOTICE.md](./NOTICE.md) for full CC BY-SA 4.0 (BodyParts3D / Z-Anatomy / Heatsy) and MIT dataset attributions.
