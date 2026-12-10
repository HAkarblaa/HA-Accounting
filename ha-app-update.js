(function () {
  'use strict';
  const build = '20261210-gemini-assistant-microphone-startup-v188';
  window.HA_ACCOUNTING_BUILD = build;
  const sync = document.getElementById('manualSyncButton');
  if (!sync) return;

  const button = document.createElement('button');
  button.id = 'appUpdateButton';
  button.type = 'button';
  button.className = 'btn secondary small';
  button.textContent = '⟳ تحديث البرنامج';
  sync.insertAdjacentElement('afterend', button);
  const status = document.createElement('span');
  status.className = 'hint';
  status.setAttribute('role', 'status');
  status.hidden = true;
  button.insertAdjacentElement('afterend', status);

  let checking = null, readyBuild = null, finishedAt = 0, manualBusy = false, statusTimer;
  const online = () => !!navigator.onLine;
  const hosted = () => ['http:', 'https:'].includes(location.protocol);
  const formOpen = () => !!(
    window.HA_WORKSPACE_FORMS?.hasOpen?.() || window.HAStaff?.hasOpenForm?.() ||
    document.getElementById('modal')?.open && document.getElementById('modalBody')?.querySelector('form') ||
    document.getElementById('subscriberAdmin')?.classList.contains('open')
  );

  function inform(text) {
    clearTimeout(statusTimer);
    status.textContent = text;
    status.hidden = false;
    statusTimer = setTimeout(() => { status.hidden = true; }, 5500);
  }

  async function bounded(task, ms) {
    let timer;
    try {
      return await Promise.race([task, new Promise(resolve => { timer = setTimeout(() => resolve(null), ms); })]);
    } finally { clearTimeout(timer); }
  }

  function serviceWorker() {
    try { return navigator.serviceWorker; } catch { return null; }
  }

  function workerBuild(worker) {
    if (!worker || typeof MessageChannel === 'undefined') return Promise.resolve(null);
    return new Promise(resolve => {
      const channel = new MessageChannel();
      const finish = value => {
        clearTimeout(timer);
        channel.port1.close();
        channel.port2.close();
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), 600);
      channel.port1.onmessage = ({data}) => finish(data?.type === 'HA_BUILD' ? data.build : null);
      try { worker.postMessage({type: 'HA_GET_BUILD'}, [channel.port2]); }
      catch { finish(null); }
    });
  }

  async function markReady(workers = serviceWorker()) {
    const installed = await workerBuild(workers?.controller);
    readyBuild = installed && installed !== build ? installed : null;
    button.textContent = readyBuild ? 'تطبيق تحديث البرنامج' : '⟳ تحديث البرنامج';
    return installed;
  }

  function checkInBackground(force = false) {
    const workers = serviceWorker();
    if (!hosted() || !online() || !workers?.getRegistration) return Promise.resolve(null);
    if (checking) return checking;
    if (!force && Date.now() - finishedAt < 180000) return Promise.resolve(readyBuild);
    checking = (async () => {
      const registration = await bounded(workers.getRegistration(), 2500);
      if (!registration) return null;
      await bounded(registration.update(), 8000);
      return markReady(workers);
    })().catch(() => null).finally(() => {
      finishedAt = Date.now();
      checking = null;
    });
    return checking;
  }

  async function manualUpdate() {
    if (manualBusy) return false;
    if (!hosted()) { inform('تحديث البرنامج متاح من الرابط المنشور.'); return false; }
    if (!online()) { inform('ينفحص التحديث تلقائياً عند رجوع الإنترنت.'); return false; }
    if (formOpen()) { inform('احفظ النموذج المفتوح أو سكّره قبل تطبيق التحديث.'); return false; }
    manualBusy = true;
    button.disabled = true;
    try {
      let installed = await markReady();
      if (!readyBuild) installed = await bounded(checkInBackground(true), 2400) || installed;
      if (!readyBuild) {
        inform(installed === build && !checking ? 'النسخة الحالية جاهزة للاستخدام.' : 'الفحص يكمّل بالخلفية. كمّل شغلك عادي.');
        return false;
      }
      if (formOpen()) { inform('التحديث جاهز. احفظ النموذج المفتوح قبل تطبيقه.'); return false; }
      const url = new URL(location.href);
      url.searchParams.set('ha_update', readyBuild);
      location.replace(url.href);
      return true;
    } finally {
      manualBusy = false;
      button.disabled = false;
    }
  }

  // A ready worker serves its new shell on the next normal page opening.
  // A running page keeps its state until the user chooses to reload it.
  const workers = serviceWorker();
  workers?.addEventListener?.('controllerchange', () => { void markReady(workers); });
  window.addEventListener('online', () => { void checkInBackground(true); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkInBackground();
  });
  window.addEventListener('pageshow', () => { void checkInBackground(); });
  button.addEventListener('click', manualUpdate);
  window.HA_UPDATE_APPLICATION = manualUpdate;
  setInterval(() => {
    if (document.visibilityState === 'visible') void checkInBackground();
  }, 180000);
  setTimeout(() => { void markReady(); void checkInBackground(); }, 4000);

  const arrival = new URL(location.href);
  if (arrival.searchParams.get('ha_update') === build) {
    for (const key of ['ha_update', 'ha_reload', 'ha_check']) arrival.searchParams.delete(key);
    history.replaceState(history.state, '', arrival.href);
  }
})();
