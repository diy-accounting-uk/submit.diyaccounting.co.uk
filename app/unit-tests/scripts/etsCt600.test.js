// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, it, expect } from "vitest";
import {
  breakBusinessRule,
  breakSchema,
  etsOptionRefusals,
  readEtsInputs,
  rejectionCasePassed,
  runEtsDataRequest,
  runEtsExchange,
  runTestInLiveExchange,
  tamperIrmark,
} from "../../../scripts/lib/etsCt600.js";

const complete = {
  HMRC_CT_ETS_SENDER_ID: "sender",
  HMRC_CT_ETS_PASSWORD: "secret-password",
  HMRC_CT_ETS_UTR: "1234567890",
  HMRC_CT_VENDOR_ID: "9873",
};

describe("readEtsInputs", () => {
  it("returns the four inputs", () => {
    expect(readEtsInputs(complete)).toEqual({ senderId: "sender", password: "secret-password", utr: "1234567890", vendorId: "9873" });
  });

  it("names every missing variable", () => {
    expect(() => readEtsInputs({ HMRC_CT_ETS_UTR: "1234567890" })).toThrow(
      /HMRC_CT_ETS_SENDER_ID, HMRC_CT_ETS_PASSWORD, HMRC_CT_VENDOR_ID/,
    );
  });

  it("treats an empty value as missing", () => {
    expect(() => readEtsInputs({ ...complete, HMRC_CT_ETS_PASSWORD: " " })).toThrow(/HMRC_CT_ETS_PASSWORD/);
  });

  it("rejects a malformed UTR and vendor ID", () => {
    expect(() => readEtsInputs({ ...complete, HMRC_CT_ETS_UTR: "123", HMRC_CT_VENDOR_ID: "98" })).toThrow(
      /HMRC_CT_ETS_UTR must be 10 digits; HMRC_CT_VENDOR_ID must be 4 digits/,
    );
  });
});

const govTalk = (qualifier, extra = "") =>
  `<GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><EnvelopeVersion>2.0</EnvelopeVersion><Header><MessageDetails><Class>HMRC-CT-CT600</Class><Qualifier>${qualifier}</Qualifier><Function>submit</Function><CorrelationID>ABC123</CorrelationID></MessageDetails></Header><GovTalkDetails><Keys/></GovTalkDetails><Body>${extra}</Body></GovTalkMessage>`;
const acknowledgement = govTalk("acknowledgement")
  .replace("<Body></Body>", "<Body></Body>")
  .replace("</MessageDetails>", '<ResponseEndPoint PollInterval="5">https://poll.example/poll</ResponseEndPoint></MessageDetails>');

describe("runEtsExchange", () => {
  it("posts, polls to the final response, deletes, and redacts credentials", async () => {
    const calls = [];
    const answers = [acknowledgement, acknowledgement, govTalk("response"), govTalk("response")];
    const waits = [];
    const submissionXml =
      "<GovTalkMessage><SenderID>sender</SenderID><Authentication><Method>clear</Method><Value>secret-password</Value></Authentication></GovTalkMessage>";
    const result = await runEtsExchange({
      submissionXml,
      post: async (url, xml) => {
        calls.push({ url, xml });
        return { status: 200, data: answers.shift() };
      },
      wait: async (milliseconds) => waits.push(milliseconds),
    });
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(4);
    expect(calls[0].url).toBe("https://test-transaction-engine.tax.service.gov.uk/submission");
    expect(calls[1].xml).toContain("<Qualifier>poll</Qualifier>");
    expect(calls[3].xml).toContain("<Function>delete</Function>");
    expect(waits).toEqual([5000, 5000]);
    expect(JSON.stringify(result.transcript)).not.toContain("secret-password");
    expect(result.transcript[0].xml).toContain("<SenderID>***</SenderID>");
  });

  it("stops at an error response and still deletes", async () => {
    const error = govTalk("error").replace(
      "<GovTalkDetails><Keys/></GovTalkDetails>",
      "<GovTalkDetails><Keys/><GovTalkErrors><Error><RaisedBy>Gateway</RaisedBy><Number>1046</Number><Type>fatal</Type><Text>Authentication failure</Text></Error></GovTalkErrors></GovTalkDetails>",
    );
    const answers = [error, govTalk("response")];
    const result = await runEtsExchange({
      submissionXml: "<GovTalkMessage/>",
      post: async () => ({ status: 200, data: answers.shift() }),
      wait: async () => {},
    });
    expect(result.ok).toBe(false);
    expect(result.final.errors[0].number).toBe("1046");
  });
});

