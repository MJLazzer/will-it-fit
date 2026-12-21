import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

// The Content-Security-Policy in the nginx snippet must allow exactly what the page needs: a stale hash for the inline
// script, or a host the code calls but the policy leaves out, breaks the live site.
const conf = readFileSync('deploy/nginx/gearonome-security.conf', 'utf8');
const csp = /add_header Content-Security-Policy "([^"]+)"/.exec(conf)![1];
const directive = (name: string) => (csp.split(';').map((d) => d.trim().split(/\s+/)).find((d) => d[0] === name) ?? []).slice(1);

const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? files(p) : [p];
});
const source = files('src').filter((f) => /\.(ts|tsx|css)$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');

describe('security headers', () => {
  it('allow every inline script of index.html by its hash, and nothing else inline', () => {
    const html = readFileSync('index.html', 'utf8');
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash('sha256').update(m[1]).digest('base64')}'`);
    expect(inline.length).toBeGreaterThan(0);
    const allowed = directive('script-src').filter((s) => s.startsWith("'sha256-"));
    expect(allowed.sort()).toEqual(inline.sort());
    expect(directive('script-src')).not.toContain("'unsafe-inline'");
  });

  it('let the solver run its WebAssembly in a worker of our own', () => {
    expect(directive('script-src')).toContain("'wasm-unsafe-eval'");
    expect(directive('worker-src')).toEqual(["'self'"]);
  });

  it('allow the hosts the code talks to', () => {
    expect(source).toMatch(/https:\/\/raider\.io\/api/);
    expect(directive('connect-src')).toContain('https://raider.io');
    expect(source).toMatch(/wow\.zamimg\.com/);
    expect(directive('img-src')).toContain('https://wow.zamimg.com');
    expect(readFileSync('index.html', 'utf8')).toMatch(/fonts\.googleapis\.com/);
    expect(directive('style-src')).toContain('https://fonts.googleapis.com');
    expect(directive('font-src')).toContain('https://fonts.gstatic.com');
  });

  it('every https host the code calls is in connect-src or img-src', () => {
    const hosts = new Set([...source.matchAll(/https:\/\/([a-z0-9.-]+\.[a-z]{2,})/g)].map((m) => m[1]));
    const allowed = [...directive('connect-src'), ...directive('img-src')].map((h) => h.replace(/^https:\/\//, ''));
    // Links the user clicks (pages that open in a new tab) need no permission.
    const linksOnly = new Set(['raider.io', 'raiderio.com', 'discord.gg', 'liquidarmory.com', 'www.questionablyepic.com', 'www.wowhead.com', 'wowhead.com', 'react.dev', 'github.com', 'www.raidbots.com', 'www.simulationcraft.org']);
    for (const h of hosts) if (!linksOnly.has(h) || h === 'raider.io') expect([h, allowed.includes(h)]).toEqual([h, true]);
  });

  it('forbid framing, plugins and other base URLs, and pin HTTPS', () => {
    expect(directive('frame-ancestors')).toEqual(["'none'"]);
    expect(directive('object-src')).toEqual(["'none'"]);
    expect(directive('base-uri')).toEqual(["'none'"]);
    expect(conf).toMatch(/Strict-Transport-Security "max-age=31536000/);
    expect(conf).toMatch(/X-Content-Type-Options "nosniff"/);
    for (const line of conf.split('\n').filter((l) => l.startsWith('add_header'))) expect(line).toMatch(/ always;$/);
  });
});
