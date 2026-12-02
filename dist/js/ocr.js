import { LIMIT, number } from "./math.js";

const median = a => a.length ? [...a].sort((x,y)=>x-y)[Math.floor(a.length/2)] : 0;
const bound = (v,a,b) => Math.min(b, Math.max(a,v));
function makeCanvas(w,h) {
  const c=document.createElement("canvas"); c.width=Math.max(1,Math.ceil(w));c.height=Math.max(1,Math.ceil(h));return c;
}
function otsu(hist,total){
  let sum=0, sumLow=0, low=0, best=-1, threshold=128;
  for(let i=0;i<256;i++)sum+=hist[i]*i;
  for(let i=0;i<255;i++){
    low+=hist[i];sumLow+=hist[i]*i;
    if(!low||low===total)continue;
    const delta=sumLow/low-(sum-sumLow)/(total-low);
    const score=low*(total-low)*delta*delta;
    if(score>best){best=score;threshold=i;}
  }
  return threshold;
}
function components(mask,w,h) {
  const ids=new Int32Array(w*h), queue=new Int32Array(w*h), boxes=[null];
  for(let p=0;p<mask.length;p++){
    if(!mask[p]||ids[p])continue;
    const id=boxes.length;
    let x0=w,x1=0,y0=h,y1=0,head=0,tail=1;
    queue[0]=p;ids[p]=id;
    while(head<tail){
      const k=queue[head++],x=k%w,y=Math.floor(k/w);
      x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);
      for(let b=Math.max(0,y-1);b<=Math.min(h-1,y+1);b++){
        for(let a=Math.max(0,x-1);a<=Math.min(w-1,x+1);a++){
          const n=b*w+a;
          if(mask[n]&&!ids[n]){ids[n]=id;queue[tail++]=n;}
        }
      }
    }
    boxes.push({id,x0,x1,y0,y1,w:x1-x0+1,h:y1-y0+1,count:tail});
  }
  return {ids,boxes:boxes.slice(1)};
}
function looksLikeFrame(b,ids,w){
  if(b.w<7||b.h<8)return false;
  const xpad=Math.max(1,Math.round(b.w*.11)),ypad=Math.max(1,Math.round(b.h*.11));
  let inside=0, left=0, right=0;
  for(let y=b.y0;y<=b.y1;y++)for(let x=b.x0;x<=b.x1;x++){
    if(ids[y*w+x]!==b.id)continue;
    if(x<b.x0+xpad)left++;else if(x>b.x1-xpad)right++;
    else if(y>=b.y0+ypad&&y<=b.y1-ypad)inside++;
  }
  return inside/b.count<.055 && (left>.45*b.h || right>.45*b.h);
}
function bands(indices,mergeGap){
  const groups=[];
  for(const item of indices){
    const last=groups.at(-1);
    if(!last || item.lo-last.hi-1>mergeGap)groups.push({lo:item.lo,hi:item.hi,items:[item.box]});
    else{last.hi=Math.max(last.hi,item.hi);last.items.push(item.box);}
  }
  return groups;
}
export function segment(rgba,w,h,maxColumns=LIMIT){
  const hist=new Uint32Array(256),gray=new Uint8Array(w*h),mask=new Uint8Array(w*h);
  for(let i=0;i<gray.length;i++){
    const p=i*4,a=rgba[p+3]/255;
    const g=Math.round((rgba[p]*.299+rgba[p+1]*.587+rgba[p+2]*.114)*a+255*(1-a));
    gray[i]=g;hist[g]++;
  }
  const threshold=otsu(hist,gray.length),low=hist.slice(0,threshold+1).reduce((a,b)=>a+b,0);
  const invert=low>gray.length*.55;
  for(let i=0;i<gray.length;i++)mask[i]=invert?+(gray[i]>threshold):+(gray[i]<=threshold);
  const {ids,boxes}=components(mask,w,h);
  let candidates=boxes.filter(b=>b.count>=2 && b.w<w*.94 && b.h<h*.98 && !looksLikeFrame(b,ids,w));
  const digitlike=candidates.filter(b=>b.h>=5 && b.w/b.h>.14 && b.w/b.h<1.65 && b.count/(b.w*b.h)>.10);
  const typical=median(digitlike.map(b=>b.h));
  if(!typical)throw Error("没有找到清晰的数字。请框选矩阵区域，或更换图片。");
  candidates=candidates.filter(b=>b.h<=typical*1.65 && b.w<=typical*4 && b.count>=Math.max(2,typical*typical*.004));
  const keep=new Uint8Array(boxes.length+1);
  for(const b of candidates)keep[b.id]=1;
  for(let i=0;i<mask.length;i++)mask[i]=keep[ids[i]];
  const rows=bands(candidates.map(box=>({lo:box.y0,hi:box.y1,box})).sort((a,b)=>a.lo-b.lo),Math.max(1,typical*.16))
    .filter(row=>row.hi-row.lo+1>=typical*.52);
  // A monospaced decimal point leaves more whitespace than a full-width digit.
  // Learn the break between glyph gaps and cell gaps across all rows.
  const rowItems=rows.map(row=>row.items.map(box=>({lo:box.x0,hi:box.x1,box})).sort((a,b)=>a.lo-b.lo));
  const gaps=rowItems.flatMap(items=>items.slice(1).map((item,i)=>(item.lo-items[i].hi-1)/typical))
    .filter(g=>g>0).sort((a,b)=>a-b);
  let split=.64, strongest=1.75;
  for(let i=1;i<gaps.length;i++){
    const lo=gaps[i-1],hi=gaps[i],ratio=hi/Math.max(lo,.18);
    if(lo<=.85 && hi>=.62 && ratio>strongest){
      strongest=ratio;split=bound((lo+hi)/2,.42,.90);
    }
  }
  const grid=rowItems.map((items,i)=>bands(items,Math.max(2,typical*split))
    .map(g=>({x:g.lo,y:Math.min(...g.items.map(b=>b.y0)),w:g.hi-g.lo+1,
      h:Math.max(...g.items.map(b=>b.y1))-Math.min(...g.items.map(b=>b.y0))+1,
      parts:g.items.sort((a,b)=>a.x0-b.x0),rowLo:rows[i].lo,rowHi:rows[i].hi})));
  if(!grid.length || grid.length>LIMIT || grid.some(row=>row.length>maxColumns))throw Error(`请在原图上框选一个矩阵再识别，最多 ${LIMIT} 行、${maxColumns} 列。`);
  return {mask,w,h,typical,grid};
}
const NX=18,NY=26;
function normalized(mask,w,b){
  const pix=new Uint8Array(NX*NY);
  for(let y=0;y<NY;y++)for(let x=0;x<NX;x++){
    let on=0;
    for(const dx of [.25,.75]) for(const dy of [.25,.75]){
      const xx=b.x0+Math.min(b.w-1,Math.floor((x+dx)*b.w/NX));
      const yy=b.y0+Math.min(b.h-1,Math.floor((y+dy)*b.h/NY));
      on+=mask[yy*w+xx] || 0;
    }
    pix[y*NX+x]=on;
  }
  return pix;
}
let glyphs;
function templates(){
  if(glyphs)return glyphs;
  glyphs=[];
  const c=makeCanvas(88,88),ctx=c.getContext("2d",{willReadFrequently:true});
  for(const family of ["Arial","Georgia","Times New Roman","Courier New","system-ui","serif","monospace"]){
    for(const style of ["","bold ","italic "]){
      ctx.font=style+"52px "+family;
      for(const ch of "0123456789/+"){
        ctx.clearRect(0,0,88,88);ctx.fillText(ch,10,62);
        const d=ctx.getImageData(0,0,88,88).data,mask=new Uint8Array(88*88);
        let x0=88,y0=88,x1=-1,y1=-1;
        for(let i=0;i<mask.length;i++)if(d[i*4+3]>105){mask[i]=1;const x=i%88,y=Math.floor(i/88);x0=Math.min(x,x0);x1=Math.max(x,x1);y0=Math.min(y,y0);y1=Math.max(y,y1);}
        if(x1<x0)continue;
        const b={x0,y0,w:x1-x0+1,h:y1-y0+1};
        glyphs.push({ch,ratio:b.w/b.h,pix:normalized(mask,88,b)});
      }
    }
  }
  return glyphs;
}
function readGlyph(mask,w,b,height){
  if(b.h<height*.37){
    if(b.w>b.h*1.65)return {ch:"-",score:.025,margin:1};
    if(b.w<=height*.35)return {ch:".",score:.025,margin:1};
  }
  const pix=normalized(mask,w,b),ratio=b.w/b.h,scores=new Map();
  for(const t of templates()){
    let error=0;
    for(let i=0;i<pix.length;i++)error+=Math.abs(pix[i]-t.pix[i]);
    const d=error/(4*pix.length)+.12*Math.abs(Math.log(ratio/t.ratio));
    if(!scores.has(t.ch)||scores.get(t.ch)>d)scores.set(t.ch,d);
  }
  const order=[...scores].sort((a,b)=>a[1]-b[1]);
  return {ch:order[0][0],score:order[0][1],margin:order[1][1]-order[0][1]};
}
function maskCanvas(s){
  const c=makeCanvas(s.w,s.h),ctx=c.getContext("2d"),img=ctx.createImageData(s.w,s.h);
  for(let i=0;i<s.mask.length;i++){const k=i*4,v=s.mask[i]?0:255;img.data[k]=img.data[k+1]=img.data[k+2]=v;img.data[k+3]=255;}
  ctx.putImageData(img,0,0);return c;
}
export function prepareSheet(seg) {
  const src=maskCanvas(seg), cells=seg.grid.flat(),scale=38/seg.typical,lead=80,lineH=78;
  const size=Math.max(...cells.map(c=>c.w))*scale;
  const sheet=makeCanvas(lead+size+120,cells.length*lineH+8),ctx=sheet.getContext("2d");
  ctx.fillStyle="white";ctx.fillRect(0,0,sheet.width,sheet.height);
  ctx.font="45px Arial";ctx.fillStyle="black";
  cells.forEach((c,i)=>{
    const baseline=i*lineH+56;
    ctx.fillText("23",10,baseline);
    ctx.drawImage(src,c.x,c.y,c.w,c.h,lead,baseline-(c.rowHi-c.y+1)*scale,c.w*scale,c.h*scale);
    ctx.fillText("45",lead+c.w*scale+22,baseline);
  });
  return {sheet,lineH,lead,scale,cells};
}
function valid(token){try{number(token);return true;}catch{return false;}}
export function decodeCells(seg,pack,data) {
  const lines=(data?.blocks||[]).flatMap(b=>b.paragraphs||[]).flatMap(p=>p.lines||[]);
  const wordsByLine=new Map();
  for(const line of lines){
    const mid=(line.bbox.y0+line.bbox.y1)/2, i=Math.floor(mid/pack.lineH);
    if(i<0||i>=pack.cells.length)continue;
    const central=(line.words||[]).filter(word=>{
      const x=(word.bbox.x0+word.bbox.x1)/2;
      return x>=pack.lead-5 && x<pack.lead+pack.cells[i].w*pack.scale+11;
    });
    const compact=line.text.replace(/\s/g,"");
    const anchored=compact.match(/^23(.+?)45$/);
    // Separately detect the artificial edge words, even when OCR joins a whole
    // line into one word. Their digits must never become part of a cell.
    const isolated=central.filter(w=>w.bbox.x0>=pack.lead-6 && w.bbox.x1<=pack.lead+pack.cells[i].w*pack.scale+8);
    const token=anchored ? anchored[1] : isolated.map(w=>w.text).join("").replace(/\s/g,"");
    wordsByLine.set(i,{token,conf:isolated.length?Math.min(...isolated.map(w=>w.confidence)):0});
  }
  const warnings=[];
  let i=0;
  const values=seg.grid.map((row,r)=>row.map((cell,c)=>{
    const g=cell.parts.map(b=>readGlyph(seg.mask,seg.w,b,seg.typical));
    const templ=g.map(v=>v.ch).join(""), strict=g.every(v=>v.score<.16&&v.margin>.035), okay=g.every(v=>v.score<.32);
    const rec=wordsByLine.get(i++)||{},ocr=rec.token||"";
    let v="?";
    if(valid(templ)&&(strict || !valid(ocr)&&okay))v=templ;
    else if(valid(ocr))v=ocr;
    else if(valid(templ)&&okay)v=templ;
    if(v==="?" || (!strict && (ocr!==templ || rec.conf<55)))warnings.push([r,c]);
    return v;
  }));
  return {values,warnings};
}
let workerPromise,report=()=>{},engineFault;
function worker(){
  if(!workerPromise){
    const dir=new URL("../ocr/",import.meta.url).href;
    workerPromise=(async()=>{
      if(!globalThis.Tesseract)await new Promise((resolve,reject)=>{
        const s=document.createElement("script");s.src=dir+"tesseract.min.js";s.onload=resolve;s.onerror=()=>{s.remove();reject(Error("识别引擎未能加载，请重试。"));};document.head.append(s);
      });
      const w=await globalThis.Tesseract.createWorker("eng",1,{
        workerPath:dir+"worker.min.js",workerBlobURL:false,
        corePath:dir+"tesseract-core-lstm.js",langPath:dir,gzip:true,
        logger:m=>report(m.status,m.progress),errorHandler:e=>engineFault?.(Error(String(e)))
      });
      await w.setParameters({tessedit_pageseg_mode:"6",tessedit_char_whitelist:"0123456789+-./",preserve_interword_spaces:"1",user_defined_dpi:"160"});
      return w;
    })().catch(e=>{workerPromise=undefined;throw e;});
  }
  return workerPromise;
}
export async function recognizeCanvas(canvas,onProgress=()=>{},maxColumns=LIMIT){
  const ctx=canvas.getContext("2d",{willReadFrequently:true}),rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  const seg=segment(rgba,canvas.width,canvas.height,maxColumns),pack=prepareSheet(seg);
  report=(stage,p)=>onProgress(stage==="recognizing text"?"正在识别数字":"正在加载本机识别引擎",stage==="recognizing text"?Math.round(p*100):null);
  let timer,w;
  try{
    const stopped=new Promise((_,reject)=>{engineFault=reject;timer=setTimeout(()=>reject(Error("识别超时")),55000);});
    const work=(async()=>{w=await worker();return (await w.recognize(pack.sheet,{}, {blocks:true,text:true})).data;})();
    const data=await Promise.race([work,stopped]);
    return {...decodeCells(seg,pack,data),fallback:false};
  }catch{
    if(w)w.terminate().catch(()=>{});
    workerPromise=undefined;
    return {...decodeCells(seg,pack,null),fallback:true};
  }finally{clearTimeout(timer);engineFault=undefined;report=()=>{};}
}
export function imageCanvas(image,crop){
  const sw=image.naturalWidth,sh=image.naturalHeight;
  const rect=crop||{x:0,y:0,w:1,h:1};
  const sx=bound(rect.x,0,1)*sw,sy=bound(rect.y,0,1)*sh,ww=bound(rect.w,0,1)*sw,hh=bound(rect.h,0,1)*sh;
  const scale=Math.min(3,1500/Math.max(ww,hh));
  const c=makeCanvas(ww*scale,hh*scale),ctx=c.getContext("2d",{willReadFrequently:true});
  ctx.fillStyle="white";ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(image,sx,sy,ww,hh,0,0,c.width,c.height);return c;
}
