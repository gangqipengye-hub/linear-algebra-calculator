import { icon } from "./icons.js";
import { parseText } from "./math.js";
import { imageCanvas, recognizeCanvas } from "./ocr.js";
const $=id=>document.getElementById(id);
let queue=Promise.resolve();

export function openScanner({src,modal,close,pick,targets,active,label,verifyTarget,apply}) {
  let alive=true,epoch=0,url,crop,from,values=[],textMode=false,img;
  const dispose=()=>{alive=false;epoch++;if(url)URL.revokeObjectURL(url);};
  const acceptedSize=24*1024*1024;
  function chooseScreen(message=""){
    modal("截图识别",'<div class="upload-pad">'+icon("scan")+'<p>选择、拖入或粘贴一张含有印刷体矩阵的图片。</p><button class="btn primary" id="scanPick">'+icon("upload")+'选择图片</button></div><div class="field-error" id="scanError" role="alert"></div><div class="dialog-actions"><button class="btn neutral" id="scanSample">'+icon("image")+'试用示例截图</button></div>');
    $("scanError").textContent=message;$("scanPick").onclick=pick;
    $("scanSample").onclick=()=>loadImage(new URL("../assets/example-matrix.png",import.meta.url).href,"示例矩阵.png");
  }
  function view(name){
    // Reuse the existing dialog so selecting the sample keeps this recognition session alive.
    if(!$("dialog").open)modal("识别并核对矩阵","",true);
    $("dialogTitle").textContent="识别并核对矩阵";$("dialog").classList.add("wide");
    $("dialogBody").innerHTML='<div class="ocr-layout"><div class="preview-pane"><div class="field-label">原图</div><div class="scan-source-name" id="scanName"></div><div class="preview-wrap"><div class="crop-stage" id="cropStage"><img id="ocrImage" alt="待识别的矩阵截图" draggable="false"><div id="cropRect" class="crop-rect" hidden></div></div></div><p class="small">可在原图上拖动，框选单个矩阵。</p><div class="crop-tools"><button class="text-btn" id="rerun">'+icon("crop")+'重新识别</button><button class="text-btn" id="fullCrop">恢复全图</button></div></div><div class="review-pane"><div class="ocr-label"><span class="field-label">识别结果</span><label class="small">填入 <select id="scanTarget" aria-label="识别结果填入位置" class="select">'+targets.map(t=>'<option value="'+t+'" '+(active===t?"selected":"")+'>'+label(t)+'</option>').join("")+'</select></label></div><div id="ocrStatus" class="ocr-status" role="status">正在读取图片…</div><div id="reviewGrid" class="review-grid"></div><textarea id="ocrText" class="text-area" aria-label="识别结果文本" spellcheck="false" hidden></textarea><button id="reviewAsText" class="text-btn" hidden>'+icon("text")+'按文本编辑行列</button><div class="field-error" id="reviewError" role="alert"></div></div></div><div class="dialog-actions"><button class="btn neutral push-left" id="switchImage">'+icon("image")+'更换图片</button><button class="btn neutral" id="scanCancel">取消</button><button class="btn primary" id="acceptOcr" disabled>'+icon("check")+'确认填入</button></div>';
    $("scanName").textContent=name;$("switchImage").onclick=pick;$("scanCancel").onclick=close;
    $("reviewAsText").onclick=()=>{textMode=true;$("ocrText").value=values.map(r=>r.join(" ")).join("\n");$("ocrText").hidden=false;$("reviewAsText").hidden=true;$("reviewGrid").hidden=true;$("ocrText").focus();};
    $("acceptOcr").onclick=()=>{
      try{
        const grid=parseText(textMode?$("ocrText").value:values.map(r=>r.map(s=>s.trim()||"?").join("\t")).join("\n"));
        const t=$("scanTarget").value;verifyTarget(t,grid);apply(t,grid);close();
      }catch(e){$("reviewError").textContent=e.message;}
    };
    $("rerun").onclick=()=>run();
    $("fullCrop").onclick=()=>{crop=undefined;paintCrop();if(img?.naturalWidth)run();};
    const stage=$("cropStage");
    const point=e=>{const r=stage.getBoundingClientRect();return {x:Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))};};
    stage.onpointerdown=e=>{if(!img?.naturalWidth)return;from=point(e);stage.setPointerCapture(e.pointerId);};
    stage.onpointermove=e=>{if(!from)return;const p=point(e);crop={x:Math.min(from.x,p.x),y:Math.min(from.y,p.y),w:Math.abs(from.x-p.x),h:Math.abs(from.y-p.y)};paintCrop();};
    stage.onpointerup=e=>{if(!from)return;const p=point(e);const selection={x:Math.min(from.x,p.x),y:Math.min(from.y,p.y),w:Math.abs(from.x-p.x),h:Math.abs(from.y-p.y)};from=null;if(selection.w>.025&&selection.h>.025){crop=selection;paintCrop();run();}else{crop=undefined;paintCrop();run();}};
    stage.onpointercancel=()=>{from=null;};
  }
  function paintCrop(){const box=$("cropRect");box.hidden=!crop;if(crop)Object.assign(box.style,{left:crop.x*100+"%",top:crop.y*100+"%",width:crop.w*100+"%",height:crop.h*100+"%"});}
  function display(rec){
    const warns=new Set(rec.warnings.map(([i,j])=>i+","+j));
    values=rec.values.map(r=>r.slice());
    const cols=Math.max(...values.map(r=>r.length));const area=$("reviewGrid");area.innerHTML="";area.hidden=false;
    area.style.gridTemplateColumns="repeat("+cols+",minmax(40px,1fr))";
    for(let i=0;i<values.length;i++)for(let j=0;j<cols;j++){
      if(j>=values[i].length){area.append(document.createElement("span"));continue;}
      const input=document.createElement("input");input.type="text";input.autocomplete="off";input.spellcheck=false;input.maxLength=40;
      input.value=values[i][j];input.setAttribute("aria-label","识别矩阵 第 "+(i+1)+" 行第 "+(j+1)+" 列");
      if(warns.has(i+","+j)){input.className="uncertain";input.title="请对照原图核对这一格";}
      input.oninput=()=>{values[i][j]=input.value;input.classList.remove("uncertain");$("reviewError").textContent="";};area.append(input);
    }
    const ragged=values.some(r=>r.length!==cols);
    $("ocrStatus").textContent=(rec.fallback?"已用字形匹配识别。":"")+(ragged?"各行列数不一致，可在文本中调整。":"已识别 "+values.length+" 行 "+cols+" 列。")+(warns.size?" 请重点核对浅黄色单元格。":" 请对照原图核对。");
    $("reviewAsText").hidden=false;$("acceptOcr").disabled=false;
  }
  function problem(message){
    $("ocrStatus").textContent=message;$("reviewGrid").hidden=true;$("reviewAsText").hidden=true;$("ocrText").hidden=false;$("ocrText").placeholder="也可以直接输入矩阵，每行一行，空格分列";$("acceptOcr").disabled=false;textMode=true;
  }
  function run(){
    if(!alive||!img?.naturalWidth)return;
    const id=++epoch,selection=crop?{...crop}:undefined,source=img;
    textMode=false;values=[];$("reviewGrid").innerHTML="";$("reviewError").textContent="";$("ocrText").hidden=true;$("ocrText").value="";$("reviewAsText").hidden=true;$("acceptOcr").disabled=true;$("ocrStatus").textContent="正在分析矩阵行列…";
    const current=()=>alive&&epoch===id;
    queue=queue.catch(()=>{}).then(async()=>{
      if(!current())return;
      try{
        const rec=await recognizeCanvas(imageCanvas(source,selection),(s,p)=>{if(current())$("ocrStatus").textContent=s+(p===null?"…":" "+p+"%");});
        if(current())display(rec);
      }catch(e){if(current())problem(e.message||"识别失败，请重新框选或手动输入。");}
    });
  }
  function loadImage(path,name){
    view(name);img=$("ocrImage");
    img.onload=()=>{if(alive)run();};img.onerror=()=>{if(alive)problem("此浏览器无法读取这张图片，可更换为 PNG、JPEG 或 WebP。");};img.src=path;
  }
  if(!src)chooseScreen();
  else if(src.size>acceptedSize)chooseScreen("图片超过 24 MB，请先裁剪或缩小。");
  else {url=URL.createObjectURL(src);loadImage(url,src.name||"剪贴板截图");}
  return dispose;
}
