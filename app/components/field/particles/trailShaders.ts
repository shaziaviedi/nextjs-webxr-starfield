import { bioluminescenceGLSL } from './bioluminescence';
import { PARTICLE_DETAIL } from '../../../data/particleDetail';
import { dustMotion, streamMotion, particleInteractionGLSL } from './shaders';
import { PARTICLE_TRAILS } from '../../../data/particleTrails';

const header = /* glsl */ `
  ${bioluminescenceGLSL}
  ${particleInteractionGLSL}
  uniform float uTime;
  uniform float uFadeStart;
  uniform float uFadeEnd;
  uniform sampler2D uTrailHistory;
  uniform vec2 uTrailHistorySize;
  uniform float uTrailHead;
  uniform float uTrailValidRows;
  uniform float uTrailLength;
  uniform float uTrailBrightness;
  uniform float uTrailFadeDuration;
  uniform float uTrailMinimumRepulsion;
  uniform float uTrailMaximumLength;
  attribute vec3 aOrigin;
  attribute float aSize;
  attribute float aSeed;
  attribute vec3 aColor;
  attribute vec2 aTrailSample;
  attribute float aTrailSide;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSide;

  vec4 historyTexel(float column, float row) {
    return texture2D(uTrailHistory, (vec2(column, row) + 0.5) / uTrailHistorySize);
  }
  vec3 historicalOffset(vec3 p, float row, vec4 metadata, out float glow) {
    vec3 displacement = vec3(0.0);
    glow = 0.0;
    for (int i = 0; i < ${PARTICLE_TRAILS.maximumSources}; i++) {
      if (float(i) >= metadata.y) break;
      vec4 source = historyTexel(1.0 + float(i) * 2.0, row);
      vec4 response = historyTexel(2.0 + float(i) * 2.0, row);
      float strength = response.x;
      vec3 away = p - source.xyz;
      float radius = max(source.w, 0.0001);
      float distanceSquared = dot(away, away);
      float reach = radius * sourceReach(response);
      if (distanceSquared >= reach * reach) continue;
      float distanceToSource = sqrt(distanceSquared);
      glow += sourceGlow(response, distanceToSource, radius);
      if (distanceSquared >= radius * radius) continue;
      float falloff = sourceFalloff(response, distanceToSource, radius);
      displacement += away / sqrt(distanceSquared + 0.0001) * strength * falloff;
    }
    float magnitude = length(displacement);
    return displacement * min(1.0, metadata.z / max(magnitude, 0.0001));
  }
`;

