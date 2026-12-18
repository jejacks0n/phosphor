import { describe, it, expect } from 'vitest';
import { HELP_GROUPS, parseArticle, buildIndex, searchIndex, videoUrl } from '@/help/articles.js';

const article = (title, extra = '', group = 'sliders') => `---\ntitle: ${title}\ngroup: ${group}\nsummary: About ${title}.\n${extra}---\nBody.\n\n## Part one\n`;

describe('help articles', () => {
  it('parseArticle reads the front matter', () => {
    const text = '---\ntitle: Contrast\ngroup: sliders\nsummary: Spreads tones.\nkeywords: contrast, tones\nvideo: walkthrough@5:32\nrelated: brightness\n---\nThe body.\n';
    const { id, meta, body } = parseArticle('contrast', text);
    expect(id).toBe('contrast');
    expect(meta.keywords).toEqual(['contrast', 'tones']);
    expect(meta.video).toEqual({ name: 'walkthrough', at: 332 });
    expect(meta.related).toEqual(['brightness']);
    expect(body).toBe('The body.\n');
  });

  it('parseArticle refuses an unknown group and missing fields', () => {
    expect(() => parseArticle('contrast', article('Contrast', '', 'nope'))).toThrow(/contrast: .*group/);
    expect(() => parseArticle('x', '---\ngroup: tools\nsummary: s\n---\n')).toThrow(/x: .*title/);
    expect(() => parseArticle('x', '---\ntitle: T\ngroup: tools\n---\n')).toThrow(/x: .*summary/);
  });

  it('parseArticle refuses a video time that is not m:ss and a doc that is not https', () => {
    for (const video of ['walkthrough', 'walkthrough@5', 'walkthrough@5:3', 'walkthrough@x:yy']) expect(() => parseArticle('v', article('V', `video: ${video}\n`))).toThrow(/^v: /);
    expect(() => parseArticle('d', article('D', 'doc: docs/layers.md\n'))).toThrow(/^d: .*doc/);
    expect(parseArticle('d', article('D', 'doc: https://example.com/a.md#b\n')).meta.doc).toBe('https://example.com/a.md#b');
  });

  it('buildIndex groups articles in HELP_GROUPS order and sorts by order then title', () => {
    const { groups, articles } = buildIndex([
      { id: 'b', text: article('Beta', 'order: 2\n') },
      { id: 'a', text: article('Alpha', 'order: 2\n') },
      { id: 'c', text: article('Gamma', 'order: 1\n') },
      { id: 't', text: article('Tool', '', 'tools') },
    ]);
    expect(groups.map((g) => g.id)).toEqual(HELP_GROUPS.map((g) => g.id).filter((id) => id === 'tools' || id === 'sliders'));
    expect(groups.find((g) => g.id === 'sliders').articles.map((a) => a.id)).toEqual(['c', 'a', 'b']);
    expect(articles.a.headings).toEqual(['Part one']);
  });

  it("buildIndex refuses a related id that doesn't exist, and a duplicate id", () => {
    expect(() => buildIndex([{ id: 'a', text: article('A', 'related: ghost\n') }])).toThrow(/ghost/);
    expect(() => buildIndex([{ id: 'a', text: article('A') }, { id: 'a', text: article('B') }])).toThrow(/duplicate/);
  });

  it('buildIndex refuses a body link to an article that does not exist', () => {
    expect(() => buildIndex([{ id: 'a', text: article('A').replace('Body.', 'See [it](help:ghostKey).') }])).toThrow(/ghostKey/);
    expect(() => buildIndex([{ id: 'a', text: article('A').replace('Body.', 'See [it](help:a).') }])).not.toThrow();
  });

  it('buildIndex refuses an unknown inline icon token', () => {
    expect(() => buildIndex([{ id: 'a', text: article('A').replace('Body.', 'Click {{no-such-icon}}.') }])).toThrow(/no-such-icon/);
    expect(() => buildIndex([{ id: 'a', text: article('A').replace('Body.', 'Click {{bake}}.') }])).not.toThrow();
  });

  it('searchIndex matches every word, title matches first', () => {
    const index = buildIndex([
      { id: 'one', text: article('Dither', 'keywords: dither\n') },
      { id: 'two', text: article('Dither style') },
      { id: 'three', text: article('Other', 'keywords: dither style\n') },
    ]);
    expect(searchIndex(index, 'dith style').map((r) => r.id)).toEqual(['two', 'three']);
    expect(searchIndex(index, '')).toEqual([]);
    expect(searchIndex(index, '<b>')).toEqual([]);
  });

  it('videoUrl is null while the walkthrough has no address', () => {
    const video = { name: 'walkthrough', at: 332 };
    expect(videoUrl(video)).toBeNull();
    expect(videoUrl(video, { walkthrough: 'https://youtu.be/x' })).toBe('https://youtu.be/x?t=332');
    expect(videoUrl(video, { walkthrough: 'https://y.be/x?a=1' })).toBe('https://y.be/x?a=1&t=332');
  });

  it('an article\'s own video is its https:// address, and no other address', () => {
    const own = parseArticle('own', '---\ntitle: Own\ngroup: tools\nsummary: S.\nvideo: https://vimeo.com/1\n---\nBody.\n');
    expect(own.meta.video).toEqual({ url: 'https://vimeo.com/1' });
    expect(videoUrl(own.meta.video, {})).toBe('https://vimeo.com/1');
    expect(() => parseArticle('bad', '---\ntitle: Bad\ngroup: tools\nsummary: S.\nvideo: http://vimeo.com/1\n---\n')).toThrow(/https/);
  });
});
