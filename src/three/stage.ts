// Small shared runtime for every 3D scene on the site.
// - renders only while its canvas is on screen and the tab is visible
// - caps the pixel ratio, and lowers it further if frames get slow
// - draws a single still frame when the visitor prefers reduced motion
import {
  ACESFilmicToneMapping,
  BackSide,
  BoxGeometry,
  DirectionalLight,
  Color,
  Mesh,
  MeshBasicMaterial,
  PCFShadowMap,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector2,
  WebGLRenderer,
  type Material,
  type Object3D,
  type Texture,
} from 'three';

export interface FrameInput {
  /** Smoothed pointer, -1..1 on both axes (0,0 = centre). */
  pointer: Vector2;
  /** True while a mouse/finger is over the canvas. */
  hovering: boolean;
  time: number;
  delta: number;
}

export interface StageContext {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  /** Touch or small screen: use fewer segments and no shadows. */
  lite: boolean;
  still: boolean;
}

export interface StageContent {
  update(input: FrameInput): void;
  resize?(width: number, height: number): void;
}

export interface Stage {
  canvas: HTMLCanvasElement;
  /** Move the same canvas (and GPU resources) into another element. */
  moveTo(host: HTMLElement): void;
  invalidate(): void;
  dispose(): void;
}

export interface StageOptions {
  /** Follow the pointer across the whole window instead of only over the canvas. */
  windowPointer?: boolean;
  onFirstFrame?: () => void;
}

export const prefersStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const isLite = () => matchMedia('(pointer: coarse), (max-width: 760px)').matches;

/** Photo-studio lighting: a dark room with a few softboxes, baked for reflections. */
function studioEnvironment(renderer: WebGLRenderer): Texture {
  const room = new Scene();
  const walls = new Mesh(
    new BoxGeometry(20, 20, 20),
    new MeshBasicMaterial({ color: 0x0b0e14, side: BackSide }),
  );
  room.add(walls);

  const softbox = (w: number, h: number, pos: [number, number, number], hex: number, power: number) => {
    const color = new Color(hex).multiplyScalar(power);
    const panel = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color }));
    panel.position.set(...pos);
    panel.lookAt(0, 0, 0);
    room.add(panel);
  };
  softbox(9, 3, [0, 9, 2], 0xffffff, 7);
  softbox(2, 9, [-9, 1, 3], 0xc5d4ee, 6);
  softbox(1.2, 10, [9, 0, 1], 0xffffff, 5);
  softbox(6, 1.2, [2, -8, 5], 0x8fa5c9, 2);
  softbox(3, 3, [3, 3, 9.5], 0xdfe7f5, 1.6);

  const pmrem = new PMREMGenerator(renderer);
  const texture = pmrem.fromScene(room, 0.025).texture;
  pmrem.dispose();
  disposeTree(room);
  return texture;
}

export function disposeTree(root: Object3D) {
  root.traverse((node) => {
    const mesh = node as Mesh;
    mesh.geometry?.dispose();
    const materials = ([] as Material[]).concat(mesh.material ?? []);
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value && (value as Texture).isTexture) (value as Texture).dispose();
      }
      material.dispose();
    }
  });
}

