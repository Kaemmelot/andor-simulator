/* 12: the ~30 help modals leave the message catalogue for per-topic per-locale
   Markdown with a 30-line renderer. This is that renderer — no `marked`, no
   `markdown-it`, because the copy it renders is ours and its subset is known:
   headings, paragraphs, lists, emphasis, inline code. */

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

const inline = (s) =>
  esc(s)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>');

export function render(src) {
  const out = [];
  let list = null;
  for (const raw of src.split('\n')) {
    const line = raw.trimEnd();
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    const li = /^[-*]\s+(.*)$/.exec(line);
    if (li) {
      if (!list) { list = []; }
      list.push('<li>' + inline(li[1]) + '</li>');
      continue;
    }
    if (list) { out.push('<ul>' + list.join('') + '</ul>'); list = null; }
    if (!line) continue;
    if (h) { out.push('<h' + h[1].length + '>' + inline(h[2]) + '</h' + h[1].length + '>'); continue; }
    out.push('<p>' + inline(line) + '</p>');
  }
  if (list) out.push('<ul>' + list.join('') + '</ul>');
  return out.join('');
}

/* Lazy, per topic and per locale — so no help copy is in the initial bundle
   and each topic is its own chunk. That is the interesting half for the
   budget: the catalogue is precached but never parsed at start-up. */
const topics = import.meta.glob('../help/*.md', { query: '?raw', import: 'default' });

export async function loadTopic(key, locale) {
  const path = `../help/${key}.${locale}.md`;
  const loader = topics[path] || topics[`../help/${key}.de.md`];
  if (!loader) return '';
  return render(await loader());
}

export const topicCount = Object.keys(topics).length;
