# WoW Stat Planner

A static website for World of Warcraft (retail, PvE). Enter target secondary-stat percentages (crit, haste, mastery, versatility) and it finds the gear set, from season loot or from your own bags (SimC export), whose percentages are closest to the targets. It solves a mixed-integer program in the browser with HiGHS (WASM); there is no server.

Live site: https://mjlazzer.github.io/wow-stat-planner/

## Run locally

```
npm ci
npm run dev
npx vitest run
```

`npm run data` regenerates `public/data/` (see `docs/data-sources.md`; `docs/deploy.md` covers publishing).

## Data sources

Item, scaling and class data come from [SimulationCraft](https://github.com/simulationcraft/simc) generated data and Raidbots static data. Thanks to both projects. Known gaps and the choices behind the data are in [docs/data-sources.md](docs/data-sources.md).

## Disclaimer

Not affiliated with or endorsed by Blizzard Entertainment. World of Warcraft is a trademark of Blizzard Entertainment, Inc.
