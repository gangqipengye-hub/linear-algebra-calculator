import test from "node:test";
import assert from "node:assert/strict";
import {calculate as calc, number, parseText, validateGrid} from "../dist/js/math.js";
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
