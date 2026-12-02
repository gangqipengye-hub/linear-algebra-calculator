export const LIMIT = 8;
const zero = [0n, 1n], one = [1n, 1n];
const fullWidth = s => s.normalize("NFKC").replace(/[−–﹣]/g, "-").replace(/⁄/g, "/");

function rational(n, d = 1n) {
  if (!d) throw Error("分母必须为非零数。");
  if (!n) return zero;
  if (d < 0n) { n = -n; d = -d; }
  let a = n < 0n ? -n : n, b = d;
  while (b) [a, b] = [b, a % b];
  return [n / a, d / a];
}
const add = (a,b) => rational(a[0]*b[1] + b[0]*a[1], a[1]*b[1]);
const sub = (a,b) => rational(a[0]*b[1] - b[0]*a[1], a[1]*b[1]);
const mul = (a,b) => rational(a[0]*b[0], a[1]*b[1]);
const div = (a,b) => rational(a[0]*b[1], a[1]*b[0]);
const neg = a => [-a[0], a[1]];
const nz = a => a[0] !== 0n;
const fmt = a => a[1] === 1n ? String(a[0]) : a[0] + "/" + a[1];
const formatted = m => m.map(row => row.map(fmt));
const col = (m,j) => m.map(row => row[j]);
const ident = n => Array.from({length:n}, (_,i) => Array.from({length:n}, (_,j) => i === j ? one : zero));
const subscript = n => String(n).replace(/\d/g, d => "₀₁₂₃₄₅₆₇₈₉"[Number(d)]);
const R = i => "R" + subscript(i+1);
const X = i => "x" + subscript(i+1);

function decimal(input) {
  const m = input.match(/^([+-]?)(\d+(?:\.\d*)?|\.\d+)(?:[eE]([+-]?\d+))?$/);
  if (!m) throw Error("请输入整数、小数、分数或科学计数法。");
  const exp = Number(m[3] || 0);
  if (Math.abs(exp) > 50) throw Error("科学计数法的指数范围为 −50 至 50。");
  const digits = m[2].replace(".", "");
  const scale = (m[2].split(".")[1] || "").length - exp;
  const n = (m[1] === "-" ? -1n : 1n) * BigInt(digits);
  return scale >= 0 ? rational(n, 10n ** BigInt(scale)) : rational(n * 10n ** BigInt(-scale));
}
export function number(s) {
  const token = fullWidth(String(s)).trim();
  if (!token || token.length > 40) throw Error("每格需要 1 至 40 个字符。");
  const pieces = token.split("/");
  if (pieces.length === 1) return decimal(token);
  if (pieces.length !== 2) throw Error("请用 a/b 输入分数。");
  return div(decimal(pieces[0]), decimal(pieces[1]));
}
export function validateGrid(m, label="矩阵", maxColumns=LIMIT) {
  if (!Array.isArray(m) || m.length < 1 || m.length > LIMIT || !Array.isArray(m[0]) || !m[0].length || m[0].length > maxColumns)
    throw Error(label + "支持 1 至 " + LIMIT + " 行、1 至 " + maxColumns + " 列。");
  return m.map((row,i) => {
    if (!Array.isArray(row) || row.length !== m[0].length) throw Error("第 " + (i+1) + " 行的列数与第一行不同，请补齐或删除多余的值。");
    return row.map((s,j) => {
      try {return number(s);}
      catch(e){throw Error(label + "第 " + (i+1) + " 行第 " + (j+1) + " 列有误。" + e.message);}
    });
  });
}
export function parseText(text, maxColumns=LIMIT) {
  const t = fullWidth(text).replace(/\r\n?/g,"\n")
    .replace(/\]\s*,?\s*\[/g,"\n").replace(/[\[\](){}⎡⎤⎣⎦⎢⎥]/g," ")
    .replace(/ *\/ */g, "/").replace(/[;；]/g,"\n");
  const matrix = [];
  for (const row of t.split("\n")) {
    if (!row.trim() && !row.includes("\t")) continue;
    const cells = [];
    for (const field of row.split(/[,、\t]/)) {
      if (!field.trim()) throw Error("第 " + (matrix.length + 1) + " 行第 " + (cells.length + 1) + " 列为空，请填写数值。");
      // Pipes mark a boundary, including when a pasted table puts one in its own field.
      cells.push(...field.split(/[\s│|]+/).filter(Boolean));
    }
    if (cells.length) matrix.push(cells);
  }
  if (!matrix.length) throw Error("请先输入矩阵。");
  validateGrid(matrix, "矩阵", maxColumns);
  return matrix;
}
export const operations = {
  det:{name:"行列式",formula:"det(A)",icon:"det"},
  cofactor:{name:"代数余子式",formula:"Cᵢⱼ",icon:"det",square:true},
  adjugate:{name:"伴随矩阵",formula:"adj(A)",icon:"rows",square:true},
  power:{name:"矩阵的幂",formula:"Aᵏ",icon:"multiply",square:true},
  cramer:{name:"克莱姆法则",formula:"xᵢ = Dᵢ/D",icon:"solve",square:true,second:"b"},
  inverse:{name:"逆矩阵",formula:"A⁻¹",icon:"inverse"},
  multiply:{name:"矩阵乘法",formula:"A × B",icon:"multiply",second:"B"},
  solve:{name:"线性方程组",formula:"Ax = b",icon:"solve",second:"b"},
  rank:{name:"矩阵的秩",formula:"rank(A)",icon:"rank"},
  nullspace:{name:"零空间",formula:"ker(A)",icon:"rows"},
  colspace:{name:"列空间",formula:"Col(A)",icon:"rows"},
  rref:{name:"行最简形",formula:"rref(A)",icon:"rows"},
  transpose:{name:"转置",formula:"Aᵀ",icon:"transpose"},
  add:{name:"矩阵加法",formula:"A + B",icon:"plus",second:"B"},
  subtract:{name:"矩阵减法",formula:"A − B",icon:"minus",second:"B"}
};

