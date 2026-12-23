#!/usr/bin/env node
// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// @capability OPS-140 Record a real spreadsheet workbook in Collabora Online
// - **Use when:** a video needs a downloadable package's workbooks (the Basic Sole Trader workbook, the nine Self Employed workbooks) shown being filled in, with their own formulas working, and the saved package handed to a Submit page.
// - **Does:** collabora-sheet-host.js fetches a package zip from the spreadsheets site (or takes `--file`, a zip or one .xlsx), reads its workbooks out with zlib, starts the pinned collabora/code container (or uses `--cool-url`, the GitHub Actions service container) and serves a WOPI host whose start page opens a fresh copy of a workbook in the editor on every load: `/` the first, `/?workbook=<file name>` any other. Each save replaces that workbook in the saved package, which `--saved-package <path>` writes as a zip for a scene's dropFile step. collabora.js drives it: GoToCell for cursor moves, the cursor rectangle as the cell's on-screen box, and typing and keys over Collabora's socket messages, because page.keyboard drops characters there. The scene actions `sheetPrepare` (hard recalculation, hides the welcome panel), `sheetZoom`, `sheetCell`, `sheetPoint`, `sheetType` and `sheetSave` use it. video-capture.yml starts the Collabora service container only for a script whose localApp is this host.
// - **Run:** `npm run video:accounting-spreadsheet-profit -- --no-narration`; `node scripts/collabora-sheet-host.js --package "<package name>" --saved-package target/collabora/package.zip`
// - **Entry:** `scripts/collabora-sheet-host.js`; `scripts/lib/video/collabora.js`
// - **Files:** scripts/collabora-sheet-host.js, scripts/lib/video/sheetHost.js, scripts/lib/video/packageZip.js, scripts/lib/video/collabora.js, scripts/lib/video/actions.js, videos/accounting-spreadsheet-profit.json, videos/vat-from-excel-self-employed.json, app/unit-tests/video/collaboraSheet.test.js, app/unit-tests/video/sheetHost.test.js, .github/workflows/video-capture.yml, _developers/DESIGN_SPREADSHEET_VIDEO.md
// - **Keywords:** collabora, libreoffice, xlsx, workbook, spreadsheet video, wopi, sole trader, self employed, package zip, excel
// - **Related:** OPS-93, OPS-139
// @end-capability

// scripts/collabora-sheet-host.js
//
// Serves a downloadable spreadsheet package's workbooks to Collabora Online (CODE, LibreOffice in
// the browser) so a scene script can record the real workbooks being filled in. It:
//   1. fetches the package zip from the public spreadsheets site (or takes --file),
//   2. starts the collabora/code container and waits for its discovery document,
//   3. serves a minimal WOPI host (scripts/lib/video/sheetHost.js): every page load opens a fresh,
//      pristine copy of a workbook under a new file id, and each save Collabora sends back
//      replaces that workbook in the saved package, written to --saved-package as a zip,
//   4. prints "collabora sheet host ready" once a browser can open the start page.
// The start page posts the WOPI form, so a Playwright goto("/") lands on the editor itself, with
// no iframe between the capture and the canvas. "/?workbook=Sales.xlsx" opens another workbook of
// the package. The container stops when this process does.
//
// With --cool-url, a Collabora server is already running (a GitHub Actions service container
// beside the capture job's own container) and no container starts here; --wopi-base is then the
// address that server reaches this host at.
//
// Usage:
//   node scripts/collabora-sheet-host.js --package "GB Accounts Basic Sole Trader 2027-04-05 (Apr27) Excel 2007"
//   node scripts/collabora-sheet-host.js --package "GB Accounts Self Employed 2027-04-05 (Apr27) Excel 2007" --saved-package target/collabora/package.zip
//   node scripts/collabora-sheet-host.js --file path/to/workbook.xlsx
//   node scripts/collabora-sheet-host.js --package "..." --cool-url http://collabora:9980 --wopi-base "http://$(hostname):8099"
//   node scripts/collabora-sheet-host.js --workbooks-of videos/course-h-618-3583.json
// --workbooks-of serves every package of that scene script's "workbooks" map, each at its own path:
// http://localhost:8099/L2/?workbook=Sales.xlsx.
// Options: --port 8099 (WOPI host and start page), --cool-port 9980, --image <ref> (default: the pinned CODE image digest)

import http from "http";
import fs from "fs";
import path from "path";
import { spawn, execFileSync } from "child_process";
import { readZipEntries, workbookEntries } from "./lib/video/packageZip.js";
import { createSheetHost, mountSheetHosts } from "./lib/video/sheetHost.js";

const SPREADSHEETS_ZIPS = "https://spreadsheets.diyaccounting.co.uk/zips/";
const CONTAINER = "video-collabora";

