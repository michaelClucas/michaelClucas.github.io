// Turns one post's Markdown into HTML and lists its mistakes. Shared by build.mjs and the editor page,
// so the editor's preview and the published post can't differ.
import markdownIt from 'markdown-it';
import katex from 'katex';
import katexPlugin from '@vscode/markdown-it-katex';

export const katexVersion = katex.version;
const RESERVED = new Set(['', 'images', 'edit']);

let errors = [];
let hasImage = () => true;

const md = markdownIt({ html: true, linkify: true, typographer: true });
md.use(katexPlugin.default ?? katexPlugin, {
  enableBareBlocks: true,
  enableFencedBlocks: true,
  katex: {
    renderToString(tex, opts) {
      try {
        return katex.renderToString(tex, { ...opts, throwOnError: true, strict: 'ignore' });
      } catch (e) {
        errors.push(e.message);
        throw e;
      }
    }
  }
});
// posts/images/x.png is written as images/x.png in a post, or ../images/x.png in a draft
const defaultImage = md.renderer.rules.image;
md.renderer.rules.image = (tokens, i, ...rest) => {
  const src = tokens[i].attrGet('src').replace(/^(\.\.?\/)*images\//, '/blog/images/');
  if (src.startsWith('/blog/images/') && !hasImage(decodeURIComponent(src.slice(13)))) errors.push(`image not found: ${src.slice(6)}`);
  tokens[i].attrSet('src', src);
  return defaultImage(tokens, i, ...rest);
};

// "- [ ] item" and "- [x] item" become checkboxes
md.core.ruler.after('inline', 'task_list', ({ tokens, Token }) => {
  for (let i = 2; i < tokens.length; i++) {
    const first = tokens[i].children?.[0];
    const m = tokens[i].type === 'inline' && tokens[i - 2].type === 'list_item_open' && first?.type === 'text' && first.content.match(tokens[i].children.length > 1 ? /^\[([ xX])\]\s+/ : /^\[([ xX])\](?:\s+|$)/);
    if (!m) continue;
    first.content = first.content.slice(m[0].length);
    const box = new Token('html_inline', '', 0);
    box.content = `<input type="checkbox" disabled${m[1] === ' ' ? '' : ' checked'}> `;
    tokens[i].children.unshift(box);
    tokens[i - 2].attrJoin('class', 'task');
  }
});

export const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export const formatDate = date => new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(date);

// fileName is the post's file name without its folder; imageExists(name) says whether posts/images/name is there
export function renderPost(fileName, source, imageExists) {
  errors = [];
  hasImage = imageExists;
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const m = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  // Plain "key: value" lines, so titles may contain colons and backslashes without quoting
  const meta = Object.fromEntries((m?.[1] ?? '').split('\n').flatMap(l => {
    const kv = l.match(/^(\w+):\s*(.*?)\s*$/);
    return kv ? [[kv[1].toLowerCase(), kv[2].replace(/^(["'])(.*)\1$/, '$2')]] : [];
  }));
  const slug = slugify(fileName.replace(/\.md$/, ''));
  const date = new Date(`${meta.date}T12:00:00Z`);
  const validDate = /^\d{4}-\d\d-\d\d$/.test(meta.date ?? '') && !isNaN(date);
  const title = meta.title ?? '';
  const description = meta.description ?? '';
  if (!title) errors.push('needs a "title:" line between the --- lines at the top');
  if (!validDate) errors.push('needs a "date: YYYY-MM-DD" line between the --- lines at the top');
  if (RESERVED.has(slug)) errors.push("needs a different file name, which becomes the post's address");
  const post = {
    slug, title, description,
    date: validDate ? date : new Date(0),
    titleHtml: md.renderInline(title),
    descriptionHtml: md.renderInline(description),
    body: md.render(m ? text.slice(m[0].length) : text)
  };
  return { ...post, errors: [...new Set(errors)] };
}

export const articleHtml = (p, draft) =>
  `<h1>${p.titleHtml}</h1><p class="postdate">${+p.date ? formatDate(p.date) : ''}${draft ? ' · Draft' : ''}</p>\n${p.body}`;
