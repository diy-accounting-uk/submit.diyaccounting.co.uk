// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The page's distance from the site root, read from this script's own src ("" on /index.html, "../" on /cy/index.html).
const SITE_ROOT_PREFIX = (document.currentScript?.getAttribute("src") || "").replace(/index\.page\.js$/, "");

// In-memory user bundles state (list of bundleId strings)
let __userBundles = [];
let __syntheticBundleIds = new Set();
let __tokensRemaining = 0;
let __hasTokenBundles = false;
let __unlimitedTokenBundleIds = new Set();
// Set when the last read of the account's bundles failed, so the list says it may be short.
let __bundlesReadFailed = false;
let __fetchBundlesController = null;

async function initializeBundles() {
  const idToken = localStorage.getItem("cognitoIdToken");
  const userInfo = localStorage.getItem("userInfo");
  if (idToken && userInfo) {
    console.log("User is authenticated");

    // Abort previous fetch if any
    if (__fetchBundlesController) {
      __fetchBundlesController.abort();
    }
    __fetchBundlesController = new AbortController();
    const signal = __fetchBundlesController.signal;

    // Fetch user bundles from endpoint (single source of truth)
    __bundlesReadFailed = false;
    try {
      const rc = window.requestCache;
      let bundlesData;
      if (rc && typeof rc.getJSON === "function") {
        bundlesData = await rc.getJSON("/api/v1/bundle", {
          ttlMs: 5000,
          init: { headers: { Authorization: `Bearer ${idToken}` }, signal },
        });
      } else {
        const response = await window.fetchWithIdToken("/api/v1/bundle", { signal });
        if (response.ok) {
          bundlesData = await response.json();
        }
      }

      if (bundlesData && bundlesData.bundles && Array.isArray(bundlesData.bundles)) {
        const viewerSettings = await import("/lib/services/viewer-settings.js");
        const operatorFeaturesOn = viewerSettings.isOperatorFeaturesOn();
        const allocated = bundlesData.bundles.filter((b) => b.allocated && (operatorFeaturesOn || b.bundleId !== "operator"));
        __userBundles = allocated.map((b) => b.bundleId);
        __syntheticBundleIds = new Set(allocated.filter((b) => b.qualifiers?.synthetic === true).map((b) => b.bundleId));
        // Set sessionStorage for synthetic mode based on bundle qualifiers (single source of truth)
        if (__syntheticBundleIds.size > 0) {
          sessionStorage.setItem("hmrcAccount", "synthetic");
        } else {
          sessionStorage.removeItem("hmrcAccount");
        }
        __tokensRemaining = typeof bundlesData.tokensRemaining === "number" ? bundlesData.tokensRemaining : 0;
        __hasTokenBundles = bundlesData.bundles.some((b) => b.allocated && b.tokensGranted !== undefined);
        __unlimitedTokenBundleIds = new Set(
          bundlesData.bundles.filter((b) => b.allocated && b.tokensGranted === "unlimited").map((b) => b.bundleId),
        );
      } else {
        __userBundles = [];
        __syntheticBundleIds = new Set();
        __tokensRemaining = 0;
        __hasTokenBundles = false;
        __unlimitedTokenBundleIds = new Set();
      }
    } catch (err) {
      if (err.name === "AbortError") {
        console.log("Fetch user bundles aborted");
        return;
      }
      console.warn("Failed to fetch bundles:", err);
      __userBundles = [];
      __bundlesReadFailed = true;
    } finally {
      if (__fetchBundlesController?.signal === signal) {
        __fetchBundlesController = null;
      }
    }
    renderDynamicActivities();
  } else {
    console.log("User is not authenticated");
    __userBundles = [];
    renderDynamicActivities();
  }
}

// Activities rendering based on bundles
function parseUserBundles() {
  // Return in-memory state; do not use localStorage for bundles
  return Array.isArray(__userBundles) ? __userBundles : [];
}