const finish = /* glsl */ `
  vec3 pastPoint(float age, out vec3 offset, out float time, out float glow) {
    if (age < 0.5) {
      time = uTime;
      vec3 current = (modelMatrix * vec4(particlePosition(time), 1.0)).xyz;
      offset = interactionOffset(current, glow);
      return current + offset;
    }
    float row = mod(uTrailHead - age + 1.0 + uTrailHistorySize.y, uTrailHistorySize.y);
    vec4 metadata = historyTexel(0.0, row);
    time = metadata.x;
    vec3 p = (modelMatrix * vec4(particlePosition(time), 1.0)).xyz;
    offset = historicalOffset(p, row, metadata, glow);
    return p + offset;
  }
  vec3 curvePoint(float age, out vec3 tangent, out float time, out float force, out float speed, out float glow) {
    float last = uTrailValidRows - 1.0;
    float index = floor(age);
    float t = fract(age);
    vec3 offset0; vec3 offset1; vec3 offset2; vec3 offset3;
    float time0; float time1; float time2; float time3;
    float glow0; float glow1; float glow2; float glow3;
    vec3 p1 = pastPoint(index, offset1, time1, glow1);
    vec3 p2 = pastPoint(min(last, index + 1.0), offset2, time2, glow2);
    force = max(length(offset1), length(offset2));
    time = mix(time1, time2, t);
    glow = mix(glow1, glow2, t);
    speed = length(p2 - p1) / max(abs(time1 - time2), 0.001);
    tangent = p2 - p1;
    #ifdef TRAIL_LINEAR
      return mix(p1, p2, t);
    #else
    if (force < uTrailMinimumRepulsion) return mix(p1, p2, t);
    vec3 p0 = pastPoint(max(0.0, index - 1.0), offset0, time0, glow0);
    vec3 p3 = pastPoint(min(last, index + 2.0), offset3, time3, glow3);
    vec3 c1 = p2 - p0;
    vec3 c2 = 2.0 * p0 - 5.0 * p1 + 4.0 * p2 - p3;
    vec3 c3 = -p0 + 3.0 * p1 - 3.0 * p2 + p3;
    tangent = 0.5 * (c1 + 2.0 * c2 * t + 3.0 * c3 * t * t);
    return 0.5 * (2.0 * p1 + c1 * t + c2 * t * t + c3 * t * t * t);
    #endif
  }
  void main() {
    vAlpha = 0.0;
    vColor = aColor;
    vSide = aTrailSide;
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    if (ceil(max(aTrailSample.x, aTrailSample.y)) >= uTrailValidRows) return;
    vec3 tangent;
    float time; float force; float speed; float glow;
    vec3 point = curvePoint(aTrailSample.x, tangent, time, force, speed, glow);
    gl_Position = projectionMatrix * viewMatrix * vec4(point, 1.0);
    vec3 headOffset; float headTime; float headGlow;
    vec3 head = pastPoint(0.0, headOffset, headTime, headGlow);
    if (force < uTrailMinimumRepulsion) {
      gl_Position = projectionMatrix * viewMatrix * vec4(head, 1.0);
      return;
    }
    point = head + (point - head) * uTrailLength;
    float extent = distance(point, head);
    float activity = max(smoothstep(0.2, 4.0, speed), smoothstep(uTrailMinimumRepulsion * 2.0, uTrailMinimumRepulsion * 8.0, force));
    float allowedLength = uTrailMaximumLength * mix(${PARTICLE_DETAIL.trailMinimumLengthFraction}, 1.0, activity);
    point = head + (point - head) * min(1.0, allowedLength / max(extent, 0.0001));
    float age = max(0.0, uTime - time);
    float energy = smoothstep(uTrailMinimumRepulsion, uTrailMinimumRepulsion * 4.0, force);
    energy *= min(1.7, 0.3 + speed * ${PARTICLE_DETAIL.trailMotionGain});
    energy *= min(1.65, glowResponse(glow)) * uTrailGlowMultiplier;
    vec4 viewPoint = viewMatrix * vec4(point, 1.0);
    vec3 direction = mat3(viewMatrix) * tangent;
    float projectedLength = length(direction.xy);
    vec2 side = vec2(-direction.y, direction.x) / max(projectedLength, 0.00001);
    float fade = 1.0 - smoothstep(0.0, uTrailFadeDuration, age);
    float taper = mix(0.18, 1.0, fade * fade);
    viewPoint.xy += side * aTrailSide * aSize * 0.28 * taper;
    gl_Position = projectionMatrix * viewPoint;
    float distanceFade = 1.0 - smoothstep(uFadeStart, uFadeEnd, -viewPoint.z);
    float lengthFade = 1.0 - smoothstep(allowedLength * 0.75, allowedLength, extent);
    float nearFade = smoothstep(0.1, 0.3, -viewPoint.z);
    vAlpha = energy * fade * fade * distanceFade * lengthFade * nearFade * uTrailBrightness;
    #ifdef STREAM_TRAIL
      vAlpha *= streamVisibility(uTime);
    #endif
    vAlpha *= smoothstep(0.00001, 0.0001, projectedLength);
  }
`;

// Dust's original position is an instanced attribute; ribbon vertices use their own position buffer.
export const dustTrailVertexShader = `${header}\n${dustMotion.replace('vec3 p = position;', 'vec3 p = aOrigin;').replaceAll('position.', 'aOrigin.')}\n${finish}`;
export const streamTrailVertexShader = `#define STREAM_TRAIL\n${header}\n${streamMotion}\n${finish}`;
export const trailFragmentShader = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vSide;
  void main() {
    float edge = max(0.0, 1.0 - abs(vSide));
    float glow = edge * sqrt(edge);
    #if PARTICLE_DETAIL > 0
      float core = 1.0 - smoothstep(0.0, 0.22, abs(vSide));
      glow = glow * 0.82 + core * ${PARTICLE_DETAIL.trailCoreStrength};
    #endif
    float alpha = vAlpha * glow * uOpacity;
    if (alpha < 0.001) discard;
    gl_FragColor = vec4(vColor, alpha);
    #include <colorspace_fragment>
  }
`;
