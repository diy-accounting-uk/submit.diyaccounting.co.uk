<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# Ladder workbooks

The workbooks of diya-gl's sample ladder (the cheese shop, steps L1 to L8), written by diya-gl's `save_workbook` into the spreadsheet package of each step's product. The `manual-*` scene scripts open them with `scripts/collabora-sheet-host.js --file`.

| File      | Product            | Year                     | Used by                                              |
| --------- | ------------------ | ------------------------ | ---------------------------------------------------- |
| `L1.xlsx` | Basic Sole Trader  | 2026-04-01 to 2027-03-31 | `manual-basic-sole-trader.json`                      |
| `L2.zip`  | Self Employed      | 2026-04-01 to 2027-03-31 |                                                      |
| `L3.zip`  | Self Employed      | 2026-04-01 to 2027-03-31 |                                                      |
| `L4.zip`  | Self Employed      | 2026-04-01 to 2027-03-31 | `manual-self-employed.json`                          |
| `L5.zip`  | Company            | 2026-04-01 to 2027-03-31 |                                                      |
| `L6.zip`  | Company            | 2026-04-01 to 2027-03-31 |                                                      |
| `L7.zip`  | Company            | 2026-04-01 to 2027-03-31 | `manual-company.json`, `manual-payslip.json`         |
| `L8.xlsx` | Taxi Driver        | 2026-04-06 to 2027-04-05 | `manual-taxi-driver.json`                            |

The partnership variant of L2 is not written: no scene script uses it.

## Write them again

The repository pins an older diya-gl. Install the version that ships the ladder beside the pin, without saving it, then run the writer:

```bash
npm install --no-save @diy-accounting-uk/diya-gl@1.2.118
rm videos/fixtures/ladder/L*.xlsx videos/fixtures/ladder/L*.zip
node videos/fixtures/ladder/write-ladder-workbooks.mjs
```

The writer keeps a step whose file is already here, so remove the files first to write them all again. `npm ci` puts the pinned diya-gl back.
