import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

// After a deploy the old hashed CSS / JS are gone, but a browser may still hold the old page (cached 10 min):
// it then asks for missing files and shows bare text. The page reloads itself once, fresh, when that happens.
const html = readFileSync('index.html', 'utf8');
const page = () => {
  const dom = new JSDOM(html.replace(/<script type="module"[^>]*><\/script>/, ''), { url: 'https://mjlazzer.github.io/will-it-fit/#s=abc', runScripts: 'dangerously' });
  const asked: string[] = [];
  (dom.window as unknown as { __wifReload: (u: string) => void }).__wifReload = (u) => asked.push(u);
  return { dom, asked };
};
const fail = (dom: ReturnType<typeof page>['dom'], tag: 'link' | 'script', src: string) => {
  const el = dom.window.document.createElement(tag);
  if (tag === 'link') { (el as HTMLLinkElement).rel = 'stylesheet'; (el as HTMLLinkElement).href = src; } else (el as HTMLScriptElement).src = src;
  dom.window.document.head.appendChild(el);
  el.dispatchEvent(new dom.window.Event('error'));
};

describe('stale page after a deploy', () => {
  it('a missing own stylesheet reloads once, fresh, keeping the hash', () => {
    const { dom, asked } = page();
    fail(dom, 'link', '/will-it-fit/assets/index-OLD.css');
    expect(asked).toHaveLength(1);
    expect(asked[0]).toMatch(/^\/will-it-fit\/\?fresh=\d+#s=abc$/);
    fail(dom, 'link', '/will-it-fit/assets/index-OLD2.css');
    expect(asked).toHaveLength(1);
  });
  it('a missing own script reloads too', () => {
    const { dom, asked } = page();
    fail(dom, 'script', '/will-it-fit/assets/worker-OLD.js');
    expect(asked).toHaveLength(1);
  });
  it('a failed font from another site does not reload', () => {
    const { dom, asked } = page();
    fail(dom, 'link', 'https://fonts.googleapis.com/css2?family=X');
    expect(asked).toHaveLength(0);
  });
});
