const CACHE='ha-accounting-shell-v1500-live-sections-update';
const SHELL_BUILD='20261205-accounting-live-sections-update-v150';
const ASSETS=['./ha-dashboard-tiles.css?v=2','./ha-polish.css?v=1','./ha-workspace-tabs.js?v=5-partner-input','./ha-section-registers.js?v=6-overview','./ha-financial-overview.js?v=6','./ha-admin-demo.js?v=131-market-processor','./ha-generator-demo.html?v=1','./ha-daily-profit.js?v=5-sold-cost','./ha-engineering-upgrade.js?v=149-project-registers','./ha-engineering-upgrade.css?v=1','./ha-processor-partners.js?v=9-overview','./ha-processor-partners.css?v=1','./ha-bottom-submenus.js?v=1','./ha-bottom-submenus.css?v=1','./ha-voucher-design.css?v=2-fitted','./ha-voucher-design.js?v=3-stability','./ha-section-sidebar.js?v=2-engineering','./ha-processor-sidebar.css?v=1','./ha-processor-sidebar.js?v=138-return-navigation','./ha-processor-design.css?v=2-fitted','./ha-processor-design.js?v=6-stability','./ha-processor-mobile.css?v=2','./ha-paper-templates.js?v=1','./ha-barcode-scanner.js?v=3-bounds','./ha-zxing-0.21.3.min.js','./ha-invoice-product-suggestions.js?v=139-return-product-search','./ha-staff.js?v=132-market-suggestions','./ha-form-recovery.js?v=1','./ha-html2canvas-1.4.1.min.js','./ha-invoice-layout.js?v=14-a4-contrast','./ha-invoice-trash.js?v=1','./ha-app-update.js?v=150','./','./index.html','./yemen-section.js?v=13-compact','./yemen-section.css?v=2-customer-requests-maintenance','./ha-language.js?v=1','./manifest.webmanifest','./icon-192.png','./icon-512.png','./apple-touch-icon.png','./ha-accounting-product-photos.js','./ha-business-print.js?v=9-full-inventory-report','./ha-personal-print-center.js?v=2-paper-templates','./supabase-2.118.0.js','./auth-client.js?v=135-admin-demo-account-switch','./supabase-config.js','./ha-pos-operations.js?v=2-stability'];
const SHELL_INDEX='./index.html';
const SHELL_UPDATER='./ha-app-update.js?v=150';
const SHELL_REQUIRED=['./ha-engineering-upgrade.js?v=149-project-registers','./ha-processor-sidebar.js?v=138-return-navigation','./ha-invoice-product-suggestions.js?v=139-return-product-search','./ha-staff.js?v=132-market-suggestions','./ha-admin-demo.js?v=131-market-processor',SHELL_INDEX,SHELL_UPDATER,'./auth-client.js?v=135-admin-demo-account-switch','./supabase-2.118.0.js','./supabase-config.js','./ha-financial-overview.js?v=6','./ha-section-registers.js?v=6-overview','./ha-processor-partners.js?v=9-overview'];
function matchesBuild(html,build){return html.match(/name="ha-app-build" content="([^"]+)"/)?.[1]===build;}
async function fetchForInstall(url){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),6500);
  try{
    const response=await fetch(new Request(url,{cache:'reload',signal:controller.signal}));
    if(!response.ok)throw new Error('Asset unavailable: '+url);
    return response;
  }finally{clearTimeout(timer);}
}
self.addEventListener('install',event=>event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  try{
    const files=await Promise.all(SHELL_REQUIRED.map(async url=>[url,await fetchForInstall(url)]));
    const byUrl=new Map(files);
    const [html,updater]=await Promise.all([byUrl.get(SHELL_INDEX).clone().text(),byUrl.get(SHELL_UPDATER).clone().text()]);
    if(!matchesBuild(html,SHELL_BUILD)||updater.match(/const build\s*=\s*'([^']+)'/)?.[1]!==SHELL_BUILD)
      throw new Error('Incomplete HA deployment');
    await Promise.all(files.map(([url,response])=>cache.put(url,response)));
  }catch(error){await caches.delete(CACHE);throw error;}
  // Optional assets never hold back activation. They can also be cached on first use.
  await self.skipWaiting();
})()));
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE),keys=await caches.keys();
    const previous=keys.filter(key=>key.startsWith('ha-accounting-shell-')&&key!==CACHE);
    // Reuse only unchanged, versioned assets. The active app can fetch uncached assets normally.
    for(const key of previous){
      const prior=await caches.open(key);
      await Promise.allSettled(ASSETS.filter(url=>!SHELL_REQUIRED.includes(url)&&url.includes('?v=')).map(async url=>{
        if(await cache.match(url))return;
        const response=await prior.match(url);
        if(response)await cache.put(url,response);
      }));
    }
    await self.clients.claim();
    // Keep the most recent older shell as an offline fallback for unchanged, unversioned files.
    await Promise.allSettled(previous.slice(0,-1).map(key=>caches.delete(key)));
  })());
});
self.addEventListener('message',event=>{if(event.data?.type==='HA_SKIP_WAITING')self.skipWaiting();if(event.data?.type==='HA_GET_BUILD')event.ports?.[0]?.postMessage({type:'HA_BUILD',build:SHELL_BUILD});});
self.addEventListener('fetch',event=>{
  const request=event.request;
  if(request.method!=='GET'||new URL(request.url).origin!==self.location.origin)return;
  if(new URL(request.url).searchParams.has('ha_check')){event.respondWith(fetch(request,{cache:'no-store'}));return;}
  const requestUrl=new URL(request.url),shellRoot=new URL('./',self.location.href),shellIndex=new URL('./index.html',self.location.href);
  if(request.mode==='navigate'&&(requestUrl.pathname===shellRoot.pathname||requestUrl.pathname===shellIndex.pathname)){
    const networkNavigation=async()=>{const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),5000);try{const response=await fetch(request,{signal:controller.signal,cache:'no-store'});if(!response.ok)throw new Error('Navigation unavailable');const html=await response.clone().text(),build=html.match(/name="ha-app-build" content="([^"]+)"/)?.[1];if(requestUrl.searchParams.has('ha_update')&&build!==requestUrl.searchParams.get('ha_update'))throw new Error('Requested build unavailable');if(build===SHELL_BUILD){try{const cache=await caches.open(CACHE);await cache.put('./index.html',response.clone());}catch(error){console.warn('HA shell cache update failed',error);}}return response;}finally{clearTimeout(timer);}};
    const cachedNavigation=caches.open(CACHE).then(async cache=>(await cache.match(request))||(await cache.match('./index.html'))).catch(()=>undefined);
    // Register the lifetime promise synchronously while the FetchEvent is dispatching.
    let networkPromise;
    const network=()=>networkPromise||(networkPromise=networkNavigation());
    if(requestUrl.searchParams.has('ha_update')){
      const expected=requestUrl.searchParams.get('ha_update');
      event.respondWith(cachedNavigation.then(cached=>{
        if(cached&&expected===SHELL_BUILD)return cached;
        return network().catch(error=>{if(cached)return cached;throw error;});
      }));
      return;
    }
    event.waitUntil(cachedNavigation.then(()=>network()).then(()=>{},()=>{}));
    event.respondWith(cachedNavigation.then(cached=>cached||network()));
    return;
  }
  if(request.mode==='navigate'){event.respondWith(fetch(request).catch(async error=>{const cached=await caches.match(request);if(cached)return cached;throw error;}));return;}
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE),hit=await cache.match(request);
    if(hit)return hit;
    try{
      const response=await fetch(request);
      if(response.ok){
        try{await cache.put(request,response.clone());}catch{}
        return response;
      }
      return await caches.match(request)||response;
    }catch(error){
      const fallback=await caches.match(request);
      if(fallback)return fallback;
      throw error;
    }
  })());
});

self.addEventListener('push',event=>{
  let data={};try{data=event.data?event.data.json():{};}catch{data={body:event.data?.text()||'يوجد استحقاق محاسبي متأخر.'};}
  const title=data.title||'تنبيه من HA محاسبة';
  const options={body:data.body||'يوجد استحقاق يحتاج المتابعة.',icon:'./icon-192.png',badge:'./icon-192.png',tag:data.tag||'ha-accounting-push',renotify:false,data:{url:data.url||'./'}};
  event.waitUntil(self.registration.showNotification(title,options));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();const target=new URL(event.notification.data?.url||'./',self.registration.scope).href;
  event.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{for(const client of list){if(new URL(client.url).origin===self.location.origin)return client.focus().then(()=>client.navigate(target));}return clients.openWindow(target);}));
});