// function hasBundle(bundles, id) {
//  return (bundles || []).some((b) => typeof b === "string" && b === id);
// }

// Parse bundle expiry date from bundle string or object
function parseBundleExpiry(bundleEntry) {
  if (!bundleEntry) return null;
  if (typeof bundleEntry === "object") return bundleEntry.expiry || null;
  if (typeof bundleEntry !== "string") return null;

  const parts = bundleEntry.split("|");
  if (parts.length < 2) return null;
  const expiryMatch = parts[1].match(/EXPIRY=(.+)/);
  if (expiryMatch && expiryMatch[1]) {
    return expiryMatch[1]; // ISO date string like "2025-12-31" or full ISO timestamp
  }
  return null;
}

// Check if a bundle is expired
function isBundleExpired(bundleEntry) {
  const expiryStr = parseBundleExpiry(bundleEntry);
  if (!expiryStr) return false; // No expiry means not expired
  const expiryDate = new Date(expiryStr);
  if (isNaN(expiryDate.getTime())) return false; // Invalid date
  return expiryDate < new Date(); // Expired if expiry date is in the past
}

// Get user's active bundles (automatic + granted non-expired)
// Automatic bundles are only granted to authenticated users
function getActiveBundles(catalog, userBundles) {
  const active = new Set();
  const isLoggedIn = !!localStorage.getItem("cognitoIdToken");

  // Add automatic bundles for authenticated users
  if (catalog.bundles && isLoggedIn) {
    for (const bundle of catalog.bundles) {
      if (bundle.allocation === "automatic") {
        active.add(bundle.id);
      }
    }
  }

  // Add granted non-expired bundles
  for (const bundleEntry of userBundles) {
    if (!isBundleExpired(bundleEntry)) {
      const bundleId = typeof bundleEntry === "string" ? bundleEntry.split("|")[0] : bundleEntry.bundleId;
      active.add(bundleId);
    }
  }

  return Array.from(active);
}

// Get user's expired bundles
function getExpiredBundles(userBundles) {
  const expired = new Set();
  for (const bundleEntry of userBundles) {
    if (isBundleExpired(bundleEntry)) {
      const bundleId = typeof bundleEntry === "string" ? bundleEntry.split("|")[0] : bundleEntry.bundleId;
      expired.add(bundleId);
    }
  }
  return Array.from(expired);
}

// Check if user has access to an activity
function canAccessActivity(activity, activeBundles) {
  if (!activity.bundles || !Array.isArray(activity.bundles)) return false;
  return activity.bundles.some((bundleId) => activeBundles.includes(bundleId));
}

// function renderActivitiesByBundle() {
//   const container = document.getElementById("activitiesByBundle");
//   if (!container) return;
//
//   // Keep the bundle summary section for now, but we could make this dynamic too
//   const bundles = parseUserBundles();
//   const sections = [];
//
//   // Default bundle always available
//   sections.push(`
//     <section style="margin-bottom:1em;">
//       <h3 style="margin:0 0 .5em 0;">Default bundle</h3>
//       <ul>
//         <li>VAT Obligations (Production) – available</li>
//         <li>View receipts – available</li>
//       </ul>
//     </section>
//   `);
//
//   if (hasBundle(bundles, "test") || hasBundle(bundles, "test")) {
//     sections.push(`
//       <section style="margin-bottom:1em;">
//         <h3 style="margin:0 0 .5em 0;">Test API bundle</h3>
//         <ul>
//           <li>Submit VAT (Synthetic API) – available</li>
//           <li>VAT Obligations (Synthetic API) – available</li>
//         </ul>
//       </section>
//     `);
//   }
//
//   container.innerHTML = sections.join("");
//   container.style.display = "block"; // Make sure it's visible
// }

// Generate dynamic activity buttons based on display rules from catalogue
// Display rules:
//   - "never": don't show the button
//   - "on-entitlement": show only if user has an active bundle (default)
//   - "always-with-upsell": always show; if not entitled, show as call-to-action linking to bundles page
//   - "always": always show the button regardless of entitlement
function messageParagraph(className, text) {
  const paragraph = document.createElement("p");
  paragraph.className = className;
  paragraph.textContent = text;
  return paragraph;
}

