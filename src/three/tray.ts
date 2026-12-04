// Personal experiments: a tray of small parts. Point at one (or tap it) to pick it up.
import {
  CatmullRomCurve3,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  SphereGeometry,
  TubeGeometry,
  Vector2,
  Vector3,
  type BufferGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createStage, type Stage, type StageOptions } from './stage';
import { TAU, bearingRaces, boltHead, circle, gearOutline, plate, polar, scatter } from './geometry';

export function mountTray(host: HTMLElement, options: StageOptions & { onPick?: (name: string) => void } = {}): Stage {
  return createStage(
    host,
    ({ scene, camera, lite, still, renderer }) => {
      const steel = new MeshStandardMaterial({ color: 0xc3cad6, metalness: 1, roughness: 0.26 });
      const brushed = new MeshStandardMaterial({ color: 0x7e8899, metalness: 1, roughness: 0.4 });
      const copper = new MeshStandardMaterial({ color: 0xd08a58, metalness: 1, roughness: 0.28 });
      const brass = new MeshStandardMaterial({ color: 0xd1a15c, metalness: 1, roughness: 0.3 });
      const black = new MeshStandardMaterial({ color: 0x12151b, metalness: 0.15, roughness: 0.5 });
      const blue = new MeshStandardMaterial({ color: 0xa6b8d5, metalness: 0, roughness: 0.5 });
      const well = new MeshStandardMaterial({ color: 0x141922, metalness: 0.3, roughness: 0.7 });
      const lens = new MeshStandardMaterial({
        color: 0xf0b28a, emissive: 0xe08a52, emissiveIntensity: 0.35, roughness: 0.15, transparent: true, opacity: 0.88,
      });

      const part = (...pieces: [BufferGeometry, MeshStandardMaterial, [number, number, number]?][]) => {
        const group = new Group();
        for (const [geometry, material, at] of pieces) {
          const mesh = new Mesh(geometry, material);
          if (at) mesh.position.set(...at);
          mesh.castShadow = mesh.receiveShadow = true;
          group.add(mesh);
        }
        return group;
      };
      const hexagon = (r: number) =>
        polar((a) => r / Math.cos(((a + Math.PI / 6) % (Math.PI / 3)) - Math.PI / 6), 72);
      const rod = (r0: number, r1: number, h: number, n = 32) => new CylinderGeometry(r0, r1, h, n).rotateX(Math.PI / 2);

      // Each part stands along z (towards the viewer).
      const spring = new CatmullRomCurve3(
        Array.from({ length: 121 }, (_, i) => {
          const a = (i / 120) * TAU * 6.5;
          return new Vector3(Math.cos(a) * 0.26, Math.sin(a) * 0.26, (i / 120 - 0.5) * 0.95);
        }),
      );
      const springPart = part([new TubeGeometry(spring, lite ? 180 : 320, 0.04, 10), steel]);
      const bearing = part([bearingRaces(0.48, 0.2, 0.22), steel]);
      bearing.add(
        scatter(new SphereGeometry(0.085, 20, 14), copper, 9, (item, i) => {
          const a = (i / 9) * TAU;
          item.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0);
        }),
      );
      const chip = part(
        [new RoundedBoxGeometry(0.46, 0.92, 0.2, 3, 0.03), black],
        [rod(0.04, 0.04, 0.01), brushed, [-0.13, 0.36, 0.1]],
      );
      chip.add(
        scatter(new RoundedBoxGeometry(0.05, 0.06, 0.3, 1, 0.01), steel, 16, (item, i) => {
          item.position.set(i < 8 ? -0.27 : 0.27, -0.38 + (i % 8) * 0.109, -0.07);
        }),
      );
      const thread = new CatmullRomCurve3(
        Array.from({ length: 141 }, (_, i) => {
          const a = (i / 140) * TAU * 9;
          return new Vector3(Math.cos(a) * 0.135, Math.sin(a) * 0.135, -0.52 + (i / 140) * 0.62);
        }),
      );

      const items: { name: string; group: Group; rest: [number, number, number] }[] = [
        { name: 'Printed gear', group: part([plate(gearOutline(18, 0.4, 0.5), [circle(0.13, 32), ...[0, 1, 2, 3, 4].map((i) => circle(0.07, 20).map((p) => new Vector2(p.x + Math.cos((i / 5) * TAU) * 0.27, p.y + Math.sin((i / 5) * TAU) * 0.27)))], 0.22, 0.015), blue]), rest: [0, 0, 0.2] },
        { name: 'Socket bolt', group: part([boltHead(0.25, 0.24), steel, [0, 0, 0.26]], [rod(0.13, 0.13, 0.72), brushed, [0, 0, -0.2]], [new TubeGeometry(thread, lite ? 200 : 360, 0.026, 6), steel]), rest: [Math.PI / 2.1, 0.5, 0] },
        { name: 'Ball bearing', group: bearing, rest: [0, 0, 0] },
        { name: 'Eight-pin chip', group: chip, rest: [0, 0, 0.5] },
        { name: 'Spring', group: springPart, rest: [Math.PI / 2, 0.7, 0] },
        { name: 'Capacitor', group: part([rod(0.24, 0.24, 0.66, 48), blue], [rod(0.215, 0.215, 0.02, 48), steel, [0, 0, 0.335]], [rod(0.018, 0.018, 0.4, 8), steel, [0.09, 0, -0.5]], [rod(0.018, 0.018, 0.4, 8), steel, [-0.09, 0, -0.5]]), rest: [Math.PI / 2, -0.55, 0] },
        { name: 'Brass insert', group: part([plate(polar((a) => 0.33 + 0.02 * Math.sign(Math.sin(a * 30)), 360), [circle(0.17, 40)], 0.2, 0.01), brass, [0, 0, 0.15]], [plate(circle(0.28, 60), [circle(0.17, 40)], 0.14, 0.01), brass], [plate(polar((a) => 0.33 + 0.02 * Math.sign(Math.sin(a * 30)), 360), [circle(0.17, 40)], 0.2, 0.01), brass, [0, 0, -0.15]]), rest: [0.2, 0.2, 0] },
        { name: 'LED', group: part([rod(0.2, 0.2, 0.34), lens, [0, 0, 0.02]], [new SphereGeometry(0.2, 32, 20), lens, [0, 0, 0.19]], [rod(0.25, 0.25, 0.06), lens, [0, 0, -0.17]], [rod(0.018, 0.018, 0.6, 8), steel, [0.07, 0, -0.48]], [rod(0.018, 0.018, 0.5, 8), steel, [-0.07, 0, -0.43]]), rest: [Math.PI / 2.2, 0.45, 0] },
        { name: 'Lock nut', group: part([plate(hexagon(0.36), [circle(0.2, 40)], 0.28, 0.03), brushed], [plate(circle(0.3, 48), [circle(0.19, 40)], 0.12, 0.02), copper, [0, 0, 0.17]]), rest: [0, 0, 0.3] },
      ];

      const rig = new Group();
      scene.add(rig);
      const cell = 1.5;
      const hits: Mesh[] = [];
      const lift = items.map(() => 0);
      const turn = items.map(() => 0);
      const holders = items.map(({ group, rest }, i) => {
        const holder = new Group();
        group.rotation.set(...rest);
        holder.add(group);
        rig.add(holder);
        const pad = new Mesh(new RoundedBoxGeometry(cell - 0.1, cell - 0.1, 0.12, 3, 0.05), well);
        pad.receiveShadow = true;
        pad.userData.index = i;
        rig.add(pad);
        hits.push(pad);
        return { holder, pad };
      });

      const key = new DirectionalLight(0xffffff, 2.7);
      key.position.set(-3, 4, 7);
      key.castShadow = !lite;
      key.shadow.mapSize.set(1024, 1024);
      key.shadow.normalBias = 0.02;
      Object.assign(key.shadow.camera, { left: -5, right: 5, top: 4, bottom: -4, near: 1, far: 16 });
      scene.add(key);
      camera.position.set(0, 0, 12);

      const ray = new Raycaster();
      const cursor = new Vector2();
      let picked = -1;
      let idle = 0;

      return {
        resize(w, h) {
          const columns = 3;
          const rows = 3;
          holders.forEach(({ holder, pad }, i) => {
            const x = ((i % columns) - (columns - 1) / 2) * cell;
            const y = ((rows - 1) / 2 - Math.floor(i / columns)) * cell;
            holder.position.set(x, y, 0.4);
            pad.position.set(x, y, -0.1);
          });
          const visible = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
          rig.scale.setScalar(Math.min((visible * (w / h) * 0.88) / (columns * cell), (visible * 0.88) / (rows * cell)));
        },
        update({ pointer, hovering, delta }) {
          let next = -1;
          if (hovering) {
            cursor.copy(pointer);
            ray.setFromCamera(cursor, camera);
            const hit = ray.intersectObjects(hits, false)[0];
            next = hit ? (hit.object.userData.index as number) : -1;
            idle = 0;
          } else if (!still) {
            // Nobody pointing: show one part at a time.
            idle += delta;
            next = Math.floor(idle / 2.6 + 2) % items.length;
          }
          if (next !== picked) {
            picked = next;
            renderer.domElement.style.cursor = hovering && picked >= 0 ? 'grab' : '';
            options.onPick?.(picked >= 0 ? items[picked]!.name : '');
          }
          holders.forEach(({ holder }, i) => {
            const active = i === picked ? 1 : 0;
            lift[i] = lift[i]! + (active - lift[i]!) * (1 - Math.exp(-delta * 6));
            turn[i] = active ? turn[i]! + delta * 1.4 : turn[i]! * Math.exp(-delta * 4);
            holder.position.z = 0.4 + lift[i]! * 0.45;
            holder.rotation.set(lift[i]! * 0.5, turn[i]!, 0);
          });
          rig.rotation.set(-0.5 - pointer.y * 0.06, pointer.x * 0.1, 0);
        },
      };
    },
    options,
  );
}
