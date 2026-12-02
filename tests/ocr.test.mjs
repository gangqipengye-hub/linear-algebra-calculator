import test from "node:test";
import assert from "node:assert/strict";
import {segment} from "../dist/js/ocr.js";

const glyph={
  "0":["111","101","101","101","111"], "1":["010","110","010","010","111"],
  "2":["111","001","111","100","111"],"3":["111","001","111","001","111"],
  "4":["101","101","111","001","001"],"5":["111","100","111","001","111"],
  "7":["111","001","010","010","010"],"-":["000","000","111","000","000"],
  ".":["000","000","000","000","010"]
};
function screenshot(grid,dark=false,maxColumns){
  const w=20+100*grid[0].length,h=90,rgba=new Uint8ClampedArray(w*h*4).fill(dark?16:255);
  for(let i=3;i<rgba.length;i+=4)rgba[i]=255;
  const put=(x,y)=>{const i=4*(y*w+x);rgba[i]=rgba[i+1]=rgba[i+2]=dark?245:15;};
  grid.forEach((row,i)=>row.forEach((str,j)=>{
    let left=55+j*100-str.length*6;
    for(const ch of str){
      glyph[ch].forEach((r,y)=>[...r].forEach((v,x)=>{if(v==="1")for(let b=0;b<3;b++)for(let a=0;a<3;a++)put(left+3*x+a,14+i*38+y*3+b);}));
      left+=13;
    }
  }));
  return segment(rgba,w,h,maxColumns);
}
for(const dark of [false,true])test((dark?"深色":"浅色")+"截图能将小数点和负号归入正确单元格",()=>{
  const s=screenshot([["12","-3.5"],["0.75","4"]],dark);
  assert.deepEqual(s.grid.map(r=>r.length),[2,2]);assert.equal(s.grid[0][1].parts.length,4);assert.equal(s.grid[1][0].parts.length,4);
});
test("无数字时明确要求重新框选",()=>assert.throws(()=>segment(new Uint8ClampedArray(80*30*4).fill(255),80,30),/数字/));

test("识别增广矩阵时多读一列", () => {
  const row = ["1", "0", "0", "0", "0", "0", "0", "0", "2"];
  assert.throws(() => screenshot([row]), /8 列/);
  assert.equal(screenshot([row], false, 9).grid[0].length, 9);
});
