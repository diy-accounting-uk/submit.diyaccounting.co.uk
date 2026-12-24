// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/workbook-picture.js
// The picture of a DIY Accounting workbook's tab beside a form's load button, one for each product a button switches to.
// The word "Example" stands over the picture, because its figures are a sample's. A press on the inline picture opens the
// full-size one in a dialog. lib/vat-workbook-picture.js and lib/itsa-workbook-picture.js give the pictures.

export const WORKBOOK_IMAGES = new URL("../images/spreadsheets/", import.meta.url);

// page-chrome.js gives the text in the reader's language; without it the English stands.
function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => node.setAttribute(name, value));
  node.append(...children);
  return node;
}

/** What web/public/images/spreadsheets/ says of a workbook's pictures: the workbook, the tabs and the files. */
export async function loadWorkbookShots(name) {
  const response = await fetch(new URL(`${name}.json`, WORKBOOK_IMAGES));
  if (!response.ok) throw new Error(`The ${name} workbook pictures did not load: ${response.status}`);
  return response.json();
}

/**
 * Puts the picture, its product switch and its caption after the element given: the load button's drop zone.
 * @param {HTMLElement} anchor
 * @param {{id: string, products: Record<string, {label: string, picture: () => {workbook: string, sheet: string,
 *   files: string[], sizes: {inline: number[], full: number[]}, alt: string, caption: string}}>}} pictures - id starts the
 *   elements' ids; the first product shows first; picture() is asked again at each draw; files and sizes are the inline
 *   picture's and then the full-size one's, so the page keeps its layout while a picture loads
 * @returns {{figure: HTMLElement, showProduct: (product: string) => void, redraw: () => void}}
 */
export function mountWorkbookPicture(anchor, { id, products }) {
  let [shown] = Object.keys(products);

  const switchButtons = Object.keys(products).map((product) =>
    element("button", { "type": "button", "class": "workbook-picture__product", "data-product": product }, products[product].label),
  );
  const productSwitch = element(
    "div",
    { "role": "group", "class": "workbook-picture__switch", "aria-label": siteText("vat.picture-switch", "Your spreadsheet") },
    ...switchButtons,
  );
  const inline = element("img", { id: `${id}Image`, decoding: "async", loading: "lazy" });
  const openButton = element(
    "button",
    { "type": "button", "id": `${id}Open`, "class": "workbook-picture__open", "aria-haspopup": "dialog" },
    inline,
  );
  const exampleLabel = () => element("p", { class: "workbook-picture__example" }, siteText("vat.picture-example", "Example"));
  const frame = element("div", { class: "workbook-picture__frame" }, exampleLabel(), openButton);
  const caption = element("figcaption", { id: `${id}Caption`, class: "hint" });
  const large = element("img", { id: `${id}Large`, decoding: "async" });
  const closeButton = element(
    "button",
    { type: "button", id: `${id}Close`, class: "secondary-button" },
    siteText("vat.picture-close", "Close"),
  );
  const dialog = element(
    "dialog",
    { "id": `${id}Dialog`, "class": "workbook-picture__dialog", "aria-labelledby": `${id}DialogHeading` },
    element("h2", { id: `${id}DialogHeading`, class: "workbook-picture__dialog-heading" }),
    element(
      "div",
      { "class": "workbook-picture__scroll", "tabindex": "0", "role": "region", "aria-labelledby": `${id}DialogHeading` },
      exampleLabel(),
      large,
    ),
    closeButton,
  );
  const figure = element("figure", { id: id, class: "workbook-picture" }, productSwitch, frame, caption, dialog);

  function render() {
    const { workbook, sheet, files, sizes, alt, caption: captionText } = products[shown].picture();
    const [small, big] = files.map((file) => new URL(file, WORKBOOK_IMAGES).pathname);
    const [smallWidth, smallHeight] = sizes.inline;
    const [bigWidth, bigHeight] = sizes.full;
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
      siteText("vat.picture-open", "Open the {sheet} tab of {workbook} full size", { sheet, workbook }),
    );
    dialog.querySelector("h2").textContent = siteText("vat.picture-dialog-heading", "The {sheet} tab of {workbook}", { sheet, workbook });
    caption.textContent = captionText;
    figure.dataset.product = shown;
    switchButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.product === shown)));
  }

  switchButtons.forEach((button) =>
    button.addEventListener("click", () => {
      shown = button.dataset.product;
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
    figure,
    showProduct(product) {
      if (!products[product]) return;
      shown = product;
      render();
    },
    redraw: render,
  };
}
