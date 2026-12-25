// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/lib/filingEmailTemplates.js
// The words of the three emails about a filing that is not accepted: it waits, it was refused, or it
// got no answer. customerEmailTemplates.js renders what filingEmailModel answers. The words name no
// figure of the return: a refusal's reasons arrive with their figures taken out.

import { companiesHouseFormPage, companiesHouseReceiptTitles } from "../../web/public/lib/companies-house-forms.js";

const HMRC_HELPDESK = "https://www.gov.uk/government/organisations/hm-revenue-customs/contact/online-services-helpdesk";
const COMPANIES_HOUSE_CONTACT = "https://www.gov.uk/find-contact-details-companies-house";

const HMRC_WORDS = {
  en: {
    "title": "Company Tax Return",
    "reference": "Correlation ID",
    "filing-waiting": {
      subject: "HMRC is still checking your Company Tax Return",
      paragraphs: [
        "HMRC has your Company Tax Return and has not given its final answer yet. Do not send the return again.",
        "Submit asks HMRC for the answer every 15 minutes, for up to 30 days after you sent the return. We email you the receipt when HMRC accepts it, or the reason if HMRC refuses it.",
      ],
    },
    "filing-refused": {
      subject: "HMRC refused your Company Tax Return",
      paragraphs: [
        "HMRC refused the return, so it is not filed. Choose “See the filing” first: it shows what HMRC has for this company and period now, and what to do next.",
        "If you have not sent another return for the period since, correct this one and send it again.",
      ],
      amended: ["HMRC refused the amended return, so the amendment is not filed. The return that HMRC accepted before still stands."],
      amendedSubject: "HMRC refused your amended Company Tax Return",
      acceptedForThePeriod: [
        "HMRC refused this return, so it is not filed. HMRC has accepted another return for this company and period, so do not send this one again.",
      ],
      reasons: "HMRC’s reason",
      hidden: "[…] is a number that we leave out of emails. Choose “See the filing” to read HMRC’s reason in full.",
      correct: "Correct the return",
    },
    "filing-no-answer": {
      subject: "HMRC has not answered about your Company Tax Return",
      paragraphs: [
        "HMRC gave no final answer in the 30 days after you sent the return, so Submit has stopped asking.",
        "Before you file it again, ask HMRC’s Online Services Helpdesk whether it has the return. Give the helpdesk the correlation ID below.",
      ],
      ask: "Contact HMRC’s Online Services Helpdesk",
    },
  },
  cy: {
    "title": "Ffurflen Dreth y Cwmni",
    "reference": "ID cydberthyniad",
    "filing-waiting": {
      subject: "Mae CThEF yn dal i wirio eich Ffurflen Dreth y Cwmni",
      paragraphs: [
        "Mae eich Ffurflen Dreth y Cwmni gan CThEF ac nid yw wedi rhoi ei ateb terfynol eto. Peidiwch ag anfon y Ffurflen eto.",
        "Mae Submit yn gofyn i CThEF am yr ateb bob 15 munud, am hyd at 30 diwrnod ar ôl i chi anfon y Ffurflen. Byddwn yn anfon y dderbynneb atoch drwy e-bost pan fydd CThEF yn ei derbyn, neu’r rheswm os bydd CThEF yn ei gwrthod.",
      ],
    },
    "filing-refused": {
      subject: "Gwrthododd CThEF eich Ffurflen Dreth y Cwmni",
      paragraphs: [
        "Gwrthododd CThEF y Ffurflen, felly nid yw wedi’i ffeilio. Dewiswch “Gweld y ffeilio” yn gyntaf: mae’n dangos yr hyn sydd gan CThEF ar gyfer y cwmni a’r cyfnod hwn nawr, a beth i’w wneud nesaf.",
        "Os nad ydych wedi anfon Ffurflen arall ar gyfer y cyfnod ers hynny, cywirwch hon a’i hanfon eto.",
      ],
      amended: [
        "Gwrthododd CThEF y Ffurflen ddiwygiedig, felly nid yw’r diwygiad wedi’i ffeilio. Mae’r Ffurflen a dderbyniodd CThEF o’r blaen yn dal i sefyll.",
      ],
      amendedSubject: "Gwrthododd CThEF eich Ffurflen Dreth y Cwmni ddiwygiedig",
      acceptedForThePeriod: [
        "Gwrthododd CThEF y Ffurflen hon, felly nid yw wedi’i ffeilio. Mae CThEF wedi derbyn Ffurflen arall ar gyfer y cwmni a’r cyfnod hwn, felly peidiwch ag anfon yr un hon eto.",
      ],
      reasons: "Rheswm CThEF",
      hidden: "Mae […] yn rhif nad ydym yn ei roi mewn e-byst. Dewiswch “Gweld y ffeilio” i ddarllen rheswm CThEF yn llawn.",
      correct: "Cywiro’r Ffurflen",
    },
    "filing-no-answer": {
      subject: "Nid yw CThEF wedi ateb am eich Ffurflen Dreth y Cwmni",
      paragraphs: [
        "Ni roddodd CThEF ateb terfynol yn y 30 diwrnod ar ôl i chi anfon y Ffurflen, felly mae Submit wedi rhoi’r gorau i ofyn.",
        "Cyn i chi ei ffeilio eto, gofynnwch i Ddesg Gymorth Gwasanaethau Ar-lein CThEF a yw’r Ffurflen ganddo. Rhowch yr ID cydberthyniad isod i’r ddesg gymorth.",
      ],
      ask: "Cysylltu â Desg Gymorth Gwasanaethau Ar-lein CThEF",
    },
  },
};

