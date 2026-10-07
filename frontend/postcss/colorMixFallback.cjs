/**
 * PostCSS plugin: a plain-colour fallback for every color-mix() in the app's CSS.
 *
 * Windows 7 can't run a browser newer than Chrome / Edge 109, and color-mix() only arrived in 111.
 * There a declaration like `border-bottom: 1px solid var(--line)` with `--line: color-mix(…)`
 * resolves to nothing — the tables lost their lines, the hovers their colour. So for each rule that
 * uses color-mix(), a copy follows it inside `@supports not (color: color-mix(…))` — only browsers
 * without it apply the copy — with each color-mix() replaced by the colour it is mostly made of
 * (the non-transparent one when it fades a colour out). Slightly stronger or plainer than the real
 * mix, never missing. Newer browsers ignore the copies.
 */
const SUPPORTS = 'not (color: color-mix(in srgb, red 50%, blue))';
const FUNCTION = 'color-mix(';

/** Splits `text` at its top-level commas (not ones inside parentheses). */
function splitTopLevel(text) {
  const parts = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') depth -= 1;
    else if (text[i] === ',' && depth === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts;
}

/** "var(--x) 20%" → { color: 'var(--x)', share: 20 } (share null when not given). */
function colorAndShare(part) {
  const after = /^(.*\S)\s+(\d+(?:\.\d+)?)%$/.exec(part);
  if (after) return { color: after[1], share: Number(after[2]) };
  const before = /^(\d+(?:\.\d+)?)%\s+(.*)$/.exec(part);
  if (before) return { color: before[2], share: Number(before[1]) };
  return { color: part, share: null };
}

/** The colour a color-mix(<args>) is mostly made of. */
function dominant(args) {
  const [, first, second] = splitTopLevel(args);
  if (!first || !second) return first || 'transparent';
  const a = colorAndShare(first);
  const b = colorAndShare(second);
  if (/^transparent$/i.test(a.color)) return b.color;
  if (/^transparent$/i.test(b.color)) return a.color;
  const shareA = a.share ?? (b.share != null ? 100 - b.share : 50);
  return shareA >= 50 ? a.color : b.color;
}

/** `value` with every color-mix() (nested ones first) replaced by its dominant colour. */
function withoutColorMix(value) {
  let result = value;
  for (let start = result.lastIndexOf(FUNCTION); start !== -1; start = result.lastIndexOf(FUNCTION)) {
    // The last one can't contain another, so its closing parenthesis is the first one balancing it.
    let depth = 0;
    let end = start + FUNCTION.length - 1;
    for (; end < result.length; end += 1) {
      if (result[end] === '(') depth += 1;
      else if (result[end] === ')' && (depth -= 1) === 0) break;
    }
    const args = result.slice(start + FUNCTION.length, end);
    result = result.slice(0, start) + dominant(args) + result.slice(end + 1);
  }
  return result;
}

const plugin = () => ({
  postcssPlugin: 'color-mix-fallback',
  OnceExit(root, { AtRule }) {
    const rules = new Set();
    root.walkDecls((decl) => {
      if (!decl.value.includes(FUNCTION)) return;
      const rule = decl.parent;
      if (rule?.type !== 'rule' || rule.parent?.name?.endsWith('keyframes')) return;
      rules.add(rule);
    });
    for (const rule of rules) {
      const copy = rule.clone({ nodes: [] });
      rule.each((node) => {
        if (node.type === 'decl' && node.value.includes(FUNCTION)) {
          copy.append(node.clone({ value: withoutColorMix(node.value) }));
        }
      });
      const supports = new AtRule({ name: 'supports', params: SUPPORTS });
      supports.append(copy);
      rule.after(supports);
    }
  },
});
plugin.postcss = true;
plugin.withoutColorMix = withoutColorMix;

module.exports = plugin;