function parseArgs(argv) {
  const args = {
    port: 8099,
    coolPort: 9980,
    image: "collabora/code@sha256:4e983196eb9878f339cc506c38c21f1cc3473bca3d6de883c5de08f9c0cc3a6c",
  };
  for (let i = 0; i < argv.length; i++) {
    const next = () => argv[++i];
    if (argv[i] === "--package") args.packageName = next();
    else if (argv[i] === "--file") args.file = next();
    else if (argv[i] === "--workbooks-of") args.workbooksOf = next();
    else if (argv[i] === "--port") args.port = Number(next());
    else if (argv[i] === "--cool-port") args.coolPort = Number(next());
    else if (argv[i] === "--image") args.image = next();
    else if (argv[i] === "--cool-url") args.coolUrl = next();
    else if (argv[i] === "--wopi-base") args.wopiBase = next();
    else if (argv[i] === "--saved-package") args.savedPackage = next();
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  if ([args.packageName, args.file, args.workbooksOf].filter(Boolean).length !== 1) {
    throw new Error("give exactly one of --package <name>, --file <zip or xlsx> or --workbooks-of <scene script>");
  }
  if (args.workbooksOf && args.savedPackage) throw new Error("--saved-package writes one package, so it takes --package or --file");
  return args;
}

async function packageEntries(packageName) {
  const url = SPREADSHEETS_ZIPS + encodeURIComponent(`${packageName}.zip`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`GET ${url} answered ${response.status}`);
  return readZipEntries(Buffer.from(await response.arrayBuffer()));
}

// --file takes a package zip, or one workbook, which is then a package of one.
function fileEntries(file) {
  const bytes = fs.readFileSync(file);
  return file.toLowerCase().endsWith(".zip") ? readZipEntries(bytes) : [{ name: path.basename(file), bytes }];
}

function scriptWorkbooks(scriptPath) {
  const { workbooks } = JSON.parse(fs.readFileSync(scriptPath, "utf8"));
  if (!workbooks) throw new Error(`${scriptPath} has no "workbooks"`);
  return Object.entries(workbooks);
}

// The container reaches this host by host.docker.internal: Docker Desktop defines it, and the
// --add-host mapping defines it on a Linux runner. aliasgroup1 is Collabora's allow-list of WOPI
// hosts. SYS_ADMIN lets it bind-mount each document's jail; without it every load copies the
// whole office tree and the first load can take over a minute.
// Idle save and autosave are off, so a workbook reaches the saved package only by a scene's own
// save, at the point the scene shows it.
function startContainer({ image, coolPort, port }) {
  try {
    execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "ignore" });
  } catch {
    // No container left from an earlier run.
  }
  const child = spawn(
    "docker",
    [
      "run",
      "--rm",
      "--name",
      CONTAINER,
      "-p",
      `${coolPort}:9980`,
      "--add-host=host.docker.internal:host-gateway",
      "--cap-add",
      "MKNOD",
      "--cap-add",
      "SYS_ADMIN",
      "-e",
      `aliasgroup1=http://host.docker.internal:${port}`,
      "-e",
      "extra_params=--o:ssl.enable=false --o:ssl.termination=false --o:user_interface.mode=classic --o:net.proto=IPv4 --o:per_document.idlesave_duration_secs=0 --o:per_document.autosave_duration_secs=0",
      image,
    ],
    { stdio: "ignore" },
  );
  return child;
}

async function waitForDiscovery(coolUrl, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${coolUrl}/hosting/discovery`);
      if (response.ok) return await response.text();
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error(`${coolUrl}/hosting/discovery did not answer within ${timeoutMs}ms`);
}

function editUrlFor(discovery, coolUrl) {
  const action = discovery.match(/<action[^>]*ext="xlsx"[^>]*name="edit"[^>]*urlsrc="([^"]+)"/);
  if (!action) throw new Error("Collabora discovery lists no xlsx edit action");
  return action[1].replace(/^https?:\/\/[^/]+/, coolUrl);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  // Each package served, at its path; one package alone is at the root.
  const packages = args.workbooksOf
    ? scriptWorkbooks(args.workbooksOf).map(([key, file]) => ({ key, entries: fileEntries(path.resolve(file)) }))
    : [{ key: null, entries: args.file ? fileEntries(path.resolve(args.file)) : await packageEntries(args.packageName) }];
  const savedPackagePath = args.savedPackage ? path.resolve(args.savedPackage) : null;
  const coolUrl = args.coolUrl || `http://localhost:${args.coolPort}`;
  const wopiBase = args.wopiBase || `http://host.docker.internal:${args.port}`;
  const ownsContainer = !args.coolUrl;

  const stop = (code = 0) => {
    if (ownsContainer) {
      try {
        execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "ignore" });
      } catch {
        // Already gone.
      }
    }
    process.exit(code);
  };
  process.on("SIGTERM", () => stop(0));
  process.on("SIGINT", () => stop(0));
  if (ownsContainer) {
    startContainer(args).on("exit", (code) => {
      console.error(`collabora container exited (code ${code})`);
      process.exit(1);
    });
  }

  const editUrl = editUrlFor(await waitForDiscovery(coolUrl, 180000), coolUrl);
  const hosts = new Map(
    packages.map(({ key, entries }) => [
      key,
      createSheetHost({
        entries,
        workbooks: workbookEntries(entries),
        editUrl,
        wopiBase: key ? `${wopiBase}/${key}` : wopiBase,
        savedPackagePath,
      }),
    ]),
  );
  const handle = args.workbooksOf ? mountSheetHosts(hosts) : hosts.get(null).handle;

  http
    .createServer((req, res) => {
      handle(req, res).catch((error) => {
        console.error(error);
        res.statusCode = 500;
        res.end();
      });
    })
    .on("error", (error) => {
      console.error(error);
      stop(1);
    })
    .listen(args.port, () =>
      console.log(
        `collabora sheet host ready on http://localhost:${args.port} serving ${packages
          .flatMap(({ key, entries }) => workbookEntries(entries).map(({ name }) => (key ? `${key}/${name}` : name)))
          .join(", ")}`,
      ),
    );
}

main().catch((error) => {
  console.error(error);
  try {
    execFileSync("docker", ["rm", "-f", CONTAINER], { stdio: "ignore" });
  } catch {
    // Never started.
  }
  process.exit(1);
});