describe("runTestInLiveExchange", () => {
  const tilSubmission =
    "<GovTalkMessage><Class>HMRC-CT-CT600-TIL</Class><SenderID>company-user</SenderID><Authentication><Method>clear</Method><Value>company-password</Value></Authentication></GovTalkMessage>";
  const run = async (submissionXml) => {
    const calls = [];
    const answers = [acknowledgement, govTalk("response"), govTalk("response")];
    const result = await runTestInLiveExchange({
      submissionXml,
      post: async (url, xml) => {
        calls.push({ url, xml });
        return { status: 200, data: answers.shift() };
      },
      wait: async () => {},
    });
    return { calls, result };
  };

  it("posts to the live Transaction Engine and deletes there", async () => {
    const { calls, result } = await run(tilSubmission);
    expect(result.ok).toBe(true);
    expect(calls[0].url).toBe("https://transaction-engine.tax.service.gov.uk/submission");
    expect(calls[1].url).toBe("https://poll.example/poll");
    expect(calls[2].url).toBe("https://transaction-engine.tax.service.gov.uk/submission");
  });

  it("polls and deletes with the test-in-live class and no GatewayTest", async () => {
    const { calls } = await run(tilSubmission);
    expect(calls[1].xml).toContain("<Qualifier>poll</Qualifier>");
    expect(calls[2].xml).toContain("<Function>delete</Function>");
    for (const { xml } of calls) {
      expect(xml).toContain("<Class>HMRC-CT-CT600-TIL</Class>");
      expect(xml).not.toContain("GatewayTest");
    }
  });

  it("writes the transcript without the Government Gateway user ID or password", async () => {
    const { result } = await run(tilSubmission);
    const transcript = JSON.stringify(result.transcript);
    expect(transcript).not.toContain("company-user");
    expect(transcript).not.toContain("company-password");
  });

  it("sends nothing for a submission of another class", async () => {
    const posted = [];
    await expect(
      runTestInLiveExchange({
        submissionXml: tilSubmission.replace("HMRC-CT-CT600-TIL", "HMRC-CT-CT600"),
        post: async (url) => posted.push(url),
      }),
    ).rejects.toThrow(/HMRC-CT-CT600-TIL; nothing was sent/);
    expect(posted).toEqual([]);
  });

  it("sends nothing for a submission that carries GatewayTest", async () => {
    const posted = [];
    await expect(
      runTestInLiveExchange({
        submissionXml: tilSubmission.replace("</Class>", "</Class><GatewayTest>1</GatewayTest>"),
        post: async (url) => posted.push(url),
      }),
    ).rejects.toThrow(/no GatewayTest; nothing was sent/);
    expect(posted).toEqual([]);
  });
});

describe("the tampered IRmark case", () => {
  const error2021 = govTalk("error").replace(
    "<GovTalkDetails><Keys/></GovTalkDetails>",
    "<GovTalkDetails><Keys/><GovTalkErrors><Error><RaisedBy>HMRC-CT</RaisedBy><Number>2021</Number><Type>business</Type><Text>IRmark is incorrect</Text></Error></GovTalkErrors></GovTalkDetails>",
  );
  const run = (answers, deleteStatus = 200) => {
    const queue = [...answers];
    return runEtsExchange({
      submissionXml: "<GovTalkMessage/>",
      post: async (url, xml) => ({ status: xml.includes("<Function>delete</Function>") ? deleteStatus : 200, data: queue.shift() }),
      wait: async () => {},
    });
  };

  it("changes the IRmark value", () => {
    const original = '<Body><IRmark Type="generic">AbC=</IRmark></Body>';
    expect(tamperIrmark(original)).toBe('<Body><IRmark Type="generic">BbC=</IRmark></Body>');
    expect(() => tamperIrmark("<Body/>")).toThrow(/no IRmark/);
  });

  it("passes on 2021 and a delete", async () => {
    expect(rejectionCasePassed(await run([error2021, govTalk("response")]), { errorNumber: "2021" })).toBe(true);
  });

  it("fails when the return is accepted", async () => {
    expect(rejectionCasePassed(await run([govTalk("response"), govTalk("response")]), { errorNumber: "2021" })).toBe(false);
  });

  it("fails on another error", async () => {
    const other = error2021.replace("2021", "1046");
    expect(rejectionCasePassed(await run([other, govTalk("response")]), { errorNumber: "2021" })).toBe(false);
  });

  it("fails when the delete fails", async () => {
    expect(rejectionCasePassed(await run([error2021, "<x/>"], 500), { errorNumber: "2021" })).toBe(false);
  });
});

