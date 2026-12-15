// The opening scene: a sheet ghost under the moon, bats circling it, fog and a dead tree.
// Everything is drawn in code: no model or image downloads.
// The same canvas moves to the closing section, where the ghost rises out of the fog again.
import {
  AdditiveBlending,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  InstancedMesh,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector2,
  Vector3,
  type BufferGeometry,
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
  /** Upright screens: where the ghost goes, in canvas pixels. */
  slot?: () => { centre: number; size: number };
}

const BG = 0x080a0f;
const GHOST_HEIGHT = 2.25;

/** Small seeded random generator, so the tree and the fog look the same on every visit. */
function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

const softDot = (g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, alpha: number) => {
  const gradient = g.createRadialGradient(x, y, 0, x, y, r);
  gradient.addColorStop(0, `rgba(${color},${alpha})`);
  gradient.addColorStop(1, `rgba(${color},0)`);
  g.fillStyle = gradient;
  g.fillRect(x - r, y - r, r * 2, r * 2);
};

const glowTexture = () =>
  drawTexture(128, 128, (g) => {
    const gradient = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(0.22, 'rgba(255,255,255,0.4)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gradient;
    g.fillRect(0, 0, 128, 128);
  });

const moonTexture = () =>
  drawTexture(256, 256, (g) => {
    const rand = random(7);
    g.beginPath();
    g.arc(128, 128, 122, 0, TAU);
    g.clip();
    const face = g.createRadialGradient(104, 100, 10, 128, 128, 128);
    face.addColorStop(0, '#f7f4ea');
    face.addColorStop(1, '#bfc6c4');
    g.fillStyle = face;
    g.fillRect(0, 0, 256, 256);
    // Maria and craters.
    for (let i = 0; i < 18; i++) {
      const a = rand() * TAU;
      const d = Math.sqrt(rand()) * 96;
      softDot(g, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 8 + rand() * 30, '96,104,118', 0.18 + rand() * 0.16);
    }
  });

/** Wisps of fog on a strip that tiles left to right. */
function fogTexture(seed: number) {
  const texture = drawTexture(512, 128, (g) => {
    const rand = random(seed);
    for (let i = 0; i < 70; i++) {
      const x = rand() * 512;
      const y = 64 + (rand() - 0.5) * 36;
      const r = 18 + rand() * 34;
      const a = 0.05 + rand() * 0.09;
      for (const shift of [-512, 0, 512]) softDot(g, x + shift, y, r, '255,255,255', a);
    }
  });
  texture.wrapS = RepeatWrapping;
  return texture;
}

/** A sheet ghost: a lathed dome that flares into a loose hem. Origin at its middle. */
function ghostGeometry(segments: number) {
  const profile: Vector2[] = [];
  const rows = 16;
  for (let k = 0; k <= rows; k++) {
    const y = mix(-1.25, 0.15, k / rows);
    profile.push(new Vector2(0.57 + 0.23 * Math.pow((0.15 - y) / 1.4, 1.6), y));
  }
  for (let k = 1; k <= 14; k++) {
    const a = (k / 14) * (Math.PI / 2);
    profile.push(new Vector2(Math.max(0.001, 0.57 * Math.cos(a)), 0.15 + 0.25 + 0.57 * Math.sin(a) - 0.25));
  }
  const geometry = new LatheGeometry(profile, segments);
  geometry.translate(0, 0.42, 0);
  return geometry;
}

/** One bat wing, root at the origin, reaching out along +x, leading edge forward (-z). */
function wingGeometry() {
  const wing = new Shape();
  wing.moveTo(0, 0.05);
  wing.quadraticCurveTo(0.35, 0.24, 0.62, 0.17);
  wing.lineTo(1, 0.03);
  wing.quadraticCurveTo(0.87, -0.01, 0.8, -0.15);
  wing.quadraticCurveTo(0.67, -0.06, 0.55, -0.21);
  wing.quadraticCurveTo(0.41, -0.1, 0.28, -0.23);
  wing.quadraticCurveTo(0.14, -0.1, 0, -0.13);
  wing.lineTo(0, 0.05);
  return new ShapeGeometry(wing, 6).rotateX(-Math.PI / 2);
}

function batBodyGeometry() {
  const body = new SphereGeometry(0.1, 10, 8).scale(0.75, 0.7, 1.5);
  const ears = [-1, 1].map((side) => new ConeGeometry(0.028, 0.09, 4).translate(side * 0.04, 0.09, -0.1));
  return mergeGeometries([body, ...ears])!;
}

/** A bare, crooked tree: tapering branches that split until they are twigs. */
function treeGeometry(depth: number, sides: number) {
  const rand = random(11);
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

function hillGeometry() {
  const hill = new Shape();
  hill.moveTo(-14, -8);
  hill.lineTo(-14, 0.1);
  for (let x = -14; x <= 14; x += 0.5) {
    hill.lineTo(x, 0.22 * Math.sin(x * 0.45) + 0.12 * Math.sin(x * 1.3 + 1) + (Math.abs(x) > 6 ? 0.3 : 0));
  }
  hill.lineTo(14, -8);
  return new ShapeGeometry(hill);
}

interface Bat {
  radius: number;
  speed: number;
  phase: number;
  height: number;
  tilt: number;
  size: number;
  flap: number;
  push: Vector3;
}

export function mountHaunt(host: HTMLElement, options: HauntOptions = {}): Haunt {
  let target = 0;
  let mode: HauntMode = 'hero';
  let currentLayout: HauntMode = 'hero';

  const stage = createStage(
    host,
    ({ scene, camera, lite, still }) => {
      scene.fog = new Fog(BG, 11, 24);
      camera.position.set(0, 0, 10);
      const textures: Texture[] = [];
      const keep = <T extends Texture>(t: T) => (textures.push(t), t);
      const glow = keep(glowTexture());

      // Light: moonlight from behind for rims, a dim sky, the shared warm fill from the stage.
      const moonlight = new DirectionalLight(0xb9c8e6, 3);
      moonlight.position.set(3, 4, -6);
      scene.add(moonlight, new HemisphereLight(0x3a4663, 0x07080b, 0.9));

      // Far: the moon and its halo.
      const sky = new Group();
      const moon = new Mesh(
        new PlaneGeometry(1, 1),
        new MeshBasicMaterial({ map: keep(moonTexture()), color: 0xc9cdd2, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false }),
      );
      const halo = new Sprite(
        new SpriteMaterial({ map: glow, color: 0x9fb2d6, transparent: true, opacity: 0.32, blending: AdditiveBlending, depthWrite: false, fog: false }),
      );
      sky.add(halo, moon);
      scene.add(sky);

      // Middle: hills, the tree, bands of fog.
      const land = new Group();
      const ground = new MeshBasicMaterial({ color: BG, fog: false });
      ground.toneMapped = false;
      const hills = new Mesh(hillGeometry(), ground);
      const tree = new Mesh(
        treeGeometry(lite ? 5 : 6, lite ? 5 : 7),
        new MeshStandardMaterial({ color: 0x07090d, roughness: 0.9, metalness: 0 }),
      );
      land.add(hills, tree);
      scene.add(land);

      const fogBands = [
        { z: -3.5, seed: 3, speed: 0.006, opacity: 0.32 },
        { z: -1.5, seed: 5, speed: -0.009, opacity: 0.26 },
        { z: 0.6, seed: 9, speed: 0.012, opacity: 0.2 },
        { z: 2.4, seed: 13, speed: -0.016, opacity: 0.16 },
      ].map((band) => {
        const map = keep(fogTexture(band.seed));
        const mesh = new Mesh(
          new PlaneGeometry(1, 1),
          new MeshBasicMaterial({ map, color: 0x8496b8, transparent: true, opacity: band.opacity, blending: AdditiveBlending, depthWrite: false, fog: false }),
        );
        scene.add(mesh);
        return { ...band, mesh, map };
      });

      // The ghost.
      const ghost = new Group();
      const sheetGeometry = ghostGeometry(lite ? 28 : 44);
      const rest = Float32Array.from(sheetGeometry.attributes.position!.array as Float32Array);
      const sheetMaterial = new MeshStandardMaterial({
        color: 0xeef2fa,
        roughness: 0.55,
        metalness: 0,
        emissive: 0x7f93b8,
        emissiveIntensity: 0.38,
        transparent: true,
        opacity: 0.93,
        side: DoubleSide,
        envMapIntensity: 0.45,
      });
      const sheet = new Mesh(sheetGeometry, sheetMaterial);
      const faceMaterial = new MeshBasicMaterial({ color: 0x050608, transparent: true });
      const face = new Group();
      const eyeGeometry = new SphereGeometry(1, 16, 12);
      const eyes = [-1, 1].map((side) => {
        const eye = new Mesh(eyeGeometry, faceMaterial);
        // On the surface of the dome (centre y 0.57, radius 0.57), not inside it.
        eye.position.set(side * 0.17, 0.62, 0.548);
        eye.scale.set(0.07, 0.11, 0.04);
        return eye;
      });
      const mouth = new Mesh(eyeGeometry, faceMaterial);
      mouth.position.set(0, 0.4, 0.578);
      mouth.scale.set(0.055, 0.075, 0.03);
      face.add(...eyes, mouth);
      const aura = new Sprite(
        new SpriteMaterial({ map: glow, color: 0xb9c9e6, transparent: true, opacity: 0.3, blending: AdditiveBlending, depthWrite: false }),
      );
      aura.scale.setScalar(3.6);
      aura.position.z = -0.4;
      ghost.add(aura, sheet, face);
      scene.add(ghost);

      // The bats.
      const count = lite ? 16 : 30;
      const batMaterial = new MeshStandardMaterial({ color: 0x07080b, roughness: 0.9, metalness: 0, envMapIntensity: 0.15, side: DoubleSide });
      const bodies = new InstancedMesh(batBodyGeometry(), batMaterial, count);
      const wing = wingGeometry();
      const rights = new InstancedMesh(wing, batMaterial, count);
      const lefts = new InstancedMesh(wing, batMaterial, count);
      for (const mesh of [bodies, rights, lefts]) mesh.frustumCulled = false;
      scene.add(bodies, rights, lefts);
      const rand = random(21);
      const bats: Bat[] = Array.from({ length: count }, () => ({
        radius: 1.15 + rand() * 1.5,
        speed: (0.35 + rand() * 0.35) * (rand() < 0.3 ? -1 : 1),
        phase: rand() * TAU,
        height: (rand() - 0.4) * 1.1,
        tilt: (rand() - 0.5) * 0.7,
        size: 0.3 + rand() * 0.16,
        flap: 13 + rand() * 7,
        push: new Vector3(),
      }));

      // Layout, worked out per canvas size and mode.
      let visibleWidth = 1;
      let visibleHeight = 1;
      let ghostSize = 1;
      let ghostY = 0;
      let portrait = false;
      let entrance = still ? 1 : 0;
      let shown = 0;
      let width = 1;
      let height = 1;

      /** World position for a point given as a fraction of the half-screen, at depth z. */
      const at = (z: number, fx: number, fy: number) => {
        const k = (camera.position.z - z) / 10;
        return new Vector3((fx * visibleWidth * k) / 2, (fy * visibleHeight * k) / 2, z);
      };

      const layout = () => {
        portrait = width / height < 0.85;
        visibleHeight = 2 * Math.tan((camera.fov * Math.PI) / 360) * 10;
        visibleWidth = visibleHeight * (width / height);
        const hero = mode === 'hero';
        const slot = hero && portrait && options.slot?.();
        if (slot) {
          ghostSize = ((slot.size / height) * visibleHeight) / GHOST_HEIGHT;
          ghostY = (0.5 - slot.centre / height) * visibleHeight;
        } else {
          ghostSize = Math.min(visibleHeight * (hero ? 0.48 : 0.58), visibleWidth * (hero ? 0.3 : 0.46)) / GHOST_HEIGHT;
          ghostY = hero ? 0.05 : -0.05;
        }

        // Upright screens: half off the right edge, level with the ghost, clear of the name.
        const moonAt = hero
          ? portrait
            ? at(-6, 0.86, ghostY / (visibleHeight / 2) + 0.12)
            : at(-6, 0.56, 0.5)
          : at(-6, 0.5, 0.55);
        const moonSize = Math.min(visibleHeight, visibleWidth * 1.6) * (hero ? 0.2 : 0.17);
        moon.position.copy(moonAt);
        moon.scale.setScalar(moonSize);
        halo.position.copy(moonAt).setZ(moonAt.z - 0.1);
        halo.scale.setScalar(moonSize * 3.4);

        land.visible = hero;
        hills.position.copy(at(-2, 0, portrait ? -0.72 : -0.66));
        hills.scale.set(portrait ? 0.6 : 1, 1, 1);
        tree.position.copy(portrait ? at(-1.2, -0.98, -0.8) : at(-1.2, -0.8, -0.78));
        tree.scale.setScalar((visibleHeight / 8.3) * (portrait ? 0.5 : 0.62));

        for (const band of fogBands) {
          band.mesh.position.copy(at(band.z, 0, hero ? (portrait ? -0.68 : -0.62) : -0.55));
          band.mesh.scale.set(visibleWidth * 2.4, visibleHeight * 0.55, 1);
        }
      };

      const matrix = new Matrix4();
      const wingMatrix = new Matrix4();
      const hinge = new Matrix4();
      const mirror = new Matrix4().makeScale(-1, 1, 1);
      const scale = new Vector3();
      const position = new Vector3();
      const ahead = new Vector3();
      const pointerAt = new Vector3();
      const up = new Vector3(0, 1, 0);

      const orbit = (bat: Bat, angle: number, spread: number, out: Vector3) => {
        const r = bat.radius * spread * ghostSize;
        const x = Math.cos(angle) * r;
        const y = Math.sin(angle * 2 + bat.phase) * 0.32 * ghostSize + bat.height * ghostSize;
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
          entrance = Math.min(1, entrance + delta / 2.2);
          shown += (target - shown) * (still ? 1 : 1 - Math.exp(-delta * 6));
          const arrive = 1 - Math.pow(1 - entrance, 3);
          const q = smooth(shown);
          const hero = mode === 'hero';

          // Ghost: in the hero it floats off towards the moon as the visitor scrolls;
          // in the closing section it rises out of the fog.
          const bob = Math.sin(time * 1.1) * 0.08 * ghostSize;
          let y: number;
          let z: number;
          let fade: number;
          let size = ghostSize;
          if (hero) {
            y = ghostY + bob - (1 - arrive) * 1.2 + q * visibleHeight * 0.3;
            z = -q * 4;
            size *= 1 - q * 0.25;
            fade = arrive * (1 - smooth((q - 0.22) / 0.45));
          } else {
            y = mix(-visibleHeight * 0.55, ghostY, q) + bob;
            z = 0;
            fade = arrive * q;
          }
          ghost.visible = fade > 0.01;
          ghost.position.set(pointer.x * 0.25 * ghostSize, y, z);
          ghost.scale.setScalar(size);
          ghost.rotation.set(-pointer.y * 0.12, pointer.x * 0.35, -pointer.x * 0.1 + Math.sin(time * 0.7) * 0.05);
          sheetMaterial.opacity = 0.93 * fade;
          faceMaterial.opacity = fade;
          aura.material.opacity = 0.3 * fade;
          face.position.set(pointer.x * 0.05, pointer.y * 0.03, 0);
          const blink = time % 4.3 < 0.12 ? 0.12 : 1;
          for (const eye of eyes) eye.scale.y = 0.11 * blink;

          // The sheet billows: more towards the hem, and the hem flutters.
          if (ghost.visible) {
            const positions = sheetGeometry.attributes.position!;
            const out = positions.array as Float32Array;
            for (let i = 0; i < out.length; i += 3) {
              const bx = rest[i]!;
              const by = rest[i + 1]!;
              const bz = rest[i + 2]!;
              const depth = clamp01((0.55 - by) / 1.4);
              if (depth === 0) {
                out[i] = bx;
                out[i + 1] = by;
                out[i + 2] = bz;
                continue;
              }
              const angle = Math.atan2(bz, bx);
              const r = Math.hypot(bx, bz) || 1;
              const wave = (Math.sin(angle * 5 + time * 2.2 + by * 1.5) * 0.05 + Math.sin(angle * 9 - time * 3) * 0.022) * depth;
              out[i] = bx + (bx / r) * wave + Math.sin(time * 1.4 + by * 1.8) * 0.08 * depth * depth;
              out[i + 1] = by + Math.sin(angle * 7 + time * 2.6) * 0.07 * depth * depth * depth;
              out[i + 2] = bz + (bz / r) * wave;
            }
            positions.needsUpdate = true;
            sheetGeometry.computeVertexNormals();
          }

          // Bats circle the ghost, burst outwards (and past the camera) as the visitor
          // scrolls, and dodge the pointer.
          const centreY = hero ? ghostY + 0.15 * ghostSize : ghostY + 0.2 * ghostSize;
          const burst = hero ? Math.sin(Math.min(q, 1) * Math.PI) : 0;
          const spread = (1 + (1 - arrive) * 2) * (hero ? 1 + burst * 1.8 : mix(2.4, 1, q));
          const toward = burst * 1.6;
          pointerAt.set((pointer.x * visibleWidth) / 2, (pointer.y * visibleHeight) / 2, 0);
          const reach = 1.3 * Math.max(ghostSize, 0.6);
          bats.forEach((bat, i) => {
            const angle = bat.phase + time * bat.speed;
            orbit(bat, angle, spread, position);
            position.y += centreY;
            position.z += toward;
            const away = position.clone().sub(pointerAt);
            const distance = away.length();
            const push = distance < reach ? away.setZ(0).normalize().multiplyScalar((reach - distance) * 1.4) : away.set(0, 0, 0);
            bat.push.lerp(push, 1 - Math.exp(-delta * 4));
            position.add(bat.push);

            orbit(bat, angle + 0.02 * Math.sign(bat.speed), spread, ahead);
            ahead.y += centreY;
            ahead.z += toward;
            ahead.add(bat.push);
            matrix.lookAt(position, ahead, up);
            matrix.setPosition(position);
            const s = bat.size * Math.max(ghostSize, 0.55) * (still ? 1 : arrive);
            matrix.scale(scale.set(s, s, s));
            bodies.setMatrixAt(i, matrix);
            hinge.makeRotationZ(Math.sin(time * bat.flap + bat.phase) * 0.95);
            rights.setMatrixAt(i, wingMatrix.multiplyMatrices(matrix, hinge));
            lefts.setMatrixAt(i, wingMatrix.multiplyMatrices(matrix, mirror).multiply(hinge));
          });
          bodies.instanceMatrix.needsUpdate = true;
          rights.instanceMatrix.needsUpdate = true;
          lefts.instanceMatrix.needsUpdate = true;

          // Fog drifts; far layers move less with the pointer.
          for (const band of fogBands) band.map.offset.x += band.speed * delta * 6;
          sky.position.set(-pointer.x * 0.15, -pointer.y * 0.08, 0);
          land.position.set(-pointer.x * 0.08, 0, 0);
          tree.rotation.z = Math.sin(time * 0.5) * 0.012;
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
