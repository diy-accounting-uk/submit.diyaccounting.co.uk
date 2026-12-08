// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/test-helpers/xmlDocument.js
// A parsed XML document for a test to assert on. Its window stays open for the life of the test
// process, which a test can afford; code that runs in a Lambda or a server reads a document with
// withXmlDocument, readXmlDocument or openXmlDocument from app/lib/xmlDom.js, which close it.

import { openXmlDocument } from "../lib/xmlDom.js";

/**
 * Parse an XML string into a Document, throwing XmlParseError if the XML is not well-formed.
 * @param {string} xml
 * @returns {Document}
 */
export function parseXmlDocument(xml) {
  return openXmlDocument(xml).document;
}