function eliminate(matrix, pivotColumns, reduced=true, recordSteps=true) {
  const m = matrix.map(row => row.slice()), pivots=[], steps=[];
  let product=one, swaps=0;
  for (let j=0;j<pivotColumns && pivots.length<m.length;j++) {
    const i=pivots.length, k=m.findIndex((row,r) => r>=i && nz(row[j]));
    if(k<0) continue;
    const actions=[];
    if(i!==k){[m[i],m[k]]=[m[k],m[i]]; swaps++; if (recordSteps) actions.push(R(i)+" ↔ "+R(k));}
    const p=m[i][j];
    product=mul(product,p);
    if(reduced && fmt(p)!=="1"){m[i]=m[i].map(v=>div(v,p));actions.push(R(i)+" ÷ ("+fmt(p)+")");}
    for(let r=reduced?0:i+1;r<m.length;r++){
      if(r===i || !nz(m[r][j])) continue;
      const f=div(m[r][j],m[i][j]);
      m[r]=m[r].map((v,c)=>sub(v,mul(f,m[i][c])));
      if (recordSteps) actions.push(R(r)+" ← "+R(r)+" − ("+fmt(f)+")"+R(i));
    }
    pivots.push(j);
    if (recordSteps) steps.push({title:"第 "+(j+1)+" 列取主元 "+fmt(p),body:actions.join("，") || "这一列已满足主元条件。",matrix:formatted(m)});
  }
  return {m,pivots,steps,product:swaps%2?neg(product):product,swaps};
}
const dot=(a,b)=>a.reduce((s,v,i)=>add(s,mul(v,b[i])),zero);
const freeColumns = (columns, pivots) => Array.from({length: columns}, (_, j) => j).filter(j => !pivots.includes(j));
const transpose = matrix => matrix[0].map((_, j) => col(matrix, j));
const multiply = (left, right) => {
  const columns = transpose(right);
  return left.map(row => columns.map(column => dot(row, column)));
};
const scalarResult = (value, steps) => ({kind: "scalar", value: String(value), steps});
const matrixResult = (matrix, steps) => ({kind: "matrix", matrix: formatted(matrix), steps});
export const POWER_LIMIT = 16;

function determinant(matrix) {
  const size = matrix.length;
  const { pivots, product } = eliminate(matrix, size, false, false);
  return pivots.length === size ? product : zero;
}

