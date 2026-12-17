import { describe, it, expect } from 'vitest';
import { hasIncArray, parseIncArray } from '../../scripts/data/sources/incParser';

const SRC = `
// Curve points data
static constexpr std::array<curve_point_t, 2> __curve_point_data { {
  { 21024,  0,    0.00000f,    0.00000f }, /* comment, with } brace */
  { 21024,  1,   30.00000f,   30.00000f },
} };
static constexpr double __combat_ratings[][3] = {
  { 1.5, 2, 3e2 },
  { -4, 0x10, 0x0000000000000001 },
};
static spell_data_t __spell_data[1] = {
  { "Mark of the \\"Wild\\"", 1126, { 0, 64 }, &__item_stats_data[12] },
};
`;

describe('parseIncArray', () => {
  it('parses std::array initialisers and strips the extra brace pair', () => {
    expect(parseIncArray(SRC, '__curve_point_data', true)).toEqual([[21024, 0, 0, 0], [21024, 1, 30, 30]]);
  });
  it('parses C arrays with numbers, hex and 64-bit masks', () => {
    expect(parseIncArray(SRC, '__combat_ratings', false)).toEqual([[1.5, 2, 300], [-4, 16, '0x0000000000000001']]);
  });
  it('parses strings with escapes, nested arrays and raw tokens', () => {
    expect(parseIncArray(SRC, '__spell_data', false)).toEqual([['Mark of the "Wild"', 1126, [0, 64], '&__item_stats_data[12]']]);
  });
  it('throws for an unknown array', () => {
    expect(() => parseIncArray(SRC, '__nope', false)).toThrow();
  });
  it('hasIncArray finds declarations only, not uses or longer names', () => {
    const src = 'static item_t __chunk1[2] = { };\nconst auto* list[] = { __chunk1, __chunk10 };';
    expect(hasIncArray(src, '__chunk1')).toBe(true);
    expect(hasIncArray(src, '__chunk10')).toBe(false);
    expect(hasIncArray(SRC, '__curve_point_data')).toBe(true);
  });
  it('propagates errors from a malformed array', () => {
    expect(() => parseIncArray('static int __bad[] = { { 1, 2 ;', '__bad', false)).toThrow();
  });
});
