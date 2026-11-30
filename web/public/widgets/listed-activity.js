// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/widgets/listed-activity.js
// An element marked data-listed-activity="<activity id>" starts hidden and shows only where the
// catalogue lists that activity in this environment, so a link to a part of the site that has not
// opened here yet is not shown. An element also marked data-shown-by-page is left to its page's
// script, which shows it at the right moment: here it is only marked data-listed="true" and sent a
// "listed" event.

(async function () {
  "use strict";
  const marked = Array.from(document.querySelectorAll("[data-listed-activity]"));
  if (marked.length === 0) return;
  try {
    const service = await import("/lib/services/catalog-service.js");
    const [catalog, environmentName] = await Promise.all([
      service.fetchCatalogText().then(service.parseCatalogueText),
      service.fetchCurrentEnvironmentName(),
    ]);
    for (const element of marked) {
      const activity = (catalog.activities || []).find((entry) => entry.id === element.dataset.listedActivity);
      if (!activity || !service.isActivityListedInEnvironment(activity, environmentName)) continue;
      element.dataset.listed = "true";
      if ("shownByPage" in element.dataset) element.dispatchEvent(new Event("listed"));
      else element.hidden = false;
    }
  } catch (error) {
    console.warn("listed-activity: could not read the catalogue", error);
  }
})();
