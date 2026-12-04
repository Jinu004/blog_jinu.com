// Embedded systems: a microcontroller board wired to a distance sensor.
// Moving the pointer towards the sensor fills the LED bar, like a hand in front of it.
import {
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector3,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createStage, type Stage, type StageOptions } from './stage';
import { circle, clamp01, mix, plate, scatter } from './geometry';

const W = 4.6;
const H = 2.3;
const LEDS = 8;

function tracesTexture() {
  const c = document.createElement('canvas');
  c.width = 1536;
  c.height = 768;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0c1826';
  g.fillRect(0, 0, c.width, c.height);
  g.lineJoin = g.lineCap = 'round';
  const route = (points: number[][], color: string, width = 5) => {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x!, y!) : g.moveTo(x!, y!)));
    g.stroke();
  };
  // From the processor's pins out to the header rows, with 45 degree corners.
  for (let i = 0; i < 18; i++) {
    const x = 640 + i * 14;
    const out = 130 + i * 74;
    const lane = 205 - Math.abs(i - 8.5) * 11;
    const dx = out - x;
    const bend = Math.min(Math.abs(dx), 60) * Math.sign(dx);
    for (const flip of [false, true]) {
      const y = (v: number) => (flip ? c.height - v : v);
      route(
        [
          [x, y(290)],
          [x, y(lane + 34)],
          [x + bend, y(lane)],
          [out - bend * 0.4, y(lane)],
          [out, y(lane - 30)],
          [out, y(52)],
        ],
        (i + (flip ? 1 : 0)) % 4 === 0 ? '#36597f' : '#203a57',
      );
    }
  }
  for (let i = 0; i < 7; i++) {
    route([[900, 330 + i * 18], [1010 + i * 8, 330 + i * 18], [1060 + i * 8, 300 + i * 30], [1200, 300 + i * 30]], '#2b4a6c');
    route([[630, 330 + i * 18], [520 - i * 8, 330 + i * 18], [470 - i * 8, 300 + i * 30], [330, 300 + i * 30]], '#2b4a6c');
  }
  g.fillStyle = '#c9a46a';
  for (let i = 0; i < 46; i++) {
    g.beginPath();
    g.arc(330 + ((i * 197) % 900), 130 + ((i * 89) % 510), 5, 0, 7);
    g.fill();
  }
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

