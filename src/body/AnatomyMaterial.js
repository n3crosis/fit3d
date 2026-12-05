import * as THREE from 'three';

/**
 * Adapted Anatomical PBR + GLSL Shader v2 (`onBeforeCompile` on `THREE.MeshStandardMaterial`)
 *
 * Driven by per-vertex anatomical attributes baked into `human_body_rigged.glb`:
 *   - `_part_id` (float 0..238): bilateral anatomical muscle part index
 *   - `_fiber`   (vec3): anatomical muscle fiber direction vector
 *   - `_tendon`  (float 0..1): muscle-belly to tendon/aponeurosis transition
 *   - `_seam`    (float 0..1): inter-muscular septum & concave crevice occlusion
 *
 * Key Shader Adaptations (v2):
 *   1. Vertex-Shader Physiological Muscle Contraction Bulge:
 *      Active muscle bellies swell smoothly outward along `objectNormal` proportional
 *      to `uPartHeat[pid] * uContraction * uBulgeStrength`, tapering cleanly to 0 at
 *      tendon insertions (`_tendon`) and muscle boundaries (`_seam`) -> zero tearing.
 *   2. Fragment-Shader Procedural Fiber Micro-Normal Perturbation:
 *      Screen-space derivatives (`dFdx`/`dFdy`) of the fiber-orthogonal striation wave
 *      perturb the fragment normal so key & rim lights catch authentic muscle-bundle highlights.
 *   3. Subsurface Scattering (SSS) Rim Translucency + Concentric Energy Wave:
 *      Warm crimson-orange subsurface glow and subtle fiber-aligned activation shimmer
 *      driven by live biomechanical load (`uContraction`, `uPhase`).
 *   4. Three Render Modes:
 *      0 = Studio Monochrome + Fiery Coral-Vermilion Heat (matches reference image.png)
 *      1 = Anatomical Écorché Crimson + Tendon Ivory (inspired by muscle-atlas-3d)
 *      2 = Technical Blueprint / X-Ray Rim
 */
