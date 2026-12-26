<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN: corrections to the marketing pages, the course and the videos

## Operator assertions (verbatim)

> Put these UKF49 + UKF64 + UKF19 UKF55 + UKF63 on the board. Pull these out of PLAN_PRODUCT_UKULELE_FOLLOW_UPS.md into new plans groups by functional area and move them to UKF19: "3. Product extensions" "4. Income Tax and practices (not on prod yet)". drop UKF69. Then origanise the remainder of PLAN_PRODUCT_UKULELE_FOLLOW_UPS.md into new named plans in here (~/projects/diy-accounting-limited/submit.diyaccounting.co.uk) (operator, 2026-12-26)

## Status

Words and pictures that say something that is wrong or unclear. Opened 2026-12-26 with 12 tasks from `../private.diyaccounting.co.uk/engineering/submit/archive/PLAN_PRODUCT_UKULELE_FOLLOW_UPS.md`, most valuable to a customer first. Wave set `xeric` (`WAVE_SET_XERIC.md`, defined 2026-12-26) names the tasks that it takes. A task goes on `NEXT.md` when it is dispatched. The text of each task is the note as its wave set wrote it: read the code again before a task starts. A file under `target/venture/` is on the operator's Mac.

## Tasks

### Pages and the course

- [ ] **UKF57. The marketing page says that an affiliate is paid in cash.** The marketing page says that an affiliate is paid in cash, and `referrals.toml` has `payCash = false`: no job on prod moves cash. Correct the page: credit today, and cash is not open yet (operator, 2026-12-26).
- [ ] **UKF48. Lesson 9 of the course R 618 3580 puts the shop's insurance where its video does.** The page and the sample say "shop contents and public liability insurance: £420.00 to Other expenses (5002)". The video, corrected on 2026-12-26, uses the premises code, because HMRC has contents insurance with rent, rates and power (`https://www.gov.uk/expenses-if-youre-self-employed/office-property`) and public liability with legal and financial costs (`https://www.gov.uk/expenses-if-youre-self-employed/legal-financial`). No profit moves. Change the page and the sample together. **Source**: jasper's report, 2026-12-26. **Owner**: Claude Code. **Model**: Sonnet. **Repository**: spreadsheets.

### Videos, when each is next recorded

- [ ] **UKF53. "HMRC accepts" in videos that record on a simulator, and the day pass's pointer.** (1) `submit-return`, `vat-hmrc-assist` and `itsa-quarterly-update` record on the simulator and say that HMRC accepts or confirms, in the captions and in their published texts. (2) Six more say it and record on ci, which is HMRC's test service: `vat-from-books`, `itsa-annual-from-book`, `itsa-carry-back-adjustments`, `itsa-foreign-property-losses`, `itsa-foreign-property-year` and `itsa-loss-claims`. (3) "Get a day pass" shows over the Subscribe buttons in `sign-in`, `submit-return`, `vat-from-books`, `vat-hmrc-assist` and `view-return`; the two VAT videos from Excel have the corrected step. Each is corrected with its next take. **Source**: jasper's report on `second-take-faults`, 2026-12-26. **Model**: Sonnet.
- [ ] **UKF52. The course video R/618/3580: one shop with three results for one year, and three small points.** (1) Every lesson heads its statements "year ended 31 March 2027", but the sales are £89,950 in lesson 1, £179,500 in lessons 4 to 6 and £117,140 in lesson 8. (2) Two spoken figures have pence that the screen rounds: £7,831.80 and £24,372.20. (3) The incomplete records lesson speaks of a bank statement that is not on the screen. (4) The van's disposal shows no column headings. Correct the lesson with its next take. **Source**: the review of run 51915978239, 2026-12-26. **Model**: Sonnet.
- [ ] **UKF67. A headline can stay over the page after HMRC's permission step.** A headline can stay over the page after HMRC's permission step in five more scripts, and the Save headline has no target in five (lantern's report on `claude/venture-vmf-scripts` names them). Look at them when each is recorded. `assistant-vat-chatgpt` shows the Bundles page for its first second: end its setup scene on the first picture, as `assistant-vat-claude` does since faeb4505d.
- [ ] **UKF61. The recorder's highlight stays when the page moves under it.** The recorder's highlight stays where it was drawn when the page moves under it: on the VAT form the ring sits 16 px low for about a second after the ninth digit of the VAT number.

### Captions that VID1 and VID2 of `NEXT.md` carry

- [ ] **UKF32. One business name through `itsa-quarterly-update`.** The video picks "Hill Street Builders" from HMRC's list, and its check page names "BrickWork Pro Trading", the business of the book it drops. Give the simulator's business and the book one name when the video is next recorded. **Carried by**: VID1 on `NEXT.md`; it closes when VID2 makes the new recording public.
- [ ] **UKF33. The sandbox's own figures in `itsa-uk-property-year`.** HMRC's sandbox answers with sample figures, so the total it "holds" (£747.45 of rent) is not the £2,000 that the video files, and the annual submission carries its sample building claims. Add a caption that says so when the video is next recorded. **Carried by**: VID1 on `NEXT.md`; it closes when VID2 makes the new recording public.
- [ ] **UKF34. "Both businesses" in `itsa-year` and `itsa-year-part`.** The captions name a self-employment and a property business. HMRC's sandbox now lists a foreign property business too, so the list on the page has three. Change the two captions when the video is next recorded. **Carried by**: VID1 on `NEXT.md`; it closes when VID2 makes the new recording public.
- [ ] **UKF36. The first caption of the simulator videos.** Twelve videos are recorded on the simulator and open with "This is a sandbox preview against HMRC's test service, not a live filing": the four `file-company-tax-return-` ones, `itsa-quarterly-from-books`, the two `itsa-quarterly-from-excel-` ones, `itsa-quarterly-update`, `itsa-self-employment-amend`, `itsa-year-from-excel-self-employed` and the two `vat-from-excel-` ones. Their descriptions say a local simulator, which is right. Change the caption when each is next recorded. **Carried by**: VID1 on `NEXT.md`; it closes when VID2 makes the new recording public.
- [ ] **UKF37. "The quarter's" figures in `itsa-quarterly-from-books`.** Three captions say that the quarter's figures fill and that turnover is the quarter's sales. The update for 5 October holds the year so far, £55,950 from 6 April, as the form says. Change the captions when the video is next recorded. **Carried by**: VID1 on `NEXT.md`; it closes when VID2 makes the new recording public.
- [ ] **UKF38. "diya-gl book" in `file-company-tax-return-book`.** One caption and its instruction write the name in small letters; the site writes "DIYA-GL book". Change both when the video is next recorded. **Carried by**: VID1 on `NEXT.md`; it closes when VID2 makes the new recording public.
