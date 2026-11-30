'use strict';
/*
 * shaders.js: GLSL ES 3.00 sources.
 *  - lit:   physically based (GGX) shading, sun/moon with soft PCF shadows,
 *           up to N point lights, hemisphere ambient, fog with sun scattering,
 *           ACES tonemapping.
 *  - depth: shadow-map pass.
 *  - sky:   procedural sky with sun, moon and stars.
 */
(function () {
  const GE = window.GE;

  const common = `
const float PI = 3.14159265;
vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
vec3 outputColor(vec3 c, float exposure) {
  return pow(aces(c * exposure), vec3(1.0 / 2.2));
}
`;

  const litVS = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aUV;
layout(location = 3) in vec4 aM0;
layout(location = 4) in vec4 aM1;
layout(location = 5) in vec4 aM2;
layout(location = 6) in vec4 aM3;
layout(location = 7) in vec4 aTint;
layout(location = 8) in vec4 aColor;

uniform mat4 uViewProj;
uniform mat4 uShadowMatrix;
uniform float uNormalBias;

out vec3 vWorldPos;
out vec3 vNormal;
out vec2 vUV;
out vec3 vColor;
out vec4 vShadowCoord;

void main() {
  mat4 model = mat4(aM0, aM1, aM2, aM3);
  vec4 wp = model * vec4(aPosition, 1.0);
  mat3 m3 = mat3(model);
  vec3 n = normalize(transpose(inverse(m3)) * aNormal);
  vWorldPos = wp.xyz;
  vNormal = n;
  vUV = aUV;
  vColor = aTint.rgb * aColor.rgb;
  vShadowCoord = uShadowMatrix * vec4(wp.xyz + n * uNormalBias, 1.0);
  gl_Position = uViewProj * wp;
}`;

  const litFS = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
#define MAX_POINT_LIGHTS __MAX_PL__
${common}
in vec3 vWorldPos;
in vec3 vNormal;
in vec2 vUV;
in vec3 vColor;
in vec4 vShadowCoord;

uniform vec3 uCameraPos;
uniform vec3 uLightDir;
uniform vec3 uLightColor;
uniform vec3 uSkyAmbient;
uniform vec3 uGroundAmbient;
uniform vec3 uFogColor;
uniform float uFogDensity;
uniform vec3 uSunDir;
uniform vec3 uSunGlow;
uniform float uExposure;

uniform vec3 uBaseColor;
uniform float uRoughness;
uniform float uMetallic;
uniform vec3 uEmissive;
uniform sampler2D uMap;
uniform bool uHasMap;
uniform vec2 uMapScale;

uniform sampler2DShadow uShadowMap;
uniform bool uShadowsOn;
uniform float uShadowTexel;

uniform int uPointCount;
uniform vec4 uPointPos[MAX_POINT_LIGHTS];   // xyz = position, w = range
uniform vec4 uPointColor[MAX_POINT_LIGHTS]; // rgb = color * intensity

out vec4 fragColor;

float D_GGX(float NoH, float a) {
  float a2 = a * a;
  float d = NoH * NoH * (a2 - 1.0) + 1.0;
  return a2 / (PI * d * d);
}
float V_Smith(float NoV, float NoL, float a) {
  float k = a * 0.5;
  float gv = NoV / (NoV * (1.0 - k) + k);
  float gl = NoL / (NoL * (1.0 - k) + k);
  return gv * gl / max(4.0 * NoV * NoL, 1e-4);
}
vec3 brdf(vec3 N, vec3 V, vec3 L, vec3 albedo, float rough, float metal, vec3 f0) {
  float NoL = max(dot(N, L), 0.0);
  if (NoL <= 0.0) return vec3(0.0);
  vec3 H = normalize(V + L);
  float NoV = max(dot(N, V), 1e-4);
  float NoH = max(dot(N, H), 0.0);
  float VoH = max(dot(V, H), 0.0);
  float a = rough * rough;
  vec3 F = f0 + (1.0 - f0) * pow(1.0 - VoH, 5.0);
  vec3 spec = D_GGX(NoH, a) * V_Smith(NoV, NoL, a) * F;
  vec3 kd = (1.0 - F) * (1.0 - metal);
  return (kd * albedo / PI + spec) * NoL;
}

float shadowFactor() {
  vec3 p = vShadowCoord.xyz / vShadowCoord.w;
  if (p.z >= 1.0 || p.x <= 0.0 || p.x >= 1.0 || p.y <= 0.0 || p.y >= 1.0) return 1.0;
  float s = 0.0;
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      s += texture(uShadowMap, vec3(p.xy + vec2(float(x), float(y)) * uShadowTexel, p.z));
  s /= 9.0;
  vec2 edge = smoothstep(vec2(0.0), vec2(0.08), p.xy) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - p.xy);
  return mix(1.0, s, edge.x * edge.y);
}

void main() {
  vec3 albedo = uBaseColor * vColor;
  if (uHasMap) albedo *= texture(uMap, vUV * uMapScale).rgb;
  vec3 N = normalize(vNormal);
  if (!gl_FrontFacing) N = -N;
  vec3 toCam = uCameraPos - vWorldPos;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  float rough = clamp(uRoughness, 0.045, 1.0);
  float metal = uMetallic;
  vec3 f0 = mix(vec3(0.04), albedo, metal);

  float sh = uShadowsOn ? shadowFactor() : 1.0;
  vec3 color = brdf(N, V, uLightDir, albedo, rough, metal, f0) * uLightColor * sh;

  for (int i = 0; i < MAX_POINT_LIGHTS; i++) {
    if (i >= uPointCount) break;
    vec3 Lv = uPointPos[i].xyz - vWorldPos;
    float d2 = dot(Lv, Lv);
    float r = uPointPos[i].w;
    if (d2 > r * r) continue;
    float d = sqrt(d2);
    float f = d / r;
    float fall = clamp(1.0 - f * f * f * f, 0.0, 1.0);
    fall = fall * fall / (d2 + 1.0);
    color += brdf(N, V, Lv / max(d, 1e-4), albedo, rough, metal, f0) * uPointColor[i].rgb * fall;
  }

  // Ambient: hemisphere diffuse + sky reflection approximation.
  float NoV = max(dot(N, V), 1e-4);
  vec3 Fa = f0 + (max(vec3(1.0 - rough), f0) - f0) * pow(1.0 - NoV, 5.0);
  vec3 hemi = mix(uGroundAmbient, uSkyAmbient, N.y * 0.5 + 0.5);
  vec3 R = reflect(-V, N);
  vec3 env = mix(uGroundAmbient, uSkyAmbient * 1.4, smoothstep(-0.3, 0.6, R.y));
  float skyOcc = mix(0.6, 1.0, sh); // shadowed areas get a bit less sky light
  color += (hemi * albedo * (1.0 - Fa) * (1.0 - metal) + env * Fa * (1.0 - rough * 0.7)) * skyOcc;
  color += uEmissive;

  // Fog with in-scattering toward the sun.
  float fog = 1.0 - exp(-dist * dist * uFogDensity * uFogDensity);
  float sunAmt = pow(max(dot(-V, uSunDir), 0.0), 8.0);
  color = mix(color, mix(uFogColor, uSunGlow, sunAmt), fog);

  fragColor = vec4(outputColor(color, uExposure), 1.0);
}`;

  const depthVS = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 3) in vec4 aM0;
layout(location = 4) in vec4 aM1;
layout(location = 5) in vec4 aM2;
layout(location = 6) in vec4 aM3;
uniform mat4 uViewProj;
void main() {
  gl_Position = uViewProj * mat4(aM0, aM1, aM2, aM3) * vec4(aPosition, 1.0);
}`;

  const depthFS = `#version 300 es
precision mediump float;
void main() {}`;

  const skyVS = `#version 300 es
out vec2 vNdc;
void main() {
  vec2 p = vec2(float((gl_VertexID & 1) << 2) - 1.0, float((gl_VertexID & 2) << 1) - 1.0);
  vNdc = p;
  gl_Position = vec4(p, 1.0, 1.0); // depth = 1, drawn behind everything
}`;

  const skyFS = `#version 300 es
precision highp float;
${common}
in vec2 vNdc;
uniform mat4 uInvViewProj;
uniform vec3 uCameraPos;
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunColor;
uniform vec3 uSunGlow;
uniform vec3 uMoonDir;
uniform float uNight;
uniform float uExposure;
out vec4 fragColor;

float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

void main() {
  vec4 w = uInvViewProj * vec4(vNdc, -1.0, 1.0);
  vec3 dir = normalize(w.xyz / w.w - uCameraPos);
  float y = dir.y;
  vec3 col = y > 0.0
    ? mix(uHorizon, uZenith, pow(y, 0.45))
    : mix(uHorizon, uGround, pow(min(-y * 4.0, 1.0), 0.6));
  float sd = max(dot(dir, uSunDir), 0.0);
  col = mix(col, uSunGlow, pow(sd, 8.0));
  float above = smoothstep(-0.02, 0.01, y);
  col += uSunColor * (smoothstep(0.99955, 0.99975, sd) * 30.0 + pow(sd, 400.0) * 2.0) * above;
  if (uNight > 0.0 && y > 0.0) {
    float h = hash(floor(dir * 420.0));
    col += vec3(smoothstep(0.9972, 1.0, h)) * uNight * 3.0 * smoothstep(0.0, 0.2, y);
    float md = dot(dir, uMoonDir);
    col += vec3(0.85, 0.9, 1.0) * (smoothstep(0.9993, 0.9995, md) * 4.0 + pow(max(md, 0.0), 200.0) * 0.4) * uNight;
  }
  vec3 outc = outputColor(col, uExposure);
  outc += (hash(vec3(gl_FragCoord.xy, 1.0)) - 0.5) / 255.0; // dither: no banding
  fragColor = vec4(outc, 1.0);
}`;

  GE.Shaders = { litVS, litFS, depthVS, depthFS, skyVS, skyFS };
})();