export function createAnatomyMaterial() {
  const partHeat = new Float32Array(240);

  const uniforms = {
    uPartHeat: { value: partHeat },
    uLowerBackHeat: { value: 0.0 },
    uPulse: { value: 0.5 },
    uContraction: { value: 0.5 },   // 0..1 live biomechanical concentric tension
    uPhase: { value: 0.0 },         // 0..1 rep cycle phase for subtle fiber shimmer
    uBulgeStrength: { value: 1.0 }, // 0..1 vertex-shader muscle belly bulge toggle/scale
    uFiberBump: { value: 1.0 },     // 0..1 fragment micro-normal fiber relief
    uStyleMode: { value: 0.0 },
    uSelectedPartId: { value: -1.0 },
    uHoveredPartId: { value: -1.0 },
    uFiberStrength: { value: 1.0 },
  };

  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.05,
    side: THREE.DoubleSide,
  });

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uPartHeat[240];
        uniform float uLowerBackHeat;
        uniform float uContraction;
        uniform float uBulgeStrength;

        attribute float _part_id;
        attribute vec3 _fiber;
        attribute float _tendon;
        attribute float _seam;

        varying float vPartId;
        varying float vHeat;
        varying vec3 vFiber;
        varying float vTendon;
        varying float vSeam;
        varying vec3 vRestPos;
        varying vec3 vViewNormal;

        float vertLowerBackZone(vec3 p) {
          float dy = (p.y - 1.03) / 0.125;
          float dx = (abs(p.x) - 0.042) / 0.055;
          float backMask = smoothstep(-0.025, -0.065, p.z);
          return clamp(exp(-0.5 * (dy * dy + dx * dx * 1.15)) * backMask * 1.15, 0.0, 1.0);
        }
        `
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vPartId = _part_id;
        vFiber = _fiber;
        vTendon = _tendon;
        vSeam = _seam;
        vRestPos = position;

        int vPid = int(floor(_part_id + 0.5));
        float h = 0.0;
        if (vPid > 0 && vPid < 240) {
          h = uPartHeat[vPid];
        }
        if (uLowerBackHeat > 0.01) {
          h = max(h, vertLowerBackZone(position) * uLowerBackHeat);
        }
        vHeat = h;

        // Subtle physiological muscle-belly fullness (capped at 1.2mm & tapered smoothly to 0 at insertions so separate anatomical shells never extrude or detach!)
        float vIsMuscle = step(0.5, _part_id);
        float bellyMask = vIsMuscle * smoothstep(0.35, 0.92, 1.0 - clamp(_tendon, 0.0, 1.0)) * (1.0 - clamp(_seam, 0.0, 1.0));
        float bulgeMeters = h * clamp(uContraction, 0.0, 1.0) * uBulgeStrength * bellyMask * 0.0012;
        transformed += normalize(normal) * bulgeMeters;
        `
      )
      .replace(
        '#include <defaultnormal_vertex>',
        `#include <defaultnormal_vertex>
        vViewNormal = normalize( transformedNormal );
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uPartHeat[240];
        uniform float uLowerBackHeat;
        uniform float uPulse;
        uniform float uContraction;
        uniform float uPhase;
        uniform float uFiberBump;
        uniform float uStyleMode;
        uniform float uSelectedPartId;
        uniform float uHoveredPartId;
        uniform float uFiberStrength;

        varying float vPartId;
        varying float vHeat;
        varying vec3 vFiber;
        varying float vTendon;
        varying float vSeam;
        varying vec3 vRestPos;
        varying vec3 vViewNormal;

        float computeLowerBackZone(vec3 p) {
          float dy = (p.y - 1.03) / 0.125;
          float dx = (abs(p.x) - 0.042) / 0.055;
          float backMask = smoothstep(-0.025, -0.065, p.z);
          float ell = exp(-0.5 * (dy * dy + dx * dx * 1.15));
          return clamp(ell * backMask * 1.15, 0.0, 1.0);
        }
        `
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        int pid = int(floor(vPartId + 0.5));
        float isMuscle = step(0.5, vPartId);

        // Fetch exact per-fragment muscle activation heat
        float heat = 0.0;
        if (pid > 0 && pid < 240) {
          heat = uPartHeat[pid];
        }
        if (uLowerBackHeat > 0.01) {
          heat = max(heat, computeLowerBackZone(vRestPos) * uLowerBackHeat);
        }

        // Anti-aliased (fwidth-bandlimited) anatomical muscle fiber bundles orthogonal to _FIBER
        // Smoothly filters out sub-pixel frequencies when zoomed out -> ZERO moire or shimmer distortion!
        float fiberLen = length(vFiber);
        float striation = 0.5;
        float fiberWave = 0.0;
        float aaFactor = 0.0;
        if (fiberLen > 0.25) {
          vec3 fDir = vFiber / fiberLen;
          vec3 pPerp = vRestPos - fDir * dot(vRestPos, fDir);
          float coordA = dot(pPerp, vec3(92.0, 86.0, 98.0));
          float coordB = dot(pPerp, vec3(-74.0, 96.0, 80.0));
          float along  = dot(vRestPos, fDir);

          float fw = max(fwidth(coordA), 1e-4);
          float aaPrimary = 1.0 - smoothstep(0.55, 2.0, fw);
          float aaFine    = 1.0 - smoothstep(0.28, 1.05, fw);
          aaFactor = aaPrimary;

          float bands = 0.5 + 0.5 * sin(coordA + sin(coordB * 0.42) * 1.15);
          float fine  = 0.5 + 0.5 * sin(coordA * 1.85 + along * 18.0);
          float rawStr = mix(bands, fine, 0.28 * aaFine);
          striation = mix(0.5, rawStr, aaPrimary);
          // Subtle traveling activation wave along fiber bundles during concentric tension
          fiberWave = mix(0.5, 0.5 + 0.5 * sin(along * 28.0 - uPhase * 12.56637), aaPrimary);
        }

        float tendonBlend = clamp(vTendon, 0.0, 1.0);
        float bellyFactor = isMuscle * (1.0 - tendonBlend * 0.85);
        float fiberMod = mix(1.0, 0.88 + 0.24 * striation, bellyFactor * uFiberStrength);
        // Sculptural inter-muscular crevice occlusion accentuates muscular cuts cleanly at any zoom
        float seamAO = 1.0 - clamp(vSeam, 0.0, 1.0) * 0.42;
        float isHead = smoothstep(1.47, 1.53, vRestPos.y);

        vec3 baseCol;
        if (uStyleMode < 0.5) {
          // MODE 0: Fitness Studio Monochrome (chiselled athletic sculpture under ACES)
          vec3 muscleNeutral = vec3(0.34, 0.36, 0.40);
          vec3 tendonNeutral = vec3(0.58, 0.61, 0.66);
          vec3 mannequinCol  = mix(vec3(0.29, 0.31, 0.35), vec3(0.37, 0.39, 0.44), isHead);
          vec3 rawBody = mix(mannequinCol, muscleNeutral, isMuscle);
          rawBody = mix(rawBody, tendonNeutral, tendonBlend * 0.72);
          baseCol = rawBody * fiberMod * seamAO;
        } else if (uStyleMode < 1.5) {
          // MODE 1: Anatomical Écorché (inspired by muscle-atlas-3d / BodyParts3D)
          vec3 muscleRed  = vec3(0.50, 0.11, 0.11);
          vec3 tendonBone = vec3(0.77, 0.73, 0.68);
          vec3 headSkin   = vec3(0.52, 0.50, 0.50);
          vec3 rawBody = mix(headSkin, muscleRed, isMuscle);
          rawBody = mix(rawBody, tendonBone, tendonBlend * 0.85);
          baseCol = rawBody * fiberMod * seamAO;
        } else {
          // MODE 2: Technical X-Ray / Sculpt Wire Study
          vec3 techBase = mix(vec3(0.14, 0.19, 0.26), vec3(0.22, 0.29, 0.38), isMuscle);
          techBase = mix(techBase, vec3(0.44, 0.54, 0.64), tendonBlend * 0.65);
          baseCol = techBase * fiberMod * seamAO;
        }

        // Dynamic muscle activation heat (primary vermilion-orange, secondary warm amber)
        float activeMask = clamp(heat * (1.0 - tendonBlend * 0.45), 0.0, 1.0);
        vec3 secondaryCol = vec3(0.88, 0.36, 0.05);
        vec3 primaryCol   = vec3(0.97, 0.13, 0.02);
        vec3 heatColor = mix(secondaryCol, primaryCol, smoothstep(0.35, 0.85, heat));
        // Contraction-driven saturation & band-limited fiber energy shimmer on active muscle belly
        float shimmer = 1.0 + (fiberWave - 0.5) * 0.08 * uContraction * smoothstep(0.5, 1.0, heat);
        heatColor *= mix(1.0, 0.86 + 0.26 * striation, 0.78 * uFiberStrength) * (0.76 + 0.24 * seamAO) * shimmer;

        vec3 finalAlbedo = mix(baseCol, heatColor, smoothstep(0.05, 0.82, activeMask));

        // Interactive click-selection / hover inspection highlight
        float isSelected = (uSelectedPartId > 0.5 && abs(vPartId - uSelectedPartId) < 0.4) ? 1.0 : 0.0;
        float isHovered  = (uHoveredPartId  > 0.5 && abs(vPartId - uHoveredPartId)  < 0.4) ? 1.0 : 0.0;
        finalAlbedo = mix(finalAlbedo, vec3(0.24, 0.82, 1.0), isSelected * 0.74);
        finalAlbedo = mix(finalAlbedo, vec3(0.70, 0.90, 1.0), isHovered * 0.35);

        diffuseColor.rgb = finalAlbedo;
        `
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Pearlescent tendons (~0.32), sculpted satin muscle bellies (~0.46), matte mannequin (~0.65)
        float baseRough = mix(0.65, 0.46, isMuscle);
        float tendonRough = mix(baseRough, 0.32, tendonBlend);
        roughnessFactor = mix(tendonRough, 0.40 - 0.06 * uContraction, activeMask);
        `
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        // Anti-aliased Mikkelsen (2010) surface-gradient micro-normal relief (fades out cleanly when zoomed out!)
        if (uFiberBump > 0.01 && bellyFactor > 0.05 && aaFactor > 0.02) {
          vec3 dPosX = dFdx(vViewPosition);
          vec3 dPosY = dFdy(vViewPosition);
          float dStrX = dFdx(striation);
          float dStrY = dFdy(striation);
          vec3 r1 = cross(dPosY, normal);
          vec3 r2 = cross(normal, dPosX);
          float det = dot(dPosX, r1);
          if (abs(det) > 1e-7) {
            vec3 surfGrad = sign(det) * (dStrX * r1 + dStrY * r2) / max(abs(det), 1e-5);
            float bumpAmp = 0.0014 * uFiberBump * bellyFactor * aaFactor * (1.0 + 0.25 * activeMask * uContraction);
            normal = normalize(normal - clamp(surfGrad * bumpAmp, vec3(-0.18), vec3(0.18)));
          }
        }
        `
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Subsurface Scattering (SSS) warm translucency + athletic studio silhouette rim light
        vec3 viewDirFrag = normalize(vViewPosition);
        float ndotv = clamp(abs(dot(normalize(vViewNormal), viewDirFrag)), 0.0, 1.0);
        float fresnel = pow(1.0 - ndotv, 2.1);
        float sssWrap = pow(1.0 - ndotv, 1.35) * (0.65 + 0.35 * uContraction);

        float pulseBoost = 0.80 + 0.32 * mix(uPulse, uContraction, 0.5);
        vec3 heatEmissive = mix(vec3(0.36, 0.11, 0.01), vec3(0.78, 0.08, 0.01), smoothstep(0.35, 0.85, heat));
        // Warm crimson-orange subsurface bleed along active muscle bellies
        vec3 sssTint = vec3(0.85, 0.14, 0.02) * sssWrap * 0.28 * smoothstep(0.4, 1.0, heat);
        totalEmissiveRadiance += (heatEmissive * (0.46 + 0.30 * fresnel) + sssTint) * activeMask * pulseBoost;

        if (uStyleMode > 1.5) {
          totalEmissiveRadiance += vec3(0.08, 0.26, 0.42) * fresnel * 0.95;
        } else {
          // Crisp cool studio rim highlight sculpting broad shoulders, arms, and quads against dark stage
          totalEmissiveRadiance += vec3(0.068, 0.082, 0.108) * fresnel * (1.0 - activeMask);
        }

        if (isSelected > 0.5) {
          totalEmissiveRadiance += vec3(0.08, 0.38, 0.52) * (0.45 + 0.45 * fresnel);
        }
        `
      );
  };

  material.userData.anatomyUniforms = uniforms;
  return material;
}
