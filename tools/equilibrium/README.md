# Order-set equilibrium tool

A standalone page for comparing candidate order sets in a two-sided Diplomacy conflict
(each side may be a coalition of several countries).

1. Enter a position, assign countries to Side A, Side B or neither, and write several
   candidate order sets per side.
2. The tool adjudicates every pairing of order sets (movement phase, Classic map,
   DATC rules with the Szykman rule for convoy paradoxes) and shows the outcome grid.
3. It never judges positions itself. It asks you only: *is this board better than that
   board for this side?* An order set is removed when another order set of the same side
   gives a board you judged strictly better against **every** remaining enemy order set.
   Removal repeats on both sides until no answer could remove anything more.
4. What remains are the order sets playable in equilibrium, and the boards they can produce.

Questions are kept to a minimum: identical boards are never asked about, a pair stops at its
first "not better", each pair of boards is asked about once, and transitivity is applied.
Answers are stored per board, so they survive edits that reproduce the same boards.

## Files

- `dist/equilibrium.html`: the built page; open it in a browser, nothing else needed.
- `src/`: map lookups, order parser, adjudicator, elimination engine, page and app code.
- `src/map-data.js`: generated from `variants/Classic/install.php` by `scripts/extract-map.mjs`.

## Commands (Node 18+)

    npm test             # adjudicator (DATC cases) and elimination tests
    npm run build        # writes dist/equilibrium.html, inlining the Classic map images
    npm run extract-map  # regenerates src/map-data.js
