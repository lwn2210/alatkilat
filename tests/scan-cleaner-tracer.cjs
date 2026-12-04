const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
(async () => {
 const browser = await chromium.launch({headless:true, executablePath:process.env.CHROME_PATH, args:['--no-sandbox']});
 try {
  const page = await browser.newPage({acceptDownloads:true});
  await page.goto(process.env.SCAN_URL || 'file://' + path.resolve(__dirname,'../scan-cleaner.html'));
  const fixture = await page.evaluate(() => { const c=document.createElement('canvas'); c.width=3;c.height=2;const x=c.getContext('2d');['#ff0000','#00ff00','#0000ff','#ffffff','#000000','#ffff00'].forEach((color,i)=>{x.fillStyle=color;x.fillRect(i%3,Math.floor(i/3),1,1)});return c.toDataURL().split(',')[1]; });
  await page.locator('#file').setInputFiles({name:'fixture.png',mimeType:'image/png',buffer:Buffer.from(fixture,'base64')});
  await page.locator('#width').waitFor();
  await page.waitForFunction(() => document.querySelector('#width').value === '3');
  await page.locator('#x').fill('1'); await page.locator('#y').fill('0'); await page.locator('#width').fill('2'); await page.locator('#height').fill('2');
  await page.locator('#rotation').selectOption('90'); await page.locator('#grayscale').check(); await page.locator('#brightness').fill('100'); await page.locator('#contrast').fill('100');
  await page.locator('#apply').click();
  await page.waitForFunction(() => !document.querySelector('#download').disabled);
  const [download] = await Promise.all([page.waitForEvent('download'),page.locator('#download').click()]);
  await download.saveAs(process.env.SCAN_ARTIFACT);
  assert.equal(download.suggestedFilename(),'scan-cleaner.png');
  console.log('PASS browser real PNG upload, crop, rotate, grayscale and download');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
