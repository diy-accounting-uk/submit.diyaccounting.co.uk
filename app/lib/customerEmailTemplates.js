// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/customerEmailTemplates.js

import { escapeRecordText, escapeRecordAttribute } from "./submissionRecord.js";
import { maskEmail } from "./activityAlert.js";
import { generatePassQrCodeBuffer, generatePassQrCodeSvgString } from "./qrCodeGenerator.js";
import { generateBackSvg, generateFrontSvg } from "./passMedia.js";
import { companiesHouseReceiptTitles } from "../../web/public/lib/companies-house-forms.js";
import { savedBookAddress } from "../../web/public/lib/diya-gl-site.js";
import { registerDescription } from "./filingDescriptions.js";
import { filingEmailModel } from "./filingEmailTemplates.js";

const SUPPORT_ADDRESS = "support@diyaccounting.co.uk";
const COMPANY_NAME = "DIY Accounting Limited";
const TEXT_COLOUR = "#0b0c0c";
const SECONDARY_COLOUR = "#45505e";
const FONT_STACK = "Arial,Helvetica,sans-serif";

export const PASS_QR_CONTENT_ID = "pass-qr";
const PHYSICAL_PASS_TYPE_ID = "physical-pass";

const VAT_RECEIPT_EXPLANATION =
  "HMRC gives this receipt when it accepts a VAT return. The form bundle number is HMRC's reference for your return. Keep it: HMRC asks for it if you ask about the return.";

const PAYMENT_INDICATORS = {
  DD: "DD means Direct Debit.",
  BANK: "BANK means a payment through your bank.",
};

const RECEIPT_KIND_TITLES = {
  "vat-return": "VAT return",
  "itsa-period-self-employment": "Self-employment update",
  "itsa-period-uk-property": "UK property update",
  "itsa-period-foreign-property": "Foreign property update",
  "itsa-annual-self-employment": "Self-employment annual summary",
  "itsa-annual-uk-property": "UK property annual summary",
  "itsa-annual-foreign-property": "Foreign property annual summary",
  "itsa-losses-and-claims": "Losses and claims",
  "itsa-tax-liability-adjustments": "Tax liability adjustments",
  "itsa-pension-reliefs": "Pension contributions",
  "itsa-gift-aid": "Gift Aid",
  "itsa-state-benefits": "State benefits",
  "itsa-child-benefit-charge": "High Income Child Benefit Charge",
  "itsa-final-declaration": "Final declaration",
  "itsa-cis-deductions": "CIS deductions",
  "itsa-dividends": "Dividends",
  "itsa-savings": "Savings interest",
  "itsa-employments": "Employments",
  "itsa-pensions-income": "Foreign pensions",
  "ct-return": "Corporation Tax return",
  ...companiesHouseReceiptTitles("en"),
};

// The receipt email in Welsh, for a filing made with the Welsh language choice. Terms follow HMRC's
// and Companies House's Welsh pages (CThEF, Tŷ'r Cwmnïau, datganiad cadarnhau).
const WELSH_RECEIPT_KIND_TITLES = {
  "vat-return": "Ffurflen TAW",
  "itsa-period-self-employment": "Diweddariad hunangyflogaeth",
  "itsa-period-uk-property": "Diweddariad eiddo yn y DU",
  "itsa-period-foreign-property": "Diweddariad eiddo tramor",
  "itsa-annual-self-employment": "Crynodeb blynyddol hunangyflogaeth",
  "itsa-annual-uk-property": "Crynodeb blynyddol eiddo yn y DU",
  "itsa-annual-foreign-property": "Crynodeb blynyddol eiddo tramor",
  "itsa-losses-and-claims": "Colledion a hawliadau",
  "itsa-tax-liability-adjustments": "Addasiadau i’r rhwymedigaeth dreth",
  "itsa-pension-reliefs": "Cyfraniadau pensiwn",
  "itsa-gift-aid": "Rhodd Cymorth",
  "itsa-state-benefits": "Budd-daliadau’r wladwriaeth",
  "itsa-child-benefit-charge": "Tâl Budd-dal Plant Incwm Uchel",
  "itsa-final-declaration": "Datganiad terfynol",
  "itsa-cis-deductions": "Didyniadau CIS",
  "itsa-dividends": "Difidendau",
  "itsa-savings": "Llog ar gynilion",
  "itsa-employments": "Cyflogaethau",
  "itsa-pensions-income": "Pensiynau tramor",
  "ct-return": "Ffurflen Dreth Gorfforaeth",
  ...companiesHouseReceiptTitles("cy"),
};

const WELSH_RECEIPT_FIELD_LABELS = {
  formBundleNumber: "Rhif bwndel y ffurflen (Form bundle number)",
  processingDate: "Dyddiad prosesu",
  paymentIndicator: "Dangosydd talu",
  chargeRefNumber: "Cyfeirnod y tâl",
  submissionNumber: "Rhif cyflwyniad",
  correlationId: "ID cydberthynas",
  irmark: "IRmark",
  calculationId: "ID cyfrifiad",
  periodId: "Cyfnod",
  taxYear: "Blwyddyn dreth",
  statusCode: "Statws",
};

// The explanation under a VAT receipt in Welsh, in HMRC's Welsh terms; HMRC's data stays as returned.
const WELSH_VAT_RECEIPT_EXPLANATION =
  "Mae CThEF yn rhoi’r dderbynneb hon pan fydd yn derbyn Ffurflen TAW. Rhif bwndel y ffurflen yw cyfeirnod CThEF ar gyfer eich Ffurflen TAW. Cadwch ef: bydd CThEF yn gofyn amdano os byddwch yn holi am y Ffurflen.";
// Why the customer gets a Welsh email: the same sentence under every Welsh email to the account holder.
const WELSH_REASON = "Rydych yn cael yr e-bost hwn oherwydd gweithred ar eich cyfrif DIY Accounting Submit.";

const WELSH_PAYMENT_INDICATORS = { DD: "Ystyr DD yw Debyd Uniongyrchol.", BANK: "Ystyr BANK yw taliad drwy’ch banc." };

const RECEIPT_FIELDS = [
  ["formBundleNumber", "Form bundle number"],
  ["processingDate", "Processing date"],
  ["paymentIndicator", "Payment indicator"],
  ["chargeRefNumber", "Charge reference"],
  ["submissionNumber", "Submission number"],
  ["correlationId", "Correlation id"],
  ["irmark", "IRmark"],
  ["calculationId", "Calculation id"],
  ["periodId", "Period"],
  ["taxYear", "Tax year"],
  ["statusCode", "Status"],
];

function stripLineBreaks(value) {
  return String(value)
    .replace(/[\r\n]+/g, " ")
    .trim();
}

function assertHttps(href) {
  if (typeof href !== "string" || !href.startsWith("https://")) {
    throw new Error("Email link must start with https://");
  }
}

/**
 * Render one message as a text part and an HTML part from one model, so the two cannot disagree.
 * Every value is escaped here; a model builder cannot miss one.
 *
 * @param {Object} model
 * @param {string} model.subject
 * @param {string} [model.preheader]
 * @param {string} model.heading
 * @param {string} [model.intro]
 * @param {string[]} [model.paragraphs] - what follows the intro
 * @param {{heading: string, paragraphs: string[]}} [model.section] - a sub-heading and its paragraphs, before the rows
 * @param {{label: string, value: string}[]} [model.rows]
 * @param {{href: string, text: string}[]} [model.actions]
 * @param {string[]} [model.notes]
 * @param {{cid: string, alt: string}} [model.image] - an inline image attached under this content id
 * @param {string} model.reason - why the person gets this email
 * @param {"en"|"cy"} [model.language] - the language of the fixed footer and the html lang
 * @returns {{subject: string, text: string, html: string}}
 */
