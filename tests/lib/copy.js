/* Copies of the game that a test may change or break. */
"use strict";
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");

const TEST_CONTENT = path.join(__dirname, "test-content.js");

// Runs `use` with a temporary copy of the game that may be broken. edit(file, from, to) replaces one text in it.
async function withCopy(gameFile, use) {
  const root = path.dirname(gameFile), dir = fs.mkdtempSync(path.join(os.tmpdir(), "cuxrosa-test-"));
  const reset = () => { for (const f of ["index.html", "sandbox.html", "css", "src"]) { fs.rmSync(path.join(dir, f), { recursive: true, force: true }); fs.cpSync(path.join(root, f), path.join(dir, f), { recursive: true }); } };
  const edit = (file, from, to) => {
    const f = path.join(dir, file), text = fs.readFileSync(f, "utf8");
    assert(text.includes(from), `${file} no longer contains ${JSON.stringify(from)}, adapt this test`);
    fs.writeFileSync(f, text.replace(from, () => to));
  };
  reset();
  try { return await use({ dir, page: path.join(dir, "index.html"), edit, reset }); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
const addTestContent = (copy) => {
  fs.copyFileSync(TEST_CONTENT, path.join(copy.dir, "src/content/test-content.js"));
  copy.edit("src/manifest.js", '  "src/main.js",', '  "src/content/test-content.js",\n  "src/main.js",');
};

module.exports = { withCopy, addTestContent };
