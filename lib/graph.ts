/**
 * Character relationship graph — all 21 profiled characters (main cast
 * solid pills, supporting cast dashed, smaller). Node pills auto-size
 * to label length; relation labels show only for the selected
 * character, on a backing plate. Layout is concentric rings around
 * Shinji: main cast on the inner ring, supporting cast on the outer
 * ring, evenly spaced by affinity sector, over faint guide ellipses.
 * Four faint sector wedges group the cast (SEELE/NERV, pilots and
 * classmates, WILLE, adults and the apartment). Non-spoke edges curve
 * toward the centre; only the selected character's edges are drawn.
 * Interactive: drag background to pan, pinch / ctrl-wheel / buttons /
 * double-click to zoom, drag a node to rearrange it (edges follow),
 * toggle between all characters and the main cast. Selecting a name
 * in the info panel pans the graph to that character.
 * Layer order: edges (bottom) -> name nodes -> relation labels (top),
 * all inside a viewport group that carries the pan/zoom transform.
 */
import graphDict from '../data/i18n-graph.json';
import { esc, eva, t } from './eva';
import { registerExtraDict, type Dict } from './i18n';

/* gr strings ship with this chunk only (see lib/i18n.ts). */
registerExtraDict(graphDict as unknown as Dict);

interface GraphNode {
  /** 0 = centre (Shinji), 1 = main cast, 2 = supporting cast. */
  ring: 0 | 1 | 2;
  /** Degrees, 0 = right, -90 = top. Evenly spaced within each ring. */
  angle: number;
  label: string;
  main?: boolean;
  /** Main-cast node: stays visible in the main-only view. */
  core?: boolean;
  person: string;
  desc: string;
}

const NODES: Record<string, GraphNode> = {
  keel: { ring: 2, angle: -90, label: 'gr.keel.label', person: 'p-keel', desc: 'gr.keel.desc' },
  yui: { ring: 1, angle: -130, label: 'gr.yui.label', core: true, person: 'p-yui', desc: 'gr.yui.desc' },
  gendo: { ring: 1, angle: -90, label: 'gr.gendo.label', core: true, person: 'p-gendo', desc: 'gr.gendo.desc' },
  fuyutsuki: { ring: 2, angle: -122.7, label: 'gr.fuyutsuki.label', person: 'p-fuyutsuki', desc: 'gr.fuyutsuki.desc' },
  kaji: { ring: 1, angle: 150, label: 'gr.kaji.label', core: true, person: 'p-kaji', desc: 'gr.kaji.desc' },
  ritsuko: { ring: 1, angle: -170, label: 'gr.ritsuko.label', core: true, person: 'p-ritsuko', desc: 'gr.ritsuko.desc' },
  rei: { ring: 1, angle: -50, label: 'gr.rei.label', core: true, person: 'p-rei', desc: 'gr.rei.desc' },
  kaworu: { ring: 1, angle: 70, label: 'gr.kaworu.label', core: true, person: 'p-kaworu', desc: 'gr.kaworu.desc' },
  misato: { ring: 1, angle: 110, label: 'gr.misato.label', core: true, person: 'p-misato', desc: 'gr.misato.desc' },
  shinji: { ring: 0, angle: 0, label: 'gr.shinji.label', main: true, core: true, person: 'p-shinji', desc: 'gr.shinji.desc' },
  mari: { ring: 1, angle: 30, label: 'gr.mari.label', core: true, person: 'p-mari', desc: 'gr.mari.desc' },
  asuka: { ring: 1, angle: -10, label: 'gr.asuka.label', core: true, person: 'p-asuka', desc: 'gr.asuka.desc' },
  penpen: { ring: 2, angle: 171.8, label: 'gr.penpen.label', person: 'p-penpen', desc: 'gr.penpen.desc' },
  toji: { ring: 2, angle: -57.3, label: 'gr.toji.label', person: 'p-toji', desc: 'gr.toji.desc' },
  kensuke: { ring: 2, angle: -24.5, label: 'gr.kensuke.label', person: 'p-kensuke', desc: 'gr.kensuke.desc' },
  aoba: { ring: 2, angle: -155.5, label: 'gr.aoba.label', person: 'p-aoba', desc: 'gr.aoba.desc' },
  sakura: { ring: 2, angle: 8.2, label: 'gr.sakura.label', person: 'p-sakura', desc: 'gr.sakura.desc' },
  midori: { ring: 2, angle: 40.9, label: 'gr.midori.label', person: 'p-midori', desc: 'gr.midori.desc' },
  sumire: { ring: 2, angle: 73.6, label: 'gr.sumire.label', person: 'p-sumire', desc: 'gr.sumire.desc' },
  tama: { ring: 2, angle: 106.4, label: 'gr.tama.label', person: 'p-tama', desc: 'gr.tama.desc' },
  takao: { ring: 2, angle: 139.1, label: 'gr.takao.label', person: 'p-takao', desc: 'gr.takao.desc' },
};

