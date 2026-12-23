// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// What the /go/<video id> and /watch/<video id> pages share. Each is one page for every id, and holds a link for each
// video with the id in its data-<kind>-id attribute.

/** The video id that a path of the kind ("go" or "watch") names, or null. */
export function shortLinkIdOf(kind, pathname) {
  const match = /^\/([a-z]+)\/([a-z0-9][a-z0-9-]*)\/?$/.exec(pathname);
  return match && match[1] === kind ? match[2] : null;
}

/** The address of the page's own link for the id that the path names, or null when it lists none. */
export function shortLinkHrefOf(kind, doc, pathname) {
  const id = shortLinkIdOf(kind, pathname);
  if (!id) return null;
  const link = [...doc.querySelectorAll(`a[data-${kind}-id]`)].find((anchor) => anchor.dataset[`${kind}Id`] === id);
  return link ? link.href : null;
}