// A site path in the chrome's language: its Welsh copy when the chrome is Welsh and the page has one.
function inChromeLanguage(path) {
  const welshChrome = window.siteLanguage && window.siteLanguage.chrome() === "cy";
  return welshChrome && (window.WELSH_COPIES || []).includes(path) ? `cy/${path}` : path;
}

// One activity row: a button (disabled, or going to href when clicked) and an optional note beneath it.
function activityItem({ buttonClass, label, href, disabled, note, noteClass }) {
  const item = document.createElement("div");
  item.className = "activity-item";
  const button = document.createElement("button");
  button.type = "button";
  button.className = buttonClass;
  button.textContent = label;
  if (disabled) {
    button.disabled = true;
  } else {
    button.addEventListener("click", () => {
      window.location.href = /^(\/|[a-z]+:)/.test(href) ? href : SITE_ROOT_PREFIX + inChromeLanguage(href);
    });
  }
  item.append(button);
  if (note) {
    const noteElement = document.createElement("p");
    noteElement.className = noteClass;
    noteElement.textContent = note;
    item.append(noteElement);
  }
  return item;
}

// The status box says what the catalogue lists for this environment.
function renderFeatureStatus(catalog, environmentName, viewer) {
  const list = document.getElementById("featureStatusList");
  const { groups } = window.featureStatusSummary(catalog, environmentName, viewer, window.pageLanguage());
  if (list) window.renderFeatureStatusList(list, groups);
}

// "Resident VAT, Resident Ltd or Resident Pro"
function namesWithOr(names) {
  if (names.length < 2) return names.join("");
  return `${names.slice(0, -1).join(", ")} ${window.pageText("or", "or")} ${names.at(-1)}`;
}

