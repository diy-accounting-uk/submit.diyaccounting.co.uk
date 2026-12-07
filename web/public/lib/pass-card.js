// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/pass-card.js
// The parts of a pass card that the bundles page, the operator's campaign pass page and the pass
// landing page share: the
// type label, the pass's terms (its redemption window, its total and per-account redemption limits,
// and each bundle it grants with its duration and tokens), its figures, its link and its QR
// controls (the QR image, Download, Share, Copy link and Post). Each page passes its own siteText
// and date formatter, so the Welsh page reads the Welsh text and dates. The QR image needs
// lib/qrcode.min.js on the page.

/* global QRCode */

(function () {
  "use strict";

  function el(tag, attrs, ...children) {
    const node = document.createElement(tag);
    for (const [name, value] of Object.entries(attrs || {})) node.setAttribute(name, value);
    for (const child of children) {
      if (child === null || child === undefined) continue;
      node.append(child instanceof Node ? child : document.createTextNode(String(child)));
    }
    return node;
  }

  function typeLabel(pass, { siteText }) {
    if (pass.passTypeId === "digital-pass") return siteText("bundles.pass-digital", "Digital");
    if (pass.passTypeId === "physical-pass") return siteText("bundles.pass-physical", "Physical");
    if (pass.passTypeId === "custom-campaign" || pass.passTypeId === "campaign-pass") return siteText("bundles.pass-campaign", "Campaign");
    return siteText("bundles.pass-other", "Pass");
  }

  // "1 year", "6 months", "1 year 6 months", "7 days" from an ISO duration of years, months and days.
  function durationWords(isoDuration, { siteText }) {
    // eslint-disable-next-line security/detect-unsafe-regex -- linear: each run of digits must end in its own letter, so no two groups compete for a digit
    const match = /^P(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)D)?$/.exec(isoDuration || "");
    if (!match || !(match[1] || match[2] || match[3])) return null;
    const parts = [];
    const [years, months, days] = [match[1], match[2], match[3]].map((value) => (value ? Number(value) : 0));
    if (years)
      parts.push(
        years === 1 ? siteText("bundles.pass-one-year", "1 year") : siteText("bundles.pass-years", "{count} years", { count: years }),
      );
    if (months)
      parts.push(
        months === 1 ? siteText("bundles.pass-one-month", "1 month") : siteText("bundles.pass-months", "{count} months", { count: months }),
      );
    if (days)
      parts.push(days === 1 ? siteText("bundles.pass-one-day", "1 day") : siteText("bundles.pass-days", "{count} days", { count: days }));
    return parts.join(" ");
  }

  // The bundles a pass grants: a campaign pass's grants with the duration and tokens it sets, and
  // the catalogue's terms where it sets none; any other pass's one bundle on the catalogue's terms.
  function grantedBundles(pass, catalogue) {
    const bundles = catalogue?.bundles || [];
    return (pass.grants || [{ bundleId: pass.bundleId }]).map((grant) => {
      const bundle = bundles.find((b) => b.id === grant.bundleId);
      const tokensSet = grant.tokens !== undefined;
      return {
        name: bundle?.name || grant.bundleId,
        duration: grant.duration ?? bundle?.timeout,
        tokens: tokensSet ? grant.tokens : bundle?.tokensGranted,
        refresh: tokensSet ? grant.tokenRefreshInterval : bundle?.tokenRefreshInterval,
      };
    });
  }

  // "100 tokens a month" for a refresh of one unit, "20 tokens every 7 days" for any other, and
  // "5 tokens" when the tokens do not refresh.
  function tokensText(count, refresh, helpers) {
    const { siteText } = helpers;
    if (refresh === "P1M") return siteText("bundles.pass-grant-tokens-monthly", "{count} tokens a month", { count });
    if (refresh === "P1Y") return siteText("bundles.pass-grant-tokens-yearly", "{count} tokens a year", { count });
    if (refresh === "P1D") return siteText("bundles.pass-grant-tokens-daily", "{count} tokens a day", { count });
    const every = durationWords(refresh, helpers);
    if (every) return siteText("bundles.pass-grant-tokens-every", "{count} tokens every {every}", { count, every });
    return siteText("bundles.pass-grant-tokens", "{count} tokens", { count });
  }

  function bundleLine({ name, duration, tokens, refresh }, helpers) {
    const { siteText } = helpers;
    const lasts = durationWords(duration, helpers);
    const parts = [
      lasts
        ? siteText("bundles.pass-grant-lasts", "{name} for {lasts} from redemption", { name, lasts })
        : siteText("bundles.pass-grant-no-end", "{name} with no end date", { name }),
    ];
    if (tokens === "unlimited") parts.push(siteText("bundles.pass-grant-unlimited-tokens", "no limit on tokens"));
    else if (typeof tokens === "number") parts.push(tokensText(tokens, refresh, helpers));
    return parts.join(", ");
  }

  /**
   * The terms of a pass, one line each: the window in which it can be redeemed, its redemption
   * limits, and each bundle it grants.
   *
   * @param {Object} pass - a pass as the my-passes or campaign list returns it
   * @param {Object} catalogue - the parsed product catalogue
   * @param {{siteText: Function, dateText: Function}} helpers
   * @returns {string[]}
   */
  function termsLines(pass, catalogue, helpers) {
    const { siteText, dateText } = helpers;
    const from = dateText(new Date(pass.validFrom || pass.createdAt));
    const windowLine = pass.validUntil
      ? siteText("bundles.pass-window", "Redeem from {from} to {until}", { from, until: dateText(new Date(pass.validUntil)) })
      : siteText("bundles.pass-window-open", "Redeem from {from}, with no end date", { from });
    const perAccount = pass.usesPerAccount ?? 1;
    const perAccountText =
      perAccount === 1
        ? siteText("bundles.pass-one-per-account", "1 per account")
        : siteText("bundles.pass-per-account", "{count} per account", { count: perAccount });
    const limitsLine =
      pass.maxUses === null || pass.maxUses === undefined
        ? siteText("bundles.pass-limits-open", "No limit on redemptions, {each}", { each: perAccountText })
        : siteText("bundles.pass-limits", "Up to {max} redemptions, {each}", { max: pass.maxUses, each: perAccountText });
    return [windowLine, limitsLine, ...grantedBundles(pass, catalogue).map((bundle) => bundleLine(bundle, helpers))];
  }

  function termsEl(pass, catalogue, helpers) {
    return el("ul", { class: "pass-terms" }, ...termsLines(pass, catalogue, helpers).map((line) => el("li", {}, line)));
  }

  function figureCell(key, label, value, { count = true } = {}, { siteText }) {
    let shown = String(value);
    if (value === null || value === undefined) shown = count ? siteText("bundles.fewer-than-three", "fewer than 3") : "—";
    return el("div", { "class": "pass-figure", "data-figure": key }, el("dt", {}, label), el("dd", {}, shown));
  }

  function lastUsedLabel(lastUsed, { siteText, dateText }) {
    if (!lastUsed) return siteText("bundles.not-used-yet", "Not used yet");
    return dateText(new Date(lastUsed), { month: "short" });
  }

  function figuresEl(figures, className, helpers) {
    const { siteText } = helpers;
    // A pass nobody has used has no new account, filing, subscriber or charge to hide: those are 0.
    const counted = (value) => (figures.uses === 0 && (value === null || value === undefined) ? 0 : value);
    return el(
      "dl",
      { class: className },
      figureCell("uses", siteText("bundles.figure-uses", "Uses"), figures.uses, { count: false }, helpers),
      figureCell("new-accounts", siteText("bundles.figure-new-accounts", "New accounts"), counted(figures.newAccounts), {}, helpers),
      figureCell("filed", siteText("bundles.figure-filed", "Filed"), counted(figures.filed), {}, helpers),
      figureCell("subscribers", siteText("bundles.figure-subscribers", "Subscribers"), counted(figures.subscribers), {}, helpers),
      figureCell("paid-charges", siteText("bundles.figure-paid-charges", "Paid charges"), counted(figures.paidCharges), {}, helpers),
      figureCell(
        "last-used",
        siteText("bundles.figure-last-used", "Last used"),
        lastUsedLabel(figures.lastUsed, helpers),
        { count: false },
        helpers,
      ),
    );
  }

  // Prod hosts are the apex and every prod- host (prod-submit and the per-deployment prod-<sha>.submit); the rest are ci.
  function isProdSubmitHost(hostname) {
    return hostname === "submit.diyaccounting.co.uk" || hostname.startsWith("prod-");
  }

  // The marketing page that posts about a pass, on the marketing site of the page's own environment.
  function marketingPostUrl(pass, hostname = window.location.hostname) {
    const marketingHost = isProdSubmitHost(hostname) ? "marketing.diyaccounting.co.uk" : "ci-marketing.diyaccounting.co.uk";
    const url = new URL(`https://${marketingHost}/`);
    url.searchParams.set("pass", pass.code);
    url.hash = String(pass.bundleId || "").includes("vat") ? "submit-vat" : "submit-all";
    return url.toString();
  }

  // The full pass URL as a link whose text is the URL itself.
  function passLinkEl(url) {
    return el("div", { class: "bundle-note pass-url" }, el("a", { href: url, class: "pass-url-link" }, url));
  }

  // qrcode.min.js declares QRCode as a global const, which is not a property of window.
  function qrDataUrl(url) {
    return typeof QRCode === "undefined"
      ? Promise.resolve(null)
      : QRCode.toDataURL(url, { width: 250, margin: 2, errorCorrectionLevel: "M" });
  }

  function pngFile(dataUrl, code) {
    const [, base64] = dataUrl.split(",");
    const bytes = Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
    return new File([bytes], `${code}.png`, { type: "image/png" });
  }

  // Share sends the PNG where the browser can share files, and copies the image where it can copy
  // one; a browser that can do neither gets no Share button.
  function canShareFiles() {
    try {
      return Boolean(navigator.canShare && navigator.canShare({ files: [new File([""], "pass.png", { type: "image/png" })] }));
    } catch {
      return false;
    }
  }
  function canCopyImage() {
    return Boolean(navigator.clipboard && navigator.clipboard.write && typeof ClipboardItem !== "undefined");
  }

  async function sharePass(button, file, url, title, { siteText }) {
    if (canShareFiles() && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title, url });
      } catch {
        // The reader closed the share sheet.
      }
      return;
    }
    await navigator.clipboard.write([new ClipboardItem({ "image/png": file })]);
    button.textContent = siteText("bundles.pass-qr-copied", "QR code copied");
  }

  /**
   * One pass card's QR controls and link: the buttons for the card's button row (the QR toggle,
   * Download, Share when the browser can share or copy an image, Copy link, and Post when a post URL
   * is given), and the QR image and the full-URL link to put under it.
   * @param {{code: string}} pass
   * @param {string} url - the pass's own URL
   * @param {{siteText: Function}} helpers
   * @param {{postUrl?: string}} [options]
   * @returns {{buttons: Element[], image: Element, link: Element}}
   */
  function qrControls(pass, url, helpers, { postUrl } = {}) {
    const { siteText } = helpers;
    const image = el("img", {
      class: "pass-qr-image",
      alt: siteText("bundles.pass-qr-alt", "QR code for pass {code}", { code: pass.code }),
      width: "250",
      height: "250",
    });
    image.hidden = true;
    const toggle = el("button", { "type": "button", "class": "btn btn-small btn-secondary pass-qr-toggle", "aria-expanded": "false" });
    toggle.textContent = siteText("bundles.pass-show-qr", "Show QR code");
    const download = el("a", {
      "class": "btn btn-small btn-secondary pass-qr-download",
      "download": `${pass.code}.png`,
      "aria-disabled": "true",
    });
    download.textContent = siteText("bundles.pass-qr-download", "Download QR code");
    const share =
      canShareFiles() || canCopyImage()
        ? el(
            "button",
            { type: "button", class: "btn btn-small btn-secondary pass-qr-share", disabled: "" },
            siteText("bundles.pass-qr-share", "Share QR code"),
          )
        : null;
    const copy = el(
      "button",
      { "type": "button", "class": "btn btn-small btn-secondary pass-copy-link", "data-pass-url": url },
      siteText("bundles.pass-copy-link", "Copy Link"),
    );
    const post = postUrl
      ? el(
          "a",
          { href: postUrl, class: "btn btn-small btn-secondary pass-post", target: "_blank", rel: "noopener" },
          siteText("bundles.pass-post", "Post"),
        )
      : null;

    toggle.addEventListener("click", () => {
      image.hidden = !image.hidden;
      toggle.setAttribute("aria-expanded", String(!image.hidden));
      toggle.textContent = image.hidden
        ? siteText("bundles.pass-show-qr", "Show QR code")
        : siteText("bundles.pass-hide-qr", "Hide QR code");
    });
    async function drawQr() {
      const dataUrl = await qrDataUrl(url);
      if (!dataUrl) return;
      image.src = dataUrl;
      download.href = dataUrl;
      download.removeAttribute("aria-disabled");
      if (!share) return;
      share.removeAttribute("disabled");
      share.addEventListener("click", () => sharePass(share, pngFile(dataUrl, pass.code), url, pass.code, helpers).catch(() => {}));
    }
    drawQr().catch(() => {});

    return { buttons: [toggle, download, share, copy, post].filter(Boolean), image, link: passLinkEl(url) };
  }

  // A short pass ends at a clock time, which every page gives in UK time whatever the reader's own
  // time zone, with the zone said in words.
  const UK_TIME_ZONE = "Europe/London";

  function ukClockTime(date) {
    return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: UK_TIME_ZONE });
  }

  window.passCard = {
    UK_TIME_ZONE,
    ukClockTime,
    typeLabel,
    termsLines,
    termsEl,
    figuresEl,
    durationWords,
    grantedBundles,
    bundleLine,
    marketingPostUrl,
    passLinkEl,
    qrControls,
  };
})();
