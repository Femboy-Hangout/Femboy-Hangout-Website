# AGENTS.md — Guidelines for AI Assistants & Future Maintainers

This file documents the architecture, invariants, design rules, and workflows for **Femboy-Hangout-Website** so future LLMs and developers can safely extend it without breaking the public site, the `/admin` Studio editor, or Cloudflare deployment.

---

## 1. Project Overview & Tech Stack

- **Community:** Femboy Hangout — a strictly SFW, Femboy, and Queer/LGBTQ+ friendly community (Discord, FemboyMC Minecraft server, Femboy RBLX Roblox group, PayNow store, Ko-fi).
- **Hosting:** **Cloudflare Workers Static Assets** configured in `wrangler.jsonc` (`assets.directory: "./"`).
- **Current Stack:** **Zero-build vanilla HTML, CSS, and JavaScript** with structured JSON content files.
  - Do **not** introduce a build step, bundler, Tailwind, or heavy frontend framework unless the user explicitly asks to migrate (for example, to a TypeScript Cloudflare Worker + D1 backend for a custom checkout store).
  - Keep `.assetsignore` updated whenever adding internal repo docs/tooling files so they are not deployed publicly.

### File Map

```
├── index.html               # Public homepage shell (renders data/site.json)
├── rules.html               # Community & FemboyMC Rules shell (renders data/legal.json -> rules)
├── tos.html                 # FemboyMC Terms of Service shell (renders data/legal.json -> tos)
├── privacy.html             # FemboyMC Privacy Policy shell (renders data/legal.json -> privacy)
├── 404.html                 # Custom branded 404 Not Found page (served by Cloudflare Assets)
├── _headers                 # Cloudflare Workers Static Assets security & cache headers
├── robots.txt               # Search crawler rules (disallows /admin/)
├── data/
│   ├── site.json            # Single source of truth for homepage, theme, brand, nav, footer, SEO
│   └── legal.json           # Single source of truth for Rules, ToS, and Privacy Policy docs
├── css/
│   ├── tokens.css           # Design tokens, Light/Dark themes, color-scheme sync, 4 pastel presets
│   ├── site.css             # Public site layout, components, and ?preview=1 click-to-edit styles
│   └── legal.css            # Legal & rules page styles (+ @media print) built on tokens.css
├── js/
│   ├── markdown.js          # Zero-dependency, XSS-safe Markdown renderer (GFM tables w/ scope="col")
│   ├── theme.js             # Theme preset applier, <meta name="color-scheme"> + storage sync, charms
│   ├── renderer.js          # Renders data/site.json + strict-origin Studio postMessage bridge
│   └── legal-renderer.js    # Renders data/legal.json + strict-origin Studio postMessage bridge
├── admin/
│   ├── index.html           # Built-in Visual Studio Editor (/admin) with native <dialog> modals
│   ├── admin.css            # Studio editor chrome & native <dialog> styles
│   ├── schemas.js           # Section catalog, theme presets, icon presets, item factories
│   ├── github.js            # GitHub REST & Git Data API client (atomic commits + PRs)
│   └── editor.js            # Studio state, inspectors, undo/redo, drag-and-drop, media staging
└── assets/uploads/          # Raster images (PNG/JPG/WebP/GIF/AVIF) uploaded via /admin
```

---

## 2. Core Architecture Rules (Do Not Break)

### 2.1 Single Source of Truth (`data/*.json`)
- **Never hardcode site copy, links, games, staff, or legal text into HTML files.** All editable content belongs in `data/site.json` and `data/legal.json` so `/admin` Studio always matches the live site 1:1.
- Preserve existing real links and legal text unless the user explicitly asks to change them:
  - Main Discord: `https://discord.gg/femboyhangout`
  - PayNow Store: `https://femboy-mc.paynow.store/`
  - Ko-fi: `https://ko-fi.com/femboyhangout`
  - Roblox Group: `https://www.roblox.com/share/g/365832251`
  - Minecraft Server: `FemboyMC.net` (Bedrock port `19132`)
  - Support Email: `guusje@femboyhangout.org`
- **Legal text policy:** Never silently alter Terms of Service or Privacy Policy clauses in `data/legal.json` without explicit maintainer approval.
- **Canonical domain:** Do not invent a custom domain in `robots.txt` or `sitemap.xml` unless confirmed by maintainers; once a custom domain is confirmed, add `sitemap.xml` and reference it in `robots.txt`.

