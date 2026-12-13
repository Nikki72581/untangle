/* Untangle as an installable app (same approach as Sandfall's pwa.js).
 *
 * 1. Registers the service worker (public/sw.js), which caches the game so it
 *    loads offline. Service workers only run over https or on localhost, and
 *    we skip them in `npm run dev` so they never cache development files.
 * 2. Shows the Install App button when the game can be installed:
 *    - Chrome, Edge and Android fire `beforeinstallprompt`; we keep it and
 *      show the browser's own install dialog when the button is tapped.
 *    - iPhone and iPad have no install prompt, so the button opens short
 *      "Add to Home Screen" instructions instead.
 * 3. Hides it all when the game is already running as an installed app.
 */
interface InstallPrompt extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<unknown>;
}

export function setupPwa() {
  const secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  if ('serviceWorker' in navigator && secure && import.meta.env.PROD) {
    addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* the game still works without it */ });
    });
  }

  const installBtn = document.getElementById('installBtn') as HTMLButtonElement;
  const sheet = document.getElementById('installSheet') as HTMLElement;
  const nav = navigator as Navigator & { standalone?: boolean };
  const installed = matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
  if (installed) {
    document.documentElement.classList.add('installed');
    return;
  }

  const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // iPadOS reports as a Mac
  let deferred: InstallPrompt | null = null;

  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // we'll show it from our own button instead
    deferred = e as InstallPrompt;
    installBtn.hidden = false;
  });
  addEventListener('appinstalled', () => {
    deferred = null;
    installBtn.hidden = true;
  });
  if (isIOS && secure) installBtn.hidden = false;

  installBtn.addEventListener('click', async () => {
    if (deferred) {
      await deferred.prompt();
      await deferred.userChoice;
      deferred = null;
      installBtn.hidden = true;
    } else {
      sheet.hidden = false;
    }
  });
  sheet.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t === sheet || t.closest('[data-close]')) sheet.hidden = true;
  });
}
