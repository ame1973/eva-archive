import { parseSync, Visitor } from 'vite';
import { compactClasses, compactFragment, compactSelector } from '../lib/class-names.ts';

// Selector constants in the card, share and image row tables are also
// consumed indirectly. Exclude relative module paths and dictionary keys.
const selectorStart = /^(?:\.[a-zA-Z_-]|#[\w-]+[ .]|\[|:scope\b|(?:a|figure)\.)/;
const selectorMethods = new Set(['querySelector', 'querySelectorAll', 'closest', 'matches']);

// Rewrite only string literals and template segments in client source.
// The server still uses the original names while composing page fragments.
export function compactClient(code, id) {
  const edits = [];
  const classValues = new Set();
  const selectors = new Set();
  function visit(node) {
    const start = node.start + 1;
    const end = node.end - (node.tail === false ? 2 : 1);
    const text = code.slice(start, end);
    let next = text;
    if (classValues.has(node.start)) {
      next = compactClasses(text);
    } else if (/\sclass=["']/.test(text)) {
      next = compactFragment(text);
    } else if (selectors.has(node.start) || selectorStart.test(text)) {
      next = compactSelector(text);
    }
    if (next !== text) edits.push({ start, end, next });
  }
  const { program } = parseSync(id, code);
  new Visitor({
    AssignmentExpression({ left, right }) {
      if (left.property?.name === 'className') classValues.add(right.start);
    },
    CallExpression({ callee, arguments: args }) {
      if (callee.object?.property?.name === 'classList') {
        for (const arg of args) classValues.add(arg.start);
      }
      if (args.length && selectorMethods.has(callee.property?.name)) {
        selectors.add(args[0].start);
      }
    },
    Literal(node) {
      if (typeof node.value === 'string') visit(node);
    },
    TemplateElement: visit,
  }).visit(program);
  // Work backwards to keep the parser's offsets valid.
  for (const { start, end, next } of edits.reverse()) {
    code = code.slice(0, start) + next + code.slice(end);
  }
  return code;
}

export const compactClassPlugin = {
  name: 'archive-class-names',
  apply: 'build',
  enforce: 'pre',
  config() {
    const plugin = {
      postcssPlugin: 'archive-class-selectors',
      Once(root) {
        root.walkRules(rule => {
          if (!rule.source?.input.file?.includes('node_modules')) {
            rule.selector = compactSelector(rule.selector);
          }
        });
      },
    };
    return { css: { postcss: { plugins: [plugin] } } };
  },
  transform(code, id) {
    if (this.environment.name !== 'client' || id.includes('/node_modules/')) return;
    if (!/\/(?:lib|src\/scripts)\/.*\.ts$/.test(id)) return;
    const next = compactClient(code, id);
    if (next !== code) return { code: next, map: null };
  },
};
