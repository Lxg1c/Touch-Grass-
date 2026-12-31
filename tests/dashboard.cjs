// Run against a disposable, local instance. Usage is seeded by the test runner.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const host='http://127.0.0.1:38765';
const proxy='http://127.0.0.1:38766';
const usb='http://127.0.0.1:38767';
const sectionParents={shorts:'youtube',reels:'instagram'};
async function rulesIdle(page) {
  await page.waitForSelector('#rules[data-save=idle]');
  assert.equal(await page.getAttribute('#manage','aria-expanded'),'true');
}
async function foldRules(page) {
  await rulesIdle(page);
  await page.click('#manage');
  await page.waitForSelector('#manage[aria-expanded=false]');
}
async function openRule(page,id) {
  const previous=await page.inputValue('#'+id);
  const parent=sectionParents[id] && await page.inputValue('#'+sectionParents[id]);
  assert.notEqual(parent,'always','A section blocked by its parent must not open');
  await page.click('#'+id+'Picker');
  const options=await page.locator('#ruleChoices button').evaluateAll(buttons=>buttons.map(button=>button.dataset.choice));
  assert.deepEqual(options.sort(),parent==='all'?['all','always']:['all','always','off'],id+' available modes');
  const chosen=page.locator('#ruleChoices button[aria-pressed=true]');
  assert.equal(await chosen.getAttribute('data-choice'),previous);
  assert.ok(await chosen.locator('small').innerText());
}
async function chooseRule(page,id,value) {
  await openRule(page,id);
  await page.click('#ruleChoices [data-choice="'+value+'"]');
  await page.locator('#rulePicker').waitFor({state:'hidden'});
  await rulesIdle(page);
  assert.equal(await page.inputValue('#'+id),value);
}
async function checkPair(page,section,appMode,sectionMode) {
  assert.equal(await page.inputValue('#'+sectionParents[section]),appMode);
  assert.equal(await page.inputValue('#'+section),sectionMode);
  assert.equal(await page.isDisabled('#'+section+'Picker'),appMode==='always');
}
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
    if(origin!==host)assert.equal((await send(origin+'/api/window',{limits:true},auth)).status,404);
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
  assert.equal((await send(host+'/api/window',{limits:true})).status,401);
  assert.equal((await send(host+'/api/window',{limits:true},auth)).status,503);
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
    assert.equal(await page.getAttribute('#manage','aria-expanded'),'false');
    assert.equal(await page.locator('#summary .appAvatar svg').count(),3);
    assert.equal(await page.isVisible('#rules'),false);
    await page.click('#insight summary');
    assert.match(await page.innerText('#insight'),/13 h 48 min/);
    assert.match(await page.innerText('#insight'),/12.3%/);
    assert.equal(await page.getAttribute('#study','href'),'https://datareportal.com/reports/digital-2025-july-global-statshot/');
    await page.click('#hideInsight');
    await page.locator('#insightPanel').waitFor({state:'hidden'});
    await page.reload();
    await page.waitForSelector('#manage:enabled');
    assert.equal(await page.isVisible('#insightPanel'),false);
    await page.click('#settings');
    assert.equal(await page.isChecked('#showInsight'),false);
    await page.check('#showInsight');
    await page.click('#close');
    await page.reload();
    await page.waitForSelector('#manage:enabled');
    assert.equal(await page.isVisible('#insightPanel'),true);
    assert.equal(await page.locator('#insight').evaluate(el=>el.open),false);
    console.log('PASS annual estimate, dismissal across restarts and restoration from settings');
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
    await page.waitForSelector('#manage[aria-expanded=true]');
    assert.equal(await page.isVisible('#home'),true);
    assert.equal(await page.isVisible('#rules'),true);
    assert.equal(await page.locator('#saveRules').count(),0);
    await checkPair(page,'shorts','all','all');
    await checkPair(page,'reels','all','all');
    await chooseRule(page,'youtube','off');
    await chooseRule(page,'shorts','all');
    await openRule(page,'shorts');
    await page.keyboard.press('ArrowDown');
    assert.equal(await page.locator('#ruleChoices :focus').getAttribute('data-choice'),'always');
    await page.keyboard.press('Escape');
    await page.locator('#rulePicker').waitFor({state:'hidden'});
    await checkPair(page,'shorts','off','all');
    await openRule(page,'tiktok');
    await page.mouse.click(3,3);
    await page.locator('#rulePicker').waitFor({state:'hidden'});
    await openRule(page,'instagram');
    await page.click('#rulePickerClose');
    await checkPair(page,'shorts','off','all');
    await chooseRule(page,'instagram','off');
    await chooseRule(page,'reels','all');
    assert.deepEqual((await (await send(usb+'/api/state',null,auth)).json()).rules,
      {...defaults,youtube:'shorts',instagram:'reels'});
    await foldRules(page);
    await page.click('#manage');
    await checkPair(page,'shorts','off','all');
    await checkPair(page,'reels','off','all');
    await chooseRule(page,'youtube','always');
    await checkPair(page,'shorts','always','always');
    await chooseRule(page,'youtube','off');
    await checkPair(page,'shorts','off','all');
    await chooseRule(page,'shorts','off');
    await chooseRule(page,'youtube','all');
    await checkPair(page,'shorts','all','all');
    await chooseRule(page,'youtube','off');
    await checkPair(page,'shorts','off','off');
    await chooseRule(page,'youtube','all');
    await chooseRule(page,'instagram','all');
    await foldRules(page);
    assert.deepEqual((await (await send(proxy+'/api/state',null,auth)).json()).rules,defaults);
    console.log('PASS whole apps, Shorts/Reels settings, Android and remote propagation');
    const phoneRules=async()=> (await (await send(usb+'/api/state',null,auth)).json()).rules;
    await page.click('#manage');
    await chooseRule(page,'shorts','always');
    await chooseRule(page,'reels','always');
    await page.selectOption('#youtubeTimer','custom');
    await rulesIdle(page);
    await page.fill('#youtubeMinutes','30');
    await page.locator('#youtubeMinutes').blur();
    await rulesIdle(page);
    assert.deepEqual((await phoneRules()).app_limits,{youtube:1800});
    assert.equal(await page.inputValue('#instagramTimer'),'all');
    await page.locator('#toast').waitFor({state:'hidden'});
    await page.mouse.move(1,1);
    await page.locator('#manage').evaluate(el=>el.scrollIntoView({block:'start'}));
    await page.screenshot({path:'docs/rules.png',animations:'disabled',clip:{x:0,y:0,width:980,height:768}});
    await page.selectOption('#youtubeTimer','all');
    await foldRules(page);
    const combined={...defaults,block_shorts:true,block_reels:true};
    assert.deepEqual(await phoneRules(),combined);
    await send(usb+'/api/rules',defaults,auth);
    assert.deepEqual(await phoneRules(),combined,'old clients must keep both locks');
    await send(usb+'/api/pause',{minutes:5},auth);
    assert.deepEqual(await phoneRules(),combined);
    await send(usb+'/api/pause',{minutes:0},auth);
    await page.click('#manage');
    await checkPair(page,'shorts','all','always');
    await checkPair(page,'reels','all','always');
    await chooseRule(page,'youtube','off');
    await checkPair(page,'shorts','off','always');
    await chooseRule(page,'instagram','always');
    await checkPair(page,'reels','always','always');
    await chooseRule(page,'tiktok','always');
    assert.match(await page.innerText('#youtubeHint'),/unlimited/);
    assert.match(await page.innerText('#instagramHint'),/breaks/);
    await foldRules(page);
    assert.deepEqual(await phoneRules(),{...combined,youtube:'off',instagram:'always',tiktok:'always'});
    assert.match(await page.innerText('#accessNote'),/YouTube open except Shorts/);
    await page.click('#manage');
    await checkPair(page,'shorts','off','always');
    await checkPair(page,'reels','always','always');
    await chooseRule(page,'shorts','off');
    await chooseRule(page,'instagram','off');
    await checkPair(page,'reels','off','always');
    await chooseRule(page,'reels','off');
    await foldRules(page);
    assert.deepEqual(await phoneRules(),{...defaults,youtube:'off',instagram:'off',tiktok:'always'});
    assert.equal(await page.locator('#summary .appAvatar svg').count(),1);
    assert.equal(await page.locator('#summary .tt').count(),1);
    const packages=Array.from({length:64},(_,i)=>'dev.'+'x'.repeat(100)+i).sort();
    assert.equal((await send(usb+'/api/rules',{...defaults,blocked_apps:packages},auth)).status,200);
    assert.deepEqual((await phoneRules()).blocked_apps,packages);
    assert.equal((await send(usb+'/api/rules',{...defaults,apps:[packages[0]]},auth)).status,200);
    assert.deepEqual((await phoneRules()).apps,[]);
    assert.deepEqual((await phoneRules()).blocked_apps,packages);
    assert.equal((await send(usb+'/api/rules',{...defaults,apps:['dev.new.app']},auth)).status,400);
    assert.equal((await send(usb+'/api/rules',{...defaults,blocked_apps:['dev.tempo.app']},auth)).status,400);
    assert.equal((await send(usb+'/api/rules',{...defaults,blocked_apps:[]},auth)).status,200);
    assert.deepEqual(await phoneRules(),defaults);
    if((await config()).os==='windows'){
      const name='tg-test-064.exe';
      assert.equal((await send(host+'/api/desktop',{apps:[],blocked_apps:['explorer.exe']},auth)).status,400);
      // Reload the shared defaults just restored through the USB API.
      await page.reload();
      await page.waitForSelector('#manage:enabled');
      await page.click('#manage');
      await page.fill('#executable',name);
      await page.click('#addApp');
      await rulesIdle(page);
      assert.deepEqual((await config()).apps,[name]);
      await page.selectOption('#pcList select','always');
      await foldRules(page);
      assert.deepEqual((await config()).blocked_apps,[name]);
      await send(host+'/api/desktop',{apps:[name]},auth);
      assert.deepEqual((await config()).blocked_apps,[name]);
      assert.deepEqual((await config()).apps,[]);
      await page.click('#manage');
      await page.waitForSelector('#manage[aria-expanded=true]');
      assert.equal(await page.inputValue('#pcList select'),'always');
      await page.selectOption('#pcList select','custom');
      await rulesIdle(page);
      await page.fill('#pcList input[type=number]','9');
      await page.locator('#pcList input[type=number]').blur();
      await rulesIdle(page);
      await page.selectOption('#youtubeTimer','custom');
      await rulesIdle(page);
      await page.fill('#youtubeMinutes','30');
      // Leaving focus in the field should still persist the last valid value.
      await rulesIdle(page);
      assert.ok(await page.locator('#youtubeMinutes').evaluate(el=>el===document.activeElement));
      assert.deepEqual((await config()).app_limits,{[name]:540});
      assert.deepEqual((await phoneRules()).app_limits,{youtube:1800});
      await foldRules(page);
      assert.deepEqual((await page.locator('#separateList .timerReading > span').allTextContents()).sort(),['YouTube',name]);
      await page.click('#manage');
      await page.waitForSelector('#manage[aria-expanded=true]');
      assert.equal(await page.inputValue('#youtubeTimer'),'custom');
      assert.equal(await page.inputValue('#youtubeMinutes'),'30');
      assert.equal(await page.inputValue('#pcList select'),'custom');
      assert.equal(await page.inputValue('#pcList input[type=number]'),'9');
      await page.selectOption('#youtubeTimer','all');
      await rulesIdle(page);
      await page.selectOption('#pcList select','all');
      await foldRules(page);
      assert.deepEqual((await config()).app_limits,{});
      assert.equal((await phoneRules()).app_limits,undefined);
      assert.equal(await page.isVisible('#separateTimers'),false);
      assert.deepEqual((await config()).apps,[name]);
      assert.deepEqual((await config()).blocked_apps,[]);
      await send(host+'/api/desktop',{apps:[]},auth);
      console.log('PASS Windows permanent block, legacy save, private and shared custom timers, return to shared time');
    }
    await send(usb+'/api/rules',defaults,auth);
    await page.reload();
    await page.getByText('Synced',{exact:true}).waitFor();
    console.log('PASS independent permanent section and service blocks, breaks and legacy edits');
    await page.click('#edit');
    await page.fill('#minutes','45');
    await page.click('#limits button[type=submit]');
    await page.getByText('45 min',{exact:true}).waitFor();
    assert.equal((await (await send(proxy+'/api/state',null,auth)).json()).limit_seconds,2700);
    for(const minutes of [5,15,30,-1]) {
      await page.click('[data-pause="'+minutes+'"]');
      await page.locator('#stateLabel').filter({hasText:'On a break'}).waitFor();
      const p=await (await send(usb+'/api/state',null,auth)).json();
      assert.equal(p.paused_indefinitely,minutes===-1);
      if(minutes===-1) {
        assert.equal(p.paused_until,null);
        assert.equal(await page.innerText('#remaining'),'∞');
        assert.equal(await page.innerText('#used'),'Until you resume');
        await page.reload();
        await page.locator('#pauseNote').filter({hasText:'Always block'}).waitFor();
        await page.click('#manage');
        assert.equal(await page.innerText('#ruleBudget'),'Shared timer paused');
        await foldRules(page);
      } else assert.ok(Math.abs(p.paused_until-p.now-minutes*60)<=1);
      await page.click('#resume');
      await page.getByText('Synced',{exact:true}).waitFor();
      assert.equal((await (await send(usb+'/api/state',null,auth)).json()).paused_indefinitely,false);
    }
    await page.setViewportSize({width:390,height:844});
    await page.click('[data-pause="15"]');
    await page.locator('#stateLabel').filter({hasText:'On a break'}).waitFor();
    await page.locator('#toast').waitFor({state:'hidden'});
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:'docs/break.png',animations:'disabled',fullPage:true});
    await page.click('#resume');
    await page.click('#edit');
    await page.click('#always');
    assert.equal(await page.locator('#minutes').isDisabled(),true);
    await page.click('#limits button[type=submit]');
    await page.locator('#remaining').filter({hasText:'∞'}).waitFor();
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
      assert.ok(await page.evaluate(()=>{
        const title=document.querySelector('#manage b');
        return title.offsetHeight<1.5*parseFloat(getComputedStyle(title).lineHeight)
          && document.querySelector('#summary').getBoundingClientRect().top>=title.getBoundingClientRect().bottom;
      }));
      assert.ok(await page.evaluate(()=>document.body.scrollWidth <= window.innerWidth));
      await page.click('#manage');
      await page.waitForSelector('#manage[aria-expanded=true]');
      assert.equal(await page.locator('#browserGuards').isVisible(),false);
      assert.ok(await page.evaluate(()=>document.body.scrollWidth <= window.innerWidth));
      await page.click('#manage');
    }
    console.log('PASS limit editing, 5/15/30 and indefinite breaks, four languages and five viewport sizes');
    const phone=await browser.newPage({locale:'en-US',viewport:{width:360,height:800}});
    phone.setDefaultTimeout(4000);
    await phone.addInitScript(()=>{
      localStorage.clear();
      // The upgraded bridge reports one previously authorized group.
      window.browserState={browserGuard:false,browserGuardPartial:true};
      window.browserWrites=[];
      window.resetRules=()=>{
        window.rulesSaved=0;
        window.savedAndroidRules={youtube:'all',instagram:'reels',tiktok:'all',apps:['dev.test.podcasts','dev.other.phone']};
      };
      window.resetRules();
      window.TempoAndroid={
        status:()=>JSON.stringify({connected:true,deviceId:'android',permission:true,accessibility:true,
          guardRunning:!!window.guard,mediaRunning:true,xiaomi:true,...window.browserState}),
        setBrowserGuard:enabled=>{
          window.browserWrites.push(enabled);
          window.browserState={browserGuard:enabled,browserGuardPartial:false};
        },
        language:()=>window.lang||'ru',setLanguage:lang=>{window.lang=lang;},
        launchableApps:()=>JSON.stringify([
          {id:'dev.test.podcasts',name:'Podcasts'},
          {id:'dev.test.photos',name:'Photos'}
        ]),
        request:(id,method,path,body)=>{
          if(method==='POST' && path==='/api/rules'){
            if(window.failSave) {
              queueMicrotask(()=>window.tempoReply(id,503,{}));
              return;
            }
            window.rulesSaved++;
            window.savedAndroidRules=JSON.parse(body);
          }
          const rules=window.savedAndroidRules;
          const app_timers=Object.fromEntries(Object.entries(rules.app_limits||{}).map(([key,limit_seconds])=>
            [key,{limit_seconds,used_seconds:0,remaining_seconds:limit_seconds,blocked:false}]));
          queueMicrotask(()=>window.tempoReply(id,200,{
            limit_seconds:60, used_seconds:60, remaining_seconds:0, blocked:true,
            day:'2026-12-30', now:0, devices:[],rules,app_timers,
            ...(window.supportsIndefinite?{paused_indefinitely:false,paused_until:null}:{})
          }));
        }
      };
    });
    await phone.goto(host);
    await phone.getByText('Блокировка не работает',{exact:true}).waitFor();
    assert.equal(await phone.isVisible('#pauseForever'),false,'legacy host has timed pauses only');
    await phone.evaluate(()=>{window.supportsIndefinite=true;window.dispatchEvent(new Event('focus'));});
    await phone.waitForSelector('#pauseForever');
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
    const resetPhoneRules=()=>phone.evaluate(()=>{
      window.resetRules();
      window.dispatchEvent(new Event('focus'));
    });
    for (const locale of ['de','es','ru','en']) {
      await resetPhoneRules();
      await phone.click('#settings');
      await phone.selectOption('#language',locale);
      await phone.click('#close');
      assert.equal(await phone.innerText('#pauseForever'),'∞');
      assert.ok(await phone.getAttribute('#pauseForever','aria-label'));
      assert.ok(await phone.evaluate(()=>[...document.querySelectorAll('#presets button')].every(b=>
        b.offsetWidth>=44 && b.scrollWidth<=b.clientWidth && b.getBoundingClientRect().right<=innerWidth)));
      await phone.click('#manage');
      assert.equal(await phone.locator('#browserGuards input').count(),1);
      assert.equal(await phone.locator('#browserGuard').evaluate(input=>input.indeterminate),true);
      assert.equal(await phone.locator('#browserGuardPartial').isVisible(),true);
      assert.ok(await phone.locator('#browserGuardPartial').innerText());
      assert.ok(await phone.locator('#browserGuardHelp').innerText());
      await checkPair(phone,'shorts','all','all');
      await checkPair(phone,'reels','off','all');
      if(locale==='ru'){
        assert.match(await phone.innerText('#ruleBudget'),/исчерпан/);
        assert.match(await phone.innerText('#youtubeHint'),/всё приложение/);
        await chooseRule(phone,'youtube','off');
        await chooseRule(phone,'shorts','always');
        await openRule(phone,'instagram');
        assert.equal(await phone.evaluate(()=>window.tempoBack()),true);
        await phone.locator('#rulePicker').waitFor({state:'hidden'});
        await checkPair(phone,'shorts','off','always');
        assert.match(await phone.innerText('#youtubeHint'),/без лимита/);
        await chooseRule(phone,'reels','always');
        assert.match(await phone.innerText('#instagramHint'),/без лимита/);
        await chooseRule(phone,'youtube','all');
        await checkPair(phone,'shorts','all','always');
        assert.match(await phone.innerText('#youtubeHint'),/Shorts закрыты даже на\sпаузе/);
      }
      if(locale==='en'){
        const viewport=phone.viewportSize();
        await phone.setViewportSize({width:390,height:844});
        await phone.emulateMedia({reducedMotion:'reduce'});
        await chooseRule(phone,'youtube','off');
        await chooseRule(phone,'shorts','always');
        await checkPair(phone,'shorts','off','always');
        await phone.locator('#manage').evaluate(el=>el.scrollIntoView({block:'start'}));
        await openRule(phone,'shorts');
        await phone.screenshot({path:'docs/choose-rule.png',animations:'disabled'});
        await phone.click('#rulePickerClose');
        await phone.emulateMedia({reducedMotion:'no-preference'});
        await phone.setViewportSize(viewport);
      }
      assert.equal(await phone.locator('#appList select').inputValue(),'all');
      assert.deepEqual(await phone.locator('#appList select option').evaluateAll(options=>options.map(o=>o.value)),['all','custom','always']);
      assert.ok(await phone.evaluate(()=>document.body.scrollWidth <= window.innerWidth));
      await foldRules(phone);
    }
    await resetPhoneRules();
    await phone.click('#manage');
    assert.deepEqual(await phone.evaluate(()=>window.browserWrites),[]);
    await phone.click('#browserGuard');
    assert.deepEqual(await phone.evaluate(()=>window.browserWrites),[false]);
    assert.equal(await phone.locator('#browserGuardPartial').isVisible(),false);
    assert.equal(await phone.isChecked('#browserGuard'),false);
    await phone.check('#browserGuard');
    assert.deepEqual(await phone.evaluate(()=>window.browserWrites),[false,true]);
    await phone.click('#manage');
    await phone.click('#manage');
    assert.equal(await phone.isChecked('#browserGuard'),true);
    await phone.click('#manage');

    // A previous Android build may offer two separate methods or only the Chrome one.
    await phone.evaluate(()=>{
      delete window.TempoAndroid.setBrowserGuard;
      window.browserState={chromeGuard:false,otherBrowsersGuard:true};
      window.TempoAndroid.setChromeGuard=enabled=>{window.browserState.chromeGuard=enabled;};
      window.TempoAndroid.setOtherBrowsersGuard=enabled=>{window.browserState.otherBrowsersGuard=enabled;};
    });
    await phone.click('#manage');
    assert.equal(await phone.locator('#browserGuard').evaluate(input=>input.indeterminate),true);
    assert.deepEqual(await phone.evaluate(()=>window.browserState),{chromeGuard:false,otherBrowsersGuard:true});
    await phone.click('#browserGuard');
    assert.deepEqual(await phone.evaluate(()=>window.browserState),{chromeGuard:false,otherBrowsersGuard:false});
    await phone.check('#browserGuard');
    assert.deepEqual(await phone.evaluate(()=>window.browserState),{chromeGuard:true,otherBrowsersGuard:true});
    await phone.click('#manage');
    await phone.evaluate(()=>{
      delete window.TempoAndroid.setOtherBrowsersGuard;
      delete window.browserState.otherBrowsersGuard;
    });
    await phone.click('#manage');
    assert.equal(await phone.isChecked('#browserGuard'),true);
    assert.equal(await phone.locator('#browserGuardPartial').isVisible(),false);
    await phone.uncheck('#browserGuard');
    assert.deepEqual(await phone.evaluate(()=>window.browserState),{chromeGuard:false});
    assert.equal(await phone.evaluate(()=>window.rulesSaved),0);
    await phone.click('#manage');
    await phone.evaluate(()=>{delete window.TempoAndroid.setChromeGuard;});
    await phone.click('#manage');
    assert.equal(await phone.locator('#browserGuards').isVisible(),false);
    console.log('PASS single browser switch, partial permission migration and older Android builds');

    const appRow=name=>phone.locator('#appList .phoneChoice').filter({hasText:name});
    const toggleApp=name=>appRow(name).locator('input[type=checkbox]').press('Space');
    const photoMinutes=appRow('Photos').locator('input[type=number]');
    const savedPhoneRules=async()=>{
      await rulesIdle(phone);
      return phone.evaluate(()=>window.savedAndroidRules);
    };
    // A failed autosave keeps the edited choice in place until the retry succeeds.
    await phone.evaluate(()=>{window.failSave=true;});
    await openRule(phone,'tiktok');
    await phone.click('#ruleChoices [data-choice=off]');
    await phone.waitForSelector('#rules[data-save=error]');
    assert.ok(await phone.isVisible('#ruleSaveError'));
    assert.equal(await phone.inputValue('#tiktok'),'off');
    assert.equal(await phone.evaluate(()=>window.savedAndroidRules.tiktok),'all');
    await phone.evaluate(()=>{window.failSave=false;});
    await phone.click('#retryRules');
    const legacyChoice=await savedPhoneRules();
    assert.equal(await phone.isVisible('#ruleSaveError'),false);
    assert.equal(legacyChoice.tiktok,'off');
    assert.equal(legacyChoice.youtube,'all');
    assert.equal(legacyChoice.instagram,'reels');
    assert.deepEqual(legacyChoice.apps,['dev.test.podcasts','dev.other.phone']);
    assert.equal('blocked_apps' in legacyChoice,false);
    await chooseRule(phone,'tiktok','all');
    await appRow('Podcasts').locator('select').selectOption('custom');
    assert.deepEqual((await savedPhoneRules()).app_limits,{'dev.test.podcasts':60});
    await appRow('Podcasts').locator('select').selectOption('always');
    assert.deepEqual((await savedPhoneRules()).app_limits,{});
    await phone.fill('#filter','photos');
    assert.equal(await appRow('Podcasts').count(),0);
    await toggleApp('Photos');
    await rulesIdle(phone);
    assert.equal(await appRow('Photos').locator('select').inputValue(),'all');
    await appRow('Photos').locator('select').selectOption('custom');
    await rulesIdle(phone);
    const beforeInvalid=await phone.evaluate(()=>window.rulesSaved);
    await photoMinutes.fill('0');
    await phone.waitForSelector('#rules[data-save=invalid]');
    assert.equal(await phone.evaluate(()=>window.rulesSaved),beforeInvalid);
    await photoMinutes.fill('12');
    assert.equal(await phone.getAttribute('#rules','data-save'),'pending');
    await photoMinutes.blur();
    await rulesIdle(phone);
    await phone.fill('#filter','');
    assert.equal(await appRow('Podcasts').locator('select').inputValue(),'always');
    assert.equal(await photoMinutes.inputValue(),'12');
    const mixed=await savedPhoneRules();
    assert.deepEqual(mixed.apps,['dev.other.phone','dev.test.photos']);
    assert.deepEqual(mixed.blocked_apps,['dev.test.podcasts']);
    assert.deepEqual(mixed.app_limits,{'dev.test.photos':720});
    assert.equal(await phone.innerText('#separateList .timerReading > span'),'Photos');
    await foldRules(phone);
    await phone.click('#manage');
    assert.equal(await appRow('Podcasts').locator('select').inputValue(),'always');
    assert.equal(await appRow('Photos').locator('select').inputValue(),'custom');
    assert.equal(await photoMinutes.inputValue(),'12');
    await appRow('Podcasts').locator('select').selectOption('all');
    await rulesIdle(phone);
    await toggleApp('Photos');
    assert.equal(await appRow('Photos').locator('select').count(),0);
    const cleared=await savedPhoneRules();
    assert.deepEqual(cleared.apps,['dev.other.phone','dev.test.podcasts']);
    assert.deepEqual(cleared.blocked_apps,[]);
    assert.deepEqual(cleared.app_limits,{});
    await foldRules(phone);
    // Keep 63 long package names belonging to other phones. One local block fits.
    await phone.evaluate(()=>{
      window.savedAndroidRules.apps=Array.from({length:63},(_,i)=>'dev.other.app'+i+'.'+'a'.repeat(85));
      window.dispatchEvent(new Event('focus'));
    });
    await phone.locator('#summary').filter({hasText:'+63'}).waitFor();
    await phone.click('#manage');
    await toggleApp('Photos');
    await rulesIdle(phone);
    await appRow('Photos').locator('select').selectOption('always');
    await rulesIdle(phone);
    const beforeOverflow=await phone.evaluate(()=>window.rulesSaved);
    await toggleApp('Podcasts');
    await phone.locator('#toast').filter({hasText:'Too many apps'}).waitFor();
    assert.equal(await appRow('Podcasts').locator('input[type=checkbox]').isChecked(),false);
    assert.equal(await appRow('Photos').locator('select').inputValue(),'always');
    const fullSelection=await savedPhoneRules();
    assert.equal(await phone.evaluate(()=>window.rulesSaved),beforeOverflow);
    assert.equal(fullSelection.apps.length,63);
    assert.deepEqual(fullSelection.blocked_apps,['dev.test.photos']);
    await foldRules(phone);
    console.log('PASS per-app Android timers, permanent blocks, filtering and clearing with other phones preserved');
    await phone.evaluate(()=>{
      window.appRequests=[];
      window.TempoAndroid.requestLaunchableApps=id=>window.appRequests.push(id);
    });
    await phone.click('#manage');
    assert.equal(await phone.getAttribute('#appList','aria-busy'),'true');
    assert.equal(await phone.isVisible('#youtubePicker'),true);
    await phone.click('#manage');
    await phone.click('#manage');
    await phone.evaluate(()=>{
      const [old,current]=window.appRequests;
      window.tempoApps(current,[{id:'dev.test.photos',name:'Photos'}]);
      window.tempoApps(old,[{id:'dev.test.stale',name:'Stale'}]);
    });
    assert.equal(await phone.getAttribute('#appList','aria-busy'),null);
    assert.equal(await appRow('Photos').locator('select').inputValue(),'always');
    assert.equal(await appRow('Stale').count(),0);
    console.log('PASS Android picker opens immediately and ignores late replies from a previous visit');
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