/* Ring geometry per mode: centre + [rx, ry] for rings 0/1/2. */
const LAYOUT = {
  w: { cx: 540, cy: 430, rings: [[0, 0], [248, 200], [422, 360]] },
  n: { cx: 320, cy: 490, rings: [[0, 0], [180, 235], [260, 395]] },
} as const;

/* Sector wedges behind the rings: [label key, from angle, to angle,
   label angle, colour]. Angles match the node placement sectors. */
const SECTORS: Array<[string, number, number, number, string]> = [
  ['gr.secNerv', -165, -35, -104, '#ff8c1a'],
  ['gr.secPilots', -35, 55, -18, '#4da3ff'],
  ['gr.secWille', 55, 145, 88, '#7dd87d'],
  ['gr.secAdults', 145, 195, 157, '#c792ea'],
];

function nodePos(id: string, mode: 'w' | 'n'): [number, number] {
  const n = NODES[id];
  const L = LAYOUT[mode];
  const [rx, ry] = L.rings[n.ring];
  const rad = (n.angle * Math.PI) / 180;
  return [L.cx + rx * Math.cos(rad), L.cy + ry * Math.sin(rad)];
}

/* [a, b, label key, position t along the line (default .5), offset side] */
const EDGES: [string, string, string, number, number][] = [
  ['shinji', 'gendo', 'gr.e1', 0.5, 1], ['shinji', 'yui', 'gr.e2', 0.45, -1], ['shinji', 'rei', 'gr.e3', 0.35, 1],
  ['shinji', 'asuka', 'gr.e4', 0.55, -1], ['shinji', 'kaworu', 'gr.e5', 0.62, 1], ['shinji', 'misato', 'gr.e6', 0.5, -1],
  ['shinji', 'mari', 'gr.e7', 0.42, 1], ['gendo', 'yui', 'gr.e8', 0.5, -1], ['gendo', 'rei', 'gr.e9', 0.5, 1],
  ['gendo', 'ritsuko', 'gr.e10', 0.42, -1], ['yui', 'rei', 'gr.e11', 0.5, -1], ['yui', 'mari', 'gr.e12', 0.34, 1],
  ['asuka', 'kaji', 'gr.e13', 0.5, 1], ['misato', 'kaji', 'gr.e14', 0.5, -1], ['misato', 'ritsuko', 'gr.e15', 0.5, -1],
  ['misato', 'asuka', 'gr.e16', 0.4, 1], ['mari', 'asuka', 'gr.e17', 0.5, 1], ['rei', 'asuka', 'gr.e18', 0.5, 1],
  ['fuyutsuki', 'gendo', 'gr.e19', 0.5, -1], ['fuyutsuki', 'yui', 'gr.e20', 0.5, -1],
  ['fuyutsuki', 'shinji', 'gr.e21', 0.6, 1], ['keel', 'gendo', 'gr.e22', 0.5, 1],
  ['keel', 'kaworu', 'gr.e23', 0.42, 1], ['toji', 'shinji', 'gr.e24', 0.6, -1],
  ['toji', 'kensuke', 'gr.e25', 0.5, 1], ['toji', 'sakura', 'gr.e26', 0.5, -1],
  ['kensuke', 'shinji', 'gr.e27', 0.38, 1], ['kensuke', 'asuka', 'gr.e28', 0.5, -1],
  ['sakura', 'shinji', 'gr.e29', 0.35, -1], ['sakura', 'midori', 'gr.e30', 0.5, 1],
  ['midori', 'shinji', 'gr.e31', 0.35, 1], ['midori', 'misato', 'gr.e32', 0.3, 1],
  ['sumire', 'misato', 'gr.e33', 0.3, -1], ['sumire', 'takao', 'gr.e34', 0.5, 1],
  ['tama', 'midori', 'gr.e35', 0.5, -1], ['tama', 'takao', 'gr.e36', 0.5, 1],
  ['takao', 'misato', 'gr.e37', 0.3, 1], ['aoba', 'misato', 'gr.e38', 0.5, -1],
  ['aoba', 'ritsuko', 'gr.e39', 0.5, -1], ['penpen', 'misato', 'gr.e40', 0.5, -1],
  ['penpen', 'shinji', 'gr.e41', 0.4, 1], ['penpen', 'asuka', 'gr.e42', 0.5, 1],
  ['rei', 'kaworu', 'gr.e43', 0.5, -1], ['kaji', 'shinji', 'gr.e44', 0.42, -1],
  ['sakura', 'misato', 'gr.e45', 0.35, -1], ['sumire', 'ritsuko', 'gr.e46', 0.5, 1],
];

