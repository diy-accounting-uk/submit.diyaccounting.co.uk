// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/post-login-redirect.js
// Pages store the address to return to after sign-in as location.pathname + location.search, a
// path from the site root. Only such a path is followed: a protocol-relative or absolute URL could
// send the signed-in user to another site. A browser reads a backslash as a slash and drops tabs and
// line breaks from an address, and a proxy may decode a slash, so a path with one of these is refused.
// So is a page under /auth/, however it is written: one of them signs the person out.

(function () {
  // The path as a server reads it: dot segments resolved and escapes decoded.
  function readPath(path) {
    const { pathname } = new URL(path, "https://this-site.invalid");
    try {
      return decodeURIComponent(pathname);
    } catch {
      return pathname;
    }
  }

  function postLoginRedirectTarget(stored) {
    if (typeof stored !== "string") return "/";
    // eslint-disable-next-line no-control-regex -- a browser drops these characters from an address
    if (!stored.startsWith("/") || /[\u0000-\u001f\u007f]/.test(stored)) return "/";
    const path = stored.split(/[?#]/)[0];
    if (path.startsWith("//") || /\\|%2f|%5c/i.test(path)) return "/";
    if (/^\/+(cy\/+)?auth(\/|$)/i.test(readPath(path))) return "/";
    return stored;
  }

  window.postLoginRedirectTarget = postLoginRedirectTarget;
})();
