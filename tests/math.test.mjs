import test from "node:test";
import assert from "node:assert/strict";
import {asText, calculate as calc, number, parseText, spectrumAreaAt, validateGrid} from "../dist/js/math.js";

const values = entries => entries.map(entry => entry.text);

test("二阶特征分析精确生成特征多项式、特征空间与 AP = PD", () => {
  const result = calc("eigen2", [[2, 1], [0, 1]]);
  assert.equal(result.polynomial.text, "λ²-3λ+2");
  assert.deepEqual(result.roots.map(root => root.value.text), ["2", "1"]);
  assert.deepEqual(result.roots.map(root => values(root.vectors[0])), [["1", "0"], ["1", "-1"]]);
  assert.deepEqual(result.roots.map(root => root.shifted.map(values)), [[["0", "1"], ["0", "-1"]], [["1", "1"], ["0", "0"]]]);
  const {P, D, AP, PD, verified} = result.diagonalization;
  assert.deepEqual(P.map(values), [["1", "1"], ["0", "-1"]]);
  assert.deepEqual(D.map(values), [["2", "0"], ["0", "1"]]);
  assert.deepEqual(AP.map(values), [["2", "1"], ["0", "-1"]]);
  assert.deepEqual(AP, PD);
  assert.equal(verified, true);
  assert.match(asText("eigen2", result), /AP =\n2\t1\n0\t-1\nPD =\n2\t1\n0\t-1\nAP = PD/);
  assert.throws(() => calc("eigen2", [[1, 2, 3], [4, 5, 6]]), /2 × 2/);
});

test("二阶特征分析保留分数、根式和复数", () => {
  const cases = [
    {A: [[0, "1/2"], ["1/8", 0]], roots: ["1/4", "-1/4"], polynomial: "λ²-1/16"},
    {A: [[0, 2], [1, 0]], roots: ["√(2)", "-√(2)"], polynomial: "λ²-2"},
    {A: [[0, -1], [1, 0]], roots: ["i", "-i"], polynomial: "λ²+1"},
    {A: [[0, -2], [1, 0]], roots: ["i√(2)", "-i√(2)"], polynomial: "λ²+2"}
  ];
  for (const {A, roots, polynomial} of cases) {
    const result = calc("eigen2", A);
    assert.deepEqual(result.roots.map(root => root.value.text), roots);
    assert.equal(result.polynomial.text, polynomial);
    assert.equal(result.diagonalization.verified, true);
    assert.deepEqual(result.diagonalization.AP, result.diagonalization.PD);
  }
  const rotation = calc("eigen2", [[0, -1], [1, 0]]);
  assert.equal(rotation.value, "可复对角化");
  assert.deepEqual(rotation.graph.directions, []);
});

test("二阶特征分析用特征空间维数区分重根矩阵", () => {
  const scalar = calc("eigen2", [[2, 0], [0, 2]]);
  assert.equal(scalar.value, "可实对角化");
  assert.equal(scalar.roots[0].multiplicity, 2);
  assert.deepEqual(scalar.roots[0].vectors.map(values), [["1", "0"], ["0", "1"]]);
  assert.equal(scalar.diagonalization.verified, true);
  const jordan = calc("eigen2", [[2, 1], [0, 2]]);
  assert.equal(jordan.value, "不可对角化");
  assert.equal(jordan.roots[0].multiplicity, 2);
  assert.deepEqual(jordan.roots[0].vectors.map(values), [["1", "0"]]);
  assert.equal(jordan.diagonalization, null);
});

test("图解按当前进度精确计算面积倍率和方向", () => {
  const stretch = calc("eigen2", [[2, 1], [0, 1]]);
  assert.deepEqual(spectrumAreaAt(stretch, 0), {text: "1", orientation: "preserved"});
  assert.deepEqual(spectrumAreaAt(stretch, 25), {text: "5/4", orientation: "preserved"});
  assert.deepEqual(spectrumAreaAt(stretch, 100), {text: "2", orientation: "preserved"});

  const reflection = calc("eigen2", [[-1, 0], [0, 1]]);
  assert.deepEqual(spectrumAreaAt(reflection, 50), {text: "0", orientation: "degenerate"});
  assert.deepEqual(spectrumAreaAt(reflection, 75), {text: "1/2", orientation: "reversed"});

  const large = calc("eigen2", [["1e50", 0], [0, 2]]);
  assert.equal(spectrumAreaAt(large, 100).text, String(2n * 10n ** 50n));
});

