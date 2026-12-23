<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Ladder workbooks

The workbooks of diya-gl's sample ladder (the cheese shop, steps L1 to L8), written by diya-gl's `save_workbook` into the spreadsheet package of each step's product. The `manual-*` scene scripts open them with `scripts/collabora-sheet-host.js --file`, and the `course-*` scene scripts with `--workbooks-of`. A `course-*` script reads each figure it speaks and types from these workbooks, so a new set of workbooks changes the video at the next recording. The walkthrough scripts in `videos/ladder/` take their pictures from every step.

Each step's folder holds one file, named for its product. Collabora's title bar shows an .xlsx file's name, so the name is the one a reader knows the product by. A package zip keeps its own workbook names inside, because its workbooks link to each other by them.

| File      | Product            | Year                     | Used by                                              |
| --------- | ------------------ | ------------------------ | ---------------------------------------------------- |
| `L1/BasicSoleTrader.xlsx` | Basic Sole Trader  | 2026-04-01 to 2027-03-31 | `manual-basic-sole-trader.json`, `course-h-618-3583.json`, `course-r-618-3580.json` |
| `L2/SelfEmployed.zip`  | Self Employed      | 2026-04-01 to 2027-03-31 | `course-h-618-3583.json`, `course-r-618-3580.json` |
| `L3/SelfEmployed.zip`  | Self Employed      | 2026-04-01 to 2027-03-31 | `course-y-618-3581.json` |
| `L4/SelfEmployed.zip`  | Self Employed      | 2026-04-01 to 2027-03-31 | `manual-self-employed.json`, `course-y-618-3581.json` |
| `L5/Company.zip`  | Company            | 2026-04-01 to 2027-03-31 | `course-h-618-3583.json`, `course-k-618-3584.json`, `course-r-618-3580.json` |
| `L6/Company.zip`  | Company            | 2026-04-01 to 2027-03-31 | `course-k-618-3584.json`, `course-r-618-3580.json`, `course-y-618-3581.json` |
| `L7/Company.zip`  | Company            | 2026-04-01 to 2027-03-31 | `manual-company.json`, `manual-payslip.json`, `course-k-618-3584.json`, `course-r-618-3580.json`, `course-y-618-3581.json` |
| `L8/TaxiDriver.xlsx` | Taxi Driver        | 2026-04-06 to 2027-04-05 | `manual-taxi-driver.json`                            |

The partnership variant of L2 is not written: no scene script uses it.

## Write them again

The writer reads the ladder from the diya-gl that `package.json` pins:

```bash
rm -r videos/fixtures/ladder/L[1-8]
node videos/fixtures/ladder/write-ladder-workbooks.mjs
```

The writer keeps a step whose file is already here, so remove the step folders first to write them all again.
