// The HELP tab's articles (public/help/*.md): front matter read, the index built from them (by vite.config.js's
// helpIndex, served at /help/index.json) and searched. Only relative imports here: the build reads this file directly in Node.
import { HELP_ICONS } from './icons.js';
export const HELP_GROUPS = [
  { id: 'start', title: 'Getting started' },
  { id: 'tools', title: 'Tools' },
  { id: 'layers', title: 'Layers' },
  { id: 'preview', title: 'The Preview' },
  { id: 'sliders', title: 'Sliders' },
  { id: 'characters', title: 'Characters and fonts' },
  { id: 'colors', title: 'Colors and palettes' },
  { id: 'vector', title: 'Vector' },
  { id: 'animation', title: 'Animation' },
  { id: 'files', title: 'Saving, exporting and files' },
  { id: 'social', title: 'SOCIAL and rooms' },
  { id: 'why', title: "Why didn't that work?" },
  { id: 'more', title: 'More' },
];

// Where each video lives (the owner fills these in); an empty one means no video cards yet.
export const VIDEOS = { walkthrough: '' };

const list = (value) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
const seconds = (clock) => clock.split(':').reduce((sum, n) => sum * 60 + Number(n), 0);

export function parseArticle(id, text) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(text);
  if (!match) throw new Error(`${id}: no front matter`);
  const fields = {};
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(':');
    if (at > 0) fields[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  for (const key of ['title', 'group', 'summary']) if (!fields[key]) throw new Error(`${id}: no ${key}`);
  if (!HELP_GROUPS.some((g) => g.id === fields.group)) throw new Error(`${id}: unknown group "${fields.group}"`);
  const meta = { title: fields.title, group: fields.group, summary: fields.summary, keywords: list(fields.keywords), related: list(fields.related), order: Number(fields.order) || 0 };
  if (fields.video?.startsWith('https://')) meta.video = { url: fields.video }; // the article's own video, from its start
  else if (fields.video) {
    const [name, clock] = fields.video.split('@');
    if (!name || !/^\d+:[0-5]\d$/.test(clock ?? '')) throw new Error(`${id}: video "${fields.video}" is not name@m:ss or an https:// address`);
    meta.video = { name, at: seconds(clock) };
  }
  if (fields.doc && !fields.doc.startsWith('https://')) throw new Error(`${id}: doc "${fields.doc}" is not an https:// address`);
  for (const key of ['poster', 'chapter', 'doc']) if (fields[key]) meta[key] = fields[key];
  return { id, meta, body: match[2] };
}

export function buildIndex(files) {
  const parsed = files.map(({ id, text }) => parseArticle(id, text));
  const ids = new Set();
  for (const { id } of parsed) {
    if (ids.has(id)) throw new Error(`${id}: duplicate id`);
    ids.add(id);
  }
  const articles = {};
  for (const { id, meta, body } of parsed) {
    for (const other of meta.related) if (!ids.has(other)) throw new Error(`${id}: related "${other}" is no article`);
    for (const [, other] of body.matchAll(/\]\(help:([A-Za-z0-9-]+)\)/g)) if (!ids.has(other)) throw new Error(`${id}: link "help:${other}" is no article`);
    for (const [, icon] of body.matchAll(/\{\{([A-Za-z0-9-]+)\}\}/g)) if (!Object.hasOwn(HELP_ICONS, icon)) throw new Error(`${id}: icon "{{${icon}}}" is unknown`);
    articles[id] = { title: meta.title, group: meta.group, summary: meta.summary, keywords: meta.keywords, related: meta.related, ...(meta.video && { video: meta.video }), ...(meta.poster && { poster: meta.poster }), ...(meta.chapter && { chapter: meta.chapter }), ...(meta.doc && { doc: meta.doc }), headings: body.split(/\r?\n/).filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim()) };
  }
  const groups = HELP_GROUPS.map((g) => ({
    ...g,
    articles: parsed.filter((a) => a.meta.group === g.id)
      .sort((a, b) => a.meta.order - b.meta.order || a.meta.title.localeCompare(b.meta.title))
      .map(({ id, meta }) => ({ id, title: meta.title, summary: meta.summary, order: meta.order })),
  })).filter((g) => g.articles.length);
  return { groups, articles };
}

export function videoUrl(video, videos = VIDEOS) {
  if (video.url) return video.url;
  const url = videos[video.name];
  return url ? `${url}${url.includes('?') ? '&' : '?'}t=${video.at}` : null;
}

export function searchIndex(index, query) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const found = [];
  for (const [id, a] of Object.entries(index.articles)) {
    const title = a.title.toLowerCase();
    const text = [title, a.summary, ...a.keywords, ...a.headings, a.chapter ?? ''].join('\n').toLowerCase();
    if (words.every((w) => text.includes(w))) found.push({ hit: { id, title: a.title, summary: a.summary, group: a.group }, first: words.every((w) => title.includes(w)) });
  }
  return found.sort((a, b) => b.first - a.first).map((f) => f.hit);
}