function cofactor(matrix, row, column) {
  const minor = matrix.filter((_, i) => i !== row).map(values => values.filter((_, j) => j !== column));
  const value = determinant(minor);
  const sign = (row + column) % 2 ? -1 : 1;
  return { minor, determinant: value, sign, value: sign < 0 ? neg(value) : value };
}

function inverseByElimination(A) {
  const I = ident(A.length);
  return eliminate(A.map((row, i) => row.concat(I[i])), A.length);
}

function matrixPower(A, exponent) {
  if (!Number.isInteger(exponent) || Math.abs(exponent) > POWER_LIMIT) {
    throw Error("指数必须是 −" + POWER_LIMIT + " 到 " + POWER_LIMIT + " 的整数。");
  }
  const formula = "A^" + (exponent < 0 ? "(" + exponent + ")" : exponent);
  const steps = [];
  let base = A;
  if (exponent < 0) {
    const inverse = inverseByElimination(A);
    steps.push(...inverse.steps);
    if (inverse.pivots.length !== A.length) {
      return { kind: "message", value: "负整数幂不存在", detail: "矩阵 A 不可逆，无法计算负整数幂。", formula, steps };
    }
    base = inverse.m.map(row => row.slice(A.length));
    steps.push({title: "求逆矩阵", body: "将负整数幂转成 (A⁻¹)^" + (-exponent) + "。", matrix: formatted(base)});
  }
  let result = ident(A.length);
  if (exponent === 0) steps.push({title: "零次幂", body: "方阵的零次幂等于同阶单位矩阵。"});
  let factor = 1, accumulated = 0;
  for (let remaining = Math.abs(exponent); remaining > 0; remaining = Math.floor(remaining / 2)) {
    if (remaining % 2) {
      result = multiply(result, base);
      steps.push({title: "乘入当前因子", body: "已累计 " + accumulated + " 次，乘入 " + factor + " 次幂。", matrix: formatted(result)});
      accumulated += factor;
    }
    if (remaining > 1) {
      base = multiply(base, base);
      steps.push({title: "平方", body: "用两份 " + factor + " 次幂得到 " + (factor * 2) + " 次幂。", matrix: formatted(base)});
      factor *= 2;
    }
  }
  return { ...matrixResult(result, steps), formula };
}

function cramer(A, b) {
  const D = determinant(A);
  const steps = [{title: "计算系数行列式 D", body: "D = det(A) = " + fmt(D), matrix: formatted(A)}];
  if (!nz(D)) return {kind: "message", value: "克莱姆法则不适用", detail: "D = 0。可用「线性方程组」判断是无解还是有无穷多解。", steps};
  const expressions = A[0].map((_, j) => {
    const replaced = A.map((row, i) => row.map((value, k) => k === j ? b[i][0] : value));
    const numerator = determinant(replaced);
    const Dj = "D" + subscript(j + 1);
    const solution = fmt(div(numerator, D));
    steps.push({title: "用 b 替换第 " + (j + 1) + " 列", body: Dj + " = " + fmt(numerator) + "，" + X(j) + " = " + Dj + "/D = " + solution, matrix: formatted(replaced)});
    return X(j) + " = " + solution;
  });
  return {kind: "solution", value: "唯一解", expressions, detail: "D ≠ 0，每个未知数由替换列后的行列式除以 D 得到。", steps};
}