const COMPANIES_HOUSE_WORDS = {
  en: {
    "title": "Companies House filing",
    "reference": "Submission number",
    "filing-waiting": {
      subject: "Companies House has not decided your filing yet: {title}",
      paragraphs: [
        "Companies House has your filing and has not decided yet. It can check a filing by hand, on working days. Do not file it again.",
        "Submit asks Companies House every 15 minutes on weekdays from 07:00 to 18:45 UTC. We email you the receipt when Companies House accepts the filing, or the reason if it rejects it.",
      ],
      outcomeUnknownSubject: "Your filing may not have reached Companies House: {title}",
      outcomeUnknown: [
        "Submit sent your filing to Companies House and got no reply, so it may not have arrived. Do not file it again yet.",
        "Open the filing and press Check now. Submit then asks Companies House whether it has the filing, and tells you if you need to file it again.",
      ],
    },
    "filing-refused": {
      subject: "Companies House rejected your filing: {title}",
      paragraphs: [
        "Companies House rejected the filing, so it is not filed. Choose “See the filing” first: it shows what Companies House has accepted since, and what to do next.",
        "If you have not filed it again since, correct it and file it again.",
      ],
      acceptedForThePeriod: [
        "Companies House rejected this filing, so it is not filed. Companies House has accepted the same kind of filing for this company and period, so do not file this one again.",
      ],
      acceptedSince: [
        "Companies House rejected this filing, so it is not filed. Companies House has accepted another filing of this kind for the company since.",
        "The accepted one can hold the same change. “See the filing” links to it: look at it before you file this one again.",
      ],
      amended: [
        "Companies House rejected the revised filing, so the revision is not filed. The filing that Companies House accepted before still stands.",
      ],
      amendedSubject: "Companies House rejected your revised filing: {title}",
      reasons: "The reason Companies House gave",
      hidden: "[…] is a number that we leave out of emails. Choose “See the filing” to read the reason with the number.",
      correct: "Correct the filing",
    },
    "filing-no-answer": {
      subject: "Companies House has not answered about your filing: {title}",
      paragraphs: [
        "Companies House has not decided the filing in the 30 working days after you sent it.",
        "Look for it in the company’s filing history. If it is not there, contact Companies House before you file it again, and give the submission number below.",
        "Submit still asks Companies House for the decision, and emails you when there is one.",
      ],
      history: "See the company’s filing history",
      ask: "Contact Companies House",
    },
  },
  cy: {
    "title": "Ffeilio Tŷ’r Cwmnïau",
    "reference": "Rhif y cyflwyniad",
    "filing-waiting": {
      subject: "Nid yw Tŷ’r Cwmnïau wedi penderfynu ar eich ffeilio eto: {title}",
      paragraphs: [
        "Mae eich ffeilio gan Dŷ’r Cwmnïau ac nid yw wedi penderfynu eto. Gall wirio ffeilio â llaw, ar ddiwrnodau gwaith. Peidiwch â’i ffeilio eto.",
        "Mae Submit yn gofyn i Dŷ’r Cwmnïau bob 15 munud ar ddyddiau’r wythnos rhwng 07:00 a 18:45 UTC. Byddwn yn anfon y dderbynneb atoch drwy e-bost pan fydd Tŷ’r Cwmnïau yn derbyn y ffeilio, neu’r rheswm os bydd yn ei wrthod.",
      ],
      outcomeUnknownSubject: "Mae’n bosibl nad yw eich ffeilio wedi cyrraedd Tŷ’r Cwmnïau: {title}",
      outcomeUnknown: [
        "Anfonodd Submit eich ffeilio i Dŷ’r Cwmnïau ac ni chafodd ateb, felly mae’n bosibl nad yw wedi cyrraedd. Peidiwch â’i ffeilio eto ar hyn o bryd.",
        "Agorwch y ffeilio a phwyswch Gwirio nawr. Bydd Submit wedyn yn gofyn i Dŷ’r Cwmnïau a yw’r ffeilio ganddo, ac yn dweud wrthych os oes angen i chi ei ffeilio eto.",
      ],
    },
    "filing-refused": {
      subject: "Gwrthododd Tŷ’r Cwmnïau eich ffeilio: {title}",
      paragraphs: [
        "Gwrthododd Tŷ’r Cwmnïau y ffeilio, felly nid yw wedi’i ffeilio. Dewiswch “Gweld y ffeilio” yn gyntaf: mae’n dangos yr hyn y mae Tŷ’r Cwmnïau wedi’i dderbyn ers hynny, a beth i’w wneud nesaf.",
        "Os nad ydych wedi’i ffeilio eto ers hynny, cywirwch ef a’i ffeilio eto.",
      ],
      acceptedForThePeriod: [
        "Gwrthododd Tŷ’r Cwmnïau y ffeilio hwn, felly nid yw wedi’i ffeilio. Mae Tŷ’r Cwmnïau wedi derbyn yr un math o ffeilio ar gyfer y cwmni a’r cyfnod hwn, felly peidiwch â ffeilio’r un hwn eto.",
      ],
      acceptedSince: [
        "Gwrthododd Tŷ’r Cwmnïau y ffeilio hwn, felly nid yw wedi’i ffeilio. Mae Tŷ’r Cwmnïau wedi derbyn ffeilio arall o’r math hwn ar gyfer y cwmni ers hynny.",
        "Gall yr un a dderbyniwyd gynnwys yr un newid. Mae “Gweld y ffeilio” yn cynnwys dolen iddo: edrychwch arno cyn i chi ffeilio’r un hwn eto.",
      ],
      amended: [
        "Gwrthododd Tŷ’r Cwmnïau y ffeilio diwygiedig, felly nid yw’r diwygiad wedi’i ffeilio. Mae’r ffeilio a dderbyniodd Tŷ’r Cwmnïau o’r blaen yn dal i sefyll.",
      ],
      amendedSubject: "Gwrthododd Tŷ’r Cwmnïau eich ffeilio diwygiedig: {title}",
      reasons: "Y rheswm a roddodd Tŷ’r Cwmnïau",
      hidden: "Mae […] yn rhif nad ydym yn ei roi mewn e-byst. Dewiswch “Gweld y ffeilio” i ddarllen y rheswm gyda’r rhif.",
      correct: "Cywiro’r ffeilio",
    },
    "filing-no-answer": {
      subject: "Nid yw Tŷ’r Cwmnïau wedi ateb am eich ffeilio: {title}",
      paragraphs: [
        "Nid yw Tŷ’r Cwmnïau wedi penderfynu ar y ffeilio yn y 30 diwrnod gwaith ar ôl i chi ei anfon.",
        "Chwiliwch amdano yn hanes ffeilio’r cwmni. Os nad yw yno, cysylltwch â Thŷ’r Cwmnïau cyn i chi ei ffeilio eto, a rhowch rif y cyflwyniad isod.",
        "Mae Submit yn dal i ofyn i Dŷ’r Cwmnïau am y penderfyniad, a bydd yn anfon e-bost atoch pan fydd un.",
      ],
      history: "Gweld hanes ffeilio’r cwmni",
      ask: "Cysylltu â Thŷ’r Cwmnïau",
    },
  },
};

