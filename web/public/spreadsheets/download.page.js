// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// The download-spreadsheets page: the spreadsheets site's products and periods, its company lookup and
// Generate, with no donation step, and the person's list of what they downloaded. The catalogue, the
// scripts, the package builder and the zips come from the spreadsheets site of this environment.
// Each download is recorded on the list through /api/v1/spreadsheets/downloads.

// page-chrome.js gives window.siteText, the text in the chosen language. Without it (a test that
// stubs the chrome) the English stands.
window.siteText =
  window.siteText ||
  ((id, english, values) => english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole)));

(function () {
  "use strict";

  const PROD_SUBMIT_HOST = "submit.diyaccounting.co.uk";
  const LIST_PATH = "/api/v1/spreadsheets/downloads";
  // The spreadsheets scripts this page runs, in the order they load.
  const SPREADSHEETS_SCRIPTS = [
    "lib/company-register.js",
    "lib/company-lookup.js",
    "lib/linked-package-note.js",
    "lib/generate-package.js",
  ];

  /**
   * The spreadsheets site of the environment this page is served from: prod for the prod host, ci for
   * every other host.
   * @param {string} hostname
   * @returns {string}
   */
  function spreadsheetsOriginFor(hostname) {
    return hostname === PROD_SUBMIT_HOST ? "https://spreadsheets.diyaccounting.co.uk" : "https://ci-spreadsheets.diyaccounting.co.uk";
  }

  const origin = spreadsheetsOriginFor(window.location.hostname);
  let catalogue = null;
  let generatePackage = null;

  function zipUrl(filename) {
    return origin + "/zips/" + encodeURIComponent(filename);
  }

  async function api(path, init = {}) {
    const response = await window.fetchWithIdToken(path, { headers: { "Content-Type": "application/json" }, ...init });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      const error = new Error(
        body?.message || window.siteText("spreadsheets.list-not-changed", "The downloads list could not be read or changed. Try again."),
      );
      error.status = response.status;
      throw error;
    }
    return body;
  }

  // An account without the entitlement gets one message, in the shared failure form that replaces the
  // shared 403 message, and neither the form nor the list, since the API refuses both.
  function showNoEntitlement() {
    document.getElementById("downloadView").hidden = true;
    document.getElementById("downloadsListView").hidden = true;
    window.showFailure?.(
      {
        status: 403,
        failure: {
          cause: window.siteText("spreadsheets.needs-resident-pro", "Downloading spreadsheets here needs Resident Pro."),
          next: { label: window.siteText("spreadsheets.add-resident-pro", "Add Resident Pro"), href: window.bundlesHref() },
        },
      },
      window.siteText("widget.cannot-use-yet", "You cannot use this yet"),
    );
  }

  function showListError(error) {
    if (error.status === 403) {
      showNoEntitlement();
      return;
    }
    window.showStatus?.(error.message, "error");
  }

  // --- The list ------------------------------------------------------------------------------------

  function downloadName(download) {
    if (download.kind === "package") return download.name;
    return window.siteText("spreadsheets.generated-name", "Company package for {number}, year ended {date}", {
      number: download.companyNumber,
      date: download.yearEnd,
    });
  }

  function listItem(download) {
    const item = document.createElement("li");
    item.className = "downloads-list-item";
    item.dataset.downloadId = download.id;
    const name = document.createElement("span");
    name.className = "downloads-list-name";
    name.textContent = downloadName(download);
    item.append(name, " ");
    if (download.kind === "package") {
      const link = document.createElement("a");
      link.className = "btn btn-secondary downloads-list-link";
      link.href = download.url;
      link.textContent = window.siteText("spreadsheets.download-again", "Download");
      item.append(link);
    } else {
      const again = document.createElement("button");
      again.type = "button";
      again.className = "btn btn-secondary downloads-list-generate";
      again.textContent = window.siteText("spreadsheets.generate-again", "Generate again");
      again.addEventListener("click", () => generateAgain(download));
      item.append(again);
    }
    item.append(" ");
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "btn btn-secondary downloads-list-delete";
    remove.textContent = window.siteText("spreadsheets.delete", "Delete");
    remove.setAttribute(
      "aria-label",
      window.siteText("spreadsheets.delete-named", "Delete {name} from the list", { name: downloadName(download) }),
    );
    remove.addEventListener("click", () => deleteDownload(download));
    item.append(remove);
    return item;
  }

  function renderList(downloads) {
    const list = document.getElementById("downloadsList");
    list.replaceChildren(...downloads.map(listItem));
    document.getElementById("downloadsListEmpty").hidden = downloads.length > 0;
  }

  async function loadList() {
    try {
      renderList((await api(LIST_PATH)).downloads);
    } catch (error) {
      showListError(error);
    }
  }

  async function record(download) {
    try {
      renderList((await api(LIST_PATH, { method: "POST", body: JSON.stringify(download) })).downloads);
    } catch (error) {
      showListError(error);
    }
  }

  async function deleteDownload(download) {
    try {
      renderList((await api(LIST_PATH + "/" + encodeURIComponent(download.id), { method: "DELETE" })).downloads);
    } catch (error) {
      if (error.status === 404) await loadList();
      else showListError(error);
    }
  }

  // --- The products and periods --------------------------------------------------------------------

  function selectedProduct() {
    const id = document.getElementById("product-select").value;
    return (catalogue?.products || []).find((product) => product.id === id) || null;
  }

  function selectedPeriod() {
    const product = selectedProduct();
    const index = Number.parseInt(document.getElementById("period-select").value, 10);
    return product && Number.isInteger(index) ? product.periods?.[index] || null : null;
  }

  function updateLink() {
    const product = selectedProduct();
    const period = selectedPeriod();
    const button = document.getElementById("downloadPackageBtn");
    button.href = product && period ? zipUrl(period.filename) : "#";
    button.dataset.packageName = product && period ? product.name + " " + period.label + " (" + period.format + ")" : "";
  }

  function updatePeriods() {
    const product = selectedProduct();
    document.getElementById("company-lookup").hidden = !product || product.id !== "Company";
    const periodSelect = document.getElementById("period-select");
    periodSelect.replaceChildren(
      ...(product?.periods || []).map((period, index) => {
        const option = document.createElement("option");
        option.value = String(index);
        option.textContent = period.label + " (" + period.format + ")";
        return option;
      }),
    );
    // The most recent year end within thirteen months of today, as the spreadsheets site chooses.
    const now = new Date();
    const cutoff = new Date(now.getFullYear(), now.getMonth() + 13, 0);
    const index = (product?.periods || []).findIndex((period) => new Date(period.date + "T00:00:00") <= cutoff);
    periodSelect.value = String(Math.max(index, 0));
    updateLink();
  }

  function fillProducts() {
    const productSelect = document.getElementById("product-select");
    productSelect.replaceChildren(
      ...(catalogue.products || []).map((product) => {
        const option = document.createElement("option");
        option.value = product.id;
        option.textContent = product.name;
        return option;
      }),
    );
    const wanted = new URLSearchParams(window.location.search).get("product");
    if (wanted && (catalogue.products || []).some((product) => product.id === wanted)) productSelect.value = wanted;
    updatePeriods();
  }

  async function loadCatalogue() {
    const status = document.getElementById("downloadCatalogueStatus");
    try {
      const response = await fetch(origin + "/catalogue.toml");
      if (!response.ok) throw new Error(String(response.status));
      catalogue = window.TOML.parse(await response.text());
    } catch {
      status.textContent = window.siteText("spreadsheets.catalogue-failed", "The spreadsheets could not be loaded. Try again later.");
      return;
    }
    status.textContent = "";
    document.getElementById("downloadForm").hidden = false;
    fillProducts();
  }

  // --- The spreadsheets site's scripts: the company lookup and Generate -----------------------------

  function loadScript(path) {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = origin + "/" + path;
      script.crossOrigin = "anonymous";
      script.async = false;
      script.addEventListener("load", resolve);
      script.addEventListener("error", () => reject(new Error("Could not load " + path)));
      document.body.append(script);
    });
  }

  // The spreadsheets scripts read their addresses from top-level vars, which this page sets after they
  // load: the package builder and its files on the spreadsheets site, the linked package note's article
  // and image on the spreadsheets site, and the company routes on this host, with the package
  // downloading at once, with no donation choice.
  function pointScriptsAtThisEnvironment() {
    window.GENERATE_ENGINE_URL = origin + "/generate/engine/diya-gl-engine.js";
    window.GENERATE_ASSET_ROOT = origin + "/generate/assets";
    window.GENERATE_SCHEMA_ROOT = origin + "/schema";
    window.GENERATE_DOWNLOADED_URL = origin + "/generate/downloaded.txt";
    window.GENERATE_SKIP_DONATION = true;
    window.LINKED_PACKAGE_ARTICLE = origin + "/articles/linked-workbooks-show-blank-or-wrong-figures.html";
    window.LINKED_PACKAGE_IMAGE = origin + "/images/workbook-links-panel.png";
    window.COMPANY_DEADLINES_URL = window.location.origin + "/api/v1/public/company-deadlines";
    window.COMPANY_REGISTER_URL = window.location.origin + "/api/v1/public/company-register";
  }

  // Each package Generate builds is recorded on the list by its company number and year end.
  function recordGeneratedPackages() {
    const build = window.generatePackageFromRegister;
    window.generatePackageFromRegister = function (companyNumber, yearEnd, say) {
      return build(companyNumber, yearEnd, say).then((result) => {
        if (result.kind === "package") record({ kind: "generated", companyNumber, yearEnd });
        return result;
      });
    };
  }

  async function loadCompanyTools() {
    try {
      for (const path of SPREADSHEETS_SCRIPTS) await loadScript(path);
    } catch {
      document.getElementById("company-status").textContent = window.siteText(
        "spreadsheets.lookup-failed",
        "The company lookup could not be loaded. You can still choose a year end from the list.",
      );
      return;
    }
    pointScriptsAtThisEnvironment();
    recordGeneratedPackages();
    generatePackage = window.initGeneratePackage();
    window.initCompanyLookup(
      () => selectedProduct()?.periods || [],
      (packageIndex) => {
        document.getElementById("period-select").value = String(packageIndex);
        updateLink();
      },
      generatePackage.choose,
    );
    // Find company does nothing until the lookup has wired it, so it waits disabled until here.
    document.getElementById("company-search-btn").disabled = false;
  }

  function generateAgain(download) {
    const productSelect = document.getElementById("product-select");
    productSelect.value = "Company";
    updatePeriods();
    generatePackage?.choose({ companyNumber: download.companyNumber, companyName: download.companyNumber }, download.yearEnd);
    document.getElementById("company-generate").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // --- Start ---------------------------------------------------------------------------------------

  function isSignedIn() {
    try {
      return Boolean(localStorage.getItem("cognitoIdToken"));
    } catch {
      return false;
    }
  }

  async function submitReady() {
    if (window.fetchWithIdToken) return;
    await new Promise((resolve) => document.addEventListener("submit-ready", resolve, { once: true }));
  }

  async function start() {
    document.getElementById("product-select").addEventListener("change", updatePeriods);
    document.getElementById("period-select").addEventListener("change", updateLink);
    document.getElementById("downloadPackageBtn").addEventListener("click", (event) => {
      const button = event.currentTarget;
      if (button.getAttribute("href") === "#") {
        event.preventDefault();
        return;
      }
      record({ kind: "package", url: button.href, name: button.dataset.packageName });
    });
    await Promise.all([loadCatalogue(), loadCompanyTools()]);
    if (!isSignedIn()) return;
    await submitReady();
    await loadList();
  }

  window.spreadsheetsDownloadPage = { spreadsheetsOriginFor };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
