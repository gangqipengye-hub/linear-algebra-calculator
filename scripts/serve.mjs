import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const root=fileURLToPath(new URL("../dist/",import.meta.url));
const mime={".html":"text/html; charset=utf-8",".css":"text/css; charset=utf-8",".js":"application/javascript; charset=utf-8",".svg":"image/svg+xml",".png":"image/png",".webp":"image/webp",".wasm":"application/wasm",".gz":"application/octet-stream",".txt":"text/plain; charset=utf-8",".zip":"application/zip"};
const port=Number(process.env.PORT||4173);
http.createServer((req,res)=>{
  try {
    if(req.method!=="GET"&&req.method!=="HEAD"){res.writeHead(405,{Allow:"GET, HEAD"});return res.end();}
    const requestPath=decodeURIComponent(new URL(req.url,"http://localhost").pathname);
    const file=path.resolve(root,"."+(requestPath==="/"?"/index.html":requestPath));
    if(!file.startsWith(root)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){res.writeHead(404);return res.end();}
    res.writeHead(200,{"Content-Type":mime[path.extname(file)]||"application/octet-stream","X-Content-Type-Options":"nosniff"});
    if(req.method==="HEAD")return res.end();
    fs.createReadStream(file).on("error",()=>res.destroy()).pipe(res);
  }catch{res.writeHead(400);res.end();}
}).listen(port,"127.0.0.1",()=>console.log("kotomino线性代数计算器已就绪  http://127.0.0.1:"+port));
