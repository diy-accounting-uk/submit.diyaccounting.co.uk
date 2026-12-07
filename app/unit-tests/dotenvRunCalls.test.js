// SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0
// Copyright (C) 2006-2026 DIY Accounting Limited

// dotenvRunCalls.test.js -- the dotenv package's own CLI loads env files only as
// `dotenv run -f <file> -- <command>`. Any other first argument (the old `dotenv -e <file>`)
// prints the usage and exits 1, and a `-f` file that does not exist stops the command with
// ENOENT. A deploy workflow meets either only when the deploy runs, so this test reads every
// npm script, workflow, script and skill for both.

import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { resolve, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, "..", "..");
const SCANNED_DIRS = [".github", "scripts", ".claude/skills"];
const SCANNED_EXTENSIONS = /\.(ya?ml|sh|js|mjs|cjs|md)$/;

function filesUnder(dir) {
  const files = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (name === "node_modules") continue;
    if (statSync(path).isDirectory()) files.push(...filesUnder(path));
    else if (SCANNED_EXTENSIONS.test(name)) files.push(path);
  }
  return files;
}

function sources() {
  const scripts = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8")).scripts;
  const fromPackage = Object.entries(scripts).map(([name, text]) => ({ where: `package.json scripts.${name}`, text, base: ROOT }));
  const fromFiles = SCANNED_DIRS.flatMap((dir) => filesUnder(resolve(ROOT, dir))).map((path) => ({
    where: relative(ROOT, path),
    text: readFileSync(path, "utf8"),
    base: ROOT,
  }));
  return [...fromPackage, ...fromFiles];
}

describe("dotenv CLI calls", () => {
  it("every npx dotenv call is dotenv run", () => {
    const offenders = sources().flatMap(({ where, text }) =>
      [...text.matchAll(/\bnpx dotenv(?:-cli)?\s+(?!run\b)\S+/g)].map((match) => `${where}: ${match[0]}`),
    );
    expect(offenders).toEqual([]);
  });

  it("every env file an npm script names with -f exists", () => {
    const missing = sources()
      .filter(({ where }) => where.startsWith("package.json"))
      .flatMap(({ where, text, base }) =>
        [...text.matchAll(/\bdotenv run(?:\s+-q)?\s+-f\s+(["']?)([^\s"'$]+)\1(?=\s)/g)]
          .map((match) => match[2])
          .filter((file) => !existsSync(resolve(base, file)))
          .map((file) => `${where}: ${file}`),
      );
    expect(missing).toEqual([]);
  });
});
