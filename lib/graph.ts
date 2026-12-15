/**
 * Character relationship graph — port of the graph section of the
 * original js/app.js. Node pills auto-size to label length; relation
 * labels show only for the selected character, on a backing plate;
 * wide containers use the horizontal layout, narrow (mobile) vertical.
 * Layer order: edges (bottom) -> name nodes -> relation labels (top).
 */
import graphDict from '../data/i18n-graph.json';
import { esc, eva, t } from './eva';
import { registerExtraDict, type Dict } from './i18n';

/* gr strings ship with this chunk only (see lib/i18n.ts). */
registerExtraDict(graphDict as unknown as Dict);

interface GraphNode {
  w: [number, number];
  n: [number, number];
  label: string;
  main?: boolean;
  person: string | null;
  desc: string;
}

const NODES: Record<string, GraphNode> = {
  shinji: { w: [360, 290], n: [210, 310], label: 'gr.shinji.label', main: true, person: 'p-shinji', desc: 'gr.shinji.desc' },
  gendo: { w: [360, 66], n: [210, 58], label: 'gr.gendo.label', person: 'p-gendo', desc: 'gr.gendo.desc' },
  yui: { w: [168, 108], n: [84, 128], label: 'gr.yui.label', person: 'p-yui', desc: 'gr.yui.desc' },
  rei: { w: [552, 108], n: [336, 128], label: 'gr.rei.label', person: 'p-rei', desc: 'gr.rei.desc' },
  ritsuko: { w: [104, 290], n: [72, 252], label: 'gr.ritsuko.label', person: 'p-ritsuko', desc: 'gr.ritsuko.desc' },
  asuka: { w: [616, 290], n: [348, 252], label: 'gr.asuka.label', person: 'p-asuka', desc: 'gr.asuka.desc' },
  kaji: { w: [104, 452], n: [72, 428], label: 'gr.kaji.label', person: 'p-kaji', desc: 'gr.kaji.desc' },
  kaworu: { w: [616, 452], n: [348, 428], label: 'gr.kaworu.label', person: 'p-kaworu', desc: 'gr.kaworu.desc' },
  misato: { w: [252, 514], n: [128, 552], label: 'gr.misato.label', person: 'p-misato', desc: 'gr.misato.desc' },
  mari: { w: [468, 514], n: [292, 552], label: 'gr.mari.label', person: 'p-mari', desc: 'gr.mari.desc' },
};

/* [a, b, label key, position t along the line (default .5), offset side] */
const EDGES: [string, string, string, number, number][] = [
  ['shinji', 'gendo', 'gr.e1', 0.5, 1], ['shinji', 'yui', 'gr.e2', 0.5, -1], ['shinji', 'rei', 'gr.e3', 0.5, 1],
  ['shinji', 'asuka', 'gr.e4', 0.52, -1], ['shinji', 'kaworu', 'gr.e5', 0.5, 1], ['shinji', 'misato', 'gr.e6', 0.5, -1],
  ['shinji', 'mari', 'gr.e7', 0.5, 1], ['gendo', 'yui', 'gr.e8', 0.5, -1], ['gendo', 'rei', 'gr.e9', 0.5, 1],
  ['gendo', 'ritsuko', 'gr.e10', 0.42, -1], ['yui', 'rei', 'gr.e11', 0.5, -1], ['yui', 'mari', 'gr.e12', 0.34, 1],
  ['asuka', 'kaji', 'gr.e13', 0.5, 1], ['misato', 'kaji', 'gr.e14', 0.5, -1], ['misato', 'ritsuko', 'gr.e15', 0.5, -1],
  ['misato', 'asuka', 'gr.e16', 0.4, 1], ['mari', 'asuka', 'gr.e17', 0.5, 1], ['rei', 'asuka', 'gr.e18', 0.5, 1],
];

const NS = 'http://www.w3.org/2000/svg';
let graphSelected = 'shinji';
let graphMode: 'w' | 'n' | null = null;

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