### 2.2 Adding a New Homepage Section Type (4-File Contract)
If you add a new modular section `type` to `data/site.json`, update **all four** places together:
1. **`admin/schemas.js`** — Add an entry to `SECTION_CATALOG` (with a `create()` factory returning valid defaults) and any nested item factories.
2. **`js/renderer.js`** — Implement `render<Type>(sec)`, wire it into `renderSection()`, and add its label to `SECTION_TYPE_LABELS`. Make sure the outer `<section>` includes `id`, `class="site-section"`, `data-section-id`, and `data-section-label` so Click-to-Edit in `/admin` works.
3. **`admin/editor.js`** — Implement `render<Type>Inspector(container, sec)` and wire it into `renderSectionInspector()`.
4. **`css/site.css`** — Style using CSS variables from `css/tokens.css` so it automatically supports all 4 presets and both Light & Dark modes.

### 2.3 Critical `/admin` Studio & Preview Invariants
- **No input focus loss while typing:** Text/textarea inputs MUST use `mutateText()` (which updates state, debounces Undo snapshots, saves local draft, and pushes `postMessage` to the preview iframe **without** rebuilding the sidebar DOM). Only structural operations (add/delete/reorder/undo/tab switch) call `mutateStructure()` / `renderSidebar()`.
- **Scroll preservation:** `renderSidebar(false)` preserves `sidebar-scroll.scrollTop`; `js/renderer.js` and `js/legal-renderer.js` preserve `window.scrollY` on preview re-renders.
- **Anchor ID sync:** When editing a section's `id` (`Anchor ID`) inside `renderSectionInspector()`, keep `state.selectedSectionId` synchronized so structural edits inside that section do not kick the user back to the section list.
- **Dark Mode persistence in preview:** `js/renderer.js` stores `state.forceMode` from `FH_PREVIEW_UPDATE` so internal filter clicks (`Announcements` / `Staff`) inside the preview iframe do not reset Dark Mode back to Light Mode.
- **Preview `postMessage` protocol (strict same-origin):**
  - Always send `postMessage(payload, window.location.origin)` (never `'*'`) and reject incoming events where `event.origin !== window.location.origin`.
  - Iframe → Studio: `FH_PREVIEW_READY`, `FH_SECTION_CLICKED` (`{ sectionId }`), `FH_NAVIGATE_PAGE` (`{ page }`).
  - Studio → Iframe: `FH_PREVIEW_UPDATE` (`{ site, legal, docSlug, mediaMap, previewMode, editClickMode, selectedSectionId }`), `FH_SELECT_SECTION` (`{ sectionId }`).
- **Prevent nested `/admin` iframes:** Both `js/renderer.js` and `js/legal-renderer.js` intercept internal relative links when `?preview=1` is active: `admin/` shows a toast instead of loading nested Studio, and `index.html` / `rules.html` / `tos.html` / `privacy.html` post `FH_NAVIGATE_PAGE` to switch Studio cleanly.
- **Native `<dialog>` modals & `[popover]` menu:** All `/admin` modals use native `<dialog class="studio-dialog" closedby="any">` opened via `showModal()` (with a pointer-event light-dismiss fallback for browsers without `closedby`), `@starting-style` + `overlay` + separate `transition-behavior: allow-discrete` top-layer transitions, and `overscroll-behavior: contain` on `:modal` / `::backdrop`. Do not add redundant `role="dialog"` or `aria-modal="true"` on `<dialog>`. The `/admin` `⋯` menu uses native `popover="auto"` (`popovertarget="more-menu"`) with CSS Anchor Positioning + JS viewport fallback and `ArrowUp`/`ArrowDown`/`Home`/`End` keyboard navigation.
- **Post-publish image preview continuity:** Uploaded images live in `state.stagedMedia` until published via atomic Git Data API commit (`admin/github.js`). On direct publish, copy their `dataUrl` into `state.publishedMediaPreviews` before clearing `state.stagedMedia` so images do not appear broken in the preview while Cloudflare finishes deploying.
- **GitHub API branch encoding:** Always use `encodeBranch()` (splitting on `/` before `encodeURIComponent`) for `/git/ref/heads/...` endpoints so slash-containing branch names work cleanly.

---

## 3. Security & Modern Web Platform Standards

