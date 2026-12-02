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
  let t = fullWidth(text).trim().replace(/\r\n?/g,"\n")
    .replace(/\]\s*,?\s*\[/g,"\n").replace(/[\[\](){}⎡⎤⎣⎦⎢⎥│|]/g," ")
    .replace(/\s*\/\s*/g, "/").replace(/[;；]/g,"\n");
  if (!t.trim()) throw Error("请先输入矩阵。");
  const matrix = t.split("\n").map(r=>r.trim()).filter(Boolean).map(r=>r.split(/[,，、\s]+/).filter(Boolean));
  validateGrid(matrix, "矩阵", maxColumns);
  return matrix;
}
export const operations = {
  det:{name:"行列式",formula:"det(A)",icon:"det"},
  inverse:{name:"逆矩阵",formula:"A⁻¹",icon:"inverse"},
  multiply:{name:"矩阵乘法",formula:"A × B",icon:"multiply",second:"B"},
  solve:{name:"线性方程组",formula:"Ax = b",icon:"solve",second:"b"},
  rank:{name:"矩阵的秩",formula:"rank(A)",icon:"rank"},
  rref:{name:"行最简形",formula:"rref(A)",icon:"rows"},
  transpose:{name:"转置",formula:"Aᵀ",icon:"transpose"},
  add:{name:"矩阵加法",formula:"A + B",icon:"plus",second:"B"},
  subtract:{name:"矩阵减法",formula:"A − B",icon:"minus",second:"B"}
};

function eliminate(matrix, pivotColumns, reduced=true) {
  const m = matrix.map(row => row.slice()), pivots=[], steps=[];
  let product=one, swaps=0;
  for (let j=0;j<pivotColumns && pivots.length<m.length;j++) {
    const i=pivots.length, k=m.findIndex((row,r) => r>=i && nz(row[j]));
    if(k<0) continue;
    const actions=[];
    if(i!==k){[m[i],m[k]]=[m[k],m[i]]; swaps++; actions.push(R(i)+" ↔ "+R(k));}
    const p=m[i][j];
    product=mul(product,p);
    if(reduced && fmt(p)!=="1"){m[i]=m[i].map(v=>div(v,p));actions.push(R(i)+" ÷ ("+fmt(p)+")");}
    for(let r=reduced?0:i+1;r<m.length;r++){
      if(r===i || !nz(m[r][j])) continue;
      const f=div(m[r][j],m[i][j]);
      m[r]=m[r].map((v,c)=>sub(v,mul(f,m[i][c])));
      actions.push(R(r)+" ← "+R(r)+" − ("+fmt(f)+")"+R(i));
    }
    pivots.push(j);
    steps.push({title:"第 "+(j+1)+" 列取主元 "+fmt(p),body:actions.join("，") || "这一列已满足主元条件。",matrix:formatted(m)});
  }
  return {m,pivots,steps,product:swaps%2?neg(product):product,swaps};
}
const dot=(a,b)=>a.reduce((s,v,i)=>add(s,mul(v,b[i])),zero);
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
export function calculate(op, rawA, rawB) {
  if(!Object.hasOwn(operations,op))throw Error("请选择运算。");
  const A=validateGrid(rawA,"矩阵 A "), rows=A.length, cols=A[0].length;
  const B=operations[op].second ? validateGrid(rawB,op==="solve"?"向量 b ":"矩阵 B ") : null;
  if((op==="det"||op==="inverse") && rows!==cols)throw Error("此运算需要方阵。请将矩阵 A 的行数和列数设为相同。");
  const scalar=(v,steps)=>({kind:"scalar",value:String(v),steps});
  const matrix=(m,steps)=>({kind:"matrix",matrix:formatted(m),steps});
  if(op==="det"){
    const e=eliminate(A,cols,false);
    const d=e.pivots.length===rows?e.product:zero;
    const start={title:"化为上三角矩阵",body:"行倍加保持行列式的值，每次交换两行会改变符号。"};
    const last={title:"计算对角线乘积",body:(e.swaps%2?"−(":"(")+e.m.map((row,i)=>fmt(row[i])).join(" × ")+") = "+fmt(d)};
    return scalar(fmt(d),[start,...e.steps,last]);
  }
  if(op==="inverse"){
    const e=eliminate(A.map((row,i)=>row.concat(ident(rows)[i])),cols);
    if(e.pivots.length!==rows) return {kind:"message",value:"不可逆",detail:"秩为 "+e.pivots.length+"，小于矩阵阶数 "+rows+"。",steps:e.steps};
    return matrix(e.m.map(row=>row.slice(cols)),[{title:"构造增广矩阵 [A | I]",body:"对两部分同步做初等行变换。"},...e.steps,{title:"取出右半部分",body:"左半部分为单位矩阵，右半部分就是 A 的逆矩阵。"}]);
  }
  if(op==="rank" || op==="rref"){
    const e=eliminate(A,cols,op==="rref");
    const last={title:"数出主元",body:e.pivots.length?"主元位于第 "+e.pivots.map(c=>c+1).join("、")+" 列。":"矩阵的所有元素都为 0。"};
    return op==="rank"?scalar(e.pivots.length,[...e.steps,last]):matrix(e.m,[...e.steps,last]);
  }
  if(op==="transpose")return matrix(A[0].map((_,j)=>col(A,j)),[{title:"交换行与列",body:"将 A 的第 i 行写入结果的第 i 列。"}]);
  if(op==="multiply"){
    if(cols!==B.length)throw Error("A 的列数必须等于 B 的行数。当前为 "+cols+" 和 "+B.length+"。");
    const C=A.map(row=>B[0].map((_,j)=>dot(row,col(B,j))));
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
  const e=eliminate(A.map((r,i)=>r.concat(B[i])),cols);
  const steps=[{title:"构造增广矩阵 [A | b]",body:"前面的列是各未知量的系数，最后一列是方程右侧的常数。"},...e.steps];
  const bad=e.m.find(r=>r.slice(0,cols).every(v=>!nz(v)) && nz(r[cols]));
  if(bad)return {kind:"message",value:"无解",detail:"消元后得到矛盾等式 0 = "+fmt(bad[cols])+"。",steps};
  const free=Array.from({length:cols},(_,i)=>i).filter(j=>!e.pivots.includes(j));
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
  const value=result.matrix?result.matrix.map(r=>r.join("\t")).join("\n"):result.value;
  return operations[op].formula+(result.matrix?" =\n":" = ")+value+(result.expressions?"\n"+result.expressions.join("\n"):"")+(result.detail?"\n"+result.detail:"");
}
