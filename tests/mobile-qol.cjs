// Run with the same playwright-core and Edge setup as mobile.cjs.
const assert = require('node:assert/strict');
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('node:url');
const path = require('node:path');

async function exercise(browser,file) {
  const page = await browser.newPage({
    viewport:{width:375,height:667},isMobile:true,hasTouch:true,deviceScaleFactor:2
  });
  const errors = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(4500);
  await page.addInitScript(()=>{
    for(const k of ['cv-onb','cv-nostart'])localStorage.setItem(k,'1');
  });
  const session = await page.context().newCDPSession(page);
  const touch = (type,...points)=>session.send('Input.dispatchTouchEvent',{
    type:'touch'+type,touchPoints:points.map(([x,y],id)=>({x,y,id}))
  });
  const wait = ()=>page.waitForTimeout(360);
  async function tap(s){await page.locator(s).tap();await wait()}
  async function point(x,y){await page.touchscreen.tap(x,y);await page.waitForTimeout(80)}
  async function stroke(start,end){
    await touch('Start',start);
    await touch('Move',end);
    await page.locator('#detailLens:not([hidden])').waitFor();
    await touch('End');
    await wait();
    assert.ok(await page.locator('#detailLens').isHidden());
  }
  const action = name=>tap('[data-path="'+name+'"]');
  const points = ()=>page.evaluate(()=>doc.nodes[0].pts);
  const size = async(width,height)=>{await page.setViewportSize({width,height});await wait()};
  await page.goto(pathToFileURL(path.resolve(__dirname,'..',file)).href);
  await wait();
  await tap('[data-t=pen]');
  await point(80,270);
  assert.ok(await page.locator('[data-path=finish]').isDisabled());
  await action('cancel');
  assert.deepEqual(await page.evaluate(()=>[doc.nodes.length,H.length,tool]),[0,0,'move']);
  await tap('[data-t=pen]');
  await stroke([80,270],[130,190]);
  await stroke([270,270],[315,350]);
  await action('finish');
  await page.locator('#saveState[data-state=saved]').waitFor();
  await point(126,226);await point(126,226);await wait();
  await point(80,270);await wait();
  const original=(await points())[0];
  await action('break');
  await stroke([130,190],[174,217]);
  const moved=(await points())[0];
  assert.equal(moved.ix,original.ix);
  assert.equal(moved.iy,original.iy);
  assert.notEqual(moved.ox,original.ox);
  await action('corner');
  const corner=(await points())[0];
  assert.deepEqual([corner.ix,corner.iy,corner.ox,corner.oy],[0,0,0,0]);
  await action('smooth');
  const smooth=(await points())[0];
  assert.ok(!smooth.independent && smooth.ox && smooth.ix===-smooth.ox);
  assert.ok(await page.locator('[data-path=delete]').isDisabled());
  // Restore original geometry before tapping the midpoint.
  for(let i=0;i<4;i++)await tap('#top .tch[data-c=undo]');
  assert.deepEqual((await points())[0],original);
  await point(177,210);await wait();
  assert.equal((await points()).length,3);
  await action('delete');
  assert.equal((await points()).length,2);
  await action('done');
  await tap('#bMenu');await tap('[data-c=showHistory]');
  assert.match(await page.innerText('#gBox'),/Delete point/);
  await tap('#historyClose');
  await tap('#bMenu');await tap('[data-c=touchHelp]');
  assert.match(await page.innerText('#gBox'),/three to redo/);
  await tap('#touchClose');
  // Simulate a storage failure in this disposable profile, then restore IndexedDB.
  await page.evaluate(async()=>{
    const db=await idb;
    db.transaction=()=>{throw Error('test quota failure')};
    try{await saveCurrent()}finally{delete db.transaction}
  });
  assert.equal(await page.getAttribute('#saveState','data-state'),'error');
  await tap('#saveState');
  await page.locator('#saveState[data-state=saved]').waitFor();
  const panels = ()=>page.evaluate(()=>['lay','inspW'].map(id=>getComputedStyle(document.getElementById(id)).visibility==='visible'));
  await size(768,1024);
  await tap('#top [data-c=laycol]');
  assert.deepEqual(await panels(),[true,false]);
  await tap('#top [data-c=inspcol]');
  assert.deepEqual(await panels(),[false,true]);
  await size(1024,768);
  await tap('#top [data-c=laycol]');
  assert.deepEqual(await panels(),[true,false]);
  await size(768,1024);
  assert.deepEqual(await panels(),[false,true]);
  await page.reload();await wait();
  assert.deepEqual(await panels(),[false,true]);
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(file,'QoL passed');
}
(async()=>{
 const browser=await chromium.launch({channel:process.env.CHANNEL||'msedge'});
 try{
   for(const file of ['editor.html','CocoaCanvas-standalone.html'])await exercise(browser,file);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
