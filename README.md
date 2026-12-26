# LeetHoot

A clean, minimalistic **neomorphic LeetCode companion** — available as a **Windows desktop app** and a **local web app**.

---

## 1. Install the Desktop App (Windows)

1. Go to the repository's **Releases** page on GitHub.
2. Download one of the Windows builds:
   - **`LeetHoot-1.0.0-Portable.exe`** — no install needed; double-click to launch right away.
   - **`LeetHoot Setup 1.0.0.exe`** — standard installer with Desktop / Start Menu shortcuts.
3. On first launch, if Windows SmartScreen shows *"Windows protected your PC"* (unsigned open-source build), click **More info → Run anyway**.

No Node.js, terminal, or setup required.

---

## 2. Run in Your Browser (`git clone`)

**Requirement:** [Node.js](https://nodejs.org/) **20+**

```bash
git clone https://github.com/Mitiox/LeetHoot.git
cd leethoot
npm install
npm run dev
```

Open **http://localhost:3000** in your browser.

For a compiled production run instead:

```bash
npm run preview
```

*(Chrome and Edge also let you click **Install LeetHoot** in the address bar to run the web app as a standalone window.)*

---

## Features

- **Tracker** — Look up single or comma-separated problem numbers (`42` or `1, 42, 200`) to auto-fetch titles, difficulties, and topic tags. Search, filter by topic or status (`All · Done · Attempted · Not Done`), cycle status in one click, open the shared **Details & Confidence** modal, export directly to **To Do**, keep notes, sync recent solved problems from LeetCode, and multi-select via **double-click** or **1.5s hold**.
- **To Do** — Study checklist with 4 columns: **`Solved · Practice · Optimal · Revision`**. Batch-add problems (no duplicates), filter (`All · Pending · Done`), multi-select delete (double-click / 1.5s hold), and **Clear all**. Importing a `Done` problem auto-checks **Solved**, and completed rows (4/4 checked) smoothly slide to the bottom without overwriting your problem status.
- **Last 30d** — History grouped **By Day** (latest → oldest) or **By Topic**, with a rolling 30-day cache, topic dropdown filter, one-click / bulk **Import** into Tracker as **Done**, and optional one-time `LEETCODE_SESSION` fetch (never saved) to pull past LeetCode's 20-item public cap.
- **Grid** — Paginated color-coded atlas across all LeetCode problems (adjustable in multiples of `50`), with 4 modes (**Status**, **To Do**, **Confidence** with Filter/Paint brush, and **Difficulty**), Jump `#` / title search, **Random** picker, **Blind 75 / NeetCode 150 / Grind 75 / Striver SDE** overlays, topic filter, clickable legends, notes indicator dot, and the shared inspector modal.
- **Stats** — Accessible from the top-right header icon: weekly & monthly goals, daily (30d) & weekly (12w) stacked trend charts, Difficulty & Confidence donuts, 30-day coverage gaps, strongest/weakest topics (`min 2 tracked`), and a sortable **Topic Breakdown** table with LeetCode global skill tiers.
- **Profile, Backup & Themes** — Link your public LeetCode handle, export/import personal data as **JSON** (with a subtle **10-day backup reminder**), and switch between light and dark matte neomorphic themes.
- **Keyboard Shortcuts** — Press `?` anytime to view shortcuts: `1–4` switch tabs, `S` Stats, `/` Fetch, `R` sync, `T` theme, `Ctrl+Z` undo, `Ctrl+Y` redo, `Del` delete selected items, `Ctrl+A` select all, and `Esc` cancel/close.

---

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Runs the Express proxy + Vite dev server with hot reload |
| `npm run build` | Builds frontend (`dist/`) and bundled server (`dist/server.cjs`) |
| `npm start` | Starts the production web server on `http://127.0.0.1:3000` |
| `npm run preview` | Builds and immediately starts the production web server |
| `npm run desktop:dev` | Builds and launches **LeetHoot** in an Electron desktop window |
| `npm run desktop:build` | Builds Windows `.exe` installer and portable `.exe` into `release/` |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`) |
| `npm run clean` | Removes `dist/` and `release/` folders |

## Configuration

No `.env` file is required. Optional variables (see `.env.example`):

- `PORT` — Server port (default: `3000`)
- `HOST` — Bind address (default: `127.0.0.1` for local-only access)

## Privacy & Storage

- All personal data (`problems`, `To Do` checks, `confidence`, `notes`, `goals`, `username`, `theme`) stays locally in **`localStorage`**.
- Browser and Electron desktop windows keep separate `localStorage` stores — use **Profile → Export / Import (JSON)** to move data between them.
- Pushing a `v*` git tag (e.g. `v1.0.0`) automatically builds and publishes Windows `.exe` installers via [`.github/workflows/release.yml`](.github/workflows/release.yml).

## License & Disclaimer

MIT — see [LICENSE](LICENSE).

> **Disclaimer:** LeetHoot is an independent, unofficial open-source companion app built for tracking LeetCode practice. It is **not affiliated with, endorsed by, sponsored by, or officially connected to LeetCode**. All problem titles, tags, difficulty ratings, and trademarks belong to their respective owners (LeetCode). Problem metadata is fetched live on demand from LeetCode's public GraphQL endpoint and is not redistributed in this repository.