async function renderDynamicActivities() {
  const dynamicContainer = document.getElementById("dynamicActivities");
  if (!dynamicContainer) return;

  try {
    // Fetch catalog
    const catalogService = await import("/lib/services/catalog-service.js");
    let text;
    try {
      text = await catalogService.fetchCatalogText();
    } catch {
      dynamicContainer.replaceChildren(
        messageParagraph(
          "activity-message activity-message--error",
          window.pageText("unavailable", "Unable to load activities. Please try again later."),
        ),
      );
      return;
    }
    const catalog = window.TOML ? catalogService.parseCatalogueText(text) : JSON.parse(text);
    const userBundles = parseUserBundles();
    const activeBundles = getActiveBundles(catalog, userBundles);
    const expiredBundles = getExpiredBundles(userBundles);
    const currentEnvironmentName = await catalogService.fetchCurrentEnvironmentName();
    const viewerSettings = await import("/lib/services/viewer-settings.js");
    const viewer = await viewerSettings.fetchViewer();
    renderFeatureStatus(catalog, currentEnvironmentName, viewer);
    const language = window.pageLanguage();

    // The bundles this person can get on the bundles page, by the names that page gives them.
    const offeredBundles = (catalog.bundles || []).filter(
      (bundle) => !bundle.hidden && window.isBundleShown(bundle, currentEnvironmentName, viewer),
    );

    let needsLogin = false;
    const activitiesByArea = new Map();
    const addActivity = (activity, element) => {
      const area = window.activityArea(activity);
      if (!activitiesByArea.has(area)) activitiesByArea.set(area, []);
      activitiesByArea.get(area).push(element);
    };

    for (const activity of catalog.activities || []) {
      if (!activity.bundles || !Array.isArray(activity.bundles)) continue;

      // Skip activities the catalogue does not show this person in the current environment
      if (!window.isActivityShown(activity, currentEnvironmentName, viewer)) continue;

      const displayRule = activity.display || "on-entitlement";

      // Skip activities with display="never"
      if (displayRule === "never") continue;

      const hasNonExpiredAccess = activity.bundles.some((bundleId) => activeBundles.includes(bundleId));
      const hasExpiredAccess = activity.bundles.some((bundleId) => expiredBundles.includes(bundleId));

      // An activity with no page has no button
      const path = window.activityPagePath(activity);
      if (!path) continue;

      if (hasNonExpiredAccess || displayRule === "always") {
        // User has access OR display="always" - show active button
        const tokenCost = activity.tokenCost || 0;
        const isMetered = activity.metered === true;
        const tokenLabel = isMetered && tokenCost > 0 ? window.tokenCostLabel(activity, language) : "";
        const name = window.activityName(activity, language);
        const feeLabel = window.filingFeeLabel(activity, language);
        const insufficientText = window.pageText("insufficient", "Insufficient tokens");

        // An unlimited-grant bundle (the resident-tax-agent practice licence) covering this
        // activity is exempt from the token count - never insufficient, never blocked.
        const hasUnlimitedAccess = activity.bundles.some((bundleId) => __unlimitedTokenBundleIds.has(bundleId));

        // Check if user has insufficient tokens for metered activities
        const insufficientTokens = isMetered && __hasTokenBundles && !hasUnlimitedAccess && tokenCost > 0 && __tokensRemaining < tokenCost;
        const noTokensForMetered = isMetered && __hasTokenBundles && !hasUnlimitedAccess && tokenCost === 0 && __tokensRemaining === 0;

        if (insufficientTokens) {
          addActivity(
            activity,
            activityItem({
              buttonClass: "btn",
              disabled: true,
              label: `${insufficientText} \u2014 ${name}`,
              note: insufficientText,
              noteClass: "activity-note activity-note--warn",
            }),
          );
        } else if (noTokensForMetered) {
          addActivity(
            activity,
            activityItem({
              buttonClass: "btn",
              disabled: true,
              label: `${window.pageText("no-tokens", "No tokens")} \u2014 ${name}`,
              note: window.pageText("no-tokens-available", "No tokens available"),
              noteClass: "activity-note activity-note--warn",
            }),
          );
        } else {
          addActivity(
            activity,
            activityItem({ buttonClass: "btn activity-secondary", href: path, label: `${name}${tokenLabel}${feeLabel}` }),
          );
        }
      } else if (hasExpiredAccess) {
        // User had access but it expired - show disabled button
        addActivity(
          activity,
          activityItem({
            buttonClass: "btn",
            disabled: true,
            label: `${window.pageText("expired", "Expired")} \u2014 ${window.activityName(activity, language)}`,
          }),
        );
      } else if (displayRule === "always-with-upsell") {
        // User doesn't have access - show activity with upsell annotation
        const isLoggedIn = !!localStorage.getItem("cognitoIdToken");
        const requiredBundleNames = namesWithOr(
          offeredBundles
            .filter((bundle) => activity.bundles.includes(bundle.id))
            .map((bundle) => (language === "cy" && bundle.nameCy) || bundle.name),
        );

        if (isLoggedIn) {
          // Logged in but missing bundle - link to bundles page
          addActivity(
            activity,
            activityItem({
              buttonClass: "btn activity-secondary",
              href: "bundles.html",
              label: `${window.activityName(activity, language)}${window.filingFeeLabel(activity, language)}`,
              note: `${window.pageText("requires", "Requires")}: ${requiredBundleNames}`,
              noteClass: "activity-note",
            }),
          );
        } else {
          // Not logged in - prompt to log in, once above the list
          needsLogin = true;
          addActivity(
            activity,
            activityItem({
              buttonClass: "btn activity-secondary",
              href: window.signInHref("/auth/login.html", `/${path}`),
              label: `${window.activityName(activity, language)}${window.filingFeeLabel(activity, language)}`,
            }),
          );
        }
      }
      // For displayRule === "on-entitlement" with no access, don't show anything
    }

    // If no activities to show, display message
    if (activitiesByArea.size === 0) {
      dynamicContainer.replaceChildren(
        messageParagraph(
          "activity-message",
          window.pageText("none", "No activities available. Request additional bundles to access more features."),
        ),
      );
      return;
    }

    const areaOrder = ["VAT", "Income Tax", "Corporation Tax", "Companies House", "Passes", "More"];
    const sections = areaOrder
      .filter((area) => activitiesByArea.has(area))
      .map((area) => {
        const section = document.createElement("section");
        section.className = "activity-group";
        const areaTitle = window.areaName(area, language);
        section.setAttribute("aria-label", areaTitle);
        const heading = document.createElement("h2");
        heading.textContent = areaTitle;
        section.append(heading, ...activitiesByArea.get(area));
        return section;
      });
    const loginNote = needsLogin
      ? [messageParagraph("activity-message", window.pageText("login-note", "These activities need an account and a bundle."))]
      : [];
    const readNote = __bundlesReadFailed
      ? [
          messageParagraph(
            "activity-message activity-message--error",
            window.pageText(
              "bundles-unread",
              "Your bundles could not be read, so this list may leave out activities you hold. Reload the page to try again.",
            ),
          ),
        ]
      : [];
    dynamicContainer.replaceChildren(...readNote, ...loginNote, ...sections);
    dynamicContainer.querySelector(".activity-secondary")?.classList.remove("activity-secondary");
  } catch (error) {
    console.error("Error loading activities:", error);
    dynamicContainer.replaceChildren(
      messageParagraph(
        "activity-message activity-message--error",
        window.pageText("error", "Error loading activities. Please refresh the page."),
      ),
    );
  } finally {
    dynamicContainer.classList.remove("reserve-viewport-height");
  }
}

