"use client";

import { useEffect, useRef } from "react";

export interface ShaderOrb {
  /** CSS pixels from left. */
  x: number;
  /** CSS pixels from top. */
  y: number;
  /** Radius in CSS pixels. */
  radius: number;
  /** RGB in 0..1. */
  rgb: [number, number, number];
}

export interface LiquidGlassFrameState {
  orbs: ShaderOrb[];
  /** 0..1 lock-in intensity when closest peer merges into contact proximity (iOS green 0° state). */
  lockStrength: number;
  /** RGB 0..1 of the lock flood glow (emerald/signal tint). */
  lockColor: [number, number, number];
  /** Expanding acoustic chirp ring radius in CSS px (<= 0 disables). */
  chirpRadius: number;
  /** 0..1 chirp alpha. */
  chirpAlpha: number;
  /** Grid rotation in radians (follows device compass heading). */
  gridAngle: number;
}

const MAX_ORBS = 12;

const VERT_SRC = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

/**
 * Custom WebGL Fragment Shader recreating iOS 26 Liquid Glass Level aesthetics for multi-device proximity:
 * - Pure obsidian Cartesian grid with subtle range rings
 * - Multi-orb polynomial smooth-min SDF metaball fusion
 * - Synthetic 3D convex lens normals that physically refract & bend the grid lines inside each orb
 * - Chromatic aberration / prismatic RGB dispersion right at the merging hourglass waist
 * - Crisp Fresnel crystalline rim highlight & smooth green/signal flood on proximity lock
 */
