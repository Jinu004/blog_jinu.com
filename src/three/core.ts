// The hero object: a precision motor that comes apart into its layers.
// Axis is z; +z is the front (bezel), -z the back (finned housing).
import {
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  RingGeometry,
  SRGBColorSpace,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createStage, type Stage, type StageContext, type StageOptions } from './stage';
import {
  TAU,
  bearingRaces,
  boltCircle,
  boltHead,
  circle,
  clamp01,
  mix,
  plate,
  polar,
  scatter,
  smooth,
} from './geometry';

export type PartName = 'bezel' | 'rotor' | 'coils' | 'board' | 'housing';

export interface Core extends Stage {
  /** 0 = assembled, 1 = fully apart. */
  setExplode(amount: number): void;
  /** Called every frame with each part's position in canvas pixels. */
  onAnchors(callback: (points: Record<PartName, { x: number; y: number }>) => void): void;
}

/** [assembled z, exploded z] for each layer. */
const LAYERS = {
  bezel: [0.44, 2.85],
  rotor: [0.26, 1.6],
  coils: [-0.04, 0.3],
  bearing: [-0.2, -0.62],
  board: [-0.4, -1.45],
  housing: [-0.62, -2.75],
} as const;

/** Annular controller board: colour and metalness drawn on two canvases. */
function boardTextures(size: number) {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d')!;
    g.translate(size / 2, size / 2);
    g.scale(size / 2, size / 2);
    g.lineCap = 'round';
    return { c, g };
  };
  const color = make();
  const metal = make();
  color.g.fillStyle = '#0d1a2c';
  color.g.fillRect(-1, -1, 2, 2);
  metal.g.fillStyle = '#002800';
  metal.g.fillRect(-1, -1, 2, 2);

  const both = (draw: (g: CanvasRenderingContext2D) => void, tint: string) => {
    color.g.strokeStyle = color.g.fillStyle = tint;
    draw(color.g);
    // metalness lives in blue, roughness in green
    metal.g.strokeStyle = metal.g.fillStyle = '#0055ff';
    draw(metal.g);
  };

  // Traces: leave an inner pad, run out, follow an arc, run out to an outer pad.
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * TAU;
    const turn = ((i % 5) - 2) * 0.05;
    const bend = 0.46 + (i % 5) * 0.045;
    const end = i % 3 === 0 ? 0.93 : 0.82 - (i % 4) * 0.03;
    both((g) => {
      g.lineWidth = 0.007;
      g.beginPath();
      g.moveTo(Math.cos(a) * 0.34, Math.sin(a) * 0.34);
      g.lineTo(Math.cos(a) * bend, Math.sin(a) * bend);
      g.arc(0, 0, bend, a, a + turn, turn < 0);
      g.lineTo(Math.cos(a + turn) * end, Math.sin(a + turn) * end);
      g.stroke();
      g.beginPath();
      g.arc(Math.cos(a + turn) * end, Math.sin(a + turn) * end, 0.014, 0, TAU);
      g.fill();
    }, i % 3 === 0 ? '#c9a46a' : '#3a5c86');
  }
  both((g) => {
    for (const r of [0.31, 0.965]) {
      g.lineWidth = 0.018;
      g.beginPath();
      g.arc(0, 0, r, 0, TAU);
      g.stroke();
    }
  }, '#c9a46a');

  const map = new CanvasTexture(color.c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const metalness = new CanvasTexture(metal.c);
  metalness.anisotropy = 8;
  return { map, metalness };
}

