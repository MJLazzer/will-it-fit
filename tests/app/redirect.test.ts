import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// The old address (GitHub Pages) forwards to gearonome.io, keeping the shared settings in the link (#...).
const html = readFileSync('redirect/index.html', 'utf8');
const open = (url: string) => {
  const went: string[] = [];
  new JSDOM(html, { url, runScripts: 'dangerously', beforeParse: (w: object) => {
    (w as { __wifGo?: (u: string) => void }).__wifGo = (u) => went.push(u);
  } });
  return went;
};

describe('old address forwards to gearonome.io', () => {
  it('keeps the shared settings in the hash', () => {
    expect(open('https://mjlazzer.github.io/will-it-fit/#eyJtb2RlIjoid2lzaGxpc3QifQ')).toEqual(['https://gearonome.io/#eyJtb2RlIjoid2lzaGxpc3QifQ']);
  });
  it('a bare old link goes to the home page', () => {
    expect(open('https://mjlazzer.github.io/will-it-fit/')).toEqual(['https://gearonome.io/']);
  });
  it('a deeper old path also lands on the home page, hash kept', () => {
    expect(open('https://mjlazzer.github.io/will-it-fit/index.html?fresh=1#s=abc')).toEqual(['https://gearonome.io/#s=abc']);
  });
  it('works without scripts too: a refresh tag and a link point at the new site', () => {
    expect(html).toMatch(/http-equiv="refresh"[^>]*url=https:\/\/gearonome\.io\//);
    expect(html).toContain('href="https://gearonome.io/"');
  });
});
