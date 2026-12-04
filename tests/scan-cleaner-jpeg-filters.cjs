const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
(async()=>{
 const root=path.resolve(__dirname,'..'), out=process.env.OUTPUT_DIR;assert.ok(out);fs.mkdirSync(out,{recursive:true});
 const server=http.createServer((req,res)=>{const f=path.resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!f.startsWith(root+path.sep))return res.writeHead(403).end();fs.readFile(f,(e,b)=>{if(e)return res.writeHead(404).end();res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.html')?'text/html':'application/octet-stream');res.end(b)})});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;const cases=[],errors=[];
 try{
  browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});const p=await browser.newPage({acceptDownloads:true});p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  await p.addInitScript(()=>{const add=EventTarget.prototype.addEventListener;EventTarget.prototype.addEventListener=function(type,fn,options){if((this.id==='file'&&type==='change')||(this.id==='apply'&&type==='click')){const id=this.id;return add.call(this,type,function(...args){const result=fn.apply(this,args);window[id+'Done']=Promise.resolve(result);return result},options)}return add.call(this,type,fn,options)}});
  assert.equal((await p.goto(`http://127.0.0.1:${server.address().port}/scan-cleaner.html`)).status(),200);
  const fixtures=await p.evaluate(async()=>{const c=document.createElement('canvas');c.width=80;c.height=40;const x=c.getContext('2d');for(const [color,a,b] of [['rgb(40,80,120)',0,0],['rgb(100,120,140)',40,0],['rgb(160,120,80)',0,20],['rgb(220,180,140)',40,20]]){x.fillStyle=color;x.fillRect(a,b,40,20)}return {png:c.toDataURL().split(',')[1],jpeg:Array.from(new Uint8Array(await(await new Promise(r=>c.toBlob(r,'image/jpeg',1))).arrayBuffer()))}});
  const raw=Buffer.from(fixtures.jpeg);fs.writeFileSync(path.join(out,'source.jpg'),raw);fs.writeFileSync(path.join(out,'source.png'),Buffer.from(fixtures.png,'base64'));
  function oriented(n,big){const payload=big?Buffer.from([69,120,105,102,0,0,77,77,0,42,0,0,0,8,0,1,1,18,0,3,0,0,0,1,0,n,0,0,0,0,0,0]):Buffer.from([69,120,105,102,0,0,73,73,42,0,8,0,0,0,1,0,18,1,3,0,1,0,0,0,n,0,0,0,0,0,0,0]);const head=Buffer.alloc(4);head[0]=255;head[1]=225;head.writeUInt16BE(payload.length+2,2);return Buffer.concat([raw.subarray(0,2),head,payload,raw.subarray(2)])}
  async function load(name,mimeType,buffer){await p.locator('#file').setInputFiles({name,mimeType,buffer});await p.evaluate(()=>window.fileDone);assert.match(await p.locator('#status').textContent(),/Gambar siap/);assert.ok(await p.locator('#download').isDisabled())}
  async function download(tag){await p.locator('#apply').click();await p.evaluate(()=>window.applyDone);assert.match(await p.locator('#status').textContent(),/Pratinjau siap/);assert.ok(await p.locator('#download').isEnabled());const [d]=await Promise.all([p.waitForEvent('download'),p.locator('#download').click()]);assert.equal(d.suggestedFilename(),'scan-cleaner.png');await d.saveAs(path.join(out,tag+'.png'))}
  for(const big of [false,true])for(let n=1;n<=8;n++){
   const tag=`exif-${big?'be':'le'}-${n}`;await load(tag+'.jpg','image/jpeg',oriented(n,big));assert.equal(await p.locator('#width').inputValue(),n>=5?'40':'80');assert.equal(await p.locator('#height').inputValue(),n>=5?'80':'40');await download(tag);cases.push({id:tag,file:tag+'.png',kind:'exif',orientation:n,bigEndian:big});console.log('PASS real JPEG EXIF upload/download',tag);
  }
  for(const rotation of [0,90,180,270]){
   const tag='filters-rotation-'+rotation;await load('filter.png','image/png',Buffer.from(fixtures.png,'base64'));await p.locator('#rotation').selectOption(String(rotation));await p.locator('#brightness').fill('150');await p.locator('#contrast').fill('120');await download(tag);cases.push({id:tag,file:tag+'.png',kind:'filters',rotation,brightness:150,contrast:120});console.log('PASS actual non-neutral PNG filters/rotation download',rotation);
  }
  await load('contrast.png','image/png',Buffer.from(fixtures.png,'base64'));await p.locator('#rotation').selectOption('0');await p.locator('#brightness').fill('100');await p.locator('#contrast').fill('0');await download('contrast-zero');cases.push({id:'contrast-zero',file:'contrast-zero.png',kind:'contrast-zero'});
  assert.deepEqual(errors,[]);assert.equal(cases.length,21);assert.equal(new Set(cases.map(c=>c.id)).size,21);
  fs.writeFileSync(path.join(out,'jpeg-filters-browser.json'),JSON.stringify({scope:'Real localhost Chrome, complete captured handlers, actual PNG downloads; synthetic valid JPEG APP1 metadata, no decoder/encoder substitution',browser:browser.version(),resolvedURL:p.url(),cases,errors},null,2));console.log('PASS finite21 actual downloads; independent native verification pending');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r))}
})().catch(e=>{console.error(e);process.exitCode=1});
