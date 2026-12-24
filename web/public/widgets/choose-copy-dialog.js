// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/widgets/choose-copy-dialog.js
// Two copies of one DIYA-GL book that differ, one in this browser and one in the person's account: a card for
// each says where it is and when it was saved. Where the account takes a save, each card has the button that goes
// on with its copy. Else the dialog says why, and leads to the DIYA-GL page, which opens either copy.

function siteText(id, english, values) {
  if (globalThis.siteText) return globalThis.siteText(id, english, values);
  return english.replace(/\{([a-z]+)\}/g, (whole, name) => (values && name in values ? String(values[name]) : whole));
}

const DIALOG_ID = "chooseCopyDialog";

function element(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

const useText = () => siteText("accounting.copy-use", "Use this copy");

function copyCard({ id, where, saved, lines, isNewer, onUse }) {
  const heading = element("h3", { id: `${id}Heading` }, where);
  const card = element("section", { "class": "accounting-copy", "aria-labelledby": heading.id }, heading, element("p", {}, saved));
  if (lines) card.append(element("p", {}, lines));
  if (isNewer) card.append(element("p", { class: "accounting-copy-newer" }, siteText("accounting.copy-newer", "The newer of the two")));
  if (onUse) {
    const use = element("button", { "type": "button", "class": "btn", "aria-label": `${useText()}: ${where}` }, useText());
    use.addEventListener("click", onUse);
    card.append(use);
  }
  return card;
}

/**
 * Opens the dialog.
 * @param {{
 *   name: string, about: string[], onClosed: () => void, openHref?: string|null, buy?: {text: string, onBuy: () => void}|null,
 *   copies: Array<{id: string, where: string, saved: string, lines: string, isNewer: boolean, onUse?: (() => void)|null}>
 * }} choice - about: what the dialog says before the cards; openHref: the DIYA-GL page, when no copy can be chosen here;
 *   onClosed puts the focus back, because the row can have been drawn again meanwhile
 * @returns {{setBusy: (text: string) => void, askAgain: (text: string, onAgain: () => void) => void, close: () => void}}
 *   askAgain takes the cards away and offers to go on with a choice that did not finish
 */
export function openChooseCopyDialog({ name, about, copies, openHref, buy, onClosed }) {
  document.getElementById(DIALOG_ID)?.remove();
  let isBusy = false;
  const heading = element(
    "h2",
    { id: "chooseCopyHeading", tabindex: "-1" },
    siteText("accounting.copy-heading", "Two copies of {name} differ", { name }),
  );
  const intro = element("div", { id: "chooseCopyAbout" }, ...about.map((text) => element("p", {}, text)));
  const cards = element("div", { class: "accounting-copies" }, ...copies.map(copyCard));
  const status = element("p", { class: "hint", role: "status" });
  const later = element("button", { type: "button", class: "btn btn-outline" }, siteText("accounting.copy-later", "Decide later"));
  const buttons = element("div", { class: "accounting-buttons" });
  if (openHref) buttons.append(element("a", { class: "btn", href: openHref }, siteText("accounting.copy-open", "Open the DIYA-GL book")));
  if (buy) {
    const button = element("button", { type: "button", class: "btn" }, buy.text);
    button.addEventListener("click", buy.onBuy);
    buttons.append(button);
  }
  buttons.append(later);
  const dialog = element(
    "dialog",
    { "id": DIALOG_ID, "class": "accounting-dialog", "aria-labelledby": "chooseCopyHeading", "aria-describedby": "chooseCopyAbout" },
    heading,
    intro,
    cards,
    status,
    buttons,
  );

  const setBusy = (text) => {
    isBusy = Boolean(text);
    status.textContent = text;
    dialog.querySelectorAll("button").forEach((button) => (button.disabled = isBusy));
  };
  later.addEventListener("click", () => dialog.close());
  dialog.addEventListener("cancel", (event) => {
    if (isBusy) event.preventDefault();
  });
  // A browser closes a dialog on a repeated Escape without asking, and the answer to come belongs to this one.
  dialog.addEventListener("close", () => {
    if (isBusy) dialog.showModal();
    else {
      dialog.remove();
      onClosed();
    }
  });
  document.getElementById("mainContent").append(dialog);
  dialog.showModal();
  heading.focus();

  return {
    setBusy,
    askAgain(text, onAgain) {
      setBusy("");
      cards.remove();
      intro.replaceChildren(element("p", { role: "alert" }, text));
      const again = element("button", { type: "button", class: "btn" }, siteText("accounting.try-again", "Try again"));
      again.addEventListener("click", onAgain);
      buttons.replaceChildren(again, later);
      heading.focus();
    },
    close() {
      isBusy = false;
      dialog.close();
    },
  };
}
