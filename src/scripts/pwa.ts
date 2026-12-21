import { eva, t } from '../../lib/eva';
import { localizedPath } from '../../lib/locale';

export async function registerPwa() {
  const worker = navigator.serviceWorker;
  const firstVisit = !worker.controller;
  const registration = await worker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
  const status = document.createElement('aside');
  status.className = 'pwa-status';
  status.setAttribute('role', 'status');
  document.body.append(status);

  function render() {
    status.replaceChildren();
    if (!navigator.onLine) {
      const link = document.createElement('a');
      link.href = localizedPath('/bookmarks/', eva.lang) + '#downloads';
      link.textContent = t('bm.offline') + ' · ' + t('bm.downloads');
      status.append(link);
    } else if (registration.waiting && worker.controller) {
      const waiting = registration.waiting;
      const apply = document.createElement('button');
      apply.textContent = t('bm.refresh');
      apply.onclick = () => {
        worker.addEventListener('controllerchange', () => location.reload(), { once: true });
        waiting.postMessage({ type: 'activate' });
      };
      const later = document.createElement('button');
      later.textContent = t('bm.later');
      later.onclick = () => status.replaceChildren();
      status.append(t('bm.update'), apply, later);
    }
  }
  registration.addEventListener('updatefound', () => {
    registration.installing?.addEventListener('statechange', render);
  });
  window.addEventListener('online', render);
  window.addEventListener('offline', render);
  render();
  const active = (await worker.ready).active;
  const library = localizedPath('/bookmarks/', eva.lang);
  if (navigator.onLine && (!await caches.match(library) ||
    (firstVisit && !await caches.match(location.pathname)))) {
    active?.postMessage({ type: 'warm' });
  }
  if (document.querySelector('#bmList, .detailcard')) {
    const { setupDownloads } = await import('../../lib/offline');
    try {
      await setupDownloads();
    } catch {
      const panel = document.getElementById('downloads');
      if (panel) panel.textContent = t('bm.offlineFail');
    }
  }
}
