import { PARTICLE_DETAIL } from '../../../data/particleDetail';
import { STREAM_MOTION } from '../../../data/streamMotion';
import { bioluminescenceGLSL } from './bioluminescence';

export const particleInteractionGLSL = /* glsl */ `
  uniform int uInteractionCount;
  uniform sampler2D uInteractionTexture;
  uniform vec2 uInteractionTextureSize;
  uniform float uMaxDisplacement;

  vec4 interactionTexel(float index) {
    vec2 pixel = vec2(mod(index, uInteractionTextureSize.x), floor(index / uInteractionTextureSize.x));
    return texture2D(uInteractionTexture, (pixel + 0.5) / uInteractionTextureSize);
  }

  // Approximate spring response: source envelopes ease in/recover on the CPU,
  // while every vertex keeps following its original analytic animated path.
  // No position accumulation, per-particle CPU work, or renderer-specific compute.
  vec3 interactionOffset(vec3 worldPosition, out float activation) {
    vec3 displacement = vec3(0.0);
    activation = 0.0;
    for (int i = 0; i < uInteractionCount; i++) {
      float texel = float(i) * 2.0;
      vec4 response = interactionTexel(texel + 1.0);
      float strength = response.x;
      if (max(strength, response.y) <= 0.0) continue;
      vec4 source = interactionTexel(texel);
      vec3 away = worldPosition - source.xyz;
      float radius = max(source.w, 0.0001);
      float distanceSquared = dot(away, away);
      float reach = radius * sourceReach(response);
      if (distanceSquared >= reach * reach) continue;
      float distanceToSource = sqrt(distanceSquared);
      activation += sourceGlow(response, distanceToSource, radius);
      if (distanceSquared >= radius * radius || strength <= 0.0) continue;
      float falloff = sourceFalloff(response, distanceToSource, radius);
      // A regularized direction stays finite and continuous at the exact centre.
      vec3 direction = away / sqrt(distanceSquared + 0.0001);
      displacement += direction * strength * falloff;
    }
    float magnitude = length(displacement);
    return displacement * min(1.0, uMaxDisplacement / max(magnitude, 0.0001));
  }
`;

// particle movement is done here on the gpu, way cheaper than js for this many

const vertexHeader = /* glsl */ `
  ${bioluminescenceGLSL}
  uniform float uTime;
  uniform float uScale;        // metres -> pixels
  uniform float uFadeStart;
  uniform float uFadeEnd;
  uniform float uMaxPointSize;
  uniform float uParticleSizeMultiplier;
  uniform float uMinimumPointSize;
  uniform float uMinimumVisibility;
  uniform vec3 uLaunchOrigin;
  uniform float uLaunchPulse;
  uniform vec3 uCaptureOrigin;
  uniform float uCaptureGlow;

  attribute float aSize;
  attribute float aSeed;
  attribute vec3 aColor;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vEmission;
  varying float vHaloScale;
  varying vec2 vStreakDirection;
  varying float vStreakLength;
  varying float vSpriteExpansion;
  varying vec2 vDetail;

  ${particleInteractionGLSL}
`;

