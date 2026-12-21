# VIRAL GAME STUDIO

HTML5 + TypeScript multi-game viral arcade factory designed for fast prototyping (1-3 days per title), zero-install link sharing (`?c=` rival challenges + `1080x1350` PNG result cards), bilingual (`KO` / `EN`) reach, and turnkey web monetization (AdSense, Poki, CrazyGames).

## Live Games Included
1. **`PULSE HERO` (`/pulse-hero/`)** — Techno rhythm action slasher inspired by *Rhythm Hero*.
   - Real-time Web Audio TR-909 drums + TB-303 acid synth (`124 -> 132 -> 140 -> 148 -> 156+ BPM`).
   - 5 brain-stimulating stage theme drops (`grid`, `neon rain`, `acid hex tunnel`, `warp starfield`, `prismatic horizon`).
   - Visual-only hitstop, directional camera shake, chromatic RGB flash, mobile vibration, Fever Overdrive, and audio latency calibration (`-80ms` to `+120ms`).
2. **`PIXEL BEAT 10` (`/pixel-beat-10/`)** — Cozy-arcade chiptune time-attack `Sum = 10` rhythm brain puzzle.
   - Dual controls: **Rectangle Drag** (classic box-sum) OR **Tap-to-Sum** chain clearing.
   - Live chiptune groove (`126 - 138 BPM`) where popping `10` on the beat grants **`1.5x` points + `+1.2s` timer bonus**.
   - Smart 3+ tile clears spawn **`3x3` Pixel Bombs**, full Fever freezes the countdown timer, and deadlock detection auto-advances waves (`+5.0s` + palette shift).

## Architecture
- `src/core/` — Reusable studio engine (`beatClock.ts`, `audio.ts`, `juice.ts`, `challenge.ts`, `share.ts`, `monetization.ts`, `storage.ts`, `i18n.ts`).
- `src/games/<game-slug>/` — Pure game logic + canvas/loop entrypoints.
- `src/portal/` — Studio arcade hub (`index.html`).
- `.github/workflows/deploy-pages.yml` — Automated build, verification, and GitHub Pages deployment on push to `main`.

## Commands
```bash
npm install
npm test      # Runs automated verification on beat clock, challenge tokens, patterns, and 50 puzzle boards
npm run dev   # Local dev server
npm run build # Typecheck + multi-page production build into dist/
```

## Free Global Deployment Options
1. **GitHub Pages (Built-in CI):** Push this repository to GitHub (`main` branch), open `Settings -> Pages -> Source: GitHub Actions`, and the included workflow automatically publishes `https://<username>.github.io/<repo>/`.
2. **Cloudflare Pages / Vercel:** Connect the GitHub repo with build command `npm run build` and output directory `dist`.

## Plugging In Live Monetization
- **Poki / CrazyGames:** Include the portal SDK `<script>` in the game HTML `<head>`; `src/core/monetization.ts` auto-detects `window.PokiSDK` and `window.CrazyGames` for rewarded revives/time boosts (`max 1 per run`) and throttled midgame breaks (`>= 90s` cooldown).
- **Google AdSense for Games / H5 Games Ads:** Replace the preview modal inside `src/core/monetization.ts` with `adBreak(...)` / `adConfig(...)` and attach your AdSense snippet inside the menu/result `[data-ad-slot="menu-banner"]` container (strictly outside active gameplay).

## Adding Game #3 in 60 Seconds
1. Add `<new-game>/index.html` and register it in `vite.config.ts` (`build.rollupOptions.input`).
2. Create `src/games/<new-game>/` importing `StudioAudioEngine`, `ScreenJuice`, `buildChallengeUrl`, `shareOrDownloadCard`, and `MonetizationManager` from `../../core/`.
3. Add a card in `index.html` and `src/portal/main.ts`.
