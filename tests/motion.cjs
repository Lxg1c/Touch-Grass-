// Run with Node and Playwright. No listening host, browser profile or device is needed.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const {resolve}=require('node:path');

function fixture({phone,nativeReduction}) {
  const state={
    now:100,day:'2026-12-30',devices:[],paused_until:null,paused_indefinitely:false,
    limit_seconds:3600,used_seconds:phone?3600:900,remaining_seconds:phone?0:2700,blocked:phone,
    rules:{youtube:'all',instagram:'off',block_reels:true,tiktok:'all',apps:[]}
  };
  function reply(path,body) {
    if(path==='/api/bootstrap')return {token:'fixture'};
    if(path==='/api/desktop')return {sites:false,available:true,os:'windows',apps:[]};
    if(path==='/api/rules'){
      state.rules=JSON.parse(body);
      window.savedRules=state.rules;
    }else if(path==='/api/pause'){
      const {minutes}=JSON.parse(body);
      state.paused_indefinitely=minutes===-1;
      state.paused_until=minutes>0?state.now+minutes*60:null;
      state.blocked=phone && !minutes;
    }else if(path!=='/api/state')throw Error('Unexpected request '+path);
    return {...state};
  }
  if(phone){
    window.TempoAndroid={
      status:()=>JSON.stringify({connected:true,deviceId:'phone',accessibility:true,
        guardRunning:true,permission:true,mediaRunning:true,browserGuard:false}),
      language:()=>'ru',launchableApps:()=>'[]',setBrowserGuard:()=>{},
      animationsEnabled:()=>!nativeReduction,
      request:(id,method,path,body)=>queueMicrotask(()=>window.tempoReply(id,200,reply(path,body)))
    };
  }else window.fetch=async(path,options)=>{
    // Keep mock reads inside one microtask turn. A streamed Response can finish
    // after the next frame and turn a rapid close into a second open request.
    const data=structuredClone(reply(path,options?.body));
    return {ok:true,status:200,json:async()=>data};
  };

  // Sample running CSS transitions, keyframes and Web Animations at frame boundaries.
  // Measure playback progress as well as requested duration. Skip incidental pointer feedback.
  const reduced=nativeReduction || matchMedia('(prefers-reduced-motion: reduce)').matches;
  let samples,frame,quiet;
  window.startSample=()=>{
    samples=new Map();
    quiet=0;
    let lastY=scrollY;
    const sample=()=>{
      const active=document.getAnimations().filter(animation=>animation.playState==='running');
      quiet=active.length || lastY!==scrollY?0:quiet+1;
      lastY=scrollY;
      for(const animation of active){
        const {target}=animation.effect;
        if(!reduced && animation.transitionProperty && target?.matches('button,select') &&
           ['background-color','color','transform'].includes(animation.transitionProperty))continue;
        const {activeDuration,progress}=animation.effect.getComputedTiming();
        if(activeDuration<=1)continue;
        if(!samples.has(animation))samples.set(animation,{
          target:target?.id||target?.getAttribute('class')||target?.localName,
          duration:Math.round(activeDuration),frames:0
        });
        if(progress>0 && progress<1)samples.get(animation).frames++;
      }
      frame=requestAnimationFrame(sample);
    };
    frame=requestAnimationFrame(sample);
  };
  window.endSample=async()=>{
    quiet=0;
    const deadline=performance.now()+2000;
    while(quiet<3){
      if(performance.now()>deadline)throw Error('Motion did not settle');
      await new Promise(requestAnimationFrame);
    }
    cancelAnimationFrame(frame);
    return [...samples.values()];
  };
}

