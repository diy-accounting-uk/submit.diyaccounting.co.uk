// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// scripts/lib/video/sheetHost.js
//
// The WOPI host and start page that scripts/collabora-sheet-host.js serves to Collabora Online,
// for a package of one or more workbooks:
//   GET  /                       opens the package's first workbook in the editor
//   GET  /?workbook=Sales.xlsx   opens that workbook
//   GET  /wopi/files/<id>        WOPI CheckFileInfo
//   GET  /wopi/files/<id>/contents  the workbook as it came in the package, its links' cached
//                                   values taken from the package's workbooks as last saved, and
//                                   its cell notes closed
//   POST /wopi/files/<id>/contents  a save: kept for that workbook, and the saved package written
//   GET  /package.zip            the package with every saved workbook in place
// Every page load opens a fresh, pristine copy of the workbook under a new file id, so a second
// take starts from the download again. A save replaces that workbook in the saved package, which
// is written to savedPackagePath after each save, for a scene's dropFile step to hand to a page.

import fs from "fs";
import path from "path";
import { packageWithSaves, writeZip } from "./packageZip.js";
import { refreshExternalLinks } from "./externalLinkCache.js";
import { closeShownNotes } from "./shownNotes.js";

const FILE_ID = /^\/wopi\/files\/(\d+)-\d+(\/contents)?$/;

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/**
 * entries: every entry of the package zip ({ name, bytes }); workbooks: its .xlsx entries
 * ({ name, bytes }), in the order the start page counts them; editUrl: Collabora's xlsx edit
 * action; wopiBase: the address Collabora reaches this host at; savedPackagePath: where each save
 * writes the saved package, or null to keep it in memory only.
 */
export function createSheetHost({ entries, workbooks, editUrl, wopiBase, savedPackagePath = null, userName = "Sam Green" }) {
  const saved = new Map();
  let loads = 0;

  const savedPackage = () => writeZip(packageWithSaves(entries, saved));
  const openedBytes = (workbook) =>
    closeShownNotes(
      refreshExternalLinks(workbook.bytes, new Map(workbooks.map((each) => [each.name, saved.get(each.name) ?? each.bytes]))),
    );

  async function handle(req, res) {
    const url = new URL(req.url, "http://host");
    const file = FILE_ID.exec(url.pathname);
    if (file) {
      const workbook = workbooks[Number(file[1])];
      if (!workbook) {
        res.statusCode = 404;
        res.end();
        return;
      }
      if (!file[2] && req.method === "GET") {
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({
            BaseFileName: workbook.name,
            Size: openedBytes(workbook).length,
            OwnerId: "video",
            UserId: "video",
            UserFriendlyName: userName,
            UserCanWrite: true,
            UserCanNotWriteRelative: true,
            Version: "1",
          }),
        );
        return;
      }
      if (file[2] && req.method === "GET") {
        res.end(openedBytes(workbook));
        return;
      }
      if (file[2] && req.method === "POST") {
        const chunks = [];
        for await (const chunk of req) chunks.push(chunk);
        saved.set(workbook.name, Buffer.concat(chunks));
        if (savedPackagePath) {
          fs.mkdirSync(path.dirname(savedPackagePath), { recursive: true });
          fs.writeFileSync(savedPackagePath, savedPackage());
        }
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ LastModifiedTime: new Date().toISOString() }));
        return;
      }
    }
    if (url.pathname === "/package.zip" && req.method === "GET") {
      res.setHeader("content-type", "application/zip");
      res.end(savedPackage());
      return;
    }
    if (url.pathname === "/" && req.method === "GET") {
      const wanted = url.searchParams.get("workbook");
      const index = wanted === null ? 0 : workbooks.findIndex((workbook) => workbook.name === wanted);
      if (index < 0) {
        res.statusCode = 404;
        res.setHeader("content-type", "text/plain");
        res.end(`no workbook ${wanted} in the package; it holds ${workbooks.map((workbook) => workbook.name).join(", ")}`);
        return;
      }
      loads += 1;
      const wopiSrc = encodeURIComponent(`${wopiBase}/wopi/files/${index}-${loads}${Date.now()}`);
      res.setHeader("content-type", "text/html");
      res.end(
        `<!doctype html><meta charset="utf-8"><title>${escapeHtml(workbooks[index].name)}</title>` +
          `<form id="open" method="post" action="${editUrl}WOPISrc=${wopiSrc}&lang=en-GB">` +
          `<input type="hidden" name="access_token" value="video"><input type="hidden" name="access_token_ttl" value="0">` +
          `<input type="hidden" name="ui_defaults" value="UIMode=classic;SpreadsheetSidebar=false"></form>` +
          `<script>document.getElementById("open").submit()</script>`,
      );
      return;
    }
    res.statusCode = 404;
    res.end();
  }

  return { handle, saved, savedPackage };
}

/**
 * One request handler for several packages, each at a path of its own: hosts is
 * Map("L2", createSheetHost(...)), and /L2/?workbook=Sales.xlsx opens a workbook of that one. Two
 * packages can hold workbooks of the same name. Each host's wopiBase ends with its path.
 */
export function mountSheetHosts(hosts) {
  return async function handle(req, res) {
    const [, key, rest] = /^\/([^/?]+)(\/.*)$/.exec(req.url) ?? [];
    const host = hosts.get(key);
    if (!host) {
      res.statusCode = 404;
      res.setHeader("content-type", "text/plain");
      res.end(`no package at ${req.url}; there is ${[...hosts.keys()].map((each) => `/${each}/`).join(", ")}`);
      return;
    }
    await host.handle({ url: rest, method: req.method, [Symbol.asyncIterator]: () => req[Symbol.asyncIterator]() }, res);
  };
}
