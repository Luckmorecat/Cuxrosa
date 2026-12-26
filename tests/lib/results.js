/* The maths of the benchmark (src/sandbox/measure.js and compare.js) for Node: summarize(), mergeResults(), readResult(),
   compare(), benchText(). The two files have no exports, because the game loads them as plain scripts. */
"use strict";
const fs = require("fs");
const path = require("path");

const file = (name) => fs.readFileSync(path.join(__dirname, "../../src/sandbox", name), "utf8");
module.exports = new Function(`const Sandbox = {};\n${file("measure.js")}\n${file("compare.js")}\nreturn Sandbox;`)();
