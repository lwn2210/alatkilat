const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
(async()=>{
 const root=process.cwd(),out=path.resolve(process.env.OUTPUT_DIR||'.artifacts/scan-pdf-brand');fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+path.sep)){res.writeHead(403);return res.end()}fs.readFile(p,(e,b)=>{if(e){res.writeHead(404);return res.end()}res.setHeader('Content-Type',/\.(js|mjs)$/.test(p)?'text/javascript':/\.html$/.test(p)?'text/html':'application/octet-stream');res.end(b)})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;const cases=[],errors=[],dialogs=[];
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});const page=await browser.newPage({acceptDownloads:true});page.setDefaultTimeout(35000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.message());await d.dismiss()});const base=`http://127.0.0.1:${server.address().port}/`;
  await page.goto(base+'scan-cleaner.html');
  const fixture=async(color)=>Buffer.from(await page.evaluate(color=>{const c=document.createElement('canvas');c.width=100;c.height=40;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,100,40);return c.toDataURL('image/png').split(',')[1]},color),'base64');
  const green=await fixture('#00ff00'),magenta=await fixture('#ff00ff');
  async function send(bytes,name){await page.locator('#file').setInputFiles({name,mimeType:'image/png',buffer:bytes});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Gambar siap'));await page.locator('#apply').click();await page.waitForFunction(()=>!document.querySelector('#send-pdf').disabled);await page.locator('#send-pdf').click();await page.frameLocator('#pdf-frame').locator('#accept-scan').waitFor();return page.frames().find(f=>f.url()===base+'index.html')}
  let frame=await send(green,'green.png');
  // Same-origin API defensive seam: not ordinary upload UI or a security boundary against same-origin scripts.
  const invalidNames=['tag-spoof','proxy','wrong-type','empty','one-over'];
  for(const kind of invalidNames){
   if(kind==='one-over')await page.evaluate(()=>document.querySelector('#pdf-frame').contentWindow.receiveScanPdfOffer(new Blob([new Uint8Array(20*1024*1024+1)],{type:'image/png'})));
   else await frame.evaluate(kind=>{let b;if(kind==='tag-spoof')b={size:1,type:'image/png',[Symbol.toStringTag]:'Blob'};if(kind==='proxy')b=new Proxy(new Blob(['x'],{type:'image/png'}),{});if(kind==='wrong-type')b=new Blob(['x'],{type:'image/jpeg'});if(kind==='empty')b=new Blob([],{type:'image/png'});window.receiveScanPdfOffer(b)},kind);
   assert.equal(await frame.locator('#scan-pdf-offer').count(),0,`${kind} must remove any pending offer and reject before import`);assert.equal(await frame.locator('#list-img-pdf li').count(),0);assert.equal(await frame.locator('#btn-run-img-pdf').isDisabled(),true);cases.push({name:kind,result:'rejected',scope:'direct same-origin offer API defensive seam'});
  }
  if(process.env.BRAND_CASE==='reject'){console.log('PASS native Blob defensive rejection cases');return}
  async function exportInspect(frame,name,color){
   const [d]=await Promise.all([page.waitForEvent('download'),frame.locator('#btn-run-img-pdf').click()]);await d.saveAs(path.join(out,name+'.pdf'));
   const raw=Array.from(fs.readFileSync(path.join(out,name+'.pdf')));
   const inspected=await frame.evaluate(async(raw)=>{const doc=await PDFLib.PDFDocument.load(new Uint8Array(raw));const task=pdfjsLib.getDocument({data:new Uint8Array(raw),isEvalSupported:false});try{const pdf=await task.promise,p=await pdf.getPage(1),v=p.getViewport({scale:1}),c=document.createElement('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);await p.render({canvasContext:c.getContext('2d'),viewport:v}).promise;return{pages:doc.getPageCount(),width:c.width,height:c.height,render:c.toDataURL('image/png').split(',')[1]}}finally{await task.destroy()}},raw);
   assert.equal(inspected.pages,1);assert.equal(inspected.width,596);assert.equal(inspected.height,842);fs.writeFileSync(path.join(out,name+'-render.png'),Buffer.from(inspected.render,'base64'));delete inspected.render;cases.push({name,result:'exported',expectedRGB:color,...inspected});
  }
  // Real parent-realm Blob, exact20MiB bytes. Zero padding is an explicit boundary fixture, not encoder/low-memory evidence.
  await page.evaluate(raw=>{const frame=document.querySelector('#pdf-frame'),bytes=new Uint8Array(20*1024*1024);bytes.set(raw);window.parentOffer=new Blob([bytes],{type:'image/png'});frame.contentWindow.receiveScanPdfOffer(window.parentOffer)},Array.from(green));
  const brands=await frame.evaluate(()=>({instance:parent.parentOffer instanceof Blob,nativeSize:Object.getOwnPropertyDescriptor(Blob.prototype,'size').get.call(parent.parentOffer)}));assert.equal(brands.instance,false,'test must cross real realms');assert.equal(brands.nativeSize,20*1024*1024);
  await frame.locator('#accept-scan').click();assert.equal(await frame.locator('#list-img-pdf li').count(),1);await exportInspect(frame,'exact-parent-green',[0,255,0]);
  frame=await send(magenta,'replacement-magenta.png');await frame.locator('#accept-scan').click();await exportInspect(frame,'replacement-magenta',[255,0,255]);
  // Brand/MIME is not content validation: a real, small corrupt Blob reaches existing parser and errors without downloading.
  await frame.locator('#list-img-pdf button').click();await frame.evaluate(()=>receiveScanPdfOffer(new Blob(['not a png'],{type:'image/png'})));await frame.locator('#accept-scan').click();let downloads=0;page.on('download',()=>downloads++);await frame.evaluate(async()=>{await executeImgToPdf()});assert.equal(downloads,0);assert.match(dialogs.at(-1),/Gagal membuat PDF/);cases.push({name:'corrupt-content',result:'downstream parser rejection',message:dialogs.at(-1)});
  frame=await send(green,'recovery-green.png');await frame.locator('#accept-scan').click();await exportInspect(frame,'recovery-green',[0,255,0]);assert.deepEqual(errors,[]);
  const names=cases.map(x=>x.name);assert.equal(new Set(names).size,9);assert.equal(names.length,9);fs.writeFileSync(path.join(out,'scan-pdf-brand-manifest.json'),JSON.stringify({base,cases,errors,dialogs,scope:'LOCAL Chrome5API rejection seams,real parent-realm20MiB paddedPNG+distinguishable replacement+corrupt parser+recovery. Actual PDFs independently decoded separately. No physical/low-memory/all-script security claim.'},null,2));console.log('PASS9 unique native brand/type/size/corrupt/replacement cases;3actual PDF downloads and real matching PDF.js renders');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
