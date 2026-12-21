// Builds src/ui/classPatterns.css: one faint background tile per class, made of small
// line icons in the same style as the default rune tile. Run: node scripts/gen-class-patterns.mjs
import { writeFileSync } from 'node:fs';

const c = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

/** Icons drawn as strokes in a 24×24 box. */
const I = {
  sword: 'M12 1L14 4V15H10V4Z M7 15H17 M12 15V21 M10.5 22H13.5',
  swords: 'M4 3L17 16 M15 18L19 14 M17 16L21 20 M20 3L7 16 M5 14L9 18 M7 16L3 20',
  shield: 'M12 2L20 5V11C20 16 16 20 12 22C8 20 4 16 4 11V5Z M12 6V18 M8 10H16',
  axe: 'M12 2V22 M12 5C6 3 3 7 3 10C3 13 6 15 12 13 M12 5C18 3 21 7 21 10C21 13 18 15 12 13',
  helm: 'M5 13C5 6 19 6 19 13V21H14V14H10V21H5Z M12 6V3',
  hammer: 'M4 3H16V10H4Z M10 10V22 M16 6.5H20',
  sun: `${c(12, 12, 4)} M12 2V5 M12 19V22 M2 12H5 M19 12H22 M5 5L7 7 M17 17L19 19 M19 5L17 7 M7 17L5 19`,
  sparkle: 'M12 2L13.5 10.5L22 12L13.5 13.5L12 22L10.5 13.5L2 12L10.5 10.5Z',
  arrow: 'M3 21L20 4 M20 4H14 M20 4V10 M3 21H7 M3 21V17 M6 18H9 M6 18V15',
  bow: 'M7 2C18 7 18 17 7 22 M7 2V22 M3 12H20 M17 9L20 12L17 15',
  paw: `${c(12, 16, 4)} ${c(5, 10, 2)} ${c(9.5, 5.5, 2)} ${c(14.5, 5.5, 2)} ${c(19, 10, 2)}`,
  feather: 'M19 2C10 4 5 11 5 21C12 19 19 12 19 2Z M5 21L15 8',
  dagger: 'M12 1L14 5V13H10V5Z M8 13H16 M12 13V19',
  coin: `${c(12, 12, 9)} ${c(12, 12, 5)}`,
  mask: 'M2 9C2 6 22 6 22 9C22 14 16 15 12 12C8 15 2 14 2 9Z ' + `${c(8, 9.5, 1.6)} ${c(16, 9.5, 1.6)}`,
  vial: 'M9 2H15 M10 2V8L6 16C5 19 7 21 9 21H15C17 21 19 19 18 16L14 8V2 M7 15H17',
  candle: 'M9 10H15V22H9Z M12 10V8 M12 2C14.5 4.5 14.5 7 12 7C9.5 7 9.5 4.5 12 2Z',
  halo: 'M3 8A9 3 0 1 0 21 8A9 3 0 1 0 3 8 M12 13V22 M8 17H16',
  book: 'M3 5C6 4 10 4 12 6C14 4 18 4 21 5V19C18 18 14 18 12 20C10 18 6 18 3 19Z M12 6V20',
  crystal: 'M12 1L18 8L12 23L6 8Z M6 8H18 M12 1V23',
  star: 'M12 2L14.9 8.6L22 9.3L16.6 14L18.2 21L12 17.3L5.8 21L7.4 14L2 9.3L9.1 8.6Z',
  wand: 'M3 21L15 9 M17 3V7 M15 5H19 M20 9L21 10 M13 3L14 4',
  skull: 'M5 11C5 4 19 4 19 11C19 14 17 15 17 17H7C7 15 5 14 5 11Z ' + `${c(9, 11, 2)} ${c(15, 11, 2)} M9 17V21 M12 17V21 M15 17V21 M8 21H16`,
  flame: 'M12 1C16 6 18 10 18 14C18 18 15 22 12 22C9 22 6 18 6 14C6 11 8 9 9 7C10 10 11 11 12 11C12 8 11 5 12 1Z',
  eye: `M2 12C6 6 18 6 22 12C18 18 6 18 2 12Z ${c(12, 12, 3)}`,
  bolt: 'M13 1L5 13H11L10 23L19 10H13Z',
  wave: 'M2 9C5 6 8 6 11 9C14 12 17 12 20 9 M2 16C5 13 8 13 11 16C14 19 17 19 20 16',
  totem: 'M8 2H16V22H8Z M8 8H16 M8 15H16 M4 5H8 M16 5H20 M10.5 5H13.5 M10.5 11.5H13.5',
  mountain: 'M1 21L8 8L12 14L16 9L23 21Z',
  snowflake: 'M12 2V22 M3.3 7L20.7 17 M3.3 17L20.7 7 M9.5 3.5L12 6L14.5 3.5 M9.5 20.5L12 18L14.5 20.5',
  runeA: 'M8 1V23 M8 5L17 0 M8 12L17 7',
  runeB: 'M12 1V23 M12 9L5 3 M12 9L19 3',
  leaf: 'M4 20C4 10 10 4 20 4C20 14 14 20 4 20Z M4 20L14 10',
  moon: 'M15 2A10 10 0 1 0 22 15A8 8 0 1 1 15 2Z',
  lotus: 'M12 20C8 16 8 10 12 5C16 10 16 16 12 20Z M12 20C6 20 2 16 2 11C7 11 10 15 12 20Z M12 20C18 20 22 16 22 11C17 11 14 15 12 20Z',
  yinyang: `${c(12, 12, 10)} M12 2A5 5 0 0 1 12 12A5 5 0 0 0 12 22 ${c(12, 7, 1.3)} ${c(12, 17, 1.3)}`,
  bamboo: 'M10 1V23 M8 8H12 M8 16H12 M10 8C13 6 17 6 20 7 M10 16C13 14 16 15 18 17',
  glaive: 'M3 12C3 6 9 1 16 3C11 4 8 8 8 12C8 16 11 20 16 21C9 23 3 18 3 12Z M8 12H17 M17 10V14',
  horns: 'M4 21C4 13 6 7 10 2C9 8 9 13 11 17 M20 21C20 13 18 7 14 2C15 8 15 13 13 17',
  wing: 'M2 21C5 11 12 5 22 2C19 7 18 10 19 13C16 12 13 13 12 16C10 15 7 16 6 19Z',
  egg: 'M12 2C17 2 20 10 20 15C20 19 16 22 12 22C8 22 4 19 4 15C4 10 7 2 12 2Z M5 12L9 14.5L12 11L15 14.5L19 12',
  claw: 'M5 2C10 7 10 14 5 22 M12 2C17 7 17 14 12 22 M19 2C23 7 23 14 19 22',
};

