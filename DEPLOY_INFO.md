# MOUSE DECK Web — Cloudflare Workers Deployment Info

- **Project Name**: `mouse-deck`
- **Public URL**: `https://mouse-deck.dr3ko.workers.dev`
  - Japanese Landing / Download: `https://mouse-deck.dr3ko.workers.dev/jp`
  - English Landing / Download: `https://mouse-deck.dr3ko.workers.dev/en`
  - Japanese Live Demo: `https://mouse-deck.dr3ko.workers.dev/jp/demo`
  - English Live Demo: `https://mouse-deck.dr3ko.workers.dev/en/demo`
  - Japanese Supported Devices: `https://mouse-deck.dr3ko.workers.dev/jp/devices`
  - English Supported Devices: `https://mouse-deck.dr3ko.workers.dev/en/devices`
- **APIs**:
  - `GET /api/devices` — Auto-fetches all `specs/*.json` from GitHub `main` (cached 10 min) so newly added mice appear automatically without redeploying the site
  - `GET /api/latest-release` — Returns latest GitHub Release version & `.exe` size (cached 5 min)
  - `GET /api/download/latest` — 302 direct download of the latest `MOUSE-DECK-v*-win-x64.exe` asset (never redirects to the GitHub HTML page)
- **Redeploy Command**:
  ```bash
  npm install && npm run build && npx wrangler deploy
  ```
