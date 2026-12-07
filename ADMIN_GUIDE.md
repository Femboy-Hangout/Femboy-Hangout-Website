# Admin Guide — Editing the Website via `/admin`

This guide is for **Femboy Hangout staff & admins** who want to update the website without editing HTML, CSS, or code.

---

## 1. Opening the Editor

- Visit **`/admin`** on the website (for example `https://femboyhangout.org/admin/`), or click **Staff Editor** in the website footer.
- You'll see the **Editor Sidebar** on the left and a **Live Preview** of the real website on the right.
- You can also open the built-in quick guide anytime inside `/admin` by clicking the **`?`** icon in the top bar.

> **Nothing goes live until you click Publish.** While you edit, your changes update the preview immediately and auto-save as a local draft in your browser.

---

## 2. One-Time GitHub Setup (Required to Publish)

Because the website is hosted on Cloudflare Workers directly from GitHub (`Femboy-Hangout/Femboy-Hangout-Website`), publishing saves your edits straight to GitHub, which automatically updates the live site in seconds.

1. In `/admin`, click **Connect GitHub** in the top-right corner.
2. Open [GitHub Fine-Grained Personal Access Tokens](https://github.com/settings/personal-access-tokens/new).
3. Give the token a name (e.g. `Femboy Hangout Studio`) and set an expiration you're comfortable with.
4. Under **Repository access**, select **Only select repositories** → pick **`Femboy-Hangout/Femboy-Hangout-Website`**.
5. Under **Repository permissions**, set:
   - **Contents**: **Read and write** *(required)*
   - **Pull requests**: **Read and write** *(optional — needed if you want to publish via Pull Request for team review)*
6. Click **Generate token**, copy it, and paste it into the **Connect GitHub** modal in `/admin`.
7. Check **Repository** is `Femboy-Hangout/Femboy-Hangout-Website` and **Branch** is `main`, then click **Connect & Verify**.

> **Security note:** Your GitHub token is stored only in your browser (`localStorage` if "Remember token" is checked, or `sessionStorage` for that tab only). It is never written to the repository or sent anywhere except `api.github.com`.

---

## 3. Editing Pages & Sections

### Switching pages
Use the top bar tabs to switch what you're editing:
- **Home** — The main landing page (`data/site.json`)
- **Rules** — Community & FemboyMC Rules (`rules.html`)
- **Terms** — FemboyMC Terms of Service (`tos.html`)
- **Privacy** — FemboyMC Privacy Policy (`privacy.html`)

### Editing the Home page
- **Jump straight to a section:** Make sure the preview bar is set to **Select**, then click any section right on the preview—or click it in the left **Page Sections** list.
- **Reorder sections:** Drag the grip handle (`⋮⋮`) on any section row, or click its **↑ / ↓** arrows.
- **Hide a section temporarily:** Click the **eye icon** (`👁`) to hide a section from visitors without deleting its content.
- **Add new sections:** Click **+ Add Section** to add Announcements, Games & Servers, Discord/Bots/Tools, Store/Support/Perks, Staff Directory, Rules & Legal, Applications, Socials, or a flexible **Custom Content Block** (Markdown + buttons).
- **Duplicate or delete:** Open a section and use the **Duplicate** or **Trash** icon at the top of its inspector.

### Common admin tasks
- **Add a new game server or Minecraft gamemode:** Open **Games & Servers** → click **+ Add Game** (or expand **FemboyMC** / **Femboy RBLX** and click **+ IP**, **+ Mode**, or **+ Link**).
- **Update PayNow Store, Ko-fi, or Merch:** Open **Store, Support & Perks** → edit the **Primary Button (PayNow)**, **Secondary Button (Ko-fi)**, **Supporter Perks**, or **Merch & Store Items**.
- **Add or update Staff members:** Open **Meet the Team** → click **+ Add Member**. Leave **Avatar Image** blank for an automatic pastel monogram, paste an image URL, or click **Upload** to upload a photo directly into the repo.
- **Open or close Applications:** Open **Applications & Appeals** → change a form's **Status** dropdown between `Open` and `Closed`.
- **Edit Rules, Terms, or Privacy:** Switch to the **Rules**, **Terms**, or **Privacy** tab at the top. Click **Set Today** to update the "Last updated" date, expand any section, and edit using the Markdown toolbar (**Bold**, *Italic*, Link, List, Subheading, Table).

### Customizing Theme & Media
- **Theme & Brand tab:** Switch between 4 curated pastel palettes (*Cotton Candy*, *Sakura Peach*, *Cloud Nine*, *Berry Sorbet*), pick custom primary/secondary accent colors, choose default Light/Dark mode, toggle subtle floating pastel charms, or edit brand name, header Discord CTA, footer, and SEO title/description.
- **Media tab (or any `Upload` button):** Upload PNG, JPG, WebP, GIF, or AVIF images (up to 4 MB; SVG uploads are blocked for XSS safety). They preview immediately and are committed to `assets/uploads/` automatically when you publish.

---

## 4. Testing Before You Publish

- Use the **Desktop / Tablet / Mobile** icons in the top bar to check how the site looks on phones and tablets.
- Toggle **Light / Dark** preview in the top bar to verify readability in both modes.
- Switch the preview toolbar from **Select** to **Browse** so you can click buttons, test Announcement/Staff filter tabs, test Copy IP buttons, and click links to **Rules / Terms / Privacy**.

---

## 5. Publishing & Team Workflow

1. **If another admin edited the site recently:** Click **`⋯` → Pull Latest from GitHub** before making changes so you don't overwrite someone else's update.
2. Click **Publish** in the top right.
3. Review the list of files being updated (`data/site.json`, `data/legal.json`, and any uploaded images in `assets/uploads/`).
4. Enter a brief commit message describing your edit (e.g. `Add Easter event announcement` or `Add new moderator to staff list`).
5. Choose how to publish:
   - **Direct to branch (Live):** Commits straight to `main` in one clean commit — Cloudflare deploys automatically within seconds.
   - **Open Pull Request:** Creates a new branch and opens a GitHub Pull Request so another staff member can review and merge it.

---

## 6. Undoing Mistakes & Backups

- **Undo / Redo:** Click the Undo/Redo arrows or press `Ctrl+Z` / `Ctrl+Shift+Z` (`Cmd+Z` / `Cmd+Shift+Z` on Mac).
- **Start fresh from live site:** Click **`⋯` → Discard Local Draft**.
- **Download a backup:** Click **`⋯` → Export JSON Backup** to save both `site.json` and `legal.json` to your computer (you can restore anytime via **Import JSON Backup**).
- **Rollback a published change:** Because every publish creates a normal GitHub commit, you can always revert any past commit on GitHub.
