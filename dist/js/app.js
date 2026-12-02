import { LIMIT, operations, calculate, validateGrid, parseText, asText } from "./math.js";
import { icon, hydrateIcons } from "./icons.js";
import { openScanner } from "./scanner-ui.js";

const $=id=>document.getElementById(id);
export const esc=v=>String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const list=(n,fn)=>Array.from({length:n},(_,i)=>fn(i));
const zeros=(rows,cols)=>list(rows,()=>list(cols,()=>"0"));
const duplicate=m=>m.map(r=>r.slice());
const samples=[
  {name:"对称矩阵的行列式",op:"det",desc:"三阶方阵 · 整数",A:[["2","1","0"],["1","3","1"],["0","1","2"]]},
  {name:"求二阶矩阵的逆",op:"inverse",desc:"二阶方阵 · 分数结果",A:[["4","1"],["2","3"]]},
  {name:"两个矩阵相乘",op:"multiply",desc:"2 × 3 与 3 × 2",A:[["1","2","3"],["0","-1","2"]],B:[["2","0"],["1","3"],["4","-1"]]},
  {name:"解二元方程组",op:"solve",desc:"两个方程 · 唯一解",A:[["2","1"],["1","-1"]],b:[["5"],["1"]]},
  {name:"含自由变量的方程组",op:"solve",desc:"三个未知数 · 参数解",A:[["1","1","0"],["0","1","1"]],b:[["3"],["4"]]}
];
const SYMBOLS={det:"|A|",inverse:"A⁻¹",multiply:"×",solve:"Ax",rank:"r",rref:"R",transpose:"Aᵀ",add:"+",subtract:"−"};
let op="det", active="A", matrices={A:duplicate(samples[0].A),B:[["1","0","0"],["0","1","0"],["0","0","1"]],b:[["1"],["0"],["0"]]};
let result=calculate(op,matrices.A),dirty=false,error="",page="work",showSteps=true,toastTimer,closingScanner;
const key="matrixstudio.history.v1";
let history=[];
try{const saved=JSON.parse(localStorage.getItem(key)||"[]");if(Array.isArray(saved))history=saved.filter(e=>e && Object.hasOwn(operations,e.op)&&Array.isArray(e.A)).slice(0,30);}catch{}
hydrateIcons();
const modifier=/Mac|iPhone|iPad/.test(navigator.platform)?"⌘":"Ctrl";
$("pasteKey").textContent=modifier;
const second=()=>operations[op].second;
const label=a=>a==="b"?"向量 b":"矩阵 "+a;
function toast(message){clearTimeout(toastTimer);$("toast").textContent=message;$("toast").hidden=false;toastTimer=setTimeout(()=>$("toast").hidden=true,2500);}
function modal(title,body,wide=false){
  if($("dialog").open)closeDialog();
  $("dialogTitle").textContent=title;$("dialogBody").innerHTML=body;$("dialog").classList.toggle("wide",wide);
  $("dialog").showModal();
}
function closeDialog(){closingScanner?.();closingScanner=undefined;if($("dialog").open)$("dialog").close();}
$("dialogClose").onclick=closeDialog;
$("dialog").addEventListener("cancel",e=>{e.preventDefault();closeDialog();});
$("dialog").addEventListener("click",e=>{if(e.target!==$("dialog"))return;const r=$("dialog").getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeDialog();});
function navClose(){document.querySelector(".shell").classList.remove("nav-open");$("navShade").hidden=true;$("menuNav").setAttribute("aria-expanded","false");}
$("menuNav").onclick=()=>{document.querySelector(".shell").classList.add("nav-open");$("navShade").hidden=false;$("menuNav").setAttribute("aria-expanded","true");};
$("navShade").onclick=navClose;
function setPage(p){
  page=p;$("workPage").hidden=p!=="work";$("historyPage").hidden=p!=="history";
  $("navWork").classList.toggle("active",p==="work");$("navHistory").classList.toggle("active",p==="history");
  $("navWork").setAttribute("aria-current",p==="work"?"page":"false");$("navHistory").setAttribute("aria-current",p==="history"?"page":"false");
  navClose();
  if(p==="history")renderHistory();
}
$("navWork").onclick=()=>setPage("work");$("navHistory").onclick=()=>setPage("history");
const catalog=[
  {name:"矩阵属性",items:["det","rank"]},
  {name:"矩阵运算",items:["add","subtract","multiply","transpose","inverse"]},
  {name:"线性系统",items:["rref","solve"]}
];
const opDescriptions={
  det:"计算方阵的行列式，并查看初等行变换的过程。",
  rank:"将矩阵化为阶梯形，数出线性无关的行。",
  inverse:"通过初等行变换求方阵的逆，检查矩阵是否可逆。",
  transpose:"将原矩阵的行与列互换。",
  multiply:"按行与列的点积，计算矩阵 A 与 B 的乘积。",
  add:"将两个同型矩阵中位置相同的元素相加。",
  subtract:"将矩阵 A 中的各个元素减去矩阵 B 中对应的元素。",
  rref:"通过高斯–约旦消元得到简化行阶梯形。",
  solve:"输入系数矩阵 A 和常数列 b，求解线性方程组。"
};
const sideNames={add:"加法",subtract:"减法",multiply:"乘法",rank:"秩",rref:"行最简形"};
function renderOps(){
  $("opCatalog").innerHTML=catalog.map(group=>'<div class="catalog-group"><h2>'+group.name+'</h2>'+group.items.map(k=>'<button class="catalog-item '+(k===op?'selected':'')+'" data-operation="'+k+'" aria-pressed="'+(k===op)+'"><span>'+(sideNames[k]||operations[k].name)+'</span><small>'+operations[k].formula+'</small></button>').join('')+'</div>').join('');
  $("opCatalog").querySelectorAll("button").forEach(b=>b.onclick=()=>chooseOp(b.dataset.operation));
  $("groupName").textContent=catalog.find(group=>group.items.includes(op)).name;
  $("workTitle").textContent=operations[op].name;$("workFormula").textContent=operations[op].formula;$("workDesc").textContent=opDescriptions[op];
}
function chooseOp(k){if(!Object.hasOwn(operations,k))return;op=k;active="A";error="";showSteps=true;compute(false);renderOps();renderEditor();setPage("work");}
$("closeNav").onclick=navClose;
function resize(m,r,c){return list(r,i=>list(c,j=>m[i]?.[j]??"0"));}
function changed(){dirty=true;error="";renderResult();}
function replaceMatrix(target,m){matrices[target]=duplicate(m);if(target==="A")matrices.b=resize(matrices.b,m.length,1);active=target;renderEditor();changed();}
function sizes(keyName,n,disabled=false){
  const unit=keyName==="rows"?"行":"列";
  return '<select id="'+keyName+'" aria-label="'+label(active)+unit+'数" '+(disabled?"disabled":"")+'>'+list(LIMIT,i=>'<option value="'+(i+1)+'" '+(i+1===n?"selected":"")+'>'+(i+1)+' '+unit+'</option>').join("")+'</select>';
}
function renderEditor(){
  const m=matrices[active],rows=m.length,cols=m[0].length;
  const targets=second()?["A",second()]:["A"];
  $("matrixTabs").innerHTML=targets.map(t=>'<button class="matrix-tab '+(active===t?"selected":"")+'" data-target="'+t+'" aria-pressed="'+(active===t)+'">'+label(t)+'</button>').join("");
  $("matrixTabs").querySelectorAll("button").forEach(b=>b.onclick=()=>{active=b.dataset.target;renderEditor();});
  $("sizes").innerHTML=sizes("rows",rows,active==="b")+'<span>×</span>'+sizes("cols",cols,active==="b");
  const resizeNow=()=>replaceMatrix(active,resize(matrices[active],Number($("rows").value),Number($("cols").value)));
  $("rows").onchange=resizeNow;$("cols").onchange=resizeNow;
  $("editorEq").innerHTML='<table class="matrix-sheet" style="min-width:'+(34+cols*52)+'px" aria-label="'+label(active)+'"><thead><tr><th class="sheet-corner"><i>'+active+'</i></th>'+list(cols,j=>'<th scope="col" aria-label="第 '+(j+1)+' 列">'+(j+1)+'</th>').join("")+'</tr></thead><tbody>'+m.map((row,i)=>'<tr><th scope="row" aria-label="第 '+(i+1)+' 行">'+(i+1)+'</th>'+row.map((v,j)=>'<td><input type="text" autocomplete="off" spellcheck="false" maxlength="40" data-i="'+i+'" data-j="'+j+'" aria-label="'+label(active)+' 第 '+(i+1)+' 行第 '+(j+1)+' 列" value="'+esc(v)+'"></td>').join("")+'</tr>').join("")+'</tbody></table>';
  $("editorEq").querySelectorAll("input").forEach(input=>{
    input.oninput=()=>{matrices[active][Number(input.dataset.i)][Number(input.dataset.j)]=input.value;changed();};
    input.onfocus=()=>input.select();
    input.onkeydown=e=>{
      if(!["ArrowUp","ArrowDown","Enter"].includes(e.key)||e.ctrlKey||e.metaKey)return;
      const i=Number(input.dataset.i)+(e.key==="ArrowUp"||e.shiftKey?-1:1);
      const next=$("editorEq").querySelector('input[data-i="'+i+'"][data-j="'+input.dataset.j+'"]');
      if(next){e.preventDefault();next.focus();}
    };
    input.onpaste=e=>{
      if([...e.clipboardData.items].some(i=>i.type.startsWith("image/")))return;
      const s=e.clipboardData.getData("text/plain").trim();
      if(!/[\n\t;,，；]|\d\s+[+\-.\d]/.test(s))return;
      e.preventDefault();try{const m=parseText(s);verifyTarget(active,m);replaceMatrix(active,m);toast("已导入 "+label(active));}catch(err){toast(err.message);}
    };
  });
}
function verifyTarget(t,m){
  if(t==="b" && (m.length!==matrices.A.length||m[0].length!==1))throw Error("向量 b 需要 "+matrices.A.length+" 行、1 列。");
}
function getStepsMarkup(steps){
  return steps.map(s=>'<li><div class="step-copy"><strong>'+esc(s.title)+'</strong><p>'+esc(s.body)+'</p></div>'+(s.matrix?'<details class="step-matrix"><summary>查看矩阵</summary>'+gridHtml(s.matrix)+'</details>':"")+'</li>').join("");
}
function gridHtml(m){
  return '<div class="matrix-bracket value-grid" style="grid-template-columns:repeat('+m[0].length+',max-content)">'+m.map(r=>r.map(v=>'<span>'+esc(v)+'</span>').join("")).join("")+'</div>';
}
function renderResult(){
  const ready=!!result&&!dirty&&!error;
  $("copyResult").disabled=!ready;$("steps").hidden=!ready;
  if(!ready){
    $("result").innerHTML='<div class="result-empty '+(error?"error":"")+'">'+icon(error?"info":"result")+'<strong>'+(error?"请检查矩阵":"输入已更新")+'</strong>'+esc(error||"点击「开始计算」查看当前矩阵的结果。")+'</div>';return;
  }
  const a=matrices.A, formula=operations[op].formula;
  let value="",note="";
  if(result.kind==="scalar"){
    value='<div class="result-equation"><span class="math-lead">'+esc(formula)+' =</span><strong class="result-number">'+esc(result.value)+'</strong></div>';
    note=op==="det"?(result.value==="0"?"行列式为零，矩阵 A 不可逆。":"行列式非零，矩阵 A 可逆。"):"矩阵 A 有 "+result.value+" 个线性无关的行。";
  }else if(result.kind==="matrix"){
    value='<div class="result-equation"><span class="math-lead">'+esc(formula)+' =</span>'+gridHtml(result.matrix)+'</div>';note="结果为 "+result.matrix.length+" 行 "+result.matrix[0].length+" 列的矩阵。";
  }else{
    value='<div class="result-message">'+esc(result.value)+'</div>'+(result.expressions?result.expressions.map(s=>'<div class="expression">'+esc(s)+'</div>').join(""):"");
    note=result.detail;
  }
  const info=result.kind==="scalar"?"标量结果":result.kind==="matrix"?"矩阵结果":"求解结果";
  $("result").innerHTML='<div class="result-tile '+(result.value?.length>10?"big":"")+'"><span class="result-label">'+info+'</span>'+value+'</div><dl class="result-facts"><div><dt>输入维度</dt><dd>'+a.length+' × '+a[0].length+'</dd></div><div><dt>结果说明</dt><dd>'+esc(note)+'</dd></div></dl>';
  $("stepMeta").textContent=result.steps.length+" 步";$("stepList").innerHTML=getStepsMarkup(result.steps);toggleSteps(showSteps);
}
function toggleSteps(v){showSteps=v;$("stepsToggle").setAttribute("aria-expanded",String(v));$("stepAction").textContent=v?"收起":"展开";$("stepList").hidden=!v;}
$("stepsToggle").onclick=()=>toggleSteps(!showSteps);
function compute(record=true){
  dirty=false;error="";
  try{result=calculate(op,matrices.A,matrices[second()]);if(record)addHistory();}
  catch(e){error=e.message;result=null;}
  renderResult();
}
$("calculate").onclick=()=>compute();
$("clearMatrix").onclick=()=>{const m=matrices[active];replaceMatrix(active,m.map(r=>r.map(()=>"")));$("editorEq").querySelector("input")?.focus();};
$("copyResult").onclick=async()=>{
  if(dirty||error||!result)return;
  const text=asText(op,result);
  try{await navigator.clipboard.writeText(text);toast("已复制计算结果");}
  catch{modal("复制计算结果",'<p>选择下方文本即可复制。</p><textarea class="text-area" id="copyText" readonly></textarea>');$("copyText").value=text;$("copyText").select();}
};
$("textInput").onclick=()=>{
  const t=active;
  modal("文本输入",'<p>每行代表矩阵的一行。用空格、逗号或 Tab 分列，也可以直接粘贴电子表格。</p><label class="field-label" for="inputText">'+label(t)+'</label><textarea id="inputText" class="text-area" spellcheck="false"></textarea><div id="textError" class="field-error" role="alert"></div><div class="dialog-actions"><button id="textCancel" class="btn neutral">取消</button><button class="btn primary" id="applyText">填入'+label(t)+'</button></div>');
  $("inputText").value=matrices[t].map(r=>r.join("  ")).join("\n");$("inputText").focus();$("inputText").select();
  $("textCancel").onclick=closeDialog;$("applyText").onclick=()=>{try{const m=parseText($("inputText").value);verifyTarget(t,m);replaceMatrix(t,m);closeDialog();}catch(e){$("textError").textContent=e.message;}};
};
$("examples").onclick=()=>{
  modal("载入示例",'<div class="example-list">'+samples.map((s,i)=>'<button class="example-item" data-index="'+i+'"><span class="op-symbol">'+SYMBOLS[s.op]+'</span><div><b>'+s.name+'</b><small>'+s.desc+'</small></div></button>').join("")+'</div>');
  $("dialogBody").querySelectorAll("button").forEach(b=>b.onclick=()=>{const s=samples[Number(b.dataset.index)];matrices.A=duplicate(s.A);if(s.B)matrices.B=duplicate(s.B);matrices.b=s.b?duplicate(s.b):resize(matrices.b,s.A.length,1);chooseOp(s.op);closeDialog();toast("已载入示例");});
};
function summary(r){return r.kind==="matrix"?r.matrix.length+" × "+r.matrix[0].length+" 矩阵":r.value;}
function updateBadge(){$("historyCount").textContent=history.length;$("historyCount").hidden=history.length===0;}
function saveHistory(){try{localStorage.setItem(key,JSON.stringify(history));}catch{toast("浏览器存储不可用，历史仅在本次打开期间保留");}updateBadge();}
function addHistory(){
  const b=second()?duplicate(matrices[second()]):undefined, sig=JSON.stringify([op,matrices.A,b]);
  history=history.filter(x=>x.sig!==sig);history.unshift({op,A:duplicate(matrices.A),B:b,at:Date.now(),summary:summary(result),sig});
  history=history.slice(0,30);saveHistory();
}
function renderHistory(){
  $("clearHistory").hidden=!history.length;
  if(!history.length){$("historyList").innerHTML='<div class="history-empty">'+icon("clock")+'<h2>这里还没有计算记录</h2><p>在工作台点击「开始计算」后，可以在这里重新打开。</p><button class="btn neutral" id="backWork">返回工作台</button></div>';$("backWork").onclick=()=>setPage("work");return;}
  $("historyList").innerHTML='<div class="history-list">'+history.map((h,i)=>'<button class="history-item" data-index="'+i+'"><span class="op-symbol">'+SYMBOLS[h.op]+'</span><div><b>'+operations[h.op].name+'</b><small>'+new Date(h.at).toLocaleString("zh-CN",{month:"numeric",day:"numeric",hour:"2-digit",minute:"2-digit"})+' · '+h.A.length+' × '+(h.A[0]?.length||0)+'</small></div><span class="history-v">'+esc(h.summary||"")+'</span></button>').join("")+'</div>';
  $("historyList").querySelectorAll("button").forEach(b=>b.onclick=()=>{const h=history[Number(b.dataset.index)];try{validateGrid(h.A);if(operations[h.op].second)validateGrid(h.B);matrices.A=duplicate(h.A);matrices.b=resize(matrices.b,h.A.length,1);if(operations[h.op].second)matrices[operations[h.op].second]=duplicate(h.B);chooseOp(h.op);}catch{toast("这条记录的数据不完整");}});
}
$("clearHistory").onclick=()=>{modal("清空计算历史",'<p>将删除此浏览器保存的 '+history.length+' 条计算记录。</p><div class="dialog-actions"><button class="btn neutral" id="keepHistory">保留</button><button class="btn primary" id="removeHistory">确认清空</button></div>');$("keepHistory").onclick=closeDialog;$("removeHistory").onclick=()=>{history=[];saveHistory();renderHistory();closeDialog();};};
$("help").onclick=()=>{
  modal("使用说明",'<h3>从矩阵开始</h3><p>选择运算，设置行列数，然后逐格输入或使用「文本输入」粘贴整张矩阵。最大支持 8 行、8 列。</p><h3>截图识别</h3><p>从相册选择、拖入或粘贴截图。若图中有整道题，拖动框选数字矩阵，再逐格核对。横写分数请用 1/2，竖式分数和手写内容建议手动输入。</p><h3>方程组 Ax = b</h3><p>将系数填入 A，切换到向量 b 输入等号右侧的常数。计算后可展开行变换，查看唯一解、无解或参数解。</p><h3>快捷键</h3><div class="kbd-row"><span>粘贴截图</span><kbd class="key">'+modifier+' + V</kbd></div><div class="kbd-row"><span>开始计算</span><kbd class="key">'+modifier+' + Enter</kbd></div><div class="kbd-row"><span>移动到相邻单元格</span><kbd class="key">Tab / Shift + Tab</kbd></div>');
};
function beginScan(src){
  if($("dialog").open)closeDialog();
  navClose();
  closingScanner=openScanner({src,modal,close:closeDialog,pick:()=>$("file").click(),targets:second()?["A",second()]:["A"],active,label,verifyTarget,apply:(t,m)=>{setPage("work");replaceMatrix(t,m);toast("已填入"+label(t)+"，可开始计算");}});
}
$("navScan").onclick=()=>beginScan();$("chooseImage").onclick=()=>$("file").click();
$("file").onchange=()=>{const f=$("file").files?.[0];$("file").value="";if(f)beginScan(f);};
document.addEventListener("paste",e=>{
  const image=[...(e.clipboardData?.items||[])].find(i=>i.type.startsWith("image/"))?.getAsFile();
  if(image){e.preventDefault();beginScan(image);}
});
document.addEventListener("dragover",e=>{if(e.dataTransfer?.types.includes("Files")){e.preventDefault();if(!$("dialog").open)$("dropZone").classList.add("drag");else $("dialogBody").querySelector(".upload-pad")?.classList.add("drag");}});
document.addEventListener("dragleave",e=>{if(!e.relatedTarget){$("dropZone").classList.remove("drag");$("dialogBody").querySelector(".upload-pad")?.classList.remove("drag");}});
document.addEventListener("drop",e=>{
  if(!e.dataTransfer?.files?.length)return;
  e.preventDefault();$("dropZone").classList.remove("drag");const f=[...e.dataTransfer.files].find(x=>x.type.startsWith("image/"));
  if(f)beginScan(f);else toast("请选择图片文件");
});
document.addEventListener("keydown",e=>{if(e.key==="Escape")navClose();if((e.ctrlKey||e.metaKey)&&e.key==="Enter"&&!$("dialog").open&&page==="work"){e.preventDefault();compute();}});
renderOps();renderEditor();renderResult();updateBadge();setPage("work");
