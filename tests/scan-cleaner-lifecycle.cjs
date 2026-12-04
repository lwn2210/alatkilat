const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
(async () => {
 const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH, args:['--no-sandbox']});
 try {
  const page = await browser.newPage({acceptDownloads:true});
  // Observe only native ImageBitmap instances returned to this page; no decoding substitution.
  await page.addInitScript(() => {
   window.bitmapCloses = 0;
   const native = window.createImageBitmap;
   window.createImageBitmap = async (...args) => {
    const bitmap = await native(...args), close = bitmap.close.bind(bitmap);
    bitmap.close = () => { window.bitmapCloses++; return close(); };
    return bitmap;
   };
  });
  await page.goto(process.env.SCAN_URL || 'http://127.0.0.1:18765/scan-cleaner.html');
  const png = async color => Buffer.from(await page.evaluate(color => {const c=document.createElement('canvas');c.width=2;c.height=2;const ctx=c.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,2,2);return c.toDataURL().split(',')[1]},color),'base64');
  const first=await png('#ff0000'), replacement=await png('#00ff00');
  const upload=async (name,mimeType,buffer,status) => {await page.locator('#file').setInputFiles({name,mimeType,buffer});await page.getByRole('status').getByText(status,{exact:false}).waitFor();};
  const valid=async (name,buffer) => upload(name,'image/png',buffer,'Gambar siap.');
  const apply=async () => {await page.locator('#apply').click();await page.getByRole('status').getByText('Pratinjau siap.',{exact:false}).waitFor();assert.equal(await page.locator('#download').isDisabled(),false);};
  const stale=async () => {assert.equal(await page.locator('#download').isDisabled(),true);assert.deepEqual(await page.locator('#after').evaluate(c=>[c.width,c.height]),[0,0]);};
  const observed=[];
  await valid('first.png',first); await apply();
  await page.locator('#x').fill(''); await page.locator('#apply').click(); await page.getByRole('status').getByText('Isi semua angka pengaturan.',{exact:false}).waitFor(); await stale();
  await page.locator('#x').fill('2'); await page.locator('#apply').click(); await page.getByRole('status').getByText('Periksa angka potong',{exact:false}).waitFor(); await stale();
  await page.locator('#x').fill('0'); await apply();
  await valid('replacement.png',replacement); observed.push(['valid replacement',await page.evaluate(()=>bitmapCloses),1]); await stale(); await apply();
  // Playwright setInputFiles bypasses the native chooser's accept filter for this invalid type.
  await upload('unsupported.txt','text/plain',Buffer.from('not an image'),'Gambar gagal dibaca.'); observed.push(['unsupported replacement (chooser filter bypass)',await page.evaluate(()=>bitmapCloses),2]); await stale();
  await valid('first-again.png',first); await apply();
  await upload('corrupt.png','image/png',Buffer.from('corrupt bytes'),'Gambar gagal dibaca.'); observed.push(['corrupt replacement',await page.evaluate(()=>bitmapCloses),3]); await stale();
  await valid('recovery.png',replacement); await apply();
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  await download.saveAs(process.env.SCAN_RECOVERY_ARTIFACT);
  assert.equal(download.suggestedFilename(),'scan-cleaner.png');
  console.log('close observations:',JSON.stringify(observed));
  for(const [label,actual,expected] of observed) assert.equal(actual,expected,`${label}: previous native bitmap must close`);
  console.log('PASS invalid settings/type/corrupt stale-export guards and distinct recovery PNG');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
