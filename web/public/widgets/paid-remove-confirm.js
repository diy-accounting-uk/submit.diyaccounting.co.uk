// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/widgets/paid-remove-confirm.js
// The question before a paid bundle leaves the account. Removing a bundle does not reach Stripe, so a
// person whose payments go on reads that first.

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function element(tag, attributes, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/**
 * Asks in the bundle's row, and removes nothing until the person agrees.
 * @param {{removeButton: HTMLElement, name: string, onRemove: () => void}} question - name: the bundle's
 */
export function showPaidRemoveConfirm({ removeButton, name, onRemove }) {
  document.getElementById("paidRemoveConfirm")?.remove();
  const remove = element(
    "button",
    { "type": "button", "class": "btn btn-small btn-danger-outline", "aria-describedby": "paidRemoveText" },
    siteText("bundles.affiliate-withdraw-yes", "Yes, remove"),
  );
  const keep = element(
    "button",
    { type: "button", class: "btn btn-small btn-secondary" },
    siteText("bundles.affiliate-withdraw-keep", "Keep"),
  );
  const panel = element(
    "div",
    {
      "id": "paidRemoveConfirm",
      "class": "pass-delete-confirm",
      "role": "group",
      "aria-label": siteText("bundles.paid-remove-label", "Confirm removal of {name}", { name }),
    },
    element(
      "p",
      { id: "paidRemoveText", class: "pass-delete-confirm-text" },
      siteText(
        "bundles.paid-remove-confirm",
        "Remove {name} from your account? This does not cancel your subscription, and your payments go on. To stop them, choose Manage Subscription and cancel there.",
        { name },
      ),
    ),
    element("div", { class: "bundle-row-line" }, remove, keep),
  );
  remove.addEventListener("click", () => {
    panel.remove();
    onRemove();
  });
  keep.addEventListener("click", () => {
    panel.remove();
    removeButton.focus();
  });
  removeButton.closest(".bundle-row").append(panel);
  remove.focus();
}
