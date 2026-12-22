// Run with playwright-core installed and Edge available. Set CHANNEL for another Chromium channel.
const {chromium} = require('playwright-core');
const assert = require('node:assert/strict');
const {pathToFileURL} = require('node:url');
const path = require('node:path');

async function exercise(browser, file) {
  const page = await browser.newPage({
    viewport: {width:375, height:667}, hasTouch:true, isMobile:true, deviceScaleFactor:2
  });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(4000);
  await page.addInitScript(() => {
    for (const key of ['cv-onb','cv-nostart']) localStorage.setItem(key,'1');
  });
  const client = await page.context().newCDPSession(page);
  const touch = (type, ...points) => client.send('Input.dispatchTouchEvent', {
    type:'touch'+type, touchPoints:points.map(([x,y],id) => ({x,y,id}))
  });
  const settle = () => page.waitForTimeout(380);
  async function drag(a,b,end='End') {
    await touch('Start',a);
    await touch('Move',a.map((v,i)=>(v+b[i])/2));
    await touch('Move',b);
    await touch(end);
  }
  async function tap(selector) {
    await page.locator(selector).tap();
    await settle();
  }
  const undo = () => tap('#top .tch >> nth=0');
  const redo = () => tap('#top .tch >> nth=1');
  const nodes = () => page.evaluate(() => JSON.stringify(doc.nodes,rep));
  await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href);
  await settle();
  await tap('[data-t=rect]');
  await drag([95,170],[225,300]);
  const saved = await nodes();
  assert.equal(JSON.parse(saved)[0].type,'rect');
  await page.reload();
  await page.waitForFunction(() => doc.nodes.length===1);
  assert.equal(await nodes(),saved);
  const pid = await page.evaluate(() => doc.pid);
  assert.ok(pid);
  await settle();
  // Reload fits the document. Restore the initial view for the touch coordinates below.
  await page.evaluate(()=>{view={x:80,y:80,z:1};viewUpd()});
  await drag([160,230],[215,280],'Cancel');
  assert.equal(await nodes(),saved);
  await page.evaluate(() => {selAll();startDistort()});
  await drag([95,170],[58,135]);
  await settle();
  const distorted = await nodes();
  assert.notDeepEqual(JSON.parse(distorted)[0].dq[0],[0,0]);
  assert.notEqual(distorted,saved);
  await undo();
  assert.equal(await nodes(),saved);
  await redo();
  assert.equal(await nodes(),distorted);
  await undo();
  await tap('[data-t=frame]');
  await drag([50,145],[310,480]);
  await settle();
  await tap('[data-t=pen]');
  await drag([95,320],[140,270]);
  await drag([245,380],[270,430]);
  const draft = await page.evaluate(()=>pen.pts);
  assert.equal(draft.length,2);
  await settle();
  await undo();
  assert.deepEqual(await page.evaluate(()=>pen.pts),draft.slice(0,1));
  await redo();
  assert.deepEqual(await page.evaluate(()=>pen.pts),draft);
  await touch('Start',[62,450],[125,430]);
  await touch('End');
  await settle();
  assert.equal(await page.evaluate(()=>pen.pts.length),1);
  await touch('Start',[62,450],[125,430],[195,450]);
  await touch('End');
  await settle();
  assert.deepEqual(await page.evaluate(()=>pen.pts),draft);
  await tap('[data-t=move]');
  await page.waitForFunction(()=>doc.nodes.some(n=>n.type==='frame' && n.children.some(c=>c.type==='path')));
  const beforeText = await nodes();
  await tap('[data-t=text]');
  await page.touchscreen.tap(145,510);
  await page.keyboard.insertText('Mobile');
  await page.waitForFunction(()=>editing?.text==='Mobile');
  await undo();
  assert.equal(await nodes(),beforeText);
  await redo();
  assert.ok(JSON.parse(await nodes()).some(n=>n.text==='Mobile'));
  await page.waitForFunction(async()=> (await kvGet('recent'))?.length);
  await page.waitForTimeout(800);
  assert.deepEqual(await page.evaluate(async()=> (await kvGet('recent')).map(r=>r.pid)),[pid]);

  const sizes = [[320,568],[360,800],[390,844],[430,932],[568,320],[667,375],
    [721,360],[768,1024],[812,375],[844,390],[932,430],[1024,768]];
  for (const [width,height] of sizes) {
    await page.setViewportSize({width,height});
    await settle();
    const box = await page.locator('#bExport').boundingBox();
    assert.ok(box.x>=0 && box.x+box.width<=width,'Export at '+width);
    assert.ok((await page.locator('#pname').boundingBox()).width>=60,'Name at '+width);
  }
  await page.evaluate(()=>startShow());
  for (const [width,height] of sizes.filter(([w,h])=>w>700 && h<500)) {
    await page.setViewportSize({width,height});
    await settle();
    for (const selector of ['#stNew','#stOpen','#stX']) {
      const button = page.locator(selector);
      await button.scrollIntoViewIfNeeded();
      await button.tap({trial:true});
    }
  }
  assert.deepEqual(errors,[]);
  const tour = await browser.newPage({viewport:{width:844,height:390},hasTouch:true,isMobile:true});
  await tour.goto(page.url());
  await tour.locator('#onb').waitFor();
  // Let the intro finish its autoplay check before advancing to the first card.
  await tour.waitForTimeout(900);
  await tour.touchscreen.tap(300,150);
  await tour.locator('.onbC').waitFor({timeout:4000});
  await tour.setViewportSize({width:568,height:320});
  await tour.locator('.onbNx').tap();
  await tour.waitForTimeout(400);
  for(const selector of ['.onbNx','.onbSk']){
    const box=await tour.locator(selector).boundingBox();
    assert.ok(box.y>=0 && box.y+box.height<=320,selector);
  }
  await tour.close();
  console.log(file,'passed');
  await page.close();
}

(async()=>{
  const browser = await chromium.launch({channel:process.env.CHANNEL || 'msedge'});
  try {
    for (const file of ['editor.html','CocoaCanvas-standalone.html']) await exercise(browser,file);
  } finally {await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
