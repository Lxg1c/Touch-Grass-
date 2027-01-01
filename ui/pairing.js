'use strict';
const pairingLabels = {
  editTime:['Edit daily limit','Изменить лимит на день','Editar límite diario','Tageslimit ändern'],
  addDevice:['Connect','Подключить','Conectar','Verbinden'],
  addPhone:['Connect Android via QR','Подключить Android по QR-коду','Conectar Android con QR','Android per QR-Code verbinden'],
  computer:['Computer','Компьютер','Ordenador','Computer'],
  wireless:['Sync over Wi-Fi','Синхронизация по Wi-Fi','Sincronizar por Wi-Fi','Über WLAN verbinden'],
  sameNetwork:['Use the same home network on both devices.','Подключите телефон и компьютер к одной домашней сети.','Conecta ambos dispositivos a la misma red doméstica.','Verbinde beide Geräte mit demselben Heimnetz.'],
  openPhone:['Open Touch Grass! on Android and tap “Scan QR code”.','На телефоне откройте Touch Grass! и нажмите «Сканировать QR-код».','Abre Touch Grass! en Android y toca «Escanear código QR».','Öffne Touch Grass! auf Android und tippe auf „QR-Code scannen“.'],
  showOnPhone:['Show the code below and point your phone at it.','Покажите код кнопкой ниже и наведите на него камеру телефона.','Muestra el código aquí y apunta la cámara del móvil.','Zeige den Code unten an und richte die Handykamera darauf.'],
  openPC:['On your computer open Touch Grass! → Devices → Connect → Android.','На компьютере откройте Touch Grass! → Устройства → Подключить → Android.','En el ordenador abre Touch Grass! → Dispositivos → Conectar → Android.','Am Computer öffne Touch Grass! → Geräte → Verbinden → Android.'],
  scanPC:['Click “Show QR code” there. Scan it with the button below.','Нажмите там «Показать QR-код». Отсканируйте его кнопкой ниже.','Pulsa «Mostrar código QR» allí. Escanéalo con el botón de abajo.','Klicke dort auf „QR-Code anzeigen“. Scanne ihn mit der Taste unten.'],
  networkAdapter:['Choose another network','Выбрать другую сеть','Elegir otra red','Anderes Netz wählen'],
  localOnly:['Showing the code enables sync on this network. The phone keeps tracking time even when the computer sleeps.','Показ кода включит синхронизацию в локальной сети. Телефон продолжит считать время, даже если компьютер уснёт.','Mostrar el código activa la sincronización en esta red. El móvil sigue contando el tiempo aunque el ordenador esté en reposo.','Mit dem Code aktivierst du den Abgleich im lokalen Netz. Das Handy zählt auch weiter, wenn der Computer im Ruhezustand ist.'],
  optionalSync:['You can use the timer on this phone alone. Link a computer to share your daily limit.','Таймер работает и без компьютера. Подключите его, чтобы пользоваться общим лимитом.','El temporizador funciona sin ordenador. Vincula uno para compartir el límite diario.','Der Timer funktioniert auch ohne Computer. Verbinde einen Computer, um das Tageslimit zu teilen.'],
  onPhone:['On this phone','На телефоне','En el móvil','Lokal'],
  standalone:['Offline','Автономно','Sin conexión','Offline'],
  offlineLimits:['Your limits stay active on this phone. Sync resumes automatically when the computer is reachable.','Лимиты действуют на телефоне. Когда компьютер снова будет доступен, синхронизация возобновится автоматически.','Los límites siguen activos en el móvil. La sincronización se reanudará al recuperar la conexión con el ordenador.','Die Limits gelten auf dem Handy weiter. Der Abgleich startet automatisch, sobald der Computer erreichbar ist.'],
  updateHost:['Update Touch Grass! on the computer to sync.','Для синхронизации обновите Touch Grass! на компьютере.','Actualiza Touch Grass! en el ordenador para sincronizar.','Aktualisiere Touch Grass! auf dem Computer, um die Daten abzugleichen.'],
  showQR:['Show QR code','Показать QR-код','Mostrar código QR','QR-Code anzeigen'],
  scanQR:['Scan QR code','Сканировать QR-код','Escanear código QR','QR-Code scannen'],
  scanHere:['Scan with Touch Grass!','Сканируйте в Touch Grass!','Escanea con Touch Grass!','Mit Touch Grass! scannen'],
  scanStep:['On Android, tap “Scan QR code” and point the camera here.','На телефоне нажмите «Сканировать QR-код» и наведите камеру на этот код.','En Android toca «Escanear código QR» y apunta aquí.','Tippe auf Android auf „QR-Code scannen“ und richte die Kamera hierher.'],
  qrTime:['Code expires in','Код действует ещё','El código caduca en','Gültig für'],
  dontShare:['Keep this code private. It grants access to your limits.','Не делитесь кодом. Он даёт доступ к вашим лимитам.','No compartas el código. Da acceso a tus límites.','Gib den Code nicht weiter. Er erlaubt Zugriff auf deine Limits.'],
  cancelQR:['Cancel pairing','Отменить подключение','Cancelar conexión','Verbindung abbrechen'],
  paired:['Devices linked','Устройства подключены','Dispositivos conectados','Geräte verbunden'],
  syncDone:['Limits and breaks sync automatically when the devices are connected.','Лимиты и паузы синхронизируются автоматически, когда устройства на связи.','Los límites y las pausas se sincronizan automáticamente cuando los dispositivos están conectados.','Limits und Pausen werden automatisch abgeglichen, wenn die Geräte verbunden sind.'],
  seeTimer:['View timer','К таймеру','Ver temporizador','Zum Timer'],
  wifiOn:['Wi-Fi sync is on','Синхронизация по Wi-Fi включена','Sincronización Wi-Fi activa','WLAN-Abgleich aktiv'],
  stopWifi:['Turn off','Выключить','Desactivar','Ausschalten'],
  stopConfirm:['Stop Wi-Fi sync for all linked phones?','Выключить синхронизацию по Wi-Fi для всех подключённых телефонов?','¿Desactivar la sincronización Wi-Fi de todos los móviles?','WLAN-Abgleich für alle Handys ausschalten?'],
  usbTitle:['USB cable','Подключение по USB','Cable USB','USB-Kabel'],
  advanced:['Manual setup · HTTPS','Ввести данные вручную · HTTPS','Configuración manual · HTTPS','Manuell einrichten · HTTPS'],
  noLan:['No home network found. Connect to Wi-Fi or Ethernet and try again.','Домашняя сеть не найдена. Подключитесь по Wi-Fi или кабелю и повторите попытку.','Red no disponible. Conéctate por Wi-Fi o Ethernet y vuelve a intentarlo.','Kein Heimnetz gefunden. Verbinde dich per WLAN oder Ethernet und versuche es erneut.'],
  noCamera:['Allow camera access to scan the code, or connect by USB.','Для сканирования разрешите доступ к камере или подключитесь по USB.','Permite el acceso a la cámara o conecta por USB.','Erlaube den Kamerazugriff oder nutze USB.'],
  invalidCode:['Scan a Touch Grass! code from your computer.','Сканируйте QR-код из Touch Grass! на компьютере.','Escanea el código de Touch Grass! en tu ordenador.','Scanne einen Touch Grass!-Code vom Computer.'],
  expiredCode:['This code has expired. Show a new code on the computer.','Код больше не действует. Покажите новый код на компьютере.','Código caducado. Genera uno nuevo en el ordenador.','Code abgelaufen. Zeige am Computer einen neuen Code an.'],
  wifiError:['Check that both devices are on the same network and your computer allows Touch Grass! on private networks.','Убедитесь, что устройства в одной сети, а на компьютере Touch Grass! разрешён доступ к частным сетям.','Comprueba que ambos estén en la misma red y que el ordenador permita Touch Grass! en redes privadas.','Prüfe, ob beide Geräte im selben Netz sind und Touch Grass! im privaten Netz zugelassen ist.'],
  pinError:['Could not verify this computer. Generate a fresh code on your own computer.','Не удалось подтвердить компьютер. Покажите новый код на своём компьютере.','No se pudo verificar el ordenador. Muestra un código nuevo en tu propio ordenador.','Computer nicht bestätigt. Zeige auf deinem eigenen Computer einen neuen Code an.'],
  switchHint:['Your current connection stays until the new one works.','Текущая связь сохранится до успешного подключения по QR-коду.','Se conserva la conexión actual hasta que funcione la nueva.','Die aktuelle Verbindung bleibt bis zum erfolgreichen Wechsel erhalten.'],
  retryHost:['Could not start sync. Check the selected network and try again.','Не удалось включить синхронизацию. Проверьте выбранную сеть и повторите попытку.','No se pudo iniciar. Comprueba la red seleccionada y vuelve a intentarlo.','Start fehlgeschlagen. Prüfe das gewählte Netz und versuche es erneut.']
};