test("代数余子式使用指定行列和符号；一阶空子式取 1", () => {
  const result = calc("cofactor", [["1/2", 2], ["3/4", 4]], undefined, {row: 1, column: 2});
  assert.equal(result.value, "-3/4");
  assert.deepEqual(result.steps[0].matrix, [["3/4"]]);
  assert.match(asText("cofactor", result), /^C₁,₂ = -3\/4/);
  assert.equal(calc("cofactor", [[0]]).value, "1");
  assert.throws(() => calc("cofactor", [[1]], undefined, {row: 2, column: 1}), /范围/);
});

test("伴随矩阵转置余子式，保留奇异矩阵的非零结果", () => {
  const A = [[1,2],[3,6]];
  const result = calc("adjugate", A);
  assert.deepEqual(result.steps[0].matrix, [["6","-3"],["-2","1"]]);
  assert.deepEqual(result.matrix, [["6","-2"],["-3","1"]]);
  assert.deepEqual(calc("multiply", A, result.matrix).matrix, [["0","0"],["0","0"]]);
  assert.deepEqual(calc("adjugate", [[0]]).matrix, [["1"]]);
  assert.throws(() => calc("adjugate", [[1,2]]), /方阵/);
});

test("矩阵整数幂处理正幂、零次幂和负幂", () => {
  const A = [["1/2",1],[0,"1/2"]];
  const power = exponent => calc("power", A, undefined, {exponent});
  assert.deepEqual(power(3).matrix, [["1/8","3/4"],["0","1/8"]]);
  assert.deepEqual(power(0).matrix, [["1","0"],["0","1"]]);
  assert.deepEqual(power(-2).matrix, [["4","-16"],["0","4"]]);
  assert.match(asText("power", power(-2)), /^A\^\(-2\) =/);
  assert.equal(calc("power", [[0]], undefined, {exponent: -1}).value, "负整数幂不存在");
  assert.throws(() => power(17), /整数/);
  assert.throws(() => power(0.5), /整数/);
});

