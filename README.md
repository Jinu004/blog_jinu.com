# jinujoy-blog

Personal website of Jinu Joy: a 3D home page, projects and a journal. A static site built with [Astro](https://astro.build) and [Three.js](https://threejs.org): Markdown content, an RSS feed and a sitemap, plain CSS, self-hosted fonts, no tracking, no cookies and no third-party requests.

This folder is separate from the ReceptionAI repo and lives in its own Git repository.

## Where to change things

| To change | Edit |
| --- | --- |
| Name, role, tagline, About text, "Currently exploring", links | `src/config.ts` |
| Projects on the home page | `src/content/projects/*.md` |
| Journal posts | `src/content/blog/*.md` |
| The six workshop topics | the `benches` list in `src/components/Workshop.astro` |
| Journal categories | `src/lib/categories.ts` |
| Colours, type sizes, spacing | the tokens at the top of `src/styles/global.css` |
| Portrait | `src/assets/portrait.jpg` (pages) and `public/jinu.jpeg` (search engines) |

**Any link left as `''` in `src/config.ts` is hidden everywhere.** `linkedin`, `github`, `instagram` and `email` are empty now; fill one in and it appears on the Contact section. `whatsapp` is set to `919633207915` (91 + 96332 07915).

## Projects

Each file in `src/content/projects/` is one project, shown in file-name order:

```yaml
---
title: Embedded systems
category: Electronics / IoT
description: One or two sentences, at most 160 characters.
tech: [Microcontrollers, Sensors]
visual: board          # chat, board, print or tray
hint: Move towards the sensor and the LEDs respond.   # optional
link: https://example.com                             # optional
---
```

Write text below the second `---` and the project gets its own page at `/work/<name>`, linked from the home page. Without text there is no page. Only ReceptionAI has one so far.

## Code

| Path | Purpose |
| --- | --- |
| `src/pages/` | `/`, `/blog`, `/blog/<slug>`, `/about`, `/contact`, `/work/<name>`, `/tags/<tag>`, 404, RSS and robots.txt. |
| `src/layouts/BaseLayout.astro` | The page shell: head, skip link, header, main, footer. |
| `src/components/BaseHead.astro` | Title, description, canonical, Open Graph, X card, icons, structured data. |
| `src/components/Hero.astro`, `Projects.astro`, `Workshop.astro`, `Closing.astro` | Home page sections. |
| `src/components/ChatDemo.astro` | The sample booking conversation. |
| `src/components/Entry.astro` | One journal entry in a list. |
| `src/scripts/home.ts` | Loads the 3D scenes when they are needed and ties them to scrolling. |
| `src/scripts/bats.ts` | The bats that cross the screen now and then, on every page. |
| `src/three/stage.ts` | Shared 3D runtime: lighting, resolution, pausing, clean-up. |
| `src/three/haunt.ts`, `board.ts`, `print.ts`, `tray.ts` | The haunted opening (stars, a clouded moon, a pine forest in fog, a hooded spectre made of mist, and bats), the circuit board, the 3D print and the parts tray. All modelled in code, no model files. |
| `src/lib/` | Loading posts and projects, dates, tags, links, structured data. |
| `public/_redirects` | Cloudflare redirects: `/work` to the projects, `/journal` to `/blog`. |
| `astro.config.mjs` | Site URL, sitemap, URL style, code highlighting, image alt-text check. |
| `wrangler.jsonc` | Cloudflare deploy settings. |

### How the 3D behaves

- Text is on screen first. Three.js loads after the page, and each project scene loads shortly before it scrolls into view.
- Scenes draw only while visible. Resolution is capped and drops further if frames get slow. Phones get simpler geometry and no shadows.
- With reduced motion, data saver, no WebGL or no JavaScript, the home page shows a still picture of the spectre and bats (`src/assets/haunt.webp`) and a short, normal page. Reduced motion also stops the film grain and the bats crossing the screen.

### The haunted design

The site was redesigned around a haunted night scene in December 2026. The earlier design, built around a 3D motor, is kept in Git under the tag `design-motor`; `git checkout design-motor` shows it, and `git diff design-motor` shows what changed.

### Fonts

Geist for the interface, Newsreader italic for headings and Newsreader for the body of journal posts, both served from this site through `@fontsource-variable`.

## Icons

`public/favicon.png` (192 × 192, made from the photo) and `public/favicon.ico` (16, 32 and 48 px) are used for the browser tab, Google results and the Apple touch icon. Without them, `public/favicon.svg` is used. Google picks up a new icon only after it recrawls the site, which can take days to a few weeks.

## Categories and tags

Every post has one `category`: `clinic-diaries` (the default), `clinic-tips`, `building-receptionai` or `workshop` (for electronics, printing and other builds). A filter appears on `/blog` once a published post uses it, and can be linked directly, for example `/blog?category=clinic-diaries`.

Tags are optional. Each tag used by a published post gets a page at `/tags/<tag>`.

## Featured post and covers

The large entry at the top of the journal is the newest post. To pin another one, add `featured: true` to its frontmatter.

A cover is optional. Put a 16:9 image (for example 1200 × 675) in `public/images/` and add:

```yaml
cover:
  src: /images/front-desk.jpg
  alt: Front desk of a small clinic with an appointment book
```

It is also used when the post is shared.

## Placeholder posts

`03-placeholder-…`, `04-placeholder-…` and `05-placeholder-…` in `src/content/blog/` exist only to judge the design. They are drafts (visible in `npm run dev` only) and contain no real facts. Replace or delete them.

## Add a post

1. Create a file in `src/content/blog/`, for example `03-what-a-front-desk-told-me.md`. The address becomes `/blog/what-a-front-desk-told-me` (a leading number is dropped).
2. Start it with frontmatter:

   ```yaml
   ---
   title: What a front desk told me
   description: One or two sentences, at most 160 characters.
   date: 2026-12-01
   category: clinic-diaries
   tags: [clinics]
   draft: true
   ---
   ```

3. Write the post in Markdown below it. Use `##` for section headings.
4. Preview it with `npm run dev` (drafts show there with a "Draft" badge).
5. When it is ready, set `draft: false`, set `date` to the publishing day, then commit and push.

Rules checked by the build: `title`, `description` (max 160 characters) and `date` are required; `updated`, `category`, `cover`, `tags` and `draft` are optional. The description is the summary shown in lists, and reading time is calculated from the word count. Every image needs alt text: `![what the image shows](./images/photo.jpg)`. Keep images in `src/content/blog/images/` and use relative paths so Astro can size them.

The draft post `00-how-to-add-a-post.md` explains this too and can be read in dev mode.

**Drafts:** a post with `draft: true` is left out of the production build completely: home page, blog list, RSS, sitemap and its own page.

## Run it locally

You need Node.js 20 or newer (22 recommended).

```powershell
cd D:\jinujoy-blog
```

```powershell
npm install
```

```powershell
npm run dev
```

Then open the address it prints (usually `http://localhost:4321`).

To check the production version (drafts hidden):

```powershell
npm run build
```

```powershell
npm run preview
```

Astro's command-line tool sends anonymous usage data by default. The website itself does not. To turn the CLI telemetry off on your machine:

```powershell
npx astro telemetry disable
```

## Deploy to Cloudflare Pages

1. **Create a new, empty GitHub repository for this folder** (for example `jinujoy-blog`). Do **not** use the ReceptionAI repository.
2. Push this folder to it:

   ```powershell
   cd D:\jinujoy-blog
   ```

   ```powershell
   git init
   ```

   ```powershell
   git add .
   ```

   ```powershell
   git commit -m "First version of the blog"
   ```

   ```powershell
   git branch -M main
   ```

   ```powershell
   git remote add origin https://github.com/<your-github-username>/jinujoy-blog.git
   ```

   ```powershell
   git push -u origin main
   ```

3. In the Cloudflare dashboard, go to **Workers & Pages → Create → Pages → Connect to Git** and pick the new repository.
4. Build settings:
   - Framework preset: Astro (or None)
   - Build command: `npm run build`
   - Build output directory: `dist`
   - If Cloudflare asks for a Node version, add an environment variable `NODE_VERSION` = `22`. (The `.node-version` file already asks for 22.)
5. Deploy. You get a `*.pages.dev` address to check everything.
6. **Add the custom domain:** in the Pages project, open **Custom domains → Set up a custom domain** and enter the domain from `siteUrl`.

### DNS at BigRock

Pick one of these two options:

- **Option A: keep DNS at BigRock.** In BigRock's DNS management panel for the blog's domain, add the CNAME record exactly as Cloudflare shows it (name and target, usually your `*.pages.dev` address). Note: Cloudflare only allows a CNAME setup for a subdomain such as `www.jinujoy.com` or `blog.jinujoy.com`. For the bare domain (`jinujoy.com`) Cloudflare requires Option B.
- **Option B: move the domain's DNS to Cloudflare.** Add the domain as a site in Cloudflare, then in BigRock change that domain's nameservers to the two Cloudflare shows you. After it is active, connect the custom domain in Pages and Cloudflare creates the record for you. Before switching, copy across any existing records (for example email) that the domain already uses.

> **Warning: never touch the DNS records of `receptionai.in`.** Only change DNS for the blog's own domain. Editing `receptionai.in` records could take the ReceptionAI website, WhatsApp webhooks or email offline.

After every push to `main`, Cloudflare Pages rebuilds and publishes the site automatically.

## Social sharing image

Link previews on WhatsApp, Facebook, X and LinkedIn need a PNG or JPG; most of them ignore SVG.

`public/og-default.png` (1200 × 630: the name, the spectre and the bats under the moon) is the default sharing image, set by `ogImage` in `src/config.ts`, with its description in `ogImageAlt`. A post with a `cover` uses its cover instead. To replace it, save a new 1200 × 630 PNG under the same name.

## SEO

- Every page has a title, description, canonical link, Open Graph and X (Twitter) tags. The 404 page and drafts are marked `noindex`.
- The home and About pages carry structured data (`src/lib/schema.ts`) describing you as a person: name, photo, Kochi, Kerala, and ReceptionAI. Posts carry `Article` data with you as the author. Only values from `src/config.ts` are used; add `links.linkedin`, `links.github` or `links.instagram` there and they are included automatically.
- `/sitemap-index.xml` and `/robots.txt` are generated on every build.
- After deploying, add the site to [Google Search Console](https://search.google.com/search-console) (verify with a DNS record in Cloudflare), submit `https://jinujoy.com/sitemap-index.xml`, and request indexing for the home page.
- Published posts matter most: drafts are not built, so search engines can only find the other pages until posts are set to `draft: false`.
