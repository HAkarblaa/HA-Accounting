(function () {
  'use strict';
  const build = '20261204-automatic-updates-v117';
  window.HA_ACCOUNTING_BUILD = build;
  const sync = document.getElementById('manualSyncButton');
  if (!sync) return;
  const button = document.createElement('button');
  button.id = 'appUpdateButton'; button.type = 'button';
  button.className = 'btn secondary small'; button.textContent = '⟳ تحديث البرنامج';
  sync.insertAdjacentElement('afterend', button);
  let busy = false;
  let lastInput = 0, nextCheck = 0, retryDelay = 20000, lastDiagnostic = '', available = false;
  const visible = el => !!el?.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
  const editField = 'input:not([type="hidden"]),textarea,select,[contenteditable="true"]';
  document.addEventListener('input', event => {
    if (event.target?.matches?.(editField) && visible(event.target)) lastInput = Date.now();
  }, true);
  function automaticSafe() {
    if (document.visibilityState === 'hidden' || !navigator.onLine || hasOpenForm() || window.HA_ACCOUNTING_SYNC_BUSY?.()) return false;
    if ([...document.querySelectorAll('dialog[open], [role="dialog"][aria-modal="true"], #subscriberAdmin.open')].some(visible)) return false;
    if (visible(document.activeElement) && document.activeElement.matches(editField)) return false;
    return !lastInput || Date.now() - lastInput >= 1500;
  }
  function message(text, sticky = false) {
    let el = document.getElementById('appUpdateStatus');
    if (!el) {
      el = document.createElement('div'); el.id = 'appUpdateStatus'; el.setAttribute('role', 'status');
      el.style.cssText = 'position:fixed;z-index:3000;bottom:24px;left:12px;right:12px;max-width:600px;margin:auto;background:#173f5f;color:white;padding:14px;border-radius:12px;text-align:center;font:14px Tahoma';
      document.body.append(el);
    }
    el.textContent = text; el.hidden = false; clearTimeout(el.hideTimer);
    if (!sticky) el.hideTimer = setTimeout(() => el.hidden = true, 7000);
  }
  async function limited(task, ms = 15000) {
    let timer;
    try { return await Promise.race([task, new Promise((_, reject) => timer = setTimeout(() => reject(Error('انتهت مهلة التحديث؛ حاول عند استقرار الإنترنت.')), ms))]); }
    finally { clearTimeout(timer); }
  }
  function workerBuild(worker) {
    return new Promise(resolve => {
      if (!worker || typeof MessageChannel === 'undefined') { resolve(null); return; }
      const channel = new MessageChannel();
      const finish = value => { clearTimeout(timer); channel.port1.close(); channel.port2.close(); resolve(value); };
      const timer = setTimeout(() => finish(null), 800);
      channel.port1.onmessage = event => finish(event.data?.type === 'HA_BUILD' ? event.data.build : null);
      try { worker.postMessage({ type: 'HA_GET_BUILD' }, [channel.port2]); } catch { finish(null); }
    });
  }
  function workerUnavailable(error) {
    return error?.name === 'InvalidStateError' || error?.name === 'SecurityError';
  }
  async function workerRegistration() {
    try {
      const workers = navigator.serviceWorker;
      if (!workers?.getRegistration) return null;
      const registration = await limited(workers.getRegistration());
      return { workers, registration };
    } catch (error) {
      if (workerUnavailable(error)) return null;
      throw error;
    }
  }
  async function awaitController(workers, registration, expected) {
    const deadline = Date.now() + 18000;
    while (Date.now() < deadline) {
      if (await workerBuild(workers.controller) === expected) return;
      registration.waiting?.postMessage({ type: 'HA_SKIP_WAITING' });
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    throw Error('المتصفح بعده ما فعّل ملفات النسخة الجديدة. راح نعيد المحاولة تلقائياً.');
  }
  const pageBuild = () => document.querySelector('meta[name="ha-app-build"]')?.content;
  async function verifyArrival() {
    const url = new URL(location.href);
    let pending;
    try { pending = JSON.parse(sessionStorage.getItem('ha-app-update-pending') || 'null'); } catch {}
    const expected = url.searchParams.get('ha_update') || (pending && Date.now() - pending.at < 600000 ? pending.build : null);
    if (!expected) return;
    const worker = await workerRegistration();
    const controller = worker?.workers.controller;
    const controlledBuild = controller ? await workerBuild(controller) : null;
    const workerConfirmed = !worker || controlledBuild === expected || !controller && pending?.build === expected && pending.direct;
    if (pageBuild() === expected && build === expected && workerConfirmed) {
      try { sessionStorage.removeItem('ha-app-update-pending'); } catch {}
      ['ha_update', 'ha_reload', 'ha_check'].forEach(key => url.searchParams.delete(key));
      history.replaceState(history.state, '', url.href);
      message('تم فتح النسخة الجديدة بنجاح.');
    } else {
      available = true;
      nextCheck = Date.now() + 5000;
      message('فتح النسخة الجديدة يتأخر إلى أن يكتمل تفعيلها. راح نحاول تلقائياً.');
    }
  }
  const hasOpenForm = () => Boolean(window.HA_WORKSPACE_FORMS?.hasOpen?.() || window.HAStaff?.hasOpenForm?.() || document.getElementById('modal')?.open && document.getElementById('modalBody')?.querySelector('form'));
  async function update(options = {}) {
    const automatic = options.automatic === true;
    if (automatic && !automaticSafe()) return 'deferred';
    if (busy) return false;
    if (hasOpenForm()) {
      message('احفظ النماذج المفتوحة أو أغلق تبويباتها قبل تحديث البرنامج.'); return false;
    }
    if (!navigator.onLine) { message('ماكو إنترنت. حدّث عند رجوع الاتصال؛ حسابك وبياناتك محفوظة.'); return false; }
    if (!['https:', 'http:'].includes(location.protocol)) {
      if (!automatic) message('هاي نسخة محلية. حدّثها من ملفات الإصدار على الحاسبة، أو افتح رابط المحاسبة المنشور حتى تستخدم التحديث أونلاين.');
      return false;
    }
    busy = true; button.disabled = true; button.textContent = 'جارٍ فحص النسخة…';
    try {
      const url = new URL('./index.html', location.href); url.searchParams.set('ha_check', Date.now());
      const abort = new AbortController(); const timer = setTimeout(() => abort.abort(), 12000);
      let response;
      try { response = await fetch(url.href, { cache: 'no-store', signal: abort.signal }); } finally { clearTimeout(timer); }
      if (!response.ok) throw Error('موقع البرنامج رجّع خطأ (' + response.status + '). راح نحاول تلقائياً.');
      const latest = (await response.text()).match(/name="ha-app-build" content="([^"]+)"/)?.[1];
      if (!latest) throw Error('رقم النسخة غير موجود بالصفحة المنشورة. راح نعيد الفحص تلقائياً.');
      const worker = await workerRegistration();
      const controlled = worker ? await workerBuild(worker.workers.controller) : latest;
      if (latest === build && pageBuild() === latest && controlled === latest) {
        await verifyArrival();
        if (!automatic) message('أنت تستخدم أحدث نسخة. زر تحديث البيانات يزامن حسابك.');
        return true;
      }
      available = true;
      let direct = !worker;
      if (worker) {
        try {
          const registration = worker.registration || await limited(worker.workers.register('./service-worker.js', { scope: './', updateViaCache: 'none' }));
          try { await limited(registration.update()); }
          catch (error) {
            if (workerUnavailable(error)) throw error;
            throw Error('ملفات النسخة الجديدة بعدهن ما تفعّلن. تأكّد من اكتمال رفع ملفات الإصدار.');
          }
          await awaitController(worker.workers, registration, latest);
        } catch (error) {
          if (!workerUnavailable(error) || worker.workers.controller) throw error;
          direct = true;
        }
      }
      if (hasOpenForm() || automatic && !automaticSafe()) {
        if (!automatic) message('احفظ النماذج المفتوحة أو أغلق تبويباتها قبل تحديث البرنامج.');
        return 'deferred';
      }
      if (latest === build && pageBuild() === latest) {
        await verifyArrival();
        if (!automatic) message('أنت تستخدم أحدث نسخة.');
        return true;
      }
      try {
        const prior = JSON.parse(sessionStorage.getItem('ha-app-update-pending') || 'null');
        if (automatic && prior?.build === latest && Date.now() - prior.at < 45000) return 'deferred';
        sessionStorage.setItem('ha-app-update-pending', JSON.stringify({ build: latest, at: Date.now(), direct }));
      } catch {}
      const target = new URL(location.href); target.searchParams.delete('ha_check');
      target.searchParams.set('ha_update', latest); target.searchParams.set('ha_reload', Date.now());
      message('جارٍ فتح النسخة الجديدة…'); location.replace(target.href); return true;
    } catch (error) {
      const reason = error.name === 'AbortError' || error instanceof TypeError
        ? 'الاتصال بموقع البرنامج بطيء أو منقطع. راح نحاول تلقائياً.'
        : workerUnavailable(error)
          ? 'المتصفح منع تفعيل ملفات التحديث بهالنافذة.'
          : error.message || 'تعذّر تحديث البرنامج.';
      if (!automatic || (available && reason !== lastDiagnostic)) message(reason);
      lastDiagnostic = reason;
      return false;
    } finally { busy = false; button.disabled = false; button.textContent = '⟳ تحديث البرنامج'; }
  }
  button.addEventListener('click', () => update()); window.HA_UPDATE_APPLICATION = update;
  async function automaticCheck(force = false) {
    if (busy || !automaticSafe() || !['https:', 'http:'].includes(location.protocol)) return;
    if (location.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) return;
    if (!force && Date.now() < nextCheck) return;
    const status = await update({ automatic: true });
    if (status === true) {
      nextCheck = Date.now() + 60000;
      retryDelay = 20000;
      available = false;
      lastDiagnostic = '';
    } else if (status === 'deferred') {
      nextCheck = Date.now() + 5000;
    } else {
      nextCheck = Date.now() + retryDelay;
      retryDelay = Math.min(120000, retryDelay * 2);
    }
  }
  window.addEventListener('online', () => automaticCheck(true));
  window.addEventListener('pageshow', () => automaticCheck());
  document.addEventListener('visibilitychange', () => automaticCheck());
  document.addEventListener('close', () => { if (available) setTimeout(() => automaticCheck(true), 250); }, true);
  try { navigator.serviceWorker?.addEventListener('controllerchange', () => setTimeout(() => automaticCheck(true), 250)); } catch {}
  setTimeout(() => automaticCheck(), 3000);
  setInterval(() => automaticCheck(), 5000);
  verifyArrival().catch(() => { available = true; });
})();
