// A plugin's about (manifest.js) read into blocks for its detail view, each shown as text: a heading (a line starting
// "## "), a list (lines starting "- ", together), or a paragraph (the other lines up to a blank one, joined by spaces).
export function aboutBlocks(about) {
  const blocks = [];
  let open = null; // the paragraph or list the next line may join
  for (const raw of about.split('\n')) {
    const line = raw.trim();
    if (!line) open = null;
    else if (line.startsWith('## ')) { blocks.push({ kind: 'heading', text: line.slice(3).trim() }); open = null; }
    else if (line.startsWith('- ')) {
      if (open?.kind !== 'list') blocks.push(open = { kind: 'list', items: [] });
      open.items.push(line.slice(2).trim());
    } else if (open?.kind === 'paragraph') open.text += ` ${line}`;
    else blocks.push(open = { kind: 'paragraph', text: line });
  }
  return blocks;
}
