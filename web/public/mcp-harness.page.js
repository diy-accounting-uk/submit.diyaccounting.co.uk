// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability MCP-19 Demonstrate the submission MCP in a scripted chat harness
// - **Use when:** a demonstration or recording needs a chat that makes real submission MCP tool calls without a model, on the local server or the ci lane.
// - **Does:** mcp-harness.html is a dev page that plays a scripted conversation from web/public/mcp-harness/<name>.json, chosen by `?script=`. Each tool turn posts to `/api/v1/dev/mcp-harness/call`, which mcpHarness.js answers in the local Express process with every tool (404 when ENVIRONMENT_NAME is prod). A deployed site has no dev endpoint, so the page posts to `/api/v1/operator/mcp-harness/call` as the signed-in operator; mcpHarnessCallPost.js runs the tools prod's hosted connector serves and the page carries the open DIYA-GL book's id between calls. mcp/lib/harness.js runs one tool of the full server over an in-memory MCP client. A tool that returns a link opens it in the page's browser-step frame. A string argument written `${turnId.path}` takes its value from that earlier tool turn's answer (`[*]` collects a field from every array item), so `file-accounts-for-clients` passes the clients' ids and the codes entry id from one tool to the next. The page also shows the MCP configuration for Claude Code, stdio and a claude.ai connector.
// - **Run:** open `/mcp-harness.html` on the local server (`npm run start:proxy` or `npm run start:simulator`); `?script=list-vat-obligations` is the default script and `?script=file-accounts-for-clients` adds two clients, shows the one codes link in the iframe and files for both through `run_for_clients`. `npx playwright test --project=browser-tests web/browser-tests/mcpHarnessBatchFiling.browser.test.js` plays that script against stubbed endpoints. The call endpoint exists only on the local Express server, not on a deployed ci set. `?script=business-year` plays a company's year: open a book, derive and file a VAT return, ask HMRC for liabilities, payments and a past return, then file accounts, with the HMRC consent walk and the codes page inside the iframe (a scene target with `frame` reaches into it). On the simulator lane the page may frame the simulator's HMRC stand-in. A `${turnId.path}` inside a longer string is written into the text. A turn's `shows` names the fields of its answer that the card shows. Record it with `AWS_PROFILE=diya-submit-prod npm run video:record -- mcp-harness simulator` (Polly narration needs the profile). `mcp-harness/tutor-lesson.json` is the tutor lesson: a question that find_help answers from the first course lesson, start_tutorial on that lesson, a wrong entry, the check that names the fix, the right entries and the check that passes. `npx vitest run mcp/test/tutor-lesson-harness.test.js` plays it over the hosted tool set ci serves; the page's local endpoint serves the stdio server, which has no tutorial tools, and the operator endpoint serves prod's tools only.
// - **Entry:** `web/public/mcp-harness.page.js`; `app/functions/mcp/mcpHarness.js:apiEndpoint`; `mcp/lib/harness.js:callHarnessTool`
// - **Files:** web/public/mcp-harness.html, web/public/mcp-harness.page.js, web/public/mcp-harness/list-vat-obligations.json, web/public/mcp-harness/file-accounts-for-clients.json, web/public/mcp-harness/business-year.json, web/public/mcp-harness/tutor-lesson.json, mcp/test/tutor-lesson-harness.test.js, web/browser-tests/mcpHarnessBatchFiling.browser.test.js, app/functions/mcp/mcpHarness.js, mcp/lib/harness.js, videos/mcp-harness.json, app/bin/server.js
// - **Keywords:** mcp harness, chat harness, scripted chat, mcp demo, list vat obligations demo, mcp-harness, harness endpoint, mcp recording
// - **Related:** MCP-01, MCP-18
// @end-capability

// The chat harness: plays a scripted conversation (mcp-harness/<name>.json, chosen by ?script=)
// and makes each tool turn a real MCP tool call through the server's harness endpoint. When a
// tool answers with a link to a browser step, the iframe follows it. The local server answers on
// its dev endpoint with every tool; a deployed site has no dev endpoint, so there the signed-in
// operator's calls go to the operator route, which runs the tools prod's hosted connector serves.

