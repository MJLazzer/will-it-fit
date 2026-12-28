import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';

// What search engines and chat previews read: they do not run the page.
describe('link preview and crawler files', () => {
  const html = readFileSync('index.html', 'utf8');
  const meta = (name: string) => new RegExp(`<meta (?:name|property)="${name}" content="([^"]+)"`).exec(html)?.[1];
  it('the page describes itself', () => {
    for (const m of ['description', 'og:title', 'og:description', 'og:url', 'twitter:card']) expect(meta(m), m).toBeTruthy();
    expect(html).toMatch(/<link rel="canonical" href="https:\/\/gearonome\.io\/"/);
  });
  it('the preview image exists and is 1200x630', () => {
    const file = `public/${new URL(meta('og:image')!).pathname}`;
    const png = readFileSync(file);
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  });
  it('robots, sitemap and icons are real files', () => {
    for (const f of ['robots.txt', 'sitemap.xml', 'favicon.ico', 'favicon.svg', 'apple-touch-icon.png']) expect(existsSync(`public/${f}`), f).toBe(true);
  });
});
