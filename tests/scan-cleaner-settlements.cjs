const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const out=process.env.SCAN_EVIDENCE||'.'; fs.mkdirSync(out,{recursive:true});
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});try{
const page=await browser.newPage({acceptDownloads:true});
await page.addInitScript(()=>{
 const nativeAdd=EventTarget.prototype.addEventListener;
 window.jobs={change:[],click:[]}; window.staging=[]; window.bitmapCloseCount=0; window.gates={};
 EventTarget.prototype.addEventListener=function(type,fn,opts){if((this.id==='file'&&type==='change')||(this.id==='apply'&&type==='click')){const wrapped=function(...a){const p=Promise.resolve(fn.apply(this,a));window.jobs[type].push(p);return p};return nativeAdd.call(this,type,wrapped,opts)}return nativeAdd.call(this,type,fn,opts)};
 const create=document.createElement.bind(document);document.createElement=function(name,...args){const el=create(name,...args);if(name.toLowerCase()==='canvas')window.staging.push(el);return el};
 const ab=Blob.prototype.arrayBuffer;Blob.prototype.arrayBuffer=async function(){const v=await ab.call(this);const g=window.gates.read;if(g&&!g.used){g.used=true;g.ready();await g.wait;if(g.error)throw Error('controlled read error')}return v};
 const dec=window.createImageBitmap;window.createImageBitmap=async function(...args){const b=await dec.apply(this,args);const close=b.close.bind(b);b.close=()=>{window.bitmapCloseCount++;close()};const g=window.gates.decode;if(g&&!g.used){g.used=true;g.ready();await g.wait;if(g.error){b.close();throw Error('controlled decode error')}}return b};
 const tb=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(cb,...args){if(window.throwEncoding){window.throwEncoding=false;throw Error('controlled encoder error')}return tb.call(this,b=>{const g=window.gates.encode;if(g&&!g.used){g.used=true;g.ready();g.wait.then(()=>{if(g.error){try{cb(null)}catch(e){}}else cb(g.null?null:b)});return}cb(b)},...args)};
 window.makeGate=(name,options={})=>{let ready,release;const reached=new Promise(r=>ready=r),wait=new Promise(r=>release=r);window.gates[name]={...options,ready,wait,reached,release}};
});
await page.goto(process.env.SCAN_URL||'http://127.0.0.1:18765/scan-cleaner.html');
const fixture=async color=>Buffer.from(await page.evaluate(color=>{const c=document.createElement('canvas');c.width=3;c.height=2;const x=c.getContext('2d');x.fillStyle=color;x.fillRect(0,0,3,2);return c.toDataURL().split(',')[1]},color),'base64');
const red=await fixture('#ff0000'),green=await fixture('#00ff00');await page.evaluate(()=>{window.staging=[]});
const up=async(name,buf)=>{await page.locator('#file').setInputFiles({name,mimeType:'image/png',buffer:buf})};
const awaitJob=async(type,index=-1)=>page.evaluate(async({type,index})=>{const jobs=window.jobs[type];await jobs[index<0?jobs.length-1:index]}, {type,index});
const apply=async()=>{await page.locator('#apply').click();await awaitJob('click')};
const clean=async label=>{const v=await page.evaluate(()=>window.staging.map(c=>[c.width,c.height]));assert.ok(v.length,`${label}: no staging canvas`);assert.deepEqual(v.map(x=>x.join('x')),v.map(()=> '0x0'),`${label}: staging canvas not zeroed`)};
await up('red.png',red);await awaitJob('change');await apply();await clean('success');
console.log('PASS cleanup success');
const status=()=>page.locator('#status').textContent();
const gate=async(name,opts={})=>page.evaluate(({name,opts})=>window.makeGate(name,opts),{name,opts});
const reached=async name=>page.evaluate(name=>window.gates[name].reached,name);
const release=async name=>page.evaluate(name=>{window.gates[name].release()},name);
const captured=async type=>page.evaluate(type=>window.jobs[type].length-1,type);
const snapshot=async()=>({status:await status(),disabled:await page.locator('#download').isDisabled()});
const download=async(id)=>{const [d]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);const p=path.join(out,id+'.png');await d.saveAs(p);return {id,path:path.resolve(p),sha256:crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex')}};
const artifacts=[];let downloads=0;const pageErrors=[];page.on('download',()=>downloads++);page.on('pageerror',e=>pageErrors.push(String(e)));
for(const stage of ['read','decode']) for(const error of [false,true]){
 await gate(stage,{error});await up('old.png',red);await reached(stage);const old=await captured('change');
 await up('new.png',green);await awaitJob('change');const before=await snapshot();const closed=await page.evaluate(()=>window.bitmapCloseCount);await release(stage);await awaitJob('change',old);assert.deepEqual(await snapshot(),before,`${stage} obsolete ${error?'error':'success'}`);
 if(stage==='decode'&&!error)assert.equal(await page.evaluate(()=>window.bitmapCloseCount),closed+1,'obsolete bitmap closed');
 console.log(`PASS ${stage} obsolete ${error?'error':'success'}`);
}
await apply();artifacts.push(await download('replacement-green'));
await gate('decode');await up('pending.png',red);await reached('decode');const pending=await captured('change');await page.locator('#brightness').fill('80');await page.locator('#apply').click();await awaitJob('click');await release('decode');await awaitJob('change',pending);assert.match(await status(),/Gambar siap/);await apply();artifacts.push(await download('pending-settings-red'));console.log('PASS pending decode settings ownership');
for(const outcome of ['success','null']){
 await gate('encode',{null:outcome==='null'});await page.locator('#apply').click();await reached('encode');const old=await captured('click');await page.locator('#brightness').fill('100');const before=await snapshot();await release('encode');await awaitJob('click',old);assert.deepEqual(await snapshot(),before,`obsolete encode ${outcome}`);await clean(`obsolete encode ${outcome}`);console.log(`PASS obsolete encode ${outcome}`);
}
await gate('encode',{null:true});await page.locator('#apply').click();await reached('encode');const current=await captured('click');await release('encode');await awaitJob('click',current);assert.match(await status(),/PNG gagal dibuat.*coba lagi/i);assert.equal(await page.locator('#download').isDisabled(),true);await clean('current null');await apply();artifacts.push(await download('null-recovery-red'));console.log('PASS current null and same-image recovery');
await page.evaluate(()=>{window.throwEncoding=true});await apply();assert.match(await status(),/controlled encoder error.*coba lagi/i);await clean('encoder synchronous error');console.log('PASS current controlled encoder throw cleanup');
for(const outcome of ['success','null']){
 await up('encode-old-red.png',red);await awaitJob('change');await gate('encode',{null:outcome==='null'});await page.locator('#apply').click();await reached('encode');const old=await captured('click');
 await up('encode-new-green.png',green);await awaitJob('change');await apply();const before=await snapshot();const count=downloads;await release('encode');await awaitJob('click',old);assert.deepEqual(await snapshot(),before,`replacement encode ${outcome}`);assert.equal(downloads,count);await clean(`replacement encode ${outcome}`);artifacts.push(await download('encode-replacement-'+outcome+'-green'));console.log(`PASS replacement encode ${outcome}`);
}
assert.deepEqual(pageErrors,[]);assert.equal(downloads,artifacts.length);
fs.writeFileSync(path.join(out,'settlements-browser.json'),JSON.stringify({status:'PASS',browser:browser.version(),downloads,pageErrors,cases:['cleanup-success','read-obsolete-success','read-obsolete-error','decode-obsolete-success','decode-obsolete-error','pending-decode-settings','encode-obsolete-success','encode-obsolete-null','encode-current-null-retry','encode-current-throw','encode-replacement-success','encode-replacement-null']},null,2));
fs.writeFileSync(path.join(out,'settlements-artifacts.json'),JSON.stringify(artifacts,null,2));
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