// Desktop gets a short-lived invitation. Android keeps camera frames, the
// scanned credential and the pinned TLS connection in the native layer.
function initPairing(){
  let generation=0, invitation, monitor, tick, usbTick, usbGeneration=0;
  const active=n=>n===generation && page==='pairing';
  const transport=info=>({usb:'USB',https:'HTTPS',wifi:'Wi-Fi'})[info.transport]
    || (info.origin===local?'USB':'HTTPS');

  function connection(info,online){
    $('syncStatus').hidden=!info?.connected;
    if(!info?.connected)return;
    const hint=info.updateHost?'updateHost':'offlineLimits';
    $('syncStatus').classList.toggle('live',online);
    $('syncTransport').textContent=transport(info)+' · '+t(online?'synced':info.updateHost?'updateHost':'offline');
    $('linked').classList.toggle('live',online);
    $('linkState').textContent=t('computer')+' · '+transport(info);
    $('endpoint').textContent=t(online?'synced':'offline')+(info.origin?' · '+info.origin.replace(/^https?:\/\//,''):'');
    $('syncAdvice').hidden=online || !info.standalone;
    $('syncAdvice').textContent=t(hint);
    $('syncResult').textContent=t(online || !info.standalone?'syncDone':hint);
  }
  function feedback(label,retry=false){
    $('pairError').hidden=!label;
    $('pairError').textContent=label?t(label):'';
    $('retryWifi').hidden=!retry;
  }
  function card(id){
    for(const name of ['welcomePair','codeCard','pairSuccess'])$(name).hidden=name!==id;
    $('manualDetails').hidden=id!=='welcomePair';
    $('usbDetails').hidden=id!=='welcomePair' || !!phone()?.connected;
    if(id!=='welcomePair'){
      $('linked').hidden=$('wifiActive').hidden=true;
      window.scrollTo(0,0);
    }
    motion.appear($(id),6,175);
  }
  function revoke(id){
    return request('wifi',{cancel:true,invite_id:id}).catch(()=>{});
  }
  function stopCode(cancel){
    clearTimeout(monitor);
    clearInterval(tick);
    const id=invitation;
    invitation=null;
    $('pairCode').removeAttribute('src');
    if(id && cancel)return revoke(id);
  }
  function leave(){
    ++generation;
    ++usbGeneration;
    clearInterval(usbTick);
    $('usbReady').hidden=true;
    $('multiNetwork').open=$('usbDetails').open=$('manualDetails').open=false;
    stopCode(true);
  }
  function showHost(config){
    $('wifiActive').hidden=!config.enabled;
    $('wifiName').textContent=t(config.online?'wifiOn':'offline');
    $('wifiHost').textContent=config.address||'';
  }
  async function loadWifi(){
    const n=++generation;
    feedback('');
    $('showQR').disabled=true;
    $('multiNetwork').hidden=true;
    try {
      const config=await request('wifi');
      if(!active(n))return;
      showHost(config);
      const list=config.addresses;
      if(!list?.length)return feedback('noLan',true);
      const options=list.map(ip=>new Option(ip,ip));
      $('pairAddress').replaceChildren(...options);
      if(list.includes(config.address))$('pairAddress').value=config.address;
      $('multiNetwork').hidden=list.length<2;
      $('showQR').disabled=false;
    }catch{if(active(n))feedback('retryHost',true);}
  }
  function switchTab(browser){
    ++generation;
    stopCode(true);
    $('browserTab').setAttribute('aria-pressed',String(browser));
    $('phoneTab').setAttribute('aria-pressed',String(!browser));
    $('browserPair').hidden=!browser;
    $('phonePair').hidden=browser;
    $('manualDetails').hidden=false;
    $('manualDetails').open=false;
    if(browser){
      displayBrowser();
      motion.appear($('browserPair'));
    }else{
      card('welcomePair');
      loadWifi();
    }
  }
  function open(info,tab){
    $('toast').hidden=true;
    feedback('');
    $('desktop').hidden=$('desktopUsb').hidden=$('desktopManual').hidden=$('wifiOptions').hidden=!!info;
    $('mobile').hidden=$('mobileManual').hidden=$('unlinked').hidden=!info;
    $('linked').hidden=!info?.connected;
    $('wifiActive').hidden=true;
    $('pairStep2').textContent=t(info?'openPC':'openPhone');
    $('pairStep3').textContent=t(info?'scanPC':'showOnPhone');
    $('switchHint').hidden=!info?.connected && !info?.standalone;
    $('switchHint').textContent=t(info?.connected?'switchHint':'optionalSync');
    if(!info)return switchTab(tab==='browser');
    $('browserPair').hidden=true;
    $('phonePair').hidden=false;
    $('scanQR').disabled=typeof android.scanPairing!=='function';
    connection(info,synced(info,state) && !lastError);
    card('welcomePair');
  }
  async function finishCode(n,label){
    if(!active(n))return;
    const current=++generation;
    await stopCode(true);
    if(!active(current))return;
    card('welcomePair');
    await loadWifi();
    if(label && active(current+1) && $('pairError').hidden)feedback(label);
  }
  function watchCode(n,response){
    invitation=response.invite_id;
    const deadline=Date.now()+response.seconds*1000;
    $('pairCode').src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(response.svg);
    const clock=()=>{
      const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));
      $('expires').textContent=formatClock(left);
      if(!left && active(n))finishCode(n,'expiredCode');
    };
    const check=async()=>{
      if(!active(n))return;
      try{
        const next=await request('wifi');
        if(!active(n))return;
        if(next.invite_id!==invitation)return finishCode(n,'expiredCode');
        if(next.claimed){
          stopCode(false);
          card('pairSuccess');
          poll();
          return;
        }
        if(!next.pending)return finishCode(n,'expiredCode');
      }catch{/* Retry until expiry even if the host is briefly unavailable. */}
      monitor=setTimeout(check,1100);
    };
    clock();
    tick=setInterval(clock,250);
    monitor=setTimeout(check,800);
    card('codeCard');
  }
  $('showQR').onclick=async()=>{
    const n=++generation;
    const address=$('pairAddress').value;
    $('showQR').disabled=true;
    feedback('');
    try{
      const response=await request('wifi',{address});
      if(!active(n))return revoke(response.invite_id);
      watchCode(n,response);
    }catch{
      if(active(n))feedback('retryHost',true);
    }
  };
  $('stopWifi').onclick=async()=>{
    if(!window.confirm(t('stopConfirm')))return;
    const n=++generation;
    try{
      await request('wifi',{enabled:false});
      if(active(n))loadWifi();
    }catch{if(active(n))feedback('retryHost',true);}
  };
  $('cancelQR').onclick=()=>finishCode(generation);
  $('retryWifi').onclick=loadWifi;
  $('browserTab').onclick=()=>switchTab(true);
  $('phoneTab').onclick=()=>switchTab(false);
  $('donePair').onclick=()=>show(android && !phone()?.guardRunning?'protection':'');
  $('scanQR').onclick=()=>{
    feedback('');
    try{android.scanPairing();}
    catch{feedback('noCamera');}
  };
  if(android?.scanPairing)$('connect').onclick=()=>$('scanQR').onclick();
  window.tempoScanResult=async result=>{
    if(!android || result==='cancel')return;
    if(page!=='pairing')show('pairing');
    if(result!=='ok'){
      const errors={invalid:'invalidCode',camera:'noCamera',untrusted:'pinError',offline:'wifiError',expired:'expiredCode'};
      feedback(errors[result]||'wifiError');
      $('pairError').scrollIntoView({block:'nearest'});
      return;
    }
    clearConnection();
    const n=++generation;
    if(!await refresh()){
      if(active(n)){show('pairing'); feedback('wifiError');}
      return;
    }
    if(active(n))card('pairSuccess');
    poll();
  };
  $('arm').onclick=async()=>{
    const current=++usbGeneration;
    try{
      const {seconds}=await request('pair',{});
      if(current!==usbGeneration)return;
      clearInterval(usbTick);
      const deadline=Date.now()+seconds*1000;
      const update=()=>{
        const left=Math.max(0,Math.ceil((deadline-Date.now())/1000));
        $('usbReady').textContent=t('usb')+' · '+formatClock(left);
        $('usbReady').hidden=!left;
        if(!left)clearInterval(usbTick);
      };
      update();
      usbTick=setInterval(update,500);
    }catch{toast(t('error'));}
  };
  window.addEventListener('pagehide',leave);
  window.addEventListener('pageshow',e=>{
    if(e.persisted && page==='pairing')open(phone(),'phone');
  });
  return {connection,open,leave};
}
