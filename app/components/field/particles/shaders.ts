import { bioluminescenceGLSL } from './bioluminescence';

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
  gl_PointSize = min(pointSize * haloScale, uMaxPointSize);
  vHaloScale = gl_PointSize / pointSize;

  float breathing = 0.92 + 0.05 * sin(dot(p, vec3(0.17, 0.11, 0.13)) - uTime * 0.45)
    + 0.03 * sin(uTime * 0.35 + aSeed * 6.28);

  // shader materials dont get scene fog so fade here
  float distanceFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, distanceToCamera);

  float launchGlow = (1.0 - smoothstep(0.0, 4.5, distance(worldPosition.xyz, uLaunchOrigin))) * uLaunchPulse;
  float captureGlow = (1.0 - smoothstep(0.0, 3.5, distance(worldPosition.xyz, uCaptureOrigin))) * uCaptureGlow;
  float feedback = launchGlow * 1.4 + captureGlow * 0.4;
  vColor = aColor * (1.0 + feedback * 0.3);
  vEmission = min(uMaximumEmission, (brightness * uAmbientBrightness * glowResponse(activation) + feedback) * breathing);
  vAlpha = vEmission * distanceFade * subPixelDim;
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
  attribute float aProgress;
  attribute vec3 aOffset;

  vec3 particlePosition(float t) {
    float progress = fract(aProgress + t * uSpeed);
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
  ${vertexHeader}
  ${streamMotion}
  void main() {
    vec3 p = particlePosition(uTime);
    float angle = fract(aProgress + uTime * uSpeed) * 6.28318530718;
    float brightness = 0.45 + 0.55 * pow(0.5 + 0.5 * sin(angle * uClumping - uTime * 0.12), 2.0);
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

  void main() {
    float distanceFromCentre = length(gl_PointCoord - vec2(0.5));

    float radius = distanceFromCentre * vHaloScale;
    float halo = pow(1.0 - smoothstep(0.0, 0.5, radius), 2.0);
    float core = 1.0 - smoothstep(0.035, 0.18, radius);
    float skirt = exp(-distanceFromCentre * distanceFromCentre * 22.0)
      * (1.0 - smoothstep(0.32, 0.5, distanceFromCentre));
    float excess = max(0.0, vEmission - uBloomThreshold);
    float bloom = excess / (1.0 + excess) * uBloomStrength;
    float glow = halo * 0.65 + core * 0.55 + skirt * bloom * 0.3;

    gl_FragColor = vec4(vColor, glow * vAlpha * uOpacity);

    #include <colorspace_fragment>
  }
`;
