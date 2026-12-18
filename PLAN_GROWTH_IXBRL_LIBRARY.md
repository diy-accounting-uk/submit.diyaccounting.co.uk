<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: a separate iXBRL library, published to attract interest

## Operator assertions (verbatim)

> ixrbl is fine to be in the open (it's been out a while) so actually let's use that as marketing and create a task to work out how we can publish a seperate ixrbl library to attract interest. (operator, 2026-12-18)

## Status

Started 2026-12-18. IXL1 is on `NEXT.md` and does not start until the operator says so.

## What is there now

| Module | Lines | What it does |
|---|---|---|
| `app/services/accountsIxbrlCommon.js` | ~1,870 | Shared iXBRL for accounts filed at Companies House (FRS 102 and FRS 105) |
| `app/services/microEntityAccountsIxbrl.js` | ~500 | Micro-entity accounts |
| `app/services/smallCompanyAccountsIxbrl.js` | ~1,500 | Small company accounts |
| `app/services/ctComputationsIxbrl.js` | ~380 | Corporation Tax computations for the CT600 |
| `app/lib/ixbrlStructure.js` | ~150 | Structure checks |

10 files outside the tests import them. The output passed Companies House's XML Gateway review and HMRC's Transaction Engine.

## IXL1: the proposal

A written proposal for the operator, in this plan, that answers:

1. **What the library is.** Which modules go in. The input it takes: a figures object, a DIYA-GL book, or both. What stays in Submit: the filing, the gateway and the Transaction Engine.
2. **Name and home.** An npm package and a repository, for example `@diy-accounting-uk/ixbrl` or a new name under `diya-`, matching LIC4's naming. The licence: Apache-2.0 like diya-gl, or PolyForm.
3. **Who it attracts.** Developers of bookkeeping software, accountants who build their own tools, people who file their own accounts and ask an assistant how, and assistants themselves. Where each finds it: npm, GitHub, the diya-gl site, MCP registries, search.
4. **What makes it worth using.** Taxonomy versions covered, a validator, examples that pass Companies House's test gateway, a CLI and an MCP tool (`render_accounts_ixbrl`), and a page that renders a sample.
5. **The way back to Submit.** Each output, README and tool answer says where to file it: Submit.
6. **The cost.** Files and effort to extract it with Submit importing the library, the release workflow, and the work to keep it current with each taxonomy year.
7. **Risks.** A competitor saves the iXBRL work. The operator has accepted that this code is already public.