export function renderEmail({
  subject,
  preheader = "",
  heading,
  intro = "",
  paragraphs = [],
  section = null,
  rows = [],
  actions = [],
  notes = [],
  image = null,
  reason,
  language = "en",
}) {
  const welsh = language === "cy";
  const replyLine = welsh
    ? `Atebwch yr e-bost hwn neu ysgrifennwch at ${SUPPORT_ADDRESS}`
    : `Reply to this email or write to ${SUPPORT_ADDRESS}`;
  for (const action of actions) assertHttps(action.href);
  const cleanSubject = stripLineBreaks(subject);
  const e = escapeRecordText;

  const textLines = [heading, ""];
  if (intro) textLines.push(intro, "");
  for (const paragraph of paragraphs) textLines.push(paragraph, "");
  if (section) textLines.push(section.heading, "", ...section.paragraphs.flatMap((paragraph) => [paragraph, ""]));
  for (const row of rows) textLines.push(`${row.label}: ${row.value}`);
  if (rows.length) textLines.push("");
  for (const action of actions) textLines.push(`${action.text}: ${action.href}`);
  if (actions.length) textLines.push("");
  if (image) textLines.push(`${image.alt}: ${welsh ? "gweler y ddelwedd sydd ynghlwm." : "see the attached image."}`, "");
  for (const note of notes) textLines.push(note, "");
  textLines.push("--", reason, replyLine, COMPANY_NAME);
  const text = textLines.join("\n");

  const cell = `padding:6px 0;font-size:15px;line-height:1.5;color:${TEXT_COLOUR};`;
  const rowsHtml = rows
    .map(
      (row) =>
        `<tr><td style="${cell}color:${SECONDARY_COLOUR};width:40%;vertical-align:top;padding-right:12px;">${e(row.label)}</td><td style="${cell}word-break:break-word;">${e(row.value)}</td></tr>`,
    )
    .join("");
  const actionsHtml = actions
    .map(
      (action) =>
        `<p style="margin:16px 0 0 0;"><a href="${escapeRecordAttribute(action.href)}" style="display:inline-block;padding:10px 18px;background:#1d70b8;color:#ffffff;text-decoration:none;font-size:16px;font-weight:bold;border-radius:4px;">${e(action.text)}</a></p>` +
        // The full address beside the button, for a reader whose mail shows no button or who copies it.
        (action.showUrl
          ? `<p style="margin:8px 0 0 0;font-size:15px;line-height:1.5;word-break:break-all;"><a href="${escapeRecordAttribute(action.href)}" style="color:#1d70b8;">${e(action.href)}</a></p>`
          : ""),
    )
    .join("");
  const imageHtml = image
    ? `<p style="margin:16px 0 0 0;"><img src="cid:${escapeRecordAttribute(image.cid)}" alt="${escapeRecordAttribute(image.alt)}" width="200" height="200" style="display:block;width:200px;height:200px;"></p>`
    : "";
  const sectionHtml = section
    ? `<h2 style="margin:24px 0 8px 0;font-size:18px;line-height:1.3;color:${TEXT_COLOUR};">${e(section.heading)}</h2>` +
      section.paragraphs.map((paragraph) => `<p style="margin:0 0 12px 0;font-size:16px;line-height:1.5;">${e(paragraph)}</p>`).join("")
    : "";
  const notesHtml = notes.map((note) => `<p style="margin:16px 0 0 0;font-size:15px;line-height:1.5;">${e(note)}</p>`).join("");

  const html =
    `<!DOCTYPE html><html lang="${welsh ? "cy" : "en"}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(cleanSubject)}</title></head>` +
    `<body style="margin:0;padding:0;background:#ffffff;font-family:${FONT_STACK};color:${TEXT_COLOUR};">` +
    `<div style="display:none;max-height:0;overflow:hidden;">${e(preheader)}</div>` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;"><tr><td align="center" style="padding:16px;">` +
    `<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;">` +
    `<tr><td style="padding-bottom:16px;font-size:14px;font-weight:bold;color:${SECONDARY_COLOUR};">DIY Accounting Submit</td></tr>` +
    `<tr><td><h1 style="margin:0 0 12px 0;font-size:22px;line-height:1.3;color:${TEXT_COLOUR};">${e(heading)}</h1>` +
    [intro, ...paragraphs]
      .filter(Boolean)
      .map((paragraph) => `<p style="margin:0 0 12px 0;font-size:16px;line-height:1.5;">${e(paragraph)}</p>`)
      .join("") +
    sectionHtml +
    (rows.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rowsHtml}</table>` : "") +
    actionsHtml +
    imageHtml +
    notesHtml +
    `</td></tr>` +
    `<tr><td style="padding-top:24px;font-size:13px;line-height:1.5;color:${SECONDARY_COLOUR};">${e(reason)}<br>${e(replyLine)}<br>${COMPANY_NAME}</td></tr>` +
    `</table></td></tr></table></body></html>`;

  return { subject: cleanSubject, text, html };
}

// A bundle's name in the email's language: its Welsh name for a Welsh email when the catalogue has one.
function bundleName(catalog, bundleId, language = "en") {
  const bundle = catalog?.bundles?.find((b) => b.id === bundleId);
  return (language === "cy" && bundle?.nameCy) || bundle?.name || bundleId || "your bundle";
}

function formatDate(value, locale = "en-GB") {
  if (!value) return "Not set";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function formatDateTime(value, locale = "en-GB") {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(value))) return formatDate(value, locale);
  const time = date.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  return `${formatDate(value, locale)}, ${time} UTC`;
}

function formatPeriod(value, locale = "en-GB") {
  const match = /^(\d{4}-\d{2}-\d{2})_(\d{4}-\d{2}-\d{2})$/.exec(String(value));
  if (!match) return String(value);
  const join = locale === "cy-GB" ? "i" : "to";
  return `${formatDate(match[1], locale)} ${join} ${formatDate(match[2], locale)}`;
}

const RECEIPT_FIELD_FORMATTERS = { processingDate: formatDateTime, periodId: formatPeriod };

// "1 year", "6 months", "1 year 6 months" or "7 days" from an ISO 8601 duration of years, months
// and days, worded as the pass card words it; null for any other form.
function durationWords(isoDuration, welsh) {
  // eslint-disable-next-line security/detect-unsafe-regex -- linear: each run of digits must end in its own letter, so no two groups compete for a digit
  const match = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?$/.exec(isoDuration || "");
  if (!match || !(match[1] || match[2] || match[3])) return null;
  const [years, months, days] = [match[1], match[2], match[3]].map((value) => (value ? Number(value) : 0));
  const parts = welsh
    ? [years && (years === 1 ? "1 flwyddyn" : `${years} blynedd`), months && `${months} mis`, days && `${days} diwrnod`]
    : [
        years && `${years} year${years === 1 ? "" : "s"}`,
        months && `${months} month${months === 1 ? "" : "s"}`,
        days && `${days} day${days === 1 ? "" : "s"}`,
      ];
  return parts.filter(Boolean).join(" ");
}

// Welsh soft mutation of a phrase's first word, as it takes after "gallwch": cyflwyno becomes
// gyflwyno, gwneud becomes wneud. A word that starts with a vowel or another letter is unchanged.
const SOFT_MUTATIONS = [
  ["ll", "l"],
  ["rh", "r"],
  ["c", "g"],
  ["p", "b"],
  ["t", "d"],
  ["g", ""],
  ["b", "f"],
  ["d", "dd"],
  ["m", "f"],
];

export function softMutation(phrase) {
  const mutation = SOFT_MUTATIONS.find(([radical]) => phrase.startsWith(radical));
  return mutation ? mutation[1] + phrase.slice(mutation[0].length) : phrase;
}

// What one bundle of a pass gives, in a sentence: its summary, its tokens and how long it lasts from redemption.
function passBundleSentence({ name, summary, tokensGranted, timeout }, welsh) {
  const lasts = durationWords(timeout, welsh);
  if (welsh) {
    const parts = [summary ? `Mae’n rhoi ${name}: gallwch ${softMutation(summary)}.` : `Mae’n rhoi ${name}.`];
    if (tokensGranted === "unlimited") parts.push("Nid oes terfyn ar gredyd (tokens).");
    else if (typeof tokensGranted === "number") parts.push(`Mae’n dod gyda ${tokensGranted} credyd (tokens).`);
    parts.push(lasts ? `Mae’n para ${lasts} o’r adeg y byddwch yn ei ddefnyddio.` : "Nid oes ganddo ddyddiad gorffen.");
    return parts.join(" ");
  }
  const parts = [summary ? `It gives the ${name}: you can ${summary}.` : `It gives the ${name}.`];
  if (tokensGranted === "unlimited") parts.push("There is no limit on tokens.");
  else if (typeof tokensGranted === "number") parts.push(`It comes with ${tokensGranted} token${tokensGranted === 1 ? "" : "s"}.`);
  parts.push(lasts ? `It lasts ${lasts} from when you redeem it.` : "It has no end date.");
  return parts.join(" ");
}

/**
 * The part of a pass email for the person the pass is given to, so it reads correctly when the
 * email is forwarded: what the pass gives, how to redeem it, its code, the date by which to redeem
 * it and the uses left.
 *
 * @param {Object} terms
 * @param {{name: string, summary?: string, tokensGranted?: number|string, timeout?: string}[]} terms.bundles
 * @param {string} terms.code
 * @param {string|null} terms.validUntil - the date by which the pass must be redeemed
 * @param {number|null} terms.usesLeft
 * @param {"en"|"cy"} [language]
 * @returns {{section: {heading: string, paragraphs: string[]}, rows: {label: string, value: string}[], action: string, imageAlt: string}}
 */
export function passRecipientSection({ bundles, code, validUntil, usesLeft }, language = "en") {
  const welsh = language === "cy";
  const locale = welsh ? "cy-GB" : "en-GB";
  const gives = bundles.map((bundle) => passBundleSentence(bundle, welsh));
  if (welsh) {
    return {
      section: {
        heading: "I’r person sy’n cael y tocyn hwn",
        paragraphs: [
          ...gives,
          "I’w ddefnyddio, agorwch y ddolen neu sganiwch y cod QR, yna mewngofnodwch gyda chyfrif Google neu Microsoft.",
        ],
      },
      rows: [
        { label: "Cod y tocyn", value: code },
        { label: "Defnyddiwch ef erbyn", value: validUntil ? formatDate(validUntil, locale) : "Dim dyddiad gorffen" },
        { label: "Defnyddiau ar ôl", value: usesLeft === null || usesLeft === undefined ? "Dim terfyn" : String(usesLeft) },
      ],
      action: "Agor dolen y tocyn",
      imageAlt: "Cod QR y tocyn",
    };
  }
  return {
    section: {
      heading: "For the person who gets this pass",
      paragraphs: [...gives, "To redeem it, open the link or scan the QR code, then sign in with a Google or Microsoft account."],
    },
    rows: [
      { label: "Pass code", value: code },
      { label: "Redeem by", value: validUntil ? formatDate(validUntil, locale) : "No end date" },
      { label: "Uses left", value: usesLeft === null || usesLeft === undefined ? "Unlimited" : String(usesLeft) },
    ],
    action: "Open the pass link",
    imageAlt: "QR code for the pass",
  };
}

// The top of a pass email, for the person who generated the pass.
function passIssuerIntro({ generatedBy, restrictedTo }, welsh) {
  if (welsh) {
    const parts = [
      "Gwnaethoch greu’r tocyn hwn i’w roi i rywun arall. Anfonwch yr e-bost hwn ymlaen, neu anfonwch y ddolen neu’r cod QR atynt.",
    ];
    if (generatedBy === "user") parts.push("Ni allwch ei ddefnyddio eich hun.");
    if (restrictedTo) parts.push(`Dim ond ${restrictedTo} all ei ddefnyddio.`);
    return parts.join(" ");
  }
  const parts = ["You generated this pass to give to someone else. Forward this email, or send them the link or the QR code."];
  if (generatedBy === "user") parts.push("You cannot redeem it yourself.");
  if (restrictedTo) parts.push(`Only ${restrictedTo} can redeem it.`);
  return parts.join(" ");
}

// The name of each due list row type in an email, in English and Welsh.
const DUE_ROW_TYPE_NAMES = {
  "accounts": ["Accounts", "Cyfrifon"],
  "confirmation-statement": ["Confirmation statement", "Datganiad cadarnhau"],
  "ct600": ["Company Tax Return", "Ffurflen Dreth Cwmni"],
  "ct-payment": ["Corporation Tax payment", "Taliad Treth Gorfforaeth"],
  "vat-return": ["VAT return", "Ffurflen TAW"],
  "vat-payment": ["VAT payment", "Taliad TAW"],
  "itsa-quarterly-update": ["Income Tax quarterly update", "Diweddariad chwarterol Treth Incwm"],
  "itsa-final-declaration": ["Income Tax final declaration", "Datganiad terfynol Treth Incwm"],
  "sa-payment-on-account": ["Self Assessment payment on account", "Taliad ar gyfrif Hunanasesiad"],
  "sa-balancing-payment": ["Self Assessment balancing payment", "Taliad mantoli Hunanasesiad"],
  "officer-change": ["Officer change", "Newid swyddog"],
  "psc-change": ["Change to a person with significant control", "Newid i berson â rheolaeth arwyddocaol"],
  "ico-fee": ["ICO fee", "Ffi ICO"],
};

// Where a due list row's date came from, and when it was read, in the email's language.
function dueRowSourceText({ source, readAt }, welsh) {
  const read = formatDate(readAt, welsh ? "cy-GB" : "en-GB");
  switch (source) {
    case "companies-house":
      return welsh ? `Darllenwyd gan Dŷ’r Cwmnïau ar ${read}` : `Read from Companies House on ${read}`;
    case "hmrc":
      return welsh ? `Darllenwyd gan CThEF ar ${read}` : `Read from HMRC on ${read}`;
    case "ico":
      return welsh ? `Darllenwyd gan yr ICO ar ${read}` : `Read from the ICO on ${read}`;
    case "user":
      return welsh ? "Rydych wedi ei nodi" : "Entered by you";
    default:
      return welsh ? "Wedi’i gyfrifo o’r rheolau ffeilio" : "Worked out from the filing rules";
  }
}

// The due reminder's subject: how many dates, which covers filings, payments and overdue rows
// alike, and the business when they all belong to one.
function dueReminderSubject(count, business, welsh) {
  if (welsh) {
    const lead = "Dyddiadau ar eich rhestr dyddiadau dyledus";
    return business ? `${lead} ar gyfer ${business} (${count})` : `${lead} (${count})`;
  }
  const lead = `${count} ${count === 1 ? "date" : "dates"} on your due list`;
  return business ? `${lead} for ${business}` : lead;
}

// A row's due date, or the date it has been overdue since.
function dueWhenText(row, locale, welsh) {
  const due = formatDate(row.dueDate, locale);
  if (row.overdue) return welsh ? `Yn hwyr ers ${due}` : `Overdue since ${due}`;
  return welsh ? `Yn ddyledus ${due}` : `Due ${due}`;
}

/**
 * The due reminder email: one line per due list row the reminder job read for the account, with
 * its due date, where the date came from and when it was read, and a note for an HMRC row read long
 * ago.
 * @param {{rows: Array<{business: string, type: string, dueDate: string, overdue: boolean, source: string, readAt: string, stale: boolean}>, language?: string}} data
 * @param {string} baseUrl
 */
function dueReminderEmail(data, baseUrl) {
  const welsh = data.language === "cy";
  const locale = welsh ? "cy-GB" : "en-GB";
  const rows = data.rows ?? [];
  const businesses = [...new Set(rows.map((row) => row.business))];
  const one = businesses.length === 1 ? businesses[0] : null;
  const count = rows.length;
  const typeName = (type) => DUE_ROW_TYPE_NAMES[type]?.[welsh ? 1 : 0] ?? type;
  const subject = dueReminderSubject(count, one, welsh);
  const lines = rows.map((row) => ({
    label: `${typeName(row.type)}, ${row.business}`,
    value: `${dueWhenText(row, locale, welsh)}. ${dueRowSourceText(row, welsh)}.`,
  }));
  const notes = rows
    .filter((row) => row.stale)
    .map((row) => {
      const read = formatDate(row.readAt, locale);
      return welsh
        ? `${typeName(row.type)}, ${row.business}: darllenwyd hwn gan CThEF ddiwethaf ar ${read}. Mewngofnodwch i CThEF i’w wirio.`
        : `${typeName(row.type)}, ${row.business}: we last read this from HMRC on ${read}. Sign in to HMRC to check it.`;
    });
  return renderEmail({
    subject,
    preheader: subject,
    heading: welsh ? "Dyddiadau sy’n dod ar eich rhestr dyddiadau dyledus" : "Dates coming up on your due list",
    intro: welsh
      ? "Dyma’r ffeilio a’r taliadau ar eich rhestr dyddiadau dyledus sy’n ddyledus cyn bo hir neu sy’n hwyr."
      : "These filings and payments on your due list are due soon or overdue.",
    rows: lines,
    actions: [
      { href: siteUrl(baseUrl, welsh ? "cy/due.html" : "due.html"), text: welsh ? "Gweld y rhestr dyddiadau dyledus" : "See the due list" },
    ],
    notes: [
      ...notes,
      welsh
        ? "Rydych yn cael y nodiadau atgoffa hyn oherwydd eich bod wedi eu troi ymlaen. Gallwch eu diffodd yn y Gosodiadau."
        : "You get these reminders because you turned them on. You can turn them off in Settings.",
    ],
    reason: welsh ? WELSH_REASON : "You get this email because of an action on your DIY Accounting Submit account.",
    language: welsh ? "cy" : "en",
  });
}

// The month as a reader names it, such as "November 2026".
function monthName(month, locale) {
  return new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale, { month: "long", year: "numeric", timeZone: "UTC" });
}

const welshPounds = (amount) =>
  `£${Math.abs(Number(amount) || 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// The Welsh line for an item in the way, by its kind, from the figures that came with it. A kind
// with no Welsh line keeps the engine's English message.
const WELSH_MONTH_END_LINES = {
  "statement-missing": (item, account, locale) =>
    item.statementReach
      ? `Mae cyfriflen olaf ${account} yn cyrraedd ${formatDate(item.statementReach, locale)}, cyn i’r mis ddod i ben ar ${formatDate(item.monthEnd, locale)}: mewnforiwch y gweddill, neu cofnodwch ei balans ar ${formatDate(item.monthEnd, locale)}.`
      : `Nid oes cyfriflen o ${account} wedi’i chofnodi: mewnforiwch un, neu cofnodwch ei balans ar ${formatDate(item.monthEnd, locale)}.`,
  "reconciliation-difference": (item, account, locale) =>
    `Ar ${formatDate(item.balanceDate, locale)} mae cyfriflen ${account} yn dangos ${welshPounds(item.statementBalance)} a’r llyfr gyda’i eitemau agored ${welshPounds(item.bookBalance)}: ${welshPounds(item.difference)} heb ei esbonio.`,
  "provisional-stale": (item, account, locale) =>
    `Mae ${item.stale.length} o linellau dros dro ar ${account} wedi’u dyddio ar neu cyn diwrnod olaf y gyfriflen, ${formatDate(item.statementReach, locale)} (${item.stale.join(", ")}): dylai llinellau’r gyfriflen fod wedi cymryd eu lle.`,
  "provisional-refresh": (item, account, locale) =>
    `Mae’r llinellau dros dro ar ${account} ar ôl ${formatDate(item.statementReach, locale)} yn wahanol i’r hyn y mae’r llyfr yn ei ddisgwyl nawr (${item.toAdd} i’w hychwanegu, ${item.toDrop} i’w gollwng): gwnewch nhw eto.`,
};

function welshMonthEndLine(item) {
  const line = WELSH_MONTH_END_LINES[item.kind];
  if (!line) return item.message;
  const account = item.accountName ? `${item.account} (${item.accountName})` : item.account;
  return line(item, account, "cy-GB");
}

/**
 * The month-end status email: for each saved DIYA-GL book that is not ready to close the month, one
 * line per item in the way, in the words the DIYA-GL engine gives it.
 * @param {{month: string, books: Array<{title: string, items: Array<{kind: string, account: string, message: string}>}>, language?: string}} data
 * @param {string} baseUrl
 */
function monthEndStatusEmail(data, baseUrl) {
  const welsh = data.language === "cy";
  const month = monthName(data.month, welsh ? "cy-GB" : "en-GB");
  const books = data.books ?? [];
  const subject = welsh ? `Nid yw eich cofnodion yn barod i gau ${month}` : `Your records are not ready to close ${month}`;
  return renderEmail({
    subject,
    preheader: subject,
    heading: subject,
    intro: welsh
      ? `Fe wnaethom wirio pob llyfr DIYA-GL sydd wedi’i gadw yn eich cyfrif sy’n cynnwys ${month}. Mae’r eitemau hyn yn atal y mis rhag cau.`
      : `We checked each DIYA-GL book saved in your account that covers ${month}. These items stop the month from closing.`,
    rows: books.flatMap((book) => book.items.map((item) => ({ label: book.title, value: welsh ? welshMonthEndLine(item) : item.message }))),
    actions: [
      { href: siteUrl(baseUrl, welsh ? "cy/records.html" : "records.html"), text: welsh ? "Agor eich cofnodion" : "Open your records" },
    ],
    notes: [
      welsh
        ? "Rydych yn cael yr e-bost hwn oherwydd eich bod wedi troi rhybuddion diwedd mis ymlaen. Gallwch eu diffodd yn y Gosodiadau."
        : "You get this email because you turned on month-end alerts. You can turn them off in Settings.",
    ],
    reason: welsh ? WELSH_REASON : "You get this email because of an action on your DIY Accounting Submit account.",
    language: welsh ? "cy" : "en",
  });
}

// The name of each Companies House filing history category in an email, in English and Welsh.
const FILING_CATEGORY_NAMES = {
  "accounts": ["Accounts", "Cyfrifon"],
  "annual-return": ["Annual return", "Ffurflen flynyddol"],
  "address": ["Registered office address", "Cyfeiriad y swyddfa gofrestredig"],
  "capital": ["Share capital", "Cyfalaf cyfrannau"],
  "change-of-name": ["Change of name", "Newid enw"],
  "confirmation-statement": ["Confirmation statement", "Datganiad cadarnhau"],
  "gazette": ["Gazette notice", "Hysbysiad yn y Gazette"],
  "incorporation": ["Incorporation", "Corffori"],
  "insolvency": ["Insolvency", "Ansolfedd"],
  "liquidation": ["Liquidation", "Diddymiad"],
  "mortgage": ["Charges", "Arwystlon"],
  "officers": ["Officers", "Swyddogion"],
  "persons-with-significant-control": ["Persons with significant control", "Personau â rheolaeth arwyddocaol"],
  "resolution": ["Resolution", "Penderfyniad"],
};

// One filing in the watched company email: its description in Companies House's words, which the
// register publishes in English only, and the date it was filed. A filing whose description the
// register's enumeration does not hold is named by its category and form.
function filingText(filing, welsh) {
  const locale = welsh ? "cy-GB" : "en-GB";
  const described = registerDescription(filing, (value) => formatDate(value, locale));
  const categoryName = FILING_CATEGORY_NAMES[filing.category]?.[welsh ? 1 : 0] ?? (welsh ? "Ffeilio arall" : "Other filing");
  const form = filing.type ? ` (${filing.type})` : "";
  const name = described ?? `${categoryName}${form}`;
  const filed = formatDate(filing.date, locale);
  return welsh ? `${name}, ffeiliwyd ${filed}` : `${name}, filed ${filed}`;
}

/**
 * The watched company email: one row per watched company that filed since the account last saw
 * it, listing the filings, and a link to each company's filing history.
 * @param {{companies: Array<{companyNumber: string, label: string, filings: Array<{date: string, category: string, type: string, description?: string, descriptionValues?: object}>}>, language?: string}} data
 * @param {string} baseUrl
 */
function watchedCompanyFiledEmail(data, baseUrl) {
  const welsh = data.language === "cy";
  const companies = data.companies ?? [];
  const nameOf = (company) =>
    company.label && company.label !== company.companyNumber ? `${company.label} (${company.companyNumber})` : company.companyNumber;
  const count = companies.length;
  let subject;
  if (welsh)
    subject =
      count === 1 ? `Mae ${nameOf(companies[0])} wedi ffeilio yn Nhŷ’r Cwmnïau` : `Mae ${count} cwmni rydych yn eu gwylio wedi ffeilio`;
  else subject = count === 1 ? `${nameOf(companies[0])} filed at Companies House` : `${count} companies you watch filed at Companies House`;
  return renderEmail({
    subject,
    preheader: subject,
    heading: welsh ? "Beth mae’r cwmnïau rydych yn eu gwylio wedi’i ffeilio" : "What the companies you watch filed",
    intro: welsh
      ? "Dyma’r hyn a ffeiliodd y cwmnïau ar eich rhestr wylio yn Nhŷ’r Cwmnïau ers i ni edrych ddiwethaf."
      : "The companies on your watch list filed these at Companies House since we last looked.",
    rows: companies.map((company) => ({
      label: nameOf(company),
      value: company.filings.map((filing) => filingText(filing, welsh)).join("; "),
    })),
    actions: companies.map((company) => ({
      href: siteUrl(baseUrl, `${welsh ? "cy/" : ""}companies-house/company/${encodeURIComponent(company.companyNumber)}/filing-history`),
      text: welsh ? `Hanes ffeilio ${company.companyNumber}` : `Filing history of ${company.companyNumber}`,
    })),
    notes: [
      welsh
        ? "Rydych yn cael yr e-bost hwn oherwydd eich bod wedi troi rhybuddion gwylio ymlaen. Gallwch eu diffodd yn y Gosodiadau."
        : "You get this email because you turned watch alerts on. You can turn them off in Settings.",
    ],
    reason: welsh ? WELSH_REASON : "You get this email because of an action on your DIY Accounting Submit account.",
    language: welsh ? "cy" : "en",
  });
}

function siteUrl(baseUrl, path = "") {
  const base = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return `${base}${path}`;
}

function receiptRows(receipt, language = "en") {
  const welsh = language === "cy";
  const locale = welsh ? "cy-GB" : "en-GB";
  const rows = [];
  for (const [field, label] of RECEIPT_FIELDS) {
    const value = receipt?.[field];
    const format = RECEIPT_FIELD_FORMATTERS[field];
    if (value !== undefined && value !== null && value !== "")
      rows.push({ label: welsh ? WELSH_RECEIPT_FIELD_LABELS[field] : label, value: format ? format(value, locale) : String(value) });
  }
  return rows;
}

function chargeSentence(reference, welsh) {
  if (!reference) return "";
  if (welsh) return `Dyfynnwch gyfeirnod y tâl ${reference} pan fyddwch yn talu.`;
  return `Quote charge reference ${reference} when you pay.`;
}

// A VAT return filled from a DIYA-GL book links the book: in the Accounting area by its id, Submit's copy of it
// (which a browser can delete, so the email says so before the links), and Resident Pro, which keeps it.
function receiptBookParts(receipt, baseUrl, language = "en") {
  const { bookId, product } = receipt?.fillSource ?? {};
  if (typeof bookId !== "string" || typeof product !== "string") return { section: null, actions: [] };
  const welsh = language === "cy";
  const query = new URLSearchParams({ bookId, product });
  return {
    section: {
      heading: welsh ? "Eich llyfr DIYA-GL" : "Your DIYA-GL book",
      paragraphs: [
        welsh
          ? "Gall y porwr ddileu copi o’ch llyfr DIYA-GL a gedwir yn y porwr hwn yn unig: mae Safari yn dileu data a storiwyd gan wefan ar ôl 7 diwrnod heb ymweliad, ac mae unrhyw borwr yn ei ddileu pan fyddwch yn clirio data’r wefan."
          : "A copy of your DIYA-GL book kept only in your browser can be deleted by the browser: Safari deletes a site's stored data after 7 days with no visit, and any browser deletes it when you clear its site data.",
      ],
    },
    actions: [
      {
        href: savedBookAddress(product, bookId, {}, siteUrl(baseUrl).replace(/\/$/, "")),
        text: welsh ? "Agorwch ef yn eich llyfr DIYA-GL" : "Open it in your DIYA-GL book",
      },
      {
        href: `${siteUrl(baseUrl, welsh ? "cy/diya-gl-book.html" : "diya-gl-book.html")}?${query}`,
        text: welsh ? "Lawrlwythwch y llyfr DIYA-GL" : "Download the DIYA-GL book",
      },
      {
        href: siteUrl(baseUrl, welsh ? "cy/bundles.html" : "bundles.html"),
        text: welsh
          ? "Cadwch eich llyfrau DIYA-GL yn eich cyfrif gyda Resident Pro"
          : "Keep your DIYA-GL books in your account with Resident Pro",
      },
    ],
  };
}

// A period of account longer than 12 months takes two Company Tax Returns, each with its own receipt, so the receipt of
// one of them says which it is and what shows that HMRC has the other.
function longPeriodReceiptWords(receipt, language = "en") {
  const { part, parts, periodOfAccountStart, periodOfAccountEnd } = receipt?.longPeriod ?? {};
  if (parts !== 2 || (part !== 1 && part !== 2)) return { suffix: "", sentence: "" };
  const other = part === 1 ? 2 : 1;
  if (language === "cy") {
    const start = formatDate(periodOfAccountStart, "cy-GB");
    const end = formatDate(periodOfAccountEnd, "cy-GB");
    return {
      suffix: `, Ffurflen ${part} o 2`,
      sentence: ` Mae angen dwy Ffurflen Dreth y Cwmni ar gyfer y cyfrifon o ${start} hyd at ${end}, a Ffurflen ${part} o 2 yw hon. Mae Ffurflen ${other} o 2 gan CThEF pan fydd gennych dderbynneb amdani hi hefyd.`,
    };
  }
  return {
    suffix: `, return ${part} of 2`,
    sentence: ` The accounts from ${formatDate(periodOfAccountStart)} to ${formatDate(periodOfAccountEnd)} need two Company Tax Returns, and this is return ${part} of 2. HMRC has return ${other} of 2 when you have a receipt for it too.`,
  };
}

function receiptNotes(receipt, language = "en") {
  const isVat = !receipt?.kind && Boolean(receipt?.formBundleNumber) && Boolean(receipt?.processingDate);
  if (!isVat) return [];
  const welsh = language === "cy";
  const indicators = welsh ? WELSH_PAYMENT_INDICATORS : PAYMENT_INDICATORS;
  const indicator = Object.hasOwn(indicators, receipt.paymentIndicator) ? indicators[receipt.paymentIndicator] : "";
  const charge = chargeSentence(receipt.chargeRefNumber, welsh);
  return [[welsh ? WELSH_VAT_RECEIPT_EXPLANATION : VAT_RECEIPT_EXPLANATION, indicator, charge].filter(Boolean).join(" ")];
}

/**
 * Build the message for a customer email.
 *
 * @param {Object} params
 * @param {string} params.kind
 * @param {Object} [params.data] - the request's data
 * @param {string} params.baseUrl - DIY_SUBMIT_BASE_URL
 * @param {Object} [params.catalog] - the product catalogue, for bundle names
 * @param {Object} [params.receipt] - the stored receipt, for submission-receipt
 * @returns {{subject: string, text: string, html: string, passQr: {code: string, url: string, physical: boolean}|null}}
 */
export function buildCustomerEmail({ kind, data = {}, baseUrl, catalog, receipt }) {
  const name = bundleName(catalog, data.bundleId);
  const reason = "You get this email because of an action on your DIY Accounting Submit account.";
  const home = siteUrl(baseUrl);

  switch (kind) {
    case "subscription-started":
      if (data.language === "cy") {
        return {
          ...renderEmail({
            subject: `Eich tanysgrifiad: ${name}`,
            preheader: `Mae eich tanysgrifiad ${name} yn weithredol.`,
            heading: `Mae eich tanysgrifiad ${name} yn weithredol`,
            intro: "Diolch am danysgrifio. Gallwch ddefnyddio’r Bundle nawr.",
            rows: [
              { label: "Bundle", value: name },
              { label: "Yn adnewyddu ar", value: data.currentPeriodEnd ? formatDate(data.currentPeriodEnd, "cy-GB") : "Heb ei osod" },
            ],
            actions: [
              { href: siteUrl(baseUrl, "cy/index.html"), text: "Agor y wefan" },
              { href: siteUrl(baseUrl, "cy/bundles.html"), text: "Rheoli bilio" },
            ],
            reason: WELSH_REASON,
            language: "cy",
          }),
          passQr: null,
        };
      }
      return {
        ...renderEmail({
          subject: `Your ${name} subscription`,
          preheader: `Your ${name} subscription is active.`,
          heading: `Your ${name} subscription is active`,
          intro: "Thank you for subscribing. You can use the bundle now.",
          rows: [
            { label: "Bundle", value: name },
            { label: "Renews on", value: formatDate(data.currentPeriodEnd) },
          ],
          actions: [
            { href: home, text: "Open the site" },
            { href: siteUrl(baseUrl, "bundles.html"), text: "Manage billing" },
          ],
          reason,
        }),
        passQr: null,
      };
    case "submission-receipt": {
      if (data.language === "cy") {
        const welshLongPeriod = longPeriodReceiptWords(receipt, "cy");
        const welshTitle = (WELSH_RECEIPT_KIND_TITLES[data.receiptKind] || "Cyflwyniad") + welshLongPeriod.suffix;
        const welshBook = receiptBookParts(receipt, baseUrl, "cy");
        return {
          ...renderEmail({
            subject: `Eich derbynneb: ${welshTitle}`,
            preheader: `Eich derbynneb ar gyfer: ${welshTitle}.`,
            heading: `Eich derbynneb: ${welshTitle}`,
            intro: `Dyma gopi o’r dderbynneb ar gyfer eich cyflwyniad. Mae’r copi llawn ar y wefan.${welshLongPeriod.sentence}`,
            section: welshBook.section,
            rows: receiptRows(receipt, "cy"),
            actions: [{ href: siteUrl(baseUrl, "cy/hmrc/receipt/receipts.html"), text: "Gweld eich derbynebau" }, ...welshBook.actions],
            notes: receiptNotes(receipt, "cy"),
            reason: WELSH_REASON,
            language: "cy",
          }),
          passQr: null,
        };
      }
      const longPeriod = longPeriodReceiptWords(receipt);
      const title = (RECEIPT_KIND_TITLES[data.receiptKind] || "Submission") + longPeriod.suffix;
      const book = receiptBookParts(receipt, baseUrl);
      return {
        ...renderEmail({
          subject: `Your receipt: ${title}`,
          preheader: `Your receipt for the ${title}.`,
          heading: `Your receipt: ${title}`,
          intro: `This is a copy of the receipt for your submission. The full copy is on the site.${longPeriod.sentence}`,
          section: book.section,
          rows: receiptRows(receipt),
          actions: [{ href: siteUrl(baseUrl, "hmrc/receipt/receipts.html"), text: "See your receipts" }, ...book.actions],
          notes: receiptNotes(receipt),
          reason,
        }),
        passQr: null,
      };
    }
    case "filing-waiting":
    case "filing-refused":
    case "filing-no-answer": {
      const welsh = data.language === "cy";
      const locale = welsh ? "cy-GB" : "en-GB";
      return {
        ...renderEmail({
          ...filingEmailModel({
            kind,
            data,
            link: (path) => siteUrl(baseUrl, welsh ? `cy/${path}` : path),
            formatDate: (value) => formatDate(value, locale),
            formatDateTime: (value) => formatDateTime(value, locale),
          }),
          reason: welsh ? WELSH_REASON : reason,
        }),
        passQr: null,
      };
    }
    case "pass-generated": {
      const welsh = data.language === "cy";
      const passName = bundleName(catalog, data.bundleId, welsh ? "cy" : "en");
      const passUrl = `${siteUrl(baseUrl, welsh ? "cy/pass.html" : "pass.html")}?pass=${encodeURIComponent(data.code)}`;
      const physical = data.passTypeId === PHYSICAL_PASS_TYPE_ID;
      // A campaign pass names each bundle it grants, with the duration and tokens it sets; any other
      // pass names its one bundle with the catalogue's terms.
      const terms = (data.grants ?? [{ bundleId: data.bundleId, summary: data.passSummary }]).map((grant) => {
        const bundle = catalog?.bundles?.find((b) => b.id === grant.bundleId);
        return {
          name: bundleName(catalog, grant.bundleId, welsh ? "cy" : "en"),
          summary: grant.summary,
          tokensGranted: grant.tokens ?? bundle?.tokensGranted,
          timeout: grant.duration ?? bundle?.timeout,
        };
      });
      const recipient = passRecipientSection(
        {
          bundles: terms,
          code: data.code,
          validUntil: data.validUntil,
          usesLeft: data.usesLeft,
        },
        welsh ? "cy" : "en",
      );
      const printNote = welsh
        ? "Mae blaen a chefn y tocyn wedi’u hatodi fel ffeiliau i’w hargraffu: mae’r blaen yn dangos y geiriau, mae’r cefn yn dangos y cod QR."
        : "The front and back of the pass are attached as files to print: the front shows the words, the back shows the QR code.";
      const subject = welsh ? `Tocyn i’w rannu: ${passName}` : `A pass to share: ${passName}`;
      return {
        ...renderEmail({
          subject,
          preheader: welsh ? `Tocyn ar gyfer ${passName} i’w roi i rywun arall.` : `A pass for the ${passName} to give to someone else.`,
          heading: subject,
          intro: passIssuerIntro(data, welsh),
          section: recipient.section,
          rows: recipient.rows,
          actions: [{ href: passUrl, text: recipient.action, showUrl: true }],
          image: { cid: PASS_QR_CONTENT_ID, alt: recipient.imageAlt },
          notes: physical ? [printNote] : [],
          reason: welsh
            ? "Aeth yr e-bost hwn at y person a greodd y tocyn ar DIY Accounting Submit."
            : "This email went to the person who generated the pass on DIY Accounting Submit.",
          language: welsh ? "cy" : "en",
        }),
        passQr: { code: data.code, url: passUrl, physical },
      };
    }
    case "pass-redeemed": {
      // Each bundle the pass granted, with its own end date.
      const granted = data.bundles ?? [{ bundleId: data.bundleId, expiry: data.expiry }];
      const several = granted.length > 1;
      if (data.language === "cy") {
        return {
          ...renderEmail({
            subject: `Mae eich ${name} yn barod`,
            preheader: `Mae eich ${name} yn barod i’w ddefnyddio.`,
            heading: `Mae eich ${name} yn barod`,
            intro: several
              ? "Rydych wedi defnyddio eich tocyn. Gallwch ddefnyddio’r Bundles nawr."
              : "Rydych wedi defnyddio eich tocyn. Gallwch ddefnyddio’r Bundle nawr.",
            rows: granted.flatMap((grant) => [
              { label: "Bundle", value: bundleName(catalog, grant.bundleId) },
              { label: "Yn dod i ben ar", value: grant.expiry ? formatDate(grant.expiry, "cy-GB") : "Dim dyddiad gorffen" },
            ]),
            actions: [{ href: siteUrl(baseUrl, "cy/index.html"), text: "Agor y wefan" }],
            reason: WELSH_REASON,
            language: "cy",
          }),
          passQr: null,
        };
      }
      return {
        ...renderEmail({
          subject: `Your ${name} is ready`,
          preheader: `Your ${name} is ready to use.`,
          heading: `Your ${name} is ready`,
          intro: several ? "You redeemed your pass. You can use the bundles now." : "You redeemed your pass. You can use the bundle now.",
          rows: granted.flatMap((grant) => [
            { label: "Bundle", value: bundleName(catalog, grant.bundleId) },
            { label: "Ends on", value: grant.expiry ? formatDate(grant.expiry) : "No end date" },
          ]),
          actions: [{ href: home, text: "Open the site" }],
          reason,
        }),
        passQr: null,
      };
    }
    case "due-reminder":
      return { ...dueReminderEmail(data, baseUrl), passQr: null };
    case "watched-company-filed":
      return { ...watchedCompanyFiledEmail(data, baseUrl), passQr: null };
    case "month-end-status":
      return { ...monthEndStatusEmail(data, baseUrl), passQr: null };
    default:
      throw new Error("UnknownEmailKind");
  }
}

/**
 * The SES attachments of a pass email: the inline QR code, and for a physical pass the front and
 * back faces to print, with the file names the generate page downloads.
 *
 * @param {{code: string, url: string, physical: boolean}} passQr - from buildCustomerEmail
 * @returns {Promise<Object[]>}
 */
export async function buildPassAttachments({ code, url, physical }) {
  const attachment = (FileName, content, ContentType, extra = {}) => ({
    FileName,
    RawContent: Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8"),
    ContentType,
    ContentTransferEncoding: "BASE64",
    ...extra,
  });
  const attachments = [
    attachment(`pass-${code}-qr.png`, await generatePassQrCodeBuffer({ code, url }), "image/png", {
      ContentDisposition: "INLINE",
      ContentId: PASS_QR_CONTENT_ID,
    }),
  ];
  if (physical) {
    const qrSvg = await generatePassQrCodeSvgString({ code, url });
    const backPng = await generatePassQrCodeBuffer({ code, url, options: { width: 600, margin: 2, errorCorrectionLevel: "H" } });
    attachments.push(
      attachment(`pass-${code}-front.svg`, generateFrontSvg(code.split("-")), "image/svg+xml", { ContentDisposition: "ATTACHMENT" }),
      attachment(`pass-${code}-back.svg`, generateBackSvg(qrSvg, code), "image/svg+xml", { ContentDisposition: "ATTACHMENT" }),
      attachment(`pass-${code}-back.png`, backPng, "image/png", { ContentDisposition: "ATTACHMENT" }),
    );
  }
  return attachments;
}

const OPERATOR_REASON = "You get this notice as an operator of DIY Accounting Submit.";

/**
 * Build the short notice that goes to the operator after a subscription or a redemption.
 *
 * @param {Object} params
 * @param {"subscription-started"|"pass-redeemed"} params.kind
 * @param {Object} [params.data]
 * @param {string} params.address - the customer address, masked in the message
 * @param {string} params.environmentName
 * @param {Object} [params.catalog]
 * @returns {{subject: string, text: string, html: string}}
 */
export function buildOperatorCopy({ kind, data = {}, address, environmentName, catalog }) {
  const name = bundleName(catalog, data.bundleId);
  const subscribed = kind === "subscription-started";
  const subject = subscribed ? `Subscribed: ${name}` : `Pass redeemed: ${name}`;
  return renderEmail({
    subject,
    preheader: subject,
    heading: subject,
    rows: [
      { label: "Bundle", value: name },
      { label: "Environment", value: environmentName },
      { label: "Customer", value: maskEmail(address) },
    ],
    reason: OPERATOR_REASON,
  });
}

/** Kinds that go to the operator only: no customer address is looked up for them. */
export const OPERATOR_ONLY_KINDS = new Set(["filing-fee-paid", "filing-fee-cap", "fee-dispute", "early-fraud-warning", "dmarc-check"]);

function poundsFromPence(pence) {
  return new Intl.NumberFormat("en-GB", { style: "currency", currency: "GBP" }).format(Number(pence ?? 0) / 100);
}

/** The account a dispute or warning names when Stripe's payment resolves to no account. */
export const UNRESOLVED_ACCOUNT = "unresolved";

function accountReference(hashedSub) {
  if (!hashedSub) return "not known";
  return hashedSub === UNRESOLVED_ACCOUNT ? "not resolved" : hashedSub.slice(0, 8);
}

function filingFeeCapSubject({ cap, threshold }) {
  if (cap === "unchecked") return "Filing fee caps not checked after a payment";
  if (cap === "subscriber") return "Filing fee cap reached by a subscriber";
  return threshold < 1 ? `Filing fees at ${Math.round(threshold * 100)}% of the environment cap` : "Filing fee environment cap reached";
}

// The days from one instant to another, in UTC: "15 December", "14 to 20 December" or "29 November to 5 December".
function dayRange(first, last) {
  const text = (date, options) => new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(date);
  const dayAndMonth = { day: "numeric", month: "long" };
  const end = text(last, dayAndMonth);
  if (text(first, dayAndMonth) === end) return end;
  const sameMonth = text(first, { month: "long" }) === text(last, { month: "long" });
  return `${text(first, sameMonth ? { day: "numeric" } : dayAndMonth)} to ${end}`;
}

// The characters a browser reads as the dot of a host name.
const HOST_DOTS = "[.\u3002\uFF0E\uFF61\u2024\uFE52]";
const DOT_INSIDE_A_WORD = new RegExp(`(?<=[^\\s(])${HOST_DOTS}(?=[^\\s])`, "gu");

// A colon inside a word, as in "https:" or "mailto:"; the colons of a time, between digits, stay.
const COLON_OF_A_SCHEME = /(?<!\d):(?=\S)|:(?=[^\s\d])/g;

// Text a stranger wrote, on one line, with each address broken so that no mail client makes it a link. A
// host name may hold any script or an emoji, so every dot inside a word is broken, whatever is beside it.
function unlinkedText(value) {
  return String(value ?? "not given")
    .replace(/[\p{C}\p{Z}]+/gu, " ")
    .replace(COLON_OF_A_SCHEME, "[:]")
    .replace(/\\(?=\\)/g, "[\\]")
    .replace(DOT_INSIDE_A_WORD, "[.]")
    .replace(/[@\uFF20\uFE6B]/g, "[at]")
    .trim();
}

// An IP address, which the report reader checked: the colons of an IPv6 address stay.
function unlinkedAddress(address) {
  return address.replaceAll(".", "[.]");
}

function counted(count, singular, plural) {
  return `${count} ${count === 1 ? singular : plural}`;
}

const DMARC_FINDINGS = {
  "google-failing": {
    subject: ({ count }) => `${count} of our emails failed, sent by Google Workspace`,
    result: "failed DKIM",
    nextStep: "Check the Google Workspace DKIM record",
  },
  "ses-failing": {
    subject: ({ count }) => `${count} of our emails failed, sent by Amazon SES`,
    result: "failed DKIM",
    nextStep: "Check the Amazon SES DKIM record",
  },
  "unknown-passing": {
    subject: (finding) => `${counted(finding.count, "email", "emails")} passed as ours, sent by ${unknownSender(finding)}`,
    result: "passed as ours, from a sender we do not know",
    nextStep: "Find out who the sender is, and remove its access if it is not ours",
  },
  "both-failing": {
    subject: (finding) => `${counted(finding.count, "email", "emails")} failed SPF and DKIM, sent by ${unknownSender(finding)}`,
    result: "failed both SPF and DKIM",
    nextStep: "Check whether the sending server is ours",
  },
};

function unknownSender({ servers, serverCount }) {
  return serverCount === 1 ? unlinkedAddress(servers[0]) : `${serverCount} servers`;
}

// A list of names cut to the ones the request carries, with the number it leaves out.
function namesList(names, total) {
  return total > names.length ? `${names.join(", ")} and ${total - names.length} more` : names.join(", ");
}

function dmarcFindingRows(finding, { messages, begin, end }) {
  const { result, nextStep } = DMARC_FINDINGS[finding.kind];
  // A reporter may end its period at midnight, which belongs to the day before.
  const days = dayRange(new Date(begin * 1000), new Date(Math.max(begin, end - 1) * 1000));
  const reporters = finding.reporters.map(({ name, count }) => `${unlinkedText(name)} (${count})`);
  return [
    { label: "Result", value: `${finding.count} of ${counted(messages, "email", "emails")} ${result}, ${days}` },
    { label: "Reported by", value: namesList(reporters, finding.reporterCount) },
    {
      label: finding.serverCount === 1 ? "Sending server" : "Sending servers",
      value: namesList(finding.servers.map(unlinkedAddress), finding.serverCount),
    },
    { label: "Next step", value: nextStep },
  ];
}

function unreadableSenderRows({ from, date, subject, authenticatedDomain, virusVerdict, error, count }, index) {
  const rows = [
    { label: `Sender ${index + 1}`, value: unlinkedText(from) },
    {
      label: "Sender check",
      value: authenticatedDomain ? `Amazon SES authenticated ${unlinkedText(authenticatedDomain)}` : "Not authenticated",
    },
    { label: "Virus verdict", value: unlinkedText(virusVerdict) },
    { label: "Date", value: unlinkedText(date) },
    { label: "Subject", value: unlinkedText(subject) },
    { label: "Error", value: unlinkedText(error) },
  ];
  return count > 1 ? [...rows, { label: "Repeats", value: counted(count - 1, "more email", "more emails") }] : rows;
}

function unreadableReportRows({ unreadable, unreadableCount, receivedFrom, receivedTo, dailyFile }) {
  if (unreadableCount === 0) return [];
  const days = dayRange(new Date(receivedFrom), new Date(new Date(receivedTo).getTime() - 1));
  const rows = [
    { label: "Not read", value: `${counted(unreadableCount, "report email", "report emails")}, received ${days}` },
    ...unreadable.flatMap(unreadableSenderRows),
  ];
  const unlisted = unreadableCount - unreadable.reduce((sum, { count }) => sum + count, 0);
  if (unlisted > 0) rows.push({ label: "Not listed", value: counted(unlisted, "more email", "more emails") });
  return [...rows, { label: "Every email", value: dailyFile }];
}

function buildDmarcNotice(data, environmentName) {
  const { findings, unreadableCount } = data;
  const parts = findings.map((finding) => DMARC_FINDINGS[finding.kind].subject(finding));
  if (unreadableCount > 0) parts.push(`${counted(unreadableCount, "report email", "report emails")} could not be read`);
  const subject = `DMARC: ${parts.join("; ")}`;
  return renderEmail({
    subject,
    preheader: subject,
    heading: subject,
    rows: [
      ...findings.flatMap((finding) => dmarcFindingRows(finding, data)),
      ...unreadableReportRows(data),
      { label: "Environment", value: environmentName },
    ],
    notes: unreadableCount > 0 ? ["Anyone can write to the report address. Check a sender before you trust its email."] : [],
    reason: OPERATOR_REASON,
  });
}

/**
 * Build a notice for the operator about a filing fee (a payment, a cap reached, a dispute or an early
 * fraud warning) or about the DMARC reports. The subject names no customer address, card or name.
 *
 * @param {Object} params
 * @param {"filing-fee-paid"|"filing-fee-cap"|"fee-dispute"|"early-fraud-warning"|"dmarc-check"} params.kind
 * @param {Object} [params.data]
 * @param {string} [params.hashedSub]
 * @param {string} params.environmentName
 * @returns {{subject: string, text: string, html: string}}
 */
export function buildOperatorNotice({ kind, data = {}, hashedSub, environmentName }) {
  if (kind === "dmarc-check") return buildDmarcNotice(data, environmentName);
  const common = [
    { label: "Environment", value: environmentName },
    { label: "Account", value: accountReference(hashedSub) },
  ];
  let subject;
  let rows;
  switch (kind) {
    case "filing-fee-paid":
      subject = `Filing fee paid: ${poundsFromPence(data.amountPence)}`;
      rows = [
        { label: "Filing", value: data.activityId },
        { label: "Amount", value: poundsFromPence(data.amountPence) },
        { label: "Subscriber", value: data.unseasoned ? "unseasoned" : "seasoned" },
      ];
      break;
    case "filing-fee-cap":
      subject = filingFeeCapSubject(data);
      rows =
        data.cap === "unchecked"
          ? [
              { label: "Payment", value: poundsFromPence(data.amountPence) },
              { label: "Check", value: "The cap totals could not be read; see the filing fees panel on the operator dashboard." },
            ]
          : [
              { label: "Cap", value: data.cap === "subscriber" ? "per subscriber" : "unseasoned subscribers together" },
              { label: "Paid", value: poundsFromPence(data.totalPence) },
              { label: "Cap amount", value: poundsFromPence(data.capPence) },
              { label: "Window", value: `${data.windowDays} days` },
            ];
      break;
    case "fee-dispute":
      subject = `Payment disputed: ${data.disputeId}`;
      rows = [
        { label: "Dispute", value: data.disputeId },
        { label: "Payment", value: data.paymentKind },
        { label: "Answer", value: data.outcome },
        { label: "Filing", value: data.activityId },
        { label: "Amount", value: poundsFromPence(data.amountPence) },
      ];
      break;
    case "early-fraud-warning":
      subject = `Early fraud warning: ${data.chargeId}`;
      rows = [
        { label: "Charge", value: data.chargeId },
        { label: "Fraud type", value: data.fraudType },
        { label: "Payment", value: data.paymentKind },
      ];
      break;
    default:
      throw new Error(`Unknown operator notice kind: ${kind}`);
  }
  return renderEmail({
    subject,
    preheader: subject,
    heading: subject,
    rows: [...common, ...rows.filter((row) => row.value !== undefined && row.value !== null)],
    reason: OPERATOR_REASON,
  });
}
