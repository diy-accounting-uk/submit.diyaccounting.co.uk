<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# GAP12: going concern on the accounts forms

## Sources read

FRC, FRS 102 (September 2024), media.frc.org.uk/documents/FRS_102_September_2024_Redacted_edition_UkckFQ0.pdf, text extracted with pdftotext:

- 3.8: "When preparing financial statements, the management of an entity using this FRS shall make an assessment of the entity's ability to continue as a going concern. ... management takes into account all available information about the future, which is at least, but is not limited to, 12 months from the date when the financial statements are authorised for issue."
- 3.8A: "When an entity prepares financial statements on a going concern basis, it shall disclose that fact, together with confirmation that management has considered information about the future as set out in paragraph 3.8. It shall also disclose, in accordance with paragraph 8.6, any significant judgements made in assessing the entity's ability to continue as a going concern."
- 3.9: "When management is aware, in making its assessment, of material uncertainties related to events or conditions that may cast significant doubt upon the entity's ability to continue as a going concern, the entity shall disclose those uncertainties. When an entity does not prepare financial statements on a going concern basis, it shall disclose that fact, together with the basis on which it prepared the financial statements and the reason why the entity is not regarded as a going concern."
- 1AC.2C (Appendix C to Section 1A): "A small entity shall provide the disclosures set out in paragraph 3.8A and 3.9."

FRC, FRS 105 (September 2024), media.frc.org.uk/documents/FRS_105_September_2024_Redacted_edition_zZFkzvN.pdf:

- 3.3: management assesses whether the going concern basis of accounting is appropriate, looking at least 12 months from the date the financial statements are authorised for issue.

Row S8 of the evidence register can now cite FRS 102 3.8A, 3.9 and 1AC.2C in place of "FRS 102 paragraph unread".

## What the accounts say

Accounting policies note, under the heading "Going concern" (both regimes; the small company note puts it after "Basis of preparation"):

1. Always: "These financial statements have been prepared on the going concern basis. The directors have considered information about the company's future covering at least 12 months from the date they approved these financial statements." (3.8A's fact and confirmation.)
2. With a material uncertainty: "The directors are aware of material uncertainties that may cast significant doubt on the company's ability to continue as a going concern: <statement>" (3.9).
3. Without one, the director's optional text follows as its own paragraph (3.8A's significant judgements).

Facts: `core:FinancialStatementsArePreparedOnGoing-concernBasisTruefalse` true (hidden) for either answer; `core:DescriptionGoing-concernStatus` tags the director's own text only, so a revision reads it back into the same box. Welsh wording is in `WELSH_ACCOUNTS_TEXT`.

## Request

- Micro-entity: top-level `goingConcernBasis` (`going-concern` | `material-uncertainty`) and `goingConcernStatement`.
- Small company: `smallCompany.goingConcernBasis` and the existing `smallCompany.goingConcernStatement`.
- Required on `companies-house/accounts` and `companies-house/accounts/render`; a material uncertainty needs a non-blank statement.
- Optional on the Company Tax Return request (`hmrcCtReturnRequest.js`), whose form does not ask yet: an answer given is checked and stated.
- MCP: both micro tools take the two top-level fields, the small tools take them inside `smallCompany`; `goingConcernBasis` is required.

## Open

- The Company Tax Return form (`ct600-fields.js`, the CT600 page) asks no going concern question, so the accounts HMRC receives with a return state no basis unless the request carries one.
- No answer exists for accounts not prepared on the going concern basis (the second sentence of 3.9).
- The test-service fixtures' small company `goingConcernStatement` texts repeat the basis sentence the document now prints.
- The revision form leaves the basis radios unanswered, so the director answers again at each filing.
