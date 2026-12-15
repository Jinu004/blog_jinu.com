// Now and then a bat (or a small group) crosses the screen on a curved path.
// Plain SVG and CSS motion paths: no 3D, nothing to download. Off with reduced motion,
// in hidden tabs, and when the browser cannot animate along a path.

const BAT = `<svg viewBox="0 0 64 28" aria-hidden="true">
  <path class="wing wing-left" fill="currentColor" d="M30 12C24 3 14 1 2 4c5 2 7 5 7 8 3-2 6-1 8 2 2-3 6-3 8 0 1-2 3-2 5-2z"/>
  <path class="wing wing-right" fill="currentColor" d="M34 12c6-9 16-11 28-8-5 2-7 5-7 8-3-2-6-1-8 2-2-3-6-3-8 0-1-2-3-2-5-2z"/>
  <path fill="currentColor" d="M32 7l-2.4-3.4.6 4.2C29 9 28.6 11 28.8 13c.6 4 2 7 3.2 8 1.2-1 2.6-4 3.2-8 .2-2-.2-4-1.4-5.2l.6-4.2z"/>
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
      { offsetDistance: '35%', transform: 'rotate(8deg)', offset: 0.35 },
      { offsetDistance: '70%', transform: 'rotate(-10deg)', offset: 0.7 },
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
