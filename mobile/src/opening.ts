import './opening.css';
import { Capacitor } from '@capacitor/core';
import { SplashScreen } from '@capacitor/splash-screen';

/** After the animation, how long a slow page may keep the opening screen. Then its own outline shows instead. */
const LONGEST_WAIT = 3_500;

const wait = (ms: number) => new Promise<void>((done) => void window.setTimeout(done, ms));
/** Phones pause animations in a hidden app, so nothing waits for one longer than it can take. */
const finished = (animations: Animation[], longest: number) => Promise.race([Promise.allSettled(animations.map((animation) => animation.finished)), wait(longest)]);

/** The page's own seal, near the top. The big one flies there. */
const pageSeal = () => [...document.querySelectorAll<HTMLImageElement>('#app img[src$="/emblem.png"]')].find((img) => img.getBoundingClientRect().width > 0);
const pageReady = () => Boolean(document.querySelector('#app')?.childElementCount) && !document.querySelector('#app main[aria-busy=true]');

/**
 * Plays the opening screen (index.html, from seal.ts) once, each time the app starts.
 * The app loads underneath meanwhile, so a slow connection doesn't add up on top of it. A tap skips it.
 */
export async function playOpening() {
  const screen = document.getElementById('opening');
  const seal = screen?.querySelector<HTMLElement>('.op-seal');
  if (!screen || !seal) return void SplashScreen.hide();
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let skip = false;
  const skipped = new Promise<void>((done) => screen.addEventListener('pointerdown', () => { skip = true; done(); }, { once: true }));
  try {
    // An iPhone's first picture grows with its screen (LaunchScreen.storyboard); Android's is always the same size.
    const small = Capacitor.getPlatform() === 'ios' ? 0.18 * Math.max(innerWidth, innerHeight) : 184;
    screen.style.setProperty('--start', String(small / seal.offsetWidth));
    // Android says when its own picture is gone (MainActivity.java). Moving earlier would show two eagles.
    const gone = new Promise<void>((done) => window.addEventListener('phonePictureGone', () => done(), { once: true }));
    // Two frames: only then is the same picture really on the screen underneath. An iPhone showed a blank page between.
    await Promise.race([new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))), wait(300)]);
    await SplashScreen.hide();
    if (Capacitor.getPlatform() === 'android') await Promise.race([gone, wait(700)]);
    screen.classList.add('go');
    await Promise.race([finished(screen.getAnimations({ subtree: true }), 2_000), skipped]);

    if (!pageReady() && !skip) {
      if (!calm) screen.classList.add('wait');
      const until = Date.now() + LONGEST_WAIT;
      while (!pageReady() && !skip && Date.now() < until) await wait(60);
    }
    await leave(screen, seal, calm);
  } finally {
    // Whatever happens, it never stays in the way.
    screen.remove();
  }
}

/** The seal flies to its place on the page while the page appears behind it. */
async function leave(screen: HTMLElement, seal: HTMLElement, calm: boolean) {
  const target = calm ? undefined : pageSeal();
  const fade = { duration: 260, easing: 'ease-out', fill: 'forwards' } as const;
  if (!target) return void (await finished([screen.animate({ opacity: 0 }, fade)], 500));
  const from = seal.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  const move = `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${to.width / from.width})`;
  target.style.visibility = 'hidden';
  screen.style.pointerEvents = 'none';
  try {
    await finished([
      seal.animate({ transform: move }, { duration: 480, easing: 'cubic-bezier(0.62, 0, 0.18, 1)', fill: 'forwards' }),
      screen.querySelector('.op-name')!.animate({ opacity: 0 }, { ...fade, duration: 140 }),
      screen.animate({ backgroundColor: 'transparent' }, { ...fade, delay: 60 }),
      screen.animate({ opacity: 0 }, { ...fade, delay: 60, pseudoElement: '::before' }),
    ], 900);
  } finally {
    target.style.visibility = '';
  }
}
