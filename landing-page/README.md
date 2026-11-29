# BitChord+ Download Page

Dark-mode, App Store–inspired download page for **BitChord+** (`Brajesh2022/BitChord`), built with Vite + Vanilla HTML/CSS/JS and Cloudflare Pages Functions.

## Local Development

```bash
npm install
npm run dev
```

During local `vite dev`, `/api/release` and `/api/changelog` automatically fall back to direct GitHub REST API requests so everything works without Wrangler.

## Cloudflare Pages Deployment

Configure your Cloudflare Pages project with:

- **Root directory:** `landing-page`
- **Build command:** `npm run build`
- **Build output directory:** `dist`

### Optional Environment Variable

- `GITHUB_TOKEN` (optional): A fine-grained public read-only token if you ever want to raise GitHub API limits from 60 req/hr to 5,000 req/hr. Even without it, the Cloudflare Functions edge-cache GitHub responses for 5–10 minutes.