export function createStage(
  initialHost: HTMLElement,
  build: (context: StageContext) => StageContent,
  options: StageOptions = {},
): Stage {
  const still = prefersStill();
  const lite = isLite();
  let host = initialHost;

  // Throws when WebGL is unavailable; callers keep the static picture in that case.
  const renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  // Reading shader errors back makes the browser wait for the compiler.
  renderer.debug.checkShaderErrors = import.meta.env.DEV;
  renderer.shadowMap.enabled = !lite;
  renderer.shadowMap.type = PCFShadowMap;

  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  host.append(canvas);

  const scene = new Scene();
  scene.environment = studioEnvironment(renderer);
  const camera = new PerspectiveCamera(28, 1, 0.1, 60);
  // Warm side fill, low and to the right: ties the metal to the site's copper.
  const warm = new DirectionalLight(0xd9976a, 0.8);
  warm.position.set(5, -2.5, 4);
  scene.add(warm);

  const content = build({ renderer, scene, camera, lite, still });

  const maxRatio = lite ? 1.5 : 1.75;
  let ratio = Math.min(devicePixelRatio || 1, maxRatio);
  let frame = 0;
  let onScreen = false;
  let last = 0;
  let time = 0;
  let first = true;
  let slow = 0;
  let ready = false;
  let gone = false;

  const target = new Vector2();
  const input: FrameInput = { pointer: new Vector2(), hovering: false, time: 0, delta: 0 };

  const resize = () => {
    const width = host.clientWidth;
    const height = host.clientHeight;
    if (!width || !height) return;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    content.resize?.(width, height);
    camera.updateProjectionMatrix();
    if (!frame) draw(0);
  };

  const draw = (delta: number) => {
    if (!ready) return;
    input.delta = delta;
    input.time = time;
    input.pointer.lerp(target, 1 - Math.exp(-delta * 5));
    content.update(input);
    renderer.render(scene, camera);
    if (first && host.clientWidth) {
      first = false;
      options.onFirstFrame?.();
    }
  };

  const loop = (now: number) => {
    frame = requestAnimationFrame(loop);
    const raw = (now - last) / 1000;
    last = now;
    const delta = Math.min(raw, 0.05);
    time += delta;
    draw(delta);

    // Adaptive resolution: if frames stay slow, draw fewer pixels.
    slow = raw > 0.024 && raw < 0.5 ? slow + 1 : Math.max(0, slow - 1);
    if (slow > 45 && ratio > 0.8) {
      slow = 0;
      ratio = Math.max(0.8, ratio * 0.8);
      resize();
    }
  };

  const sync = () => {
    const run = onScreen && !document.hidden && !still;
    if (run && !frame) {
      last = performance.now();
      frame = requestAnimationFrame(loop);
    } else if (!run && frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  };

  const onPointer = (event: PointerEvent) => {
    const box = options.windowPointer
      ? { left: 0, top: 0, width: innerWidth, height: innerHeight }
      : canvas.getBoundingClientRect();
    target.set(
      ((event.clientX - box.left) / box.width) * 2 - 1,
      -(((event.clientY - box.top) / box.height) * 2 - 1),
    );
    input.hovering = true;
  };
  const onLeave = () => {
    target.set(0, 0);
    input.hovering = false;
  };

  const pointerSource: EventTarget = options.windowPointer ? window : canvas;
  pointerSource.addEventListener('pointermove', onPointer as EventListener, { passive: true });
  pointerSource.addEventListener('pointerdown', onPointer as EventListener, { passive: true });
  (options.windowPointer ? document.documentElement : canvas).addEventListener('pointerleave', onLeave);

  const visibility = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1]!.isIntersecting;
    sync();
  });
  visibility.observe(canvas);
  const sizes = new ResizeObserver(resize);
  sizes.observe(host);
  document.addEventListener('visibilitychange', sync);
  resize();

  // Compile shaders in the background, then start drawing.
  void renderer.compileAsync(scene, camera).finally(() => {
    if (gone) return;
    ready = true;
    if (!frame) draw(0);
  });

  return {
    canvas,
    moveTo(next) {
      if (next === host) return;
      sizes.unobserve(host);
      host = next;
      host.append(canvas);
      sizes.observe(host);
      resize();
    },
    invalidate() {
      if (!frame) draw(0);
    },
    dispose() {
      gone = true;
      cancelAnimationFrame(frame);
      visibility.disconnect();
      sizes.disconnect();
      document.removeEventListener('visibilitychange', sync);
      pointerSource.removeEventListener('pointermove', onPointer as EventListener);
      pointerSource.removeEventListener('pointerdown', onPointer as EventListener);
      disposeTree(scene);
      scene.environment?.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
