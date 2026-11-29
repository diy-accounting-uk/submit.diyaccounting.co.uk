// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

(async function () {
  const url = "/api/v1/hmrc/vat/obligation";
  try {
    // HMRC obligation endpoint uses custom authorizer with Cognito access token in X-Authorization
    const headers = {};
    try {
      const accessToken = localStorage.getItem("cognitoAccessToken");
      if (accessToken) headers["X-Authorization"] = `Bearer ${accessToken}`;
      // The authorizer's answer is cached by the access token, so the ID token (the email) goes with it.
      const idToken = localStorage.getItem("cognitoIdToken");
      if (idToken) headers["X-Id-Token"] = idToken;
    } catch (err) {
      console.warn("Failed to retrieve cognitoAccessToken from localStorage for HEAD request to", url, ":", err.message);
    }
    const response = await fetch(url, { method: "HEAD", headers });
    console.log(`HEAD ${url} -> ${response.status} ${response.statusText}`);
  } catch (err) {
    console.error(`Error performing HEAD ${url}:`, err);
  }
})();
