// Now and then a bat (or a small group) crosses the screen on a curved path.
// Plain SVG and CSS motion paths: no 3D, nothing to download. Off with reduced motion,
// in hidden tabs, and when the browser cannot animate along a path.

const BAT = `<svg viewBox="0 0 64 28" aria-hidden="true">
  <path class="wing wing-left" fill="currentColor" d="M30 10C24 0 12-1 1 4l3 15c3-4 8-4 11-1 1-4 5-6 8-3 1-3 4-4 7-3z"/>
  <path class="wing wing-right" fill="currentColor" d="M34 10c6-10 18-11 29-6l-3 15c-3-4-8-4-11-1-1-4-5-6-8-3-1-3-4-4-7-3z"/>
  <path fill="currentColor" d="M32 6l-2.6-4 .5 4.6C28.6 8 28.2 10 28.4 12.5c.5 4.5 2.2 8 3.6 9.5 1.4-1.5 3.1-5 3.6-9.5.2-2.5-.2-4.5-1.5-5.9l.5-4.6z"/>
</svg>`;

const canAnimate = CSS.supports('offset-path', 'path("M0 0L1 1")') && 'animate' in Element.prototype;
const still = matchMedia('(prefers-reduced-motion: reduce)');

function fly(delay = 0, scale = 1, lift = 0) {
  const w = innerWidth;
  const h = innerHeight;
  const leftToRight = Math.random() < 0.5;
  const startX = leftToRight ? -80 : w + 80;
  const endX = leftToRight ? w + 80 : -80;
  const y0 = h * (0.12 + Math.random() * 0.5) + lift;
  const y1 = y0 + (Math.random() - 0.5) * h * 0.4;
  const dip = (Math.random() - 0.5) * h * 0.5;
  const path = `M${startX} ${y0} C${w * 0.3} ${y0 + dip} ${w * 0.7} ${y1 - dip} ${endX} ${y1}`;

  const bat = document.createElement('div');
  bat.className = 'night-bat';
  bat.innerHTML = BAT;
  bat.style.offsetPath = `path("${path}")`;
  bat.style.width = `${(1.6 + Math.random() * 1.4) * scale}rem`;
  document.body.append(bat);

  const duration = 3200 + Math.random() * 2600;
  const wobble = bat.animate(
    [
      { offsetDistance: '0%', transform: 'rotate(-6deg)' },
      { offsetDistance: '18%', transform: 'rotate(10deg) translateY(-6px)', offset: 0.18 },
      { offsetDistance: '35%', transform: 'rotate(-4deg) translateY(5px)', offset: 0.35 },
      { offsetDistance: '52%', transform: 'rotate(12deg) translateY(-8px)', offset: 0.52 },
      { offsetDistance: '70%', transform: 'rotate(-10deg) translateY(4px)', offset: 0.7 },
      { offsetDistance: '85%', transform: 'rotate(6deg) translateY(-5px)', offset: 0.85 },
      { offsetDistance: '100%', transform: 'rotate(4deg)' },
    ],
    { duration, delay, easing: 'cubic-bezier(.45,.05,.55,.95)', fill: 'both' },
  );
  wobble.finished.then(() => bat.remove(), () => bat.remove());
}

function flock() {
  if (document.hidden || still.matches) return;
  const count = Math.random() < 0.35 ? 3 + Math.floor(Math.random() * 3) : 1;
  for (let i = 0; i < count; i++) fly(i * (120 + Math.random() * 200), i ? 0.75 : 1, (Math.random() - 0.5) * 80);
}

function schedule(first = false) {
  const wait = first ? 2500 + Math.random() * 2000 : 14000 + Math.random() * 16000;
  setTimeout(() => {
    flock();
    schedule();
  }, wait);
}

if (canAnimate) schedule(true);

// ---------- Bats that follow the cursor ----------
// Three bats circle the pointer, each on a looser spring than the last, and scatter
// when the pointer rests or leaves the window. Mouse and trackpad only.

interface Follower {
  el: HTMLElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  stiffness: number;
  radius: number;
  speed: number;
  phase: number;
}

function followCursor() {
  const followers: Follower[] = [0, 1, 2].map((i) => {
    const el = document.createElement('div');
    el.className = 'night-bat cursor-bat';
    el.innerHTML = BAT;
    el.style.width = `${3.2 - i * 0.55}rem`;
    document.body.append(el);
    return {
      el,
      x: -100,
      y: -100,
      vx: 0,
      vy: 0,
      stiffness: 60 - i * 16,
      radius: 38 + i * 22,
      speed: (2.6 - i * 0.5) * (i % 2 ? -1 : 1),
      phase: (i * Math.PI * 2) / 3,
    };
  });

  let mx = -100;
  let my = -100;
  let lastMove = 0;
  let running = false;
  let last = 0;
  let shown = false;

  const show = (on: boolean) => {
    if (on === shown) return;
    shown = on;
    for (const f of followers) f.el.classList.toggle('is-near', on);
  };

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    const resting = now - lastMove > 2500;
    show(!resting);
    let moving = false;
    for (const f of followers) {
      const angle = f.phase + (now / 1000) * f.speed;
      // When the pointer rests, the bats drift outwards and fade.
      const r = f.radius * (resting ? 3 : 1);
      const t = now / 1000;
      // Bats never fly a smooth line: small, quick sideways and vertical jinks.
      const jx = Math.sin(t * 9.1 + f.phase * 3) * 6 + Math.sin(t * 23 + f.phase) * 2;
      const jy = Math.sin(t * 11.7 + f.phase * 5) * 5 + Math.sin(t * 19 + f.phase * 2) * 2;
      const tx = mx + Math.cos(angle) * r + jx;
      const ty = my + Math.sin(angle) * r * 0.6 - 10 + jy;
      f.vx += ((tx - f.x) * f.stiffness - f.vx * 9) * dt;
      f.vy += ((ty - f.y) * f.stiffness - f.vy * 9) * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      const tilt = Math.max(-35, Math.min(35, f.vx * 0.06));
      f.el.style.transform = `translate3d(${f.x.toFixed(1)}px, ${f.y.toFixed(1)}px, 0) translate(-50%, -50%) rotate(${tilt.toFixed(1)}deg)`;
      if (Math.abs(f.vx) + Math.abs(f.vy) > 2) moving = true;
    }
    // Stop drawing once they have faded and settled.
    running = !resting || moving || now - lastMove < 3500;
    if (running) requestAnimationFrame(frame);
  };

  const wake = () => {
    lastMove = performance.now();
    if (running) return;
    running = true;
    last = lastMove;
    requestAnimationFrame(frame);
  };

  addEventListener(
    'pointermove',
    (event) => {
      if (event.pointerType !== 'mouse' || still.matches) return;
      if (!shown && mx < 0) for (const f of followers) Object.assign(f, { x: event.clientX, y: event.clientY });
      mx = event.clientX;
      my = event.clientY;
      wake();
    },
    { passive: true },
  );
  document.documentElement.addEventListener('pointerleave', () => {
    lastMove = 0;
  });
}

if (matchMedia('(hover: hover) and (pointer: fine)').matches) followCursor();
