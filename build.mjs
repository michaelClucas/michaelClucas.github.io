// Builds the whole site into _site/: index.html and other root files are copied as they are,
// and each posts/*.md becomes a page under /blog/. Pass --drafts to include posts/drafts/ (local preview only).
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { buildSync } from 'esbuild';
import { articleHtml, formatDate, katexVersion, renderPost } from './render.mjs';

const SITE = 'https://michaelclucas.github.io';
const OUT = '_site';
const NOT_PUBLISHED = new Set(['.git', '.github', '.gitignore', 'node_modules', OUT, 'posts', 'build.mjs', 'render.mjs', 'editor', 'package.json', 'package-lock.json', 'README.md']);
const withDrafts = process.argv.includes('--drafts');

const errors = [];

const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function readPosts(dir, draft) {
  return readdirSync(dir).filter(f => f.endsWith('.md') && !f.startsWith('_')).map(f => {
    const file = `${dir}/${f}`;
    const post = renderPost(f, readFileSync(file, 'utf8'), name => existsSync(`posts/images/${name}`));
    errors.push(...post.errors.map(e => `${file}: ${e}`));
    return { ...post, file, draft };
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
.post li.task{list-style:none}
.post li.task input{width:16px;height:16px;margin:0 8px 0 -24px;vertical-align:-2px;accent-color:var(--acc)}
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
const when = p => formatDate(p.date) + (p.draft ? ' · Draft' : '');

const layout = ({ title, description = '', path, type = 'website', main, edges = [], head = '' }) => `<!DOCTYPE html>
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
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@${katexVersion}/dist/katex.min.css" crossorigin="anonymous">
<style>${style}${BLOG_CSS}</style>${head}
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
${edges.length ? `    <div class="edges"><h3>Connected nodes</h3><div>${edges.map(([href, t]) => `<a href="${href}"><i></i>${t}</a>`).join('')}</div></div>
` : ''}  </main>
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
    main: `<article class="post">${articleHtml(p, p.draft)}</article>`,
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
// The editor at /blog/edit/. Its CSP allows only its own script and GitHub's API, because it holds a token.
mkdirSync(`${OUT}/blog/edit`);
buildSync({ entryPoints: ['editor/editor.mjs'], outfile: `${OUT}/blog/edit/editor.js`, bundle: true, minify: true, format: 'esm', target: 'es2022', logLevel: 'warning' });
const csp = (scripts, connect) => `<meta http-equiv="Content-Security-Policy" content="script-src ${scripts}; connect-src ${connect}; object-src 'none'; base-uri 'none'; form-action 'none'">`;
writeFileSync(`${OUT}/blog/edit/index.html`, layout({
  title: 'Edit', path: '/blog/edit/',
  head: `${csp("'self'", 'https://api.github.com')}\n<meta name="robots" content="noindex">\n<style>${readFileSync('editor/editor.css', 'utf8')}</style>\n<script type="module" src="editor.js"></script>`,
  main: readFileSync('editor/editor.html', 'utf8')
}));
writeFileSync(`${OUT}/blog/edit/preview.html`, layout({
  title: 'Preview', path: '/blog/edit/preview.html',
  head: `${csp("'none'", "'none'")}\n<meta name="robots" content="noindex">\n<style>.bar,footer{display:none}main{padding:24px}</style>`,
  main: '<article class="post"></article>'
}));
console.log(`Built ${posts.length} post(s) into ${OUT}/`);
