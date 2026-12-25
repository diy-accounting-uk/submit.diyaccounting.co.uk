// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// tool-error-text.js -- what a tool that failed answers. A DIYA-GL book in a format later than the
// library reads gets words of its own: the library's tell the person to reload a page, and a chat has none. So does a
// change after which the saved book would not open: the library's name edits that the connector has no tool for.

import { LaterFormatError } from "@diy-accounting-uk/diya-gl/dist/app/lib/app-resources.js";
import { BookWouldNotOpenError } from "@diy-accounting-uk/diya-gl/dist/app/lib/book-opens.js";

import { diyaGlBaseUrl } from "./accounts-tools.js";

const laterFormatRefusal = ({ format }) =>
  `This DIYA-GL book is in the format ${format}, from a newer version of DIYA-GL than this connector reads. Nothing was changed. ` +
  `The person can open the DIYA-GL book at ${diyaGlBaseUrl()} and work on it there. If the connector runs on the person's own computer, ` +
  "they can update it, start it again and ask again.";

const wouldNotOpenRefusal = ({ inPlainWords }) =>
  `Refused, because the saved DIYA-GL book would not open again. ${inPlainWords} Nothing was saved, and the DIYA-GL book is as it ` +
  `was. For a step that no tool here does, the person can open the DIYA-GL book at ${diyaGlBaseUrl()} and work on it there.`;

/**
 * @param {*} err - what the tool's handler threw
 * @returns {string}
 */
export function toolErrorText(err) {
  if (err instanceof LaterFormatError) return laterFormatRefusal(err);
  if (err instanceof BookWouldNotOpenError) return wouldNotOpenRefusal(err);
  return err?.message ?? String(err);
}
