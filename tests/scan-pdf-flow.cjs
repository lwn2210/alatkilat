const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),assert=require('node:assert/strict');
(async()=>{
 const root=process.cwd(),out=path.resolve(process.env.OUTPUT_DIR||'.artifacts/scan-pdf-flow');fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{const p=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!p.startsWith(root+path.sep)){res.writeHead(403);return res.end()}fs.readFile(p,(e,b)=>{if(e){res.writeHead(404);return res.end()}res.setHeader('Content-Type',/\.(js|mjs)$/.test(p)?'text/javascript':/\.html$/.test(p)?'text/html':'application/octet-stream');res.end(b)})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});const page=await browser.newPage({acceptDownloads:true});const errors=[];page.on('pageerror',e=>errors.push(e.message));const base=`http://127.0.0.1:${server.address().port}/`;page.setDefaultTimeout(35000);
  await page.goto(base+'scan-cleaner.html');
  assert.equal(await page.locator('#send-pdf').count(),1,'explicit Scan Cleaner → PDF button required');
  assert.equal(await page.locator('#send-pdf').isDisabled(),true,'send requires current preview');
  if(process.env.FLOW_CASE==='copy'){
   const text=await page.locator('main').innerText();assert.match(text,/16 MP/,'destination lower pixel budget must be disclosed');assert.match(text,/memori halaman/,'in-memory session disclosure required');assert.match(text,/Unduh dahulu/,'loss on edit/reload disclosure required');assert.doesNotMatch(text,/atau ekspor PDF\./,'old unsupported-PDF copy must not contradict handoff');console.log('PASS finite flow limitations/session-loss copy');return;
  }
  const fixture=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=100;c.height=40;const x=c.getContext('2d');x.fillStyle='#ff0000';x.fillRect(0,0,50,40);x.fillStyle='#0000ff';x.fillRect(50,0,50,40);return c.toDataURL('image/png').split(',')[1]});
  await page.locator('#file').setInputFiles({name:'two-colors.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Gambar siap'));
  await page.locator('#x').fill('20');await page.locator('#width').fill('60');await page.locator('#rotation').selectOption('90');await page.locator('#apply').click();await page.waitForFunction(()=>!document.querySelector('#download').disabled);
  assert.equal(await page.locator('#send-pdf').isDisabled(),false);await page.locator('#send-pdf').click();
  const frame=page.frameLocator('#pdf-frame');await frame.locator('#accept-scan').waitFor();assert.equal(await frame.locator('#list-img-pdf li').count(),0,'no implicit import');
  if(process.env.FLOW_CASE==='decline'){
   assert.equal(await frame.locator('#decline-scan').count(),1,'explicit decline offer button required');
   await frame.locator('#decline-scan').click();assert.equal(await frame.locator('#scan-pdf-offer').count(),0);assert.equal(await frame.locator('#list-img-pdf li').count(),0);assert.equal(await frame.locator('#btn-run-img-pdf').isDisabled(),true);assert.deepEqual(errors,[]);console.log('PASS decline leaves ImagePDF list empty and export disabled');return;
  }
  await frame.locator('#accept-scan').click();await frame.locator('#list-img-pdf li').waitFor();assert.equal(await frame.locator('#list-img-pdf li').count(),1);assert.equal(await frame.locator('#list-img-pdf').innerText().then(t=>t.includes('scan-cleaner.png')),true);
  const [download]=await Promise.all([page.waitForEvent('download'),frame.locator('#btn-run-img-pdf').click()]);await download.saveAs(path.join(out,'scan-flow.pdf'));
  const pdfBytes=fs.readFileSync(path.join(out,'scan-flow.pdf'));const raw=Array.from(pdfBytes);
  const inspected=await frame.locator('body').evaluate(async(_,raw)=>{const doc=await PDFLib.PDFDocument.load(new Uint8Array(raw));const count=doc.getPageCount();const task=pdfjsLib.getDocument({data:new Uint8Array(raw),isEvalSupported:false});const pdf=await task.promise;try{const p=await pdf.getPage(1),v=p.getViewport({scale:1}),c=document.createElement('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);await p.render({canvasContext:c.getContext('2d'),viewport:v}).promise;const data=c.toDataURL('image/png').split(',')[1];return {count,width:c.width,height:c.height,render:data}}finally{await task.destroy()}},raw);
  assert.equal(inspected.count,1);assert.equal(inspected.width,596);assert.equal(inspected.height,842);fs.writeFileSync(path.join(out,'scan-flow-render.png'),Buffer.from(inspected.render,'base64'));delete inspected.render;
  assert.deepEqual(errors,[],'no pageerror');fs.writeFileSync(path.join(out,'flow-manifest.json'),JSON.stringify({base,inspected,errors,artifacts:['scan-flow.pdf','scan-flow-render.png'],scope:'local Chrome real PNG crop+rotate → explicit offer+accept → PDFLib reopen and actual matching PDF.js render; independent pixels checked separately'},null,2));console.log('PASS real Scan Cleaner crop/rotate → explicit accept → downloaded one-page PDF reopened/rendered');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
