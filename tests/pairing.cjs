// Playwright on the packaged interface with an isolated fake host. No camera, listener or credentials.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const root=pathToFileURL(path.resolve('ui/index.html')).href;
const error=[];
const shots=process.env.TG_SCREENSHOTS;
async function setup(b,phone,locale,width,height,connected=false) {
  const page=await b.newPage({viewport:{width,height},locale,reducedMotion:'reduce',hasTouch:phone});
  page.setDefaultTimeout(4000);
  page.on('pageerror',e=>{error.push(e);console.error(e.message)});
  await page.addInitScript(({phone,connected})=>{
    const model=window.model={
      now:5,day:'2026-07-12',devices:[],used_seconds:1200,remaining_seconds:2400,limit_seconds:3600,
      rules:{youtube:'all',block_shorts:true,instagram:'off',block_reels:true,tiktok:'all',apps:[]},
      app_timers:{youtube:{remaining_seconds:1800,limit_seconds:1800,used_seconds:0,blocked:false}},blocked:false
    };
    model.rules.app_limits={youtube:1800};
    const wifi=window.wifi={enabled:false,addresses:['192.168.10.4','192.168.1.2']};
    window.calls=[];
    function reply(path,body) {
      if(path==='/api/bootstrap')return {token:'sample'};
      if(path==='/api/desktop')return {os:'windows',apps:[],available:true,sites:false};
      if(body)window.calls.push([path,body]);
      if(path==='/api/wifi'){
        if(!body)return wifi;
        if(body.cancel||body.enabled===false){wifi.invite_id=null;wifi.pending=false;wifi.enabled=false;return {ok:true};}
        Object.assign(wifi,{enabled:true,online:true,address:body.address,invite_id:'demo',pending:true,claimed:false});
        return {address:body.address,invite_id:'demo',seconds:90,svg:'<svg xmlns="http://www.w3.org/2000/svg" width="270" height="270"><rect width="270" height="270" fill="white"/><text x="90" y="130">Test only</text></svg>'};
      }
      if(path==='/api/pair')return {seconds:90};
      if(path==='/api/rules')model.rules=body;
      if(path==='/api/limit')model.limit_seconds=body.limit_seconds;
      return structuredClone(model);
    }
    if(phone) {
      const info=window.info={connected,transport:'usb',origin:'http://127.0.0.1:38765',deviceId:'phone',accessibility:true,
        guardRunning:true,permission:true,mediaRunning:true};
      window.TempoAndroid={status:()=>JSON.stringify(info),scanPairing:()=>window.scanning=true,
        animationsEnabled:()=>false,request:(id,m,path,body)=>queueMicrotask(()=>window.tempoReply(id,200,reply(path,JSON.parse(body||'null'))))};
    }else window.fetch=async(path,options)=>Response.json(reply(path,JSON.parse(options?.body||'null')));
  },{phone,connected});
  await page.goto(root);
  return page;
}
const check=async(p,name)=>{
  if(shots)await p.screenshot({path:path.join(shots,name+'.png'),fullPage:true});
  assert.equal(await p.evaluate(()=>document.body.scrollWidth<=innerWidth),true,name+' overflow');
};
(async()=>{
  const b=await chromium.launch({channel:'chromium',headless:true});
  try{
    for(const lang of ['ru','en','de','es']){
      const p=await setup(b,true,lang,lang==='ru'?375:320,800);
      await p.waitForSelector('#scanQR:enabled');
      await check(p,'initial-'+lang);
      assert.equal(await p.evaluate(()=>window.scanning),undefined);
      await p.tap('#scanQR');
      assert(await p.evaluate(()=>window.scanning));
      await p.evaluate(()=>window.tempoScanResult('camera'));
      assert(await p.isVisible('#pairError'));
      await p.evaluate(()=>window.tempoScanResult('cancel'));
      assert(!await p.isVisible('#linked'));
      await p.evaluate(()=>{window.info.connected=true;window.info.transport='wifi';window.info.origin='https://192.168.1.2:38768';return window.tempoScanResult('ok')});
      await p.waitForSelector('#pairSuccess');
      await p.click('#donePair');
      await p.waitForSelector('#editDial:enabled');
      assert.match(await p.innerText('#syncTransport'),/Wi-Fi/);
      await check(p,'home-'+lang);
      await p.tap('.timerReading');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'youtubeMinutes');
      await p.tap('#manage');
      await p.tap('#editDial');
      assert.equal(await p.inputValue('#minutes'),'60');
      assert.equal(await p.evaluate(()=>document.activeElement.id),'minutes');
      assert.equal(await p.evaluate(()=>window.calls.length),0);
      await p.click('#choices button:nth-child(2)');
      await p.click('#limits button[type=submit]');
      await p.waitForSelector('#home');
      assert.equal(await p.evaluate(()=>window.model.limit_seconds),1800);
      await p.tap('#connect');
      await p.evaluate(()=>window.tempoScanResult('invalid'));
      assert(await p.isVisible('#linked'));
      assert.match(await p.innerText('#endpoint'),/192\.168/);
      await check(p,'switch-'+lang);
      await p.close();
      console.log('PASS',lang,'Android setup, permission, failure, success and timer');
    }
    const p=await setup(b,false,'ru',1060,880);
    await p.waitForSelector('#editDial:enabled');
    await check(p,'pc');
    await p.focus('#editDial');await p.keyboard.press('Enter');
    await p.waitForSelector('#minutes');
    await p.click('#close');
    await p.evaluate(()=>location.hash='limits');
    await p.waitForSelector('#minutes');
    await p.click('#close');
    await p.click('#empty');
    await p.waitForSelector('#showQR:enabled');
    await check(p,'pc-pair');
    assert.equal(await p.evaluate(()=>window.calls.length),0);
    await p.click('#multiNetwork summary');
    await p.selectOption('#pairAddress','192.168.1.2');
    await p.click('#showQR');
    await p.waitForSelector('#pairCode');
    await p.waitForFunction(()=>document.querySelector('#pairCode').naturalWidth===270);
    assert.equal(await p.evaluate(()=>window.wifi.address),'192.168.1.2');
    await check(p,'pc-code');
    await p.click('#cancelQR');
    await p.waitForSelector('#showQR:enabled');
    assert(!(await p.getAttribute('#pairCode','src')));
    assert.equal(await p.evaluate(()=>window.calls.at(-1)[1].invite_id),'demo');
    await p.click('#showQR');
    await p.evaluate(()=>window.wifi.invite_id=null);
    await p.waitForSelector('#pairError');
    await p.click('#showQR');
    await p.evaluate(()=>Object.assign(window.wifi,{pending:false,claimed:true}));
    await p.waitForSelector('#pairSuccess');
    await p.click('#donePair');
    await p.click('#connect');
    await p.waitForSelector('#wifiActive');
    p.once('dialog',d=>d.accept());
    await p.click('#stopWifi');
    await p.waitForSelector('#wifiActive',{state:'hidden'});
    await p.click('#browserTab');await p.waitForSelector('#nativeControls');
    await p.click('#phoneTab');
    await p.click('#usbDetails summary');await p.click('#arm');await p.waitForSelector('#usbReady');
    await p.click('#close');
    await p.evaluate(()=>window.wifi.addresses=[]);
    await p.click('#connect');await p.waitForSelector('#retryWifi');
    assert(await p.isDisabled('#showQR'));
    await p.goto(root+'?native=1#limits');
    await p.waitForSelector('#minutes');
    await p.click('#close');
    assert.equal(await p.innerText('#browserStatus b'),'Сайты на компьютере');
    assert.equal(await p.evaluate(()=>location.search),'?native=1');
    await p.click('#browserStatus');
    await p.waitForSelector('#nativeControls');
    await check(p,'desktop-window');
    assert.equal(error.length,0);
    console.log('PASS keyboard, deep link, QR creation/cancellation/expiry/confirmation, Wi-Fi off, browser, USB and no network');
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1;});
