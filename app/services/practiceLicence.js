// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// app/services/practiceLicence.js
//
// Whether a practice holds the licence that client-scoped requests need: an active, unexpired
// resident-tax-agent bundle (a subscription or a pass), or an unexpired complimentary
// resident-pro-comp pass. The diya-gl book retention rule keeps its own narrower predicate
// (diyaGlEntitlement.js).

const SUBSCRIBED_LICENCE_BUNDLE_ID = "resident-tax-agent";
const COMPLIMENTARY_LICENCE_BUNDLE_ID = "resident-pro-comp";

function isUnexpired(bundle) {
  return bundle.expiry ? Date.parse(bundle.expiry) > Date.now() : true;
}

// A resident-tax-agent bundle from a pass carries no Stripe subscription status; only a Stripe
// status other than "active" (past_due, canceled) stops it counting.
function subscriptionIsActive(bundle) {
  return bundle.subscriptionStatus === undefined || bundle.subscriptionStatus === null || bundle.subscriptionStatus === "active";
}

/**
 * @param {object[]} bundles - as returned by `getUserBundles`
 * @returns {boolean}
 */
export function holdsPracticeLicence(bundles) {
  return bundles.some((bundle) => {
    if (bundle.bundleId === SUBSCRIBED_LICENCE_BUNDLE_ID) return subscriptionIsActive(bundle) && isUnexpired(bundle);
    if (bundle.bundleId === COMPLIMENTARY_LICENCE_BUNDLE_ID) return isUnexpired(bundle);
    return false;
  });
}
