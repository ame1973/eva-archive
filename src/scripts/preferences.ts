import { eva, saveScrollPos, t } from '../../lib/eva';
import { isLang } from '../../lib/i18n';
import { pathInLang } from '../../lib/locale';

export function initPreferences(shellView: string, refreshSearch: () => void): void {
  const toolsToggle = document.querySelector<HTMLButtonElement>('.toolstoggle');
  const toolPanel = document.getElementById('toolPanel');
  toolsToggle?.addEventListener('click', () => {
    const open = toolPanel?.getAttribute('data-open') !== 'true';
    toolPanel?.setAttribute('data-open', String(open));
    toolsToggle.setAttribute('aria-expanded', String(open));
  });

  let showSpoilers = true;
  document.getElementById('spoilToggle')?.addEventListener('click', () => {
    showSpoilers = !showSpoilers;
    eva.showSpoilers = showSpoilers;
    document.body.classList.toggle('hide-spoil', !showSpoilers);
    const btn = document.getElementById('spoilToggle');
    btn?.setAttribute('aria-pressed', String(showSpoilers));
    const label = document.getElementById('spoilLabel');
    if (label) label.textContent = showSpoilers ? t('ui.spoilerOn') : t('ui.spoilerOff');
    const spoilTag = document.getElementById('spoilTag');
    if (spoilTag) {
      spoilTag.textContent = showSpoilers
        ? t('ui.spoilerAll')
        : t('ui.spoilerHidden');
    }
    if (showSpoilers) {
      document
        .querySelectorAll('.spoil.revealed')
        .forEach((el) => el.classList.remove('revealed'));
    }
    refreshSearch();
  });

  function syncFontButtons(): void {
    const saved = document.documentElement.getAttribute('data-font');
    const size = saved === 'small' || saved === 'large' ? saved : 'medium';
    document
      .querySelectorAll<HTMLButtonElement>('.fontseg button[data-fontsize]')
      .forEach((b) => {
        b.setAttribute(
          'aria-pressed',
          String(b.getAttribute('data-fontsize') === size),
        );
      });
  }
  syncFontButtons();
  document
    .querySelectorAll<HTMLButtonElement>('.fontseg button[data-fontsize]')
    .forEach((b) => {
      b.addEventListener('click', () => {
        const size = b.getAttribute('data-fontsize') ?? 'medium';
        if (size === 'small' || size === 'large') {
          document.documentElement.setAttribute('data-font', size);
        } else {
          document.documentElement.removeAttribute('data-font');
        }
        try {
          localStorage.setItem('eva-font-size', size);
        } catch {
          /* ignore */
        }
        syncFontButtons();
      });
    });

  document
    .getElementById('langSel')
    ?.addEventListener('change', (e) => {
      const next = (e.target as HTMLSelectElement).value;
      if (!isLang(next)) return;
      try {
        localStorage.setItem('eva-lang', next);
      } catch {
        /* ignore */
      }
      /* Legal pages are English-only: switching language there
         goes to that language's homepage, never a locale variant
         of /privacy/ or /terms/ that does not exist. */
      const englishOnly =
        location.pathname === '/privacy/' || location.pathname === '/terms/';
      const target =
        (englishOnly && next !== 'en'
          ? `/${next}/`
          : pathInLang(location.pathname, next)) +
        location.search +
        location.hash;
      if (target !== location.pathname + location.search + location.hash) {
        saveScrollPos(shellView, window.scrollY);
        location.assign(target);
      }
    });
}