/** Class id → icons (cycled over the ten spots of the tile). */
const SETS = {
  1: ['sword', 'shield', 'axe', 'swords', 'helm'], // Warrior
  2: ['hammer', 'sun', 'shield', 'sparkle'], // Paladin
  3: ['arrow', 'bow', 'paw', 'feather'], // Hunter
  4: ['dagger', 'coin', 'mask', 'vial'], // Rogue
  5: ['candle', 'sparkle', 'halo', 'sun'], // Priest
  6: ['snowflake', 'sword', 'runeA', 'skull', 'runeB'], // Death Knight
  7: ['bolt', 'wave', 'totem', 'mountain'], // Shaman
  8: ['book', 'crystal', 'star', 'wand'], // Mage
  9: ['skull', 'flame', 'eye', 'candle'], // Warlock
  10: ['lotus', 'yinyang', 'bamboo'], // Monk
  11: ['leaf', 'moon', 'paw', 'star'], // Druid
  12: ['glaive', 'horns', 'eye', 'flame'], // Demon Hunter
  13: ['wing', 'egg', 'flame', 'claw'], // Evoker
};

/** The same ten spots the rune tile uses, each with its own tilt. */
const SPOTS = [[30, 24, -12], [140, 40, 10], [90, 110, -6], [200, 130, 14], [28, 170, 8], [160, 200, -14], [250, 40, 4], [240, 230, -8], [60, 250, 12], [120, 170, -4]];

function tile(icons) {
  const body = SPOTS.map(([x, y, a], i) => {
    const d = I[icons[i % icons.length]];
    return `<path transform='translate(${x} ${y}) rotate(${a} 12 12) scale(1.6)' d='${d}'/>`;
  }).join('');
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='290' height='290'><g fill='none' stroke='#fff' stroke-width='1.1' stroke-linecap='round' stroke-linejoin='round' opacity='.11'>${body}</g></svg>`;
  return `url("data:image/svg+xml,${svg.replace(/</g, '%3C').replace(/>/g, '%3E').replace(/#/g, '%23').replace(/"/g, "'")}")`;
}

const css = ['/* Generated by scripts/gen-class-patterns.mjs: the background tile of each class. Do not edit by hand. */']
  .concat(Object.entries(SETS).map(([id, icons]) => `.app[data-class="${id}"] { --pattern: ${tile(icons)}; }`))
  .join('\n') + '\n';
writeFileSync(new URL('../src/ui/classPatterns.css', import.meta.url), css);
for (const k of new Set(Object.values(SETS).flat())) if (!I[k]) throw new Error(`no icon ${k}`);
console.log('wrote', Object.keys(SETS).length, 'class tiles');
