// The editor at /blog/edit/. It commits to main through GitHub's API with the token the owner pastes in.
import { articleHtml, renderPost, slugify } from '../render.mjs';

const API = 'https://api.github.com/repos/michaelClucas/michaelClucas.github.io';
const TOKEN = 'blog-editor-token';
const BACKUP = 'blog-editor-unsaved:';
const DRAFTS = 'posts/drafts/';
const POSTS = 'posts/';
const $ = id => document.getElementById(id);

let token = '';
let images = new Set();
let open = { path: null, saved: '', sha: null }; // path is null for a post that was never saved
let slugTouched = false;
let busy = false;

/* ---------- GitHub ---------- */
async function gh(path, { method = 'GET', body, raw } = {}) {
  const r = await fetch(API + path, {
    method, cache: 'no-store', body: body && JSON.stringify(body),
    headers: { Authorization: `Bearer ${token}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' }
  });
  if (!r.ok) {
    const message = {
      401: 'GitHub did not accept the token. It may have expired: sign out and create a new one.',
      403: "GitHub refused. Check that the token has Contents: Read and write on this site's repository.",
      404: 'GitHub could not find that.',
      409: 'The repository changed at the same moment. Try again.',
      422: 'The repository changed at the same moment. Try again.'
    }[r.status] ?? `GitHub answered with an error (${r.status}). Try again.`;
    throw Object.assign(new Error(message), { status: r.status });
  }
  return raw ? r.text() : r.json();
}
const head = async () => (await gh('/git/ref/heads/main')).object.sha;
const list = async (dir, ref) => {
  try { return (await gh(`/contents/${dir}?ref=${ref}`)).filter(f => f.type === 'file'); }
  catch (e) { if (e.status === 404) return []; throw e; }
};
const isPost = f => f.name.endsWith('.md') && !f.name.startsWith('_');

// Writes text to path as one commit, removing oldPath if the post moved. Refuses to overwrite work saved elsewhere.
async function commit(path, text, message) {
  const parent = await head();
  const [drafts, posts] = await Promise.all([list(DRAFTS.slice(0, -1), parent), list(POSTS.slice(0, -1), parent)]);
  const files = [...drafts, ...posts].filter(isPost);
  if (open.path && files.find(f => f.path === open.path)?.sha !== open.sha)
    throw new Error('This post was changed somewhere else since you opened it. Reload the page to compare. Your text is kept in this browser.');
  const slug = slugOf(path);
  if (files.some(f => f.path !== open.path && slugOf(f.path) === slug))
    throw new Error(`Another post already uses the address ${slug}. Choose a different one.`);
  const { tree: base } = await gh(`/git/commits/${parent}`);
  const tree = [{ path, mode: '100644', type: 'blob', content: text }];
  if (open.path && open.path !== path) tree.push({ path: open.path, mode: '100644', type: 'blob', sha: null });
  const { sha: newTree } = await gh('/git/trees', { method: 'POST', body: { base_tree: base.sha, tree } });
  const { sha } = await gh('/git/commits', { method: 'POST', body: { message, tree: newTree, parents: [parent] } });
  await gh('/git/refs/heads/main', { method: 'PATCH', body: { sha } });
  const saved = (await list(path.slice(0, path.lastIndexOf('/')), sha)).find(f => f.path === path);
  return saved.sha;
}

/* ---------- state ---------- */
const slugOf = path => slugify(path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, ''));
const isPublished = () => !!open.path && !open.path.startsWith(DRAFTS);
const backupKey = () => BACKUP + (open.path ?? 'new');
const dirty = () => $('source').value !== open.saved || (!!open.path && $('slug').value !== slugOf(open.path));
// Keeps the file's own name unless the address was changed
const fileName = () => open.path && $('slug').value === slugOf(open.path) ? open.path.slice(open.path.lastIndexOf('/') + 1) : slugify($('slug').value) + '.md';

function say(text, bad = false, link) {
  const s = $('status');
  s.textContent = text;
  s.classList.toggle('bad', bad);
  if (link) { const a = document.createElement('a'); a.href = link; a.textContent = 'Open it'; s.append(' ', a); }
}

let post;
function render() {
  if (!open.path && !slugTouched) {
    const title = $('source').value.match(/^title:[ \t]*(.*)$/m)?.[1] ?? '';
    $('slug').value = slugify(title);
  }
  post = renderPost($('slug').value + '.md', $('source').value, name => images.has(name));
  const article = $('preview').contentDocument?.querySelector('article');
  if (article) article.innerHTML = articleHtml(post, !isPublished());
  $('problems').replaceChildren(...post.errors.map(e => Object.assign(document.createElement('li'), { textContent: e })));
  buttons();
}
function buttons() {
  const live = isPublished();
  $('save').textContent = 'Save draft';
  $('save').hidden = live;
  $('publish').textContent = live ? 'Update live post' : 'Publish';
  $('unpublish').hidden = !live;
  $('slug').disabled = live || busy; // changing a live address would break links to it
  $('save').disabled = busy || !dirty() || !slugify($('slug').value);
  $('publish').disabled = busy || post.errors.length > 0 || (live && !dirty());
  $('unpublish').disabled = busy;
  $('discard').hidden = !dirty();
  $('discard').disabled = busy;
  $('picker').disabled = busy;
  $('source').readOnly = busy;
}
function changed() {
  if (dirty()) localStorage.setItem(backupKey(), JSON.stringify({ text: $('source').value, sha: open.sha }));
  else localStorage.removeItem(backupKey());
  render();
}

const template = () => `---\ntitle: \ndate: ${new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())}\ndescription: \n---\n\n`;

async function refresh() {
  const ref = await head();
  const [drafts, posts, pics] = await Promise.all([list('posts/drafts', ref), list('posts', ref), list('posts/images', ref)]);
  images = new Set(pics.map(f => f.name));
  const group = (label, files) => {
    const g = document.createElement('optgroup');
    g.label = label;
    g.append(...files.map(f => new Option(f.name.slice(0, -3), f.path)));
    return g;
  };
  $('picker').replaceChildren(new Option('New post', ''), group('Drafts', drafts.filter(isPost)), group('Published', posts.filter(isPost)));
  $('picker').value = open.path ?? '';
}

async function load(path) {
  if (path) {
    const dir = path.slice(0, path.lastIndexOf('/'));
    const ref = await head();
    const [text, files] = await Promise.all([gh(`/contents/${path.split('/').map(encodeURIComponent).join('/')}?ref=${ref}`, { raw: true }), list(dir, ref)]);
    open = { path, saved: text.replace(/\r\n/g, '\n'), sha: files.find(f => f.path === path).sha };
  } else open = { path: null, saved: template(), sha: null };
  slugTouched = false;
  const backup = JSON.parse(localStorage.getItem(backupKey()));
  $('source').value = backup?.text ?? open.saved;
  $('slug').value = path ? slugOf(path) : '';
  $('picker').value = path ?? '';
  if (!backup || backup.text === open.saved) say('');
  else if (backup.sha === open.sha) say('Restored your unsaved changes.');
  else say('Restored your unsaved changes, but this post was changed somewhere else since. Saving replaces that newer version. Discard changes shows it.', true);
  render();
}

/* ---------- actions ---------- */
async function run(label, action) {
  if (busy) return;
  busy = true; buttons(); say(label);
  try { await action(); }
  catch (e) { say(e instanceof TypeError ? 'Could not reach GitHub. Your text is still here.' : e.message, true); }
  finally { busy = false; buttons(); }
}
async function write(dir, verb, done, link) {
  const text = $('source').value, path = dir + fileName(), oldKey = backupKey();
  const sha = await commit(path, text, `${verb}: ${post.title || slugOf(path)}`);
  localStorage.removeItem(oldKey);
  open = { path, saved: text, sha };
  $('slug').value = slugOf(path);
  render();
  say(done, false, link && `/blog/${slugOf(path)}/`);
  await refresh().catch(() => {}); // the save itself already succeeded
}
const saveDraft = () => run('Saving…', () => write(DRAFTS, 'Save draft', 'Draft saved.'));

$('save').onclick = saveDraft;
$('publish').onclick = () => run('Publishing…', () => write(POSTS, isPublished() ? 'Update post' : 'Publish post', 'Sent to the site. It is usually live in a minute or two.', true));
$('unpublish').onclick = () => run('Unpublishing…', () => write(DRAFTS, 'Unpublish post', 'Moved back to drafts. It leaves the site in a minute or two.'));
$('discard').onclick = () => {
  if (!confirm('Discard your unsaved changes?')) return;
  localStorage.removeItem(backupKey());
  $('source').value = open.saved;
  $('slug').value = open.path ? slugOf(open.path) : '';
  slugTouched = false;
  say('');
  render();
};
$('source').oninput = changed;
$('slug').oninput = () => { slugTouched = true; changed(); };
$('slug').onchange = () => { $('slug').value = slugify($('slug').value); changed(); };
$('picker').onchange = () => { const path = $('picker').value || null; run('Opening…', () => load(path)).then(() => { $('picker').value = open.path ?? ''; }); };
$('preview').onload = () => post && render();
addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); if (!$('editor').hidden && !$('save').hidden && !$('save').disabled) saveDraft(); }
});

/* ---------- sign in ---------- */
const store = { get: () => sessionStorage.getItem(TOKEN) ?? localStorage.getItem(TOKEN), clear() { sessionStorage.removeItem(TOKEN); localStorage.removeItem(TOKEN); } };
async function start() {
  await refresh();
  await load(null);
  $('signin').hidden = true; $('editor').hidden = false;
}
$('signin').onsubmit = async e => {
  e.preventDefault();
  token = $('token').value.trim();
  $('signinStatus').textContent = 'Checking…';
  try {
    // A public repository can be read with any token, so check that this one can write
    if (!(await gh('')).permissions?.push) throw new Error("This token's account can't write to the site's repository.");
    await start();
    ($('remember').checked ? localStorage : sessionStorage).setItem(TOKEN, token);
    $('token').value = ''; $('signinStatus').textContent = '';
  } catch (err) { token = ''; $('signinStatus').textContent = err instanceof TypeError ? 'Could not reach GitHub.' : err.message; }
};
$('signout').onclick = () => { store.clear(); location.reload(); };

token = store.get() ?? '';
if (token) start().catch(e => { $('signin').hidden = false; $('signinStatus').textContent = e.message; });
else $('signin').hidden = false;
