import { aboutBlocks } from '../plugins/about.js';

// An article's body read into blocks of inline parts, each shown as text (never as markup): the blocks are
// aboutBlocks's; a part is { text }, { bold }, { code }, { key }, { icon }, or { link, href, article? }. Only help:<id> and
// https:// make links; any other scheme is the label as plain text.
const INLINE = /\*\*(.+?)\*\*|`([^`]+)`|\[\[(.+?)\]\]|\{\{([A-Za-z0-9-]+)\}\}|\[([^\]]+)\]\(((?:[^()\s]|\([^()\s]*\))+)\)/g;

function readInline(s) {
  const parts = [];
  let at = 0;
  for (const m of s.matchAll(INLINE)) {
    if (m.index > at) parts.push({ text: s.slice(at, m.index) });
    at = m.index + m[0].length;
    const [, bold, code, key, icon, label, href] = m;
    const id = href?.match(/^help:([A-Za-z0-9-]+)$/)?.[1];
    if (bold) parts.push({ bold });
    else if (code) parts.push({ code });
    else if (key) parts.push({ key });
    else if (icon) parts.push({ icon });
    else if (id) parts.push({ link: label, href, article: id });
    else if (/^https:\/\//i.test(href)) parts.push({ link: label, href });
    else parts.push({ text: label });
  }
  if (at < s.length) parts.push({ text: s.slice(at) });
  return parts;
}

export function readArticle(body) {
  return aboutBlocks(body).map((b) => b.kind === 'list' ? { kind: 'list', items: b.items.map(readInline) }
    : { kind: b.kind, inline: readInline(b.text) });
}
