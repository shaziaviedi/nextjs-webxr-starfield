export const skyboxVertexShader = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = mat3(modelMatrix) * position;
    // Ignore eye translation: an infinite background has no stereo parallax.
    vec4 clip = projectionMatrix * vec4(mat3(viewMatrix) * vDirection, 1.0);
    gl_Position = clip.xyww;
  }
`;

export const skyboxFragmentShader = /* glsl */ `
  uniform vec3 uBaseColor;
  uniform vec3 uDeepPurple;
  uniform vec3 uSecondary;
  uniform vec3 uPlum;
  uniform float uIntensity;
  uniform float uCoverage;
  uniform float uVariation;
  uniform float uNoiseStrength;
  varying vec3 vDirection;

  float grain(vec3 direction) {
    vec3 cell = fract(floor(direction * 900.0) * 0.1031);
    cell += dot(cell, cell.yzx + 33.33);
    return fract((cell.x + cell.y) * cell.z) - 0.5;
  }
  void main() {
    vec3 d = normalize(vDirection);
    float variation = uVariation * (d.x * d.z + 0.35 * d.y * d.x);
    float coverage = clamp(uCoverage, 0.0, 1.0);
    float violet = smoothstep(mix(0.75, -0.45, coverage), 0.98, dot(d, normalize(vec3(-0.55, 0.15, -0.82))) + variation);
    float indigo = smoothstep(mix(0.8, -0.3, coverage), 0.98, dot(d, normalize(vec3(0.6, -0.4, 0.69))) - variation * 0.5);
    float plum = smoothstep(mix(0.85, 0.05, coverage), 0.98, dot(d, normalize(vec3(0.7, 0.6, -0.38))) + variation * 0.3);
    vec3 color = mix(uBaseColor, uDeepPurple, violet * uIntensity);
    color = mix(color, uSecondary, indigo * uIntensity * 0.5);
    color = mix(color, uPlum, plum * uIntensity * 0.35);
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
    // World-anchored dither softens dark display banding without animated noise.
    if (uNoiseStrength > 0.0) gl_FragColor.rgb += grain(d) * uNoiseStrength;
  }
`;
