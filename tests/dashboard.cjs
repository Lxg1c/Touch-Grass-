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
    const config=async()=> (await send(host+'/api/desktop',null,auth)).json();
    assert.equal((await config()).sites,false);
    await send(host+'/api/rules',{...defaults,youtube:'off',instagram:'off',tiktok:'off'},auth);
    await page.click('#browserStatus');
    assert.equal(await page.isVisible('#link'),false);
    await page.click('#toggleNative');
    await page.waitForSelector('#home');
    assert.equal((await config()).sites,true);
    assert.equal((await (await send(usb+'/api/state',null,auth)).json()).native_sites,undefined);
    await page.reload();
    await page.click('#browserStatus');
    await page.waitForSelector('#toggleNative[aria-pressed=true]');
    await page.click('#toggleNative');
    await page.waitForSelector('#home');
    assert.equal((await config()).sites,false);
    await send(host+'/api/rules',defaults,auth);
    await page.reload();
    await page.getByText('Synced',{exact:true}).waitFor();
    console.log('PASS native site controls without an extension, local opt-in and separate phone policy');
    await page.click('#manage');
    await page.selectOption('#youtube','shorts');
    await page.selectOption('#instagram','reels');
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
    const phoneRules=async()=> (await (await send(usb+'/api/state',null,auth)).json()).rules;
    await page.click('#manage');
    await page.check('#blockShorts');
    await page.check('#blockReels');
    await page.screenshot({path:'docs/rules.png',animations:'disabled'});
    await page.click('#saveRules');
    await page.waitForSelector('#manage');
    const combined={...defaults,block_shorts:true,block_reels:true};
    assert.deepEqual(await phoneRules(),combined);
    await send(usb+'/api/rules',defaults,auth);
    assert.deepEqual(await phoneRules(),combined,'old clients must keep both locks');
    await send(usb+'/api/pause',{minutes:5},auth);
    assert.deepEqual(await phoneRules(),combined);
    await send(usb+'/api/pause',{minutes:0},auth);
    await page.click('#manage');
    assert.equal(await page.isChecked('#blockShorts'),true);
    assert.equal(await page.isChecked('#blockReels'),true);
    await page.selectOption('#youtube','off');
    await page.selectOption('#instagram','always');
    await page.selectOption('#tiktok','always');
    assert.equal(await page.isVisible('#blockReels'),false);
    await page.click('#saveRules');
    await page.waitForSelector('#manage');
    assert.deepEqual(await phoneRules(),{...defaults,youtube:'off',instagram:'always',tiktok:'always',block_shorts:true});
    await page.click('#manage');
    await page.uncheck('#blockShorts');
    await page.selectOption('#instagram','off');
    await page.click('#saveRules');
    await page.waitForSelector('#manage');
    assert.deepEqual(await phoneRules(),{...defaults,youtube:'off',instagram:'off',tiktok:'always'});
    await send(usb+'/api/rules',defaults,auth);
    await page.reload();
    await page.getByText('Synced',{exact:true}).waitFor();
    console.log('PASS independent permanent section and service blocks, breaks and legacy edits');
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
    await page.click('#edit');
    await page.click('#always');
    assert.equal(await page.locator('#minutes').isDisabled(),true);
    await page.click('#limits button[type=submit]');
    await page.getByText('∞',{exact:true}).first().waitFor();
    const snapshot=async()=> (await send(host+'/api/state',null,auth)).json();
    const always=await snapshot();
    assert.equal(always.rules.always,true);
    assert.equal(always.blocked,true);
    assert.equal(always.limit_seconds,2700);
    await send(usb+'/api/rules',defaults,auth);
    assert.equal((await snapshot()).rules.always,true);
    await page.click('[data-pause="5"]');
    await page.locator('#stateLabel').filter({hasText:'On a break'}).waitFor();
    assert.equal((await snapshot()).blocked,false);
    await page.click('#resume');
    await page.locator('#stateLabel').filter({hasText:'Always blocked'}).waitFor();
    assert.equal((await snapshot()).blocked,true);
    await page.click('#edit');
    await page.click('#timed');
    await page.click('#limits button[type=submit]');
    await page.getByText('Synced',{exact:true}).waitFor();
    assert.equal((await snapshot()).used_seconds,always.used_seconds);
    assert.equal((await snapshot()).blocked,false);
    console.log('PASS permanent block, propagation, temporary override and return to daily timer');
    await page.click('#settings');
    for (const [locale, title] of [['es','Ajustes'],['de','Einstellungen'],['ru','Настройки']]) {
      await page.selectOption('#language',locale);
      assert.equal(await page.locator('#panelTitle').innerText(),title);
    }
    await page.reload();
    await page.getByText('На связи',{exact:true}).waitFor();
    for(const width of [320,360,400,768,1280]){
      await page.setViewportSize({width,height:760});
      assert.ok(await page.evaluate(()=>document.body.scrollWidth <= window.innerWidth));
      await page.click('#manage');
      assert.equal(await page.locator('#browserGuards').isVisible(),false);
      assert.ok(await page.evaluate(()=>document.body.scrollWidth <= window.innerWidth));
      await page.click('#close');
    }
    console.log('PASS limit editing, 5/15/30 breaks, four languages and five viewport sizes');
    const phone=await browser.newPage({locale:'en-US',viewport:{width:360,height:800}});
    phone.setDefaultTimeout(4000);
    await phone.addInitScript(()=>{
      localStorage.clear();
      // Simulate an upgrade with Chrome already enabled and no other-browser preference.
      window.chromeGuardEnabled=true;
      window.rulesSaved=0;
      window.TempoAndroid={
        status:()=>JSON.stringify({connected:true,deviceId:'android',permission:true,accessibility:true,
          guardRunning:!!window.guard,mediaRunning:true,xiaomi:true,chromeGuard:window.chromeGuardEnabled,
          otherBrowsersGuard:window.otherBrowsersGuardEnabled}),
        setChromeGuard:enabled=>{window.chromeGuardEnabled=enabled;},
        setOtherBrowsersGuard:enabled=>{window.otherBrowsersGuardEnabled=enabled;},
        language:()=>window.lang||'ru',setLanguage:lang=>{window.lang=lang;},
        request:(id,method,path)=>{
          if(method==='POST' && path==='/api/rules')window.rulesSaved++;
          queueMicrotask(()=>window.tempoReply(id,200,{
            limit_seconds:60, used_seconds:60, remaining_seconds:0, blocked:true,
            day:'2026-12-30', now:0, devices:[],rules:{youtube:'all',instagram:'reels',tiktok:'all',apps:[]}
          }));
        }
      };
    });
    await phone.goto(host);
    await phone.getByText('Блокировка не работает',{exact:true}).waitFor();
    await phone.click('#health');
    assert.equal(await phone.locator('#appState').innerText(),'Остановлено');
    await phone.click('#settings');
    await phone.selectOption('#language','de');
    await phone.click('#setupAndroid');
    assert.equal(await phone.locator('#appState').innerText(),'Gestoppt');
    await phone.evaluate(()=>{window.guard=true;window.dispatchEvent(new Event('focus'));});
    await phone.locator('#appState').filter({hasText:'Aktiv'}).waitFor();
    assert.equal(await phone.locator('#guardAction').isVisible(),false);
    await phone.click('#close');
    assert.equal(await phone.locator('#health').isVisible(),false);
    console.log('PASS stopped Android service detected despite active permission, recovery and translation');
    await phone.setViewportSize({width:320,height:760});
    for (const locale of ['de','es','ru','en']) {
      await phone.click('#settings');
      await phone.selectOption('#language',locale);
      await phone.click('#close');
      await phone.click('#manage');
      assert.equal(await phone.isChecked('#chromeGuard'),true);
      assert.equal(await phone.isChecked('#otherBrowsersGuard'),false);
      assert.ok(await phone.locator('#otherBrowsersRow').innerText());
      assert.ok(await phone.locator('#browserGuardHelp').innerText());
      assert.ok(await phone.evaluate(()=>document.body.scrollWidth <= window.innerWidth));
      await phone.click('#close');
    }
    await phone.click('#manage');
    await phone.check('#otherBrowsersGuard');
    assert.equal(await phone.evaluate(()=>window.chromeGuardEnabled),true);
    assert.equal(await phone.evaluate(()=>window.otherBrowsersGuardEnabled),true);
    await phone.uncheck('#chromeGuard');
    await phone.click('#close');
    await phone.click('#manage');
    assert.equal(await phone.isChecked('#chromeGuard'),false);
    assert.equal(await phone.isChecked('#otherBrowsersGuard'),true);
    await phone.uncheck('#otherBrowsersGuard');
    assert.equal(await phone.evaluate(()=>window.otherBrowsersGuardEnabled),false);
    await phone.check('#chromeGuard');
    assert.equal(await phone.evaluate(()=>window.rulesSaved),0);
    await phone.click('#close');
    await phone.evaluate(()=>{delete window.TempoAndroid.setOtherBrowsersGuard;});
    await phone.click('#manage');
    assert.equal(await phone.isChecked('#chromeGuard'),true);
    assert.equal(await phone.locator('#otherBrowsersRow').isVisible(),false);
    await phone.click('#close');
    await phone.evaluate(()=>{delete window.TempoAndroid.setChromeGuard;});
    await phone.click('#manage');
    assert.equal(await phone.locator('#browserGuards').isVisible(),false);
    console.log('PASS independent phone browser settings, translated controls and older Android builds');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
