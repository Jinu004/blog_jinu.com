// 3D printing: a hub gear grows layer by layer as the visitor scrolls, nozzle included.
import {
  CylinderGeometry,
  DirectionalLight,
  GridHelper,
  Group,
  Mesh,
  MeshStandardMaterial,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createStage, type Stage, type StageOptions } from './stage';
import { TAU, boltCircle, circle, clamp01, gearOutline, mix, plate, polar } from './geometry';

const LAYER = 0.04;

/** The part is a stack of constant profiles, so a half-printed section is just a shorter one. */
const SECTIONS = [
  { height: 0.3, reach: 1.42 },
  { height: 0.72, reach: 1.12 },
  { height: 0.62, reach: 0.5 },
];
const TOTAL = SECTIONS.reduce((sum, s) => sum + s.height, 0);

export interface Print extends Stage {
  setProgress(amount: number): void;
}

export function mountPrint(host: HTMLElement, options: StageOptions = {}): Print {
  let progress = 0.35;

  const stage = createStage(
    host,
    ({ scene, camera, lite, still }) => {
      const filament = new MeshStandardMaterial({ color: 0xa6b8d5, roughness: 0.5, metalness: 0 });
      // Layer lines: tilt the surface normal up and down with height.
      filament.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', '#include <common>\nvarying float vPrintY;')
          .replace('#include <project_vertex>', '#include <project_vertex>\nvPrintY = (modelMatrix * vec4(transformed, 1.0)).y;');
        shader.uniforms.uBase = base;
        shader.uniforms.uLayer = layerSize;
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vPrintY;\nuniform float uBase;\nuniform float uLayer;')
          .replace(
            '#include <normal_fragment_maps>',
            `#include <normal_fragment_maps>
            float ridge = fract((vPrintY - uBase) / uLayer) * 2.0 - 1.0;
            normal = normalize(normal + (viewMatrix * vec4(0.0, ridge * 0.5, 0.0, 0.0)).xyz);`,
          );
      };
      const base = { value: 0 };
      const layerSize = { value: LAYER };

      const steel = new MeshStandardMaterial({ color: 0xaeb6c3, metalness: 1, roughness: 0.32 });
      const brass = new MeshStandardMaterial({ color: 0xd1a15c, metalness: 1, roughness: 0.28 });
      const dark = new MeshStandardMaterial({ color: 0x1b2029, metalness: 0.5, roughness: 0.5 });

      const rig = new Group();
      scene.add(rig);
      const add = (geometry: BufferGeometry, material: MeshStandardMaterial, y = 0, parent: Group = rig) => {
        const mesh = new Mesh(geometry, material);
        mesh.position.y = y;
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
        return mesh;
      };

      // Bed.
      add(new RoundedBoxGeometry(4.3, 0.1, 4.3, 3, 0.04), dark, -0.056);
      const grid = new GridHelper(4, 20, 0x46536a, 0x2b3444);
      grid.position.y = -0.003;
      rig.add(grid);

      // Profiles are drawn in x/y; stand them up so they grow along y.
      const upright = (g: BufferGeometry, height: number) => g.translate(0, 0, height / 2).rotateX(-Math.PI / 2);
      const bore = polar((a) => (Math.abs(((a / TAU) * 6) % 1 - 0.5) < 0.22 ? 0.2 : 0.25), 120);
      const parts = [
        plate(circle(1.42, 120), [...boltCircle(6, 1.24, 0.085), bore], SECTIONS[0]!.height, 0),
        plate(gearOutline(24, 0.95, 1.14), [...boltCircle(6, 0.66, 0.19, 0.5), bore], SECTIONS[1]!.height, 0),
        plate(circle(0.5, 80), [bore], SECTIONS[2]!.height, 0),
      ].map((g, i) => add(upright(g, SECTIONS[i]!.height), filament));

      // Print head.
      const head = new Group();
      rig.add(head);
      add(new CylinderGeometry(0.13, 0.026, 0.17, 24), brass, 0.085, head);
      add(new RoundedBoxGeometry(0.46, 0.22, 0.36, 2, 0.02), steel, 0.28, head);
      for (let i = 0; i < 6; i++) add(new CylinderGeometry(0.2, 0.2, 0.035, 32), steel, 0.48 + i * 0.08, head);
      add(new CylinderGeometry(0.09, 0.09, 0.6, 20), steel, 0.66, head);
      add(new RoundedBoxGeometry(0.62, 0.36, 0.52, 3, 0.04), dark, 1.14, head);

      const key = new DirectionalLight(0xffffff, 2.8);
      key.position.set(-4, 6, 3.5);
      key.castShadow = !lite;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.normalBias = 0.02;
      Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 16 });
      scene.add(key);

      camera.position.set(0, 4.6, 9.6);
      camera.lookAt(0, 0.75, 0);
      let shown = progress;
      let angle = 0.6;

      return {
        resize(w, h) {
          camera.zoom = Math.min(1, (w / h) / 1.12) * 0.96;
        },
        update({ pointer, time, delta }) {
          shown += (progress - shown) * (still ? 1 : 1 - Math.exp(-delta * 4));
          // Whole layers only, the way a printer works.
          const height = Math.max(LAYER, Math.round((shown * TOTAL) / LAYER) * LAYER);
          let floor = 0;
          let reach = SECTIONS[0]!.reach;
          SECTIONS.forEach((section, i) => {
            const printed = clamp01((height - floor) / section.height);
            parts[i]!.visible = printed > 0.001;
            parts[i]!.scale.y = Math.max(printed, 0.001);
            parts[i]!.position.y = floor;
            if (printed > 0.001) reach = section.reach;
            floor += section.height;
          });
          base.value = 0;

          angle += delta * 1.5;
          const r = mix(0.36, reach - 0.06, 0.5 + 0.5 * Math.sin(time * 0.7));
          const finished = clamp01((shown - 0.97) / 0.03);
          head.position.set(Math.cos(angle) * r, height + 0.012 + finished * 0.5, Math.sin(angle) * r);
          rig.rotation.y = 0.5 + pointer.x * 0.5;
          rig.rotation.x = -pointer.y * 0.08;
        },
      };
    },
    options,
  );

  return Object.assign(stage, {
    setProgress(amount: number) {
      progress = clamp01(amount);
      stage.invalidate();
    },
  });
}