async function exercise(browser,phone,reducedMotion,nativeReduction=false){
  const profile=(phone?'Android':'desktop')+' '+reducedMotion+(nativeReduction?' native animations off':'');
  const context=await browser.newContext({
    locale:'en-US',reducedMotion,isMobile:phone,hasTouch:phone,
    viewport:phone?{width:393,height:873}:{width:1320,height:940}
  });
  try{
    const page=await context.newPage();
    const errors=[];
    page.setDefaultTimeout(4500);
    page.on('pageerror',error=>errors.push(error.message));
    await page.route(/^https?:/,route=>route.abort());
    await page.addInitScript(fixture,{phone,nativeReduction});
    await page.goto(pathToFileURL(resolve(__dirname,'../ui/index.html')).href);
    const press=selector=>phone?page.tap(selector):page.click(selector);
    const back=()=>phone?page.evaluate(()=>window.tempoBack()):page.keyboard.press('Escape');
    const visible=selector=>page.locator(selector).waitFor({state:'visible'});
    const hidden=selector=>page.locator(selector).waitFor({state:'hidden'});
    const trace={};
    async function measure(name,action){
      await page.evaluate(()=>window.startSample());
      await action();
      trace[name]=await page.evaluate(()=>window.endSample());
    }
    // Avoid Playwright's stability wait here. Deliberately interrupt in-progress transitions.
    const burst=(...selectors)=>page.evaluate(async steps=>{
      for(const selector of steps){
        const element=document.querySelector(selector);
        if(!element.getClientRects().length || element.disabled)throw Error(selector+' unavailable during rapid input');
        element.click();
        await new Promise(requestAnimationFrame);
      }
    },selectors);
    await visible('#manage:enabled');
    // Let the initial timer stroke settle before attributing motion to the first click.
    await measure('startup',()=>visible('#insightPanel'));
    await measure('insight',()=>press('#insight summary'));
    await visible('#study');
    await measure('collapse',()=>phone?back():press('#insight summary'));
    await hidden('#study');
    await measure('rapidInsight',()=>burst('#insight summary','#insight summary','#insight summary'));
    await visible('#study');
    await measure('dismiss',()=>press('#hideInsight'));
    await hidden('#insightPanel');
    await measure('settings',()=>press('#settings'));
    await visible('#prefs');
    assert.equal(await page.isChecked('#showInsight'),false);
    await measure('toggle',()=>press('#showInsight'));
    await measure('home',back);
    await visible('#insightPanel');
    assert.equal(await page.locator('#insight').evaluate(el=>el.open),false);
    await measure('expand',()=>press('#manage'));
    await visible('#rules');
    await measure('picker',()=>press('#youtubePicker'));
    await visible('#rulePicker');
    await measure('select',()=>press('#ruleChoices [data-choice=off]'));
    await hidden('#rulePicker');
    await visible('#rules[data-save=idle]');
    await measure('shortsPicker',()=>press('#shortsPicker'));
    await visible('#rulePicker');
    await measure('blockShorts',()=>press('#ruleChoices [data-choice=always]'));
    await hidden('#rulePicker');
    await visible('#rules[data-save=idle]');
    assert.equal(await page.evaluate(()=>window.savedRules.youtube),'off');
    assert.equal(await page.evaluate(()=>window.savedRules.block_shorts),true);
    await measure('rapidPicker',async()=>{
      await burst('#instagramPicker');
      await back();
    });
    await hidden('#rulePicker');
    await visible('#rules');
    assert.equal(await page.inputValue('#youtube'),'off');
    assert.equal(await page.inputValue('#shorts'),'always');
    await measure('fold',back);
    await hidden('#rules');
    await measure('rapidRules',()=>burst('#manage','#manage','#manage'));
    await visible('#rules');
    assert.equal(await page.getAttribute('#manage','aria-expanded'),'true');
    assert.equal(await page.inputValue('#shorts'),'always');
    await measure('interrupt',()=>burst('#manage','#settings','#close'));
    await visible('#home');
    await hidden('#panel');
    assert.equal(await page.getAttribute('#manage','aria-expanded'),'false');
    await measure('break',()=>press('[data-pause="5"]'));
    await visible('#resume');
    assert.equal(await page.innerText('#remaining'),'05:00');
    await measure('resume',()=>press('#resume'));
    await visible('#presets');
    assert.equal(await page.innerText('#remaining'),phone?'00:00':'45:00');
    await measure('indefinite',()=>press('[data-pause="-1"]'));
    await visible('#pauseNote');
    assert.equal(await page.innerText('#remaining'),'∞');
    assert.equal(await page.innerText('#used'),phone?'Пока не вернёте лимит':'Until you resume');
    await measure('resumeIndefinite',()=>press('#resume'));
    await hidden('#pauseNote');
    assert.equal(await page.innerText('#remaining'),phone?'00:00':'45:00');
    await measure('rapidPause',()=>burst('[data-pause="15"]','#resume','[data-pause="30"]','#resume'));
    await visible('#presets');
    assert.equal(await page.innerText('#remaining'),phone?'00:00':'45:00');
    assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth && !document.querySelector('dialog[open],.resizing')));
    assert.deepEqual(errors,[]);
    const measured=Object.entries(trace).map(([name,animations])=>{
      const frames=Math.max(0,...animations.map(a=>a.frames));
      const duration=Math.max(0,...animations.map(a=>a.duration));
      return name+' '+duration+'ms/'+frames+'f';
    });
    console.log(profile,measured.join(', '));
    if(nativeReduction || reducedMotion==='reduce')assert.deepEqual(Object.values(trace).flat(),[]);
    else for(const phase of ['insight','collapse','dismiss','settings','home','expand','picker','shortsPicker','fold','break','resume']){
      assert.ok(trace[phase].some(a=>a.frames>0),phase+' did not animate');
    }
  }catch(error){
    throw new Error(profile+' — '+error.message,{cause:error});
  }finally{await context.close();}
}

(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true});
  try{
    for(const phone of [true,false]){
      for(const motion of ['no-preference','reduce'])await exercise(browser,phone,motion);
    }
    await exercise(browser,true,'no-preference',true);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