test("克莱姆法则逐列替换并给出精确解，零行列式时不做除法", () => {
  const A = [[2,1],[1,-1]], b = [["3/2"],["1/2"]];
  const result = calc("cramer", A, b);
  assert.deepEqual(result.expressions, ["x₁ = 2/3", "x₂ = 1/6"]);
  assert.deepEqual(result.steps[1].matrix, [["3/2","1"],["1/2","-1"]]);
  assert.deepEqual(result.steps[2].matrix, [["2","3/2"],["1","1/2"]]);
  assert.equal(calc("cramer", [[1,2],[2,4]], [[3],[6]]).value, "克莱姆法则不适用");
  assert.throws(() => calc("cramer", A, [[1]]), /向量 b/);
});
const A=[[2,1,0],[1,3,1],[0,1,2]];
test("分数、小数和科学计数法保留精确值",()=>{
  assert.deepEqual(number("−.125"),[-1n,8n]);assert.deepEqual(number("1.2e-2"),[3n,250n]);
  assert.deepEqual(number("０．５／２"),[1n,4n]);
  assert.equal(calc("add",[["0.1"]],[["0.2"]]).matrix[0][0],"3/10");
});
test("换行、电子表格和嵌套矩阵文本",()=>{
  assert.deepEqual(parseText("[[1, -2], [3, 4]]"),[["1","-2"],["3","4"]]);
  assert.deepEqual(parseText("1/2\t0；−1\t2"),[["1/2","0"],["-1","2"]]);
  assert.throws(()=>parseText("1 2\n3"),/列数/);assert.throws(()=>parseText("3 x"),/第 2 列/);
});
test("按位置报告空格、零分母和过大矩阵",()=>{
  assert.throws(()=>validateGrid([[""]]),/第 1 行第 1 列/);assert.throws(()=>number("1/0"),/分母/);
  assert.throws(()=>number("1e100000"));assert.throws(()=>validateGrid([Array(9).fill("0")]),/8/);
});
test("数值输入错误保留原提示并附带矩阵与零基坐标", () => {
  const invalid = [[1, 2], [3, "1/0"]];
  for (const [label, matrix] of [["矩阵 A ", "矩阵 A"], ["矩阵 B ", "矩阵 B"], ["向量 b ", "向量 b"]]) {
    assert.throws(() => validateGrid(invalid, label), error => {
      assert.equal(error.message, label + "第 2 行第 2 列有误。分母必须为非零数。");
      assert.equal(error.matrix, matrix);
      assert.deepEqual(error.cell, {row: 1, column: 1});
      return true;
    });
  }
  assert.throws(() => calc("add", [[1]], [[""]]), error => {
    assert.equal(error.matrix, "矩阵 B");
    assert.deepEqual(error.cell, {row: 0, column: 0});
    assert.match(error.message, /每格需要 1 至 40 个字符/);
    return true;
  });
});
test("行列式含换行符号、奇异、小数与一阶",()=>{
  assert.equal(calc("det",A).value,"8");assert.equal(calc("det",[[0,2],[3,4]]).value,"-6");
  assert.equal(calc("det",[[0,0],[2,2]]).value,"0");assert.equal(calc("det",[["0.001"]]).value,"1/1000");
  assert.throws(()=>calc("det",[[1,2,3]]),/方阵/);
});
test("高阶行列式与精确逆矩阵复合",()=>{
  const m=[[0,2,1,1],[1,2,3,0],[0,0,-2,0],[1,0,0,0]],inv=calc("inverse",m).matrix;
  assert.equal(calc("det",m).value,"4");
  assert.deepEqual(calc("multiply",m,inv).matrix,[["1","0","0","0"],["0","1","0","0"],["0","0","1","0"],["0","0","0","1"]]);
});
test("奇异矩阵不可逆",()=>assert.equal(calc("inverse",[[1,2],[2,4]]).value,"不可逆"));
test("非方阵秩与行最简形",()=>{
  assert.equal(calc("rank",[[0,1,2],[0,2,4]]).value,"1");
  assert.deepEqual(calc("rref",[[0,2,4],[0,1,2]]).matrix,[["0","1","2"],["0","0","0"]]);
  assert.equal(calc("rank",[[0,0],[0,0]]).value,"0");
});
test("矩阵加、减、乘、转置以及不兼容的维度",()=>{
  assert.deepEqual(calc("subtract",[[1,2]],[[3,1]]).matrix,[["-2","1"]]);
  assert.deepEqual(calc("multiply",[[1,2,3],[0,-1,2]],[[2,0],[1,3],[4,-1]]).matrix,[["16","3"],["7","-5"]]);
  assert.deepEqual(calc("transpose",[[1,2]]).matrix,[["1"],["2"]]);
  assert.throws(()=>calc("multiply",[[1,2]],[[1]]),/列数/);assert.throws(()=>calc("add",[[1,2]],[[1]]));
});
test("唯一解与超定一致系统",()=>{
  assert.deepEqual(calc("solve",[[2,1],[1,-1]],[[5],[1]]).expressions,["x₁ = 2","x₂ = 1"]);
  assert.deepEqual(calc("solve",[[1],[2]],[[3],[6]]).expressions,["x₁ = 3"]);
});
test("矛盾行与零方程",()=>{
  assert.equal(calc("solve",[[1],[0]],[[0],[1]]).value,"无解");
  assert.equal(calc("solve",[[0]],[[0]]).expressions[0],"x₁ = t₁");
});
test("自由变量与参数解",()=>{
  assert.deepEqual(calc("solve",[[1,1,0],[0,1,1]],[[3],[4]]).expressions,["x₁ = -1 + t₁","x₂ = 4 − t₁","x₃ = t₁"]);
  assert.deepEqual(calc("solve",[[0,2,4,0]],[[6]]).expressions,["x₁ = t₁","x₂ = 3 − 2·t₂","x₃ = t₂","x₄ = t₃"]);
});

test("表格中显式的空单元格应提示原位置", () => {
  for (const [text, position] of [
    ["\t2\n\t3", /第 1 行第 1 列为空/],
    ["1\t2\t3\n4\t\t6", /第 2 行第 2 列为空/],
    ["1, 2,\n3, 4,", /第 1 行第 3 列为空/],
    ["1 2， ，4", /第 1 行第 3 列为空/]
  ]) assert.throws(() => parseText(text), position);
  assert.deepEqual(parseText(" 1 / 2\t−3\r\n 4\t 5\r\n"), [["1/2","-3"],["4","5"]]);
  assert.throws(() => parseText("1/\n2"), /第 1 行第 1 列/);
});

test("零空间以精确分数给出每个自由变量的基向量", () => {
  const A = [[1,2,0,-1],[0,0,2,1]];
  const result = calc("nullspace", A);
  assert.deepEqual(result.vectors, [["-2","1","0","0"],["1","0","-1/2","1"]]);
  assert.match(asText("nullspace", result), /v₂ = \(1, 0, -1\/2, 1\)ᵀ/);
});

test("列空间按主元列号从原矩阵提取基，包括消元换行的情况", () => {
  const result = calc("colspace", [[0,0,2],[3,6,1]]);
  assert.deepEqual(result.vectors, [["0","3"],["2","1"]]);
  assert.match(result.steps.at(-1).body, /第 1、3 列/);
});

