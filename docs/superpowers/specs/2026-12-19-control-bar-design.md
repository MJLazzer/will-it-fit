# Control bar and wider page (layout C)

## Why

The user keeps scrolling up and down to flip the switches they use most (no buffs / with buffs, season loot / bags,
M+ only / M+ and raid) and then back up to see the result. Locked items, an important feature, sit at the bottom of
the left column where nobody sees them. On a 2000 px screen the page is a 1500 px strip with empty sides.

Success: on a wide screen the user flips any of those switches, or removes a lock, and sees the new set without
scrolling. Anti-goal: a crowded header that hides the result, or a phone layout that gets worse.

## Approaches considered

- A. Sticky control bar only. Fixes the scrolling, leaves the empty sides.
- B. Three columns (settings / doll and bars / locks and table). Uses the width, but the switches stay in different
  columns and the page looks very different below ~1600 px.
- C. Sticky control bar plus a wider page, doll and stat bars side by side. **Picked by the user** after mockups.

## Design

1. **Control bar**, one panel that sticks to the top of the window while the page scrolls (all widths):
   - mode: Season wishlist | From bags (moves out of the tabs row, which goes away);
   - targets column: No buffs | With buffs (moves out of the Targets panel);
   - sources: M+ only | M+ and raid, shown only where it applies today (wishlist mode);
   - Find gear button (the one in the results column goes away; the narrow-screen floating copy is no longer needed
     because the bar is always in view);
   - a second line: locked items as chips (icon, name, ×), and "Clear all". Hidden when nothing is locked.
   The hints that sat under the moved switches (columnHint, sourcesHint) become a short tooltip / "?" on the switch,
   so the bar stays one or two lines.
2. **Flipping a switch in the bar searches again at once** once a result is shown, the same rule locks already
   follow. Typing numbers still waits for the button. (My call: the bar is for fast what-ifs; one click should show
   the answer.)
3. **Wider page:** max width ~1800 px on wide screens. The results column puts the two dolls (now / target) and the
   stat bars side by side when there is room, the pick table full width under them. The settings column keeps its
   own sticky scroll as today.
4. The locked-items panel in the left column goes away; locking still happens from the pick table and the item
   picker, and every lock shows in the bar.
5. Phones (≤600 px): the bar stays sticky but compact: switches scroll sideways in one row, lock chips wrap below;
   Find gear stays in the bar.

## Left to the builder

Exact spacing, chip styling (follow the existing class accent and chip look), breakpoints between 1100 and 1800 px,
and how the dropped-locks / error banners sit under the bar.