const NS = 'http://www.w3.org/2000/svg';
const MIN_K = 0.55;
const MAX_K = 3;
let graphSelected = 'shinji';
let graphMode: 'w' | 'n' | null = null;
let coreOnly = false;

function estTextW(str: string, fs: number): number {
  let w = 0;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    if (c > 0x2e7f) w += fs; /* CJK glyphs ~1em */
    else if (str[i] === ' ') w += fs * 0.32;
    else if ('iljtfI.,:;|'.includes(str[i])) w += fs * 0.34;
    else if ('mwMW'.includes(str[i])) w += fs * 0.86;
    else w += fs * 0.56;
  }
  return w;
}

function wrapLabel(str: string, maxW: number, fs: number): string[] {
  if (estTextW(str, fs) <= maxW) return [str];
  const words = str.split(' ');
  if (words.length > 1) {
    let best: { m: number; lines: string[] } | null = null;
    for (let i = 1; i < words.length; i++) {
      const a = words.slice(0, i).join(' ');
      const b = words.slice(i).join(' ');
      const m = Math.max(estTextW(a, fs), estTextW(b, fs));
      if (!best || m < best.m) best = { m, lines: [a, b] };
    }
    return best!.lines;
  }
  const mid = Math.ceil(str.length / 2);
  return [str.slice(0, mid), str.slice(mid)];
}

interface Geom { nw: number; nh: number; cx: number; cy: number }
interface EdgeEls {
  line: SVGGElement;
  lineEl: SVGPathElement;
  label: SVGGElement;
  labelRect: SVGRectElement;
  labelTexts: SVGTextElement[];
  a: string;
  b: string;
  tt: number;
  side: number;
}

