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

import { spellingFeedback } from "../src/spelling-feedback.js";
import { defaults } from "../src/core.js";

test("離れた誤字だけを強調し、別解と大文字の設定を尊重する", () => {
  const result = spellingFeedback("Cxt and dig", ["a kitten", "cat and dog"], defaults, String);
  assert.equal(result.input, "C<del>x</del>t and d<del>i</del>g");
  assert.deepEqual(result.answers, ["a kitten", "c<ins>a</ins>t and d<ins>o</ins>g"]);
});

test("脱字と余分な文字を区別し、正しい後続の文字はそのまま表示する", () => {
  const result = spellingFeedback("speling testx", ["spelling test"], defaults, String);
  assert.equal(result.input, "speling test<del>x</del>");
  assert.equal(result.answers[0], "spe<ins>l</ins>ling test");
});