function buildMotor(lite: boolean) {
  const steel = new MeshStandardMaterial({ color: 0xc3cad6, metalness: 1, roughness: 0.24 });
  const brushed = new MeshStandardMaterial({ color: 0x7e8899, metalness: 1, roughness: 0.38 });
  const dark = new MeshStandardMaterial({ color: 0x2a313d, metalness: 0.9, roughness: 0.42 });
  const matte = new MeshStandardMaterial({ color: 0x1d232d, metalness: 0.65, roughness: 0.55 });
  const copper = new MeshStandardMaterial({ color: 0xd08a58, metalness: 1, roughness: 0.28 });
  const black = new MeshStandardMaterial({ color: 0x0d0f13, metalness: 0.2, roughness: 0.5 });
  const gold = new MeshStandardMaterial({ color: 0xd9b577, metalness: 1, roughness: 0.3 });

  const solid = (geometry: ConstructorParameters<typeof Mesh>[0], material: MeshStandardMaterial) => {
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  };
  const steps = lite ? 144 : 288;

  // Front bezel: scalloped ring with eight socket bolts and a thin bright inner lip.
  const bezel = new Group();
  const scallop = polar((a) => 1.52 - 0.075 * Math.pow(Math.max(0, Math.cos(a * 8)), 6), steps);
  bezel.add(solid(plate(scallop, [circle(1.13, 96)], 0.17, 0.028), brushed));
  bezel.add(solid(plate(circle(1.16, 96), [circle(1.09, 96)], 0.22, 0.012), steel));
  bezel.add(
    scatter(boltHead(0.072, 0.08), steel, 8, (item, i) => {
      const a = ((i + 0.5) / 8) * TAU;
      item.position.set(Math.cos(a) * 1.33, Math.sin(a) * 1.33, 0.11);
      item.rotation.z = i;
    }),
  );

  // Rotor: seven swept spokes between a hub and a rim, magnets behind the rim.
  const rotor = new Group();
  const spokes = 7;
  const windows = Array.from({ length: spokes }, (_, i) => {
    const start = (i / spokes) * TAU;
    const points: Vector2[] = [];
    const rows = 10;
    const half = (r: number) => (0.05 + 0.02 * Math.abs(r - 0.6)) / r;
    const sweep = (r: number) => (r - 0.36) * 0.85;
    for (let k = 0; k <= rows; k++) {
      const r = mix(0.38, 0.9, k / rows);
      const a = start + sweep(r) + half(r);
      points.push(new Vector2(Math.cos(a) * r, Math.sin(a) * r));
    }
    const a0 = start + sweep(0.9) + half(0.9);
    const a1 = start + TAU / spokes + sweep(0.9) - half(0.9);
    for (let k = 1; k < 8; k++) {
      const a = mix(a0, a1, k / 8);
      points.push(new Vector2(Math.cos(a) * 0.9, Math.sin(a) * 0.9));
    }
    for (let k = rows; k >= 0; k--) {
      const r = mix(0.38, 0.9, k / rows);
      const a = start + TAU / spokes + sweep(r) - half(r);
      points.push(new Vector2(Math.cos(a) * r, Math.sin(a) * r));
    }
    return points;
  });
  rotor.add(solid(plate(circle(1.04, 96), [...windows, circle(0.13, 32)], 0.13, 0.022), steel));
  rotor.add(solid(plate(circle(0.31, 48), [circle(0.13, 32)], 0.26, 0.02), brushed));
  rotor.add(
    scatter(new RoundedBoxGeometry(0.07, 0.17, 0.2, 2, 0.012), dark, 28, (item, i) => {
      const a = (i / 28) * TAU;
      item.position.set(Math.cos(a) * 0.985, Math.sin(a) * 0.985, -0.15);
      item.rotation.z = a;
    }),
  );
  rotor.add(
    scatter(boltHead(0.032, 0.04), dark, 6, (item, i) => {
      const a = (i / 6) * TAU;
      item.position.set(Math.cos(a) * 0.225, Math.sin(a) * 0.225, 0.14);
    }),
  );
  const shaft = solid(new CylinderGeometry(0.115, 0.115, 1.5, 32), steel);
  shaft.rotation.x = Math.PI / 2;
  shaft.position.z = -0.1;
  rotor.add(shaft);

  // Stator: laminated ring with twelve teeth, each wound with copper.
  const coils = new Group();
  const teeth = 12;
  const bore: Vector2[] = [];
  for (let i = 0; i < teeth; i++) {
    const at = (a: number, r: number) => bore.push(new Vector2(Math.cos(a) * r, Math.sin(a) * r));
    const c = (i / teeth) * TAU;
    const pitch = TAU / teeth;
    at(c - pitch * 0.42, 0.56);
    at(c - pitch * 0.2, 0.555);
    at(c, 0.55);
    at(c + pitch * 0.2, 0.555);
    at(c + pitch * 0.42, 0.56);
    at(c + pitch * 0.4, 0.62);
    at(c + pitch * 0.2, 0.68);
    at(c + pitch * 0.12, 1.16);
    at(c + pitch * 0.3, 1.2);
    at(c + pitch * 0.5, 1.21);
    at(c + pitch * 0.7, 1.2);
    at(c + pitch * 0.88, 1.16);
    at(c + pitch * 0.8, 0.68);
    at(c + pitch * 0.6, 0.62);
  }
  const sheets = lite ? 5 : 9;
  coils.add(
    scatter(plate(circle(1.42, 96), [bore], 0.34 / sheets - 0.006, 0.004), brushed, sheets, (item, i) => {
      item.position.z = mix(-0.17, 0.17, (i + 0.5) / sheets);
    }),
  );
  const turns = lite ? 7 : 11;
  const loop = new CatmullRomCurve3(
    [
      [0.095, 0.2],
      [0.06, 0.25],
      [-0.06, 0.25],
      [-0.095, 0.2],
      [-0.095, -0.2],
      [-0.06, -0.25],
      [0.06, -0.25],
      [0.095, -0.2],
    ].map(([y, z]) => new Vector3(0, y, z)),
    true,
    'catmullrom',
    0.25,
  );
  const wire = new TubeGeometry(loop, lite ? 24 : 40, 0.0205, lite ? 5 : 8, true);
  coils.add(
    scatter(wire, copper, teeth * turns, (item, i) => {
      const a = (Math.floor(i / turns) / teeth) * TAU;
      const r = mix(0.72, 1.13, (i % turns) / (turns - 1));
      const fat = 1 + 0.28 * clamp01((r - 0.72) / 0.41);
      item.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
      item.rotation.z = a;
      item.scale.set(1, fat, 1);
    }),
  );

  // Bearing.
  const bearing = new Group();
  bearing.add(solid(bearingRaces(0.44, 0.13, 0.15), steel));
  bearing.add(
    scatter(new SphereGeometry(0.058, 20, 14), steel, 11, (item, i) => {
      const a = (i / 11) * TAU;
      item.position.set(Math.cos(a) * 0.285, Math.sin(a) * 0.285, 0);
    }),
  );

  // Controller board.
  const board = new Group();
  const { map, metalness } = boardTextures(lite ? 768 : 1536);
  board.add(solid(plate(circle(1.36, 96), [circle(0.32, 48)], 0.05, 0.006), black));
  const face = new Mesh(
    new RingGeometry(0.325, 1.35, 96),
    new MeshStandardMaterial({ map, metalnessMap: metalness, roughnessMap: metalness, metalness: 1, roughness: 1 }),
  );
  face.position.z = 0.0265;
  face.receiveShadow = true;
  board.add(face);
  const chip = (angle: number, r: number, w: number, h: number, pins: number) => {
    const group = new Group();
    group.position.set(Math.cos(angle) * r, Math.sin(angle) * r, 0.03);
    group.rotation.z = angle;
    const body = solid(new RoundedBoxGeometry(w, h, 0.07, 2, 0.01), black);
    body.position.z = 0.045;
    group.add(body);
    group.add(
      scatter(new RoundedBoxGeometry(0.05, 0.016, 0.012, 1, 0.003), steel, pins * 2, (item, i) => {
        const side = i < pins ? 1 : -1;
        item.position.set(side * (w / 2 + 0.018), mix(-h / 2 + 0.03, h / 2 - 0.03, (i % pins) / (pins - 1)), 0.012);
      }),
    );
    board.add(group);
  };
  chip(0.5, 0.88, 0.34, 0.34, 9);
  chip(1.75, 0.92, 0.2, 0.3, 6);
  chip(2.9, 0.86, 0.24, 0.24, 7);
  chip(4.0, 0.95, 0.18, 0.26, 5);
  chip(5.3, 0.88, 0.22, 0.4, 9);
  board.add(
    scatter(new CylinderGeometry(0.07, 0.07, 0.15, 24).rotateX(Math.PI / 2), brushed, 6, (item, i) => {
      const a = 2.25 + (i % 3) * 0.17 + (i > 2 ? 2.3 : 0);
      item.position.set(Math.cos(a) * 1.16, Math.sin(a) * 1.16, 0.1);
    }),
  );
  board.add(
    scatter(new RoundedBoxGeometry(0.05, 0.026, 0.024, 1, 0.004), gold, 42, (item, i) => {
      const a = (i / 42) * TAU + (i % 2) * 0.05;
      const r = 0.52 + (i % 3) * 0.07;
      item.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.04);
      item.rotation.z = a + (i % 2) * (Math.PI / 2);
    }),
  );

  // Housing: cup with cooling fins.
  const housing = new Group();
  const fins = 44;
  const finned = polar((a) => {
    const f = (a / TAU) * fins;
    return f - Math.floor(f) < 0.46 ? 1.52 : 1.41;
  }, fins * (lite ? 8 : 13));
  housing.add(solid(plate(finned, [circle(1.39, 96)], 0.5, 0.008), matte));
  const floor = solid(plate(circle(1.42, 96), [circle(0.22, 40), ...boltCircle(6, 0.92, 0.16)], 0.07, 0.01), dark);
  floor.position.z = -0.215;
  housing.add(floor);
  for (const z of [-0.27, 0.27]) {
    const lip = solid(plate(circle(1.53, 128), [circle(1.38, 96)], 0.045, 0.008), brushed);
    lip.position.z = z;
    housing.add(lip);
  }

  return { bezel, rotor, coils, bearing, board, housing };
}

