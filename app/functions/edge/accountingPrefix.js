// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// CloudFront Function (cloudfront-js-2.0), viewer request, /accounting/* behaviour only.
// The origin is the DIYA-GL site, which holds its pages at its root.

// eslint-disable-next-line no-unused-vars
function handler(event) {
  const request = event.request;
  request.uri = request.uri.replace(/^\/accounting(?=\/)/, "");
  return request;
}
