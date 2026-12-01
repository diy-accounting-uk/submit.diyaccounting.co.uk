<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# gap12b: going concern on the Company Tax Return form, and accounts not prepared on that basis

## Merge

`origin/claude/cairn-ct35b` merged into the branch from `claude/cairn-gap12` in one merge commit.
The one conflict was in `i18n/cy.toml`: two blocks appended at the same place. Both are kept.

## (1) The Company Tax Return form

- `web/public/lib/ct600-fields.js`: `GOING_CONCERN_QUESTION`, `GOING_CONCERN_ANSWERS` and
  `GOING_CONCERN_STATEMENT_FIELD`. `accountsFromValues` sends the answer at the top level for
  micro-entity accounts and in `smallCompany` for small company accounts. `formProblems` asks for
  the answer, and asks for the statement when there is a material uncertainty. The messages reuse the
  accounts forms' `ch.accounts.going-concern-*` strings.
- `fileCompanyTaxReturn.page.js`: the question goes under a "Going concern" heading in "About the
  accounts". It uses the accounts forms' radio ids (`goingConcernBasisYes`,
  `goingConcernBasisUncertain`) and textarea id (`goingConcernStatement`).
- `hmrcCtReturnRequest.js` now requires the answer, as the accounts routes do. With no caller left
  that asks for less, `requireGoingConcern` and `readGoingConcern`'s `required` option are removed.
- The CT fixtures and scenarios, the CT behaviour steps and the CT browser test helpers answer the
  question.

## (2) Accounts not prepared on the going concern basis

| Field | Meaning |
| --- | --- |
| `goingConcernBasis: "not-going-concern"` | the third answer, on all three forms, the routes and the MCP accounts tools |
| `goingConcernStatement` | required with this answer: why the directors do not regard the company as a going concern |
| `goingConcernPreparationBasis` | new; required with this answer and refused with any other: the basis the accounts are prepared on |

What the accounting policies note says, under "Going concern" (both regimes):

1. "These financial statements have not been prepared on the going concern basis, because the
   directors do not regard the company as a going concern: <reason>". The reason is tagged
   `core:DescriptionWhyEntityNotGoing-concernOrUncertaintiesOverGoing-concernStatus`, a concept in
   `fixtures/frc-taxonomy/frs-102-2026-concepts.json`.
2. "They have been prepared on this basis: <basis>".

The hidden fact `core:FinancialStatementsArePreparedOnGoing-concernBasisTruefalse` is `false`.
Welsh for both sentences is in `WELSH_ACCOUNTS_TEXT`.

The basis used is left untagged. The only fitting concept,
`core:GeneralDescriptionBasisMeasurementUsedInPreparingFinancialStatements`, already tags the small
company's accounting policies text in the same context, so a second fact would be a duplicate.

The existing English strings of the statement box (label and hint) are unchanged, so GAP12's Welsh
entries stay current. The new radio label says the reason goes in the going concern statement, and
the new box's hint says it is only for a company that is not a going concern.

## Left open

- The video scene scripts (`videos/file-company-tax-return-*.json` and the accounts videos) do not
  answer the going concern question. GAP12 left the accounts videos in the same state, so a new
  recording of any of them stops at the form's check.
- The revision form still leaves the basis radios unanswered (GAP12's open item).