export function mountBoard(host: HTMLElement, options: StageOptions = {}): Stage {
  return createStage(
    host,
    ({ scene, camera, lite, still }) => {
      const steel = new MeshStandardMaterial({ color: 0x8d96a5, metalness: 1, roughness: 0.42 });
      const gold = new MeshStandardMaterial({ color: 0xd9b577, metalness: 1, roughness: 0.28 });
      const black = new MeshStandardMaterial({ color: 0x101318, metalness: 0.1, roughness: 0.55 });
      const mask = new MeshStandardMaterial({ color: 0x0c1826, metalness: 0.1, roughness: 0.65 });

      const rig = new Group();
      const bench = new Group();
      rig.add(bench);
      scene.add(rig);
      const add = (geometry: BufferGeometry, material: MeshStandardMaterial, x = 0, y = 0, z = 0, parent = bench) => {
        const mesh = new Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
        return mesh;
      };

      // Board (lies in x/y, components rise towards +z).
      add(new RoundedBoxGeometry(W, H, 0.1, 3, 0.04), mask);
      const top = add(
        new PlaneGeometry(W - 0.12, H - 0.12),
        new MeshStandardMaterial({ map: tracesTexture(), metalness: 0.2, roughness: 0.62 }),
        0, 0, 0.0515,
      );
      top.castShadow = false;

      // Header pins along both long edges.
      for (const side of [1, -1]) {
        add(new RoundedBoxGeometry(W - 0.5, 0.17, 0.16, 2, 0.015), black, 0, side * (H / 2 - 0.15), 0.13);
        bench.add(
          scatter(new RoundedBoxGeometry(0.04, 0.04, 0.46, 1, 0.008), gold, 22, (item, i) => {
            item.position.set(mix(-W / 2 + 0.4, W / 2 - 0.4, i / 21), side * (H / 2 - 0.15), 0.3);
          }),
        );
      }

      // Processor with pins on four sides, radio module, USB port, buttons, crystal, capacitors.
      add(new RoundedBoxGeometry(0.8, 0.8, 0.11, 3, 0.02), black, 0, 0, 0.12);
      add(new CylinderGeometry(0.035, 0.035, 0.004, 20).rotateX(Math.PI / 2), steel, -0.3, 0.3, 0.177);
      bench.add(
        scatter(new RoundedBoxGeometry(0.028, 0.09, 0.02, 1, 0.005), steel, 48, (item, i) => {
          const edge = Math.floor(i / 12);
          const along = mix(-0.34, 0.34, (i % 12) / 11);
          item.rotation.z = (edge * Math.PI) / 2;
          const [x, y] = [along, 0.435];
          const a = (edge * Math.PI) / 2;
          item.position.set(x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a), 0.065);
        }),
      );
      add(new RoundedBoxGeometry(0.82, 0.98, 0.14, 3, 0.025), steel, 1.35, 0, 0.13);
      add(new RoundedBoxGeometry(0.42, 0.56, 0.2, 4, 0.08), steel, -W / 2 + 0.13, 0, 0.15);
      add(new RoundedBoxGeometry(0.03, 0.36, 0.08, 2, 0.015), black, -W / 2 - 0.075, 0, 0.15);
      for (const y of [0.5, -0.5]) {
        add(new RoundedBoxGeometry(0.22, 0.22, 0.09, 2, 0.015), steel, -1.45, y, 0.1);
        add(new CylinderGeometry(0.06, 0.06, 0.07, 24).rotateX(Math.PI / 2), black, -1.45, y, 0.17);
      }
      add(new RoundedBoxGeometry(0.34, 0.14, 0.1, 4, 0.05), steel, -0.75, 0.42, 0.1);
      bench.add(
        scatter(new RoundedBoxGeometry(0.11, 0.055, 0.05, 1, 0.008), gold, 18, (item, i) => {
          item.position.set(-1.1 + (i % 6) * 0.1 - Math.floor(i / 6) * 0.02, -0.3 - Math.floor(i / 6) * 0.11, 0.075);
          if (i >= 12) item.position.set(0.66, -0.4 + (i - 12) * 0.15, 0.075);
        }),
      );

      // LED bar.
      const glow = new Color(0xa6c8ff);
      const leds = Array.from({ length: LEDS }, (_, i) => {
        const material = new MeshStandardMaterial({ color: 0xc9d3e2, emissive: glow, emissiveIntensity: 0, roughness: 0.35 });
        return add(new RoundedBoxGeometry(0.12, 0.07, 0.06, 2, 0.012), material, 0.02 + i * 0.14, 0.62, 0.08).material as MeshStandardMaterial;
      });

      // Distance sensor on its own small board, facing up.
      const sensor = new Group();
      sensor.position.set(0.65, 2.45, 0.1);
      sensor.rotation.z = -0.12;
      bench.add(sensor);
      add(new RoundedBoxGeometry(2.1, 0.92, 0.08, 2, 0.03), mask, 0, 0, 0, sensor);
      for (const x of [-0.58, 0.58]) {
        add(plate(circle(0.37, 48), [circle(0.3, 48)], 0.46, 0.02), steel, x, 0, 0.27, sensor);
        add(new CylinderGeometry(0.31, 0.31, 0.3, 40).rotateX(Math.PI / 2), black, x, 0, 0.19, sensor);
        add(new CylinderGeometry(0.11, 0.15, 0.08, 32).rotateX(Math.PI / 2), steel, x, 0, 0.37, sensor);
      }
      add(new RoundedBoxGeometry(0.26, 0.12, 0.1, 3, 0.04), steel, 0, 0.26, 0.08, sensor);

      // Four jumper wires from the sensor to the header row.
      [0x9aa7ba, 0xb9794f, 0x5d7698, 0xe3e7ee].forEach((hex, i) => {
        const curve = new CatmullRomCurve3([
          new Vector3(0.43 + i * 0.1, 2.02, 0.16),
          new Vector3(0.4 + i * 0.12, 1.85, 0.34),
          new Vector3(0.15 + i * 0.2, 1.5, 0.66 + i * 0.04),
          new Vector3(-0.25 + i * 0.18, 1.14, 0.78),
          new Vector3(-0.28 + i * 0.172, 1.0, 0.44),
        ]);
        const wire = new MeshStandardMaterial({ color: hex, roughness: 0.5, metalness: 0.05 });
        add(new TubeGeometry(curve, 40, 0.036, 8), wire);
        add(new RoundedBoxGeometry(0.1, 0.1, 0.34, 2, 0.012), black, -0.28 + i * 0.172, 1.0, 0.48);
      });

      const key = new DirectionalLight(0xffffff, 2);
      key.position.set(-3, 4, 7);
      key.castShadow = !lite;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.normalBias = 0.02;
      Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 });
      scene.add(key);

      camera.position.set(0, 0, 11);
      bench.position.y = -0.85;
      let level = still ? 0.6 : 0;
      let fit = 1;

      return {
        resize(w, h) {
          const visible = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
          fit = Math.min((visible * (w / h) * 0.8) / 5.5, (visible * 0.86) / 4);
        },
        update({ pointer, hovering, time, delta }) {
          // Nearer the sensor (upper right) = more LEDs. Without a pointer it idles gently.
          const near = clamp01(1.15 - Math.hypot(pointer.x - 0.2, pointer.y - 0.55) * 0.85);
          const want = hovering ? near : 0.4 + Math.sin(time * 0.9) * 0.28;
          if (!still) level += (want - level) * (1 - Math.exp(-delta * 8));
          leds.forEach((led, i) => {
            led.emissiveIntensity = clamp01(level * LEDS - i) * 3.2;
          });
          rig.scale.setScalar(fit);
          rig.rotation.set(-0.72 - pointer.y * 0.14, pointer.x * 0.22, 0.34 + pointer.x * 0.05);
        },
      };
    },
    options,
  );
}
