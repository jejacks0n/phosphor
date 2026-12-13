import { describe, expect, it } from 'vitest';
import { readArticle } from '../../src/help/markdown.js';

describe('readArticle', () => {
  it('splits headings, lists and paragraphs', () => {
    const blocks = readArticle('## Size\nOne\ntwo\n\n- a\n- `b`\n\nLast');
    expect(blocks).toEqual([
      { kind: 'heading', inline: [{ text: 'Size' }] },
      { kind: 'paragraph', inline: [{ text: 'One two' }] },
      { kind: 'list', items: [[{ text: 'a' }], [{ code: 'b' }]] },
      { kind: 'paragraph', inline: [{ text: 'Last' }] },
    ]);
  });

  it('reads bold, keys, icons and links; only help: and https: make links', () => {
    const [p] = readArticle('**Size** and [[B]] and {{bake}} then [Levels](help:levels) and [x](javascript:alert(1)) [y](https://a.b/c) [z](help:../x)');
    expect(p.inline).toEqual([
      { bold: 'Size' }, { text: ' and ' }, { key: 'B' }, { text: ' and ' }, { icon: 'bake' }, { text: ' then ' },
      { link: 'Levels', href: 'help:levels', article: 'levels' }, { text: ' and ' },
      { text: 'x' }, { text: ' ' },
      { link: 'y', href: 'https://a.b/c' }, { text: ' ' }, { text: 'z' },
    ]);
  });

  it('links an article whose id has capitals, like a setting key', () => {
    expect(readArticle('[x](help:patternLight)')[0].inline).toEqual([{ link: 'x', href: 'help:patternLight', article: 'patternLight' }]);
  });

  it('keeps a ) inside an https address, and refuses an upper-case help:', () => {
    expect(readArticle('[x](https://a.b/c_(d)) [y](HELP:abc)')[0].inline).toEqual([
      { link: 'x', href: 'https://a.b/c_(d)' }, { text: ' ' }, { text: 'y' }]);
  });

  it('leaves markup and invalid icon tokens as text', () => {
    expect(readArticle('an **open bold')[0].inline).toEqual([{ text: 'an **open bold' }]);
    expect(readArticle('<script>x</script>')[0].inline).toEqual([{ text: '<script>x</script>' }]);
    expect(readArticle('{{bad icon}} and {{}}')[0].inline).toEqual([{ text: '{{bad icon}} and {{}}' }]);
  });
});
