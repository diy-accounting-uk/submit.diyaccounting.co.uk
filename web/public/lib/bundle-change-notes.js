// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/bundle-change-notes.js
// What a person who pays for a bundle reads before they change to one that includes it. The Bundles
// page's card and the dialog that offers Resident Pro at a save say the same sentences.

import { includedBundleIds } from "./services/catalogue-aggregates.js";

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

/**
 * The sentences, or none for a person who pays for no included bundle. Stripe changes the first
 * subscription, and any other one ends. Stripe alone knows the figures, and shows them before the payment.
 * @param {{catalogue: object, bundles: object[], bundleId: string, dateText: (date: string) => string}} change -
 *   bundles: the bundles that the person holds; bundleId: the one to change to
 * @returns {string[]}
 */
export function bundleChangeNotes({ catalogue, bundles, bundleId, dateText }) {
  const nameOf = (id) => catalogue.bundles.find((bundle) => bundle.id === id)?.name || id;
  const paidFor = includedBundleIds(catalogue, bundleId)
    .map((id) => bundles.find((held) => held.bundleId === id && held.allocated && held.stripeSubscriptionId))
    .filter(Boolean);
  if (paidFor.length === 0) return [];
  const [changed, ...others] = paidFor;
  const values = { held: nameOf(changed.bundleId), name: nameOf(bundleId) };
  return [
    siteText(
      "bundles.change-ends",
      "{name} includes {held}. When your payment for {name} goes through, {held} ends, and its unused part is credited towards {name}.",
      values,
    ),
    ...others.map((held) =>
      siteText("bundles.change-ends-too", "{held} ends too. Its unused part comes off your next payment for {name}.", {
        held: nameOf(held.bundleId),
        name: values.name,
      }),
    ),
    ...(changed.cancelAtPeriodEnd && changed.currentPeriodEnd
      ? [
          siteText(
            "bundles.change-set-to-end",
            "{held} is set to end on {date}. This change renews your subscription: {name} goes on until you cancel it.",
            { ...values, date: dateText(changed.currentPeriodEnd) },
          ),
        ]
      : []),
    siteText("bundles.change-stripe-shows", "Before you pay, Stripe shows you the credit and what you are charged now."),
    siteText("bundles.change-failed", "If the payment does not go through, your bundles stay as they are."),
  ];
}