- **XSS prevention:** Every user- or JSON-sourced string inserted into HTML templates MUST pass through `FHMarkdown.escapeHtml()`. Every link URL MUST pass through `FHMarkdown.sanitizeUrl()`, which strictly blocks `javascript:`, `data:`, and `vbscript:` schemes.
- **Markdown safety:** `js/markdown.js` escapes raw HTML before inline parsing, adds `scope="col"` to GFM table headers, wraps tables in keyboard-scrollable `<div class="table-wrap" tabindex="0" role="region" aria-label="Data table">`, and maps `#` headings to `<h2>` so pages never end up with multiple `<h1>` elements.
- **Raster-only image uploads:** `/admin` strictly allows raster image MIME types (`image/png`, `image/jpeg`, `image/webp`, `image/gif`, `image/avif`) and blocks SVG uploads to prevent stored XSS via embedded `<script>` in SVG files.
- **Subresource Integrity (SRI) & Security Headers:**
  - Every third-party CDN script/stylesheet (e.g. FontAwesome 6.5.2 from `cdnjs.cloudflare.com`) MUST include a verified `integrity="sha512-..."`, `crossorigin="anonymous"`, and `referrerpolicy="no-referrer"`.
  - Keep `_headers` deployed at the asset root (`X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `frame-ancestors 'self'` globally so `/admin` can preview pages in an iframe, `frame-ancestors 'none'` + `X-Robots-Tag: noindex, nofollow` on `/admin/*`, and `Cache-Control: no-cache` on `/data/*` so JSON updates reflect immediately while honoring `<link rel="preload" as="fetch">`).
- **Modern Baseline HTML, CSS & JS primitives:**
  - Prefer `structuredClone()` over `JSON.parse(JSON.stringify())`, `.toSorted()` over `.slice().sort()`, and `element.replaceChildren()` over `element.innerHTML = ''`.
  - Use Invoker Commands (`command="--copy" commandfor="..."`) with a single non-duplicating `click` fallback when `!('CommandEvent' in window)` and sibling `role="status"` live regions for Copy-IP controls.
  - Use `defer` on non-blocking `<script>` tags, `fetchpriority="high"` + explicit `width`/`height` on the hero LCP image, `loading="lazy" decoding="async"` on below-the-fold images, `content-visibility: auto` + `contain-intrinsic-size` strictly on below-the-fold sections, dynamic viewport units (`100dvh`), and progressive `@view-transition { navigation: auto; }` gated by `prefers-reduced-motion: no-preference`.
  - Before making significant HTML/CSS/JS changes, consult GoogleChrome's **Modern Web Guidance** (`DISABLE_TELEMETRY=1 npx -y modern-web-guidance@latest`) and keep features on Baseline Widely Available (or use tiny zero-dependency fallbacks).
- **Token hygiene:** GitHub tokens entered in `/admin` must remain strictly client-side (`localStorage` / `sessionStorage`) and only ever be sent to `https://api.github.com`. Never log tokens or write them to repo files.
- **Community tone:** Femboy Hangout is **strictly SFW** and LGBTQ+ inclusive. Keep copy warm, welcoming, and respectful.

---

## 4. Visual Design & Accessibility Standards

- **Palette, Contrast, Forced Colors & Dark Mode (`css/tokens.css` & `js/theme.js`):**
  - Every text/button/badge color pair across Light mode, Dark mode (including `--success-on` / `--danger-on`), all 4 theme presets, and `/admin` Studio MUST meet **WCAG 2.1 AA (`>= 4.5:1`)**.
  - Light mode uses warm blush/pastel surfaces (`--bg`, `--surface`, `--surface-muted`) with deep plum ink (`--ink`) and WCAG AA+ rose/sky accents.
  - Dark mode uses warm obsidian slate (`#141318` / `#1e1c25`) with luminous pastel rose (`#f486ae`) and sky (`#7ec4ff`) accents. **Avoid purple text on dark backgrounds.**
  - Synchronize `<meta name="color-scheme">` alongside `document.documentElement.dataset.theme` (including an inline FOUC-prevention `<script>` right after `<meta name="color-scheme">`, cross-tab `storage` sync, `prefers-color-scheme` change listener, single-frame `.theme-switching` paint guard, and removing `fh_color_mode` when toggling back to OS preference).
  - Maintain `@media (forced-colors: active)` system-color fallbacks and non-color state indicators (`[aria-selected="true"]` underline, `[aria-current="page"]` underline, never bare `outline: none` on inputs).
- **Icons:** Only use **FontAwesome 6 Free** (`6.5.2`) icon classes (loaded from cdnjs with SRI) or inline SVGs. **Never** use FontAwesome Pro-only icons (e.g. `fa-sparkles` is Pro — use `fa-wand-magic-sparkles` or `fa-star` instead).
- **Responsive, Typography & Accessible Interactions:**
  - Never use `overflow-x: hidden` on `html` or `body`; use `overflow-wrap: break-word` / `anywhere`, targeted `text-wrap: balance` (headings) and `text-wrap: pretty` (prose), `scroll-padding-top` for Focus Not Obscured behind sticky headers, and `--target-size` touch-target minimums (`24px` / `44px` on `pointer: coarse`). Verify zero horizontal overflow down to `320px`/`390px`.
  - Maintain a single `<h1>` per page, semantic `<header>` / `<main tabindex="-1">` / `<nav aria-label="...">` / `<footer>` landmarks, a Skip-to-main-content link, roving-`tabindex` + `ArrowLeft`/`ArrowRight`/`Home`/`End` keyboard navigation on `role="tablist"` widgets, `inert` + `Escape` focus restoration on `#mobile-drawer`, `role="switch"` + `:focus-visible` on switches, and targeted `prefers-reduced-motion` (never global `transition-duration: 0.01ms !important`).
  - Keep the `/admin` top bar single-line at `1280px` desktop width (`white-space: nowrap` on brand/status pills).

---

## 5. Future Store / Backend Migration Notes

When the team is ready to add a first-party checkout store (Minecraft perk delivery + physical merch):
- Migrate backend routes to **TypeScript on Cloudflare Workers** (e.g. Hono + Cloudflare D1) inside this same `wrangler.jsonc` project—no need to throw away the frontend or `/admin` Studio.
- Never process raw card details directly; use a Merchant of Record (such as **PayNow**, **Tebex**, **Paddle**, or **Lemon Squeezy**) or **Stripe Checkout** with signed webhooks.
- Deliver Minecraft perks via a lightweight Paper/Velocity plugin polling a secured HTTPS endpoint rather than exposing RCON publicly.

---

## 6. Verification Checklist Before Committing

Run these checks after any code or schema change:

1. **Validate JSON & JS syntax:**
   ```bash
   node -e 'JSON.parse(require("fs").readFileSync("data/site.json","utf8")); JSON.parse(require("fs").readFileSync("data/legal.json","utf8")); console.log("JSON OK")'
   for f in js/*.js admin/*.js; do node --check "$f" || exit 1; done
   ```
2. **Run Modern Web Guidance legacy scan (must report 0 findings):**
   ```bash
   DISABLE_TELEMETRY=1 npx -y modern-web-guidance@latest legacy-scan . --json
   ```
3. **Audit icons & security invariants:** Ensure no FontAwesome Pro-only icons (`fa-sparkles`), no wildcard `postMessage(..., '*')`, and SRI hashes on all external CDN links.
4. **Preview over HTTP** (never `file://`, since `fetch('data/site.json')` requires HTTP):
   ```bash
   npm run preview
   # or: npx wrangler dev
   ```
5. **Verify in a real browser (0 console errors, 0 warnings, 0 failed requests):**
   - Homepage (`/`) in Light & Dark modes (`<meta name="color-scheme">` + `data-theme` sync), Desktop (`1280px`) & Mobile (`390px` + drawer toggle), Skip link, Copy-IP feedback, Announcements & Staff ARIA filter tabs, PayNow/Ko-fi/Roblox links.
   - Legal, Rules & 404 pages (`/rules.html`, `/tos.html`, `/privacy.html` including `<th scope="col">` Privacy table, `/404.html`).
   - Studio (`/admin/`): Native `<dialog>` modals (`+ Add Section`, `Connect GitHub`, `Publish`, `?` Admin Editing Guide — Escape, close button, and backdrop light-dismiss), Click-to-edit in `Select` mode, internal link routing & dark-mode filter persistence in `Browse` mode, typing without focus loss, editing `Anchor ID`, adding/reordering/hiding sections, Undo/Redo, and `Discard Local Draft`.
