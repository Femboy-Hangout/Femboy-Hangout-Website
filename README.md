# Femboy Hangout Website

Official website for **Femboy Hangout** — a strictly SFW, Femboy, and Queer/LGBTQ+ friendly community (Discord, FemboyMC, Femboy RBLX, PayNow Store, Ko-fi, and more).

Deployed as static assets on **Cloudflare Workers** (`wrangler.jsonc`) with a built-in visual website editor at **`/admin`**.

## Guides & Documentation

- **[Admin Editing Guide (`ADMIN_GUIDE.md`)](ADMIN_GUIDE.md)** — Step-by-step instructions for staff and admins on editing the website visually via `/admin`, uploading images, and publishing live to GitHub & Cloudflare.
- **[AI & Maintainer Guidelines (`AGENTS.md`)](AGENTS.md)** — Architecture notes, Studio editor invariants, security/design rules, and verification checklist for future LLMs and developers.

## Quick Start for Admins (`/admin`)

1. Open **`/admin`** on the live website (or click **Staff Editor** in the footer).
2. Click **`?`** in the top bar anytime for the built-in step-by-step guide.
3. Edit sections, games, PayNow Store / Ko-fi links, staff cards, themes, or **Rules / Terms / Privacy** pages with instant live preview.
4. Click **Connect GitHub** (one-time setup with a repo-scoped Fine-Grained Personal Access Token) and click **Publish** to commit directly to `main` (auto-deploys via Cloudflare) or open a Pull Request.

## Content Files

- `data/site.json` — Homepage sections, branding, theme presets, navigation, and SEO metadata
- `data/legal.json` — Editable Markdown documents for `rules.html`, `tos.html`, and `privacy.html`
- `assets/uploads/` — Images uploaded via `/admin`

## Local Preview

Because the site loads JSON files via `fetch()`, preview it over HTTP rather than opening `index.html` directly from `file://`:

```bash
npm run preview
# or with Wrangler:
npx wrangler dev
```
