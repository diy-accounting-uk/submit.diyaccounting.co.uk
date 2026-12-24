// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";
import {
  classifyRow,
  evaluateReports,
  FINDING_MAX_NAMES,
  findingsOf,
  parseAggregateReport,
  reportEmailHeaders,
  reportFromEmail,
  REPORT_EMAIL_MAX_BYTES,
  REPORT_MAX_BYTES,
  REPORT_MAX_MARKUP,
} from "@app/lib/dmarcReport.js";

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "dmarc-aggregate");
const fixture = (name) => readFileSync(path.join(fixturesDir, name), "utf8");

const SES_SELECTORS = ["ghgpz2igzwcjaaz3jb2x6gbwoxw46wsj", "vscv63exiqplxjk7dwfj4vfgivs3ly6w", "xtljigdv6euzbquludjntmw5zj2347kx"];
const SENDERS = { domain: "diyaccounting.co.uk", sesSelectors: SES_SELECTORS };

const totalsOf = async (...xmls) => evaluateReports(await Promise.all(xmls.map(parseAggregateReport)), SENDERS);

// A zip of one deflated member, enough for unzipFirstEntry, which reads the central directory.
function zipOf(name, content) {
  const nameBytes = Buffer.from(name);
  const data = zlib.deflateRawSync(Buffer.from(content));
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(Buffer.byteLength(content), 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt32LE(Buffer.byteLength(content), 24);
  central.writeUInt16LE(nameBytes.length, 28);
  central.writeUInt32LE(0, 42);
  const centralOffset = local.length + nameBytes.length + data.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(central.length + nameBytes.length, 12);
  end.writeUInt32LE(centralOffset, 16);
  return Buffer.concat([local, nameBytes, data, central, nameBytes, end]);
}

// The Authentication-Results header SES adds on receipt for google.com's report mail, folded as SES folds it.
const SES_AUTHENTICATED = [
  "Authentication-Results: amazonses.com;",
  " spf=pass (spfCheck: domain of google.com designates 209.85.220.41 as permitted sender) client-ip=209.85.220.41; envelope-from=noreply-dmarc-support@google.com; helo=mail-sor-f41.google.com;",
  " dkim=pass header.i=@google.com;",
  " dmarc=pass header.from=google.com;",
].join("\r\n");

// A message as SES stores it, carrying one attachment in a multipart body.
function emailWith(name, contentType, bytes, { verdict = "PASS", authentication = SES_AUTHENTICATED } = {}) {
  const base64 = bytes
    .toString("base64")
    .match(/.{1,76}/g)
    .join("\r\n");
  return [
    ...(authentication ? [authentication] : []),
    `X-SES-Virus-Verdict: ${verdict}`,
    "From: noreply-dmarc-support@google.com",
    "To: rua@dmarc.diyaccounting.co.uk",
    "Subject: Report domain: diyaccounting.co.uk",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="b1"',
    "",
    "--b1",
    "Content-Type: text/plain",
    "",
    "This is an aggregate report.",
    "--b1",
    `Content-Type: ${contentType};`,
    `\tname="${name}"`,
    `Content-Disposition: attachment; filename="${name}"`,
    "Content-Transfer-Encoding: base64",
    "",
    base64,
    "--b1--",
    "",
  ].join("\r\n");
}

// The all-pass report with its first record changed by a function of the record's text.
function withFirstRecord(change) {
  const xml = fixture("google-2026-12-03-all-pass.xml");
  const start = xml.indexOf("<record>");
  const end = xml.indexOf("</record>", start) + "</record>".length;
  return `${xml.slice(0, start)}${change(xml.slice(start, end))}${xml.slice(end)}`;
}

function onlyRecord(record, { domain = "diyaccounting.co.uk", reportId = "r-1" } = {}) {
  return `<?xml version="1.0"?><feedback><report_metadata><org_name>example.org</org_name><report_id>${reportId}</report_id>
<date_range><begin>1</begin><end>2</end></date_range></report_metadata>
<policy_published><domain>${domain}</domain><p>reject</p></policy_published>${record}</feedback>`;
}

function record({ count = 1, policyDkim, policySpf, dkim = [], spf = [] }) {
  const dkimXml = dkim.map(
    (d) => `<dkim><domain>${d.domain}</domain><result>${d.result}</result><selector>${d.selector}</selector></dkim>`,
  );
  const spfXml = spf.map((s) => `<spf><domain>${s.domain}</domain><result>${s.result}</result></spf>`);
  return `<record><row><source_ip>203.0.113.5</source_ip><count>${count}</count><policy_evaluated><disposition>none</disposition>
<dkim>${policyDkim}</dkim><spf>${policySpf}</spf></policy_evaluated></row><identifiers><header_from>diyaccounting.co.uk</header_from></identifiers>
<auth_results>${dkimXml.join("")}${spfXml.join("")}</auth_results></record>`;
}

describe("dmarcReport fixtures", () => {
  it("counts Google Workspace and SES mail in an all-pass report and raises nothing", async () => {
    const totals = await totalsOf(fixture("google-2026-12-03-all-pass.xml"));
    expect(totals.reportsRead).toBe(1);
    expect(totals.messages).toEqual({ google: 3, ses: 19, other: 0 });
    expect(totals.ourMailFailing).toBe(0);
    expect(totals.newPassingSource).toBe(0);
    expect(totals.spoofs).toBe(0);
  });

  it("reads a report whose XML declaration is in single quotes", async () => {
    const report = await parseAggregateReport(fixture("godaddy-single-quoted-declaration.xml"));
    expect(report).toMatchObject({ orgName: "GoDaddy", reportId: "example-godaddy-1", domain: "example.com" });
    const totals = evaluateReports([report], { domain: "example.com", sesSelectors: [] });
    expect(totals.messages).toEqual({ google: 2, ses: 0, other: 0 });
    expect(totals.ourMailFailing + totals.newPassingSource + totals.spoofs).toBe(0);
  });

  it("counts a forged-selector spoof as a spoof beside an SES pass", async () => {
    const totals = await totalsOf(fixture("google-2026-11-17-spoof-forged-selector.xml"));
    expect(totals.messages).toEqual({ google: 0, ses: 1, other: 2 });
    expect(totals.spoofs).toBe(2);
    expect(totals.spoofSources).toEqual(["192.0.2.10", "198.51.100.20"]);
    expect(totals.ourMailFailing + totals.newPassingSource).toBe(0);
  });

  it("counts a spoof whose SPF for our domain soft-fails as a spoof", async () => {
    const totals = await totalsOf(fixture("google-2026-11-10-spoof-spf-softfail.xml"));
    expect(totals.spoofs).toBe(1);
    expect(totals.messages).toEqual({ google: 0, ses: 0, other: 1 });
    expect(totals.ourMailFailing + totals.newPassingSource).toBe(0);
  });

  it("reads a report in the DMARC 2.0 namespace", async () => {
    const report = await parseAggregateReport(fixture("seznam-2026-11-29-dmarc2-namespace.xml"));
    expect(report.domain).toBe("diyaccounting.co.uk");
    expect(report.reportId).toBe("szn_diyaccounting.co.uk-2026-11-29");
    expect(evaluateReports([report], SENDERS).messages).toEqual({ google: 1, ses: 0, other: 0 });
  });

  it("raises nothing for forwarded Google Workspace mail whose SPF fails and DKIM passes", async () => {
    const totals = await totalsOf(fixture("amazonses-2026-11-15-forwarded.xml"));
    expect(totals.messages).toEqual({ google: 1, ses: 0, other: 0 });
    expect(totals.ourMailFailing + totals.newPassingSource + totals.spoofs).toBe(0);
  });
});

describe("dmarcReport alert rules", () => {
  it("raises our mail failing for a Google row whose DKIM fails", async () => {
    const xml = withFirstRecord(() =>
      record({
        count: 2,
        policyDkim: "fail",
        policySpf: "pass",
        dkim: [{ domain: "diyaccounting.co.uk", selector: "google", result: "fail" }],
        spf: [{ domain: "diyaccounting.co.uk", result: "pass" }],
      }),
    );
    const totals = await totalsOf(xml);
    expect(totals.ourMailFailing).toBe(2);
    expect(totals.alarmRows).toEqual([expect.objectContaining({ sender: "google", count: 2, reportId: "8597073967254743723" })]);
  });

  it("raises our mail failing for an SES row whose DKIM fails while SPF passes", async () => {
    const xml = withFirstRecord((text) =>
      text.replace("<dkim>pass</dkim>", "<dkim>fail</dkim>").replace("<result>pass</result>", "<result>fail</result>"),
    );
    const totals = await totalsOf(xml);
    expect(totals.ourMailFailing).toBe(1);
    expect(totals.alarmRows[0].sender).toBe("ses");
  });

  it("raises a new passing source for a selector of ours it does not know that passes", async () => {
    const totals = await totalsOf(
      onlyRecord(
        record({ policyDkim: "pass", policySpf: "fail", dkim: [{ domain: "diyaccounting.co.uk", selector: "newkey", result: "pass" }] }),
      ),
    );
    expect(totals.newPassingSource).toBe(1);
    expect(totals.ourMailFailing).toBe(0);
    expect(totals.alarmRows[0].sender).toBe("other");
  });

  it.each([
    ["our Google mail", "diyaccounting.co.uk", { google: 1, ses: 0, other: 0 }, 0],
    ["our SES mail", "bounce.diyaccounting.co.uk", { google: 0, ses: 1, other: 0 }, 0],
    ["an unknown sender, when SPF passes for another domain", "example.net", { google: 0, ses: 0, other: 1 }, 1],
  ])("takes a passing signature with no selector for %s", async (_name, envelopeDomain, messages, newPassingSource) => {
    const row = record({
      policyDkim: "pass",
      policySpf: "pass",
      dkim: [{ domain: "diyaccounting.co.uk", selector: "unnamed", result: "pass" }],
      spf: [{ domain: envelopeDomain, result: "pass" }],
    }).replace("<selector>unnamed</selector>", "");
    const totals = await totalsOf(onlyRecord(row));
    expect(totals.messages).toEqual(messages);
    expect(totals.newPassingSource).toBe(newPassingSource);
  });

  it("names no sender for a failing signature with no selector", async () => {
    const row = record({
      policyDkim: "fail",
      policySpf: "pass",
      dkim: [{ domain: "diyaccounting.co.uk", selector: "unnamed", result: "fail" }],
      spf: [{ domain: "diyaccounting.co.uk", result: "pass" }],
    }).replace("<selector>unnamed</selector>", "");
    expect((await totalsOf(onlyRecord(row))).messages).toEqual({ google: 0, ses: 0, other: 1 });
  });

  it("raises nothing for a forged smtp selector that fails", async () => {
    const totals = await totalsOf(
      onlyRecord(
        record({ policyDkim: "fail", policySpf: "fail", dkim: [{ domain: "diyaccounting.co.uk", selector: "smtp", result: "fail" }] }),
      ),
    );
    expect(totals.spoofs).toBe(1);
    expect(totals.ourMailFailing + totals.newPassingSource).toBe(0);
  });

  it("lists a report for another domain and counts none of it", async () => {
    const totals = await totalsOf(onlyRecord(record({ policyDkim: "pass", policySpf: "pass" }), { domain: "example.com" }));
    expect(totals.reportsRead).toBe(0);
    expect(totals.newPassingSource).toBe(0);
    expect(totals.otherDomainReports).toMatchObject([{ reporter: "example.org", reportId: "r-1", domain: "example.com" }]);
  });

  it("counts a report that the same sender sent twice once, and says so", async () => {
    const xml = fixture("google-2026-12-03-all-pass.xml");
    const totals = await totalsOf(xml, xml);
    expect(totals.reportsRead).toBe(1);
    expect(totals.reportsRepeated).toBe(1);
    expect(totals.messages.ses).toBe(19);
  });

  const googleFailing = (count) =>
    record({
      count,
      policyDkim: "fail",
      policySpf: "pass",
      dkim: [{ domain: "diyaccounting.co.uk", selector: "google", result: "fail" }],
      spf: [{ domain: "diyaccounting.co.uk", result: "pass" }],
    });

  it.each([
    ["another sender", { senderDomain: "example.net" }],
    ["the same sender with other rows", { senderDomain: "example.org" }],
  ])("counts a report whose id %s used before", async (_, { senderDomain }) => {
    const first = { ...(await parseAggregateReport(onlyRecord(googleFailing(0)))), senderDomain };
    const second = { ...(await parseAggregateReport(onlyRecord(googleFailing(7)))), senderDomain: "example.org" };
    expect(evaluateReports([first, second], SENDERS)).toMatchObject({ reportsRead: 2, reportsRepeated: 0, ourMailFailing: 7 });
  });

  it("counts two different reports that give no id", async () => {
    const withoutId = (count) => onlyRecord(googleFailing(count)).replace("<report_id>r-1</report_id>", "");
    expect((await totalsOf(withoutId(1), withoutId(7))).ourMailFailing).toBe(8);
  });

  it("names no sender for a row signed by amazonses.com alone", async () => {
    const row = (
      await parseAggregateReport(
        onlyRecord(record({ policyDkim: "fail", policySpf: "fail", dkim: [{ domain: "amazonses.com", selector: "x", result: "pass" }] })),
      )
    ).rows[0];
    expect(classifyRow(row, SENDERS)).toBe("other");
  });

  it.each([
    ["the Google selector", "google"],
    ["an SES selector", SES_SELECTORS[1]],
  ])("raises nothing for a spoof that forges %s in a failing signature", async (_, selector) => {
    const xml = fixture("google-2026-11-17-spoof-forged-selector.xml").replaceAll(
      "<selector>smtp</selector>",
      `<selector>${selector}</selector>`,
    );
    const totals = await totalsOf(xml);
    expect(totals.messages).toEqual({ google: 0, ses: 1, other: 2 });
    expect(totals.spoofs).toBe(2);
    expect(totals.ourMailFailing + totals.newPassingSource).toBe(0);
  });

  it("raises nothing for a spoof that forges the Google selector when SPF for our domain soft-fails", async () => {
    const xml = withFirstRecord(() =>
      record({
        policyDkim: "fail",
        policySpf: "fail",
        dkim: [{ domain: "diyaccounting.co.uk", selector: "google", result: "fail" }],
        spf: [{ domain: "diyaccounting.co.uk", result: "softfail" }],
      }),
    );
    const totals = await totalsOf(xml);
    expect(totals.ourMailFailing).toBe(0);
    expect(totals.spoofs).toBe(1);
  });

  it("does not name Google for a row whose only signal is SPF passing for our domain", async () => {
    const xml = onlyRecord(record({ policyDkim: "fail", policySpf: "pass", spf: [{ domain: "diyaccounting.co.uk", result: "pass" }] }));
    expect(classifyRow((await parseAggregateReport(xml)).rows[0], SENDERS)).toBe("other");
    const totals = await totalsOf(xml);
    expect(totals.ourMailFailing).toBe(0);
    expect(totals.newPassingSource).toBe(1);
  });

  it("does not count an SES-selector row as SES when only our own domain's SPF passes", async () => {
    const xml = onlyRecord(
      record({
        policyDkim: "fail",
        policySpf: "pass",
        dkim: [{ domain: "diyaccounting.co.uk", selector: SES_SELECTORS[0], result: "fail" }],
        spf: [{ domain: "diyaccounting.co.uk", result: "pass" }],
      }),
    );
    expect(classifyRow((await parseAggregateReport(xml)).rows[0], SENDERS)).toBe("other");
  });
});

describe("dmarcReport attachments", () => {
  const xml = fixture("google-2026-12-03-all-pass.xml");

  it.each([
    ["google.com!diyaccounting.co.uk!1796256000!1796342399.zip", "application/zip", () => zipOf("report.xml", xml)],
    ["google.com!diyaccounting.co.uk!1796256000!1796342399.xml.gz", "application/gzip", () => zlib.gzipSync(xml)],
    ["seznam.cz!diyaccounting.co.uk!1796256000!1796342399.xml", "text/xml", () => Buffer.from(xml)],
  ])("reads the report from a %s attachment", async (name, contentType, bytesOf) => {
    const email = emailWith(name, contentType, bytesOf());
    const { xml: read, senderDomain } = reportFromEmail(Buffer.from(email, "latin1"));
    expect(senderDomain).toBe("google.com");
    expect(await parseAggregateReport(read)).toEqual(await parseAggregateReport(xml));
  });

  it("reads a message whose whole body is the zip", async () => {
    const email = [
      SES_AUTHENTICATED,
      "X-SES-Virus-Verdict: PASS",
      "From: noreply-dmarc-support@google.com",
      "Content-Type: application/zip;",
      ' name="google.com!diyaccounting.co.uk!1!2.zip"',
      "Content-Transfer-Encoding: base64",
      "",
      zipOf("report.xml", xml).toString("base64"),
    ].join("\r\n");
    expect((await parseAggregateReport(reportFromEmail(email).xml)).reportId).toBe("8597073967254743723");
  });

  it("refuses a zip that inflates beyond the cap", async () => {
    const big = "x".repeat(REPORT_MAX_BYTES + 1);
    expect(() => reportFromEmail(emailWith("big.zip", "application/zip", zipOf("report.xml", big)))).toThrow(RangeError);
  });

  it("refuses a gzip that inflates beyond the cap", async () => {
    const big = "x".repeat(REPORT_MAX_BYTES + 1);
    expect(() => reportFromEmail(emailWith("big.xml.gz", "application/gzip", zlib.gzipSync(big)))).toThrow(RangeError);
  });

  it("refuses a plain XML attachment larger than the cap", async () => {
    const big = Buffer.from("x".repeat(REPORT_MAX_BYTES + 1));
    expect(() => reportFromEmail(emailWith("big.xml", "text/xml", big))).toThrow(RangeError);
  });

  it("refuses an email larger than a report email can be before decoding it", async () => {
    expect(() => reportFromEmail(Buffer.alloc(REPORT_EMAIL_MAX_BYTES + 1, 0x41))).toThrow(RangeError);
  });

  it("refuses a report that declares entities after a declaration in single quotes, or after none", async () => {
    const entities = `<!DOCTYPE f [<!ENTITY a "aaaaaaaaaa">]><feedback><report_metadata><org_name>&a;</org_name></report_metadata></feedback>`;
    await expect(parseAggregateReport(`<?xml version='1.0'?>${entities}`)).rejects.toThrow();
    await expect(parseAggregateReport(entities)).rejects.toThrow();
  });

  it("refuses a report that declares entities, so none can expand", async () => {
    const entities = `<?xml version="1.0"?><!DOCTYPE f [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]><feedback><report_metadata><org_name>&b;</org_name></report_metadata></feedback>`;
    await expect(parseAggregateReport(entities)).rejects.toThrow();
  });

  it("refuses a report that names an external entity", async () => {
    const external = `<?xml version="1.0"?><!DOCTYPE f [<!ENTITY x SYSTEM "file:///etc/passwd">]><feedback><report_metadata><org_name>&x;</org_name></report_metadata></feedback>`;
    await expect(parseAggregateReport(external)).rejects.toThrow();
  });

  it("refuses a message with no report attachment", async () => {
    const email = `${SES_AUTHENTICATED}\r\nX-SES-Virus-Verdict: PASS\r\nFrom: noreply-dmarc-support@google.com\r\nSubject: hello\r\nContent-Type: text/plain\r\n\r\nhello`;
    expect(() => reportFromEmail(email)).toThrow(/no DMARC report attachment/);
  });

  it.each(["FAIL", "GRAY", "PROCESSING_FAILED"])("does not open the attachment of an email whose virus verdict is %s", (verdict) => {
    const email = emailWith("report.zip", "application/zip", Buffer.from("not a zip"), { verdict });
    expect(() => reportFromEmail(email)).toThrow(/virus verdict/);
  });

  it("does not look for an attachment below five levels of multipart", () => {
    const nested = (levels) => {
      const attachment = `Content-Type: text/xml; name="r.xml"\r\n\r\n${xml}`;
      const body = Array.from({ length: levels }, (_, i) => levels - i).reduce(
        (part, level) => `Content-Type: multipart/mixed; boundary="b${level}"\r\n\r\n--b${level}\r\n${part}\r\n--b${level}--`,
        attachment,
      );
      return `${SES_AUTHENTICATED}\r\nX-SES-Virus-Verdict: PASS\r\nFrom: noreply-dmarc-support@google.com\r\n${body}`;
    };
    expect(reportFromEmail(nested(5)).name).toBe("r.xml");
    expect(() => reportFromEmail(nested(6))).toThrow(/no DMARC report attachment/);
  });

  it.each([
    ["empty elements", "<a/>"],
    ["elements with text", "<a>x</a>"],
    ["attributes", '<a b=""/>'],
    ["comments", "<!---->"],
  ])("refuses a small report with more %s than a report has, before the parse", async (_, markup) => {
    const report = `<feedback>${markup.repeat(REPORT_MAX_MARKUP)}</feedback>`;
    expect(report.length).toBeLessThan(REPORT_MAX_BYTES);
    await expect(parseAggregateReport(report)).rejects.toThrow(/tags and attributes/);
  });

  it.each(["report_metadata", "policy_published"])("refuses XML with no %s", async (element) => {
    const other = onlyRecord("").replaceAll(element, "other");
    await expect(parseAggregateReport(other)).rejects.toThrow(/not a DMARC aggregate report/);
  });

  it("reads a report of 200 records", async () => {
    const records = record({
      policyDkim: "pass",
      policySpf: "pass",
      dkim: [{ domain: "diyaccounting.co.uk", selector: "google", result: "pass" }],
      spf: [{ domain: "diyaccounting.co.uk", result: "pass" }],
    }).repeat(200);
    expect((await totalsOf(onlyRecord(records))).messages.google).toBe(200);
  });
});

describe("findingsOf", () => {
  const failing = (selector, spfDomain) => ({
    policyDkim: "fail",
    policySpf: "pass",
    dkim: [{ domain: "diyaccounting.co.uk", selector, result: "fail" }],
    spf: [{ domain: spfDomain, result: "pass" }],
  });
  const reportFrom = (reporter, records, reportId) => onlyRecord(records, { reportId }).replace("example.org", reporter);

  it("finds nothing in a report where all our mail passes", async () => {
    expect(findingsOf(await totalsOf(fixture("google-2026-12-03-all-pass.xml")))).toEqual([]);
  });

  it("groups our failing mail by sender, with the count from each reporter, the largest first", async () => {
    const google = failing("google", "diyaccounting.co.uk");
    const totals = await totalsOf(
      reportFrom("Microsoft", record({ ...google, count: 3 }), "r-1"),
      reportFrom("Yahoo", record({ ...google, count: 9 }) + record({ ...failing(SES_SELECTORS[0], "bounce.diyaccounting.co.uk") }), "r-2"),
    );
    const server = { servers: ["203.0.113.5"], serverCount: 1 };
    expect(findingsOf(totals)).toEqual([
      {
        kind: "google-failing",
        count: 12,
        reporters: [
          { name: "Yahoo", count: 9 },
          { name: "Microsoft", count: 3 },
        ],
        reporterCount: 2,
        ...server,
      },
      { kind: "ses-failing", count: 1, reporters: [{ name: "Yahoo", count: 1 }], reporterCount: 1, ...server },
    ]);
  });

  it("finds an unknown sender that passes, and mail that fails both checks", async () => {
    const totals = await totalsOf(
      onlyRecord(record({ policyDkim: "pass", policySpf: "fail" }) + record({ policyDkim: "fail", policySpf: "fail", count: 4 })),
    );
    expect(findingsOf(totals).map(({ kind, count }) => [kind, count])).toEqual([
      ["unknown-passing", 1],
      ["both-failing", 4],
    ]);
    expect(totals.alarmRows).toHaveLength(1);
  });

  it("limits the servers it names and gives the full count", async () => {
    const count = FINDING_MAX_NAMES + 3;
    const records = Array.from({ length: count }, (_, i) =>
      record({ policyDkim: "fail", policySpf: "fail" }).replace("203.0.113.5", `203.0.113.${i}`),
    );
    const [finding] = findingsOf(await totalsOf(onlyRecord(records.join(""))));
    expect(finding.servers).toHaveLength(FINDING_MAX_NAMES);
    expect(finding.serverCount).toBe(count);
  });
});

describe("dmarcReport values", () => {
  const valid = onlyRecord(record({ policyDkim: "pass", policySpf: "pass" }));

  it("gives the first and last second the reports cover", async () => {
    const totals = await totalsOf(valid, onlyRecord("", { reportId: "r-2" }).replace("<end>2<", "<end>9<"));
    expect([totals.begin, totals.end]).toEqual([1, 9]);
    expect(evaluateReports([], SENDERS)).toMatchObject({ begin: null, end: null });
  });

  it.each([
    ["count", "<count>1<", "<count>many<"],
    ["count", "<count>1<", "<count>-1<"],
    ["count", "<count>1<", "<count>1.5<"],
    ["count", "<count>1<", "<count>1e999<"],
    ["count", "<count>1<", "<count>0x10<"],
    ["count", "<count>1<", "<count>9007199254740992<"],
    ["count", "<count>1</count>", ""],
    ["begin", "<begin>1<", "<begin><"],
    ["end", "<end>2<", "<end>99999999999999<"],
    ["source_ip", "203.0.113.5", "http://evil.example.net"],
    ["source_ip", "203.0.113.5", "fe80::1%evil.example.net"],
  ])("refuses a report whose %s is not a value of its kind", async (name, from, to) => {
    expect(valid).toContain(from);
    await expect(parseAggregateReport(valid.replace(from, to))).rejects.toThrow(name);
  });
});

describe("reportEmailHeaders", () => {
  it("gives the sender, date and subject, unfolded and cut to 200 characters", () => {
    const email = `From: a@example.net\r\nDate: Tue, 15 Dec 2026 01:00:00 +0000\r\nSubject: Report\r\n for ${"x".repeat(5000)}\r\n\r\nbody`;
    const headers = reportEmailHeaders(Buffer.from(email));
    expect(headers.from).toBe("a@example.net");
    expect(headers.date).toBe("Tue, 15 Dec 2026 01:00:00 +0000");
    expect(headers.subject).toHaveLength(200);
    expect(headers.subject.startsWith("Report for x")).toBe(true);
  });

  it("gives nothing for a header the email does not have", () => {
    expect(Object.values(reportEmailHeaders("no headers"))).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });

  it("gives the domain SES authenticated and not the one a display name shows", () => {
    const email = [
      "Authentication-Results: amazonses.com; dkim=pass header.i=@example.net;",
      "X-SES-Virus-Verdict: GRAY",
      'From: "reports@example.net" <noreply@example.com>',
    ].join("\r\n");
    expect(reportEmailHeaders(email)).toMatchObject({ authenticatedDomain: "example.net", virusVerdict: "GRAY" });
    expect(reportEmailHeaders(email.replace("dkim=pass", "dkim=fail")).authenticatedDomain).toBeUndefined();
  });
});

describe("dmarcReport sender authentication", () => {
  const xml = fixture("google-2026-12-03-all-pass.xml");
  const forged = (authentication) => emailWith("report.xml", "text/xml", Buffer.from(xml), { authentication });

  it("refuses an email that carries no SES Authentication-Results header", () => {
    expect(() => reportFromEmail(forged(null))).toThrow(/did not authenticate/);
  });

  it("refuses an email whose DKIM and SPF fail at SES", () => {
    const failing =
      "Authentication-Results: amazonses.com; spf=softfail smtp.mailfrom=google.com; dkim=fail header.i=@google.com; dmarc=fail header.from=google.com;";
    expect(() => reportFromEmail(forged(failing))).toThrow(/did not authenticate/);
  });

  it("refuses an email whose passing DKIM signature is for a domain other than its From domain", () => {
    const unaligned =
      "Authentication-Results: amazonses.com; spf=fail smtp.mailfrom=example.net; dkim=pass header.i=@example.net; dmarc=fail header.from=google.com;";
    expect(() => reportFromEmail(forged(unaligned))).toThrow(/did not authenticate/);
  });

  it("refuses an email whose passing results come from a header the sender wrote below SES's own", () => {
    const sesFails =
      "Authentication-Results: amazonses.com; spf=fail smtp.mailfrom=google.com; dkim=none; dmarc=fail header.from=google.com;";
    const senderWrote = "Authentication-Results: amazonses.com; dkim=pass header.i=@google.com;";
    expect(() => reportFromEmail(forged(`${sesFails}\r\n${senderWrote}`))).toThrow(/did not authenticate/);
  });

  it("refuses an email whose results header was written by another server", () => {
    expect(() => reportFromEmail(forged("Authentication-Results: mx.example.net; dkim=pass header.i=@google.com;"))).toThrow(
      /did not authenticate/,
    );
  });

  it("reads an email whose SPF passes for an envelope domain aligned with From, with no DKIM", async () => {
    const spfOnly =
      "Authentication-Results: amazonses.com; spf=pass (spfCheck: domain of google.com designates 209.85.220.41 as permitted sender) client-ip=209.85.220.41; envelope-from=noreply-dmarc-support@google.com; dkim=none;";
    expect((await parseAggregateReport(reportFromEmail(forged(spfOnly)).xml)).reportId).toBe("8597073967254743723");
  });

  it("reads an email whose DKIM passes for its From domain", async () => {
    expect((await parseAggregateReport(reportFromEmail(forged(SES_AUTHENTICATED)).xml)).reportId).toBe("8597073967254743723");
  });
});