/** Initialise the graph if present on this page. Returns a cleanup fn. */
export function initGraph(): () => void {
  const svg = document.getElementById('relgraph') as unknown as SVGSVGElement | null;
  const ginfo = document.getElementById('ginfo');
  if (!svg || !ginfo) return () => {};
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', t('ui.graphLabel'));
  svg.setAttribute('tabindex', '0');

  let edgeEls: EdgeEls[] = [];
  let nodeEls: Record<string, SVGGElement> = {};
  let geom: Record<string, Geom> = {};
  let viewport: SVGGElement | null = null;
  let W = 1080;
  let H = 840;
  /* Pan/zoom state, in viewBox units: screen = k * graph + (x, y). */
  const view = { x: 0, y: 0, k: 1 };
  let animId = 0;

  /* ---- toolbar: cast toggle + zoom controls, built here so the
     page markup stays a plain <svg> ---- */
  const wrap = svg.parentNode as HTMLElement | null;
  const tools = document.createElement('div');
  tools.className = 'graphtools';
  tools.innerHTML =
    '<div class="gtools" role="group">' +
    '<button type="button" data-cast="all" aria-pressed="true"></button>' +
    '<button type="button" data-cast="core" aria-pressed="false"></button></div>' +
    '<div class="gtools">' +
    '<button type="button" data-zoom="out">−</button>' +
    '<button type="button" data-zoom="in">＋</button>' +
    '<button type="button" data-zoom="reset"></button></div>';
  if (wrap) wrap.insertBefore(tools, svg);
  const btnAll = tools.querySelector('[data-cast="all"]') as HTMLButtonElement;
  const btnCore = tools.querySelector('[data-cast="core"]') as HTMLButtonElement;
  const btnOut = tools.querySelector('[data-zoom="out"]') as HTMLButtonElement;
  const btnIn = tools.querySelector('[data-zoom="in"]') as HTMLButtonElement;
  const btnReset = tools.querySelector('[data-zoom="reset"]') as HTMLButtonElement;

  function labelTools(): void {
    btnAll.textContent = t('gr.uiAll');
    btnCore.textContent = t('gr.uiCore');
    btnAll.setAttribute('aria-pressed', String(!coreOnly));
    btnCore.setAttribute('aria-pressed', String(coreOnly));
    btnOut.setAttribute('aria-label', t('gr.uiZoomOut'));
    btnIn.setAttribute('aria-label', t('gr.uiZoomIn'));
    btnReset.textContent = t('gr.uiReset');
  }

  function applyView(): void {
    if (viewport) {
      viewport.setAttribute(
        'transform',
        'translate(' + view.x + ' ' + view.y + ') scale(' + view.k + ')',
      );
    }
  }

  function clampView(): void {
    view.k = Math.max(MIN_K, Math.min(MAX_K, view.k));
    /* Keep at least part of the graph on screen. */
    view.x = Math.max(W - W * view.k - 160, Math.min(160, view.x));
    view.y = Math.max(H - H * view.k - 160, Math.min(160, view.y));
  }

  function zoomAt(px: number, py: number, factor: number): void {
    const k2 = Math.max(MIN_K, Math.min(MAX_K, view.k * factor));
    const s = k2 / view.k;
    view.x = px - (px - view.x) * s;
    view.y = py - (py - view.y) * s;
    view.k = k2;
    clampView();
    applyView();
  }

  function animateView(to: { x: number; y: number; k: number }): void {
    cancelAnimationFrame(animId);
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      view.x = to.x; view.y = to.y; view.k = to.k;
      clampView(); applyView();
      return;
    }
    const from = { ...view };
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / 260);
      const e = 1 - (1 - p) * (1 - p);
      view.x = from.x + (to.x - from.x) * e;
      view.y = from.y + (to.y - from.y) * e;
      view.k = from.k + (to.k - from.k) * e;
      clampView(); applyView();
      if (p < 1) animId = requestAnimationFrame(step);
    };
    animId = requestAnimationFrame(step);
  }

  function focusNode(id: string): void {
    const gm = geom[id];
    if (!gm) return;
    const k = Math.max(view.k, 1.15);
    animateView({ x: W / 2 - gm.cx * k, y: H / 2 - gm.cy * k, k });
  }

  function resetView(): void {
    /* Restore the designed layout as well as the framing. */
    Object.keys(NODES).forEach((id) => {
      const p = nodePos(id, graphMode || 'w');
      if (geom[id]) { geom[id].cx = p[0]; geom[id].cy = p[1]; }
    });
    layoutGraph();
    animateView({ x: 0, y: 0, k: 1 });
  }

  btnAll.addEventListener('click', () => setCoreOnly(false));
  btnCore.addEventListener('click', () => setCoreOnly(true));
  btnIn.addEventListener('click', () => zoomAt(W / 2, H / 2, 1.3));
  btnOut.addEventListener('click', () => zoomAt(W / 2, H / 2, 1 / 1.3));
  btnReset.addEventListener('click', resetView);

  function setCoreOnly(v: boolean): void {
    if (coreOnly === v) return;
    coreOnly = v;
    labelTools();
    applyCastFilter();
    if (coreOnly && !NODES[graphSelected].core) selectNode('shinji');
    else selectNode(graphSelected);
  }

  function applyCastFilter(): void {
    Object.keys(nodeEls).forEach((id) => {
      nodeEls[id].style.display = coreOnly && !NODES[id].core ? 'none' : '';
    });
    edgeEls.forEach((ed) => {
      const hide = coreOnly && (!NODES[ed.a].core || !NODES[ed.b].core);
      ed.line.style.display = hide ? 'none' : '';
      ed.label.style.display = hide ? 'none' : '';
    });
  }

  function relsOf(id: string): { other: string; label: string }[] {
    const out: { other: string; label: string }[] = [];
    EDGES.forEach((e) => {
      if (coreOnly && (!NODES[e[0]].core || !NODES[e[1]].core)) return;
      if (e[0] === id) out.push({ other: e[1], label: e[2] });
      if (e[1] === id) out.push({ other: e[0], label: e[2] });
    });
    return out;
  }

  function selectNode(id: string): void {
    graphSelected = id;
    const n = NODES[id];
    const rels = relsOf(id);
    const connected: Record<string, boolean> = { [id]: true };
    rels.forEach((r) => {
      connected[r.other] = true;
    });
    Object.keys(nodeEls).forEach((k) => {
      nodeEls[k].classList.toggle('dim', !connected[k]);
      nodeEls[k].classList.toggle('sel', k === id);
    });
    edgeEls.forEach((ed) => {
      const hot = ed.a === id || ed.b === id;
      ed.line.classList.toggle('hot', hot);
      ed.line.classList.toggle('dim', !hot);
      ed.label.classList.toggle('hot', hot);
      ed.label.classList.toggle('dim', !hot);
    });
    const lis = rels
      .map(
        (r) =>
          '<li><button data-node="' + r.other + '"><b>' + esc(t(NODES[r.other].label)) +
          '</b><span>' + esc(t(r.label)) + '</span></button></li>',
      )
      .join('');
    ginfo!.innerHTML =
      '<h3>' + esc(t(n.label)) + '</h3><div class="spoil"><p>' + esc(t(n.desc)) +
      '</p><ul>' + lis + '</ul></div>' +
      '<button class="go-person" data-person="' + n.person + '">' +
      esc(t('ui.graphGoPerson', { name: t(n.label) })) + '</button>';
    ginfo!.querySelectorAll('button[data-node]').forEach((b) => {
      b.addEventListener('click', () => {
        const target = b.getAttribute('data-node')!;
        selectNode(target);
        focusNode(target);
      });
    });
    const go = ginfo!.querySelector('button[data-person]');
    if (go) {
      go.addEventListener('click', () => {
        const person = go.getAttribute('data-person')!;
        eva.activateSub?.(person);
        history.pushState(null, '', '#people/' + person);
        const panel = document.getElementById(person);
        if (panel) panel.scrollIntoView({ block: 'start' });
      });
    }
  }

  function pillEdgeDist(gm: Geom, ux: number, uy: number): number {
    const hw = gm.nw / 2;
    const hh = gm.nh / 2;
    const seg = Math.max(0, hw - hh);
    let lo = 0;
    let hi = hw + hh;
    for (let i = 0; i < 28; i++) {
      const mid = (lo + hi) / 2;
      const px = ux * mid;
      const py = uy * mid;
      const qx = Math.max(-seg, Math.min(seg, px));
      const d = Math.sqrt((px - qx) * (px - qx) + py * py);
      if (d <= hh) lo = mid;
      else hi = mid;
    }
    return lo + 2;
  }

  /* Position every node pill, edge line and edge label from geom.
     Runs on draw and again while a node is dragged. */
  function layoutGraph(): void {
    Object.keys(nodeEls).forEach((id) => {
      const gm = geom[id];
      const g = nodeEls[id];
      const rect = g.querySelector('rect')!;
      const text = g.querySelector('text')!;
      rect.setAttribute('x', String(gm.cx - gm.nw / 2));
      rect.setAttribute('y', String(gm.cy - gm.nh / 2));
      text.setAttribute('x', String(gm.cx));
      text.setAttribute('y', String(gm.cy + 1));
    });
    edgeEls.forEach((ed) => {
      const ga = geom[ed.a];
      const gb = geom[ed.b];
      const dx = gb.cx - ga.cx;
      const dy = gb.cy - ga.cy;
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const ux = dx / len;
      const uy = dy / len;
      const da = pillEdgeDist(ga, ux, uy);
      const db = pillEdgeDist(gb, -ux, -uy);
      const ax = ga.cx + ux * da;
      const ay = ga.cy + uy * da;
      const bx = gb.cx - ux * db;
      const by = gb.cy - uy * db;
      /* Spokes from the centre stay straight; chords bow toward the
         centre so overlapping lines separate instead of stacking. */
      const spoke = ed.a === 'shinji' || ed.b === 'shinji';
      const pull = spoke ? 0 : 0.38;
      const cxp = (ax + bx) / 2 + (W / 2 - (ax + bx) / 2) * pull;
      const cyp = (ay + by) / 2 + (H / 2 - (ay + by) / 2) * pull;
      ed.lineEl.setAttribute(
        'd',
        'M ' + ax + ' ' + ay + ' Q ' + cxp + ' ' + cyp + ' ' + bx + ' ' + by,
      );
      const lw = Number(ed.labelRect.getAttribute('width'));
      const lh = Number(ed.labelRect.getAttribute('height'));
      const tt = ed.tt;
      const mt = 1 - tt;
      let mx = mt * mt * ax + 2 * mt * tt * cxp + tt * tt * bx;
      let my = mt * mt * ay + 2 * mt * tt * cyp + tt * tt * by;
      /* Tangent of the quadratic at tt, for the label offset side. */
      let txv = 2 * mt * (cxp - ax) + 2 * tt * (bx - cxp);
      let tyv = 2 * mt * (cyp - ay) + 2 * tt * (by - cyp);
      const tlen = Math.hypot(txv, tyv) || 1;
      txv /= tlen;
      tyv /= tlen;
      const off = ed.side * (lh / 2 + 7);
      mx += -tyv * off;
      my += txv * off;
      mx = Math.max(lw / 2 + 3, Math.min(W - lw / 2 - 3, mx));
      my = Math.max(lh / 2 + 3, Math.min(H - lh / 2 - 3, my));
      ed.labelRect.setAttribute('x', String(mx - lw / 2));
      ed.labelRect.setAttribute('y', String(my - lh / 2));
      ed.labelTexts.forEach((tx, i) => {
        tx.setAttribute('x', String(mx));
        tx.setAttribute('y', String(ed.labelTexts.length > 1 ? my + (i === 0 ? -8 : 9) : my + 0.5));
      });
    });
  }

  function drawGraph(keepLayout: boolean): void {
    const wide = !wrap || wrap.clientWidth >= 620 || window.innerWidth >= 700;
    const mode = wide ? 'w' : 'n';
    if (mode !== graphMode) {
      graphMode = mode;
      keepLayout = false;
      view.x = 0; view.y = 0; view.k = 1;
    }
    W = wide ? 1080 : 640;
    H = wide ? 840 : 980;
    svg!.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    while (svg!.firstChild) svg!.removeChild(svg!.firstChild);
    edgeEls = [];
    nodeEls = {};
    viewport = document.createElementNS(NS, 'g') as SVGGElement;
    viewport.setAttribute('class', 'gviewport');
    const edgesLayer = document.createElementNS(NS, 'g');
    edgesLayer.setAttribute('class', 'glayer-edges');
    const nodesLayer = document.createElementNS(NS, 'g');
    nodesLayer.setAttribute('class', 'glayer-nodes');
    const labelsLayer = document.createElementNS(NS, 'g');
    labelsLayer.setAttribute('class', 'glayer-labels');
    const L = LAYOUT[graphMode!];
    /* Sector wedges first, then guide ellipses, then edges. */
    const wedgeRx = L.rings[2][0] + 30;
    const wedgeRy = L.rings[2][1] + 32;
    SECTORS.forEach(([key, a1, a2, labelAngle, color]) => {
      const pt = (deg: number, rx: number, ry: number): [number, number] => [
        L.cx + rx * Math.cos((deg * Math.PI) / 180),
        L.cy + ry * Math.sin((deg * Math.PI) / 180),
      ];
      const [x1, y1] = pt(a1, wedgeRx, wedgeRy);
      const [x2, y2] = pt(a2, wedgeRx, wedgeRy);
      const wedge = document.createElementNS(NS, 'path');
      wedge.setAttribute('class', 'gsector');
      wedge.setAttribute(
        'd',
        'M ' + L.cx + ' ' + L.cy +
          ' L ' + x1 + ' ' + y1 +
          ' A ' + wedgeRx + ' ' + wedgeRy + ' 0 0 1 ' + x2 + ' ' + y2 + ' Z',
      );
      wedge.setAttribute('fill', color);
      wedge.setAttribute('stroke', color);
      viewport!.appendChild(wedge);
      const [lx, ly] = pt(labelAngle, wedgeRx - 88, wedgeRy - 78);
      const label = document.createElementNS(NS, 'text');
      label.setAttribute('class', 'gseclab');
      label.setAttribute('x', String(lx));
      label.setAttribute('y', String(ly));
      label.setAttribute('fill', color);
      label.textContent = t(key);
      viewport!.appendChild(label);
    });
    [1, 2].forEach((ring) => {
      const guide = document.createElementNS(NS, 'ellipse');
      guide.setAttribute('class', 'gring');
      guide.setAttribute('cx', String(L.cx));
      guide.setAttribute('cy', String(L.cy));
      guide.setAttribute('rx', String(L.rings[ring][0]));
      guide.setAttribute('ry', String(L.rings[ring][1]));
      viewport!.appendChild(guide);
    });
    viewport.appendChild(edgesLayer);
    viewport.appendChild(nodesLayer);
    viewport.appendChild(labelsLayer);
    svg!.appendChild(viewport);

    const prevGeom = geom;
    geom = {};
    Object.keys(NODES).forEach((id) => {
      const n = NODES[id];
      const p = nodePos(id, graphMode!);
      const fs = n.core ? 15 : 13.5;
      let nw = Math.max(n.core ? 60 : 54, estTextW(t(n.label), fs) + (n.core ? 30 : 26));
      const nh = n.main ? 48 : n.core ? 42 : 36;
      nw = Math.min(nw, W - 8);
      const keep = keepLayout && prevGeom[id];
      geom[id] = {
        nw,
        nh,
        cx: keep ? prevGeom[id].cx : Math.max(nw / 2 + 2, Math.min(W - nw / 2 - 2, p[0])),
        cy: keep ? prevGeom[id].cy : Math.max(nh / 2 + 2, Math.min(H - nh / 2 - 2, p[1])),
      };
    });

    EDGES.forEach((e) => {
      const g = document.createElementNS(NS, 'g') as SVGGElement;
      g.setAttribute('class', 'gedge');
      g.dataset.a = e[0];
      g.dataset.b = e[1];
      g.dataset.key = e[2];
      const line = document.createElementNS(NS, 'path');
      g.appendChild(line);
      edgesLayer.appendChild(g);

      const label = t(e[2]);
      const fs = 12.5;
      const lines = wrapLabel(label, wide ? 190 : 130, fs);
      const lw = Math.max(...lines.map((l) => estTextW(l, fs))) + 18;
      const lh = lines.length > 1 ? 40 : 24;
      const lg = document.createElementNS(NS, 'g') as SVGGElement;
      lg.setAttribute('class', 'elabel');
      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('width', String(lw));
      rect.setAttribute('height', String(lh));
      rect.setAttribute('rx', '4');
      lg.appendChild(rect);
      const texts = lines.map((l) => {
        const tx = document.createElementNS(NS, 'text');
        tx.textContent = l;
        lg.appendChild(tx);
        return tx;
      });
      const gl = document.createElementNS(NS, 'g') as SVGGElement;
      gl.setAttribute('class', 'gedge glabel');
      gl.dataset.a = e[0];
      gl.dataset.b = e[1];
      gl.dataset.key = e[2];
      gl.appendChild(lg);
      labelsLayer.appendChild(gl);
      let tt = e[3] != null ? e[3] : 0.5;
      edgeEls.push({
        line: g, lineEl: line, label: gl,
        labelRect: rect, labelTexts: texts,
        a: e[0], b: e[1], tt, side: e[4] || 1,
      });
    });

    Object.keys(NODES).forEach((id) => {
      const n = NODES[id];
      const gm = geom[id];
      const label = t(n.label);
      const g = document.createElementNS(NS, 'g') as SVGGElement;
      g.setAttribute('class', 'gnode' + (n.main ? ' main' : '') + (n.core ? '' : ' support'));
      g.dataset.id = id;
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
      g.setAttribute('aria-label', t('ui.graphViewRel', { name: label }));
      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('width', String(gm.nw));
      rect.setAttribute('height', String(gm.nh));
      rect.setAttribute('rx', String(gm.nh / 2));
      const tx2 = document.createElementNS(NS, 'text');
      tx2.textContent = label;
      g.appendChild(rect);
      g.appendChild(tx2);
      nodesLayer.appendChild(g);
      nodeEls[id] = g;
      g.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          selectNode(id);
        }
      });
    });
    layoutGraph();
    applyCastFilter();
    applyView();
    labelTools();
    selectNode(graphSelected || 'shinji');
  }

  /* ---- pointer interaction: pan, pinch, node drag ---- */
  const pointers = new Map<number, { x: number; y: number }>();
  let dragNode: string | null = null;
  let dragMoved = false;
  let downAt = { x: 0, y: 0 };
  let pinchDist = 0;

  function toSvg(clientX: number, clientY: number): { x: number; y: number } {
    const r = svg!.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * W,
      y: ((clientY - r.top) / r.height) * H,
    };
  }

  const onPointerDown = (ev: PointerEvent) => {
    cancelAnimationFrame(animId);
    svg!.setPointerCapture(ev.pointerId);
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    dragMoved = false;
    downAt = { x: ev.clientX, y: ev.clientY };
    if (pointers.size === 2) {
      const pts = [...pointers.values()];
      pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      dragNode = null;
      return;
    }
    const nodeEl = (ev.target as Element).closest?.('.gnode') as SVGGElement | null;
    if (nodeEl && nodeEl.dataset.id) {
      dragNode = nodeEl.dataset.id;
      selectNode(dragNode);
    } else {
      dragNode = null;
    }
  };

  const onPointerMove = (ev: PointerEvent) => {
    const prev = pointers.get(ev.pointerId);
    if (!prev) return;
    const dxClient = ev.clientX - prev.x;
    const dyClient = ev.clientY - prev.y;
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (Math.hypot(ev.clientX - downAt.x, ev.clientY - downAt.y) > 4) dragMoved = true;
    const r = svg!.getBoundingClientRect();
    const scaleX = W / r.width;
    const scaleY = H / r.height;
    if (pointers.size === 2) {
      const pts = [...pointers.values()];
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const mid = toSvg((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      if (pinchDist > 0 && dist > 0) zoomAt(mid.x, mid.y, dist / pinchDist);
      pinchDist = dist;
      view.x += (dxClient / 2) * scaleX;
      view.y += (dyClient / 2) * scaleY;
      clampView();
      applyView();
      return;
    }
    if (!dragMoved) return;
    if (dragNode) {
      const gm = geom[dragNode];
      gm.cx = Math.max(gm.nw / 2, Math.min(W - gm.nw / 2, gm.cx + (dxClient * scaleX) / view.k));
      gm.cy = Math.max(gm.nh / 2, Math.min(H - gm.nh / 2, gm.cy + (dyClient * scaleY) / view.k));
      layoutGraph();
    } else {
      view.x += dxClient * scaleX;
      view.y += dyClient * scaleY;
      clampView();
      applyView();
    }
  };

  const onPointerUp = (ev: PointerEvent) => {
    const wasDragNode = dragNode;
    pointers.delete(ev.pointerId);
    if (pointers.size < 2) pinchDist = 0;
    if (pointers.size === 0) {
      /* Plain click on empty space returns focus to Shinji. */
      if (!dragMoved && !wasDragNode) selectNode('shinji');
      dragNode = null;
      dragMoved = false;
    }
  };

  const onWheel = (ev: WheelEvent) => {
    /* Plain wheel keeps scrolling the page; ctrl/cmd-wheel (which is
       also how trackpad pinch arrives) zooms the graph. */
    if (!ev.ctrlKey && !ev.metaKey) return;
    ev.preventDefault();
    const p = toSvg(ev.clientX, ev.clientY);
    zoomAt(p.x, p.y, Math.exp(-ev.deltaY * 0.002));
  };

  const onDblClick = (ev: MouseEvent) => {
    const p = toSvg(ev.clientX, ev.clientY);
    zoomAt(p.x, p.y, ev.shiftKey ? 1 / 1.5 : 1.5);
  };

  const onKeyDown = (ev: KeyboardEvent) => {
    if (ev.target !== svg) return;
    const step = 48;
    if (ev.key === '+' || ev.key === '=') { zoomAt(W / 2, H / 2, 1.3); ev.preventDefault(); }
    else if (ev.key === '-') { zoomAt(W / 2, H / 2, 1 / 1.3); ev.preventDefault(); }
    else if (ev.key === '0') { resetView(); ev.preventDefault(); }
    else if (ev.key === 'ArrowLeft') { view.x += step; clampView(); applyView(); ev.preventDefault(); }
    else if (ev.key === 'ArrowRight') { view.x -= step; clampView(); applyView(); ev.preventDefault(); }
    else if (ev.key === 'ArrowUp') { view.y += step; clampView(); applyView(); ev.preventDefault(); }
    else if (ev.key === 'ArrowDown') { view.y -= step; clampView(); applyView(); ev.preventDefault(); }
  };

  svg.addEventListener('pointerdown', onPointerDown);
  svg.addEventListener('pointermove', onPointerMove);
  svg.addEventListener('pointerup', onPointerUp);
  svg.addEventListener('pointercancel', onPointerUp);
  svg.addEventListener('wheel', onWheel, { passive: false });
  svg.addEventListener('dblclick', onDblClick);
  svg.addEventListener('keydown', onKeyDown);

  let resizeTimer: ReturnType<typeof setTimeout> | null = null;
  const onResize = () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const mode = !wrap || wrap.clientWidth >= 620 || window.innerWidth >= 700 ? 'w' : 'n';
      if (mode !== graphMode) drawGraph(false);
    }, 160);
  };
  window.addEventListener('resize', onResize);
  const onLang = () => drawGraph(true);
  eva.onLangCallbacks.add(onLang);
  drawGraph(false);

  return () => {
    cancelAnimationFrame(animId);
    tools.remove();
    svg.removeEventListener('pointerdown', onPointerDown);
    svg.removeEventListener('pointermove', onPointerMove);
    svg.removeEventListener('pointerup', onPointerUp);
    svg.removeEventListener('pointercancel', onPointerUp);
    svg.removeEventListener('wheel', onWheel);
    svg.removeEventListener('dblclick', onDblClick);
    svg.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('resize', onResize);
    eva.onLangCallbacks.delete(onLang);
  };
}
