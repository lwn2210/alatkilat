const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const http=require('http'),fs=require('fs'),path=require('path'),assert=require('assert/strict');
(async()=>{
 const root=process.cwd(), server=http.createServer((req,res)=>{const f=path.join(root,new URL(req.url,'http://localhost').pathname);fs.readFile(f,(e,b)=>{if(e){res.statusCode=404;return res.end()}res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':'text/html');res.end(b)})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});
 try{
  const page=await browser.newPage(); await page.goto(`http://127.0.0.1:${server.address().port}/scan-cleaner.html`);
  const bytes=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=10;c.height=10;return c.toDataURL().split(',')[1]}),'base64');
  await page.locator('#file').setInputFiles({name:'x.png',mimeType:'image/png',buffer:bytes});await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Gambar siap'));
  await page.evaluate(()=>{for(const key of ['width','height']){const d=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,key);Object.defineProperty(HTMLCanvasElement.prototype,key,{...d,get(){return this.id==='after'&&window.meta?window.meta[key]:d.get.call(this)}})}const d=Object.getOwnPropertyDescriptor(Blob.prototype,'size');Object.defineProperty(Blob.prototype,'size',{...d,get(){return window.sizes?.get(this)??d.get.call(this)}});window.sizes=new WeakMap();const fn=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(cb,...args){return fn.call(this,b=>{if(window.meta&&b)window.sizes.set(b,window.meta.size);cb(b)},...args)}});
  async function add(width,height,size){await page.evaluate(meta=>window.meta=meta,{width,height,size});await page.locator('#apply').click();await page.waitForFunction(()=>!document.querySelector('#queue-add').disabled);await page.locator('#queue-add').click()}
  await add(1,1,10485760);await add(1,1,10485760);assert.equal(await page.locator('#queue-list li').count(),2);await add(1,1,1);assert.equal(await page.locator('#queue-list li').count(),2);assert.match(await page.locator('#queue-status').innerText(),/Batas antrean/);
  await page.getByRole('button',{name:'Hapus halaman 2'}).click();await page.getByRole('button',{name:'Hapus halaman 1'}).click();
  await add(4000,4000,1);await add(4000,4000,1);assert.equal(await page.locator('#queue-list li').count(),2);await add(1,1,1);assert.equal(await page.locator('#queue-list li').count(),2);assert.match(await page.locator('#queue-status').innerText(),/Batas antrean/);
  console.log('PASS independent instrumented exact/+1 aggregate bytes and aggregate pixels');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
