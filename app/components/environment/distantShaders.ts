export const distantStarVertexShader = /* glsl */ `
  uniform float uPixelScale;
  uniform float uMaxPointSize;
  uniform vec2 uNearFade;
  uniform vec2 uFarFade;
  attribute float aSize;
  attribute float aBrightness;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
    float distanceToEye = length(viewPosition.xyz);
    float pixels = aSize * uPixelScale / max(0.1, -viewPosition.z);
    gl_Position = projectionMatrix * viewPosition;
    gl_PointSize = clamp(pixels, 1.0, uMaxPointSize);
    vColor = aColor;
    vAlpha = aBrightness * clamp(pixels, 0.45, 1.0);
    vAlpha *= smoothstep(uNearFade.x, uNearFade.y, distanceToEye);
    vAlpha *= 1.0 - smoothstep(uFarFade.x, uFarFade.y, distanceToEye);
  }
`;

export const distantStarFragmentShader = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float radius = length(gl_PointCoord - 0.5);
    float alpha = (1.0 - smoothstep(0.08, 0.5, radius)) * vAlpha;
    gl_FragColor = vec4(vColor, alpha);
    #include <colorspace_fragment>
  }
`;

export const distantBodyVertexShader = /* glsl */ `
  uniform vec2 uNearFade;
  uniform vec2 uFarFade;
  varying vec3 vColor;
  varying float vShade;
  varying float vFade;
  void main() {
    vec4 worldPosition = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vec4 viewPosition = viewMatrix * worldPosition;
    vec3 worldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
    vShade = 0.15 + 0.85 * max(0.0, dot(worldNormal, normalize(vec3(-0.5, 0.7, 0.4))));
    vColor = instanceColor;
    float distanceToEye = length(viewPosition.xyz);
    vFade = smoothstep(uNearFade.x, uNearFade.y, distanceToEye)
      * (1.0 - smoothstep(uFarFade.x, uFarFade.y, distanceToEye));
    gl_Position = projectionMatrix * viewPosition;
  }
`;

export const distantBodyFragmentShader = /* glsl */ `
  uniform float uOpacity;
  uniform float uBrightness;
  varying vec3 vColor;
  varying float vShade;
  varying float vFade;
  void main() {
    gl_FragColor = vec4(vColor * uBrightness * vShade, uOpacity * vFade);
    #include <colorspace_fragment>
  }
`;