function subspace(op, A) {
  const columns = A[0].length;
  const kernel = op === "nullspace";
  const { m, pivots, steps } = eliminate(A, columns, kernel);
  let vectors, detail;
  if (kernel) {
    const free = freeColumns(columns, pivots);
    vectors = free.map(column => {
      const vector = Array(columns).fill(zero);
      vector[column] = one;
      pivots.forEach((pivot, row) => { vector[pivot] = neg(m[row][column]); });
      return vector;
    });
    detail = free.length ? "这些基向量的全部线性组合构成 Ax = 0 的解集。" : "Ax = 0 只有零解，零空间的基为空集。";
    steps.push({ title: "求齐次方程组的基础解系", body: free.length
      ? "自由变量为 " + free.map(X).join("、") + "。依次将一个自由变量设为 1，其余设为 0，解出主元变量。"
      : "每列都有主元，所有未知量都等于 0。" });
  } else {
    vectors = pivots.map(j => col(A, j));
    detail = pivots.length ? "这些基向量张成矩阵 A 的列空间。" : "所有列都是零向量，列空间的基为空集。";
    steps.push({ title: "从原矩阵取基向量", body: pivots.length
      ? "主元位于第 " + pivots.map(j => j + 1).join("、") + " 列。按相同列号取原矩阵 A 的列向量。"
      : "矩阵没有主元列，列空间只含零向量。" });
  }
  return { kind: "basis", value: "维数 " + vectors.length, vectors: formatted(vectors), detail, steps };
}
const vectorText = (vector, i) => "v" + subscript(i + 1) + " = (" + vector.join(", ") + ")ᵀ";
export const basisLines = result => result.vectors.length ? result.vectors.map(vectorText) : ["基为空集 ∅"];