sessionStorage.removeItem("currentActivity");
console.log("Current activity cleared");

// Feedback engagement banner logic
async function initFeedbackEngagementBanner() {
  const banner = document.getElementById("feedbackEngagementBanner");
  if (!banner) return;

  const isLoggedIn = !!localStorage.getItem("cognitoIdToken");
  const alreadyRegistered = localStorage.getItem("feedbackEngagementRegistered") === "true";

  if (!isLoggedIn || alreadyRegistered) return;

  const feature = window.featureFlags ? await window.featureFlags.getFeature("feedback-engagement") : null;
  if (!feature || !feature.enabled || !feature.message) {
    banner.hidden = true;
    return;
  }
  document.getElementById("feedbackEngagementMessage").textContent = feature.message;

  banner.hidden = false;
  banner.style.visibility = "visible";

  const joinBtn = document.getElementById("feedbackEngagementBtn");
  const dismissBtn = document.getElementById("feedbackDismissBtn");

  if (joinBtn) {
    joinBtn.addEventListener("click", async function () {
      joinBtn.disabled = true;
      joinBtn.textContent = window.pageText("sending", "Sending...");
      try {
        const response = await window.fetchWithIdToken("/api/v1/interest", { method: "POST" });
        if (response.ok) {
          joinBtn.textContent = window.pageText("thanks", "Thanks! We'll be in touch soon.");
          joinBtn.classList.add("btn-ok");
          localStorage.setItem("feedbackEngagementRegistered", "true");
        } else {
          joinBtn.textContent = window.pageText("retry", "Try again");
          joinBtn.disabled = false;
        }
      } catch (err) {
        console.error("Feedback engagement failed:", err);
        joinBtn.textContent = window.pageText("retry", "Try again");
        joinBtn.disabled = false;
      }
    });
  }

  if (dismissBtn) {
    dismissBtn.addEventListener("click", function () {
      banner.hidden = true;
    });
  }
}

// Initialize page - wait for submit.js module to be ready
function initPage() {
  checkAuthStatus();
  initializeBundles();
  initFeedbackEngagementBanner();
}

if (window.__submitReady__) {
  initPage();
} else {
  document.addEventListener("submit-ready", initPage, { once: true });
}
