// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/vat-workbook-picture.js
// The picture beside the VAT form's load button: the quarter tab of the DIY Accounting VAT workbook
// with the cells of the return's boxes framed, for Self Employed (Vat.xlsx) or Company
// (Vatreturns.xlsx). Two buttons switch the product; a fill from a spreadsheet switches it to the
// product the spreadsheet is. The word "Example" stands over the picture, because its figures are a
// sample's. A press on the inline picture opens the full-size one in a dialog.

const IMAGES = new URL("../images/spreadsheets/", import.meta.url);

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

// The width and height of each picture, in the order of a shot's files: the inline one, then the
// full-size one. The page keeps its layout while a picture loads.
const PICTURE_SIZES = {
  se: { inline: [480, 316], full: [980, 644] },
  ltd: { inline: [480, 385], full: [980, 786] },
};

const PRODUCTS = {
  se: {
    label: () => siteText("vat.picture-product-se", "Self Employed"),
    alt: (sheet, workbook) =>
      siteText(
        "vat.picture-alt-se",
        "The {sheet} tab of {workbook} in the DIY Accounting Self Employed package. VAT return boxes 1 to 7 are marked.",
        { sheet, workbook },
      ),
  },
  ltd: {
    label: () => siteText("vat.picture-product-ltd", "Company"),
    alt: (sheet, workbook) =>
      siteText(
        "vat.picture-alt-ltd",
        "The {sheet} tab of {workbook} in the DIY Accounting Company package. The nine VAT return boxes are marked.",
        { sheet, workbook },
      ),
  },
};

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
  node.append(...children);
  return node;
}

/** The product a DIYA-GL product name stands for: "ltd" for a company, "se" for the rest. */
export function pictureProductOf(diyaGlProduct) {
  return diyaGlProduct === "Company" ? "ltd" : "se";
}

/**
 * The shot of the quarter tab whose period ends in the month the form's period ends in; the first
 * tab when no tab does or the form has no period.
 * @param {Array<{sheet: string, periodEnd: string, files: string[]}>} shots
 * @param {string} [periodEnd] - YYYY-MM-DD
 */
export function shotFor(shots, periodEnd) {
  const month = periodEnd ? periodEnd.slice(5, 7) : "";
  return shots.find((shot) => month && shot.periodEnd.slice(5, 7) === month) ?? shots[0];
}

async function loadShots(product) {
  const response = await fetch(new URL(`vat-${product}.json`, IMAGES));
  if (!response.ok) throw new Error(`The ${product} workbook pictures did not load: ${response.status}`);
  return response.json();
}

/**
 * Puts the picture, its product switch and its caption after the element given: the load button's drop zone.
 * @param {HTMLElement} anchor
 * @param {{periodEnd?: string}} [options]
 * @returns {Promise<{showProductOf: (diyaGlProduct: string) => void, showPeriod: (periodEnd: string) => void}>}
 */
export async function mountVatWorkbookPicture(anchor, { periodEnd } = {}) {
  const shotsOf = { se: await loadShots("se"), ltd: await loadShots("ltd") };
  let shown = { product: "se", periodEnd };

  const switchButtons = Object.keys(PRODUCTS).map((product) =>
    element("button", { "type": "button", "class": "workbook-picture__product", "data-product": product }, PRODUCTS[product].label()),
  );
  const productSwitch = element(
    "div",
    { "role": "group", "class": "workbook-picture__switch", "aria-label": siteText("vat.picture-switch", "Your spreadsheet") },
    ...switchButtons,
  );
  const inline = element("img", { id: "vatWorkbookPictureImage", decoding: "async", loading: "lazy" });
  const openButton = element(
    "button",
    { "type": "button", "id": "vatWorkbookPictureOpen", "class": "workbook-picture__open", "aria-haspopup": "dialog" },
    inline,
  );
  const exampleLabel = () => element("p", { class: "workbook-picture__example" }, siteText("vat.picture-example", "Example"));
  const frame = element("div", { class: "workbook-picture__frame" }, exampleLabel(), openButton);
  const caption = element("figcaption", { id: "vatWorkbookPictureCaption", class: "hint" });
  const large = element("img", { id: "vatWorkbookPictureLarge", decoding: "async" });
  const closeButton = element(
    "button",
    { type: "button", id: "vatWorkbookPictureClose", class: "secondary-button" },
    siteText("vat.picture-close", "Close"),
  );
  const dialog = element(
    "dialog",
    { "id": "vatWorkbookPictureDialog", "class": "workbook-picture__dialog", "aria-labelledby": "vatWorkbookPictureDialogHeading" },
    element("h2", { id: "vatWorkbookPictureDialogHeading", class: "workbook-picture__dialog-heading" }),
    element(
      "div",
      { "class": "workbook-picture__scroll", "tabindex": "0", "role": "region", "aria-labelledby": "vatWorkbookPictureDialogHeading" },
      exampleLabel(),
      large,
    ),
    closeButton,
  );
  const figure = element("figure", { id: "vatWorkbookPicture", class: "workbook-picture" }, productSwitch, frame, caption, dialog);

  function render() {
    const { product } = shown;
    const workbook = shotsOf[product].workbook;
    const shot = shotFor(shotsOf[product].shots, shown.periodEnd);
    const [small, big] = shot.files.map((file) => new URL(file, IMAGES).pathname);
    const alt = PRODUCTS[product].alt(shot.sheet, workbook);
    const [smallWidth, smallHeight] = PICTURE_SIZES[product].inline;
    const [bigWidth, bigHeight] = PICTURE_SIZES[product].full;
    Object.entries({
      src: small,
      srcset: `${small} ${smallWidth}w, ${big} ${bigWidth}w`,
      sizes: "(min-width: 30rem) 20rem, 100vw",
      alt,
      width: smallWidth,
      height: smallHeight,
    }).forEach(([name, value]) => inline.setAttribute(name, value));
    Object.entries({ src: big, alt, width: bigWidth, height: bigHeight }).forEach(([name, value]) => large.setAttribute(name, value));
    openButton.setAttribute(
      "aria-label",
      siteText("vat.picture-open", "Open the {sheet} tab of {workbook} full size", { sheet: shot.sheet, workbook }),
    );
    dialog.querySelector("h2").textContent = siteText("vat.picture-dialog-heading", "The {sheet} tab of {workbook}", {
      sheet: shot.sheet,
      workbook,
    });
    caption.textContent = siteText(
      "vat.picture-caption",
      "Drop the package zip, or {workbook} with the other workbooks from the same folder. {workbook} on its own is not read.",
      { workbook },
    );
    figure.dataset.product = product;
    switchButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.product === product)));
  }

  switchButtons.forEach((button) =>
    button.addEventListener("click", () => {
      shown = { ...shown, product: button.dataset.product };
      render();
    }),
  );
  openButton.addEventListener("click", () => dialog.showModal());
  closeButton.addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => openButton.focus());
  // A press on the backdrop, outside the dialog's box, closes it too.
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });

  render();
  anchor.after(figure);
  return {
    showProductOf(diyaGlProduct) {
      shown = { ...shown, product: pictureProductOf(diyaGlProduct) };
      render();
    },
    showPeriod(nextPeriodEnd) {
      shown = { ...shown, periodEnd: nextPeriodEnd };
      render();
    },
  };
}