describe("a return that breaks one business rule or the schema", () => {
  const envelope =
    "<CompanyTaxCalculation><CorporationTax>1900.00</CorporationTax><NetCorporationTaxChargeable>1900.00</NetCorporationTaxChargeable></CompanyTaxCalculation>";
  const error = (number, type) =>
    govTalk("error").replace(
      "<GovTalkDetails><Keys/></GovTalkDetails>",
      `<GovTalkDetails><Keys/><GovTalkErrors><Error><RaisedBy>ChRIS</RaisedBy><Number>${number}</Number><Type>${type}</Type><Text>refused</Text></Error></GovTalkErrors></GovTalkDetails>`,
    );
  const run = (answers, deleteStatus = 200) => {
    const queue = [...answers];
    return runEtsExchange({
      submissionXml: "<GovTalkMessage/>",
      post: async (url, xml) => ({ status: xml.includes("<Function>delete</Function>") ? deleteStatus : 200, data: queue.shift() }),
      wait: async () => {},
    });
  };

  it("raises box 440 by one pound and leaves box 430 as it was", () => {
    const broken = breakBusinessRule(envelope);
    expect(broken).toContain("<NetCorporationTaxChargeable>1901.00</NetCorporationTaxChargeable>");
    expect(broken).toContain("<CorporationTax>1900.00</CorporationTax>");
  });

  it("puts text where the schema asks for an amount in box 440", () => {
    expect(breakSchema(envelope)).toContain("<NetCorporationTaxChargeable>not-an-amount</NetCorporationTaxChargeable>");
  });

  it("refuses a return with no box 440 to change", () => {
    expect(() => breakBusinessRule("<CompanyTaxCalculation/>")).toThrow(/no box 440/);
    expect(() => breakSchema("<CompanyTaxCalculation/>")).toThrow(/no box 440/);
  });

  it("passes when HMRC answers any error and the delete goes through", async () => {
    expect(rejectionCasePassed(await run([error("3001", "schema"), govTalk("response")]))).toBe(true);
    expect(rejectionCasePassed(await run([error("9999", "business"), govTalk("response")]))).toBe(true);
  });

  it("fails when HMRC accepts the return or the delete fails", async () => {
    expect(rejectionCasePassed(await run([govTalk("response"), govTalk("response")]))).toBe(false);
    expect(rejectionCasePassed(await run([error("3001", "schema"), "<x/>"], 500))).toBe(false);
  });
});

describe("etsOptionRefusals", () => {
  it("lets one ETS case run with --ets", () => {
    for (const flag of ["--tamper-irmark", "--break-rule", "--break-schema", "--data-request"]) {
      expect(etsOptionRefusals(["--ets", flag]), flag).toEqual([]);
    }
    expect(etsOptionRefusals(["--ets", "--micro"])).toEqual([]);
    expect(etsOptionRefusals(["--ets", "--scenario", "fixtures/ct-scenarios/short-period.json"])).toEqual([]);
  });

  it("refuses an ETS case without --ets", () => {
    expect(etsOptionRefusals(["--break-rule"])).toEqual(["--break-rule works only with --ets."]);
  });

  it("refuses two ETS cases at once", () => {
    expect(etsOptionRefusals(["--ets", "--tamper-irmark", "--break-schema"])).toEqual([
      "--tamper-irmark and --break-schema cannot run together; give one of them.",
    ]);
  });

  it("refuses an ETS case with a scenario", () => {
    expect(etsOptionRefusals(["--ets", "--data-request", "--scenario", "x.json"])).toEqual(["--scenario takes none of --data-request."]);
  });
});

describe("runEtsDataRequest", () => {
  const listResponse =
    '<GovTalkMessage xmlns="http://www.govtalk.gov.uk/CM/envelope"><EnvelopeVersion>2.0</EnvelopeVersion><Header><MessageDetails><Class>HMRC-CT-CT600</Class><Qualifier>response</Qualifier><Function>list</Function><TransactionID>0A1B</TransactionID></MessageDetails></Header><GovTalkDetails><Keys/></GovTalkDetails><Body><StatusReport><SenderID>sender</SenderID><StartTimeStamp>01/12/2026 00:00:00</StartTimeStamp><EndTimeStamp>01/12/2026 12:00:00</EndTimeStamp></StatusReport></Body></GovTalkMessage>';

  it("posts one DATA_REQUEST to ETS with GatewayTest and the transaction ID, and reads the list response", async () => {
    const calls = [];
    const result = await runEtsDataRequest({
      senderId: "sender",
      password: "secret-password",
      transactionId: "0A1B",
      since: new Date(Date.UTC(2026, 10, 30)),
      post: async (url, xml) => {
        calls.push({ url, xml });
        return { status: 200, data: listResponse };
      },
    });
    expect(result.ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://test-transaction-engine.tax.service.gov.uk/submission");
    expect(calls[0].xml).toContain("<Function>list</Function>");
    expect(calls[0].xml).toContain("<GatewayTest>1</GatewayTest>");
    expect(calls[0].xml).toContain("<TransactionID>0A1B</TransactionID>");
    expect(calls[0].xml).toContain("<StartDate>30/11/2026</StartDate>");
    expect(result.transcript.map((entry) => entry.label)).toEqual(["data-request", "data-response"]);
    expect(result.transcript[0].xml).not.toContain("secret-password");
  });

  it("is not ok when ETS answers an error, and throws on an HTTP failure", async () => {
    const errorAnswer = govTalk("error").replace(
      "<GovTalkDetails><Keys/></GovTalkDetails>",
      "<GovTalkDetails><Keys/><GovTalkErrors><Error><RaisedBy>Gateway</RaisedBy><Number>1046</Number><Type>fatal</Type><Text>Authentication Failure</Text></Error></GovTalkErrors></GovTalkDetails>",
    );
    const refused = await runEtsDataRequest({ senderId: "s", password: "p", post: async () => ({ status: 200, data: errorAnswer }) });
    expect(refused.ok).toBe(false);
    await expect(runEtsDataRequest({ senderId: "s", password: "p", post: async () => ({ status: 503, data: "" }) })).rejects.toThrow(
      /HTTP 503 to the DATA_REQUEST/,
    );
  });
});
