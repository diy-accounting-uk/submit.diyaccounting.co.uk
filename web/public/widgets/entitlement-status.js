// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// Entitlement Status Widget
// Shows the current page's activity entitlement status in the header

(function () {
  "use strict";

  // page-chrome.js gives the text in the chosen language; without it the English stands.
  function siteText(id, english, values) {
    if (window.siteText) return window.siteText(id, english, values);
    return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
  }

  // Cache for catalog and bundles to avoid multiple API calls on same page
  let catalogCache = null;
  let bundlesCache = null;
  const fetchPromises = { catalog: null, bundles: null };

  /**
   * Fetch catalog with caching
   * @returns {Promise<Object>} The catalog object
   */
  async function fetchCatalog() {
    if (catalogCache) {
      return catalogCache;
    }

    if (fetchPromises.catalog) {
      return fetchPromises.catalog;
    }

    fetchPromises.catalog = (async () => {
      try {
        {
          const text = await (await import("/lib/services/catalog-service.js")).fetchCatalogText();
          try {
            if (window.TOML) {
              catalogCache = (await import("/lib/services/catalog-service.js")).parseCatalogueText(text);
            } else {
              try {
                catalogCache = JSON.parse(text);
              } catch (jsonErr) {
                console.warn("Failed to parse catalog as JSON, and TOML parser is not available.");
                throw jsonErr;
              }
            }
          } catch (e) {
            console.warn("Failed to parse catalog:", e);
            catalogCache = null;
          }
          return catalogCache;
        }
      } catch (err) {
        console.warn("Failed to fetch catalog for entitlement status:", err);
      }
      return null;
    })();

    return fetchPromises.catalog;
  }

  /**
   * Fetch user bundles with caching
   * @returns {Promise<Array<string>>} Array of bundle IDs the user has access to
   */
  async function fetchUserBundles() {
    if (bundlesCache) {
      return bundlesCache;
    }

    if (fetchPromises.bundles) {
      return fetchPromises.bundles;
    }

    const idToken = localStorage.getItem("cognitoIdToken");
    if (!idToken) {
      bundlesCache = [];
      return bundlesCache;
    }

    fetchPromises.bundles = (async () => {
      try {
        const rc = window.requestCache;
        let data;
        if (rc && typeof rc.getJSON === "function") {
          data = await rc.getJSON("/api/v1/bundle", {
            ttlMs: 5000,
            init: { headers: { Authorization: `Bearer ${idToken}` } },
          });
        } else {
          const response = await window.fetchWithIdToken("/api/v1/bundle", {});
          if (response.ok) {
            data = await response.json();
          }
        }

        if (data && data.bundles && Array.isArray(data.bundles)) {
          if (data.bundles.some((b) => b.bundleId === "operator" && b.allocated)) {
            try {
              localStorage.setItem("visitorKind.operator", "1");
            } catch {
              // localStorage unavailable: the session stays classified as human
            }
            // The rest of this page's GA4 events carry the operator kind, so the session that
            // signed in is flagged as well as the pages after it.
            if (typeof window.gtag === "function") {
              window.gtag("set", "user_properties", { visitor_kind: "operator" });
            }
          }
          const viewerSettings = await import("/lib/services/viewer-settings.js");
          const operatorFeaturesOn = viewerSettings.isOperatorFeaturesOn();
          bundlesCache = data.bundles
            .filter((b) => b.allocated && (operatorFeaturesOn || b.bundleId !== "operator"))
            .map((b) => (typeof b === "string" ? b : b.bundleId));
          return bundlesCache;
        }
      } catch (err) {
        // Not kept: the next call reads again, so one failed read does not stand for the page.
        console.warn("Failed to fetch bundles for entitlement status:", err);
        fetchPromises.bundles = null;
        return [];
      }
      bundlesCache = [];
      return bundlesCache;
    })();

    return fetchPromises.bundles;
  }

  /**
   * Get automatic bundles from catalog (always available)
   * @param {Object} catalog - The catalog object
   * @returns {Array<string>} Array of automatic bundle IDs
   */
  function getAutomaticBundles(catalog) {
    if (!catalog?.bundles) return [];
    return catalog.bundles.filter((bundle) => bundle.allocation === "automatic").map((bundle) => bundle.id);
  }

  /**
   * Check if a path matches using regex
   * @param {string} pattern - Regex pattern
   * @param {string} normalizedPath - Normalized path to check
   * @returns {boolean} True if matches
   */
  function matchesRegexPattern(pattern, normalizedPath) {
    try {
      const regex = new RegExp(pattern);
      return regex.test(normalizedPath) || regex.test("/" + normalizedPath);
    } catch (err) {
      console.warn("Invalid regex pattern in catalog:", pattern, err);
      return false;
    }
  }

  /**
   * Check if a path matches using simple string comparison
   * @param {string} path - Path pattern
   * @param {string} normalizedPath - Normalized path to check
   * @returns {boolean} True if matches
   */
  function matchesSimplePath(path, normalizedPath) {
    const normalizedActivityPath = path.replace(/^\//, "");
    return normalizedPath === normalizedActivityPath || normalizedPath.endsWith("/" + normalizedActivityPath);
  }

  /**
   * Find activity that matches the current page path
   * @param {Object} catalog - The catalog object
   * @param {string} currentPath - Current page path
   * @returns {Object|null} Matching activity or null
   */
  function findMatchingActivity(catalog, currentPath) {
    if (!catalog?.activities) return null;

    // Normalize path - remove leading slash and query parameters
    const normalizedPath = currentPath.replace(/^\//, "").split("?")[0];

    for (const activity of catalog.activities) {
      // Check both 'path' and 'paths' properties
      const paths = activity.paths || (activity.path ? [activity.path] : []);

      for (const path of paths) {
        const isMatch = path.startsWith("^") ? matchesRegexPattern(path, normalizedPath) : matchesSimplePath(path, normalizedPath);

        if (isMatch) {
          return activity;
        }
      }
    }

    return null;
  }

  /**
   * Get activity names from bundles
   * @param {Object} catalog - The catalog object
   * @param {Array<string>} bundleIds - Array of bundle IDs
   * @returns {Array<string>} Array of bundle names
   */
  // The Welsh names of the catalogue's bundles, read only on a Welsh page. The Resident product
  // names stay as they are, as the Welsh bundles page and its descriptions keep them, so they have
  // no entry here and read the catalogue's name.
  const WELSH_BUNDLE_NAMES = {
    "default": () => siteText("chrome.bundle-default", "Default"),
    "day-guest": () => siteText("chrome.bundle-day-guest", "Day pass"),
    "week-guest": () => siteText("chrome.bundle-week-guest", "Week pass"),
    "invited-guest": () => siteText("chrome.bundle-invited-guest", "Invited Guest"),
    "resident-guest": () => siteText("chrome.bundle-resident-guest", "Resident Guest"),
    "resident-pro-comp": () => siteText("chrome.bundle-resident-pro-comp", "Resident Tax Agent (Complimentary)"),
    "resident-vat-comp": () => siteText("chrome.bundle-resident-vat-comp", "Resident VAT (Complimentary)"),
    "resident-ltd-comp": () => siteText("chrome.bundle-resident-ltd-comp", "Resident Ltd (Complimentary)"),
    "resident-se-comp": () => siteText("chrome.bundle-resident-se-comp", "Resident SE (Complimentary)"),
    "operator": () => siteText("chrome.bundle-operator", "Operator"),
  };

  function bundleDisplayName(bundle) {
    const welshName = window.siteLanguage?.chrome() === "cy" ? WELSH_BUNDLE_NAMES[bundle.id] : undefined;
    return welshName ? welshName() : bundle.name || bundle.id;
  }

  function getBundleNames(catalog, bundleIds) {
    if (!catalog?.bundles || !bundleIds?.length) return [];
    const bundleMap = new Map(catalog.bundles.map((b) => [b.id, bundleDisplayName(b)]));
    return bundleIds.map((id) => bundleMap.get(id) || id);
  }

  // The header status of a page whose activity needs one of these bundles and the person holds none.
  function requiresStatus(catalog, requiredBundles) {
    const bundleNames = getBundleNames(catalog, requiredBundles);
    const activityList = bundleNames.length > 0 ? bundleNames.join(", ") : requiredBundles.join(", ");
    return {
      text: siteText("chrome.activity-requires", "Activity: requires {activities}", { activities: activityList }),
      style: "requires",
    };
  }

  /**
   * Determine entitlement status for current page
   * @returns {Promise<Object>} Status object with text and style
   */
  async function determineEntitlementStatus() {
    const currentPath = window.location.pathname;

    // Fetch catalog and user bundles in parallel
    const [catalog, userBundles] = await Promise.all([fetchCatalog(), fetchUserBundles()]);

    if (!catalog) {
      return { text: siteText("chrome.activity-unrestricted", "Activity: unrestricted"), style: "unrestricted" };
    }

    // Find matching activity
    const matchingActivity = findMatchingActivity(catalog, currentPath);

    // If no matching activity, page is unrestricted (doesn't require any bundle)
    if (!matchingActivity) {
      return { text: siteText("chrome.activity-unrestricted", "Activity: unrestricted"), style: "unrestricted" };
    }

    // Get all bundles user has access to (automatic + granted)
    const automaticBundles = getAutomaticBundles(catalog);
    const allUserBundles = [...new Set([...automaticBundles, ...userBundles])];

    // Check if user has any required bundle
    const requiredBundles = matchingActivity.bundles || [];
    const hasAccess = requiredBundles.some((bundleId) => allUserBundles.includes(bundleId));

    if (hasAccess) {
      return { text: siteText("chrome.activity-granted", "Activity: access granted"), style: "granted" };
    }

    // User doesn't have access - show which activities are required
    return requiresStatus(catalog, requiredBundles);
  }

  /**
   * Whether the signed-in person holds a bundle this page's activity needs, read fresh so a pass
   * bought in another tab counts.
   * @returns {Promise<boolean|null>} True or false, or null when the bundle read failed
   */
  async function activityBundleHeld() {
    const catalog = await fetchCatalog();
    const activity = catalog ? findMatchingActivity(catalog, window.location.pathname) : null;
    if (!activity) return true;
    const required = activity.bundles || [];
    if (required.some((bundleId) => getAutomaticBundles(catalog).includes(bundleId))) return true;
    try {
      const response = await window.fetchWithIdToken("/api/v1/bundle", {});
      if (!response.ok) return null;
      const data = await response.json();
      const held = (data?.bundles || []).filter((bundle) => bundle.allocated).map((bundle) => bundle.bundleId);
      return required.some((bundleId) => held.includes(bundleId));
    } catch (err) {
      console.warn("Failed to read bundles for the entitlement check:", err);
      return null;
    }
  }

  /**
   * Whether an error from a filing route is our own entitlement check refusing it for want of a pass.
   * @param {Error & {status?: number, code?: string, reason?: string}} error
   * @returns {boolean}
   */
  function isBundleRefusal(error) {
    // A refused poll says nothing about the request that was taken before it.
    if (!error || error.afterAccepted) return false;
    if (error.code === "BUNDLE_ENTITLEMENT_REQUIRED" || error.code === "BUNDLE_FORBIDDEN") return true;
    if (error.reason === "BUNDLE_ENTITLEMENT_REQUIRED" || error.reason === "BUNDLE_FORBIDDEN") return true;
    return error.status === 403 && /bundle/i.test(error.message || "");
  }

  /**
   * Shows that nothing was sent because the account holds no pass for this page's activity, with a
   * link to take out a day pass.
   * @param {"hmrc"|"companiesHouse"} service - Where the filing would have gone
   */
  function showPassNeeded(service) {
    const cause =
      service === "companiesHouse"
        ? siteText(
            "widget.pass-needed-cause-companies-house",
            "Nothing has been sent to Companies House. Your account has no pass or bundle that allows this.",
          )
        : siteText("widget.pass-needed-cause-hmrc", "Nothing has been sent to HMRC. Your account has no pass or bundle that allows this.");
    window.showFailure(
      { failure: { cause, next: { label: siteText("widget.get-day-pass", "Get a day pass"), href: window.bundlesHref() } } },
      siteText("widget.pass-needed-title", "You need a pass for this"),
    );
  }

  function unavailablePanel(heading, text, linkHref, linkText) {
    const panel = document.createElement("section");
    panel.className = "signed-out-panel";
    panel.id = "activityUnavailablePanel";
    const headingElement = document.createElement("h2");
    headingElement.textContent = heading;
    const textElement = document.createElement("p");
    textElement.textContent = text;
    const link = document.createElement("a");
    link.className = "btn";
    link.href = linkHref;
    link.textContent = linkText;
    panel.append(headingElement, textElement, link);
    return panel;
  }

  // The banner on a page that preview features opened: its requests run against the test services.
  function previewSandboxBanner() {
    const banner = document.createElement("div");
    banner.className = "feature-status-summary";
    banner.dataset.previewSandbox = "";
    const line = document.createElement("p");
    const tag = document.createElement("span");
    tag.className = "status-tag";
    tag.dataset.status = "sandbox";
    tag.textContent = siteText("chrome.preview-sandbox-tag", "Sandbox");
    line.append(
      tag,
      " ",
      siteText(
        "chrome.preview-sandbox-text",
        "This feature is open because preview features are on. It runs against the test services and files nothing real.",
      ),
    );
    banner.append(line);
    return banner;
  }

  /**
   * Put the not-available panel in place of the page's content when the page's activity is not
   * shown to this person: the catalogue does not list it in this environment and preview features
   * are off, or the person switched it off in their settings. Under preview features a page the
   * catalogue does not list opens with a sandbox banner, and its requests go to the test services.
   * @returns {Promise<boolean>} True when the panel replaced the page's content
   */
  async function guardUnlistedActivity() {
    const main = document.querySelector("main");
    if (!main) return false;
    const catalog = await fetchCatalog();
    const activity = findMatchingActivity(catalog, window.location.pathname);
    if (!activity) return false;
    const service = await import("/lib/services/catalog-service.js");
    const viewerSettings = await import("/lib/services/viewer-settings.js");
    const [environmentName, viewer] = await Promise.all([service.fetchCurrentEnvironmentName(), viewerSettings.fetchViewer()]);
    const listed = service.isActivityListedInEnvironment(activity, environmentName);
    if (service.isActivityShown(activity, environmentName, viewer)) {
      if (!listed) {
        main.prepend(previewSandboxBanner());
        document.body.dataset.previewActivity = activity.id;
      }
      return false;
    }

    // The availability table has a Welsh twin; the settings page has none.
    const calendarPath = window.siteLanguage?.chrome() === "cy" ? "/cy/mtd-calendar.html" : "/mtd-calendar.html";
    const panel = listed
      ? unavailablePanel(
          siteText("chrome.switched-off-heading", "Switched off in your settings"),
          siteText("chrome.switched-off-text", "You turned this off. Nothing has been sent and nothing has been charged."),
          "/settings.html",
          siteText("chrome.open-settings", "Open settings"),
        )
      : unavailablePanel(
          siteText("chrome.unavailable-heading", "Not available here yet"),
          siteText(
            "chrome.unavailable-text",
            "This part of DIY Accounting Submit is not open on this site yet. Nothing has been sent and nothing has been charged.",
          ),
          `${calendarPath}#availability`,
          siteText("chrome.unavailable-link", "See what is available"),
        );
    main.replaceChildren(panel);
    document.body.dataset.activityUnavailable = activity.id;
    return true;
  }

  /**
   * Update entitlement status display in header
   */
  async function updateEntitlementStatus() {
    try {
      await guardUnlistedActivity();
    } catch (err) {
      console.warn("Failed to check the activity environment:", err);
    }
    const statusElement = document.querySelector(".entitlement-status");
    if (!statusElement) {
      return; // Element not found, skip
    }

    const status = await determineEntitlementStatus();
    statusElement.textContent = status.text;

    // Update styling based on status
    statusElement.className = "entitlement-status";
    if (status.style === "granted") {
      statusElement.classList.add("status-granted");
    } else if (status.style === "requires") {
      statusElement.classList.add("status-requires");
    }
  }

  /**
   * Initialize entitlement status on page load
   */
  function initEntitlementStatus() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", updateEntitlementStatus);
    } else {
      updateEntitlementStatus();
    }
  }

  // Expose functions globally for backward compatibility and testing
  if (typeof window !== "undefined") {
    window.EntitlementStatus = {
      activityBundleHeld,
      isBundleRefusal,
      showPassNeeded,
      update: updateEntitlementStatus,
      initialize: initEntitlementStatus,
    };
    // Expose internal functions for testing
    window.__entitlementStatus = {
      determineEntitlementStatus,
      fetchCatalog,
      fetchUserBundles,
      findMatchingActivity,
      guardUnlistedActivity,
      getAutomaticBundles,
      getBundleNames,
      requiresStatus,
    };
  }

  // Initialize when script loads
  initEntitlementStatus();
})();
