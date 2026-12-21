// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The /go/<video id> page: every short link is served this one page, which finds the link of the
// id among its own and sends the reader on. Without the script, or for an id it does not list, the
// page shows the links to choose from.

/** The video id that a /go/ path names, or null. */
export function goIdOf(pathname) {
  const match = /^\/go\/([a-z0-9][a-z0-9-]*)\/?$/.exec(pathname);
  return match ? match[1] : null;
}

/** The address the page sends the reader to, or null when it lists no link for the id. */
export function goTargetOf(doc, pathname) {
  const id = goIdOf(pathname);
  if (!id) return null;
  const link = [...doc.querySelectorAll("a[data-go-id]")].find((anchor) => anchor.dataset.goId === id);
  return link ? link.href : null;
}

if (typeof document !== "undefined" && typeof window !== "undefined" && document.getElementById("goLinks")) {
  const target = goTargetOf(document, window.location.pathname);
  if (target) {
    window.location.replace(target);
  } else if (goIdOf(window.location.pathname)) {
    const status = document.getElementById("goStatus");
    if (status)
      status.textContent = "This link names no video we know. Choose the video you watched to open the page where you do the task.";
  }
}