(function () {
  const DEFAULT_SCRIPT = "list-vat-obligations";
  const LINK_FIELDS = ["authorizationUrl", "authorisationUrl", "authUrl", "browserStepUrl", "url", "link"];

  const chat = document.getElementById("chat");
  const frame = document.getElementById("browserStep");
  const browserStatus = document.getElementById("browserStatus");
  const nextButton = document.getElementById("nextTurn");
  const playAllButton = document.getElementById("playAll");
  const restartButton = document.getElementById("restart");

  const LOCAL_ONLY_MESSAGE =
    "The harness endpoint is local only. Run the site with npm run start:proxy or npm run start:simulator to play this script.";

  const STOPPED_MESSAGE = "This call failed, so the script stops here: the turns after it depend on its answer.";

  let script = null;
  const answers = {};
  let nextIndex = 0;
  let busy = false;
  const harnessSession = `harness-${crypto.randomUUID()}`;
  const OPERATOR_CALL_PATH = "/api/v1/operator/mcp-harness/call";
  // Set once the page knows which endpoint answers: "dev" on the local server, "operator" on a deployed site.
  let endpointKind = null;
  // The DIYA-GL book the operator route opened last, sent back with each call, since that route keeps no state.
  let operatorOpenBook = null;

  function scriptName() {
    const requested = new URLSearchParams(window.location.search).get("script") || DEFAULT_SCRIPT;
    return /^[a-z0-9-]+$/.test(requested) ? requested : DEFAULT_SCRIPT;
  }

  function addTurn(role, text, id) {
    const turn = document.createElement("div");
    turn.className = "harness-turn";
    turn.dataset.role = role;
    if (id) turn.dataset.turnId = id;
    const body = document.createElement("div");
    body.textContent = text;
    turn.appendChild(body);
    chat.appendChild(turn);
    keepLatestTurnInView();
    return turn;
  }

  function keepLatestTurnInView() {
    chat.scrollTop = chat.scrollHeight;
  }

  function browserStepLink(result) {
    if (!result || typeof result !== "object") return null;
    for (const field of LINK_FIELDS) {
      const value = result[field];
      if (typeof value === "string" && /^(https?:\/\/|\/)/.test(value)) return value;
    }
    return null;
  }

  // The frame is brought on screen: where the panels stack it opens below the conversation, and a
  // browser draws nothing in a frame outside the viewport, so its page would wait unseen.
  function showBrowserStep(url) {
    frame.hidden = false;
    frame.src = url;
    browserStatus.textContent = `Browser step: ${url}`;
    frame.scrollIntoView({ block: "nearest" });
  }

  // A string argument of the form "${turnId.path.to.value}" takes that value from an earlier tool
  // answer (inside a longer string, the value is written into the text); a "[*]" step in the path collects the field from every item of an array.
  function resolveReference(reference) {
    const [turnId, ...steps] = reference.split(".");
    let value = answers[turnId];
    for (const step of steps) {
      const each = step.endsWith("[*]");
      const field = each ? step.slice(0, -3) : step;
      value = value?.[field];
      if (each) {
        const rest = steps.slice(steps.indexOf(step) + 1);
        return (value ?? []).map((item) => rest.reduce((inner, name) => inner?.[name], item));
      }
    }
    return value;
  }

  function resolveArguments(value) {
    if (typeof value === "string") {
      const whole = /^\$\{([^}]+)\}$/.exec(value);
      if (whole) return resolveReference(whole[1]);
      return value.replace(/\$\{([^}]+)\}/g, (_, reference) => String(resolveReference(reference)));
    }
    if (Array.isArray(value)) return value.map(resolveArguments);
    if (value && typeof value === "object") {
      return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, resolveArguments(inner)]));
    }
    return value;
  }

  // What the card shows of an answer: the fields that the turn's "shows" names, each a path such as "balanceSheet.currentYear",
  // or the whole answer. The path of a file on the server's own machine is never shown.
  function shownOf(answer, shows) {
    if (!answer || typeof answer !== "object") return answer;
    if (!shows) {
      const { sourcePath, ...rest } = answer;
      return rest;
    }
    const shown = {};
    for (const path of shows) {
      const steps = path.split(".");
      const field = steps.pop();
      let from = answer;
      let to = shown;
      for (const step of steps) {
        from = from?.[step];
        to = to[step] ??= {};
      }
      if (from?.[field] === undefined) throw new Error(`The answer has no ${path} to show.`);
      to[field] = from[field];
    }
    return shown;
  }

  async function callTool(turn) {
    const args = resolveArguments(turn.arguments || {});
    const response =
      endpointKind === "operator"
        ? await window.fetchWithIdToken(OPERATOR_CALL_PATH, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ tool: turn.tool, arguments: args, openBook: operatorOpenBook }),
          })
        : await fetch("/api/v1/dev/mcp-harness/call", {
            method: "POST",
            headers: { "Content-Type": "application/json", "x-harness-session": harnessSession },
            body: JSON.stringify({ tool: turn.tool, arguments: args }),
          });
    if (!response.ok) {
      const answer = await response.json().catch(() => ({}));
      const failure = new Error(answer.message || `The harness endpoint answered HTTP ${response.status}`);
      failure.status = response.status;
      throw failure;
    }
    const answer = await response.json();
    if (endpointKind === "operator") operatorOpenBook = answer.openBook ?? null;
    return answer;
  }

  // Answers false when a tool call failed: the script stops there, since the turns after it
  // describe a result that never came.
  async function playTurn(turn) {
    if (turn.role !== "tool") {
      addTurn(turn.role, turn.text, turn.id);
      return true;
    }
    const card = addTurn("tool", `Calling ${turn.tool}`, turn.id);
    const output = document.createElement("pre");
    card.appendChild(output);
    try {
      const { ok, result } = await callTool(turn);
      card.dataset.outcome = ok ? "ok" : "error";
      if (turn.id) answers[turn.id] = result;
      const shown = ok ? shownOf(result, turn.shows) : result;
      output.textContent = typeof shown === "string" ? shown : JSON.stringify(shown, null, 2);
      if (ok && turn.shows) {
        const rest = document.createElement("p");
        rest.className = "harness-rest";
        rest.textContent = "Part of the answer: the fields that this step is about.";
        card.appendChild(rest);
      }
      keepLatestTurnInView();
      if (!ok) {
        const stopped = document.createElement("p");
        stopped.className = "harness-stopped";
        stopped.textContent = STOPPED_MESSAGE;
        card.appendChild(stopped);
        return false;
      }
      const link = browserStepLink(result);
      if (link) showBrowserStep(link);
      return true;
    } catch (error) {
      card.dataset.outcome = "error";
      output.textContent = error.status === 404 && endpointKind !== "operator" ? LOCAL_ONLY_MESSAGE : error.message;
      keepLatestTurnInView();
      return false;
    }
  }

  async function advance() {
    if (busy || !script || nextIndex >= script.turns.length) return false;
    busy = true;
    nextButton.disabled = true;
    let played;
    try {
      played = await playTurn(script.turns[nextIndex]);
      nextIndex = played ? nextIndex + 1 : script.turns.length;
    } finally {
      busy = false;
      nextButton.disabled = nextIndex >= script.turns.length;
    }
    return played;
  }

  async function playAll() {
    playAllButton.disabled = true;
    while (await advance()) {
      // Each turn waits for the one before it.
    }
    playAllButton.disabled = false;
  }

  function restart() {
    chat.textContent = "";
    frame.hidden = true;
    frame.removeAttribute("src");
    browserStatus.textContent = "No browser step yet. A tool that hands back a link opens it here.";
    nextIndex = 0;
    operatorOpenBook = null;
    for (const key of Object.keys(answers)) delete answers[key];
    nextButton.disabled = false;
  }

  function renderConfig() {
    const serverName = script.config.serverName;
    const { hostedUrl } = script.config;
    document.getElementById("configHosted").textContent = `claude mcp add --transport http ${serverName} ${hostedUrl}`;
    document.getElementById("configStdio").textContent = `claude mcp add ${serverName} -- ${script.config.stdioCommand}`;
    document.getElementById("configConnector").textContent = hostedUrl;
  }

  function showToolList(names) {
    document.getElementById("toolList").textContent = `The server offers ${names.length} tools: ${names.join(", ")}.`;
  }

  // The dev endpoint answers on the local server only; without it the page plays through the
  // operator route and lists the tools the hosted connector lists to a caller with no token.
  async function chooseEndpointAndListTools() {
    try {
      const response = await fetch("/api/v1/dev/mcp-harness/tools", { headers: { "x-harness-session": harnessSession } });
      const answer = response.ok ? await response.json().catch(() => null) : null;
      if (Array.isArray(answer?.tools)) {
        endpointKind = "dev";
        showToolList(answer.tools.map((tool) => tool.name));
        return;
      }
    } catch {
      // No dev endpoint: a deployed site.
    }
    endpointKind = "operator";
    try {
      const response = await fetch("/mcp", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
      });
      if (!response.ok) return;
      const { result } = await response.json();
      showToolList(result.tools.map((tool) => tool.name));
    } catch {
      // The list is a convenience; the conversation does not need it.
    }
  }

  async function copyConfig(button) {
    const text = document.getElementById(button.dataset.copyTarget).textContent;
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = "Copied";
    } catch {
      button.textContent = "Select the text and copy it";
    }
    setTimeout(() => {
      button.textContent = "Copy";
    }, 2000);
  }

  // On a deployed site the harness is the operator's: anyone else sees a panel in place of the conversation.
  async function operatorBundleHeld() {
    if (document.readyState !== "complete") await new Promise((resolve) => window.addEventListener("load", resolve, { once: true }));
    return (await window.EntitlementStatus?.activityBundleHeld?.()) === true;
  }

  function showOperatorOnly() {
    const panel = document.createElement("section");
    panel.id = "operatorOnlyPanel";
    panel.className = "signed-out-panel";
    const heading = document.createElement("h2");
    heading.textContent = "For the operator only";
    const text = document.createElement("p");
    text.textContent = "The MCP chat harness here is open to the DIY Accounting Submit operator alone. Nothing has been sent.";
    panel.append(heading, text);
    document.querySelector("main").replaceChildren(panel);
  }

  async function start() {
    const response = await fetch(`mcp-harness/${scriptName()}.json`);
    script = await response.json();
    document.getElementById("scriptTitle").textContent = script.title;
    const choice = document.getElementById("scriptChoice");
    choice.value = scriptName();
    choice.addEventListener("change", () => {
      window.location.search = `?script=${encodeURIComponent(choice.value)}`;
    });
    for (const button of document.querySelectorAll(".harness-copy")) button.addEventListener("click", () => copyConfig(button));
    renderConfig();
    await chooseEndpointAndListTools();
    if (endpointKind === "operator" && !(await operatorBundleHeld())) {
      showOperatorOnly();
      return;
    }
    nextButton.addEventListener("click", advance);
    playAllButton.addEventListener("click", playAll);
    restartButton.addEventListener("click", restart);
  }

  start();
})();
