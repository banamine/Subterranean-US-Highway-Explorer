# Subterranean US Highway Explorer

A speculative concept, not a real project. All depths are below local grade. Capacity values, geology notes, and infrastructure points are illustrative sample data.

## Run locally

The app loads JSON files with `fetch()`, so it must be served over http, not opened from disk:

    python -m http.server 8000

Then open http://localhost:8000/.

## Layout

- `index.html` markup and script entry
- `css/app.css` styles
- `js/app.js` app logic
- `data/hubs.json`, `data/corridors.json`, `data/realSites.json` data
- `images/` photos used in the Real Sites popups, with credit lines in `data/realSites.json`

Real Sites entries marked "to confirm" are unverified.
