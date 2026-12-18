# Weapon meta: pick weapons the way top players wear them

## Why

The solver only knows what the game allows. For Holy Paladin that is a shield or a held-in-off-hand item, a one- or
two-hander. So it hands out a held-in-off-hand item or a crafted two-handed mace when it fits the stats better, and the
user's verdict is "nobody dresses a character like that". A set is only useful if a player would actually wear it.

## Goal

Each spec gets weapons in the categories the top players of the season wear. Example: Holy Paladin gets a one-hander and
a shield, because 100% of the top M+ players wear exactly that.

Non-goals (this change): specific items (trinkets, embellishments), crafted placement, stat priorities, talents. The same
source data has them, so they can come later.

Anti-goals: a meta that bans a whole hand and makes the set impossible; banning a mace just because the top players
happen to use swords right now; a site that breaks when the meta source is down.

## Approaches

- **A, chosen by the user: mythicstats.com as the main source, murlok.io as the fallback.** mythicstats gives item ids
  and the share of players per slot (top 800 M+ logs of the last two weeks, about 200 characters per spec). murlok gives
  item names and counts for the top 50 players.
- B: mythicstats only. Less code, but the meta is stale whenever its page cannot be read.
- C: also Raider.IO's API. Hundreds of requests and our own counting, for what the two sites already count.

## Design

**Categories, not weapon types.** Main hand: one-handed or two-handed. Off hand: shield, held-in-off-hand item, or a
second weapon. A category is in the meta when at least 10% of the top players wear it (summed over its items).

**When it is read.** During the data update (`npm run data`, also the "Refresh season data" workflow), once per spec:
mythicstats `/spec/<spec>-<class>`; if that page fails or has no weapon rows, murlok `/<class>/<spec>/m+`. Items are
matched to the season data by id (mythicstats) or by name (murlok); items not in the data are skipped. The result is
stored in the season data per spec with its source and date. Nothing is fetched by the site itself.

**When it is applied.** Every search, wishlist and bags alike: weapon candidates outside the meta categories are left out.
Exceptions, so a set is always possible:
- a locked item is always allowed (the user chose it);
- if leaving out a category would leave a hand with nothing to wear, that hand keeps the game rules;
- a spec with no meta (both sources failed, or a new spec) keeps the game rules.

**What the user sees.** The sets change, nothing else on the page, apart from one muted line under the results:
"Weapons follow what top M+ players wear (mythicstats.com, <date>)" / "Зброя — як у топ-гравців M+ (mythicstats.com,
<date>)", naming murlok.io when that was the source.

**Failure handling.** A page that cannot be read gives a warning in the data update, not a failed build. The parsers are
tested on saved excerpts of both pages, so a redesign that breaks them shows up as a failing test on the next update.

## Left to the builder

Exact parser code, the spec slug mapping (from class and spec names in the data), where the filter sits (candidate
building or the solver's hand groups), and the share calculation for murlok (counts over players).
