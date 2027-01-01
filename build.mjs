// Builds the whole site into _site/: index.html and other root files are copied as they are,
// and each posts/*.md becomes a page under /blog/. Pass --drafts to include posts/drafts/ (local preview only).
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import markdownIt from 'markdown-it';
import katex from 'katex';
import katexPlugin from '@vscode/markdown-it-katex';

const SITE = 'https://michaelclucas.github.io';
const OUT = '_site';
const NOT_PUBLISHED = new Set(['.git', '.github', '.gitignore', 'node_modules', OUT, 'posts', 'build.mjs', 'package.json', 'package-lock.json', 'README.md']);
const withDrafts = process.argv.includes('--drafts');

const errors = [];
let current = '';

const md = markdownIt({ html: true, linkify: true, typographer: true });
md.use(katexPlugin.default ?? katexPlugin, {
  enableBareBlocks: true,
  enableFencedBlocks: true,
  katex: {
    renderToString(tex, opts) {
      try {
        return katex.renderToString(tex, { ...opts, throwOnError: true, strict: 'ignore' });
      } catch (e) {
        errors.push(`${current}: ${e.message}`);
        throw e;
      }
    }
  }
});
// posts/images/x.png is written as images/x.png in a post, or ../images/x.png in a draft
const defaultImage = md.renderer.rules.image;
md.renderer.rules.image = (tokens, i, ...rest) => {
  const src = tokens[i].attrGet('src').replace(/^(\.\.?\/)*images\//, '/blog/images/');
  if (src.startsWith('/blog/images/') && !existsSync('posts/images/' + decodeURIComponent(src.slice(13)))) errors.push(`${current}: image not found: ${src.slice(6)}`);
  tokens[i].attrSet('src', src);
  return defaultImage(tokens, i, ...rest);
};

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function readPosts(dir, draft) {
  return readdirSync(dir).filter(f => f.endsWith('.md') && !f.startsWith('_')).map(f => {
    current = `${dir}/${f}`;
    const text = readFileSync(current, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    const m = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
    // Plain "key: value" lines, so titles may contain colons and backslashes without quoting
    const meta = Object.fromEntries((m?.[1] ?? '').split('\n').flatMap(l => {
      const kv = l.match(/^(\w+):\s*(.*?)\s*$/);
      return kv ? [[kv[1].toLowerCase(), kv[2].replace(/^(["'])(.*)\1$/, '$2')]] : [];
    }));
    const slug = f.slice(0, -3).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const date = new Date(`${meta.date}T12:00:00Z`);
    const validDate = /^\d{4}-\d\d-\d\d$/.test(meta.date ?? '') && !isNaN(date);
    if (!meta.title) errors.push(`${current}: needs a "title:" line between the --- lines at the top`);
    if (!validDate) errors.push(`${current}: needs a "date: YYYY-MM-DD" line between the --- lines at the top`);
    if (!slug || slug === 'images') errors.push(`${current}: rename the file, its name becomes the post's address`);
    const title = meta.title ?? '';
    const description = meta.description ?? '';
    return {
      file: current, slug, draft, title, description,
      date: validDate ? date : new Date(0),
      titleHtml: md.renderInline(title),
      descriptionHtml: md.renderInline(description),
      body: md.render(m ? text.slice(m[0].length) : text)
    };
  });
}

const posts = [...readPosts('posts', false), ...(withDrafts ? readPosts('posts/drafts', true) : [])]
  .sort((a, b) => b.date - a.date || a.slug.localeCompare(b.slug));
posts.forEach((p, i) => {
  const first = posts.findIndex(q => q.slug === p.slug);
  if (first !== i) errors.push(`${p.file}: same address as ${posts[first].file}, rename one of them`);
});

// The look and the page list come from index.html, so the blog follows any change made there
const index = readFileSync('index.html', 'utf8');
const style = index.match(/<style>([\s\S]*?)<\/style>/)?.[1];
const fonts = index.match(/<link href="https:\/\/fonts\.googleapis\.com[^>]*>/)?.[0];
const icon = style?.match(/--logo:url\(([^)]*)\)/)?.[1];
const pages = [...(index.match(/const PAGES=\[([\s\S]*?)\n\];/)?.[1] ?? '').matchAll(/\{id:'(\w+)',\s*t:'([^']+)'/g)].map(([, id, t]) => ({ id, t }));
if (!style || !fonts || !icon || !pages.some(p => p.id === 'blog')) errors.push('index.html: could not find its <style>, fonts, --logo or PAGES list, which the blog reuses');

if (errors.length) {
  console.error('Nothing was built. Fix these first:\n' + [...new Set(errors)].map(e => '  ' + e).join('\n'));
  process.exit(1);
}

const BLOG_CSS = `
.post{max-width:68ch;font-size:18px;line-height:1.7;overflow-wrap:break-word}
.post h1,.bloghead{font:900 clamp(32px,4.6vw,48px)/1.1 var(--sans);margin:0 0 10px}
.post h2{font:900 clamp(22px,2.6vw,28px)/1.2 var(--sans);margin:44px 0 10px}
.post h3{font:800 19px/1.3 var(--sans);margin:32px 0 8px}
.post img{max-width:100%;height:auto;border-radius:6px}
.post blockquote{margin:22px 0;padding:2px 0 2px 20px;border-left:2px solid var(--acc);color:var(--muted)}
.post code{font-size:.86em;background:var(--bg2);padding:2px 5px;border-radius:3px}
.post pre{overflow-x:auto;padding:16px 18px;background:var(--bg2);border:1px solid var(--line);border-radius:6px;line-height:1.5}
.post pre code{background:none;padding:0}
.post table{display:block;overflow-x:auto;border-collapse:collapse}
.post th,.post td{padding:6px 14px;border:1px solid var(--line);text-align:left}
.post hr{border:0;border-top:1px solid var(--line);margin:36px 0}
.post .katex-block{overflow-x:auto;overflow-y:hidden;padding:4px 0}
.post .katex-display>.katex>.katex-html{min-width:max-content}
.post .katex-display>.katex>.katex-html:has(>.katex-tag){padding:0 3em}
.postdate{font:300 14px var(--sans);color:var(--dim);margin:0 0 28px}
.posts{display:grid;gap:16px;max-width:760px}
.posts a{display:block;padding:20px 24px;color:var(--ink);text-decoration:none;transition:border-color .2s}
.posts a:hover{border-color:var(--acc)}
.posts h2{margin:0;font-size:25px;line-height:1.25;font-weight:400}
.posts p{margin:8px 0 0;color:var(--muted)}
.posts .postdate{margin:4px 0 0;color:var(--dim)}
`;
const when = p => new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(p.date) + (p.draft ? ' · Draft' : '');

const layout = ({ title, description, path, type, main, edges }) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Michael Lucas</title>
${description ? `<meta name="description" content="${esc(description)}">\n<meta property="og:description" content="${esc(description)}">\n` : ''}<meta property="og:title" content="${esc(title)}">
<meta property="og:type" content="${type}">
<meta property="og:url" content="${SITE}${path}">
<link rel="canonical" href="${SITE}${path}">
<link rel="alternate" type="application/rss+xml" title="Michael Lucas: Blog" href="/blog/feed.xml">
<link rel="icon" href="${icon}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
${fonts}
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@${katex.version}/dist/katex.min.css" crossorigin="anonymous">
<style>${style}${BLOG_CSS}</style>
</head>
<body class="paged">
<div class="veil" aria-hidden="true"></div>
<div id="pageview">
  <header class="bar"><div class="in">
    <a class="home" href="/" aria-label="Back to the graph"><span class="logo" aria-hidden="true"></span><span>Michael Lucas</span></a>
    <nav class="chain" id="chain" aria-label="Pages">${pages.map(p => `<a href="${p.id === 'blog' ? '/blog/' : '/#' + p.id}"${p.id === 'blog' ? ' aria-current="page"' : ''} aria-label="${p.t}" title="${p.t}"><i></i><span>${p.t}</span></a>`).join('')}</nav>
  </div></header>
  <main>
${main}
    <div class="edges"><h3>Connected nodes</h3><div>${edges.map(([href, t]) => `<a href="${href}"><i></i>${t}</a>`).join('')}</div></div>
  </main>
  <footer><span>© ${new Date().getFullYear()} Michael Lucas</span><span>Phoenix, Arizona</span></footer>
</div>
</body>
</html>
`;

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/blog`, { recursive: true });
for (const f of readdirSync('.')) if (!NOT_PUBLISHED.has(f)) cpSync(f, `${OUT}/${f}`, { recursive: true });
cpSync('posts/images', `${OUT}/blog/images`, { recursive: true });

for (const p of posts) {
  mkdirSync(`${OUT}/blog/${p.slug}`);
  writeFileSync(`${OUT}/blog/${p.slug}/index.html`, layout({
    title: p.title, description: p.description, path: `/blog/${p.slug}/`, type: 'article',
    main: `<article class="post"><h1>${p.titleHtml}</h1><p class="postdate">${when(p)}</p>\n${p.body}</article>`,
    edges: [['/blog/', 'All posts'], ['/', 'Whole graph']]
  }));
}

writeFileSync(`${OUT}/blog/index.html`, layout({
  title: 'Blog', description: '', path: '/blog/', type: 'website',
  main: `<div class="ph"><span class="node"></span><h1 class="bloghead" style="margin:0">Blog</h1></div>
<div class="posts" style="margin-top:28px">${posts.map(p => `<a class="panel" href="/blog/${p.slug}/"><h2>${p.titleHtml}</h2><p class="postdate">${when(p)}</p>${p.description ? `<p>${p.descriptionHtml}</p>` : ''}</a>`).join('\n') || '<p>No posts yet.</p>'}</div>`,
  edges: [['/blog/feed.xml', 'RSS feed'], ['/', 'Whole graph']]
}));

writeFileSync(`${OUT}/blog/feed.xml`, `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom"><channel>
<title>Michael Lucas: Blog</title>
<link>${SITE}/blog/</link>
<description>Posts by Michael Lucas</description>
<atom:link href="${SITE}/blog/feed.xml" rel="self" type="application/rss+xml"/>
${posts.map(p => `<item><title>${esc(p.title)}</title><link>${SITE}/blog/${p.slug}/</link><guid>${SITE}/blog/${p.slug}/</guid><pubDate>${p.date.toUTCString()}</pubDate>${p.description ? `<description>${esc(p.description)}</description>` : ''}</item>`).join('\n')}
</channel></rss>
`);
console.log(`Built ${posts.length} post(s) into ${OUT}/`);
