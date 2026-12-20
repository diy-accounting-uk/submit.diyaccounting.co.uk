// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// card.js: fills the card for ?set=<set id>&size=<size id> from ../marketing.json, shrinks the
// headline until it fits, and sets data-ready on the body for the capture.

const params = new URLSearchParams(location.search);
const data = await (await fetch("../marketing.json")).json();
const section = data.sections.find((s) => s.sets.some((set) => set.id === params.get("set")));
const set = section.sets.find((s) => s.id === params.get("set"));
const size = data.imageSizes.find((s) => s.id === params.get("size"));

function shapeOf({ width, height }) {
  const ratio = width / height;
  if (ratio >= 3) return "banner";
  if (ratio <= 0.4) return "tower";
  if (ratio >= 0.8 && ratio <= 1.25) return "square";
  if (ratio < 0.8) return "tall";
  return "wide";
}

// A display ad of a few hundred pixels: --u is too small there for the wordmark, the subline and
// the host to read, so they take a larger share of the card.
const COMPACT_MAX_SIDE = 400;
const shape = shapeOf(size);
const compact = (shape === "square" || shape === "tall" || shape === "wide") && Math.min(size.width, size.height) < COMPACT_MAX_SIDE;

const body = document.body;
body.className = `brand-${section.brand} card card--${shape}${compact ? " card--compact" : ""}`;
body.style.setProperty("--u", `${Math.min(size.width, size.height) / 100}px`);

// A non-breaking hyphen keeps a product name such as DIYA-GL whole at any width.
const unbroken = (text) => text.replace(/DIYA-GL/g, "DIYA\u2011GL");
const markName = section.id === "limited" ? section.name : `${section.name}™`;
const wordmark = document.getElementById("cardWordmark");
wordmark.textContent = unbroken(markName);
document.getElementById("cardHeadline").textContent = unbroken(set.image.headline);
// A brand's own card has the brand name as its headline: the wordmark above it would say it twice.
if (set.image.headline.replace("™", "") === section.name) wordmark.style.visibility = "hidden";
document.getElementById("cardSubline").textContent = set.image.subline;
document.getElementById("cardHost").textContent = new URL(section.site).hostname;

await document.fonts.ready;

const headline = document.getElementById("cardHeadline");
// The headline breaks only between words, so a word too wide for the card shrinks the headline.
headline.style.overflowWrap = "normal";
let fontPx = parseFloat(getComputedStyle(headline).fontSize);
const overflows = () => headline.scrollHeight > headline.clientHeight + 1 || headline.scrollWidth > headline.clientWidth + 1;
while (overflows() && fontPx > 4) {
  fontPx *= 0.96;
  headline.style.fontSize = `${fontPx}px`;
}

// In a narrow ad the host may break after its first label (spreadsheets. / diyaccounting.co.uk),
// and the wordmark and the host shrink until their longest word fits the width, since a cut name
// or address cannot be read or typed.
function shrinkToWidth(element) {
  let px = parseFloat(getComputedStyle(element).fontSize);
  while (element.scrollWidth > element.clientWidth + 1 && px > 4) {
    px *= 0.96;
    element.style.fontSize = `${px}px`;
  }
}
if (shape === "tower" || compact) {
  const host = document.getElementById("cardHost");
  const [first, ...rest] = host.textContent.split(".");
  if (rest.length > 1) host.replaceChildren(`${first}.`, document.createElement("wbr"), rest.join("."));
  shrinkToWidth(document.getElementById("cardWordmark"));
  shrinkToWidth(host);
}

body.dataset.ready = "true";