function parameterExpression(constant, terms) {
  const parts=[];
  if(nz(constant)) parts.push(fmt(constant));
  terms.forEach(([v,name])=>{
    if(!nz(v))return;
    const negative=v[0]<0n, abs=fmt(negative?neg(v):v);
    const term=(abs==="1"?"":abs+"·")+name;
    if(!parts.length)parts.push((negative?"−":"")+term);
    else parts.push((negative?" − ":" + ")+term);
  });
  return parts.join("") || "0";
}
export function calculate(op, rawA, rawB, options = {}) {
  if(!Object.hasOwn(operations,op))throw Error("请选择运算。");
  const A=validateGrid(rawA,"矩阵 A "), rows=A.length, cols=A[0].length;
  const {second, square} = operations[op];
  if((square||op==="det"||op==="inverse") && rows!==cols)throw Error("此运算需要方阵。请将矩阵 A 的行数和列数设为相同。");
  const B=second ? validateGrid(rawB,second==="b"?"向量 b ":"矩阵 B ") : null;
  const scalar=scalarResult, matrix=matrixResult;
  if (op === "cofactor") {
    const { row = 1, column = 1 } = options;
    if (!Number.isInteger(row) || !Number.isInteger(column) || row < 1 || column < 1 || row > rows || column > cols) {
      throw Error("请选择矩阵范围内的行与列。");
    }
    const result = cofactor(A, row - 1, column - 1);
    const { minor, sign, value } = result;
    const steps = [{title: "删去指定行列", body: "删去第 " + row + " 行、第 " + column + " 列。", ...(minor.length ? {matrix: formatted(minor)} : {})},
      {title: "乘上符号因子", body: (minor.length ? "子矩阵行列式为 " + fmt(result.determinant) + "。" : "空矩阵的行列式按约定取 1。") + sign + " × (" + fmt(result.determinant) + ") = " + fmt(value)}];
    return {...scalar(fmt(value), steps), formula: "C" + subscript(row) + "," + subscript(column), detail: "第 " + row + " 行、第 " + column + " 列的代数余子式。"};
  }
  if (op === "adjugate") {
    const cofactors = A.map((row, i) => row.map((_, j) => cofactor(A, i, j).value));
    return matrix(transpose(cofactors), [
      {title: "计算代数余子式矩阵", body: "在每个位置删去对应行列，对子矩阵行列式乘符号因子。", matrix: formatted(cofactors)},
      {title: "转置余子式矩阵", body: "转置后的矩阵就是 adj(A)。"}
    ]);
  }
  if (op === "power") return matrixPower(A, options.exponent ?? 2);
  if (op === "nullspace" || op === "colspace") return subspace(op, A);
  if(op==="det"){
    const e=eliminate(A,cols,false);
    const d=e.pivots.length===rows?e.product:zero;
    const start={title:"化为上三角矩阵",body:"行倍加保持行列式的值，每次交换两行会改变符号。"};
    const last={title:"计算对角线乘积",body:(e.swaps%2?"−(":"(")+e.m.map((row,i)=>fmt(row[i])).join(" × ")+") = "+fmt(d)};
    return scalar(fmt(d),[start,...e.steps,last]);
  }
  if(op==="inverse"){
    const e=inverseByElimination(A);
    if(e.pivots.length!==rows) return {kind:"message",value:"不可逆",detail:"秩为 "+e.pivots.length+"，小于矩阵阶数 "+rows+"。",steps:e.steps};
    return matrix(e.m.map(row=>row.slice(cols)),[{title:"构造增广矩阵 [A | I]",body:"对两部分同步做初等行变换。"},...e.steps,{title:"取出右半部分",body:"左半部分为单位矩阵，右半部分就是 A 的逆矩阵。"}]);
  }
  if(op==="rank" || op==="rref"){
    const e=eliminate(A,cols,op==="rref");
    const last={title:"数出主元",body:e.pivots.length?"主元位于第 "+e.pivots.map(c=>c+1).join("、")+" 列。":"矩阵的所有元素都为 0。"};
    return op==="rank"?scalar(e.pivots.length,[...e.steps,last]):matrix(e.m,[...e.steps,last]);
  }
  if(op==="transpose")return matrix(transpose(A),[{title:"交换行与列",body:"将 A 的第 i 行写入结果的第 i 列。"}]);
  if(op==="multiply"){
    if(cols!==B.length)throw Error("A 的列数必须等于 B 的行数。当前为 "+cols+" 和 "+B.length+"。");
    const C=multiply(A,B);
    return matrix(C,[{title:"确认乘法维度",body:rows+" × "+cols+" 乘以 "+B.length+" × "+B[0].length+"，结果有 "+rows+" 行 "+B[0].length+" 列。"},
      {title:"计算第一行第一列",body:A[0].map((v,i)=>"("+fmt(v)+") × ("+fmt(B[i][0])+")").join(" + ")+" = "+fmt(C[0][0])},
      {title:"逐项计算",body:"每个结果元素都是 A 对应行与 B 对应列的点积。"}]);
  }
  if(op==="add"||op==="subtract"){
    if(rows!==B.length||cols!==B[0].length)throw Error("矩阵 A 与 B 的行数、列数必须分别相等。");
    const f=op==="add"?add:sub;
    return matrix(A.map((row,i)=>row.map((v,j)=>f(v,B[i][j]))),[{title:"按相同位置配对",body:"第 i 行第 j 列的两个元素依次"+(op==="add"?"相加。":"相减（A 减 B）。")}]);
  }
  if(B.length!==rows||B[0].length!==1)throw Error("向量 b 应有 "+rows+" 行、1 列。");
  if(op==="cramer") return cramer(A,B);
  const e=eliminate(A.map((r,i)=>r.concat(B[i])),cols);
  const steps=[{title:"构造增广矩阵 [A | b]",body:"前面的列是各未知量的系数，最后一列是方程右侧的常数。"},...e.steps];
  const bad=e.m.find(r=>r.slice(0,cols).every(v=>!nz(v)) && nz(r[cols]));
  if(bad)return {kind:"message",value:"无解",detail:"消元后得到矛盾等式 0 = "+fmt(bad[cols])+"。",steps};
  const free=freeColumns(cols,e.pivots);
  const expressions=[];
  for(let j=0;j<cols;j++){
    const r=e.pivots.indexOf(j);
    const val=r<0?"t"+subscript(free.indexOf(j)+1):parameterExpression(e.m[r][cols],free.map((c,i)=>[neg(e.m[r][c]),"t"+subscript(i+1)]));
    expressions.push(X(j)+" = "+val);
  }
  const detail=free.length?"t"+(free.length===1?"₁":"₁ … t"+subscript(free.length))+" 可取任意实数。":"各未知数均有唯一确定的值。";
  steps.push({title:free.length?"引入自由参数":"读出解向量",body:detail});
  return {kind:"solution",value:free.length?"无穷多解":"唯一解",expressions,detail,steps};
}
export function asText(op,result){
  const formula = result.formula || operations[op].formula;
  if (result.kind === "basis") return [formula + " · " + result.value, ...basisLines(result), result.detail].join("\n");
  const value=result.matrix?result.matrix.map(r=>r.join("\t")).join("\n"):result.value;
  return formula+(result.matrix?" =\n":" = ")+value+(result.expressions?"\n"+result.expressions.join("\n"):"")+(result.detail?"\n"+result.detail:"");
}