test("零维空间的基为空，零矩阵的零空间基为标准基", () => {
  for (const [op, A] of [["nullspace", [[1],[2]]], ["colspace", [[0,0],[0,0]]]]) {
    const result = calc(op, A);
    assert.deepEqual(result.vectors, []);
    assert.match(asText(op, result), /维数 0\n基为空集 ∅/);
  }
  assert.deepEqual(calc("nullspace", [[0,0]]).vectors, [["1","0"],["0","1"]]);
});

test("矩形与边界尺寸矩阵满足秩与零度关系，零空间基代回均为零", () => {
  for (const [rows, cols] of [[1,1],[1,8],[8,1],[3,7],[7,3],[8,8]]) {
    const A = Array.from({length: rows}, (_, i) => Array.from({length: cols}, (_, j) => (i + 2*j) % 3 - 1));
    const kernel = calc("nullspace", A).vectors;
    const image = calc("colspace", A).vectors;
    assert.equal(cols, kernel.length + image.length);
    assert.equal(image.length, Number(calc("rank", A).value));
    if (kernel.length) assert.equal(Number(calc("rank", kernel).value), kernel.length);
    if (image.length) assert.equal(Number(calc("rank", image).value), image.length);
    for (const vector of kernel) {
      assert.deepEqual(calc("multiply", A, vector.map(value => [value])).matrix, Array.from({length: rows}, () => ["0"]));
    }
  }
});

test("粘贴的分数矩阵保留基础解系、原主元列与秩零度关系", () => {
  const A = parseText("0\t0\t1 / 2\t-1/3\n1.5, 1.5, 0, 2.5e-1\n3 3 0.5 1/6");
  const kernel = calc("nullspace", A);
  const image = calc("colspace", A);
  const rank = Number(calc("rank", A).value);

  assert.deepEqual(kernel.vectors, [["-1", "1", "0", "0"], ["-1/6", "0", "2/3", "1"]]);
  assert.deepEqual(image.vectors, [["0", "3/2", "3"], ["1/2", "0", "1/2"]]);
  assert.equal(image.vectors.length, rank);
  assert.equal(rank + kernel.vectors.length, A[0].length);
  for (const vector of kernel.vectors) {
    assert.deepEqual(calc("multiply", A, vector.map(value => [value])).matrix, [["0"], ["0"], ["0"]]);
  }
});


test("分数消元快速路径满足伴随矩阵恒等式（含换行、奇异与八阶边界）", () => {
  const samples = [
    [["0","2/3","1/2"],["3/5","1","-2/7"],["1/4","-1/3","2"]],
    [["1/3","2/5","4/7"],["1/3","2/5","4/7"],["0","1","2"]],
    Array.from({length:8}, (_,i) => Array.from({length:8}, (_,j) => i===j ? "2/3" : j===i+1 ? "1/5" : "0"))
  ];
  for (const A of samples) {
    const adj = calc("adjugate", A);
    const d = calc("det", A).value;
    assert.deepEqual(calc("multiply", A, adj.matrix).matrix,
      A.map((row,i) => row.map((_,j) => i===j ? d : "0")));
    assert.deepEqual(calc("multiply", adj.matrix, A).matrix,
      A.map((row,i) => row.map((_,j) => i===j ? d : "0")));
    if (d !== "0") {
      const b = A.map((_,i) => [String(i+1)]);
      assert.deepEqual(calc("cramer", A, b).expressions, calc("solve", A, b).expressions);
    }
  }
  assert.deepEqual(calc("adjugate", [[0]]).matrix, [["1"]]);
});

test("余子式精确处理多次换行及奇异分数矩阵的非零伴随矩阵", () => {
  const swaps = [[0,2,1,1],[0,0,3,2],[4,1,2,3],[4,3,3,4]];
  // The 3 × 3 minor needs two pivot-row swaps; its sole nonzero
  // permutation product is 2 × 3 × 4 with positive sign.
  assert.equal(calc("cofactor", swaps, undefined, {row: 4, column: 4}).value, "24");

  const singular = [[0,"1/2","1/3"],[0,"3/2",1],["2/5","1/7","1/11"]];
  assert.equal(calc("det", singular).value, "0");
  // A × adj(A) = 0 alone cannot distinguish the correct nonzero adjugate
  // from an all-zero result for this rank-two matrix.
  assert.deepEqual(calc("adjugate", singular).matrix, [
    ["-1/154","1/462","0"],
    ["2/5","-2/15","0"],
    ["-3/5","1/5","0"]
  ]);
});
