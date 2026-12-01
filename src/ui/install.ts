/**
 * An app you can install, that opens instantly and works offline: register
 * the service worker (in built sites), hand it what this first visit already
 * loaded, and show the Install button when the browser offers it.
 */
export function setupInstall(installBtn: HTMLButtonElement): void {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then(async () => {
        // Hand over what this first visit already loaded (the app, this neighbourhood's map), so it's kept too.
        const sw = (await navigator.serviceWorker.ready).active;
        const send = () =>
          sw?.postMessage({ warm: performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /tiles\.openfreemap\.org|fonts\.g|\/assets\//.test(u)) });
        if (document.readyState === 'complete') setTimeout(send, 8000);
        else addEventListener('load', () => setTimeout(send, 8000), { once: true });
      })
      .catch(() => undefined);
  }
  let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
  addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    installPrompt = e as typeof installPrompt;
    installBtn.hidden = false;
  });
  installBtn.addEventListener('click', () => {
    installBtn.hidden = true;
    void installPrompt?.prompt();
    installPrompt = null;
  });
  addEventListener('appinstalled', () => {
    installBtn.hidden = true;
  });
}
