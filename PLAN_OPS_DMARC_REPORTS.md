<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->

# PLAN_OPS_DMARC_REPORTS

DMARC reports stop reaching support@. Submit reads them, and emails the operator only when a report shows a failure or cannot be read.

Status: DMR1 (68b168d14) and DMR2 (51819d046) are on prod since 2026-12-23 20:31Z (wave set `solstice`, PR #1001). Both runs of 2026-12-24 07:00Z passed. Prod read 23 reports, GoDaddy's among them, with `unreadable` empty. ci read one fixture, found the other unreadable as made, and sent one email. Left: DMR3, which can start, and the proof of a correction of DMR2 (ff8e7920a, on prod since 2026-12-24 12:51Z, PR #1008) by the run of 2026-12-25 07:00Z: a GoDaddy report names no DKIM selector, so our own Google mail in it read as an unknown sender.

## Operator assertions (verbatim)

> Please can you check the "Report Domain" emails in the support account. I only need to know of emails that fail the check and these ziped attachements containing XML are too much effort to scan (operator, 2026-12-22)

> how can I have: 1. An inbox that only gets relevant notifications. 2. Relevant notifications with useful infornmation immediately visible in message bodies (operator, 2026-12-22)

> I am just complaining about DMARC. (operator, 2026-12-22)

> Order of work
> 1. Fix the reader, and email you if a report can't be read.
> 2. Add the failure email.
> 3. Remove support@ from the DMARC record.
> (operator, 2026-12-22)

## How the reports travel today

1. The `_dmarc.diyaccounting.co.uk` record names two report addresses: `support@diyaccounting.co.uk` and `rua@dmarc.diyaccounting.co.uk`. Each mail provider sends its reports to both.
2. The MX record of `dmarc.diyaccounting.co.uk` points to Amazon SES in eu-west-2. A receipt rule stores each email in `prod-env-dmarc-reports-972912397388`, under `inbound/`.
3. `app/functions/ops/dmarcWeeklyCheck.js` runs every Monday at 07:00 UTC. It reads the 7 days before, and writes `weekly/<run date>.json`.
4. Two alarms read its metrics: `prod-env-dmarc-our-mail-failing` and `prod-env-dmarc-new-passing-source`. Each alarm description names the weekly file, and gives no figures.

Support@ received 46 reports from 2026-11-29 to 2026-12-22. They cover 166 messages, and all of them passed SPF and DKIM.

## Problems

1. **The check cannot read GoDaddy's reports.** The run of 2026-12-21 read 20 emails and listed 4 as unreadable. All 4 are from GoDaddy's report sender, at the domain `secureserver.net`. Their XML declaration uses single quotes (`<?xml version='1.0' encoding='UTF-8'?>`), and happy-dom's parser (`app/lib/xmlDom.js`) answers "Malformed declaration expecting version". With double quotes in the declaration, the same 4 reports parse (tested 2026-12-22).
2. **Nothing tells the operator that a report was not read.** The weekly file lists it under `unreadable`. No metric, alarm or message carries it.
3. **A failure alert carries no facts.** The operator must open a JSON file in S3 to see what failed.
4. **Mail that fails both SPF and DKIM raises nothing.** `evaluateReports` counts it as a spoof. Our own mail lands there too when both of its checks fail, because `classifyRow` needs one pass to name the sender.

## Tasks

The order is fixed. DMR3 waits for DMR1 and DMR2 on prod, because the copies in support@ are the only complete set until then.

### DMR1. Fix the reader, and email the operator when a report cannot be read

Repository: submit.

- `app/lib/dmarcReport.js`: remove the XML declaration before the parse. The text is already decoded as UTF-8. Leave `app/lib/xmlDom.js` as it is, because the Companies House and HMRC code uses it.
- Keep the refusal of a report that declares entities. Its two tests stay.
- Add a GoDaddy report to `app/unit-tests/fixtures/dmarc-aggregate/`, with its single-quoted declaration.
- `app/functions/ops/dmarcWeeklyCheck.js`: when `unreadable` is not empty, request an email to the operator. The email gives, for each report, the sender, the date, the subject and the error.
- Send it through the path that exists: `requestCustomerEmail`, with a new kind in `OPERATOR_ONLY_KINDS` and its text in `buildOperatorNotice` (`app/lib/customerEmailTemplates.js`). The recipient is `SUBMIT_OPERATOR_NOTIFY_EMAIL`, which is `antony@diyaccounting.co.uk`.
- `EmailStack.java`: give the DMARC Lambda `ACTIVITY_BUS_NAME`, and `events:PutEvents` on the activity bus.

An unreadable email can come from anyone, because the address is public. The notice prints its sender and subject as plain text, with a length limit and no links.

### DMR2. Add the failure email

Repository: submit.

- Send one email for each run that finds a failure. A run with no failure and no unreadable report sends nothing.
- The run sends one email at most. When it finds failures and unreadable reports, both go in the same email.
- The subject gives the count and the sender. The body gives the facts, with no attachment and no link to S3:

```
Subject: DMARC: 12 of our emails failed, sent by Google Workspace

12 of 87 emails failed DKIM, 14 to 20 December.
Reported by: Yahoo (9), Microsoft (3)
Sending server: 203.0.113.41
Next step: check the Google Workspace DKIM record
```

- The figures in this example are made up. The real ones come from `alarmRows` and the totals of `evaluateReports`.
- Cover three kinds of row, each with its own next step:

| Row | Today | Next step in the email |
|---|---|---|
| Our mail fails DKIM (Google Workspace or SES) | Alarm | Check that sender's DKIM record |
| An unknown sender passes as us | Alarm | Find out who it is, and remove its access if it is not ours |
| Mail fails both SPF and DKIM | Counted as a spoof, no alarm | Check whether the sending server is ours |

- The two alarms stay as they are.

### DMR3. Remove support@ from the DMARC record

Repository: root.

- The new value is `v=DMARC1; p=reject; pct=100; fo=1; rua=mailto:rua@dmarc.diyaccounting.co.uk`.
- Change it in `RootDnsStack.java` (the `DmarcDiyaccounting` record and the comment above it), in `RootDnsStackTest.java` (the name and value of the `publishesADmarcRecord...` test) and in `root-zone/manual-records.json`.
- Deploy the root repository.

Before it: one scheduled run on prod has `unreadable` empty, with a GoDaddy report among those it read.

To undo it, put support@ back in the record. Its TTL is 60 seconds.

## Verification

| Task | Proof |
|---|---|
| DMR1 | The GoDaddy fixture parses in a unit test. The handler test requests one email for an unreadable report. The 20 emails of the 2026-12-21 run read with 0 unreadable. |
| DMR2 | A handler test for each kind of row, for a run with nothing to report (no email), and for a run with a failure and an unreadable report (one email). A ci run with a failing fixture reaches the send worker, whose ci recipient is the SES simulator. |
| DMR3 | `dig +short TXT _dmarc.diyaccounting.co.uk` shows one address. The next day's reports arrive in `inbound/`, and none arrives in support@ after the providers' caches expire. |

## Decision (operator, 2026-12-23)

**How often the check runs.** The policy is `p=reject`, so a provider refuses our mail that fails. A weekly run can report that up to 7 days late. A daily run, over the day before, reports it the next morning. **Daily**, as part of DMR2. The schedule, the window (the day before), the `weekly/` prefix and the names that say "weekly" change with it, in the code, the alarm descriptions and the tests. Reports arrive up to a day late, so the run also reads the inbound emails that no earlier run read.
