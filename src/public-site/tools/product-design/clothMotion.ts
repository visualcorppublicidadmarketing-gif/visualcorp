import type * as THREE from 'three';

export interface ClothMotionOptions {
  /** Y coordinate above which the garment is pinned (shoulders/collar). */
  pinTopY: number;
  /** Y coordinate where full gentle sway applies (hem). */
  pinBottomY: number;
  /** Maximum displacement in scene units. */
  amplitude?: number;
  /** Oscillation speed multiplier. */
  frequency?: number;
}

export interface ClothMotionUniforms {
  uClothTime: { value: number };
  uClothAmplitude: { value: number };
  uClothFrequency: { value: number };
  uPinTopY: { value: number };
  uPinBottomY: { value: number };
}

/**
 * Pure weight function matching the vertex shader:
 * returns 0 at/above pinTopY (shoulders/collar), 1 at/below pinBottomY (hem).
 */
export function computePinWeight(y: number, pinTopY: number, pinBottomY: number): number {
  const span = pinTopY - pinBottomY;
  if (!Number.isFinite(y) || !Number.isFinite(pinTopY) || !Number.isFinite(pinBottomY) || span <= 0.0001) {
    return 0;
  }
  const t = Math.max(0, Math.min(1, (pinTopY - y) / span));
  return t * t * (3 - 2 * t); // smoothstep
}

const patchedUniforms = new WeakMap<THREE.MeshStandardMaterial, ClothMotionUniforms>();

export function applyClothMotionShader(
  material: THREE.MeshStandardMaterial,
  options: ClothMotionOptions,
): ClothMotionUniforms {
  const existing = patchedUniforms.get(material);
  if (existing) {
    existing.uPinTopY.value = options.pinTopY;
    existing.uPinBottomY.value = options.pinBottomY;
    if (options.amplitude !== undefined) existing.uClothAmplitude.value = options.amplitude;
    if (options.frequency !== undefined) existing.uClothFrequency.value = options.frequency;
    return existing;
  }

  const uniforms: ClothMotionUniforms = {
    uClothTime: { value: 0 },
    uClothAmplitude: { value: options.amplitude ?? 0.014 },
    uClothFrequency: { value: options.frequency ?? 1.35 },
    uPinTopY: { value: options.pinTopY },
    uPinBottomY: { value: options.pinBottomY },
  };

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uClothTime = uniforms.uClothTime;
    shader.uniforms.uClothAmplitude = uniforms.uClothAmplitude;
    shader.uniforms.uClothFrequency = uniforms.uClothFrequency;
    shader.uniforms.uPinTopY = uniforms.uPinTopY;
    shader.uniforms.uPinBottomY = uniforms.uPinBottomY;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <common>',
      `#include <common>
uniform float uClothTime;
uniform float uClothAmplitude;
uniform float uClothFrequency;
uniform float uPinTopY;
uniform float uPinBottomY;`,
    );

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
if (uClothAmplitude > 0.00001) {
  float vcSpan = max(0.0001, uPinTopY - uPinBottomY);
  float vcT = clamp((uPinTopY - transformed.y) / vcSpan, 0.0, 1.0);
  float vcPin = vcT * vcT * (3.0 - 2.0 * vcT);
  float vcWave = sin(transformed.x * 3.1 + uClothTime * uClothFrequency) * cos(transformed.y * 2.2 + uClothTime * (uClothFrequency * 0.72));
  transformed.z += vcWave * uClothAmplitude * vcPin;
  transformed.x += sin(transformed.y * 2.5 + uClothTime * (uClothFrequency * 0.55)) * uClothAmplitude * 0.25 * vcPin;
}`,
    );
  };

  material.customProgramCacheKey = () => 'vc-cloth-motion-v1';
  material.needsUpdate = true;
  patchedUniforms.set(material, uniforms);
  return uniforms;
}

export function updateClothMotion(
  materials: readonly THREE.MeshStandardMaterial[],
  elapsedSec: number,
  enabled: boolean,
  amplitude = 0.014,
): void {
  for (const mat of materials) {
    const uniforms = patchedUniforms.get(mat);
    if (!uniforms) continue;
    uniforms.uClothTime.value = elapsedSec;
    uniforms.uClothAmplitude.value = enabled ? amplitude : 0;
  }
}
