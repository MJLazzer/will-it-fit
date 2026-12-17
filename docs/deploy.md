# Deploying to GitHub Pages

The site is static. It is published at https://mjlazzer.github.io/wow-stat-planner/ (Vite `base` is `/wow-stat-planner/`).

## One-time setup

1. Create the public repository `wow-stat-planner` and push `main`.
2. In the repository: Settings, Pages, Source = **GitHub Actions**.
3. No secrets are needed: the data pipeline uses only public, keyless sources.

## Releasing

Every push to `main` runs `.github/workflows/deploy.yml`: `npm ci`, `npx vitest run`, `npx vite build`, then publishes `dist` to Pages. Watch the run in the Actions tab.

## After a game patch

Run the "Refresh season data" workflow (Actions, then Run workflow). It runs `npm run data -- --refresh`
(downloads SimulationCraft generated files and Raidbots static data), runs the tests, and commits any change in
`public/data/` to `main` as github-actions[bot]. That commit does not itself trigger the deploy workflow
(pushes made with the default `GITHUB_TOKEN` do not start other workflows), so afterwards run
"Deploy to GitHub Pages" manually (Run workflow) or push any commit to `main`.

If the refreshed data changes the season id or needs a manual review (new season, talent changes), run `npm run data` locally and commit instead.
