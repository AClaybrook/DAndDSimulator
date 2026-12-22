# Working on this repository

## UI preferences (the owner's, for every app and page)

- **Progressive disclosure.** Lead with a high level summary: the main takeaways, visually, up front (charts, a few headline numbers). Details sit one
  level down and open on demand: collapsible sections, tabs, drawers, tooltips and "?" popovers instead of paragraphs. Think of an expanding hierarchy
  you drill into, not a wall of controls and text.
- **Graphs over text.** Plots are the main way to read results; numbers go in tooltips and tables. Some text is fine, walls of it aren't.
- **One home per concept.** A number (damage, AC, score) is shown in one place, not repeated across sections.
- **Real tables.** Sortable, filterable, with a column picker, instead of static HTML tables.
- **Fast.** Edits should feel instant: state lives in the browser, the server is only called to compute.

## Layout

- `computations/` damage engine (analytic, exact distributions, simulation), `game_data/` D&D data, `bg3/` Baldur's Gate 3 builds, items, map,
  catalogue (the Builds page), leaderboard runs and the local database (`local_data/bg3.sqlite`, personal data, gitignore it before making the repository public).
- One set of fight rules (act, Honour Mode, buffs, enemy) is shared by the Builds, Party and map pages (`frontend/src/party.ts`), and
  `bg3.catalogue.numbers` works out every damage, AC and score they show. Never compute one of these numbers a second way.
- `api/` FastAPI backend over the engine, `frontend/` React + TypeScript + Vite app (Mantine, TanStack Table and Query, Plotly.js).

## Checks

- `uv run ruff check .` and `uv run pytest` (CI runs both, plus `uv run python -m benchmarks.benchmark`).
- Front end: `cd frontend && npm run build` (type checks), `npm run lint` and `npm test` (unit tests); `npm run smoke` clicks through
  every page with the app running (`uv run python -m api`). CI runs all four.
- After changing `api/schemas.py` (the API's request and response shapes): `uv run python -m api.openapi` regenerates the front end's
  types (`frontend/src/api-types.ts`); a test fails when they are out of date.
