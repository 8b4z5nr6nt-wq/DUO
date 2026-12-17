import test from "node:test";
import assert from "node:assert/strict";
import { formatSpelling } from "../src/spelling.js";

test("熟語の区切りと英文の記号を自動で補う", () => {
  assert.equal(formatSpelling("look up", "look"), "look ");
  assert.equal(formatSpelling("look up", "lookup"), "look up");
  assert.equal(formatSpelling("look up", "look up"), "look up");
  assert.equal(formatSpelling("We’re here!", "Werehere"), "We’re here!");
  assert.equal(formatSpelling("It costs $25.", "Itcosts25"), "It costs $25.");
  assert.equal(formatSpelling("“Hi!”", ""), "");
  assert.equal(formatSpelling("look up", "lookupx"), "look upx");
});
