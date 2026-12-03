# MOUSE DECK Web — Cloudflare Workers Deployment Info

- **Project Name**: `mouse-deck`
- **Public URL**: `https://mouse-deck.dr3ko.workers.dev`
  - Japanese Landing / Download: `https://mouse-deck.dr3ko.workers.dev/jp`
  - English Landing / Download: `https://mouse-deck.dr3ko.workers.dev/en`
  - Japanese Live Demo: `https://mouse-deck.dr3ko.workers.dev/jp/demo`
  - English Live Demo: `https://mouse-deck.dr3ko.workers.dev/en/demo`
- **Direct Download API**:
  - `GET /api/latest-release` — Returns latest GitHub Release version & `.exe` size (cached 5 min)
  - `GET /api/download/latest` — 302 direct download of the latest `MOUSE-DECK-v*-win-x64.exe` asset (never redirects to the GitHub HTML page)
- **Redeploy Command**:
  ```bash
  npm install && npm run build && npx wrangler deploy
  ```
