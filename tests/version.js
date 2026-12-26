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

module.exports = { fingerprint, versionsIn };

if (require.main === module) {
  const root = path.join(__dirname, ".."), page = path.join(root, "index.html"), version = fingerprint(root);
  fs.writeFileSync(page, fs.readFileSync(page, "utf8").replace(ADDRESS, `$1?v=${version}"`));
  console.log(`index.html: version ${version}`);
}
