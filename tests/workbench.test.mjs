import assert from "node:assert/strict";
import test from "node:test";
import { calculate, LIMIT, parseText } from "../dist/js/math.js";
import { readDraft, splitAugmented } from "../src/workbench.mjs";

test("增广矩阵拆出系数和常数，精确求解", () => {
  const { A, b } = splitAugmented(parseText("2 1 | 5\n1 -1 | 1", LIMIT + 1));
  assert.deepEqual(A, [["2", "1"], ["1", "-1"]]);
  assert.deepEqual(b, [["5"], ["1"]]);
  assert.deepEqual(calculate("solve", A, b).expressions, ["x₁ = 2", "x₂ = 1"]);
});

test("增广矩阵支持八个未知数，普通矩阵仍以八列为限", () => {
  const row = "1 0 0 0 0 0 0 0 | 1/3";
  assert.throws(() => parseText(row), /8 列/);
  const { A, b } = splitAugmented(parseText(row, LIMIT + 1));
  assert.equal(A[0].length, LIMIT);
  assert.deepEqual(b, [["1/3"]]);
  assert.throws(() => splitAugmented([["5"], ["1"]]), /至少需要两列/);
  assert.throws(() => splitAugmented([["1", "2"], ["3"]]), /第 2 行/);
});

test("恢复未完成草稿和编辑位置，并拒绝损坏的草稿", () => {
  const draft = { op: "solve", active: "b", matrices: { A: [[""]], B: [["-3"]], b: [["1/"]] }, calculated: false };
  assert.deepEqual(readDraft(JSON.stringify(draft)), draft);
  assert.equal(readDraft(JSON.stringify({ ...draft, op: "rank" })).active, "A");
  assert.equal(readDraft(JSON.stringify({ ...draft, matrices: { ...draft.matrices, b: [] } })), null);
  assert.equal(readDraft(JSON.stringify({ ...draft, op: "unknown" })), null);
  assert.equal(readDraft("truncated"), null);
});