// shared end of both vertex shaders, needs "p" and "brightness" set
const vertexFinish = /* glsl */ `
  vec4 worldPosition = modelMatrix * vec4(p, 1.0);
  float activation;
  worldPosition.xyz += interactionOffset(worldPosition.xyz, activation);
  float reaction = 1.0 - exp(-activation);
  vec4 viewPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * viewPosition;

  float distanceToCamera = max(-viewPosition.z, 0.1);
  float pixelSize = aSize * uParticleSizeMultiplier * uScale / distanceToCamera;

  // under 1px they flicker, so clamp to 1px and dim instead
  float subPixelDim = clamp(pixelSize / uMinimumPointSize, uMinimumVisibility, 1.0);
  float pointSize = clamp(pixelSize, uMinimumPointSize, uMaxPointSize);
  float haloScale = mix(1.0, uHaloSize, clamp(uBloomStrength * (0.25 + reaction), 0.0, 1.0));
  float basePointSize = min(pointSize * haloScale, uMaxPointSize);
  gl_PointSize = basePointSize;
  vStreakDirection = vec2(1.0, 0.0);
  vStreakLength = 0.0;
  vSpriteExpansion = 1.0;
  #ifdef STREAM_PARTICLE
    // Velocity streaks share the point sprite; interaction ribbons keep sampled history.
    if (uStreamStreaks > 0.0) {
      vec3 velocity = mat3(viewMatrix * modelMatrix) * particleVelocity(uTime);
      float exposure = ${STREAM_MOTION.streakExposure} * uStreamStreaks;
      vec2 projected = vec2(velocity.x * projectionMatrix[0][0] / projectionMatrix[1][1], -velocity.y);
      float travel = min(length(projected) * exposure, ${STREAM_MOTION.maximumStreakLength});
      float streakPixels = travel * uScale / distanceToCamera;
      float expansion = min(${STREAM_MOTION.maximumSpriteExpansion}, 1.0 + 2.0 * streakPixels / max(basePointSize, 1.0));
      gl_PointSize = min(basePointSize * expansion, uMaxPointSize);
      vSpriteExpansion = gl_PointSize / max(basePointSize, 1.0);
      vStreakDirection = projected / max(length(projected), 0.00001);
      vStreakLength = min(streakPixels / max(basePointSize, 1.0), (vSpriteExpansion - 1.0) * 0.5);
    }
  #endif
  vHaloScale = basePointSize / pointSize;

  float breathing = 0.92 + 0.05 * sin(dot(p, vec3(0.17, 0.11, 0.13)) - uTime * 0.45)
    + 0.03 * sin(uTime * 0.35 + aSeed * 6.28);

  // shader materials dont get scene fog so fade here
  float distanceFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, distanceToCamera);

  float launchGlow = (1.0 - smoothstep(0.0, 4.5, distance(worldPosition.xyz, uLaunchOrigin))) * uLaunchPulse;
  float captureGlow = (1.0 - smoothstep(0.0, 3.5, distance(worldPosition.xyz, uCaptureOrigin))) * uCaptureGlow;
  float feedback = launchGlow * 1.4 + captureGlow * 0.4;
  vColor = aColor * (1.0 + feedback * 0.3);
  float individuality = 1.0 + (aSeed * 2.0 - 1.0) * ${PARTICLE_DETAIL.brightnessVariation};
  vDetail = vec2(aSeed, reaction);
  vEmission = min(uMaximumEmission, (brightness * uAmbientBrightness * glowResponse(activation) + feedback) * breathing * individuality);
  vAlpha = vEmission * distanceFade * subPixelDim;
  #ifdef STREAM_PARTICLE
    vAlpha *= streamVisibility(uTime);
  #endif
`;

export const dustMotion = /* glsl */ `
  uniform float uFlowAmount;
  vec3 particlePosition(float t) {
    vec3 p = position;
    p += vec3(
      sin(position.y * 0.12 + t * 0.050 + aSeed * 0.5),
      sin(position.z * 0.10 + t * 0.037) * 0.6,
      sin(position.x * 0.11 + t * 0.043)
    ) * uFlowAmount;
    p += vec3(
      sin(t * 0.31 + aSeed * 6.28),
      sin(t * 0.23 + aSeed * 12.57),
      sin(t * 0.27 + aSeed * 18.85)
    ) * 0.06;
    return p;
  }
`;

export const streamMotion = /* glsl */ `
  uniform vec3 uCenter;
  uniform vec2 uRadii;
  uniform mat3 uRotation;
  uniform float uSpeed;
  uniform float uWaveAmp;
  uniform float uWaveFreq;
  uniform float uClumping;
  uniform float uMotionRate;
  uniform float uMotionOffset;
  uniform float uStreamStreaks;
  uniform float uSurge;
  uniform float uSurgePhase;
  uniform float uSurgeVisibility;
  attribute float aProgress;
  attribute vec3 aOffset;

  float streamProgress(float t) {
    float variation = 1.0 + (aSeed * 2.0 - 1.0) * ${STREAM_MOTION.particleSpeedVariation};
    return fract(aProgress + (t * uMotionRate + uMotionOffset) * uSpeed * variation);
  }
  float streamVisibility(float t) {
    if (uSurge < 0.5) return 1.0;
    float cycle = cos((t / ${STREAM_MOTION.surgePeriod}.0 + uSurgePhase) * 6.28318530718);
    float pulse = smoothstep(${Math.cos(Math.PI * STREAM_MOTION.surgeDuration / STREAM_MOTION.surgePeriod).toFixed(6)}, ${Math.cos(Math.PI * (STREAM_MOTION.surgeDuration - 2) / STREAM_MOTION.surgePeriod).toFixed(6)}, cycle);
    float packet = pow(0.5 + 0.5 * cos((streamProgress(t) - aSeed * 0.12) * 6.28318530718), 12.0);
    return mix(1.0, pulse * packet * uSurgeVisibility, uSurge);
  }
  vec3 particlePosition(float t) {
    float progress = streamProgress(t);
    float angle = progress * 6.28318530718;
    vec3 p = vec3(
      cos(angle) * uRadii.x,
      sin(angle * uWaveFreq) * uWaveAmp,
      sin(angle) * uRadii.y
    );
    float swell = 1.0 + 0.35 * sin(angle * 3.0 + t * 0.07 + aSeed * 6.28);
    p += aOffset * swell;
    return uRotation * p + uCenter;
  }
  vec3 particleVelocity(float t) {
    float angle = streamProgress(t) * 6.28318530718;
    float angularSpeed = uSpeed * uMotionRate * 6.28318530718
      * (1.0 + (aSeed * 2.0 - 1.0) * ${STREAM_MOTION.particleSpeedVariation});
    vec3 tangent = vec3(-sin(angle) * uRadii.x, cos(angle * uWaveFreq) * uWaveAmp * uWaveFreq, cos(angle) * uRadii.y);
    vec3 swell = aOffset * 0.35 * cos(angle * 3.0 + t * 0.07 + aSeed * 6.28) * (3.0 * angularSpeed + 0.07);
    return uRotation * (tangent * angularSpeed + swell);
  }
`;