const FRAG_SRC = `
precision highp float;

varying vec2 v_uv;

uniform vec2 u_res;
uniform float u_time;
uniform int u_count;
uniform vec4 u_orbs[${MAX_ORBS}];   // xy = px (y from bottom), z = radius px, w = unused
uniform vec3 u_colors[${MAX_ORBS}]; // rgb 0..1
uniform float u_lock;               // 0..1 full-screen proximity lock
uniform vec3 u_lockColor;
uniform float u_chirpR;
uniform float u_chirpA;
uniform float u_gridAngle;

// Polynomial smooth minimum returning (blended distance, blend weight 0..1)
vec2 smin(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  float m = h * h * 0.5;
  float s = m * k * 0.5;
  return (a < b) ? vec2(a - s, m) : vec2(b - s, 1.0 - m);
}

// Evaluate combined metaball SDF + blended color + pinch/bridge tension factor
void evalField(vec2 p, out float outD, out vec3 outCol, out float outBridge) {
  float d = 1e6;
  vec3 col = vec3(0.78, 0.95, 0.21);
  float bridge = 0.0;
  float k = min(u_res.x, u_res.y) * 0.16;

  // Track two closest individual orbs to detect the exact liquid waist/neck
  float d1 = 1e6;
  float d2 = 1e6;

  for (int i = 0; i < ${MAX_ORBS}; i++) {
    if (i >= u_count) break;
    vec4 o = u_orbs[i];
    float di = length(p - o.xy) - o.z;

    if (di < d1) {
      d2 = d1;
      d1 = di;
    } else if (di < d2) {
      d2 = di;
    }

    if (i == 0) {
      d = di;
      col = u_colors[i];
    } else {
      vec2 res = smin(d, di, k);
      d = res.x;
      col = mix(col, u_colors[i], res.y);
    }
  }

  // Bridge is strongest right where two orbs pull together into the hourglass neck
  float closeness = max(0.0, 1.0 - abs(d1 - d2) / (k * 0.72));
  float nearSurface = smoothstep(k * 0.9, -k * 0.12, max(d1, d2));
  bridge = closeness * nearSurface;

  outD = d;
  outCol = col;
  outBridge = bridge;
}

// Procedural Cartesian grid + faint acoustic sonar range rings
vec3 sampleBackground(vec2 p) {
  vec2 center = u_res * 0.5;
  vec2 rel = p - center;

  // Rotate grid gently with compass heading
  float ca = cos(u_gridAngle);
  float sa = sin(u_gridAngle);
  vec2 rot = vec2(rel.x * ca - rel.y * sa, rel.x * sa + rel.y * ca);

  float cell = clamp(min(u_res.x, u_res.y) / 7.2, 46.0, 74.0);
  vec2 g = abs(fract(rot / cell + 0.5) - 0.5) * cell;
  float line = 1.0 - smoothstep(0.0, 1.35, min(g.x, g.y));

  // Subtle radial range circles centered on "self"
  float r = length(rel);
  float ringStep = cell * 1.5;
  float ringDist = abs(mod(r + ringStep * 0.5, ringStep) - ringStep * 0.5);
  float ring = (1.0 - smoothstep(0.0, 1.25, ringDist)) * smoothstep(cell * 0.5, cell * 1.1, r);

  // Subtle acoustic chirp pulse wave
  float chirp = 0.0;
  if (u_chirpR > 1.0 && u_chirpA > 0.001) {
    float cd = abs(r - u_chirpR);
    chirp = (1.0 - smoothstep(0.0, 2.5, cd)) * u_chirpA;
  }

  // Base background shifts smoothly from obsidian black to vibrant lock green/signal
  vec3 darkBg = vec3(0.008, 0.010, 0.014);
  vec3 bg = mix(darkBg, u_lockColor, u_lock * 0.92);

  // Crisp subtle grid lines (fade cleanly during full lock like Screenshot #3)
  vec3 gridCol = mix(vec3(0.14, 0.16, 0.19), vec3(0.85, 1.0, 0.9), u_lock * 0.45);
  float gridAlpha = mix(0.68, 0.14, u_lock);
  bg = mix(bg, gridCol, line * gridAlpha);
  bg = mix(bg, vec3(0.16, 0.19, 0.23), ring * 0.34 * (1.0 - u_lock));

  // Chirp wave tint
  bg += vec3(0.78, 0.95, 0.21) * chirp * 0.35 * (1.0 - u_lock * 0.6);

  // Gentle vignette on dark state
  float vig = smoothstep(max(u_res.x, u_res.y) * 0.78, 0.0, r);
  bg *= mix(0.82, 1.0, vig + u_lock * 0.2);

  return bg;
}

void main() {
  vec2 p = v_uv * u_res;

  float d;
  vec3 orbCol;
  float bridge;
  evalField(p, d, orbCol, bridge);

  vec3 baseBg = sampleBackground(p);

  // Anti-aliased glass mask
  float aa = 1.6;
  float mask = 1.0 - smoothstep(-aa, aa, d);

  if (mask <= 0.001) {
    // Soft exterior glow when locked or near an orb
    float halo = exp(-max(d, 0.0) / 26.0) * (0.06 + u_lock * 0.18);
    vec3 outCol = baseBg + orbCol * halo;
    gl_FragColor = vec4(outCol, 1.0);
    return;
  }

  // Compute screen-space gradient of SDF for convex glass surface normal
  float eps = 2.0;
  float dx1, dx2, dy1, dy2;
  vec3 cTmp;
  float bTmp;
  evalField(p + vec2(eps, 0.0), dx1, cTmp, bTmp);
  evalField(p - vec2(eps, 0.0), dx2, cTmp, bTmp);
  evalField(p + vec2(0.0, eps), dy1, cTmp, bTmp);
  evalField(p - vec2(0.0, eps), dy2, cTmp, bTmp);

  vec2 grad = vec2(dx1 - dx2, dy1 - dy2) / (2.0 * eps);
  float gLen = length(grad);
  vec2 dir = (gLen > 1e-4) ? (grad / gLen) : vec2(0.0);

  // Map interior depth -d into a steep optical dome profile (strongest refraction near edges!)
  float rimDepth = clamp(-d / max(32.0, min(u_res.x, u_res.y) * 0.14), 0.0, 1.0);
  float edgeCurvature = pow(1.0 - rimDepth, 1.45);
  vec3 normal = normalize(vec3(dir * edgeCurvature * 1.15, max(0.22, sqrt(max(0.0, 1.0 - edgeCurvature * edgeCurvature * 0.85)))));

  // Strong glass lens refraction of the background grid + RGB chromatic dispersion!
  float refractMag = min(u_res.x, u_res.y) * 0.095 * (0.45 + 0.95 * edgeCurvature);
  float dispersion = (0.045 + bridge * 0.16) * refractMag;

  vec2 uvR = p - normal.xy * (refractMag + dispersion);
  vec2 uvG = p - normal.xy * refractMag;
  vec2 uvB = p - normal.xy * (refractMag - dispersion);

  vec3 refracted;
  refracted.r = sampleBackground(uvR).r;
  refracted.g = sampleBackground(uvG).g;
  refracted.b = sampleBackground(uvB).b;

  // Boost refracted internal grid visibility inside the glass orb (exact iOS Liquid Glass look!)
  vec3 glassFill = mix(vec3(0.065, 0.072, 0.082), u_lockColor * 1.12, u_lock * 0.78);
  vec3 interior = mix(glassFill, refracted * 1.55 + glassFill * 0.55, 0.72);

  // Subtle internal curved specular contour (gives the hollow translucent orb volume)
  float fresnel = pow(1.0 - clamp(normal.z, 0.0, 1.0), 2.6);
  float innerRing = exp(-abs(rimDepth - 0.14) * 18.0) * 0.12;

  // Top-left studio light specular reflection
  vec3 lightDir = normalize(vec3(-0.35, 0.65, 0.7));
  float spec = pow(max(dot(normal, lightDir), 0.0), 22.0) * 0.24;

  // Prismatic iridescent edge caustics right on the merging waist (Screenshot #2!)
  float waistRim = smoothstep(0.18, 0.92, bridge) * smoothstep(0.32, 0.0, rimDepth);
  float spectralPhase = atan(dir.y, dir.x) * 2.0 + rimDepth * 14.0 + u_time * 0.6;
  vec3 prism = vec3(
    0.55 + 0.45 * cos(spectralPhase),
    0.55 + 0.45 * cos(spectralPhase + 2.094),
    0.55 + 0.45 * cos(spectralPhase + 4.188)
  );
  // Crisp bright rainbow-white highlight on the pinched waist edge
  float pinchHotspot = pow(waistRim, 1.6) * (0.65 + 0.85 * fresnel);

  // Colored subtle identity rim so multiple peers are distinguishable while staying Liquid Glass
  vec3 rimTint = mix(vec3(0.75, 0.80, 0.86), orbCol, 0.52);
  vec3 glassCol = interior;
  glassCol += rimTint * fresnel * (0.48 + u_lock * 0.22);
  glassCol += vec3(1.0) * (spec + innerRing);
  glassCol += mix(prism, vec3(1.0), 0.35) * pinchHotspot * 1.25;

  // Slight luminous lift during proximity lock (Screenshot #3 glowing center lens)
  glassCol = mix(glassCol, glassCol * 1.12 + vec3(0.08, 0.16, 0.09), u_lock * 0.65);

  vec3 finalCol = mix(baseBg, glassCol, mask);
  gl_FragColor = vec4(finalCol, 1.0);
}
`;

function compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const sh = gl.createShader(type);
  if (!sh) return null;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    gl.deleteShader(sh);
    return null;
  }
  return sh;
}

interface LiquidGlassCanvasProps {
  /** Ref mutated at 60 FPS by the parent physics loop — zero React re-renders per frame! */
  stateRef: React.MutableRefObject<LiquidGlassFrameState>;
  className?: string;
}

/**
 * Full-bleed WebGL Liquid Glass renderer driven by a mutable 60 FPS ref.
 */
export function LiquidGlassCanvas({ stateRef, className = "" }: LiquidGlassCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", { antialias: true, alpha: false, powerPreference: "high-performance" });
    if (!gl) return;

    const vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC);
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC);
    if (!vs || !fs) return;

    const program = gl.createProgram();
    if (!program) return;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;

    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);

    const locPos = gl.getAttribLocation(program, "a_pos");
    gl.enableVertexAttribArray(locPos);
    gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

    const uRes = gl.getUniformLocation(program, "u_res");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uCount = gl.getUniformLocation(program, "u_count");
    const uOrbs = gl.getUniformLocation(program, "u_orbs");
    const uColors = gl.getUniformLocation(program, "u_colors");
    const uLock = gl.getUniformLocation(program, "u_lock");
    const uLockColor = gl.getUniformLocation(program, "u_lockColor");
    const uChirpR = gl.getUniformLocation(program, "u_chirpR");
    const uChirpA = gl.getUniformLocation(program, "u_chirpA");
    const uGridAngle = gl.getUniformLocation(program, "u_gridAngle");

    const orbBuf = new Float32Array(MAX_ORBS * 4);
    const colBuf = new Float32Array(MAX_ORBS * 3);

    let cssW = 1;
    let cssH = 1;
    let dpr = 1;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      cssW = Math.max(1, rect.width);
      cssH = Math.max(1, rect.height);
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      gl.viewport(0, 0, canvas.width, canvas.height);
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    let raf = 0;
    const t0 = performance.now();

    const draw = (now: number) => {
      const st = stateRef.current;
      const count = Math.min(st.orbs.length, MAX_ORBS);

      for (let i = 0; i < count; i++) {
        const o = st.orbs[i];
        orbBuf[i * 4 + 0] = o.x * dpr;
        orbBuf[i * 4 + 1] = (cssH - o.y) * dpr; // WebGL y=0 is bottom
        orbBuf[i * 4 + 2] = o.radius * dpr;
        orbBuf[i * 4 + 3] = 0;

        colBuf[i * 3 + 0] = o.rgb[0];
        colBuf[i * 3 + 1] = o.rgb[1];
        colBuf[i * 3 + 2] = o.rgb[2];
      }

      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uTime, (now - t0) / 1000);
      gl.uniform1i(uCount, count);
      gl.uniform4fv(uOrbs, orbBuf);
      gl.uniform3fv(uColors, colBuf);
      gl.uniform1f(uLock, st.lockStrength);
      gl.uniform3f(uLockColor, st.lockColor[0], st.lockColor[1], st.lockColor[2]);
      gl.uniform1f(uChirpR, st.chirpRadius * dpr);
      gl.uniform1f(uChirpA, st.chirpAlpha);
      gl.uniform1f(uGridAngle, st.gridAngle);

      gl.drawArrays(gl.TRIANGLES, 0, 6);
      raf = window.requestAnimationFrame(draw);
    };

    raf = window.requestAnimationFrame(draw);

    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
      gl.deleteProgram(program);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      gl.deleteBuffer(buf);
    };
  }, [stateRef]);

  return <canvas ref={canvasRef} className={`block h-full w-full ${className}`} />;
}
