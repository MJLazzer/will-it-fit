# Deploying

The site is static. It is published at https://gearonome.io/ (Vite `base` is `/`), served by nginx on the Hetzner
server that also runs poloveiy.com (5.222.17.111). The old address https://mjlazzer.github.io/will-it-fit/ is a GitHub
Pages page (`redirect/`) that forwards to gearonome.io and keeps the shared settings in the link (`#...`).

## Server (already set up)

- Files: `/var/www/gearonome`, owned by the user `gearonome`. That user can log in only with the deploy key and cannot
  touch poloveiy.
- nginx: `/etc/nginx/sites-available/gearonome.conf` (its own file; `poloveiy.conf` is not touched). `index.html` and
  `data/` are never cached, `assets/` (hashed names) are cached for a year.
- HTTPS: Let's Encrypt via `certbot --nginx` for gearonome.io and www.gearonome.io; certbot renews it by itself.
- Security headers: `deploy/nginx/gearonome-security.conf` in this repo is installed as
  `/etc/nginx/snippets/gearonome-security.conf` and included in the server block and in every `location` with its own
  `add_header` (nginx drops inherited headers there). It sets a Content-Security-Policy (own files, the WebAssembly
  solver, Google Fonts, icons from wow.zamimg.com, raider.io), HSTS, nosniff, no framing. The policy allows the inline
  script of `index.html` by its sha256 hash: if that script or a host the page calls changes,
  `tests/app/securityHeaders.test.ts` fails; update the snippet and copy it to the server
  (`ssh root@5.222.17.111 'cat > /etc/nginx/snippets/gearonome-security.conf && nginx -t && systemctl reload nginx' < deploy/nginx/gearonome-security.conf`)
  before deploying the change. To try a new policy safely, install it with `Content-Security-Policy-Report-Only` first.
- Server hardening (2026-12-19, shared with poloveiy): SSH keys only (`/etc/ssh/sshd_config.d/00-gearonome-hardening.conf`),
  TLS 1.2+ in `nginx.conf`, fail2ban `sshd` 3 tries / 1 h and `recidive` 1 week (`/etc/fail2ban/jail.d/zz-hardening.conf`).
- DNS: gearonome.io is registered at Hostinger; `@` A 5.222.17.111, `@` AAAA 2a01:4f9:c015:989d::1, `www` CNAME `@`.

## Releasing

Every push to `main` runs `.github/workflows/deploy.yml`:
1. `npm ci`, `npx vitest run`, `npx vite build`;
2. uploads `dist` to the server with rsync as `gearonome` (new files first, then `index.html`, then old files removed);
3. checks that https://gearonome.io/ answers;
4. publishes `redirect/` to GitHub Pages (the forwarding page for the old address).

The repository secret `DEPLOY_SSH_KEY` holds the deploy key's private half (its public half is in
`/home/gearonome/.ssh/authorized_keys` on the server). Watch the run in the Actions tab.

## After a game patch

Run the "Refresh season data" workflow (Actions, then Run workflow). It runs `npm run data -- --refresh`
(downloads SimulationCraft generated files and Raidbots static data), runs the tests, and commits any change in
`public/data/` to `main` as github-actions[bot]. That commit does not itself trigger the deploy workflow
(pushes made with the default `GITHUB_TOKEN` do not start other workflows), so afterwards run
"Deploy" manually (Run workflow) or push any commit to `main`.

If the refreshed data changes the season id or needs a manual review (new season, talent changes), run `npm run data` locally and commit instead.
