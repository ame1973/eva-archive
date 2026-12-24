/**
 * Pilgrimage map — MapLibre GL JS 6.x from npm (dynamically imported
 * by page-runtime only on the pilgrimage view, so other pages do not
 * download it). Replaces the old bundled public/pilgrimage-map.js
 * (MapLibre 5.24.1 + helper blobs). Behaviour kept: numbered pins,
 * legend-row click flies to the pin and highlights it, pin click
 * highlights + scrolls to the legend row, "view card" jump button,
 * and the static map image + legend list stay as the fallback when
 * WebGL / style / tiles fail to load.
 */
import {
  FullscreenControl,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
} from 'maplibre-gl';
/* MapLibre CSS is linked from BaseLayout (pilgrimage view only);
   importing it here orphaned the stylesheet under astro 7.5.3. */
import placesData from '../data/pilgrimage-places.json';

export interface PilgrimagePlace {
  label: string;
  locality?: string;
  region?: string;
  country?: string;
  lat: number;
  lng: number;
  cat?: 'scene' | 'spot';
}

const STYLE_URL =
  'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json';

export function mountPilgrimageMap(
  jumpToCard: (row: HTMLElement) => void,
): () => void {
  const places = placesData as PilgrimagePlace[];
  const mapEl = document.getElementById('pilMap');
  const staticImg = document.getElementById('pilMapStatic');
  const rows = Array.from(
    document.querySelectorAll<HTMLElement>('#pilLegend .pilrow'),
  );
  let map: MapLibreMap | null = null;
  let mounted = false;
  let disposed = false;
  const cleanups: Array<() => void> = [];

  const showStatic = () => {
    if (!mapEl || !staticImg) return;
    if (staticImg.parentNode !== mapEl) mapEl.appendChild(staticImg);
    (staticImg as HTMLElement).style.display = '';
  };

  const highlight = (index: number | null, scroll: boolean) => {
    rows.forEach((row, i) =>
      row.classList.toggle('map-selected', i === index),
    );
    document
      .querySelectorAll<HTMLElement>('#pilMap .pin')
      .forEach((pin, i) => pin.classList.toggle('pin--on', i === index));
    if (scroll && index !== null && rows[index]) {
      rows[index].scrollIntoView({ block: 'nearest' });
    }
  };

  rows.forEach((row, index) => {
    /* Keyboard access: the place name becomes a real button
       (the row itself is a list item containing the jump button). */
    const nameEl = row.querySelector<HTMLElement>('.pilrowname');
    if (nameEl && nameEl.tagName !== 'BUTTON') {
      const nameBtn = document.createElement('button');
      nameBtn.type = 'button';
      nameBtn.className = 'pilrowname pilrownamebtn';
      for (const attr of Array.from(nameEl.attributes)) {
        if (attr.name !== 'class') nameBtn.setAttribute(attr.name, attr.value);
      }
      nameBtn.innerHTML = nameEl.innerHTML;
      nameEl.replaceWith(nameBtn);
    }
    const btn = row.querySelector('.piljump');
    const onJump = (e: Event) => {
      e.stopPropagation();
      jumpToCard(row);
    };
    btn?.addEventListener('click', onJump);
    const onRow = () => {
      if (!mounted || !map || !places[index]) {
        jumpToCard(row);
        return;
      }
      highlight(index, false);
      map.flyTo({
        center: [places[index].lng, places[index].lat],
        zoom: Math.max(map.getZoom(), 11),
        essential: true,
      });
    };
    row.addEventListener('click', onRow);
    cleanups.push(() => {
      btn?.removeEventListener('click', onJump);
      row.removeEventListener('click', onRow);
    });
  });

  if (mapEl) {
    mapEl.setAttribute('role', 'region');
    const heading = document.querySelector('#view-pilgrimage h2');
    if (heading?.textContent) {
      mapEl.setAttribute('aria-label', heading.textContent.trim());
    }
  }
  if (!mapEl || places.length === 0) {
    showStatic();
    return () => cleanups.forEach((fn) => fn());
  }

  /* Attribution follows the new tile provider. */
  const attr = document.querySelector('.pilattr a');
  if (attr) {
    attr.setAttribute('href', 'https://www.openstreetmap.org/copyright');
    attr.textContent = '© OpenStreetMap contributors © CARTO';
  }

  let loadTimer: ReturnType<typeof setTimeout> | undefined;
  const fail = () => {
    if (disposed || mounted) return;
    if (loadTimer) clearTimeout(loadTimer);
    try {
      map?.remove();
    } catch {
      /* ignore */
    }
    map = null;
    showStatic();
  };

  try {
    const bounds = new LngLatBounds();
    places.forEach((p) => bounds.extend([p.lng, p.lat]));
    map = new MapLibreMap({
      container: mapEl,
      style: STYLE_URL,
      bounds,
      fitBoundsOptions: { padding: 48 },
      attributionControl: { compact: true },
      cooperativeGestures: true,
    });
    map.addControl(
      new NavigationControl({ visualizePitch: false }),
      'top-right',
    );
    map.addControl(new FullscreenControl(), 'top-right');

    places.forEach((place, index) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'pilpin';
      const rowName =
        rows[index]?.querySelector('.pilrowname')?.textContent?.trim() ||
        place.label;
      el.setAttribute('aria-label', `${index + 1}. ${rowName}`);
      const pin = document.createElement('span');
      pin.className = place.cat === 'spot' ? 'pin pin--spot' : 'pin';
      const num = document.createElement('span');
      num.textContent = String(index + 1);
      pin.appendChild(num);
      el.appendChild(pin);
      el.addEventListener('click', () => highlight(index, true));
      new Marker({ element: el, anchor: 'center' })
        .setLngLat([place.lng, place.lat])
        .addTo(map!);
    });

    map.on('load', () => {
      if (disposed) return;
      mounted = true;
      if (loadTimer) clearTimeout(loadTimer);
      if (staticImg) (staticImg as HTMLElement).style.display = 'none';
    });
    map.on('error', (e) => {
      /* Only a style/source failure before first load is fatal;
         individual tile errors keep the interactive map. */
      if (!mounted && e.error) fail();
    });
    loadTimer = setTimeout(fail, 15000);
  } catch {
    fail();
  }

  return () => {
    disposed = true;
    if (loadTimer) clearTimeout(loadTimer);
    cleanups.forEach((fn) => fn());
    try {
      map?.remove();
    } catch {
      /* ignore */
    }
    map = null;
    mounted = false;
  };
}
