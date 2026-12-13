// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

import { describe, expect, test } from "vitest";
import { attachmentsOf, decodeEncodedWords, messageHeadersOf, parseParameterHeader } from "@app/lib/mimeAttachments.js";

const PDF = Buffer.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x00, 0xff, 0x80, 0x0a, 0x0d]);

function mail(lines) {
  return Buffer.from(lines.join("\r\n"), "latin1");
}

describe("attachmentsOf", () => {
  test("gives each attached file of a multipart message with its bytes, and not the message text", () => {
    const raw = mail([
      "From: Shell <bills@example.com>",
      "Subject: Your receipt",
      'Content-Type: multipart/mixed; boundary="outer"',
      "",
      "preamble",
      "--outer",
      "Content-Type: text/plain; charset=utf-8",
      "",
      "Thanks for your custom.",
      "--outer",
      'Content-Type: application/pdf; name="receipt.pdf"',
      "Content-Transfer-Encoding: base64",
      'Content-Disposition: attachment; filename="receipt.pdf"',
      "",
      PDF.toString("base64"),
      "--outer--",
      "epilogue",
    ]);
    const found = attachmentsOf(raw);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ name: "receipt.pdf", mediaType: "application/pdf" });
    expect(Buffer.compare(found[0].bytes, PDF)).toBe(0);
  });

  test("reads nested multiparts and a forwarded message's own attachments", () => {
    const forwarded = [
      "From: supplier@example.com",
      'Content-Type: multipart/mixed; boundary="inner"',
      "",
      "--inner",
      "Content-Type: text/html",
      "",
      "<p>Invoice attached</p>",
      "--inner",
      "Content-Type: image/jpeg",
      "Content-Transfer-Encoding: base64",
      "Content-Disposition: inline; filename=till.jpg",
      "",
      Buffer.from("jpeg").toString("base64"),
      "--inner--",
    ];
    const raw = mail([
      'Content-Type: multipart/mixed; boundary="a"',
      "",
      "--a",
      'Content-Type: multipart/alternative; boundary="b"',
      "",
      "--b",
      "Content-Type: text/plain",
      "",
      "See below",
      "--b--",
      "--a",
      "Content-Type: message/rfc822",
      "",
      ...forwarded,
      "--a--",
    ]);
    const found = attachmentsOf(raw);
    expect(found.map((file) => file.name)).toEqual(["till.jpg"]);
    expect(found[0].bytes.toString()).toBe("jpeg");
  });

  test("reads a forwarded message the mail client named for its own files", () => {
    const raw = mail([
      'Content-Type: multipart/mixed; boundary="a"',
      "",
      "--a",
      "Content-Type: text/plain",
      "",
      "Forwarding the bill",
      "--a",
      'Content-Type: message/rfc822; name="Fwd Invoice.eml"',
      'Content-Disposition: attachment; filename="Fwd Invoice.eml"',
      "",
      "From: supplier@example.com",
      'Content-Type: multipart/mixed; boundary="inner"',
      "",
      "--inner",
      "Content-Type: text/plain",
      "",
      "Your bill",
      "--inner",
      "Content-Type: application/pdf",
      "Content-Transfer-Encoding: base64",
      'Content-Disposition: attachment; filename="bill.pdf"',
      "",
      Buffer.from("%PDF bill").toString("base64"),
      "--inner--",
      "--a--",
    ]);
    const found = attachmentsOf(raw);
    expect(found.map((file) => file.name)).toEqual(["bill.pdf"]);
    expect(found[0].bytes.toString()).toBe("%PDF bill");
  });

  test("keeps a named forwarded message whole when it carries no file of its own", () => {
    const raw = mail([
      'Content-Type: multipart/mixed; boundary="a"',
      "",
      "--a",
      "Content-Type: text/plain",
      "",
      "Forwarding the bill",
      "--a",
      'Content-Type: message/rfc822; name="Fwd Invoice.eml"',
      'Content-Disposition: attachment; filename="Fwd Invoice.eml"',
      "",
      "From: supplier@example.com",
      "Content-Type: text/plain",
      "",
      "Amount due: 120.00",
      "--a--",
    ]);
    const found = attachmentsOf(raw);
    expect(found.map((file) => [file.name, file.mediaType])).toEqual([["Fwd Invoice.eml", "message/rfc822"]]);
    expect(found[0].bytes.toString()).toContain("Amount due: 120.00");
  });

  test("decodes quoted-printable parts and RFC 2231 and RFC 2047 names", () => {
    const raw = mail([
      'Content-Type: multipart/mixed; boundary="x"',
      "",
      "--x",
      "Content-Type: text/csv",
      "Content-Transfer-Encoding: quoted-printable",
      "Content-Disposition: attachment; filename*0*=UTF-8''caf%C3%A9%20; filename*1=bill.csv",
      "",
      "a,b=3D1,=",
      "c",
      "--x",
      "Content-Type: application/pdf; name==?UTF-8?B?w6l0w6kucGRm?=",
      "",
      "plain",
      "--x--",
    ]);
    const found = attachmentsOf(raw);
    expect(found.map((file) => file.name)).toEqual(["café bill.csv", "été.pdf"]);
    expect(found[0].bytes.toString()).toBe("a,b=1,c");
  });

  test("gives nothing for a message with no attached file", () => {
    expect(attachmentsOf(mail(["Subject: hello", "", "Just text"]))).toEqual([]);
  });
});

describe("the header helpers", () => {
  test("parseParameterHeader keeps a quoted semicolon inside a value", () => {
    expect(parseParameterHeader('attachment; filename="a;b.pdf"; size=10')).toEqual({
      value: "attachment",
      params: { filename: "a;b.pdf", size: "10" },
    });
  });

  test("decodeEncodedWords joins adjacent words and reads Q encoding", () => {
    expect(decodeEncodedWords("=?UTF-8?Q?Caf=C3=A9_bill?= =?UTF-8?Q?_June?=")).toBe("Café bill June");
  });

  test("messageHeadersOf decodes the subject and sender", () => {
    expect(messageHeadersOf(mail(["Subject: =?UTF-8?B?w6l0w6k=?=", "From: a@b.com", "", "x"]))).toEqual({
      subject: "été",
      from: "a@b.com",
    });
  });
});
