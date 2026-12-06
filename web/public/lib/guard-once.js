// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// web/public/lib/guard-once.js
// One request at a time from a button or form: guardOnce(handler, control) wraps an async handler
// so that a second call while the first is in flight does nothing, and the control is disabled
// from the first line of the first call until it settles. A classic script, and a module can
// import it for the same window.guardOnce.

(function () {
  "use strict";

  /**
   * @param {(...args: any[]) => any} handler - the work one press starts; it may return a promise
   * @param {Element|string|(() => Element|null)|null} [control] - the button to disable: the
   *   element, its id, or a function that finds it when the call starts
   * @returns {(...args: any[]) => Promise<any>} the guarded handler; a refused call answers undefined
   */
  function guardOnce(handler, control) {
    let inFlight = false;

    function controlElement() {
      if (typeof control === "function") return control();
      if (typeof control === "string") return document.getElementById(control);
      return control || null;
    }

    return async function guarded(...args) {
      // A refused form submission still must not reach the browser's own submit.
      if (inFlight) {
        args[0]?.preventDefault?.();
        return undefined;
      }
      inFlight = true;
      const element = controlElement();
      const wasDisabled = element ? element.disabled : false;
      if (element) element.disabled = true;
      try {
        return await handler(...args);
      } finally {
        if (element) element.disabled = wasDisabled;
        inFlight = false;
      }
    };
  }

  window.guardOnce = guardOnce;
})();
