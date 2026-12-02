import assert from "node:assert/strict";
import test from "node:test";
import { calculate, LIMIT, parseText } from "../dist/js/math.js";
import { editNumberText, operationOptions, parseClipboardMatrix, readDraft, splitAugmented } from "../src/workbench.mjs";

test("数字键盘按选区编辑，支持替换、退格和单元格长度上限", () => {
  assert.deepEqual(editNumberText("12/3", 0, 4, "-", 40), {value: "-", caret: 1});
  assert.deepEqual(editNumberText("1e2", 2, 2, "+", 40), {value: "1e+2", caret: 3});
  assert.deepEqual(editNumberText("-2/3", 2, 3, "Backspace", 40), {value: "-23", caret: 2});
  assert.deepEqual(editNumberText("-2/3", 4, 4, "Backspace", 40), {value: "-2/", caret: 3});
  assert.deepEqual(editNumberText("3", 0, 0, "Backspace", 40), {value: "3", caret: 0});
  const full = "1".repeat(40);
  assert.deepEqual(editNumberText(full, 40, 40, "2", 40), {value: full, caret: 40});
});

test("矩阵格粘贴区分单值、紧凑竖线与显式空单元格", () => {
  assert.equal(parseClipboardMatrix("7/9"), null);
  assert.deepEqual(parseClipboardMatrix("7/9\r\n"), [["7/9"]]);
  assert.deepEqual(parseClipboardMatrix("２｜３"), [["2", "3"]]);
  assert.deepEqual(parseClipboardMatrix("２　−３"), [["2", "-3"]]);
  assert.throws(() => parseClipboardMatrix("2\t│\t\t3"), /第 1 行第 2 列为空/);
});

test("增广矩阵拆出系数和常数，精确求解", () => {
  const { A, b } = splitAugmented(parseText("2 1 | 5\n1 -1 | 1", LIMIT + 1));
  assert.deepEqual(A, [["2", "1"], ["1", "-1"]]);
  assert.deepEqual(b, [["5"], ["1"]]);
  assert.deepEqual(calculate("solve", A, b).expressions, ["x₁ = 2", "x₂ = 1"]);
});

test("混合空格、Tab、逗号和竖线的增广矩阵可导入并精确求解", () => {
  for (const text of [
    "2 1 | 1.5\n1 -1 │ 0.5",
    "2\t1\t|\t1.5\r\n1\t-1\t│\t0.5",
    "2, 1, |, 1.5\n1, -1, │, 0.5",
    "2\t1, ｜\t1.5\n1, -1 │ 0.5",
    "2 1 |\t1.5\n1\t-1\t| 0.5",
    "2,1|,1.5\n1,-1,|0.5",
    "[2,1|1.5];[1,-1|0.5]"
  ]) {
    const { A, b } = splitAugmented(parseText(text, LIMIT + 1));
    assert.deepEqual(A, [["2", "1"], ["1", "-1"]], text);
    assert.deepEqual(b, [["1.5"], ["0.5"]], text);
    assert.deepEqual(calculate("solve", A, b).expressions, ["x₁ = 2/3", "x₂ = 1/6"], text);
  }
});

test("空单元格的位置按数值列计算，竖线独占的字段不占一列", () => {
  for (const [text, position] of [
    ["\t1\t|\t5", /第 1 行第 1 列为空/],
    ["2\t\t|\t5", /第 1 行第 2 列为空/],
    ["2\t1\t|\t5\r\n1\t-1\t│\t", /第 2 行第 3 列为空/],
    ["2 1, |, , 5", /第 1 行第 3 列为空/],
    ["2,1|,,5", /第 1 行第 3 列为空/],
    ["2,1,,|5", /第 1 行第 3 列为空/],
    ["2 1 | 5\r\n\t\t", /第 2 行第 1 列为空/],
    ["\t\t", /第 1 行第 1 列为空/]
  ]) assert.throws(() => parseText(text, LIMIT + 1), position, text);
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

test("恢复运算参数并随矩阵尺寸调整余子式位置", () => {
  const A = [["1","2"],["3","4"]];
  const draft = {op: "power", active: "A", matrices: {A, B: [["0"]], b: [["0"],["0"]]}, calculated: true, options: {exponent: -2}};
  assert.deepEqual(readDraft(JSON.stringify(draft)), draft);
  assert.deepEqual(operationOptions("power", A, {exponent: 17}), {exponent: 2});
  assert.deepEqual(operationOptions("cofactor", A, {row: 8, column: 0}), {row: 2, column: 1});
});