export const dustVertexShader = /* glsl */ `
  ${vertexHeader}
  ${dustMotion}
  void main() {
    vec3 p = particlePosition(uTime);
    float brightness = 1.0;
    ${vertexFinish}
  }
`;

export const streamVertexShader = /* glsl */ `
  #define STREAM_PARTICLE
  ${vertexHeader}
  ${streamMotion}
  void main() {
    vec3 p = particlePosition(uTime);
    float angle = streamProgress(uTime) * 6.28318530718;
    float band = 0.5 + 0.5 * sin(angle * uClumping - uTime * 0.12);
    float brightness = 0.45 + 0.55 * band * band;
    #if PARTICLE_DETAIL > 0
      float filament = sin(angle * (uClumping + 7.0) + dot(aOffset, vec3(1.7, 0.8, 1.2)) - uTime * 0.24);
      brightness *= 1.0 + filament * ${PARTICLE_DETAIL.filamentStrength};
    #endif
    ${vertexFinish}
  }
`;

// soft round dot w/ a brighter centre
export const particleFragmentShader = /* glsl */ `
  ${bioluminescenceGLSL}
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vEmission;
  varying float vHaloScale;
  varying vec2 vStreakDirection;
  varying float vStreakLength;
  varying float vSpriteExpansion;
  varying vec2 vDetail;

  void main() {
    vec2 coordinate = (gl_PointCoord - vec2(0.5)) * vSpriteExpansion;
    float radius = length(coordinate) * vHaloScale;
    float seed = vDetail.x;
    float reaction = vDetail.y;
    float halo = 1.0 - smoothstep(0.0, 0.5, radius);
    halo *= halo;
    float coreRadius = mix(0.14, 0.19, seed);
    float aa = min(0.04, max(0.004, fwidth(radius)));
    float core = 1.0 - smoothstep(coreRadius * 0.25 - aa, coreRadius + aa, radius);
    float r2 = dot(coordinate, coordinate);
    float skirt = (1.0 / (1.0 + r2 * 22.0));
    skirt *= skirt * (1.0 - smoothstep(0.28, 0.5, length(coordinate)));
    float membrane = 0.0;
    #if PARTICLE_DETAIL > 0
      float cellRadius = radius * (1.0 + (seed - 0.5) * 0.16);
      membrane = smoothstep(0.17, 0.25, cellRadius) * (1.0 - smoothstep(0.25, 0.36, cellRadius));
      membrane *= ${PARTICLE_DETAIL.membraneStrength} * (0.25 + reaction * 0.75);
    #endif
    #if PARTICLE_DETAIL > 1
      vec2 cell = coordinate * vec2(1.0 + seed * 0.2, 1.0 - seed * 0.15);
      float lobes = cell.x * cell.x - cell.y * cell.y;
      membrane *= 1.0 + lobes * 1.5;
    #endif
    #if PARTICLE_DETAIL > 2
      float inner = 1.0 - smoothstep(0.0, 0.075, radius);
      core += inner * 0.12 * (0.5 + seed * 0.5);
    #endif
    float streak = 0.0;
    if (vStreakLength > 0.001) {
      float along = dot(coordinate, vStreakDirection);
      vec2 perpendicular = coordinate - vStreakDirection * along;
      float across2 = dot(perpendicular, perpendicular);
      float profile = 1.0 / (1.0 + across2 * 110.0);
      streak = profile * profile * smoothstep(-vStreakLength, 0.0, along)
        * (1.0 - smoothstep(-0.02, 0.02, along));
    }
    float excess = max(0.0, vEmission - uBloomThreshold);
    float bloom = excess / (1.0 + excess) * uBloomStrength;
    float glow = halo * 0.52 + core * (0.64 + reaction * ${PARTICLE_DETAIL.reactiveCoreGain})
      + membrane + skirt * bloom * 0.22 + streak * ${STREAM_MOTION.streakBrightness};

    gl_FragColor = vec4(vColor, glow * vAlpha * uOpacity);

    #include <colorspace_fragment>
  }
`;