const SHARED_WORDS = {
  en: {
    company: "Company",
    periodEnd: "Period end",
    sent: "Sent",
    see: "See the filing",
  },
  cy: {
    company: "Cwmni",
    periodEnd: "Diwedd y cyfnod",
    sent: "Anfonwyd",
    see: "Gweld y ffeilio",
  },
};

function paragraphsOf(words, data) {
  if (data.amended && words.amended) return words.amended;
  if (data.acceptedForThePeriod && words.acceptedForThePeriod) return words.acceptedForThePeriod;
  if (data.acceptedSince && words.acceptedSince) return words.acceptedSince;
  if (data.outcomeUnknown && words.outcomeUnknown) return words.outcomeUnknown;
  return words.paragraphs;
}

function subjectOf(words, data) {
  if (data.amended && words.amendedSubject) return words.amendedSubject;
  if (data.outcomeUnknown && words.outcomeUnknownSubject) return words.outcomeUnknownSubject;
  return words.subject;
}

function actionsOf({ kind, data, words, shared, link }) {
  const hmrc = data.regulator === "hmrc";
  const status = {
    href: link(
      `companies-house/filings.html?${new URLSearchParams({ filing: data.reference, kind: hmrc ? "ct600" : data.filingKind, ...(data.clientId ? { clientId: data.clientId } : {}) })}`,
    ),
    text: shared.see,
  };
  if (kind === "filing-waiting") return [status];
  if (kind === "filing-refused") {
    const page = hmrc ? "fileCompanyTaxReturn.html" : companiesHouseFormPage(data.filingKind, data.activityId);
    const correct = { href: link(`companies-house/${page}`), text: words.correct };
    // The filing's page holds the reasons and says what to do next. A new filing is never the way to amend one, or to replace
    // one that has been accepted.
    return data.amended || data.acceptedForThePeriod || data.acceptedSince ? [status] : [status, correct];
  }
  if (hmrc) return [{ href: HMRC_HELPDESK, text: words.ask }, status];
  const history = data.companyNumber
    ? [{ href: link(`companies-house/company/${encodeURIComponent(data.companyNumber)}/filing-history`), text: words.history }]
    : [];
  return [...history, { href: COMPANIES_HOUSE_CONTACT, text: words.ask }, status];
}

