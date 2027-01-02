# michaelClucas.github.io
Personal website of Michael Lucas

## Blog

One Markdown file per post. The file name becomes the address: `posts/stokes-theorem.md` is published at `/blog/stokes-theorem/`.

The easiest way to write is the editor at [/blog/edit/](https://michaelclucas.github.io/blog/edit/): Markdown on one side, a live preview on the other, and buttons to save a draft, publish, update or unpublish. It commits to `main` with a fine-grained GitHub token (this repository only, Contents: Read and write) that you paste in once. The token stays in your browser and is never in this repository. Add images by uploading them to `posts/images/` on GitHub.

The same thing by hand:

1. **Draft:** copy `posts/drafts/_template.md` to `posts/drafts/your-post.md` and write. Drafts are not put on the site, but this repository is public, so anyone can read them on GitHub.
2. **Publish:** move the file to `posts/` on `main`. On github.com, edit the file and remove `drafts/` from its path. The site updates itself after the commit.

Math is LaTeX: `$...$` inline, `$$...$$` for display (rendered by [KaTeX](https://katex.org/docs/supported)). Write a literal dollar sign as `\$`. Images go in `posts/images/`.

If a post has invalid LaTeX, a missing image, title or date, the build fails, names the file, and leaves the live site as it was.

The RSS feed is `/blog/feed.xml`.

Preview locally, drafts included: `npm install`, then `npm run preview`.

Deployment is `.github/workflows/site.yml`, which needs Settings → Pages → Build and deployment → Source set to **GitHub Actions**.