export interface CoreOptions extends StageOptions {
  /** Upright screens: where the assembled motor goes, in canvas pixels. */
  slot?: () => { centre: number; size: number };
}

export function mountCore(host: HTMLElement, options: CoreOptions = {}): Core {
  let explodeTarget = 0;
  let anchors: Parameters<Core['onAnchors']>[0] | undefined;

  const stage = createStage(
    host,
    ({ scene, camera, lite, still }: StageContext) => {
      const parts = buildMotor(lite);
      const rig = new Group();
      const motor = new Group();
      motor.add(...Object.values(parts));
      rig.add(motor);
      scene.add(rig);

      const key = new DirectionalLight(0xffffff, 2.4);
      key.position.set(-3.5, 5, 6);
      key.castShadow = !lite;
      key.shadow.mapSize.set(1536, 1536);
      key.shadow.bias = -0.0004;
      key.shadow.normalBias = 0.02;
      Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 });
      const rim = new DirectionalLight(0xa6b8d5, 2.2);
      rim.position.set(5, -1.5, -3);
      const fill = new DirectionalLight(0xc9d6ee, 1.5);
      fill.position.set(-6, 0.5, 2.5);
      scene.add(key, rim, fill);

      camera.position.set(0, 0, 10);

      const anchorNames: PartName[] = ['bezel', 'rotor', 'coils', 'board', 'housing'];
      const anchorRadius = { bezel: 1.5, rotor: 1.04, coils: 1.42, board: 1.36, housing: 1.5 };
      const anchorNodes = anchorNames.map((name) => {
        const node = new Object3D();
        parts[name].add(node);
        return node;
      });
      const point = new Vector3();
      const points = {} as Record<PartName, { x: number; y: number }>;

      let width = 1;
      let height = 1;
      let portrait = false;
      let closedSize = 1;
      let openSize = 1;
      let visibleWide = 1;
      let closedY = 0.22;
      let entrance = still ? 1 : 0;
      let explode = 0;

      return {
        resize(w, h) {
          width = w;
          height = h;
          portrait = w / h < 0.85;
          const visibleHeight = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
          const visibleWidth = visibleHeight * (w / h);
          visibleWide = visibleWidth;
          closedSize = portrait
            ? Math.min((visibleWidth * 0.74) / 3.05, visibleHeight / 8.2)
            : Math.min(visibleHeight * 0.6, visibleWidth * 0.78, (Math.max(260, innerWidth * 0.35) / h) * visibleHeight) / 3.05;
          openSize = portrait
            ? closedSize * 0.64
            : Math.min((visibleHeight * 0.46) / 3.05, visibleWidth / 9.9);
          closedY = portrait ? 0.64 : 0.22;
          const slot = portrait && options.slot?.();
          if (slot) {
            // Seen at an angle, the 3.05 wide motor takes up about 3.27 units.
            closedSize = ((slot.size / h) * visibleHeight) / 3.27;
            closedY = (0.5 - slot.centre / h) * visibleHeight;
          }
        },
        update({ pointer, time, delta }) {
          entrance = Math.min(1, entrance + delta / 2.4);
          explode += (explodeTarget - explode) * (still ? 1 : 1 - Math.exp(-delta * 7));
          const arrive = 1 - Math.pow(1 - entrance, 4);
          const apart = Math.max(smooth(explode), (1 - arrive) * 0.85);
          const open = smooth(explode);

          for (const name of Object.keys(LAYERS) as (keyof typeof LAYERS)[]) {
            const [closed, wide] = LAYERS[name];
            parts[name].position.z = mix(closed, wide, apart);
          }
          parts.rotor.rotation.z = -time * 0.35;
          parts.bezel.rotation.z = (1 - arrive) * 1.2 + apart * 0.35;
          parts.housing.rotation.z = -(1 - arrive) * 0.9;

          // Assembled: three-quarter view. Apart: the axis swings across the screen
          // (or upright on phones) so every layer can be seen.
          const drift = Math.sin(time * 0.4) * 0.05 * (1 - open);
          motor.rotation.set(
            portrait ? mix(0.34, -1.02, open) : mix(0.36, 0.2, open),
            portrait ? mix(-0.55, -0.07, open) : mix(-0.62, -1.02, open),
            portrait ? 0 : mix(0.06, 0.0, open),
          );
          rig.rotation.set(-pointer.y * 0.13 + drift, pointer.x * 0.2 + (1 - arrive) * -1.1, 0);
          rig.scale.setScalar(mix(0.82, 1, arrive) * mix(closedSize, openSize, open));
          // Make room for the headline below (landscape) or the labels beside (portrait).
          rig.position.set(portrait ? -0.165 * visibleWide * open : 0, mix(closedY, portrait ? -0.35 : 0.28, open), 0);

          if (anchors) {
            scene.updateMatrixWorld();
            anchorNames.forEach((name, i) => {
              // Outermost point of the ring towards the label: up, or right on phones.
              const node = anchorNodes[i]!;
              const r = anchorRadius[name];
              const spin = parts[name].rotation.z;
              const a = (portrait ? 0 : Math.PI / 2) - spin;
              node.position.set(Math.cos(a) * r, Math.sin(a) * r, 0);
              node.updateWorldMatrix(true, false);
              point.setFromMatrixPosition(node.matrixWorld).project(camera);
              points[name] = { x: ((point.x + 1) / 2) * width, y: ((1 - point.y) / 2) * height };
            });
            anchors(points);
          }
        },
      };
    },
    { windowPointer: true, ...options },
  );

  return Object.assign(stage, {
    setExplode(amount: number) {
      explodeTarget = clamp01(amount);
      stage.invalidate();
    },
    onAnchors(callback: Parameters<Core['onAnchors']>[0]) {
      anchors = callback;
    },
  });
}
