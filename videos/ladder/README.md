<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Ladder walkthrough pictures

The scripts that take the pictures of the ladder's eight walkthroughs from the step's own workbooks (`videos/fixtures/ladder/`), open in Collabora Online. They are stills with no recording, so they do not follow `videos/scene-script.schema.json`.

```bash
node scripts/ladder-pictures.mjs --step L1
node scripts/ladder-pictures.mjs --step L4 --period first --out target/ladder/l4
```

Docker must run. `--period` is `first`, `yearEnd` or `results`; without it the run takes all three. `COLLABORA_URL` names a Collabora server that is already running.

The output folder holds one WebP for each picture and a `manifest.json`:

| Field | Holds |
| --- | --- |
| `file`, `width`, `height` | the picture and its size in pixels, taken at two pixels to one CSS pixel |
| `period`, `name` | `first`, `yearEnd` or `results`, and the layout's name for the picture |
| `workbook`, `sheet`, `cells` | where the picture is from; `cells` gives its columns and rows, such as `A:D,O` and `1:35` |
| `entries` | each cell typed: the cell, its heading and the value as a person types it |
| `totals` | the figures that the entry changes, or a result sheet's figures: the cell, its heading and the value in the finished workbook. `shown` is what the picture shows, there when it differs: the cell rounds the figure, or a recalculation changes it |

A picture hides the rows and columns between the headings and the entry, and widens a column whose text its cell cuts off. It changes no value.

## The files

- `l1.json` to `l8.json`: the step's workbook file, its layout, and the pictures of each period in order.
- `layouts/<product>.json`: the cells of a product's sheets. Every cell is named here and nowhere else, so a template that gains a column changes one file.

A layout entry is one of three kinds:

- `rows`: a sheet with one entry on each row. The run takes a picture for each row with a typed amount, so new or changed entries need no edit. `code` finds the analysis column that the entry's letter posts to.
- `cells`: named cells that one picture shows together.
- `figures`: a result sheet and the figures to quote from it.

`app/unit-tests/video/ladderPictures.test.js` checks each script against its workbooks and the ladder's books. The run itself reads each quoted figure off the open workbook. It takes every picture, then fails with a list of the figures that a recalculation changes.
