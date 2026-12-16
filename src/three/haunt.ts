// The opening scene: a hooded apparition made of mist, under a clouded moon, with bats
// flitting around it, a forest line in the fog and a bare tree in the foreground.
// Everything is drawn in code (shaders and canvas textures): no model or image downloads.
// The same canvas moves to the closing section, where the figure rises out of the fog again.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NormalBlending,
  PlaneGeometry,
  Points,
  Quaternion,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  type Texture,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createStage, type Stage, type StageOptions } from './stage';
import { TAU, clamp01, mix, smooth } from './geometry';

export type HauntMode = 'hero' | 'closing';

export interface Haunt extends Stage {
  /** Hero: 0 = opening view, 1 = scrolled through. Closing: 0 = still in the fog, 1 = arrived. */
  setProgress(amount: number): void;
  setMode(mode: HauntMode): void;
}

export interface HauntOptions extends StageOptions {
  /** Upright screens: where the figure goes, in canvas pixels. */
  slot?: () => { centre: number; size: number };
}

/** Height of the figure in model units (hem at -1.25, hood tip at 1.15). */
const FIGURE_HEIGHT = 2.4;

/** Small seeded random generator, so the forest and the sky look the same on every visit. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- Shader pieces ----------

const NOISE = /* glsl */ `
  float hash(vec3 p) {
    p = fract(p * 0.3183099 + 0.1);
    p *= 17.0;
    return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
  }
  float noise(vec3 x) {
    vec3 i = floor(x);
    vec3 f = fract(x);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
  float fbm(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < OCTAVES; i++) {
      v += a * noise(p);
      p = p * 2.03 + vec3(1.7, 9.2, 3.1);
      a *= 0.5;
    }
    return v;
  }
`;

/** The figure: a glowing shell that is brightest at its edges and dissolves into mist below. */
function spectreMaterial(octaves: number) {
  return new ShaderMaterial({
    defines: { OCTAVES: octaves },
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime;
      varying vec3 vLocal;
      varying vec3 vNormal;
      varying vec3 vView;
      ${NOISE.replace('OCTAVES', '1')}
      void main() {
        vec3 p = position;
        float h = clamp((p.y + 1.25) / 2.4, 0.0, 1.0);
        float loose = pow(1.0 - h, 1.6);
        // The robe billows and the hem trails behind.
        p += normal * (noise(p * 1.8 + vec3(0.0, -uTime * 0.6, uTime * 0.2)) - 0.5) * 0.22 * loose;
        p.x += sin(uTime * 1.2 + p.y * 2.2) * 0.07 * loose;
        p.z += -0.18 * loose * loose + sin(uTime * 0.9 + p.y * 3.0) * 0.04 * loose;
        vLocal = p;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFade;
      varying vec3 vLocal;
      varying vec3 vNormal;
      varying vec3 vView;
      ${NOISE}
      void main() {
        float h = clamp((vLocal.y + 1.25) / 2.4, 0.0, 1.0);
        float rim = pow(1.0 - abs(dot(normalize(vNormal), vView)), 2.2);
        float mist = fbm(vLocal * 2.4 + vec3(0.0, -uTime * 0.45, uTime * 0.12));
        // Below the waist the figure frays into mist; when it fades it dissolves from the hem up.
        float keep = smoothstep(0.0, 0.35, mist + h * 1.05 - 0.42 - (1.0 - uFade) * 1.1);
        float glow = (0.09 + rim * 0.8) * (0.5 + mist * 1.0) * keep;
        vec3 colour = mix(vec3(0.42, 0.52, 0.68), vec3(0.86, 0.92, 1.0), rim);
        gl_FragColor = vec4(colour, glow * uFade * 0.9);
      }
    `,
  });
}

/** A band of fog: drifting noise, densest at its foot. */
function fogMaterial(octaves: number, seed: number, speed: number, opacity: number) {
  return new ShaderMaterial({
    defines: { OCTAVES: octaves },
    uniforms: { uTime: { value: 0 }, uOpacity: { value: opacity }, uSeed: { value: seed }, uSpeed: { value: speed }, uAspect: { value: 2 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uSeed;
      uniform float uSpeed;
      uniform float uAspect;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        vec3 p = vec3(vUv.x * 2.2 * uAspect + uTime * uSpeed, vUv.y * 2.6, uSeed + uTime * 0.025);
        float n = fbm(p + fbm(p * 0.7) * 1.3);
        float foot = smoothstep(1.0, 0.05, vUv.y) * smoothstep(0.0, 0.08, vUv.y);
        float a = pow(clamp(n * 1.25 - 0.15, 0.0, 1.0), 1.8) * foot * uOpacity;
        gl_FragColor = vec4(vec3(0.62, 0.69, 0.82), a);
      }
    `,
  });
}

/** Night clouds: dark and ragged, lit at their thin edges, drawn over the moon. */
function cloudMaterial(octaves: number) {
  return new ShaderMaterial({
    defines: { OCTAVES: octaves },
    uniforms: { uTime: { value: 0 }, uAspect: { value: 2 }, uMoon: { value: new Vector2(0.7, 0.6) } },
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uAspect;
      uniform vec2 uMoon;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        vec2 q = vec2(vUv.x * uAspect, vUv.y);
        vec3 p = vec3(q.x * 2.4 + uTime * 0.018, q.y * 4.5, 4.0 + uTime * 0.01);
        float n = fbm(p + fbm(p * 0.5 + 2.0) * 1.4);
        float body = smoothstep(0.48, 0.78, n);
        float edge = smoothstep(0.44, 0.6, n) - body;
        float nearMoon = exp(-distance(q, vec2(uMoon.x * uAspect, uMoon.y)) * 3.2);
        float band = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.6, vUv.y);
        vec3 colour = mix(vec3(0.07, 0.085, 0.12), vec3(0.55, 0.62, 0.75), clamp(edge * 1.6 + nearMoon * 0.45, 0.0, 1.0));
        gl_FragColor = vec4(colour, (body * 0.82 + edge * 0.5) * band);
      }
    `,
  });
}

/** Stars that twinkle; sizes in CSS pixels. */
function starMaterial() {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uPixel: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      uniform float uTime;
      uniform float uPixel;
      varying float vBright;
      void main() {
        vBright = (0.55 + 0.45 * sin(uTime * (0.8 + aPhase * 2.0) + aPhase * 40.0)) * (0.35 + aSize * 0.4);
        gl_PointSize = aSize * uPixel;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vBright;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vec3(0.85, 0.9, 1.0), smoothstep(0.5, 0.0, d) * vBright);
      }
    `,
  });
}

