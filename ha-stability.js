/* HA Accounting — stability safety net v1
   شبكة أمان فقط. لا تقرأ ولا تعدّل ولا تحذف أي بيانات للمستخدمين.
   1) تكسر حلقات المراقبة (MutationObserver) التي تسبب تجمّد الصفحة.
   2) تحتوي الأخطاء غير المتوقعة وتعرض تنبيهاً بدل أن تتوقف الواجهة بصمت.
   3) تمنع امتلاء مساحة التخزين من إيقاف عملية الحفظ، وتنبّه المستخدم.
   لإلغائها: احذف سطر تحميلها من index.html. */
(function(){
  'use strict';
  if(window.__haStability)return;
  window.__haStability=true;
  window.HA_ERRORS=[];

  /* ---------- تنبيه صغير غير مانع ---------- */
  var host=null;
  function toast(text,opts){
    try{
      opts=opts||{};
      if(!document.body){document.addEventListener('DOMContentLoaded',function(){toast(text,opts);},{once:true});return;}
      if(!host||!host.isConnected){
        host=document.createElement('div');
        host.className='ha-toast-host';
        host.setAttribute('role','status');
        host.setAttribute('aria-live','polite');
        document.body.appendChild(host);
      }
      var box=document.createElement('div');
      box.className='ha-toast'+(opts.bad?' bad':'');
      box.appendChild(document.createTextNode(text));
      if(opts.reload){
        var b=document.createElement('button');
        b.type='button';b.textContent='تحديث الصفحة';
        b.addEventListener('click',function(){location.reload();});
        box.appendChild(b);
      }
      host.appendChild(box);
      while(host.children.length>3)host.removeChild(host.firstChild);
      setTimeout(function(){if(box.parentNode)box.parentNode.removeChild(box);},opts.ms||9000);
    }catch(e){}
  }
  window.HA_TOAST=toast;

  /* ---------- 1) كاسر حلقات MutationObserver ---------- */
  var Native=window.MutationObserver;
  if(typeof Native==='function'){
    var LIMIT=40,WINDOW_MS=1000,COOLDOWN_MS=1500;
    var Guarded=function MutationObserver(cb){
      if(typeof cb!=='function')return new Native(cb);
      var count=0,start=0,mutedUntil=0,pending=false,self=null;
      var wrapped=function(records,obs){
        var now=Date.now();
        if(now<mutedUntil)return;
        if(now-start>WINDOW_MS){start=now;count=0;}
        if(++count>LIMIT){
          mutedUntil=now+COOLDOWN_MS;count=0;start=now;
          try{console.warn('[HA] تم إيقاف حلقة مراقبة DOM مؤقتاً لمنع التجمّد');}catch(e){}
          if(!pending){
            pending=true;
            setTimeout(function(){
              pending=false;
              try{cb.call(self||obs,[],self||obs);}catch(e){}
            },COOLDOWN_MS+20);
          }
          return;
        }
        return cb.call(this,records,obs);
      };
      self=new Native(wrapped);
      return self;
    };
    Guarded.prototype=Native.prototype;
    try{window.MutationObserver=Guarded;}catch(e){}
  }

  /* ---------- 2) احتواء الأخطاء ---------- */
  var lastToast=0;
  function note(kind,err){
    try{
      var msg=String(err&&err.message||err||kind);
      window.HA_ERRORS.push({kind:kind,message:msg,time:new Date().toISOString()});
      if(window.HA_ERRORS.length>30)window.HA_ERRORS.shift();
      console.warn('[HA]',kind,err);
      var now=Date.now();
      if(now-lastToast>15000){
        lastToast=now;
        toast('حدث خطأ غير متوقع. إذا لاحظت أن شيئاً توقف، حدّث الصفحة — ما سبق حفظه يبقى موجوداً.',{bad:true,reload:true,ms:12000});
      }
    }catch(e){}
  }
  window.addEventListener('error',function(e){
    if(!e||!e.error)return;            /* تجاهل أخطاء تحميل الصور والملفات */
    note('error',e.error);
  });
  window.addEventListener('unhandledrejection',function(e){
    var r=e&&e.reason;
    if(r&&(r.name==='AbortError'||/aborted|NetworkError|Failed to fetch|Load failed/i.test(String(r.message||r))))return; /* انقطاع الإنترنت ليس خطأ برمجياً */
    note('promise',r);
  });

  /* ---------- 3) حماية الحفظ عند امتلاء التخزين ---------- */
  try{
    var proto=window.Storage&&window.Storage.prototype;
    if(proto&&!proto.__haGuarded){
      var nativeSet=proto.setItem;
      proto.setItem=function(key,value){
        try{return nativeSet.call(this,key,value);}
        catch(err){
          var quota=err&&(err.name==='QuotaExceededError'||err.code===22||err.code===1014||/quota/i.test(String(err.message)));
          if(!quota)throw err;
          toast('مساحة تخزين المتصفح ممتلئة، وآخر تغيير لم يُحفظ على هذا الجهاز. تأكد من اتصال الإنترنت للمزامنة وفرّغ مساحة.',{bad:true,ms:15000});
          return undefined;
        }
      };
      Object.defineProperty(proto,'__haGuarded',{value:true});
    }
  }catch(e){}
})();
