#!/usr/bin/env node
/* The version in index.html ("?v=...") is a fingerprint of everything in css/ and src/. It is part of the address of every
   file, so after a release a browser never mixes new files with old ones that it kept.
   After changing something in css/ or src/:  node tests/version.js   (tests/run.js fails if that was forgotten) */
"use strict";
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const ADDRESS = /((?:href|src)="(?:css|src)\/[^"?]+)(?:\?v=([^"]*))?"/g;

function filesIn(folder) {
  // Not the hidden files that some systems add, for example .DS_Store
  return fs.readdirSync(folder, { withFileTypes: true }).filter((f) => !f.name.startsWith(".")).flatMap((f) => f.isDirectory() ? filesIn(path.join(folder, f.name)) : path.join(folder, f.name));
}

function fingerprint(root) {
  const hash = crypto.createHash("sha256");
  const files = ["css", "src"].flatMap((d) => filesIn(path.join(root, d))).map((f) => path.relative(root, f).split(path.sep).join("/")).sort();
  // Git may check out files with other line ends
  for (const f of files) hash.update(f + "\n" + fs.readFileSync(path.join(root, f), "utf8").replace(/\r\n/g, "\n") + "\n");
  return hash.digest("hex").slice(0, 8);
}

// The versions that a page asks for, one per css or script address; undefined where there is none.
const versionsIn = (page) => [...fs.readFileSync(page, "utf8").matchAll(ADDRESS)].map((m) => m[2]);

// Scripts that src/manifest.js does not name: nothing loads them.
function unlisted(root) {
  const manifest = fs.readFileSync(path.join(root, "src/manifest.js"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, ""); // a line that is commented out loads nothing
  return filesIn(path.join(root, "src")).map((f) => path.relative(root, f).split(path.sep).join("/")).filter((f) => f.endsWith(".js") && f !== "src/manifest.js" && !manifest.includes(`"${f}"`));
}

module.exports = { fingerprint, versionsIn, unlisted };

if (require.main === module) {
  const root = path.join(__dirname, ".."), page = path.join(root, "index.html"), version = fingerprint(root);
  fs.writeFileSync(page, fs.readFileSync(page, "utf8").replace(ADDRESS, `$1?v=${version}"`));
  console.log(`index.html: version ${version}`);
  for (const f of unlisted(root)) console.log(`${f} is not in src/manifest.js, so nothing loads it`);
}
