import { test, expect } from 'vitest';
import { aboutBlocks } from '../../src/plugins/about.js';

test('a plugin\'s about reads as paragraphs, headings and lists', () => {
  const about = [
    'Pipes draws pipes',
    'along your lines.',
    '',
    '## Where to find it',
    'Pick it in Characters.',
    '- Threshold: how strong.',
    '- Lines: which ones.',
    '',
    '',
    'A last word.',
  ].join('\n');
  expect(aboutBlocks(about)).toEqual([
    { kind: 'paragraph', text: 'Pipes draws pipes along your lines.' },
    { kind: 'heading', text: 'Where to find it' },
    { kind: 'paragraph', text: 'Pick it in Characters.' },
    { kind: 'list', items: ['Threshold: how strong.', 'Lines: which ones.'] },
    { kind: 'paragraph', text: 'A last word.' },
  ]);
});

test('a heading or a paragraph line ends a list; a dash with no space is a paragraph\'s', () => {
  expect(aboutBlocks('- one\n## Two\n- three\nfour\n-five')).toEqual([
    { kind: 'list', items: ['one'] },
    { kind: 'heading', text: 'Two' },
    { kind: 'list', items: ['three'] },
    { kind: 'paragraph', text: 'four -five' },
  ]);
});
