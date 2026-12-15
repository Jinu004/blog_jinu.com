// Home page choreography: loads the 3D scenes when they are needed and ties them to scroll.
import type { Haunt } from '../three/haunt';
import type { Print } from '../three/print';

const root = document.documentElement;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const hero = document.querySelector<HTMLElement>('[data-hero]');
const sceneHost = document.querySelector<HTMLElement>('[data-scene-host]');
const closingHost = document.querySelector<HTMLElement>('[data-closing-host]');

/** Run once, shortly before an element scrolls into view. */
function whenNear(element: Element, run: () => void, margin = '600px') {
  const observer = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      observer.disconnect();
      run();
    },
    { rootMargin: margin },
  );
  observer.observe(element);
}

// ---------- Hero and closing section (they share one scene) ----------

let haunt: Haunt | undefined;
let atClosing = false;

function heroProgress() {
  if (!hero) return 0;
  const distance = hero.offsetHeight - innerHeight;
  return distance > 0 ? clamp01(-hero.getBoundingClientRect().top / distance) : 0;
}

function onScroll() {
  queued = false;
  if (!root.classList.contains('gl')) return;
  if (hero && !atClosing) {
    const p = heroProgress();
    hero.style.setProperty('--leave', clamp01(p / 0.2).toFixed(3));
    hero.style.setProperty('--headline', clamp01((p - 0.42) / 0.14).toFixed(3));
    hero.classList.toggle('has-left', p > 0.2);
    haunt?.setProgress(clamp01((p - 0.04) / 0.56));
  }
  if (closingHost && atClosing) {
    // The ghost rises out of the fog as the closing section arrives.
    const box = closingHost.getBoundingClientRect();
    haunt?.setProgress(clamp01((innerHeight - box.top) / (Math.min(box.height, innerHeight) * 0.95)));
  }
}

let queued = false;
const queue = () => {
  if (queued) return;
  queued = true;
  requestAnimationFrame(onScroll);
};

/** On phones the ghost sits between the two words and only just overlaps them. */
function heroSlot() {
  const name = document.querySelector<HTMLElement>('.hero-name')!;
  const [first, last] = [...name.children] as HTMLElement[];
  const top = name.offsetTop + first!.offsetTop + first!.offsetHeight;
  const bottom = name.offsetTop + last!.offsetTop;
  const overlap = first!.offsetHeight * 0.2;
  return { centre: (top + bottom) / 2, size: Math.min(bottom - top + overlap * 2, innerHeight * 0.5) };
}

async function startScene() {
  if (!sceneHost || !root.classList.contains('gl')) return;
  try {
    const { mountHaunt } = await import('../three/haunt');
    haunt = mountHaunt(sceneHost, { slot: heroSlot, onFirstFrame: () => sceneHost.classList.add('is-live') });
    onScroll();

    if (closingHost) {
      new IntersectionObserver((entries) => {
        const visible = entries[entries.length - 1]!.isIntersecting;
        if (visible === atClosing) return;
        atClosing = visible;
        haunt!.setMode(visible ? 'closing' : 'hero');
        haunt!.moveTo(visible ? closingHost : sceneHost);
        onScroll();
      }, { rootMargin: '100px' }).observe(closingHost);
    }
  } catch (error) {
    // No usable WebGL: show the still picture and the short layout.
    console.info('3D is off:', error);
    root.classList.remove('gl');
  }
}

addEventListener('scroll', queue, { passive: true });
addEventListener('resize', queue);
onScroll();

// Let the page finish loading first; the name and text are already on screen.
const idle = (run: () => void) =>
  'requestIdleCallback' in window ? requestIdleCallback(run, { timeout: 600 }) : setTimeout(run, 120);
if (document.readyState === 'complete') idle(startScene);
else addEventListener('load', () => idle(startScene), { once: true });

// ---------- Project scenes ----------

for (const host of document.querySelectorAll<HTMLElement>('[data-scene]')) {
  const live = { onFirstFrame: () => host.classList.add('is-live') };
  whenNear(host, async () => {
    try {
      switch (host.dataset.scene) {
        case 'board':
          (await import('../three/board')).mountBoard(host, live);
          break;
        case 'tray': {
          const caption = document.querySelector<HTMLElement>('[data-tray-name]');
          (await import('../three/tray')).mountTray(host, {
            ...live,
            onPick: (name) => caption && (caption.textContent = name),
          });
          break;
        }
        case 'print':
          followScroll(host, (await import('../three/print')).mountPrint(host, live));
          break;
      }
    } catch {
      host.classList.add('is-unavailable');
    }
  });
}

/** The print grows from its first layers to finished while it crosses the screen. */
function followScroll(host: HTMLElement, print: Print) {
  const update = () => {
    const box = host.getBoundingClientRect();
    print.setProgress(0.06 + 0.94 * clamp01((innerHeight * 0.85 - box.top) / (innerHeight * 0.75)));
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    print.setProgress(1);
    return;
  }
  addEventListener('scroll', () => requestAnimationFrame(update), { passive: true });
  update();
}

// ---------- Section reveals ----------

const reveal = new IntersectionObserver(
  (entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('is-in');
      reveal.unobserve(entry.target);
    }
  },
  { rootMargin: '0px 0px -12% 0px' },
);
root.classList.toggle('touch', matchMedia('(hover: none)').matches);
document.querySelectorAll('[data-reveal], [data-watch]').forEach((element) => reveal.observe(element));
