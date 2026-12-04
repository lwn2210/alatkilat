const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
(async()=>{
 const root=process.cwd(),out=path.resolve(process.env.OUTPUT_DIR||'.artifacts/scan-pdf-lifecycle');fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+path.sep)){res.writeHead(403);return res.end()}fs.readFile(p,(e,b)=>{if(e){res.writeHead(404);return res.end()}res.setHeader('Content-Type',/\.(js|mjs)$/.test(p)?'text/javascript':/\.html$/.test(p)?'text/html':'application/octet-stream');res.end(b)})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});const page=await browser.newPage({acceptDownloads:true});page.setDefaultTimeout(35000);const errors=[];page.on('pageerror',e=>errors.push(e.message));const base=`http://127.0.0.1:${server.address().port}/`;
  await page.goto(base+'scan-cleaner.html');
  const fixture=async color=>Buffer.from(await page.evaluate(color=>{const c=document.createElement('canvas');c.width=100;c.height=40;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,100,40);return c.toDataURL('image/png').split(',')[1]},color),'base64');
  const red=await fixture('#ff0000'),blue=await fixture('#0000ff');
  await page.locator('#file').setInputFiles({name:'red.png',mimeType:'image/png',buffer:red});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Gambar siap'));await page.locator('#apply').click();await page.waitForFunction(()=>!document.querySelector('#send-pdf').disabled);await page.locator('#send-pdf').click();
  const frame=page.frameLocator('#pdf-frame'),cases=[];await frame.locator('#accept-scan').waitFor();
  async function inspect(name,expectedRGB){
   const [download]=await Promise.all([page.waitForEvent('download'),frame.locator('#btn-run-img-pdf').click()]);const pdfPath=path.join(out,name+'.pdf');await download.saveAs(pdfPath);
   const raw=Array.from(fs.readFileSync(pdfPath));
   const result=await frame.locator('body').evaluate(async(_,raw)=>{const bytes=new Uint8Array(raw),doc=await PDFLib.PDFDocument.load(bytes),task=pdfjsLib.getDocument({data:new Uint8Array(raw),isEvalSupported:false});try{const pdf=await task.promise,p=await pdf.getPage(1),v=p.getViewport({scale:1}),c=document.createElement('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);const ctx=c.getContext('2d');await p.render({canvasContext:ctx,viewport:v}).promise;return {pages:doc.getPageCount(),width:c.width,height:c.height,rgb:Array.from(ctx.getImageData(Math.floor(c.width/2),Math.floor(c.height/2),1,1).data).slice(0,3),png:c.toDataURL('image/png').split(',')[1]}}finally{await task.destroy()}},raw);
   assert.equal(result.pages,1);assert.deepEqual(result.rgb,expectedRGB,`${name} center pixel`);fs.writeFileSync(path.join(out,name+'-render.png'),Buffer.from(result.png,'base64'));delete result.png;cases.push({name,expectedRGB,...result,pdf:name+'.pdf',png:name+'-render.png'});
  }
  async function reload(){const destination=page.frames().find(f=>f.url()===base+'index.html');assert.ok(destination);await Promise.all([destination.waitForNavigation({waitUntil:'load'}),destination.evaluate(()=>location.reload())]);await destination.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));assert.equal(await frame.locator('#scan-pdf-offer').count(),0,'completed destination reload must not resurrect offer');assert.equal(await frame.locator('#list-img-pdf li').count(),0);assert.equal(await frame.locator('#btn-run-img-pdf').isDisabled(),true);}
  async function resend(){await page.locator('#send-pdf').click();await frame.locator('#accept-scan').waitFor();}
  await frame.locator('#accept-scan').click();await frame.locator('#list-img-pdf li').waitFor();await inspect('transferred-red',[255,0,0]);await reload();
  await resend();await frame.locator('#decline-scan').click();assert.equal(await frame.locator('#scan-pdf-offer').count(),0);await reload();
  await resend();await frame.locator('#input-img-pdf').setInputFiles({name:'manual-blue.png',mimeType:'image/png',buffer:blue});
  assert.equal(await frame.locator('#scan-pdf-offer').count(),0,'manual file input must invalidate the older pending scan offer');assert.equal(await frame.locator('#accept-scan').count(),0,'older accept control must not remain available');
  assert.match(await frame.locator('#list-img-pdf').innerText(),/manual-blue\.png/);assert.equal(await frame.locator('#list-img-pdf li').count(),1);await inspect('manual-blue',[0,0,255]);
  await resend();assert.equal(await frame.locator('#list-img-pdf li').count(),0);await frame.locator('#accept-scan').click();await frame.locator('#list-img-pdf li').waitFor();await inspect('reoffer-red',[255,0,0]);
  assert.deepEqual(errors,[]);assert.deepEqual(cases.map(x=>x.name),['transferred-red','manual-blue','reoffer-red']);fs.writeFileSync(path.join(out,'scan-pdf-lifecycle-manifest.json'),JSON.stringify({base,cases,errors,scope:'Local real Chrome; actual input-change, accept/decline destination reload and explicit Send again; actual PDFs reopened with PDFLib and rendered with matching PDF.js; center pixels asserted. No deployed, physical-device, or detached-script-control claim.'},null,2));console.log('PASS manual invalidation, one-shot reload after accept and decline, explicit resend, three real PDF downloads and rendered RGB');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
