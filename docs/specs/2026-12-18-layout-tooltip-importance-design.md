# Two-column layout, item tooltip, "Importance" fields — design

Date: 2026-12-18 · Status: approved by the user in chat ("Yes, both")

## Intent
After the gear comparison shipped the user asked for three things: the page should not be one long column; hovering an
item in "Now vs target" should show a game-style tooltip with its stats, so it is clear what to swap for what; the
weight fields are empty and their purpose is not obvious.

## Decisions (user)
- **Layout:** from ~1100 px two columns: settings left (~420 px: character, SimC, targets, options, locked items and
  picker), results right (Find gear, dolls, bars, tables), the right column sticky while scrolling. Phones unchanged.
- **Importance:** "Weight" is renamed "Importance" (UA "Важливість"), fields prefilled with 1 (an emptied field shows 1
  again on leaving it), and a plain explanation above them with an example. Under the stats table, when a target is
  missed by more than 0.5 %, a line names the missed stats and says raising their importance pulls them closer.
- **Tooltip:** on hover, keyboard focus and tap (phones) of a doll cell. Shows what the data knows exactly: name in
  quality colour, item level, slot, source (target), secondary ratings (e.g. "+201 Critical Strike"), crafted stats,
  gems, enchant, Set / → Catalyst. A target cell's tooltip also shows the worn item ("Now on you") and the rating
  change per stat (green +, red −), like the in-game compare. Not shown (not in the data, never invented): stamina,
  armor, primary stat, effects, set bonus text.

## Approaches
- Importance: (a) hide under "Advanced", (b) keep visible, prefilled, explained — **(b) chosen** by the user.
- Layout: (a) two columns settings | results — **chosen**; (b) results full width on top.
- Tooltip: one sensible build — data per cell computed with the comparison (worn ratings via the existing per-item
  resolution used by `equippedRating`), rendered next to the cell.

## Constraints
- No result or golden number changes. Ratings in the tooltip are the same numbers the solver uses (verified: the
  user's worn legs, Greaves of the Consecrated Flame 334 redirected from Chausses of Unbound Rancor → +201 crit, as in
  game).
- EN + UA strings; keyboard usable; no horizontal overflow at 375 px.

## Left to the builder
Tooltip placement details, exact column widths, the sticky offset.
