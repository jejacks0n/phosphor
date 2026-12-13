import { parseArticle } from './articles.js';
import { readArticle } from './markdown.js';

// HELP's index and articles, fetched from the app's own origin once a page load each. A failure isn't kept, so Retry
// fetches again. The host answers any path with index.html (200), so an article without front matter is a failure.
const cache = new Map();

function once(path, read) {
  if (!cache.has(path)) {
    cache.set(path, fetch(`${import.meta.env.BASE_URL}help/${path}`).then((res) => {
      if (!res.ok) throw new Error(`help/${path}: ${res.status}`);
      return read(res);
    }).catch((error) => {
      cache.delete(path);
      throw error;
    }));
  }
  return cache.get(path);
}

export const loadIndex = () => once('index.json', (res) => res.json());

export const loadArticle = (id) => once(`${id}.md`, async (res) => {
  const { meta, body } = parseArticle(id, await res.text());
  return { meta, blocks: readArticle(body) };
});

// Everything fetched forgotten (the tests' fresh start).
export const forgetHelp = () => cache.clear();