interface EdgeEls {
  line: SVGGElement;
  label: SVGGElement;
  a: string;
  b: string;
}

/** Initialise the graph if present on this page. Returns a cleanup fn. */
export function initGraph(): () => void {
  const svg = document.getElementById('relgraph') as unknown as SVGSVGElement | null;
  const ginfo = document.getElementById('ginfo');
  if (!svg || !ginfo) return () => {};
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', t('ui.graphLabel'));
  let edgeEls: EdgeEls[] = [];
  let nodeEls: Record<string, SVGGElement> = {};

  function relsOf(id: string): { other: string; label: string }[] {
    const out: { other: string; label: string }[] = [];
    EDGES.forEach((e) => {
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
      (n.person
        ? '<button class="go-person" data-person="' + n.person + '">' +
          esc(t('ui.graphGoPerson', { name: t(n.label) })) + '</button>'
        : '<p>' + esc(t('ui.graphSupporting')) + '</p>');
    ginfo!.querySelectorAll('button[data-node]').forEach((b) => {
      b.addEventListener('click', () => selectNode(b.getAttribute('data-node')!));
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

  function drawGraph(): void {
    const wrap = svg!.parentNode as HTMLElement | null;
    const wide = !wrap || wrap.clientWidth >= 620 || window.innerWidth >= 700;
    graphMode = wide ? 'w' : 'n';
    const W = wide ? 720 : 420;
    const H = wide ? 580 : 620;
    svg!.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    while (svg!.firstChild) svg!.removeChild(svg!.firstChild);
    edgeEls = [];
    nodeEls = {};
    const edgesLayer = document.createElementNS(NS, 'g');
    edgesLayer.setAttribute('class', 'glayer-edges');
    const nodesLayer = document.createElementNS(NS, 'g');
    nodesLayer.setAttribute('class', 'glayer-nodes');
    const labelsLayer = document.createElementNS(NS, 'g');
    labelsLayer.setAttribute('class', 'glayer-labels');
    svg!.appendChild(edgesLayer);
    svg!.appendChild(nodesLayer);
    svg!.appendChild(labelsLayer);

    interface Geom { nw: number; nh: number; cx: number; cy: number }
    const geom: Record<string, Geom> = {};
    Object.keys(NODES).forEach((id) => {
      const n = NODES[id];
      const p = n[graphMode!];
      let nw = Math.max(60, estTextW(t(n.label), 15) + 30);
      const nh = n.main ? 48 : 42;
      nw = Math.min(nw, W - 8);
      geom[id] = {
        nw,
        nh,
        cx: Math.max(nw / 2 + 2, Math.min(W - nw / 2 - 2, p[0])),
        cy: Math.max(nh / 2 + 2, Math.min(H - nh / 2 - 2, p[1])),
      };
    });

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

    EDGES.forEach((e) => {
      const ga = geom[e[0]];
      const gb = geom[e[1]];
      const a: [number, number] = [ga.cx, ga.cy];
      const b: [number, number] = [gb.cx, gb.cy];
      const g = document.createElementNS(NS, 'g') as SVGGElement;
      g.setAttribute('class', 'gedge');
      g.dataset.a = e[0];
      g.dataset.b = e[1];
      g.dataset.key = e[2];
      const edx = b[0] - a[0];
      const edy = b[1] - a[1];
      const elen = Math.sqrt(edx * edx + edy * edy) || 1;
      const ux = edx / elen;
      const uy = edy / elen;
      const da = pillEdgeDist(ga, ux, uy);
      const db = pillEdgeDist(gb, -ux, -uy);
      const line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', String(a[0] + ux * da));
      line.setAttribute('y1', String(a[1] + uy * da));
      line.setAttribute('x2', String(b[0] - ux * db));
      line.setAttribute('y2', String(b[1] - uy * db));
      g.appendChild(line);
      edgesLayer.appendChild(g);

      const label = t(e[2]);
      const fs = 12.5;
      const lines = wrapLabel(label, wide ? 168 : 104, fs);
      const lw = Math.max(...lines.map((l) => estTextW(l, fs))) + 18;
      const lh = lines.length > 1 ? 40 : 24;
      let tt = e[3] != null ? e[3] : 0.5;
      if (!wide) tt = Math.max(0.3, tt - 0.12);
      let mx = a[0] + (b[0] - a[0]) * tt;
      let my = a[1] + (b[1] - a[1]) * tt;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.sqrt(dx * dx + dy * dy) || 1;
      const off = (e[4] || 1) * (lh / 2 + (wide ? 7 : 10));
      mx += (-dy / len) * off;
      my += (dx / len) * off;
      mx = Math.max(lw / 2 + 3, Math.min(W - lw / 2 - 3, mx));
      my = Math.max(lh / 2 + 3, Math.min(H - lh / 2 - 3, my));
      const lg = document.createElementNS(NS, 'g');
      lg.setAttribute('class', 'elabel');
      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('x', String(mx - lw / 2));
      rect.setAttribute('y', String(my - lh / 2));
      rect.setAttribute('width', String(lw));
      rect.setAttribute('height', String(lh));
      rect.setAttribute('rx', '4');
      lg.appendChild(rect);
      lines.forEach((l, i) => {
        const tx = document.createElementNS(NS, 'text');
        tx.setAttribute('x', String(mx));
        tx.setAttribute('y', String(lines.length > 1 ? my + (i === 0 ? -8 : 9) : my + 0.5));
        tx.textContent = l;
        lg.appendChild(tx);
      });
      const gl = document.createElementNS(NS, 'g') as SVGGElement;
      gl.setAttribute('class', 'gedge glabel');
      gl.dataset.a = e[0];
      gl.dataset.b = e[1];
      gl.dataset.key = e[2];
      gl.appendChild(lg);
      labelsLayer.appendChild(gl);
      edgeEls.push({ line: g, label: gl, a: e[0], b: e[1] });
    });

    Object.keys(NODES).forEach((id) => {
      const n = NODES[id];
      const gm = geom[id];
      const label = t(n.label);
      const g = document.createElementNS(NS, 'g') as SVGGElement;
      g.setAttribute('class', 'gnode' + (n.main ? ' main' : ''));
      g.dataset.id = id;
      g.setAttribute('tabindex', '0');
      g.setAttribute('role', 'button');
      g.setAttribute('aria-label', t('ui.graphViewRel', { name: label }));
      const rect = document.createElementNS(NS, 'rect');
      rect.setAttribute('x', String(gm.cx - gm.nw / 2));
      rect.setAttribute('y', String(gm.cy - gm.nh / 2));
      rect.setAttribute('width', String(gm.nw));
      rect.setAttribute('height', String(gm.nh));
      rect.setAttribute('rx', String(gm.nh / 2));
      const tx2 = document.createElementNS(NS, 'text');
      tx2.setAttribute('x', String(gm.cx));
      tx2.setAttribute('y', String(gm.cy + 1));
      tx2.textContent = label;
      g.appendChild(rect);
      g.appendChild(tx2);
      nodesLayer.appendChild(g);
      nodeEls[id] = g;
      g.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectNode(id);
      });
      g.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          selectNode(id);
        }
      });
    });
    selectNode(graphSelected || 'shinji');
  }

  const onSvgClick = () => selectNode('shinji');
  svg.addEventListener('click', onSvgClick);
  let resizeTimer: ReturnType<typeof setTimeout> | null = null;
  const onResize = () => {
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const wrap = svg.parentNode as HTMLElement | null;
      const mode = !wrap || wrap.clientWidth >= 620 || window.innerWidth >= 700 ? 'w' : 'n';
      if (mode !== graphMode) drawGraph();
    }, 160);
  };
  window.addEventListener('resize', onResize);
  const onLang = () => drawGraph();
  eva.onLangCallbacks.add(onLang);
  drawGraph();

  return () => {
    svg.removeEventListener('click', onSvgClick);
    window.removeEventListener('resize', onResize);
    eva.onLangCallbacks.delete(onLang);
  };
}