/**
 * The parts of an email about a filing, for renderEmail.
 * @param {{kind: "filing-waiting"|"filing-refused"|"filing-no-answer", data: object, link: (path: string) => string, formatDate: (value: string) => string, formatDateTime: (value: string) => string}} input -
 *   link answers a page's address in the email's language
 * @returns {object}
 */
export function filingEmailModel({ kind, data, link, formatDate, formatDateTime }) {
  const language = data.language === "cy" ? "cy" : "en";
  const hmrc = data.regulator === "hmrc";
  const regulatorWords = (hmrc ? HMRC_WORDS : COMPANIES_HOUSE_WORDS)[language];
  const shared = SHARED_WORDS[language];
  const words = regulatorWords[kind];
  const title = (!hmrc && companiesHouseReceiptTitles(language)[data.filingKind]) || regulatorWords.title;
  const subject = subjectOf(words, data).replace("{title}", title);
  const [intro, ...rest] = paragraphsOf(words, data);
  const reasons = (data.reasons ?? []).map(({ code, text }) => (code ? `${code}: ${text}` : text));
  const hidden = reasons.some((reason) => reason.includes("[…]")) ? [words.hidden] : [];
  const company = [data.companyName, data.companyNumber].filter(Boolean).join(", ");
  return {
    subject,
    preheader: intro,
    heading: subject,
    intro,
    paragraphs: rest,
    section: reasons.length ? { heading: words.reasons, paragraphs: [...reasons, ...hidden] } : null,
    rows: [
      ...(company ? [{ label: shared.company, value: company }] : []),
      ...(data.periodEnd ? [{ label: shared.periodEnd, value: formatDate(data.periodEnd) }] : []),
      { label: shared.sent, value: formatDateTime(data.sentAt) },
      { label: regulatorWords.reference, value: data.reference },
    ],
    actions: actionsOf({ kind, data, words, shared, link }),
    language,
  };
}
