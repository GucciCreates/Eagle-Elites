/**
 * Runs `run` every `ms` while the page is on screen. Hidden (another app, a
 * locked phone, a background tab) it stops, saving battery and requests;
 * back on screen it runs once at once, then keeps time again. The caller
 * makes the first call itself. Returns the clean-up for an effect.
 */
export function everyWhileVisible(run: () => void, ms: number): () => void {
  let timer: number | undefined;
  const start = () => {
    if (timer === undefined) timer = window.setInterval(run, ms);
  };
  const stop = () => {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
  };
  const changed = () => {
    if (document.visibilityState === 'hidden') stop();
    else {
      run();
      start();
    }
  };
  if (document.visibilityState !== 'hidden') start();
  document.addEventListener('visibilitychange', changed);
  return () => {
    stop();
    document.removeEventListener('visibilitychange', changed);
  };
}