/** Wisps of mist that peel off the hem and fade. */
function wispMaterial() {
  return new ShaderMaterial({
    uniforms: { uFade: { value: 1 }, uPixel: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aLife;
      uniform float uPixel;
      varying float vAlpha;
      void main() {
        vAlpha = sin(aLife * 3.14159);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = (30.0 + aLife * 90.0) * uPixel / -mv.z;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(vec3(0.7, 0.78, 0.9), smoothstep(0.5, 0.0, d) * smoothstep(0.5, 0.0, d) * vAlpha * 0.07 * uFade);
      }
    `,
  });
}

/** Bats: unlit silhouettes. Each wing folds at the wrist and beats a little behind the arm. */
function batMaterial() {
  return new ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uFade: { value: 1 } },
    side: DoubleSide,
    transparent: true,
    vertexShader: /* glsl */ `
      attribute float aPhase;
      attribute float aBeat;
      uniform float uTime;
      void main() {
        vec3 p = position;
        float s = abs(p.x);
        if (s > 0.06) {
          float span = (s - 0.06) / 0.94;
          float t = uTime * aBeat + aPhase;
          // Downstroke is quicker than the upstroke; the outer wing lags and folds.
          float beat = sin(t - span * 1.3);
          beat = sign(beat) * pow(abs(beat), 0.75);
          float lift = beat * (0.32 + 0.48 * span);
          float fold = 1.0 - 0.18 * span * max(0.0, -cos(t - span));
          p.x = sign(p.x) * (0.06 + (s - 0.06) * cos(lift) * fold);
          p.y += (s - 0.06) * sin(lift);
          p.z += 0.12 * span * cos(t);
        }
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uFade;
      void main() {
        gl_FragColor = vec4(0.016, 0.018, 0.026, uFade);
      }
    `,
  });
}

// ---------- Geometry ----------

/** A hooded robe: wide ragged hem, narrow waist, shoulders, a pointed hood. Open at the hem. */
function figureGeometry(segments: number) {
  const profile = [
    [0.78, -1.25], [0.7, -0.95], [0.6, -0.6], [0.52, -0.25], [0.5, 0.05], [0.56, 0.3], [0.58, 0.42],
    [0.48, 0.53], [0.37, 0.6], [0.35, 0.72], [0.33, 0.86], [0.27, 0.98], [0.17, 1.07], [0.07, 1.13], [0.001, 1.15],
  ].map(([r, y]) => new Vector2(r, y));
  return new LatheGeometry(profile, segments);
}

/** A soft dark oval for the hollow of the hood. */
function hoodTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(64, 60, 4, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(2,3,5,1)');
  gradient.addColorStop(0.6, 'rgba(2,3,5,0.92)');
  gradient.addColorStop(1, 'rgba(2,3,5,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 128);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

function glowTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.2, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gradient;
  g.fillRect(0, 0, 128, 128);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** The moon: maria, rayed and rimmed craters, darker towards the limb. */
function moonTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const g = canvas.getContext('2d')!;
  const rand = random(7);
  const c = size / 2;
  const R = size / 2 - 4;
  g.beginPath();
  g.arc(c, c, R, 0, TAU);
  g.clip();
  g.fillStyle = '#d9dad3';
  g.fillRect(0, 0, size, size);
  const blob = (x: number, y: number, r: number, colour: string, a: number) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, `rgba(${colour},${a})`);
    gr.addColorStop(0.7, `rgba(${colour},${a * 0.6})`);
    gr.addColorStop(1, `rgba(${colour},0)`);
    g.fillStyle = gr;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  // Maria: large, dark, clustered towards the upper left like the real near side.
  const maria = [
    [0.38, 0.33, 0.16], [0.5, 0.3, 0.12], [0.33, 0.5, 0.14], [0.47, 0.47, 0.11], [0.6, 0.4, 0.09],
    [0.42, 0.65, 0.1], [0.65, 0.58, 0.07], [0.28, 0.38, 0.09], [0.55, 0.2, 0.06],
  ];
  for (const [x, y, r] of maria) {
    for (let k = 0; k < 4; k++) {
      blob((x! + (rand() - 0.5) * 0.05) * size, (y! + (rand() - 0.5) * 0.05) * size, r! * size * (0.7 + rand() * 0.5), '96,102,108', 0.15);
    }
  }
  // Fine mottling.
  for (let i = 0; i < 900; i++) {
    blob(rand() * size, rand() * size, 2 + rand() * 7, rand() < 0.5 ? '120,124,128' : '240,240,235', 0.12);
  }
  // Craters: a dark floor and a bright rim on the sunward side.
  for (let i = 0; i < 45; i++) {
    const a = rand() * TAU;
    const d = Math.sqrt(rand()) * R * 0.92;
    const x = c + Math.cos(a) * d;
    const y = c + Math.sin(a) * d;
    const r = 1.5 + Math.pow(rand(), 4) * 14;
    g.fillStyle = 'rgba(120,122,120,0.2)';
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.strokeStyle = 'rgba(250,250,245,0.22)';
    g.lineWidth = Math.max(1, r * 0.25);
    g.beginPath();
    g.arc(x, y, r, Math.PI * 0.85, Math.PI * 1.85);
    g.stroke();
  }
  // Tycho, with rays.
  g.strokeStyle = 'rgba(245,245,240,0.12)';
  g.lineWidth = 2;
  for (let i = 0; i < 18; i++) {
    const a = rand() * TAU;
    g.beginPath();
    g.moveTo(c * 0.92, c * 1.62);
    g.lineTo(c * 0.92 + Math.cos(a) * R * (0.3 + rand() * 0.6), c * 1.62 + Math.sin(a) * R * (0.3 + rand() * 0.6));
    g.stroke();
  }
  blob(c * 0.92, c * 1.62, 10, '255,255,250', 0.7);
  // Limb darkening and a soft terminator on one side.
  const limb = g.createRadialGradient(c * 0.94, c * 0.92, R * 0.3, c, c, R);
  limb.addColorStop(0, 'rgba(0,0,0,0)');
  limb.addColorStop(0.8, 'rgba(20,24,32,0.12)');
  limb.addColorStop(1, 'rgba(20,24,32,0.5)');
  g.fillStyle = limb;
  g.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** One bat: body, head, ears, and both wings as one piece. Wings span x -1..1, nose towards -z. */
function batGeometry() {
  const wing = new Shape();
  // Leading edge out to the wrist and the long third finger, then the scalloped trailing edge.
  wing.moveTo(0.06, -0.12);
  wing.lineTo(0.42, -0.2);
  wing.lineTo(0.58, -0.17);
  wing.lineTo(1, 0.02);
  wing.quadraticCurveTo(0.86, 0.06, 0.8, 0.2);
  wing.quadraticCurveTo(0.68, 0.14, 0.6, 0.3);
  wing.quadraticCurveTo(0.46, 0.2, 0.34, 0.32);
  wing.quadraticCurveTo(0.2, 0.2, 0.06, 0.24);
  wing.lineTo(0.06, -0.12);
  const right = new ShapeGeometry(wing, 5).rotateX(Math.PI / 2);
  const left = right.clone().scale(-1, 1, 1);
  // Mirroring flips the winding; both sides render, so that is fine.
  const body = new SphereGeometry(0.07, 10, 8).scale(0.85, 0.7, 2.2).translate(0, 0, 0.02);
  const head = new SphereGeometry(0.055, 10, 8).translate(0, 0.01, -0.16);
  const ears = [-1, 1].map((side) => new ConeGeometry(0.022, 0.08, 4).translate(side * 0.028, 0.06, -0.17));
  const parts = [right, left, body, head, ...ears].map((part) => (part.index ? part.toNonIndexed() : part));
  for (const part of parts) {
    part.deleteAttribute('uv');
    part.deleteAttribute('normal');
  }
  return mergeGeometries(parts)!;
}

/** A bare, crooked tree: tapering branches that split until they are twigs. */
function treeGeometry(depth: number, sides: number, seed: number) {
  const rand = random(seed);
  const parts: BufferGeometry[] = [];
  const up = new Vector3(0, 1, 0);
  const grow = (start: Vector3, dir: Vector3, length: number, radius: number, level: number) => {
    const piece = new CylinderGeometry(radius * 0.68, radius, length, sides, 1, true);
    piece.translate(0, length / 2, 0);
    piece.applyQuaternion(new Quaternion().setFromUnitVectors(up, dir));
    piece.translate(start.x, start.y, start.z);
    parts.push(piece);
    if (level === 0) return;
    const end = start.clone().addScaledVector(dir, length);
    const children = level > 4 ? 2 : 2 + (rand() < 0.45 ? 1 : 0);
    for (let i = 0; i < children; i++) {
      const next = dir
        .clone()
        .add(new Vector3((rand() - 0.5) * 1.7, rand() * 0.45 - 0.08, (rand() - 0.5) * 0.5))
        .normalize();
      grow(end, next, length * (0.6 + rand() * 0.22), radius * 0.66, level - 1);
    }
  };
  grow(new Vector3(0, 0, 0), new Vector3(0.22, 1, 0).normalize(), 1.5, 0.15, depth);
  return mergeGeometries(parts)!;
}

/** A forest edge: pines and bare crowns of random heights on a rolling ground, 60 units wide. */
function forestGeometry(seed: number, tall: number) {
  const rand = random(seed);
  const shape = new Shape();
  shape.moveTo(-30, -6);
  let x = -30;
  const ground = (at: number) => 0.25 * Math.sin(at * 0.21 + seed) + 0.15 * Math.sin(at * 0.53);
  shape.lineTo(x, ground(x));
  while (x < 30) {
    const w = 0.35 + rand() * 0.4;
    const h = tall * (0.55 + rand() * 0.6);
    const base = ground(x);
    if (rand() < 0.85) {
      // Pine: a narrow spire with ragged branch tips down both sides.
      const tiers = 9 + Math.floor(rand() * 6);
      const cx = x + w / 2;
      const left: [number, number][] = [];
      const right: [number, number][] = [];
      for (let k = 0; k < tiers; k++) {
        const f = k / tiers;
        const y0 = base + h * f;
        const reach = (w / 2) * Math.pow(1 - f, 0.9);
        left.push([cx - reach * (0.85 + rand() * 0.3), y0 + (h / tiers) * 0.15], [cx - reach * 0.35, y0 + (h / tiers) * 0.7]);
        right.push([cx + reach * 0.35, y0 + (h / tiers) * 0.7], [cx + reach * (0.85 + rand() * 0.3), y0 + (h / tiers) * 0.15]);
      }
      for (const [px, py] of left) shape.lineTo(px, py);
      shape.lineTo(cx, base + h * 1.04);
      for (const [px, py] of right.reverse()) shape.lineTo(px, py);
    } else {
      // A leafless crown: a soft, uneven dome.
      for (let k = 0; k <= 16; k++) {
        const a = Math.PI - (k / 16) * Math.PI;
        const r = (0.85 + rand() * 0.15) * w * 0.7;
        shape.lineTo(x + w / 2 + Math.cos(a) * r, base + h * 0.4 + Math.sin(a) * h * 0.4 * (0.9 + rand() * 0.1));
      }
    }
    x += w * (0.35 + rand() * 0.5);
    shape.lineTo(x, ground(x));
  }
  shape.lineTo(30, -6);
  shape.lineTo(-30, -6);
  return new ShapeGeometry(shape);
}

interface Bat {
  radius: number;
  speed: number;
  phase: number;
  height: number;
  tilt: number;
  size: number;
  wobble: number;
  far: boolean;
  push: Vector3;
}

export function mountHaunt(host: HTMLElement, options: HauntOptions = {}): Haunt {
  let target = 0;
  let mode: HauntMode = 'hero';
  let currentLayout: HauntMode = 'hero';

  const stage = createStage(
    host,
    ({ scene, camera, renderer, lite, still }) => {
      camera.position.set(0, 0, 10);
      const octaves = lite ? 3 : 5;
      const textures: Texture[] = [];
      const keep = <T extends Texture>(t: T) => (textures.push(t), t);
      const glow = keep(glowTexture());

      // ---- Sky: stars, the moon and its halo, clouds drifting over it.
      const sky = new Group();
      const starCount = lite ? 220 : 420;
      const rand = random(3);
      const starGeometry = new BufferGeometry();
      const starPositions = new Float32Array(starCount * 3);
      const starSizes = new Float32Array(starCount);
      const starPhases = new Float32Array(starCount);
      for (let i = 0; i < starCount; i++) {
        starPositions[i * 3] = rand() - 0.5;
        starPositions[i * 3 + 1] = Math.pow(rand(), 0.8) * 0.55 - 0.05;
        starSizes[i] = 0.8 + Math.pow(rand(), 4) * 2.6;
        starPhases[i] = rand();
      }
      starGeometry.setAttribute('position', new BufferAttribute(starPositions, 3));
      starGeometry.setAttribute('aSize', new BufferAttribute(starSizes, 1));
      starGeometry.setAttribute('aPhase', new BufferAttribute(starPhases, 1));
      const stars = new Points(starGeometry, starMaterial());
      stars.frustumCulled = false;

      const moon = new Mesh(
        new PlaneGeometry(1, 1),
        new MeshBasicMaterial({ map: keep(moonTexture()), color: 0xe2e4e6, transparent: true, depthWrite: false, fog: false }),
      );
      moon.material.toneMapped = false;
      const halo = new Sprite(
        new SpriteMaterial({ map: glow, color: 0x8ea3c8, transparent: true, opacity: 0.28, blending: AdditiveBlending, depthWrite: false }),
      );
      const clouds = new Mesh(new PlaneGeometry(1, 1), cloudMaterial(octaves));
      sky.add(stars, halo, moon, clouds);
      scene.add(sky);

      // ---- Land: two forest edges, a bare tree in front, fog between them.
      const land = new Group();
      const farForest = new Mesh(forestGeometry(5, 1.1), new MeshBasicMaterial({ color: 0x141a26, fog: false }));
      const nearForest = new Mesh(forestGeometry(9, 1.9), new MeshBasicMaterial({ color: 0x07090e, fog: false }));
      const tree = new Mesh(treeGeometry(lite ? 5 : 7, lite ? 5 : 7, 11), new MeshBasicMaterial({ color: 0x040508, fog: false }));
      const tree2 = new Mesh(treeGeometry(lite ? 4 : 6, 5, 17), new MeshBasicMaterial({ color: 0x040508, fog: false }));
      for (const mesh of [farForest, nearForest, tree, tree2]) (mesh.material as MeshBasicMaterial).toneMapped = false;
      land.add(farForest, nearForest, tree, tree2);
      scene.add(land);

      const fogBands = (lite
        ? [
            { z: -5, seed: 3, speed: 0.04, opacity: 0.5 },
            { z: -1.5, seed: 9, speed: -0.06, opacity: 0.38 },
          ]
        : [
            { z: -6, seed: 3, speed: 0.03, opacity: 0.45 },
            { z: -3.5, seed: 5, speed: -0.045, opacity: 0.4 },
            { z: -1.2, seed: 9, speed: 0.06, opacity: 0.34 },
            { z: 2.5, seed: 13, speed: -0.08, opacity: 0.22 },
          ]
      ).map((band) => {
        const mesh = new Mesh(new PlaneGeometry(1, 1), fogMaterial(octaves, band.seed, band.speed, band.opacity));
        scene.add(mesh);
        return { ...band, mesh };
      });

      // ---- The figure.
      const figure = new Group();
      const spectre = spectreMaterial(octaves);
      const robe = new Mesh(figureGeometry(lite ? 36 : 64), spectre);
      const hollow = new Mesh(
        new PlaneGeometry(1, 1),
        new MeshBasicMaterial({ map: keep(hoodTexture()), transparent: true, depthWrite: false }),
      );
      hollow.position.set(0, 0.76, 0.3);
      hollow.scale.set(0.46, 0.56, 1);
      hollow.renderOrder = 2;
      const eyeMaterial = new SpriteMaterial({ map: glow, color: 0xbfe0ff, transparent: true, blending: AdditiveBlending, depthWrite: false });
      const eyes = [-1, 1].map((side) => {
        const eye = new Sprite(eyeMaterial);
        eye.position.set(side * 0.075, 0.77, 0.34);
        eye.scale.setScalar(0.07);
        eye.renderOrder = 3;
        return eye;
      });
      const aura = new Sprite(
        new SpriteMaterial({ map: glow, color: 0x9fb4da, transparent: true, opacity: 0.18, blending: AdditiveBlending, depthWrite: false }),
      );
      aura.scale.set(3.2, 4.2, 1);
      aura.position.set(0, 0.1, -0.5);

      // Wisps that peel off the hem.
      const wispCount = lite ? 50 : 110;
      const wispGeometry = new BufferGeometry();
      const wispPositions = new Float32Array(wispCount * 3);
      const wispLife = new Float32Array(wispCount);
      const wispVelocity = new Float32Array(wispCount * 3);
      const wispSpan = new Float32Array(wispCount);
      const spawn = (i: number, life = 0) => {
        const a = Math.random() * TAU;
        const h = Math.random();
        wispPositions[i * 3] = Math.cos(a) * (0.62 - h * 0.15);
        wispPositions[i * 3 + 1] = -1.2 + h * 0.6;
        wispPositions[i * 3 + 2] = Math.sin(a) * (0.62 - h * 0.15);
        wispVelocity[i * 3] = Math.cos(a) * 0.08;
        wispVelocity[i * 3 + 1] = -0.05 - Math.random() * 0.12;
        wispVelocity[i * 3 + 2] = Math.sin(a) * 0.08 - 0.1;
        wispLife[i] = life;
        wispSpan[i] = 2 + Math.random() * 3;
      };
      for (let i = 0; i < wispCount; i++) spawn(i, Math.random());
      wispGeometry.setAttribute('position', new BufferAttribute(wispPositions, 3));
      wispGeometry.setAttribute('aLife', new BufferAttribute(wispLife, 1));
      const wispMat = wispMaterial();
      const wisps = new Points(wispGeometry, wispMat);
      wisps.frustumCulled = false;

      figure.add(aura, robe, wisps, hollow, ...eyes);
      scene.add(figure);

      // ---- The bats: one instanced mesh; the wing beat happens in the shader.
      const count = lite ? 22 : 44;
      const bats: Bat[] = Array.from({ length: count }, (_, i) => {
        const far = i % 5 === 4;
        return {
          radius: far ? 2 + rand() * 2.5 : 1.1 + rand() * 1.6,
          speed: (far ? 0.12 + rand() * 0.15 : 0.32 + rand() * 0.4) * (rand() < 0.35 ? -1 : 1),
          phase: rand() * TAU,
          height: (rand() - 0.4) * 1.2,
          // Loops lean towards the camera, so the wings are seen spread rather than edge-on.
          tilt: 0.45 + rand() * 0.55,
          size: far ? 0.12 + rand() * 0.06 : 0.2 + rand() * 0.14,
          wobble: 1 + rand() * 2,
          far,
          push: new Vector3(),
        };
      });
      const phases = new Float32Array(count);
      const beats = new Float32Array(count);
      bats.forEach((bat, i) => {
        phases[i] = bat.phase * 3;
        beats[i] = (bat.far ? 9 : 13) + rand() * 6;
      });
      const batGeo = batGeometry();
      batGeo.setAttribute('aPhase', new InstancedBufferAttribute(phases, 1));
      batGeo.setAttribute('aBeat', new InstancedBufferAttribute(beats, 1));
      const batShader = batMaterial();
      const swarm = new InstancedMesh(batGeo, batShader, count);
      swarm.frustumCulled = false;
      swarm.renderOrder = 4;
      scene.add(swarm);

      const shaders = [spectre, batShader, clouds.material as ShaderMaterial, stars.material as ShaderMaterial, ...fogBands.map((b) => b.mesh.material as ShaderMaterial)];

      // ---- Layout, worked out per canvas size and mode.
      let visibleWidth = 1;
      let visibleHeight = 1;
      let figureSize = 1;
      let figureY = 0;
      let portrait = false;
      let entrance = still ? 1 : 0;
      let shown = 0;
      let width = 1;
      let height = 1;
      const moonAt = new Vector3();

      /** World position for a point given as a fraction of the half-screen, at depth z. */
      const at = (z: number, fx: number, fy: number) => {
        const k = (camera.position.z - z) / 10;
        return new Vector3((fx * visibleWidth * k) / 2, (fy * visibleHeight * k) / 2, z);
      };
      const depth = (z: number) => (camera.position.z - z) / 10;

      const layout = () => {
        portrait = width / height < 0.85;
        visibleHeight = 2 * Math.tan((camera.fov * Math.PI) / 360) * 10;
        visibleWidth = visibleHeight * (width / height);
        const hero = mode === 'hero';
        const slot = hero && portrait && options.slot?.();
        if (slot) {
          figureSize = ((slot.size / height) * visibleHeight) / FIGURE_HEIGHT;
          figureY = (0.5 - slot.centre / height) * visibleHeight;
        } else {
          figureSize = Math.min(visibleHeight * (hero ? 0.52 : 0.62), visibleWidth * (hero ? 0.3 : 0.46)) / FIGURE_HEIGHT;
          figureY = hero ? 0.05 : -0.05;
        }

        // Stars fill the sky behind everything.
        stars.position.set(0, 0, -18);
        stars.scale.set(visibleWidth * depth(-18) * 1.1, visibleHeight * depth(-18) * 1.6, 1);
        stars.position.y = -visibleHeight * depth(-18) * 0.15;

        // Upright screens: half off the right edge, level with the figure, clear of the name.
        moonAt.copy(
          hero
            ? portrait
              ? at(-8, 0.86, figureY / (visibleHeight / 2) + 0.12)
              : at(-8, 0.56, 0.5)
            : at(-8, 0.5, 0.55),
        );
        const moonSize = Math.min(visibleHeight, visibleWidth * 1.6) * depth(-8) * (hero ? 0.16 : 0.14);
        moon.position.copy(moonAt);
        moon.scale.setScalar(moonSize);
        halo.position.copy(moonAt).setZ(moonAt.z - 0.1);
        halo.scale.setScalar(moonSize * 4);

        const cloudWide = visibleWidth * depth(-7.5) * 1.6;
        const cloudTall = visibleHeight * depth(-7.5) * 0.6;
        clouds.position.set(0, moonAt.y * (depth(-7.5) / depth(-8)), -7.5);
        clouds.scale.set(cloudWide, cloudTall, 1);
        const cloudUniforms = (clouds.material as ShaderMaterial).uniforms;
        cloudUniforms.uAspect!.value = cloudWide / cloudTall;
        cloudUniforms.uMoon!.value.set(
          0.5 + (moonAt.x * (depth(-7.5) / depth(-8))) / cloudWide,
          0.5,
        );

        land.visible = hero;
        const forestAt = (mesh: Mesh, z: number, fy: number, scale: number) => {
          mesh.position.copy(at(z, 0, fy));
          mesh.scale.setScalar((visibleHeight * depth(z) * scale) / 12);
        };
        forestAt(farForest, -5, portrait ? -0.5 : -0.42, 1);
        forestAt(nearForest, -2.6, portrait ? -0.66 : -0.6, 1);
        tree.position.copy(portrait ? at(-1, -1.02, -1.02) : at(-1, -0.8, -1.02));
        tree.scale.setScalar((visibleHeight / 8.3) * (portrait ? 0.55 : 0.68));
        tree2.position.copy(portrait ? at(-0.6, 1.25, -1.04) : at(-0.6, 1.02, -1.04));
        tree2.scale.set(-1, 1, 1).multiplyScalar((visibleHeight / 8.3) * (portrait ? 0.45 : 0.55));

        for (const band of fogBands) {
          const wide = visibleWidth * depth(band.z) * 1.5;
          const tall = visibleHeight * depth(band.z) * (hero ? 0.62 : 0.5);
          band.mesh.position.copy(at(band.z, 0, hero ? -0.38 : -0.5));
          band.mesh.scale.set(wide, tall, 1);
          (band.mesh.material as ShaderMaterial).uniforms.uAspect!.value = wide / tall;
        }

        const pixel = renderer.getPixelRatio();
        (stars.material as ShaderMaterial).uniforms.uPixel!.value = pixel;
        wispMat.uniforms.uPixel!.value = pixel * (height / 900) * figureSize * 10;
      };

      const matrix = new Matrix4();
      const scale = new Vector3();
      const position = new Vector3();
      const ahead = new Vector3();
      const pointerAt = new Vector3();
      const up = new Vector3();
      const away = new Vector3();

      /** Where a bat is on its loop: an ellipse around the figure, tilted, with a flutter. */
      const loop = (bat: Bat, angle: number, time: number, spread: number, out: Vector3) => {
        const size = bat.far ? 1 : figureSize;
        const r = bat.radius * spread * size * (1 + 0.12 * Math.sin(angle * 3 + bat.phase));
        const x = Math.cos(angle) * r;
        const y =
          (Math.sin(angle * 2 + bat.phase) * 0.3 + bat.height) * size +
          (Math.sin(time * 5.3 * bat.wobble + bat.phase) * 0.05 + Math.sin(time * 11.1 + bat.phase * 2) * 0.02) * size;
        const z = Math.sin(angle) * r * 0.75;
        const c = Math.cos(bat.tilt);
        const s = Math.sin(bat.tilt);
        return out.set(x, y * c - z * s, y * s + z * c);
      };

      return {
        resize(w, h) {
          width = w;
          height = h;
          layout();
        },
        update({ pointer, time, delta }) {
          if (mode !== currentLayout) {
            currentLayout = mode;
            layout();
          }
          for (const shader of shaders) shader.uniforms.uTime!.value = time;
          entrance = Math.min(1, entrance + delta / 2.4);
          shown += (target - shown) * (still ? 1 : 1 - Math.exp(-delta * 6));
          const arrive = 1 - Math.pow(1 - entrance, 3);
          const q = smooth(shown);
          const hero = mode === 'hero';

          // Figure: in the hero it drifts up towards the moon and dissolves as the visitor
          // scrolls; in the closing section it rises out of the fog.
          const bob = Math.sin(time * 0.9) * 0.07 * figureSize;
          let y: number;
          let z = 0;
          let fade: number;
          let size = figureSize;
          if (hero) {
            y = figureY + bob - (1 - arrive) * 0.6 + q * visibleHeight * 0.25;
            z = -q * 3;
            size *= 1 - q * 0.2;
            fade = arrive * (1 - smooth((q - 0.15) / 0.5));
          } else {
            y = mix(-visibleHeight * 0.5, figureY, q) + bob;
            fade = arrive * q;
          }
          figure.visible = fade > 0.01;
          figure.position.set(pointer.x * 0.2 * figureSize, y, z);
          figure.scale.setScalar(size);
          figure.rotation.set(-pointer.y * 0.1, pointer.x * 0.45, Math.sin(time * 0.6) * 0.04 - pointer.x * 0.06);
          spectre.uniforms.uFade!.value = fade;
          wispMat.uniforms.uFade!.value = fade;
          (hollow.material as MeshBasicMaterial).opacity = smooth(clamp01((fade - 0.35) / 0.5));
          aura.material.opacity = 0.18 * fade;
          // The eyes: two cold points that flicker and, now and then, go out.
          const lit = (time % 7.3 < 0.18 ? 0.1 : 1) * (0.75 + 0.25 * Math.sin(time * 17) * Math.sin(time * 5.1)) * smooth(clamp01((fade - 0.5) / 0.4));
          eyeMaterial.opacity = lit;

          if (figure.visible && !still) {
            for (let i = 0; i < wispCount; i++) {
              wispLife[i]! += delta / wispSpan[i]!;
              if (wispLife[i]! >= 1) spawn(i);
              wispPositions[i * 3]! += wispVelocity[i * 3]! * delta;
              wispPositions[i * 3 + 1]! += wispVelocity[i * 3 + 1]! * delta;
              wispPositions[i * 3 + 2]! += wispVelocity[i * 3 + 2]! * delta;
            }
            wispGeometry.attributes.position!.needsUpdate = true;
            wispGeometry.attributes.aLife!.needsUpdate = true;
          }

          // Bats: loop around the figure (a few far ones around the moon), scatter outwards and
          // past the camera as the visitor scrolls, and swerve away from the pointer.
          const centreY = figureY + 0.15 * figureSize;
          const burst = hero ? Math.sin(Math.min(q, 1) * Math.PI) : 0;
          const spread = (1 + (1 - arrive) * 2) * (hero ? 1 + burst * 1.8 : mix(2.4, 1, q));
          const toward = burst * 1.6;
          pointerAt.set((pointer.x * visibleWidth) / 2, (pointer.y * visibleHeight) / 2, 0);
          const reach = 1.3 * Math.max(figureSize, 0.6);
          batShader.uniforms.uFade!.value = still ? 1 : arrive;
          bats.forEach((bat, i) => {
            const angle = bat.phase + time * bat.speed;
            const centre = bat.far ? moonAt : position.set(0, centreY, toward);
            const cx = centre.x;
            const cy = centre.y;
            const cz = centre.z;
            loop(bat, angle, time, bat.far ? 1 : spread, position);
            position.x += cx;
            position.y += cy;
            position.z += cz;
            if (!bat.far) {
              away.copy(position).sub(pointerAt);
              const distance = away.length();
              const push = distance < reach ? away.setZ(0).normalize().multiplyScalar((reach - distance) * 1.4) : away.set(0, 0, 0);
              bat.push.lerp(push, 1 - Math.exp(-delta * 4));
              position.add(bat.push);
            }

            loop(bat, angle + 0.03 * Math.sign(bat.speed), time + 0.02, bat.far ? 1 : spread, ahead);
            ahead.x += cx;
            ahead.y += cy;
            ahead.z += cz;
            if (!bat.far) ahead.add(bat.push);
            // Bank into the turn.
            const bank = -Math.sign(bat.speed) * 0.5 + Math.sin(time * 3 + bat.phase) * 0.15;
            up.set(Math.sin(bank), Math.cos(bank) * Math.cos(bat.tilt), Math.cos(bank) * Math.sin(bat.tilt));
            matrix.lookAt(position, ahead, up);
            matrix.setPosition(position);
            const s = bat.size * (bat.far ? 1 : Math.max(figureSize, 0.55)) * (still ? 1 : 0.4 + 0.6 * arrive);
            matrix.scale(scale.set(s, s, s));
            swarm.setMatrixAt(i, matrix);
          });
          swarm.instanceMatrix.needsUpdate = true;

          // Parallax: far layers move less with the pointer.
          sky.position.set(-pointer.x * 0.12, -pointer.y * 0.06, 0);
          land.position.set(-pointer.x * 0.08, 0, 0);
          tree.rotation.z = Math.sin(time * 0.5) * 0.012;
          tree2.rotation.z = Math.sin(time * 0.45 + 1) * 0.01;
          halo.material.opacity = 0.28 + Math.sin(time * 0.3) * 0.03;
          camera.position.z = hero ? 10 - q * 1.2 : 10;
          camera.position.x = pointer.x * 0.12;
          camera.lookAt(0, 0, 0);
        },
      };
    },
    { windowPointer: true, ...options },
  );

  return Object.assign(stage, {
    setProgress(amount: number) {
      target = clamp01(amount);
      stage.invalidate();
    },
    setMode(next: HauntMode) {
      mode = next;
      stage.invalidate();
    },
  });
}
