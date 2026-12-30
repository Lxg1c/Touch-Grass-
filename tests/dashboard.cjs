// Run against a disposable, local instance. Usage is seeded by the test runner.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const host='http://127.0.0.1:38765';
const proxy='http://127.0.0.1:38766';
const usb='http://127.0.0.1:38767';
(async()=>{
  const send=(url,body,headers={})=>fetch(url,{
    method:body?'POST':'GET',headers:{'Content-Type':'application/json',...headers},
    body:body ? JSON.stringify(body):undefined});
  const header={'X-Tempo-Dashboard':'1'};
  const {token}=await (await send(host+'/api/bootstrap',null,header)).json();
  assert.ok(token);
  const auth={Authorization:'Bearer '+token};
  for(const origin of [host,proxy,usb]) {
    assert.equal((await send(origin+'/api/state')).status,401);
    assert.equal((await send(origin+'/api/state',null,auth)).status,200);
    assert.equal((await send(origin+'/api/pause',{minutes:60},auth)).status,400);
  }
  for(const origin of [proxy,usb]) {
    assert.equal((await send(origin+'/api/bootstrap',null,header)).status,404);
    assert.equal((await send(origin+'/api/pair',{},auth)).status,404);
    assert.equal((await send(origin+'/api/desktop',{apps:[]},auth)).status,404);
  }
  const defaults={youtube:'all',instagram:'all',tiktok:'all',apps:[]};
  assert.equal((await send(host+'/api/rules',{...defaults,tiktok:'reels'},auth)).status,400);
  assert.equal((await send(host+'/api/rules',{...defaults,apps:['dev.tempo.app']},auth)).status,400);
  assert.equal((await send(host+'/api/desktop',{apps:['explorer.exe']},auth)).status,400);
  assert.equal((await send(usb+'/api/rules',defaults,auth)).status,200);
  assert.equal((await send(host+'/api/bootstrap')).status,403);
  assert.equal((await send(host+'/api/bootstrap',null,{...header,'x-forwarded-for':'192.0.2.1'})).status,403);
  assert.equal((await send(host+'/api/pair',{},auth)).status,200);
  assert.equal((await send(usb+'/api/usb',null,{Origin:'https://example.test'})).status,403);
  assert.equal((await (await send(usb+'/api/usb')).json()).token,token);
  assert.equal((await send(usb+'/api/usb')).status,403);
  console.log('PASS credentials, one-time pairing and proxy separation');
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try {
    await fs.mkdir('docs',{recursive:true});
    const page=await browser.newPage({locale:'en-US',viewport:{width:980,height:850}});
    page.setDefaultTimeout(5000);
    page.on('pageerror',console.error);
    await send(host+'/api/pause',{minutes:0},auth);
    await send(host+'/api/limit',{limit_seconds:3600},auth);
    const pulse=active=>send(usb+'/api/pulse',{device_id:'android',name:'Android',active},auth);
    await pulse(true);
    await page.goto(host);
    await page.getByText('Synced',{exact:true}).waitFor();
    await page.screenshot({path:'docs/dashboard.png',animations:'disabled'});
    await pulse(false);
    await page.click('#manage');
    await page.selectOption('#youtube','shorts');
    await page.selectOption('#instagram','reels');
    await page.screenshot({path:'docs/rules.png',animations:'disabled'});
    await page.click('#saveRules');
    await page.getByText('Rules saved',{exact:true}).waitFor();
    assert.deepEqual((await (await send(usb+'/api/state',null,auth)).json()).rules,
      {...defaults,youtube:'shorts',instagram:'reels'});
    await page.click('#manage');
    await page.selectOption('#youtube','all');
    await page.selectOption('#instagram','all');
    await page.click('#saveRules');
    await page.waitForSelector('#manage');
    assert.deepEqual((await (await send(proxy+'/api/state',null,auth)).json()).rules,defaults);
    console.log('PASS whole apps, Shorts/Reels settings, Android and remote propagation');
    await page.click('#edit');
    await page.fill('#minutes','45');
    await page.click('#limits button[type=submit]');
    await page.getByText('45 min',{exact:true}).waitFor();
    assert.equal((await (await send(proxy+'/api/state',null,auth)).json()).limit_seconds,2700);
    for(const minutes of [5,15,30]) {
      await page.click('[data-pause="'+minutes+'"]');
      await page.locator('#stateLabel').filter({hasText:'On a break'}).waitFor();
      const p=await (await send(usb+'/api/state',null,auth)).json();
      assert.ok(Math.abs(p.paused_until-p.now-minutes*60)<=1);
      await page.click('#resume');
      await page.getByText('Synced',{exact:true}).waitFor();
    }
    await page.setViewportSize({width:390,height:844});
    await page.click('[data-pause="15"]');
    await page.locator('#stateLabel').filter({hasText:'On a break'}).waitFor();
    await page.locator('#toast').waitFor({state:'hidden'});
    await page.screenshot({path:'docs/break.png',animations:'disabled'});
    await page.click('#resume');
    await page.click('#settings');
    await page.selectOption('#language','ru');
    await page.getByText('На связи',{exact:true}).waitFor();
    for(const width of [320,360,400,768,1280]){
      await page.setViewportSize({width,height:760});
      assert.ok(await page.evaluate(()=>document.body.scrollWidth <= window.innerWidth));
      await page.click('#manage');
      assert.ok(await page.evaluate(()=>document.body.scrollWidth <= window.innerWidth));
      await page.click('#close');
    }
    console.log('PASS limit editing, 5/15/30 breaks, RU/EN and five viewport sizes');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
