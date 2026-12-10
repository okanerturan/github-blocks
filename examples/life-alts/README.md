# Life alternatives

Dark-theme Game of Life snapshots on okturan's real GitHub contribution graph.
Not part of the README gallery. Refresh with `node scripts/render-life-alts.mjs`.

Each SVG is 896px wide, CSS keyframes only (no JavaScript), GitHub greens, bounded 7-row board.

| File | Rule | What it does |
| --- | --- | --- |
| `okturan-classic.svg` | B3/S23 | Classic Conway Life. Commit days start alive. |
| `okturan-highlife.svg` | B36/S23 | HighLife. Extra birth on 6 neighbors. |
| `okturan-maze.svg` | B3/S12345 | Maze. Tends to carve corridors through the graph. |
| `okturan-agar.svg` | B3/S012345678 | Life without Death. Cells never die; the graph only fills. |
| `okturan-brain.svg` | Brian's Brain | Three states: off, firing, refractory. Sparks race through commit days. |
| `okturan-age.svg` | B3/S23 (age) | Classic Life over a dim underlay of the original year. Live cells tint by age. |
