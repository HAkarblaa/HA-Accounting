(()=>{
'use strict';
const workspaceStorage=window.HA_WORKSPACE_STORAGE||localStorage;
const cfg=window.HA_SUPABASE_CONFIG||{};
const boot=document.getElementById('authBoot'),gate=document.getElementById('authGate'),form=document.getElementById('authForm'),msg=document.getElementById('authMessage'),loginBtn=document.getElementById('loginButton');
const adminLayer=document.getElementById('subscriberAdmin'),adminMessage=document.getElementById('adminMessage');
let client=null,currentUser=null,isAdmin=false,moduleType='full',syncTimer=0,workspaceChannel=null,workspacePollTimer=0,refreshWorkspaceOnResume=null,logoutRequested=false,reconnectRunning=false,needsReconnect=false,displayedModuleType=null,staffContext=null;
const selfWriteSnapshots=new Map();
const workspaceWrites=new Map();
let adoptingCloud=false;
function rememberSelfWrite(userId,data){const token={signature:stableJson(data)};selfWriteSnapshots.set(userId,token);setTimeout(()=>{if(selfWriteSnapshots.get(userId)===token)selfWriteSnapshots.delete(userId);},30000);}
const userKey=id=>'ha-accounting-v1:'+id;
const pendingKey=id=>'ha-accounting-pending-sync:'+id;
const revisionKey=id=>'ha-accounting-sync-revision:'+id;
const baseKey=id=>'ha-accounting-sync-base:'+id;
function watchWorkspace(user){
 if(staffContext||window.HA_ADMIN_DEMO)return;
 if(!client||!user?.id)return;
 if(workspaceChannel)client.removeChannel(workspaceChannel);
 const liveMarket=['market','processor','full','engineering'].includes(moduleType);
 let requestedRevision=0, realtimeReady=false;
 const receiveWorkspace=payload=>{
  const remote=payload?.new?.data,revision=payload?.new?.updated_at;
  if(adoptingCloud||logoutRequested||currentUser?.id!==user.id)return;
  const revisionTime=Date.parse(revision)||0;
  const knownRevision=workspaceStorage.getItem(revisionKey(user.id));
  if(revision&&knownRevision&&revisionTime<=Date.parse(knownRevision))return;
  if(liveMarket&&revisionTime&&(!remote||window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open)){
   requestedRevision=Math.max(requestedRevision,revisionTime);
   scheduleLivePull();
   return;
  }
  if(!remote||typeof remote!=='object')return;
  const applyWhenSafe=()=>{
   if(logoutRequested||currentUser?.id!==user.id||window.HA_ADMIN_DEMO)return;
   if(window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open)return;
   const ownWrite=selfWriteSnapshots.get(user.id);
   if(ownWrite&&stableJson(remote)===ownWrite.signature){
    if(workspaceStorage.getItem(pendingKey(user.id))!=='1'){
     workspaceStorage.setItem(baseKey(user.id),JSON.stringify(remote));
     if(revision)workspaceStorage.setItem(revisionKey(user.id),revision);
    }
    return;
   }
   if(workspaceStorage.getItem(pendingKey(user.id))==='1')return;
   let local=null,base=null;
   try{local=JSON.parse(workspaceStorage.getItem(userKey(user.id))||'null');}catch{}
   try{base=JSON.parse(workspaceStorage.getItem(baseKey(user.id))||'null');}catch{}
   const seen=workspaceStorage.getItem(revisionKey(user.id));
   if(revision&&seen&&Date.parse(revision)<=Date.parse(seen))return;
   if(stableJson(local)===stableJson(remote)){
    workspaceStorage.setItem(baseKey(user.id),JSON.stringify(remote));
    if(revision)workspaceStorage.setItem(revisionKey(user.id),revision);
    return;
   }
   const localDirty=!!local&&stableJson(local)!==stableJson(base||remote);
   if(localDirty&&['engineering','full','market','processor'].includes(moduleType)){
    workspaceStorage.setItem(pendingKey(user.id),'1');
    queueWorkspaceUpload(user,0);
    return;
   }
   if(localDirty){
    const result=mergeWorkspaces(base||{},local,remote);
    if(result.conflicts.length){
     workspaceStorage.setItem(pendingKey(user.id),'1');
     const warning='وجدنا تعديلات متزامنة على نفس البيانات. احتفظنا بتغييرات هذا الجهاز ولم نستبدلها.';
     showWorkspaceConflict(user,warning,result.conflicts,local,remote,base);
     return;
    }
    workspaceStorage.setItem(userKey(user.id),JSON.stringify(result.data));
    workspaceStorage.setItem(baseKey(user.id),JSON.stringify(remote));
    if(revision)workspaceStorage.setItem(revisionKey(user.id),revision);
    workspaceStorage.setItem(pendingKey(user.id),'1');
    window.HA_APPLY_REMOTE_WORKSPACE?.(result.data);
    window.dispatchEvent(new Event('ha-accounting-save'));
    return;
   }
   workspaceStorage.setItem(userKey(user.id),JSON.stringify(remote));
   workspaceStorage.setItem(baseKey(user.id),JSON.stringify(remote));
   if(revision)workspaceStorage.setItem(revisionKey(user.id),revision);
   window.HA_APPLY_REMOTE_WORKSPACE?.(remote);
  };
  applyWhenSafe();
 };
 if(workspacePollTimer)clearInterval(workspacePollTimer);
 let polling=false,livePullTimer=0;
 const isActive=()=>!adoptingCloud&&!logoutRequested&&currentUser?.id===user.id&&navigator.onLine;
 const isBusy=()=>window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open;
 function scheduleLivePull(delay=0){
  if(polling||livePullTimer||!isActive())return;
  livePullTimer=setTimeout(()=>{
   livePullTimer=0;
   if(workspaceChannel!==channel||!isActive())return;
   if(isBusy()){scheduleLivePull(400);return;}
   void pollWorkspace(true);
  },delay);
 }
 const pollWorkspace=async(realtime=false)=>{
  if(polling||!isActive()||(!realtime&&document.visibilityState==='hidden')||workspaceStorage.getItem(pendingKey(user.id))==='1'||isBusy())return;
  const revisionWhenStarted=requestedRevision;
  polling=true;
  try{await withSyncDeadline(async signal=>{
   const {data:metadata,error:metadataError}=await syncQuery(client.from('accounting_workspaces').select('updated_at').eq('user_id',user.id).maybeSingle(),signal);
   if(metadataError)throw metadataError;
   if(!metadata?.updated_at||!isActive())return;
   const known=workspaceStorage.getItem(revisionKey(user.id));
   if(known&&Date.parse(metadata.updated_at)<=Date.parse(known))return;
   if(workspaceStorage.getItem(pendingKey(user.id))==='1')return;
   const {data,error}=await syncQuery(client.from('accounting_workspaces').select('data,updated_at').eq('user_id',user.id).maybeSingle(),signal);
   if(error)throw error;if(data?.data)receiveWorkspace({new:data});
  });}catch(error){console.warn('HA workspace refresh failed',error);}finally{
   polling=false;
   const known=Date.parse(workspaceStorage.getItem(revisionKey(user.id)))||0;
   if(known>=requestedRevision)requestedRevision=0;
   if(requestedRevision>revisionWhenStarted||requestedRevision&&isBusy())scheduleLivePull(400);
  }
 };
 const channel=client.channel('ha-accounting-workspace-'+user.id)
  .on('postgres_changes',{event:'*',schema:'public',table:'accounting_workspaces',filter:`user_id=eq.${user.id}`},receiveWorkspace);
 workspaceChannel=channel;
 channel.subscribe(status=>{
  if(workspaceChannel!==channel)return;
  realtimeReady=status==='SUBSCRIBED';
  if(liveMarket&&(realtimeReady||status==='CHANNEL_ERROR'||status==='TIMED_OUT'||status==='CLOSED'))scheduleLivePull();
  if(!realtimeReady&&(status==='CHANNEL_ERROR'||status==='TIMED_OUT'))console.warn('HA workspace realtime unavailable; using periodic refresh.');
 });
 refreshWorkspaceOnResume=()=>pollWorkspace();
 if(liveMarket){
  let lastCheck=Date.now();
  workspacePollTimer=setInterval(()=>{
   if(requestedRevision||Date.now()-lastCheck>=(realtimeReady?30000:5000)){
    lastCheck=Date.now();
    void pollWorkspace();
   }
  },5000);
 }else workspacePollTimer=setInterval(pollWorkspace,45000);
}

const showMessage=(text,ok=false)=>{msg.textContent=text;msg.classList.toggle('success',ok);};
const syncStatus=document.getElementById('workspaceSyncStatus');
const syncStatusText=document.getElementById('workspaceSyncStatusText');
const syncDetailsButton=document.getElementById('workspaceSyncDetailsButton');
const syncDetails=document.getElementById('workspaceSyncDetails');
const syncDetailsMessage=document.getElementById('workspaceSyncDetailsMessage');
const syncDetailsList=document.getElementById('workspaceSyncDetailsList');
let workspaceConflict=null;

function showWorkspaceMessage(text='',ok=false){
 if(!syncStatus)return;
 if(ok){
  workspaceConflict=null;
  if(syncDetails?.open)syncDetails.close();
  document.getElementById('engSyncReview')?.replaceChildren();
  syncDetailsList?.replaceChildren();
 }
 const active=workspaceConflict&&(!currentUser||workspaceConflict.userId===currentUser.id)?workspaceConflict:null;
 const count=active?.names.length||0;
 syncStatusText.textContent=active?
  (count?'المزامنة تحتاج مراجعة ('+count+' اختلاف) · التعديلات محفوظة على هذا الجهاز':'المزامنة تحتاج مراجعة · التعديلات محفوظة على هذا الجهاز'):
  (ok?'':text);
 syncStatusText.title=syncStatusText.textContent;
 syncStatus.hidden=!syncStatusText.textContent;
 syncStatus.classList.toggle('sync-confirmed',ok&&!active);
 syncStatus.classList.toggle('sync-conflict',!!active);
 syncDetailsButton.hidden=!active;
}
function clearWorkspaceMessage(){
 workspaceConflict=null;
 if(syncDetails?.open)syncDetails.close();
  document.getElementById('engSyncReview')?.replaceChildren();
  syncDetailsList?.replaceChildren();
 showWorkspaceMessage();
}
async function engineeringSnapshot(id,entry){
 const db=await new Promise((resolve,reject)=>{
  const q=indexedDB.open('ha-engineering-merge-backups',1);
  q.onupgradeneeded=()=>q.result.createObjectStore('history');
  q.onerror=q.onblocked=()=>reject(Error('تعذّر فتح مخزن النسخ الاحتياطية.'));
  q.onsuccess=()=>resolve(q.result);
 });
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('history',entry?'readwrite':'readonly'),store=tx.objectStore('history');
  const q=store.get(id);let data;
  q.onsuccess=()=>{
   data=q.result||[];
   if(entry){data=[entry,...data].slice(0,5);store.put(data,id);}
  };
  tx.oncomplete=()=>resolve(data);
  tx.onabort=tx.onerror=()=>reject(Error('تعذّر حفظ النسخة الاحتياطية. راجع مساحة التخزين.'));
 });}finally{db.close();}
}
async function exportEngineeringSnapshot(){
 const id=currentUser?.id;
 if(!id||staffContext||window.HA_ADMIN_DEMO)return;
 try{
  const copies=await engineeringSnapshot(id);
  if(id!==currentUser?.id||staffContext||logoutRequested)return;
  if(!copies.length)return showSyncToast('ماكو نسخة دمج محفوظة لهذا الحساب بهذا المتصفح.');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(copies)],{type:'application/json'}));
  a.download='HA-accounting-backups-'+Date.now()+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
 }catch(e){showSyncToast('تعذّر قراءة النسخ المحفوظة.');}
}
window.HA_CAN_EXPORT_MERGES=()=>!!currentUser&&!staffContext&&!logoutRequested&&!window.HA_ADMIN_DEMO&&['engineering','full','market','processor'].includes(moduleType);
window.HA_EXPORT_MERGES=()=>window.HA_CAN_EXPORT_MERGES()&&exportEngineeringSnapshot();
function renderEngineeringChoices(){
 const host=document.getElementById('engSyncReview'),session=workspaceConflict?.review;
 if(!host)return;
 host.replaceChildren();host.hidden=!session;if(!session)return;
 const put=(parent,tag,text)=>{const node=document.createElement(tag);node.textContent=text;parent.append(node);return node;};
 const choices=new Map();
 const describe=row=>!row?'محذوف أو غير موجود':[row.number,row.date,row.payee||row.party||row.name||row.contactName,row.qty!=null?'الكمية '+row.qty:'',(row.amount??row.total)!=null?Number(row.amount??row.total).toLocaleString('en-US')+' د.ع':'',row.category,row.memo].filter(Boolean).join(' · ')||'موجود';
 for(const p of session.problems){
  const card=put(host,'div','');card.className='eng-sync-card';
  put(card,'strong',p.label);if(p.info)put(card,'p',p.info);
  if(!p.choices.length){
   if(p.left||p.right){put(card,'p','هذا الجهاز · '+describe(p.left));put(card,'p','السحابة · '+describe(p.right));}
   continue;
  }
  const select=put(card,'select','');select.setAttribute('aria-label',p.label);
  select.add(new Option('اختَر بعد المقارنة',''));
  for(const side of ['local','remote']){
   const name=side==='local'?'الجهاز':'السحابة',row=side==='local'?p.left:p.right;
   put(card,'p',name+' · '+describe(row));
   select.add(new Option(row?'اعتماد نسخة '+name+' فقط':'اعتماد الحذف من '+name,side));
  }
  if(p.choices.includes('both'))select.add(new Option('احتفظ بالاثنين مع تغيير رقم سند الجهاز','both'));
  const details=put(card,'details','');put(details,'summary','عرض الحقول المختلفة');
  for(const key of new Set([...Object.keys(p.left||{}),...Object.keys(p.right||{})])){
   if(stableJson(p.left?.[key])===stableJson(p.right?.[key]))continue;
   const val=x=>/photo|image|attachment/i.test(key)?(x?'صورة أو مرفق':'—'):key==='attachment'?(x?.name||'—'):JSON.stringify(x??'—', (k,v)=>typeof v==='string'&&v.startsWith('data:')?'مرفق':v);
   put(details,'p',key+' • الجهاز '+val(p.left?.[key])+' • السحابة '+val(p.right?.[key]));
  }
  choices.set(p.code,select);
 }
 if(!session.problems.length)return;
 const actions=document.createElement('div');
 actions.className='eng-sync-actions';
 host.prepend(actions);
 const selectAll=put(actions,'button','تحديد الكل · نسخة هذا الجهاز');
 const syncAll=put(actions,'button','مزامنة الكل');
 selectAll.type=syncAll.type='button';
 selectAll.className='btn secondary';
 syncAll.className='btn';
 const status=put(actions,'p','تحديد الكل يعتمد نسخة هذا الجهاز للاختلافات المعروضة. تتم المزامنة بعد فحص الأرصدة والقيود.');
 status.setAttribute('role','status');
 if(session.blocked){
  selectAll.disabled=!choices.size;
  syncAll.disabled=true;
  put(actions,'p','المزامنة متوقفة لأن بعض الاختلافات تخص حركات مترابطة أو مخزوناً يحتاج مراجعة.');
 }
 const individual=put(host,'button','تأكيد الاختيارات والمزامنة');
 individual.disabled=session.blocked;
 individual.type='button';individual.className='btn';
 const fillLocal=()=>{
  for(const select of choices.values())select.value='local';
  status.textContent='تم اختيار نسخة هذا الجهاز لكل اختلاف قابل للاعتماد.';
 };
 selectAll.onclick=fillLocal;
 let submitting=false;
 async function submitReview(bulk){
  const user=currentUser;
  if(submitting||session.blocked||!user||user.id!==workspaceConflict?.userId||session!==workspaceConflict.review||staffContext||window.HA_ADMIN_DEMO||logoutRequested)return;
  if(!navigator.onLine||window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open){status.textContent='تأكد من الإنترنت وأغلق النماذج المفتوحة أولاً.';return;}
  const answers=new Map();
  if(bulk)fillLocal();
  for(const [code,select] of choices){
   if(!select.value){status.textContent='اختَر نسخة لكل اختلاف أولاً.';select.focus();return;}
   answers.set(code,select.value);
  }
  if(!confirm(bulk?'مزامنة كل الاختلافات القابلة للاعتماد باستخدام بيانات هذا الجهاز؟ تُحفظ نسخة احتياطية قبل الرفع.':'تطبيق الاختيارات على الجهاز والسحابة؟ النسخة غير المختارة لن تبقى بالسجل النشط.'))return;
  submitting=true;
  selectAll.disabled=syncAll.disabled=individual.disabled=true;
  try{
   clearTimeout(syncTimer);
   await withSyncDeadline(signal=>pushLocalWorkspace(user,null,{signal,decision:{...session,answers,preserveLedger:bulk}}));
   applySyncedWorkspace(user,session.local);
  }catch(e){status.textContent=e.message;showSyncToast(e.message);}
  finally{submitting=false;selectAll.disabled=syncAll.disabled=individual.disabled=false;}
 }
 syncAll.onclick=()=>submitReview(true);
 individual.onclick=()=>submitReview(false);
}

const engineeringReviewLabels={
 engineeringProjects:'المشاريع',engineeringMaterials:'المواد',engineeringTransactions:'الحركات والسندات',
 engineeringPayees:'المستلمون والموظفون',engineeringRepresentatives:'المندوبون',engineeringMaterialCategories:'تصنيفات المواد',
 engineeringStocktakes:'الجرد',engineeringQuotes:'عروض الأسعار',engineeringWriteoffs:'الشطب',engineeringPartnerData:'الشركاء',
 engineeringDashboardLayout:'ترتيب لوحة المشروع',engineeringDeletedRecords:'المحذوفات',engineeringPaymentDrafts:'مسودات الدفع',
 engineeringPaymentOptions:'خيارات سند الدفع',engineeringQuickDrafts:'مسودات الإضافة'
};
function engineeringReview(local,remote,base){
 const lines=[],seen=new Set();
 const projectNames=new Map();
 for(const source of [remote,local])for(const p of Array.isArray(source?.engineeringProjects)?source.engineeringProjects:[]){
  if(p?.id&&p.name)projectNames.set(String(p.id),p.name);
 }
 const summary=row=>{
  if(!row)return 'غير موجود';
  const v=row.values||row;
  return [v.date,v.number,v.name||v.payee||v.party||v.person,v.amount!=null&&v.amount!==''?'المبلغ '+v.amount:'',v.category||v.purpose]
    .filter(Boolean).map(x=>String(x).slice(0,110)).join(' · ')||'موجود';
 };
 const changed=(left,right,old)=>{
  if(!base)return 'اختلاف بين النسختين';
  const l=stableJson(left)!==stableJson(old),r=stableJson(right)!==stableJson(old);
  return l&&r?'تغيّر بالطرفين':l?'تغيّر بالجهاز':'تغيّر بالسحابة';
 };
 for(const [key,label] of Object.entries(engineeringReviewLabels)){
  const left=local?.[key],right=remote?.[key],old=base?.[key];
  if(stableJson(left)===stableJson(right))continue;
  const map=rows=>new Map((rows||[]).map(row=>[String(row.id),row]));
  if(![left,right,old].every(rows=>rows==null||Array.isArray(rows)&&rows.every(row=>row?.id!=null)&&map(rows).size===rows.length)){
   lines.push(label+' · '+changed(left,right,old));continue;
  }
  const l=map(left),r=map(right),b=map(old),start=lines.length;
  for(const id of new Set([...l.keys(),...r.keys()])){
   const a=l.get(id),c=r.get(id);
   if(stableJson(a)===stableJson(c))continue;
   seen.add(id);
   const value=a?.values||a||c?.values||c;
   const project=projectNames.get(String(value.projectId));
   const title=[label,project,changed(a,c,b.get(id))].filter(Boolean).join(' · ');
   const fields={amount:'المبلغ',name:'الاسم',date:'التاريخ',number:'الرقم',payee:'المستلم',payeeRole:'الصفة',projectId:'المشروع',paymentChannel:'جهة الدفع',memo:'التفاصيل',category:'الغرض',stageId:'المرحلة',payments:'الدفعات',constructionStages:'مراحل البناء',qty:'الكمية',type:'النوع',owner:'صاحب المشروع',values:'تفاصيل المسودة'};
   const diff=a&&c?Object.keys(fields).filter(k=>stableJson(a[k])!==stableJson(c[k])).map(k=>fields[k]):[];
   lines.push(title+'\nهذا الجهاز · '+summary(a)+'\nالسحابة · '+summary(c)+(diff.length?'\nاختلاف في '+diff.join('، '):'')+'\nمعرّف السجل · '+id);
  }
  if(start===lines.length)lines.push(label+' · اختلاف بترتيب القائمة أو تهيئتها');
 }
 return {lines,seen};
}
function showWorkspaceConflict(user,text,ids=[],local={},remote={},base=null){
 const engineering=ids.includes('engineering-workspace');
 const summaryReview=engineering?engineeringReview(local,remote,base):{lines:[],seen:new Set()};
 if(ids.includes('commerce-workspace'))text='اكتشفنا اختلافات بين الجهاز والسحابة. بيانات الجهاز محفوظة. لا تعِد تسجيل الحركة.';
 if(engineering)text='تغيّر دفتر الهندسة بالجهاز والسحابة. التعديلات المحلية محفوظة. قارن النسختين قبل إعادة المزامنة، ولا تكرر تسجيل السند.';
 const labels=new Map();
 for(const product of [...(remote?.products||[]),...(local?.products||[])]){
  if(product?.id!=null&&product.name)labels.set(String(product.id),String(product.name));
 }
 const names=[...new Set(ids)].filter(id=>!summaryReview.seen.has(String(id))).flatMap(id=>{
  if(id==='engineering-workspace')return summaryReview.lines.length?summaryReview.lines:['دفتر الهندسة المعمارية'];
  if(id==='shared-returns-workspace')return 'المرتجعات والحركات المرتبطة بها';
  if(id==='commerce-workspace')return 'راجع الاختلافات أعلاه قبل الاعتماد';
  if(id==='processor-workspace')return 'دفتر المعالجات';
  if(id==='workshop-workspace')return 'دفتر الورشة';
  const key=String(id);
  return labels.get(key)||(key.startsWith('رقم فاتورة مكرّر: ')?key:'سجل '+key);
 });
 const previous=workspaceConflict;
 let review=null;
 if((engineering||ids.includes('commerce-workspace'))&&base){
  const result=mergeWorkspaces(base,local,remote);
  review={base:stableJson(base),local:stableJson(local),remote:stableJson(remote),problems:result.problems,
   blocked:result.conflicts.some(key=>!['engineering-workspace','commerce-workspace'].includes(key))||result.problems.some(p=>!p.choices.length)};
 }
 workspaceConflict={userId:user.id,text,names,review};
 if(review&&ids.includes('commerce-workspace')){
  const i=names.indexOf('راجع الاختلافات أعلاه قبل الاعتماد');
  if(i>=0)names.splice(i,1,...review.problems.filter(p=>ids.includes('engineering-workspace')?p.code&&!String(p.code).startsWith('engineering'):true).map(p=>p.label));
 }
 showWorkspaceMessage();
 if(syncDetails?.open&&(review||previous?.review||previous?.text!==text||JSON.stringify(previous?.names)!==JSON.stringify(names)))renderSyncDetails();
 window.dispatchEvent(new CustomEvent('ha-accounting-sync-conflict',{detail:{text}}));
}
function renderSyncDetails(){
 if(!workspaceConflict||!syncDetails)return;
 renderEngineeringChoices();
 const publishButton=document.getElementById('publishComputerData');
 if(publishButton)publishButton.hidden=!currentUser||!!staffContext||!!window.HA_ADMIN_DEMO||workspaceStorage.getItem(computerPublishDone(currentUser.id))==='1';
 syncDetailsMessage.textContent=workspaceConflict.text;
 syncDetailsList.replaceChildren(...workspaceConflict.names.map(name=>{
  const li=document.createElement('li');
  li.textContent=name;
  return li;
 }));
 syncDetailsList.hidden=!workspaceConflict.names.length;
}
syncDetailsButton?.addEventListener('click',()=>{
 if(!workspaceConflict||workspaceConflict.userId!==currentUser?.id||syncDetails.open)return;
 renderSyncDetails();
 syncDetails.showModal();
});
window.addEventListener('ha-accounting-auth-ready',()=>{
 if(workspaceConflict&&workspaceConflict.userId!==currentUser?.id)clearWorkspaceMessage();
});
const adminMsg=(text,ok=false)=>{adminMessage.textContent=text;adminMessage.classList.toggle('success',ok);};
const hideApp=()=>{clearWorkspaceMessage();document.querySelector('.layout').classList.remove('authenticated');gate.classList.remove('auth-pending');gate.style.display='grid';boot?.remove();};
const showApp=()=>{if(staffContext){boot?.remove();gate.style.display='none';document.querySelector('.layout').classList.add('authenticated');window.HAStaff?.mount(staffContext);return;}window.HAStaff?.unmount();const layout=document.querySelector('.layout'),wasOpen=layout.classList.contains('authenticated');boot?.remove();gate.classList.remove('auth-pending');gate.style.display='none';layout.classList.add('authenticated');document.getElementById('openAdmin').classList.toggle('hidden',!isAdmin||window.HA_ADMIN_DEMO);document.getElementById('adminInterfacePreview')?.classList.toggle('hidden',!isAdmin);window.HA_ACCOUNTING_IS_ADMIN=isAdmin;window.HA_ACCOUNTING_MODULE_TYPE=isAdmin?'full':moduleType;if(!wasOpen||displayedModuleType!==window.HA_ACCOUNTING_MODULE_TYPE){displayedModuleType=window.HA_ACCOUNTING_MODULE_TYPE;window.HA_APPLY_MODULE_ACCESS?.(displayedModuleType,{entry:!wasOpen});}adminDemoControls();updateLinkedAccountsMenu();window.dispatchEvent(new Event('ha-accounting-auth-ready'));};
function adminDemoControls(){
 let button=document.getElementById('adminDemoButton'),reset=document.getElementById('adminDemoReset');const beside=document.getElementById('adminInterfacePreview');if(!beside)return;
 if(!button){button=document.createElement('button');button.id='adminDemoButton';button.type='button';button.className='btn secondary small';beside.insertAdjacentElement('afterend',button);button.onclick=()=>{if(!isAdmin)return;const url=new URL(location.href);if(window.HA_ADMIN_DEMO)url.searchParams.delete('ha_admin_demo');else url.searchParams.set('ha_admin_demo','1');url.searchParams.set('page','dashboard');location.assign(url.href);};}
 button.classList.toggle('hidden',!isAdmin);button.textContent=window.HA_ADMIN_DEMO?'الرجوع لبياناتي الفعلية':'بيانات تجريبية للأدمن';
 if(!reset){reset=document.createElement('button');reset.id='adminDemoReset';reset.type='button';reset.className='btn secondary small';reset.textContent='إعادة البيانات التجريبية';button.insertAdjacentElement('afterend',reset);reset.onclick=()=>{if(isAdmin&&window.HA_ADMIN_DEMO)window.HA_RESET_ADMIN_DEMO?.();};}reset.classList.toggle('hidden',!isAdmin||!window.HA_ADMIN_DEMO);
}
function loginEmail(raw){const id=String(raw||'').trim();return id.includes('@')?id:`${id.toLowerCase()}@ha-accounting.invalid`;}
function readCachedAccess(id){try{return JSON.parse(workspaceStorage.getItem('ha-accounting-access:'+id)||'null');}catch{return null;}}
function isAccessDenied(err){return ['هذا الحساب غير مفعّل للاستخدام. راجع الأدمن.','الاشتراك موقوف حالياً. راجع الأدمن.','انتهت مدة الاشتراك. راجع الأدمن للتجديد.'].includes(String(err?.message||''));}
function setWorkspaceKey(id){const demo=isAdmin&&new URL(location.href).searchParams.get('ha_admin_demo')==='1';window.HA_ADMIN_DEMO=demo;const desired=userKey(id)+(demo?':admin-demo-v1':'');workspaceStorage.setItem('ha-accounting-active-user',id);window.HA_ACCOUNTING_IS_ADMIN=isAdmin;if(window.HA_ACCOUNTING_KEY!==desired){location.reload();return false;}return true;}
function applyCachedAccess(cached){staffContext=cached.staffContext||null;isAdmin=!!cached.isAdmin;moduleType=['restaurant','wholesale','market','engineering','processor','yemen','simple','service','personal','generator','full'].includes(cached.moduleType)?cached.moduleType:'full';}
window.HA_DENY_STAFF_ACCESS=()=>denyCachedAccess(currentUser,new Error('هذا الحساب غير مفعّل للاستخدام. راجع الأدمن.'));
function denyCachedAccess(user,err){if(user?.id){const cached=readCachedAccess(user.id)||{};workspaceStorage.setItem('ha-accounting-access:'+user.id,JSON.stringify({...cached,active:false}));}currentUser=null;isAdmin=false;hideApp();window.HAStaff?.deny();showMessage(err?.message||'تم إيقاف الوصول لهذا الحساب.');}
function startOfflineFromCache(){
 if(logoutRequested)return false;
 const id=workspaceStorage.getItem('ha-accounting-active-user'),cached=id&&readCachedAccess(id);let local=null;try{local=id&&JSON.parse(workspaceStorage.getItem(userKey(id)+(window.HA_ADMIN_DEMO?':admin-demo-v1':''))||'null');}catch{}
 const linked=linkedAccounts();
 if(linked&&(navigator.onLine||linked[authSlot].id!==id))return false;
 if(!id||!cached?.active||!local||typeof local!=='object'||Array.isArray(local))return false;
 currentUser={id};applyCachedAccess(cached);needsReconnect=true;
 if(!setWorkspaceKey(id))return true;
 showApp();if(local.company?.name)document.getElementById('companyShort').textContent=local.company.name;
 return true;
}
function applySyncedWorkspace(user,before){
 if(window.HA_ADMIN_DEMO)return;
 if(logoutRequested||currentUser?.id!==user.id)return;
 if(window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open){setTimeout(()=>applySyncedWorkspace(user,before),500);return;}
 if(workspaceStorage.getItem(pendingKey(user.id))==='1')return;
 let latest=null;try{latest=JSON.parse(workspaceStorage.getItem(userKey(user.id))||'null');}catch{}
 if(latest&&stableJson(latest)!==before)window.HA_APPLY_REMOTE_WORKSPACE?.(latest);
}
const linkKey='ha-accounting-linked-owners-v1';
const linkedTypes={processor:'المعالجات',engineering:'الهندسة المعمارية'};
const validType=value=>Object.hasOwn(linkedTypes,value);
function linkedAccounts(){
 try{
  const item=JSON.parse(workspaceStorage.getItem(linkKey)||'null');
  if(!item||!['primary','secondary'].includes(item.active))return null;
  const {primary,secondary}=item;
  if(!primary?.id||!secondary?.id||primary.id===secondary.id||!validType(primary.type)||!validType(secondary.type)||primary.type===secondary.type)return null;
  return item;
 }catch{return null;}
}
const authSlot=linkedAccounts()?.active||'primary';
const accountSwitcher=document.getElementById('haLinkedAccountSwitcher');
const linkDialog=document.getElementById('haLinkedAccountDialog');
const linkForm=document.getElementById('haLinkedAccountForm');
const authStorageKey=slot=>{
 const primary=cfg.auth?.storageKey||'sb-'+new URL(cfg.url).hostname.split('.')[0]+'-auth-token';
 return slot==='secondary'?primary+':linked-owner':primary;
};
const makeAuthClient=(slot,{transient=false}={})=>window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{
 storageKey:transient?authStorageKey('secondary')+':verification':authStorageKey(slot),persistSession:!transient,
 autoRefreshToken:!transient&&slot===authSlot,detectSessionInUrl:!transient&&slot===authSlot
}});
const otherSlot=()=>authSlot==='primary'?'secondary':'primary';
let linking=false;
function allowLinkControls(){
 return !!currentUser&&validType(moduleType)&&!isAdmin&&!staffContext&&!window.HA_ADMIN_DEMO;
}
function allowDemoLinkControls(){
 const preview=window.HA_APP_MODULE_TYPE;
 return !!currentUser&&isAdmin&&!staffContext&&window.HA_ADMIN_DEMO_BRIDGE?.allowed()===true&&
  (preview==='full'||validType(preview));
}
function nextDemoAccountType(){
 return window.HA_APP_MODULE_TYPE==='processor'?'engineering':'processor';
}
function linkSafeToNavigate(){
 return !(window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open);
}
function updateLinkedAccountsMenu(){
 if(!accountSwitcher)return;
 const demo=allowDemoLinkControls();
 accountSwitcher.hidden=!demo&&!allowLinkControls();
 if(accountSwitcher.hidden)return;
 const label=accountSwitcher.querySelector('[data-linked-current]');
 const button=accountSwitcher.querySelector('[data-linked-toggle]');
 if(demo){
  const preview=window.HA_APP_MODULE_TYPE;
  label.textContent=validType(preview)?linkedTypes[preview]+' · تجريبي':'تبديل الحسابات · تجريبي';
  button.textContent=(validType(preview)?'التبديل إلى ':'فتح ')+linkedTypes[nextDemoAccountType()];
  return;
 }
 const links=linkedAccounts();
 label.textContent=linkedTypes[moduleType];
 const target=links?.[otherSlot()];
 button.textContent=links?.[authSlot]?.id===currentUser.id&&target?'التبديل إلى '+linkedTypes[target.type]:'ربط حساب '+linkedTypes[moduleType==='processor'?'engineering':'processor'];
}
async function checkLinkedOwner(candidate,wantedType){
 const {data,error}=await candidate.auth.getUser();
 if(error||!data?.user)throw Error('جلسة الحساب تحتاج تسجيل الدخول من جديد.');
 const {data:sub,error:subError}=await candidate.from('subscriptions').select('active,expires_at,module_type').eq('user_id',data.user.id).maybeSingle();
 if(subError)throw Error('تعذر التحقق من حساب القسم الثاني.');
 if(!sub?.active||sub.expires_at&&Date.parse(sub.expires_at)<=Date.now()||sub.module_type!==wantedType)
  throw Error('الحساب المطلوب لازم يكون حساب صاحب اشتراك فعّال بقسم '+linkedTypes[wantedType]+'.');
 return {id:data.user.id,type:wantedType};
}
function showLinkError(message){
 const output=linkForm.querySelector('[data-linked-error]');
 output.textContent=message;
 output.hidden=!message;
}
function clearRememberedSessions(){
 for(const slot of ['primary','secondary']){
  try{workspaceStorage.removeItem(authStorageKey(slot));workspaceStorage.removeItem(authStorageKey(slot)+'-code-verifier');workspaceStorage.removeItem(authStorageKey(slot)+'-user');}catch{}
 }
 workspaceStorage.removeItem('ha-accounting-active-user');
 workspaceStorage.removeItem(linkKey);
}
async function signOutHere(){
 logoutRequested=true;currentUser=null;clearWorkspaceMessage();clearTimeout(syncTimer);clearInterval(workspacePollTimer);refreshWorkspaceOnResume=null;
 const slots=linkedAccounts()?['primary','secondary']:[authSlot];
 try{
  if(client)await Promise.race([
   Promise.allSettled(slots.map(slot=>(slot===authSlot?client:makeAuthClient(slot)).auth.signOut({scope:'local'}))),
   new Promise(resolve=>setTimeout(resolve,1200))
  ]);
 }finally{clearRememberedSessions();location.reload();}
}
async function switchLinkedAccount(links){
 if(linking||!linkSafeToNavigate()){showSyncToast('احفظ النموذج المفتوح أو أغلقه قبل تبديل الحساب.');return;}
 if(!navigator.onLine){showSyncToast('تبديل الحساب يحتاج اتصال بالإنترنت.');return;}
 const id=currentUser.id,slot=otherSlot(),target=links[slot];
 const button=accountSwitcher.querySelector('[data-linked-toggle]');
 linking=true;button.disabled=true;
 try{
  const candidate=makeAuthClient(slot);
  const verified=await checkLinkedOwner(candidate,target.type);
  if(verified.id!==target.id||logoutRequested||currentUser?.id!==id||!linkSafeToNavigate()||
   stableJson(linkedAccounts())!==stableJson(links))throw Error('تغيّر الحساب أو النموذج المفتوح. جرّب التبديل مرة ثانية.');
  const url=new URL(location.href);
  url.searchParams.set('page',target.type==='processor'?'processor-dashboard':'engineering');
  url.searchParams.delete('ha_admin_demo');
  logoutRequested=true;clearTimeout(syncTimer);clearInterval(workspacePollTimer);
  workspaceStorage.setItem('ha-accounting-active-user',target.id);
  workspaceStorage.setItem(linkKey,JSON.stringify({...links,active:slot}));
  location.assign(url.href);
 }catch(error){showSyncToast(error.message||'تعذر تبديل الحساب.');}
 finally{linking=false;button.disabled=false;}
}
window.addEventListener('ha-accounting-preview-changed',updateLinkedAccountsMenu);
accountSwitcher?.querySelector('[data-linked-toggle]').addEventListener('click',()=>{
 if(allowDemoLinkControls()){
  if(!linkSafeToNavigate()){showSyncToast('احفظ النموذج التجريبي أو أغلقه قبل التبديل.');return;}
  window.HA_PREVIEW_LINKED_DEMO?.(nextDemoAccountType());
  return;
 }
 if(!allowLinkControls())return;
 const links=linkedAccounts();
 if(links?.[authSlot]?.id===currentUser.id){void switchLinkedAccount(links);return;}
 if(!linkSafeToNavigate()){showSyncToast('احفظ النموذج المفتوح أو أغلقه قبل ربط الحساب.');return;}
 if(!navigator.onLine){showSyncToast('ربط الحساب يحتاج اتصال بالإنترنت.');return;}
 linkForm.reset();showLinkError('');
 linkForm.querySelector('[data-linked-target]').textContent=linkedTypes[moduleType==='processor'?'engineering':'processor'];
 linkDialog.showModal();
});
linkDialog?.addEventListener('close',()=>{linkForm.elements.password.value='';});
linkForm?.addEventListener('submit',async event=>{
 event.preventDefault();
 if(linking||!allowLinkControls()||authSlot!=='primary'||linkedAccounts())return;
 const original={id:currentUser.id,type:moduleType};
 const targetType=moduleType==='processor'?'engineering':'processor';
 const button=linkForm.querySelector('[type=submit]');
 const candidate=makeAuthClient('secondary',{transient:true});
 linking=true;button.disabled=true;showLinkError('');
 let saveFailed=false;
 try{
  const {data,error}=await candidate.auth.signInWithPassword({email:loginEmail(linkForm.elements.login.value),password:linkForm.elements.password.value});
  linkForm.elements.password.value='';
  if(error||!data?.session)throw Error('اسم المستخدم أو كلمة المرور للحساب الثاني غير صحيحة.');
  const target=await checkLinkedOwner(candidate,targetType);
  if(target.id===original.id||logoutRequested||currentUser?.id!==original.id||linkedAccounts()||!linkDialog.open)throw Error('تغيّر الحساب المفتوح. افتح الربط مرة ثانية.');
  const session=await makeAuthClient('secondary').auth.setSession({access_token:data.session.access_token,refresh_token:data.session.refresh_token});
  saveFailed=!linkedAccounts();
  if(session.error||session.data?.user?.id!==target.id||logoutRequested||currentUser?.id!==original.id||linkedAccounts()||!linkDialog.open)
   throw Error('تعذر حفظ جلسة الحساب الثاني.');
  workspaceStorage.setItem(linkKey,JSON.stringify({active:'primary',primary:original,secondary:target}));
  saveFailed=false;
  linkDialog.close();
  updateLinkedAccountsMenu();
 }catch(error){
  if(saveFailed)workspaceStorage.removeItem(authStorageKey('secondary'));
  showLinkError(error.message||'تعذر ربط الحساب.');
 }finally{linkForm.elements.password.value='';linking=false;button.disabled=false;}
});
document.getElementById('haForgetLinkedAccounts')?.addEventListener('click',signOutHere);
window.addEventListener('storage',event=>{
 if(event.key!==linkKey||logoutRequested)return;
 const current=linkedAccounts();
 let previous;try{previous=JSON.parse(event.oldValue||'null');}catch{}
 if(previous&&!current||previous?.active&&previous.active!==current?.active&&linkSafeToNavigate()){
  logoutRequested=true;currentUser=null;clearTimeout(syncTimer);clearInterval(workspacePollTimer);hideApp();location.reload();
 }else updateLinkedAccountsMenu();
});
document.getElementById('logoutButton').addEventListener('click',signOutHere);
window.addEventListener('offline',()=>{needsReconnect=true;});
function queueWorkspaceUpload(user,delay=900){
 clearTimeout(syncTimer);
 syncTimer=setTimeout(async()=>{
  if(logoutRequested||currentUser?.id!==user.id||!navigator.onLine||!client)return;
  if(workspaceStorage.getItem(pendingKey(user.id))!=='1')return;
  try{
   const data=JSON.parse(workspaceStorage.getItem(userKey(user.id))||'null');
   if(!data)return;
   const before=stableJson(data);
   await pushLocalWorkspace(user,data);
   applySyncedWorkspace(user,before);
  }catch(error){
   needsReconnect=true;
   console.error('HA cloud sync requires review',error);
   showWorkspaceMessage(error?.message||'المزامنة تنتظر مراجعة تعارض البيانات.');
  }
 },delay);
}
window.addEventListener('ha-accounting-save',()=>{
 if(!currentUser||staffContext||window.HA_ADMIN_DEMO)return;
 const user=currentUser;
 workspaceStorage.setItem(pendingKey(user.id),'1');
 if(navigator.onLine)queueWorkspaceUpload(user,moduleType==='market'?0:900);
});
if(!window.supabase?.createClient||!cfg.url||!cfg.publishableKey){
 if(startOfflineFromCache())return;
 hideApp();showMessage('لأول دخول أو مزامنة الحساب، اتصل بالإنترنت.');return;
}
client=makeAuthClient(authSlot);
document.getElementById('haForgetLinkedAccounts').hidden=!linkedAccounts();
window.HA_AUTH_CLIENT=client;
const manualSyncButton=document.getElementById('manualSyncButton');
let syncToastTimer=0;
function showSyncToast(text,ok=false){let toast=document.getElementById('manualSyncToast');if(!toast){toast=document.createElement('div');toast.id='manualSyncToast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');toast.style.cssText='position:fixed;z-index:2000;right:50%;bottom:22px;transform:translateX(50%);max-width:calc(100vw - 24px);padding:12px 16px;border-radius:12px;background:#173f5f;color:#fff;box-shadow:0 8px 28px #102a4340;font:600 13px Tahoma,Arial,sans-serif;text-align:center;';document.body.appendChild(toast);}const activeModal=document.getElementById('modal'),host=activeModal?.open?document.getElementById('modalBody'):document.body;if(toast.parentNode!==host)host.appendChild(toast);toast.style.position=activeModal?.open?'relative':'fixed';toast.style.transform=activeModal?.open?'none':'translateX(50%)';toast.style.right=activeModal?.open?'auto':'50%';toast.style.bottom=activeModal?.open?'auto':'22px';toast.style.background=ok?'#087c69':'#173f5f';toast.textContent=text;toast.hidden=false;clearTimeout(syncToastTimer);syncToastTimer=setTimeout(()=>{toast.hidden=true;},4500);}
function syncQuery(query,signal){return signal?query.abortSignal(signal):query;}
async function withSyncDeadline(task,ms=20000){const controller=new AbortController();let timer;try{return await Promise.race([task(controller.signal),new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(new Error('انتهت مهلة التحديث؛ بياناتك محفوظة. حاول مجدداً عند استقرار الاتصال.'));},ms);})]);}finally{clearTimeout(timer);}}
async function performManualSync(user,signal,allowReadOnlyModal=false){
 if(staffContext){await window.HAStaff.refresh();return;}
 const {data,error}=await client.auth.getSession();if(signal.aborted)throw new Error('تم إيقاف محاولة التحديث.');if(error)throw error;
 if(!data?.session||data.session.user.id!==user.id)throw new Error('تعذر تجديد الاتصال بالحساب. بقيت بياناتك محفوظة؛ حاول مجدداً عند استقرار الاتصال.');
 const before=workspaceStorage.getItem(userKey(user.id));await prepareWorkspace(user,{signal});if(signal.aborted||logoutRequested||currentUser?.id!==user.id)return;
 if(allowReadOnlyModal&&document.getElementById('modal')?.open&&!document.getElementById('modalBody').querySelector('form')){const latest=JSON.parse(workspaceStorage.getItem(userKey(user.id))||'null');if(latest)window.HA_APPLY_REMOTE_WORKSPACE?.(latest);}else applySyncedWorkspace(user,(()=>{try{return stableJson(JSON.parse(before||'null'));}catch{return 'null';}})());
}
async function manualRefreshAccounting({allowReadOnlyModal=false}={}){
 if(window.HA_ADMIN_DEMO){showSyncToast('مساحة تجريبية محلية؛ لا تُزامن مع بيانات الحساب.',true);return true;}
 if(manualSyncButton.disabled)return;
 if(window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open&&(!allowReadOnlyModal||document.getElementById('modalBody').querySelector('form'))){showSyncToast('احفظ الفاتورة أو أغلقها قبل تحديث البيانات.');return;}
 if(!navigator.onLine){showSyncToast('ماكو إنترنت حالياً. بياناتك محفوظة بهذا الجهاز وتنتظر المزامنة.');return;}
 if(!client||!currentUser){showSyncToast('تعذر تحديد جلسة الحساب. حدّث الصفحة عند توفر الاتصال.');return;}
 const user=currentUser;manualSyncButton.disabled=true;const oldText=manualSyncButton.textContent;manualSyncButton.textContent='جارٍ التحديث…';
 try{clearTimeout(syncTimer);await withSyncDeadline(signal=>performManualSync(user,signal,allowReadOnlyModal));needsReconnect=workspaceStorage.getItem(pendingKey(user.id))==='1';
 if(needsReconnect){
  showSyncToast('توجد تعديلات على هذا الجهاز بانتظار اكتمال الرفع.');
  return false;
 }
 showWorkspaceMessage('',true);showSyncToast('تم تحديث البيانات ومزامنة التعديلات.',true);return true;}
 catch(error){needsReconnect=true;console.error('HA manual sync failed',error);showWorkspaceMessage(error?.name==='QuotaExceededError'?'تجاوز دفتر المحاسبة حد تخزين الموقع على هذا الجهاز. التعديلات المعلّقة تبقى محلية.':error?.message||'تعذّر التحديث؛ بياناتك محفوظة.');if(workspaceConflict?.userId!==user.id)showSyncToast('تعذّر تحديث البيانات. راجع حالة المزامنة بالأعلى.');return false;}
 finally{manualSyncButton.disabled=false;manualSyncButton.textContent=oldText;}
}
window.HA_MANUAL_REFRESH=manualRefreshAccounting;manualSyncButton?.addEventListener('click',manualRefreshAccounting);
const adoptComputerButton=document.getElementById('adoptComputerData');
function updateAdoptComputerButton(){
 if(!adoptComputerButton)return;
 adoptComputerButton.hidden=!currentUser||!!staffContext||!!window.HA_ADMIN_DEMO;
}
window.addEventListener('ha-accounting-auth-ready',updateAdoptComputerButton);

async function adoptComputerData(){
 const user=currentUser;
 if(!user||!client||staffContext||window.HA_ADMIN_DEMO||logoutRequested||adoptingCloud)return;
 if(!navigator.onLine){showSyncToast('اتصل بالإنترنت حتى تنزّل آخر نسخة من السحابة.');return;}
 if(window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open){
  showSyncToast('احفظ أو أغلق النماذج المفتوحة أولاً.');return;
 }
 if(manualSyncButton.disabled||workspaceWrites.has(user.id)||reconnectRunning){
  showSyncToast('تجري مزامنة حالياً. انتظر اكتمالها وحاول مجدداً.');return;
 }
 adoptingCloud=true;
 adoptComputerButton.disabled=manualSyncButton.disabled=true;
 let applied=false;
 try{
  await withSyncDeadline(async signal=>{
   const key=userKey(user.id),base=baseKey(user.id),revision=revisionKey(user.id),pending=pendingKey(user.id);
   const original=new Map([key,base,revision,pending].map(name=>[name,workspaceStorage.getItem(name)]));
   const verifyDevice=()=>{
    if(signal.aborted||logoutRequested||currentUser?.id!==user.id||staffContext||window.HA_ADMIN_DEMO)
     throw Error('تغيّر الحساب أو انتهت محاولة التنزيل.');
    if(window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open||
       [...original].some(([name,value])=>workspaceStorage.getItem(name)!==value))
     throw Error('تغيّرت بيانات الموبايل أثناء التنزيل. أغلق النماذج وحاول مجدداً.');
   };
   const {data:auth,error:authError}=await client.auth.getSession();
   if(authError||auth?.session?.user?.id!==user.id)throw Error('تعذّر التحقق من الحساب.');
   const {data:row,error}=await syncQuery(client.from('accounting_workspaces').select('data,updated_at').eq('user_id',user.id).maybeSingle(),signal);
   verifyDevice();
   if(error||!row?.data||!Array.isArray(row.data.accounts)||!Number.isFinite(Date.parse(row.updated_at)))
    throw Error('تعذّر العثور على نسخة صالحة بالسحابة لهذا الحساب.');
   const published=new Date(row.updated_at).toLocaleString('ar-IQ',{timeZone:'Asia/Baghdad'});
   const message='آخر حفظ بالسحابة بتوقيت بغداد · '+published+'\nتأكد أن الحاسبة أكملت «تحديث البيانات». راح تُستبدل بيانات الموبايل بالنسخة السحابية، وتنحفظ نسخة احتياطية من بياناته الحالية. هل تريد المتابعة؟';
   if(!confirm(message))return;
   verifyDevice();
   const snapshot={savedAt:new Date().toISOString(),kind:'before-cloud-adoption',local:JSON.parse(original.get(key)||'null'),remote:row.data,revision:row.updated_at};
   try{await engineeringSnapshot(user.id,snapshot);}
   catch{throw Error('تعذّر حفظ النسخة الاحتياطية للموبايل. بقيت بيانات الجهاز محفوظة.');}
   const {data:latest,error:checkError}=await syncQuery(client.from('accounting_workspaces').select('updated_at').eq('user_id',user.id).maybeSingle(),signal);
   verifyDevice();
   if(checkError||latest?.updated_at!==row.updated_at)throw Error('تغيّرت نسخة السحابة. افتح «اعتماد بيانات الحاسبة» مرة ثانية.');
   const serialized=JSON.stringify(row.data);
   const written=[];
   const store=(name,value)=>{
    if(value===null)workspaceStorage.removeItem(name);
    else workspaceStorage.setItem(name,value);
    written.push(name);
   };
   try{
    store(key,serialized);
    store(base,serialized);
    store(revision,row.updated_at);
    store(pending,null);
   }catch(error){
    for(const name of written.reverse()){
     if(original.get(name)===null)workspaceStorage.removeItem(name);
     else workspaceStorage.setItem(name,original.get(name));
    }
    throw Error('تعذّر حفظ نسخة السحابة على الموبايل. تأكد من مساحة التخزين.');
   }
   clearTimeout(syncTimer);
   needsReconnect=false;
   clearWorkspaceMessage();
   applied=true;
  });
  if(applied)location.reload();
 }catch(error){showSyncToast(error.message||'تعذّر اعتماد بيانات الحاسبة.');}
 finally{
  if(!applied){
   adoptingCloud=false;
   adoptComputerButton.disabled=manualSyncButton.disabled=false;
  }
 }
}
adoptComputerButton?.addEventListener('click',adoptComputerData);
const publishComputerButton=document.getElementById('publishComputerData');
const computerPublishDone=id=>'ha-accounting-one-time-publish-v197:'+id;
publishComputerButton?.addEventListener('click',publishComputerData);

async function publishComputerData(){
 const user=currentUser;
 if(!user||!client||workspaceConflict?.userId!==user.id||staffContext||window.HA_ADMIN_DEMO||logoutRequested||adoptingCloud)return;
 if(workspaceStorage.getItem(computerPublishDone(user.id))==='1')return;
 if(!navigator.onLine){showSyncToast('اتصل بالإنترنت حتى ترفع نسخة الحاسبة.');return;}
 if(window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open){
  showSyncToast('احفظ أو أغلق النماذج المفتوحة أولاً.');return;
 }
 if(manualSyncButton.disabled||workspaceWrites.has(user.id)||reconnectRunning){
  showSyncToast('جاري تحديث البيانات. انتظر اكتماله وحاول مجدداً.');return;
 }
 adoptingCloud=true;
 publishComputerButton.disabled=manualSyncButton.disabled=true;
 let published=false;
 try{
  await withSyncDeadline(async signal=>{
   const key=userKey(user.id);
   const original=workspaceStorage.getItem(key);
   const local=JSON.parse(original||'null');
   if(!Array.isArray(local?.accounts)||!local.accounts.length||local.adminDemoSandbox)
    throw Error('تعذّر قراءة دفتر الحاسبة لهذا الحساب.');
   const verifyComputer=()=>{
    if(signal.aborted||logoutRequested||currentUser?.id!==user.id||staffContext||window.HA_ADMIN_DEMO)
     throw Error('تغيّر الحساب أو انتهت محاولة الرفع.');
    if(window.HA_WORKSPACE_FORMS?.hasOpen()||document.getElementById('modal')?.open||
       workspaceStorage.getItem(key)!==original)
     throw Error('تغيّرت بيانات الحاسبة أثناء المراجعة. افتح الاعتماد مجدداً.');
   };
   const {data:auth,error:authError}=await client.auth.getSession();
   if(authError||auth?.session?.user?.id!==user.id)throw Error('تعذّر التحقق من الحساب.');
   const {data:row,error}=await syncQuery(client.from('accounting_workspaces').select('data,updated_at').eq('user_id',user.id).maybeSingle(),signal);
   verifyComputer();
   if(error||!row?.data||!Number.isFinite(Date.parse(row.updated_at)))throw Error('تعذّر التحقق من النسخة السحابية الحالية.');
   const numberOf=(data,key)=>Array.isArray(data?.[key])?data[key].length:0;
   const group=(label,computer,cloud)=>label+' · الحاسبة '+computer+' · السحابة '+cloud;
   const summary=[
    group('الفواتير',numberOf(local,'documents'),numberOf(row.data,'documents')),
    group('القيود',numberOf(local,'entries'),numberOf(row.data,'entries')),
    group('الأصناف',numberOf(local,'products'),numberOf(row.data,'products'))
   ].join('\n');
   const cloudTime=new Date(row.updated_at).toLocaleString('ar-IQ',{timeZone:'Asia/Baghdad'});
   if(!confirm('اعتماد دفتر الحاسبة كاملاً بالسحابة لهذا الحساب؟\n'+summary+'\nآخر حفظ بالسحابة · '+cloudTime+'\nالحركات الموجودة بالسحابة فقط راح تبقى في النسخة الاحتياطية على الحاسبة. راجعها قبل المتابعة.'))return;
   verifyComputer();
   const backup={kind:'before-computer-publish',savedAt:new Date().toISOString(),local,remote:row.data,revision:row.updated_at};
   try{await engineeringSnapshot(user.id,backup);}
   catch{throw Error('تعذّر حفظ النسخة الاحتياطية. بقيت بيانات السحابة محفوظة.');}
   verifyComputer();
   const revision=new Date(Math.max(Date.now(),Date.parse(row.updated_at)+1)).toISOString();
   const {data:written,error:writeError}=await syncQuery(client.from('accounting_workspaces')
    .update({data:local,updated_at:revision}).eq('user_id',user.id).eq('updated_at',row.updated_at).select('updated_at').maybeSingle(),signal);
   if(writeError||!written?.updated_at)throw Error('تعذّر تأكيد الرفع. حدّث البيانات حتى تتأكد من آخر نسخة بالسحابة.');
   if(currentUser?.id!==user.id||logoutRequested)return;
   const changedSinceUpload=workspaceStorage.getItem(key)!==original;
   workspaceStorage.setItem(computerPublishDone(user.id),'1');
   publishComputerButton.hidden=true;
   workspaceStorage.setItem(baseKey(user.id),original);
   workspaceStorage.setItem(revisionKey(user.id),written.updated_at);
   clearTimeout(syncTimer);
   if(changedSinceUpload){
    workspaceStorage.setItem(pendingKey(user.id),'1');
    needsReconnect=true;
    showSyncToast('تم رفع نسخة الحاسبة. توجد تغييرات أحدث على هذا الجهاز بانتظار الرفع.');
    return;
   }
   workspaceStorage.removeItem(pendingKey(user.id));
   needsReconnect=false;
   showWorkspaceMessage('',true);
   window.dispatchEvent(new Event('ha-accounting-synced'));
   showSyncToast('تم اعتماد نسخة الحاسبة بالسحابة. افتح «اعتماد بيانات الحاسبة» بالموبايل.',true);
   published=true;
  });
 }catch(error){showSyncToast(error.message||'تعذّر اعتماد نسخة الحاسبة.');}
 finally{
  adoptingCloud=false;
  publishComputerButton.disabled=manualSyncButton.disabled=false;
  if(!published&&currentUser?.id===user.id&&workspaceStorage.getItem(pendingKey(user.id))==='1'&&!workspaceConflict)queueWorkspaceUpload(user);
 }
}


async function checkAccess(user){
 staffContext=null;
 const adminResult=await client.from('super_admins').select('user_id').eq('user_id',user.id).maybeSingle();
 if(adminResult.error)throw new Error('تعذر التحقق من صلاحيات الحساب. تأكد من تشغيل ملفات SQL في Supabase.');
 if(adminResult.data){isAdmin=true;moduleType='full';return;}
 const subResult=await client.from('subscriptions').select('active,expires_at,module_type').eq('user_id',user.id).maybeSingle();
 if(subResult.error)throw new Error('تعذر التحقق من الاشتراك.');
 const sub=subResult.data;
 if(!sub){const result=await client.functions.invoke('accounting-staff',{body:{action:'context'}});let detail=result.data;if(result.error){try{detail=await result.error.context?.json();}catch{}}if(detail?.error==='staff_access_denied')throw new Error('هذا الحساب غير مفعّل للاستخدام. راجع الأدمن.');if(result.error)throw new Error('تعذر الاتصال للتحقق من حساب الموظف. تبقى النسخة المحلية متاحة للحساب المسجل سابقاً.');if(detail?.role!=='staff')throw new Error('هذا الحساب غير مفعّل للاستخدام. راجع الأدمن.');staffContext={...detail,userId:user.id};isAdmin=false;moduleType=staffContext.moduleType;return;}
 if(!sub.active)throw new Error('الاشتراك موقوف حالياً. راجع الأدمن.');
 if(sub.expires_at&&new Date(sub.expires_at).getTime()<Date.now())throw new Error('انتهت مدة الاشتراك. راجع الأدمن للتجديد.');
 isAdmin=false;moduleType=['restaurant','wholesale','market','engineering','processor','yemen','simple','service','personal','generator','full'].includes(sub.module_type)?sub.module_type:'full';
}
function rememberAccess(user){const label=window.HA_ACCOUNTING_AUDIT_ACTOR(user).label;if(label)workspaceStorage.setItem('ha-accounting-audit-label:'+user.id,label);workspaceStorage.setItem('ha-accounting-access:'+user.id,JSON.stringify({isAdmin,staffContext,moduleType:isAdmin?'full':moduleType,active:true,checkedAt:Date.now()}));}
function hasTransactions(data){return ['invoiceTrash','entries','documents','contacts','products','stockMovements','employees','payroll','personalAppointments'].some(k=>Array.isArray(data?.[k])&&data[k].length>0)||['products','contacts','docs','returns'].some(k=>Array.isArray(data?.processorData?.[k])&&data.processorData[k].length>0)||['partners','transactions','plans','distributions'].some(k=>Array.isArray(data?.processorData?.partnership?.[k])&&data.processorData.partnership[k].length>0)||['engineeringTransactions','engineeringMaterials','engineeringProjects','engineeringQuotes','engineeringWriteoffs','engineeringPaymentDrafts','engineeringQuickDrafts'].some(k=>Array.isArray(data?.[k])&&data[k].length>0)||!!data?.engineeringPartnerData?.book?.partners?.length||Object.values(data?.generalPartnerBooks||{}).some(book=>book.partners?.length);}
function stableJson(value){return JSON.stringify(value??null,(key,item)=>item&&typeof item==='object'&&!Array.isArray(item)?Object.keys(item).sort().reduce((sorted,name)=>{sorted[name]=item[name];return sorted;},{}):item); }
function stockTouched(base,next){const before=new Map((base?.stockMovements||[]).map(x=>[x.id,stableJson(x)])),after=new Map((next?.stockMovements||[]).map(x=>[x.id,stableJson(x)])),products=new Set();for(const m of [...(base?.stockMovements||[]),...(next?.stockMovements||[])])if(before.get(m.id)!==after.get(m.id)&&m.productId)products.add(String(m.productId));const bp=new Map((base?.products||[]).map(x=>[x.id,stableJson(x)])),ap=new Map((next?.products||[]).map(x=>[x.id,stableJson(x)]));for(const p of [...(base?.products||[]),...(next?.products||[])])if(bp.get(p.id)!==ap.get(p.id))products.add(String(p.id));return products;}
function stockChanges(base,next){
 const byProduct=new Map();
 for(const key of ['stockMovements','products']){
  const before=new Map((base?.[key]||[]).map(row=>[row.id,row]));
  const after=new Map((next?.[key]||[]).map(row=>[row.id,row]));
  for(const id of new Set([...before.keys(),...after.keys()])){
   const oldRow=before.get(id),newRow=after.get(id);
   const nextSignature=stableJson(newRow);
   if(stableJson(oldRow)===nextSignature)continue;
   for(const productId of new Set(key==='products'?[id]:[oldRow?.productId,newRow?.productId])){
    if(!productId)continue;
    const changes=byProduct.get(String(productId))||[];
    changes.push([key,id,nextSignature]);
    byProduct.set(String(productId),changes);
   }
  }
 }
 return new Map([...byProduct].map(([id,changes])=>[id,stableJson(changes.sort((a,b)=>String(a[0]+a[1]).localeCompare(b[0]+b[1])))]));
}
window.HA_ACCOUNTING_AUDIT_ACTOR=(user=currentUser)=>{
 const meta=user?.user_metadata||{};
 return {label:String(staffContext?.displayName||staffContext?.name||meta.display_name||meta.full_name||meta.username||
  user?.email?.replace(/@ha-accounting\.invalid$/,'')||workspaceStorage.getItem('ha-accounting-audit-label:'+user?.id)||'').slice(0,120)};
};
function mergeAuditHistory(...sources){
 const rows=new Map();
 for(const source of sources)for(const row of Array.isArray(source)?source:[])if(row?.id)rows.set(row.id,row);
 return [...rows.values()].sort((a,b)=>a.at-b.at||String(a.id).localeCompare(String(b.id))).slice(-500);
}
function mergeEngineering(base,local,remote,merged,conflicts,answers){
 const problems=[],eq=(a,b)=>stableJson(a)===stableJson(b);
 const tx='engineeringTransactions',keys=Object.keys(engineeringReviewLabels);
 const rows=x=>Array.isArray(x)?x:[];
 const index=x=>new Map(rows(x).map(v=>[String(v?.id),v]));
 const valid=x=>x==null||Array.isArray(x)&&x.every(v=>v?.id)&&index(x).size===x.length;
 const changed=x=>keys.some(k=>!eq(base[k],x[k]));
 const both=changed(local)&&changed(remote);
 if(!changed(local)&&!changed(remote))return problems;
 const issue=(code,label,left,right,choices=[],info='')=>{
  conflicts.add('engineering-workspace');
  problems.push({code,label,left,right,choices,info});
 };
 const standalone=v=>!v||(['expense','receipt'].includes(v.type)&&!v.purchaseInvoiceId&&!v.purchaseAllocations?.length&&!v.invoiceId&&!v.sharedReturnId&&!v.ownerInstallmentId&&!v.freightId&&!v.transferId&&!v.stockMovementId&&!v.agreementId);
 const linked=id=>[base,local,remote].some(x=>rows(x.sharedReturnsRecords).some(r=>r?.sourceId===id||r?.id===id));
 const selected=(code,label,l,r,choices,info)=>{
  const pick=answers?.get(code);
  if(!choices.includes(pick)){issue(code,label,l,r,choices,info);return l;}
  return pick==='local'?l:r;
 };
 const changedStock=x=>['engineeringMaterials','engineeringStocktakes','engineeringWriteoffs'].some(k=>!eq(base[k]||[],x[k]||[]));
 const delta=x=>{
  const b=index(base[tx]),y=index(x[tx]);
  return [...new Set([...b.keys(),...y.keys()])].filter(id=>!eq(b.get(id),y.get(id))).flatMap(id=>[b.get(id),y.get(id)]).filter(Boolean);
 };
 const dl=delta(local),dr=delta(remote);
 if(both&&changedStock(local)&&changedStock(remote)&&(!eq(local.engineeringMaterials,remote.engineeringMaterials)||!eq(local[tx],remote[tx])))
  issue('stock','حركات المخزون مترابطة. راجع الجرد والفواتير قبل الدمج.');
 for(const key of keys){
  const b=base[key],l=local[key],r=remote[key];
  const title=engineeringReviewLabels[key];
  if(eq(l,r)||eq(b,l)||eq(b,r)){
   const value=eq(b,l)?r:l;
   if(value===undefined)delete merged[key];else merged[key]=value;
   continue;
  }
  if(key==='engineeringPaymentOptions'&&[b,l,r].every(x=>!x||typeof x==='object'&&!Array.isArray(x))){
   const result={};
   for(const k of new Set([...Object.keys(b||{}),...Object.keys(l||{}),...Object.keys(r||{})])){
    const a=b?.[k],u=l?.[k],v=r?.[k];
    if(eq(u,v)||eq(a,u)||eq(a,v))result[k]=eq(a,u)?v:u;
    else if([a||[],u,v].every(x=>Array.isArray(x)&&x.every(y=>typeof y==='string'))&&(a||[]).every(y=>u.includes(y)&&v.includes(y)))result[k]=[...new Set([...u,...v])];
    else issue(key+k,title+' · '+k);
   }
   merged[key]=result;continue;
  }
  if(![b,l,r].every(valid)){
   if(key==='engineeringDashboardLayout')merged[key]=selected(key,title,l,r,['local','remote']);
   else issue(key,title+' · تغييرات مترابطة تحتاج مراجعة');
   continue;
  }
  const left=index(l),right=index(r),before=index(b),out=[];
  for(const id of new Set([...left.keys(),...right.keys(),...before.keys()])){
   const a=before.get(id),u=left.get(id),v=right.get(id);
   let value=eq(a,u)?v:u;
   if(!eq(u,v)&&!eq(a,u)&&!eq(a,v)){
    const canPick=key===tx&&[a,u,v].every(standalone)&&!linked(id)&&(!u||!v||u.type===v.type);
    value=selected(key+':'+id,title+' · '+(u?.number||v?.number||u?.name||v?.name||id),u,v,canPick?['local','remote']:[],canPick?'':'السجل مرتبط بحركات أخرى أو يحتاج مراجعة يدوية.');
   }
   if(value)out.push(value);
  }
  merged[key]=out;
 }
 if(!both)return problems;
 const list=rows(merged[tx]).slice(),before=index(base[tx]),left=index(local[tx]),right=index(remote[tx]);
 const norm=n=>String(n??'').trim().toUpperCase().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
 if(!valid(list))issue('invalid','سندات بمعرّفات مكررة أو ناقصة. راجع السجلات أولاً.');
 const numbers=new Set(list.map(t=>norm(t?.number))),seen=new Map(),batch=new Map();
 for(const t of [...list]){
  if(!t?.id)continue;
  if(t.assistantBatchKey){
   if(batch.has(t.assistantBatchKey)&&batch.get(t.assistantBatchKey).id!==t.id)issue('batch:'+t.id,'طلب مساعد HA مكرر. راجع السندين قبل الرفع.',batch.get(t.assistantBatchKey),t);
   batch.set(t.assistantBatchKey,t);
  }
  const n=norm(t.number);if(!n)continue;
  const other=seen.get(n);seen.set(n,t);
  if(!other||other.id===t.id)continue;
  if([t,other].every(x=>norm(before.get(String(x.id))?.number)===n))continue;
  const u=[t,other].find(x=>left.has(String(x.id))&&!right.has(String(x.id))&&!before.has(String(x.id)));
  const v=u===t?other:t;
  if(!u||!right.has(String(v.id))||before.has(String(v.id))||left.has(String(v.id))||![u,v].every(x=>standalone(x)&&!linked(x.id)&&(!x.assistantBatchKey||u.assistantBatchKey!==v.assistantBatchKey))){
   issue('number:'+n,'رقم سند مكرر يحتاج مراجعة · '+n,other,t);continue;
  }
  const code='number:'+u.id+':'+v.id,pick=answers?.get(code);
  let i=2;while(numbers.has(n+'-'+i))i++;
  const next=n+'-'+i;numbers.add(next);
  if(pick==='both')list[list.indexOf(u)]={...u,number:next};
  else if(pick==='remote'||pick==='local')list.splice(list.indexOf(pick==='local'?v:u),1);
  else issue(code,'سندان جديدان بنفس الرقم · '+n,u,v,['local','remote','both'],'إذا هما حركتان مختلفتان، احتفظ بالاثنين ورقّم سند الجهاز '+next);
 }
 if(Array.isArray(merged[tx]))merged[tx]=list;
 if(both){
  const projects=index(merged.engineeringProjects),people=new Set([...(merged.engineeringPayees||[]),...(merged.engineeringRepresentatives||[]),...(merged.contacts||[])].map(p=>p?.id));
  const ids=new Set(list.map(t=>t?.id));
  const sameDirectory=['engineeringProjects','engineeringPayees','engineeringRepresentatives'].every(k=>eq(base[k],merged[k]));
  const known=new Map();
  const lost=(k,id)=>{
   if(!id)return false;
   if(!known.has(k))known.set(k,new Set([base,local,remote].flatMap(x=>rows(x[k]).map(y=>y?.id))));
   return known.get(k).has(id);
  };
  const unlike=(x,y)=>x.id!==y.id&&!eq(x,y);
  const commonPlan=dl.some(x=>x.ownerInstallmentId&&dr.some(y=>y.ownerInstallmentId===x.ownerInstallmentId&&unlike(x,y)));
  if(commonPlan)issue('owner','دفعتان لنفس قسط المشروع. راجع الرصيد أولاً.');
  for(const t of [...list]){
   if(!t||eq(before.get(String(t.id)),t)&&sameDirectory)continue;
   const p=projects.get(String(t.projectId));
   if(!p&&lost('engineeringProjects',t.projectId)||!people.has(t.payeeId)&&(lost('engineeringPayees',t.payeeId)||lost('engineeringRepresentatives',t.payeeId))||
     !ids.has(t.purchaseInvoiceId)&&lost(tx,t.purchaseInvoiceId)||rows(t.purchaseAllocations).some(a=>a.invoiceId&&!ids.has(a.invoiceId))||
     t.ownerInstallmentId&&!p?.ownerInstallments?.some(a=>a.id===t.ownerInstallmentId)||t.stageId&&!p?.constructionStages?.some(a=>a.id===t.stageId))
    issue('link:'+t.id,'راجع ارتباط السند بالمشروع أو المستلم أو الفاتورة · '+(t.number||t.id));
  }
 }
 return problems;
}

function mergeCommercial(base,local,remote,answers){
 const eq=(a,b)=>stableJson(a)===stableJson(b),arr=x=>Array.isArray(x)?x:[],map=x=>new Map(arr(x).map(v=>[String(v?.id),v]));
 const keys=(...sources)=>new Set(sources.flatMap(x=>Object.keys(x||{})));
 const conflicts=new Set(),problems=[],merged={},replay=[new Set(),new Set()],notices=[];
 const labels={products:'الأصناف',documents:'فواتير الأسواق',docs:'فواتير المعالجات',entries:'القيود والسندات',contacts:'الزبائن والمجهزون',sharedReturnsRecords:'المرتجعات',sharedReturnGroups:'مجموعات المرتجعات',returns:'مرتجعات المعالجات',generalReturns:'المرتجعات العامة',stockMovements:'حركة المخزون',batchAdjustments:'تسويات الدفعات',simpleExpenses:'المصروفات',simpleStocktakes:'الجرد',partners:'الشركاء',transactions:'حركات الشركاء',distributions:'توزيعات الأرباح',plans:'الخطط',representatives:'المندوبون',quotes:'عروض الأسعار',warehouses:'المخازن',employees:'الموظفون',company:'بيانات الشركة',cashierShifts:'ورديات الكاشير',processorData:'المعالجات',partnership:'الشراكة',generalPartnerBooks:'دفاتر الشركاء'};
 function warn(code,label,left,right,allow=false,info=''){
  const pick=allow&&answers?.get(code);
  if(pick==='local'||pick==='remote')return pick==='local'?left:right;
  conflicts.add('commerce-workspace');
  problems.push({code,label,left,right,choices:allow?['local','remote']:[],info:info||(allow?'اختَر النسخة المعتمدة.':'راجع السجلات المرتبطة قبل إعادة التحديث.')});
  return left;
 }
 const clean=(x,omit)=>Object.fromEntries(Object.entries(x||{}).filter(([k])=>!omit.includes(k)));
 const fields=(b,l,r,path,label,exclude=[])=>{
  const out={},clash=[];
  for(const k of keys(b,l,r)){
   if(exclude.includes(k))continue;
   if(eq(l[k],r[k])||eq(r[k],b[k]))out[k]=l[k];
   else if(eq(l[k],b[k]))out[k]=r[k];
   else clash.push(k);
  }
  if(clash.length){
   const picked=warn(path,label,l,r,true,'تغيّر نفس الحقل بالجهاز والسحابة. يُعتمد اختيارك للحقول المتعارضة فقط.');
   for(const k of clash)out[k]=picked[k];
  }
  return out;
 };
 const editable=['contacts','employees','representatives','warehouses','productCategories','categories'];
 const noEdit=['qty','cost','lots','lastPurchaseCost','batchBaseQty','batchBaseCost','openingQty','openingCost','openingWarehouseId','batchTrackingVersion'];
 function mergeRows(b,l,r,key,path){
  const maps=[b,l,r].map(map),[B,L,R]=maps,out=[],scope=path.startsWith('processorData.')?1:0;
  const label=labels[key]||key;
  if([b,l,r].some((v,i)=>v!=null&&(!Array.isArray(v)||v.some(x=>!x?.id)||maps[i].size!==v.length))){
   if([b,l,r].every(v=>v==null||Array.isArray(v)&&v.every(x=>typeof x==='string'))&&arr(b).every(x=>l?.includes(x)&&r?.includes(x)))return [...new Set([...arr(l),...arr(r)])];
   return warn(path,label,l,r);
  }
  for(const id of new Set([...L.keys(),...R.keys(),...B.keys()])){
   const a=B.get(id),u=L.get(id),v=R.get(id),code=path+':'+id,row=u||v||a;
   const title=label+' · '+(row.number||row.name||row.memo||id);
   const sig=x=>key==='documents'&&x?clean(x,['syncStatus']):x;
   let value;
   if(eq(sig(u),sig(v))||eq(sig(a),sig(v)))value=u;
   else if(eq(sig(a),sig(u)))value=v;
   else if(a&&u&&v&&key==='products'){
    const stock=x=>Object.fromEntries(noEdit.map(k=>[k,x[k]]));
    const ul=!eq(stock(a),stock(u)),vr=!eq(stock(a),stock(v));
    value={...fields(a,u,v,code,title,noEdit)};
    for(const k of noEdit){const src=ul?u:v;if(k in src)value[k]=src[k];}
    if(ul&&vr&&!eq(stock(u),stock(v)))replay[scope].add(id);
   }else if(a&&u&&v&&editable.includes(key))value=fields(a,u,v,code,title);
   else{
    const standalone=e=>e&&e.source==='treasury'&&['receipt','payment','transfer'].includes(e.kind)&&!Object.keys(e).some(k=>/Id$/.test(k)&&e[k]&&!['cashId','contactId','processorContactId','accountId','otherId'].includes(k));
    const safe=key==='entries'&&[a,u,v].every(standalone)&&[base,local,remote].every(x=>!arr(x.sharedReturnsRecords).some(q=>q.sourceId===id)&&!arr(x.processorData?.returns).some(q=>q.sourceId===id));
    value=warn(code,title,u,v,safe);
   }
   if(value)out.push(value);
  }
  return out;
 }
 function combine(b,l,r,k,path){
  if(eq(l,r)||eq(b,r))return l;
  if(eq(b,l))return r;
  if(['reportRange','processorDashboardLayout'].includes(k))return l;
  if(Array.isArray(l)||Array.isArray(r))return mergeRows(b,l,r,k,path);
  if(['processorData','company'].includes(k)&&l&&r&&typeof l==='object'&&typeof r==='object'){
   if(k==='company')return fields(b||{},l,r,path,labels[k]);
   const out={};for(const child of keys(b,l,r))out[child]=combine(b?.[child],l[child],r[child],child,path+'.'+child);
   return out;
  }
  return warn(path,labels[k]||k,l,r);
 }
 for(const k of keys(base,local,remote)){
  if(k in engineeringReviewLabels||k==='accountingAudit'||k==='generalPartnerBooks'||k==='__proto__')continue;
  merged[k]=combine(base[k],local[k],remote[k],k,k);
 }
 if(base.generalPartnerBooks||local.generalPartnerBooks||remote.generalPartnerBooks){
  merged.generalPartnerBooks={};
  for(const k of keys(base.generalPartnerBooks,local.generalPartnerBooks,remote.generalPartnerBooks)){
   const bundle=x=>({book:x.generalPartnerBooks?.[k],entries:arr(x.entries).filter(e=>e.sectionPartnerBook===k)});
   const [a,u,v]=[base,local,remote].map(bundle);
   merged.generalPartnerBooks[k]=combine(a,u,v,'generalPartnerBooks','partners.'+k)?.book;
  }
 }
 if(local.accountingAudit||remote.accountingAudit)merged.accountingAudit=mergeAuditHistory(remote.accountingAudit,local.accountingAudit);
 problems.push(...mergeEngineering(base,local,remote,merged,conflicts,answers));
 const norm=v=>String(v??'').trim().toUpperCase().replace(/[٠-٩۰-۹]/g,c=>String(c.charCodeAt(0)%16));
 function unique(key,old,list,get){
  const ids=map(old),seen=new Map();
  for(const row of arr(list)){
   const n=get(row);if(!n)continue;
   const other=seen.get(n);seen.set(n,row);
   if(other&&other.id!==row.id&&[row,other].some(x=>get(ids.get(String(x.id))||{})!==n))
    warn(key+n,key+' · '+n,other,row,false,'سجلان مختلفان بنفس الرقم. راجع الرقم قبل المزامنة.');
  }
 }
 const docKey=d=>norm(d.number)?(d.kind||'')+' '+norm(d.number):'';
 unique('رقم الفاتورة',base.documents,merged.documents,docKey);
 unique('رقم فاتورة المعالجات',base.processorData?.docs,merged.processorData?.docs,docKey);
 unique('رقم السند',base.entries,merged.entries,e=>e.source==='treasury'&&['receipt','payment','transfer'].includes(e.kind)&&norm(e.number)?(e.processorVoucher?'معالجات ':'')+e.kind+' '+norm(e.number):'');
 {
  const a=base,x=local,y=remote;
  for(const group of ['processor','general','service']){
   const bundle=w=>[group==='processor'?w.processorData?.partnership:w.generalPartnerBooks?.[group],arr(w.entries).filter(e=>group==='processor'?e.processorPartnerId&&!e.sectionPartnerBook:e.sectionPartnerBook===group)];
   if(!eq(bundle(a),bundle(x))&&!eq(bundle(a),bundle(y))&&!eq(bundle(x),bundle(y)))warn('partner-'+group,'تغيّرت حسابات الشركاء على الجهازين');
  }
 }
 const changes=(b,x)=>{
  const before=map(b),after=map(x);
  return [...new Set([...before.keys(),...after.keys()])].filter(id=>!eq(before.get(id),after.get(id))).map(id=>[before.get(id),after.get(id)]);
 };
 if(merged.processorData)merged.processorData={...merged.processorData};
 function marketRecompute(id,p,u,v,name){
  try{
   if(!p||!u||!v||typeof window.HA_REPLAY_SYNC_STOCK!=='function')return false;
   const target=arr(merged.products).find(x=>String(x.id)===id);
   if(!target)return false;
   // Opening balance fields merge three-way; a real clash on them still needs review.
   for(const k of ['openingQty','openingCost','openingWarehouseId']){
    let value;
    if(eq(u[k],v[k])||eq(p[k],v[k]))value=u[k];
    else if(eq(p[k],u[k]))value=v[k];
    else return false;
    if(value===undefined)delete target[k];else target[k]=value;
   }
   const last=eq(p.lastPurchaseCost,u.lastPurchaseCost)?v.lastPurchaseCost:u.lastPurchaseCost;
   if(last===undefined)delete target.lastPurchaseCost;else target.lastPurchaseCost=last;
   const shortage=window.HA_REPLAY_SYNC_STOCK(merged,id,false,true);
   if(!Number.isFinite(+target.qty)||!Number.isFinite(+target.cost))return false;
   if(shortage)notices.push({id,name,qty:+target.qty});
   return true;
  }catch{return false;}
 }
 for(const mode of [0,1]){
  const [b,l,r,m]=[base,local,remote,merged].map(x=>mode?x.processorData||{}:x);
  const docs=mode?'docs':'documents',moves=mode?'batchAdjustments':'stockMovements';
  const products=map(m.products),contacts=map(m.contacts),old=map(b.products);
  unique('باركود مكرر',b.products,m.products,p=>norm(p.barcode));
  const touched=x=>{
   const result=new Map();
   const add=(pid,row)=>{if(pid){const id=String(pid);if(!result.has(id))result.set(id,[]);result.get(id).push(row);}};
   for(const pair of changes(b[moves],x[moves]))for(const t of pair)if(t)add(t.productId,pair);
   if(mode)for(const pair of changes(b.docs,x.docs))for(const d of pair)if(d?.batchTracked)for(const i of arr(d.items))add(i.productId,pair);
   return result;
  };
  const left=touched(l),right=touched(r);
  const directory=map(b.contacts),currentDocs=map(m[docs]);
  for(const [,e] of changes(base.entries,merged.entries)){
   if(!e||Boolean(e.processorVoucher)!==Boolean(mode))continue;
   const contactId=e.processorContactId||e.contactId;
   if(contactId&&directory.has(String(contactId))&&!contacts.has(String(contactId)))warn('contact'+e.id,'سند مرتبط بجهة محذوفة',e);
   if(!mode&&e.docId&&!currentDocs.has(String(e.docId))&&arr(b.documents).some(d=>d.id===e.docId))warn('doc'+e.id,'قيد مرتبط بفاتورة محذوفة',e);
   if(arr(e.lines).length&&(!e.lines.every(line=>Number.isFinite(Number(line.debit??0))&&Number.isFinite(Number(line.credit??0)))||
     Math.abs(e.lines.reduce((sum,line)=>sum+Number(line.debit??0)-Number(line.credit??0),0))>.005))warn('balance'+e.id,'قيد غير متوازن · '+(e.number||e.id),e);
  }
  const baseDocs=map(b[docs]);
  for(const d of arr(m[docs])){
   const previous=baseDocs.get(String(d.id));
   if(!previous)continue;
   for(const pid of arr(d.items).map(i=>i.productId).filter(Boolean))if(old.has(String(pid))&&!products.has(String(pid)))warn('product'+pid,'الصنف محذوف ومرتبط بفاتورة · '+d.number);
   const cid=d.processorContactId||d.contactId;
   if(cid&&directory.has(String(cid))&&!contacts.has(String(cid)))warn('party'+cid,'جهة محذوفة مرتبطة بفاتورة · '+d.number);
  }
  for(const [id,delta] of left){
   if(!right.has(id)||eq(delta,right.get(id)))continue;
   if(!mode){
    const sales=map(m.documents),journal=map(m.entries);
    for(const [,line] of [...delta,...right.get(id)]){
     if(!line||line.kind!=='out')continue;
     const invoice=sales.get(String(line.docId)),entry=journal.get(String(line.entryId));
     if(!invoice||invoice.kind!=='sale'||!entry||entry.docId!==line.docId||entry.source!=='document'||!entry.lines?.length||
        (invoice.warehouseId||'warehouse-main')!==(line.warehouseId||'warehouse-main')){
       warn('unlinked'+id,'حركة بيع غير مرتبطة بفاتورة وقيد صحيح · '+(products.get(id)?.name||id));continue;
     }
     const units=arr(invoice.items).filter(x=>String(x.productId)===id).reduce((n,x)=>n+Number(x.stockQty??x.qty),0);
     const moved=arr(m.stockMovements).filter(x=>x.docId===invoice.id&&String(x.productId)===id&&x.kind==='out').reduce((n,x)=>n+Number(x.qty),0);
     if(!Number.isFinite(units)||Math.abs(units-moved)>.0005)warn('units'+id,'كمية الفاتورة تختلف عن حركة المخزون · '+invoice.number);
    }
   }
  }
  for(const [id,rows] of left)if(right.has(id)&&!eq(rows,right.get(id)))replay[mode].add(id);
  for(const [,d] of changes(b[docs],m[docs])){
   if(!d)continue;
   const cid=d.processorContactId||d.contactId;
   if(cid&&!contacts.has(String(cid))&&[b,l,r].some(x=>arr(x.contacts).some(c=>c.id===cid)))warn(d.id,'جهة محذوفة · '+d.number);
   for(const item of arr(d.items))if(item.productId&&!products.has(String(item.productId))&&[b,l,r].some(x=>arr(x.products).some(p=>p.id===item.productId)))warn(d.id,'صنف محذوف · '+d.number);
  }
  for(const [,move] of changes(b[moves],m[moves]))if(move?.productId&&!products.has(String(move.productId)))warn(move.id,'حركة لصنف محذوف',move);
  const returns=x=>mode?[x.returns,x.generalReturns]:[x.sharedReturnsRecords,x.sharedReturnGroups];
  const refs=x=>returns(x).flatMap((list,i)=>changes(returns(b)[i],list).flat().filter(Boolean));
  for(const [x,y] of [[l,r],[r,l]]){
   const delta=refs(x);if(!delta.length||eq(returns(x),returns(y)))continue;
   const other=new Set([...changes(b[docs],y[docs]),...changes(base.entries,(y===l?local:remote).entries)].flat().filter(Boolean).map(d=>d.id));
   for(const t of delta)if(t.sourceId&&(other.has(t.sourceId)||refs(y).some(q=>q.sourceId===t.sourceId&&q.id!==t.id)))warn('return'+t.id,'مرتجع مرتبط بحركة معدّلة',t);
  }
  const A=map(l.products),B=map(r.products);
  if(replay[mode].size){
   m.products=arr(m.products).map(x=>({...x}));
   if(mode){m.docs=JSON.parse(JSON.stringify(m.docs||[]));m.batchAdjustments=JSON.parse(JSON.stringify(m.batchAdjustments||[]));}
  }
  for(const id of replay[mode]){
   const [p,u,v]=[old.get(id),A.get(id),B.get(id)],name=p?.name||id;
   try{
    if(!p||!u||!v||!products.has(id)||!left.has(id)||!right.has(id))throw Error();
    const all=[...left.get(id),...right.get(id)];
    if(all.some(([a,x])=>a||!x||!(mode?x.kind==='sale'&&x.batchTracked:['out'].includes(x.kind)&&x.docId)))throw Error();
    for(const k of noEdit.filter(k=>!['qty','lots','cost'].includes(k)))if(!eq(p[k],u[k])||!eq(p[k],v[k]))throw Error();
    if(!mode&&(!eq(p.cost,u.cost)||!eq(p.cost,v.cost)))throw Error();
    if(mode&&[b,l,r].some(x=>arr(x.batchAdjustments).some(a=>String(a.productId)===id&&a.source==='writeoff')))throw Error();
    const count=rows=>new Map(rows.map(([,x])=>[x.id,x])).values();
    const sold=rows=>[...count(rows)].reduce((sum,x)=>sum+(mode?arr(x.items).filter(i=>String(i.productId)===id).reduce((n,i)=>n+Number(i.qty),0):Number(x.qty)),0);
    for(const [side,rows] of [[u,left.get(id)],[v,right.get(id)]])if(!Number.isFinite(+side.qty)||!Number.isFinite(sold(rows))||sold(rows)<=0||Math.abs(+p.qty-sold(rows)-side.qty)>.0005)throw Error();
    const expected=+p.qty-sold(all);if(!Number.isFinite(expected)||expected<-.0005)throw Error();
    window.HA_REPLAY_SYNC_STOCK(m,id,!!mode);
    const actual=m.products.find(x=>String(x.id)===id);
    if(!Number.isFinite(actual.qty)||Math.abs(actual.qty-expected)>.0005||!Number.isFinite(actual.cost))throw Error();
   }catch{
    // Market books derive stock from movements: when both devices touched the same item,
    // keep every movement from both sides and recompute the balance instead of stopping sync.
    if(!mode&&marketRecompute(id,p,u,v,name))continue;
    warn('stock'+mode+id,'مراجعة مخزون · '+name,u,v,false,'الرصيد غير كافٍ أو تعذّر التحقق من كميات الحركات وكلفتها.');
   }
  }
 }
 return {data:merged,conflicts:[...conflicts],problems,notices};
}
function mergeWorkspaces(base,local,remote,answers){
 if(['market','processor','full'].includes(moduleType))return mergeCommercial(base,local,remote,answers);
 const market=moduleType==='market';
 const merged={...remote,...local},conflicts=new Set();
 if(market){
  for(const key of Object.keys(merged)){
   if(stableJson(local?.[key])===stableJson(base?.[key]))merged[key]=remote?.[key];
  }
 }
 // Keep remote dashboard preferences when this device did not edit its layout.
 merged.processorDashboardLayout=stableJson(local?.processorDashboardLayout)!==stableJson(base?.processorDashboardLayout)?local?.processorDashboardLayout:remote?.processorDashboardLayout;
 const processorBundle=x=>({data:x?.processorData||null,expenses:x?.simpleExpenses||[],vouchers:(x?.entries||[]).filter(e=>e.processorVoucher||e.processorPartnerId&&!e.sectionPartnerBook||e.source==='simple-expense')}),pb=stableJson(processorBundle(base)),pl=stableJson(processorBundle(local)),pr=stableJson(processorBundle(remote));if(pl!==pb&&pr!==pb&&pl!==pr)conflicts.add('processor-workspace');merged.processorData=pl!==pb?local?.processorData:remote?.processorData;merged.simpleExpenses=pl!==pb?local?.simpleExpenses:remote?.simpleExpenses;
 const problems=mergeEngineering(base,local,remote,merged,conflicts,answers);
 // Return records, stock and settlement allocations commit as one workspace operation.
 const sharedBundle=x=>({returns:x?.sharedReturnsRecords||[],groups:x?.sharedReturnGroups||[],entries:(x?.entries||[]).filter(e=>!e.processorVoucher),documents:x?.documents||[],products:x?.products||[],stock:x?.stockMovements||[],contacts:x?.contacts||[],engineering:x?.engineeringTransactions||[],materials:x?.engineeringMaterials||[],workshop:x?.yemen||null}),sharedChanged=x=>stableJson(x?.sharedReturnsRecords||[])!==stableJson(base?.sharedReturnsRecords||[]),sb=stableJson(sharedBundle(base)),sl=stableJson(sharedBundle(local)),sr=stableJson(sharedBundle(remote));if((sharedChanged(local)||sharedChanged(remote))&&sl!==sb&&sr!==sb&&sl!==sr)conflicts.add('shared-returns-workspace');
 const yb=stableJson(base?.yemen),yl=stableJson(local?.yemen),yr=stableJson(remote?.yemen);if(yl!==yb&&yr!==yb&&yl!==yr)conflicts.add('workshop-workspace');merged.yemen=yl!==yb?local?.yemen:remote?.yemen;
 const partnerBooks={};
 for(const key of ['general','service']){
  const bundle=x=>({book:x?.generalPartnerBooks?.[key]||null,entries:(x?.entries||[]).filter(e=>e.sectionPartnerBook===key)});
  const b=stableJson(bundle(base)),l=stableJson(bundle(local)),r=stableJson(bundle(remote));
  if(l!==b&&r!==b&&l!==r)conflicts.add('partner-book-'+key);
  const book=(l!==b?local:remote)?.generalPartnerBooks?.[key];
  if(book)partnerBooks[key]=book;
 }
 if(Object.keys(partnerBooks).length||local?.generalPartnerBooks||remote?.generalPartnerBooks)merged.generalPartnerBooks=partnerBooks;
 if(market){
  const localChanges=stockChanges(base,local),remoteChanges=stockChanges(base,remote);
  for(const [id,changes] of localChanges)if(remoteChanges.has(id)&&remoteChanges.get(id)!==changes)conflicts.add(id);
 }else{
  const localChanges=stockTouched(base,local),remoteChanges=stockTouched(base,remote);
  for(const id of localChanges)if(remoteChanges.has(id))conflicts.add(id);
 }
 for(const key of ['invoiceTrash','invoiceReviews','accounts','entries','documents','contacts','products','productCategories','stockMovements','employees','payroll','recurringExpenses','warehouses','cashierShifts','personalAppointments','serviceExpenses','sharedReturnsRecords','sharedReturnGroups']){
  const b=new Map((base?.[key]||[]).filter(x=>x?.id).map(x=>[String(x.id),x])),l=new Map((local?.[key]||[]).filter(x=>x?.id).map(x=>[String(x.id),x])),r=new Map((remote?.[key]||[]).filter(x=>x?.id).map(x=>[String(x.id),x])),ids=new Set([...b.keys(),...l.keys(),...r.keys()]),out=[];
  const signature=row=>{
   if(!market||!row||key!=='documents')return stableJson(row);
   const {syncStatus,...record}=row;
   return stableJson(record);
  };
  for(const id of ids){
   const bv=b.get(id),lv=l.get(id),rv=r.get(id),before=signature(bv),left=signature(lv),right=signature(rv);
   const lc=left!==before,rc=right!==before;
   if(lc&&rc&&left!==right){conflicts.add(id);continue;}
   const selected=lc&&!rc?lv:rc?rv:bv;
   if(selected)out.push(selected);
  }
  merged[key]=out;
 }
 if(market){
  const numberKey=invoice=>JSON.stringify([invoice.kind,String(invoice.number).trim().toUpperCase()]);
  const original=new Map((base?.documents||[]).map(invoice=>[String(invoice.id),numberKey(invoice)]));
  const grouped=new Map();
  for(const invoice of merged.documents||[]){
   if(!String(invoice.number||'').trim())continue;
   const key=numberKey(invoice),group=grouped.get(key)||[];
   group.push(invoice);
   grouped.set(key,group);
  }
  for(const [key,group] of grouped){
   if(group.length>1&&group.some(invoice=>original.get(String(invoice.id))!==key))conflicts.add('رقم فاتورة مكرّر: '+group[0].number);
  }
 }
 if(local?.accountingAudit||remote?.accountingAudit)merged.accountingAudit=mergeAuditHistory(remote?.accountingAudit,local?.accountingAudit);
 return {data:merged,conflicts:[...conflicts],problems};
}
/* A cloud replacement can leave a device with an old sync reference. Rebase only
   when the device still contains every cloud record and adds validated sales. */
function marketSalesExtendCloud(local,remote){
 const ledgers=new Set(['documents','entries','stockMovements','products']);
 for(const key of new Set([...Object.keys(local),...Object.keys(remote)])){
  if(ledgers.has(key)||key==='reportRange'||key==='accountingAudit')continue;
  const a=local[key],b=remote[key];
  if((a==null&&Array.isArray(b)&&!b.length)||(b==null&&Array.isArray(a)&&!a.length))continue;
  if(stableJson(a)!==stableJson(b))return false;
 }
 const omit=(row,key)=>Object.fromEntries(Object.entries(row).filter(([name])=>name!==key));
 const pending={};
 for(const key of ledgers){
  const before=remote[key],after=local[key];
  if(!Array.isArray(before)||!Array.isArray(after))return false;
  const map=new Map(after.map(row=>[row?.id,row]));
  if(map.size!==after.length||map.has(undefined)||map.has(null))return false;
  for(const row of before){
   const other=map.get(row?.id);
   if(!other)return false;
   map.delete(row.id);
   const ignore=key==='documents'?'syncStatus':key==='products'?'qty':null;
   if(stableJson(omit(row,ignore))!==stableJson(omit(other,ignore)))return false;
  }
  pending[key]=[...map.values()];
 }
 if(!pending.documents.length||pending.products.length)return false;
 const rounded=qty=>Math.round(qty*1000)/1000;
 const productById=new Map(remote.products.map(p=>[p.id,p]));
 const numberKey=doc=>String(doc.number||'').trim().toUpperCase();
 const numbers=new Set(remote.documents.filter(d=>d.kind==='sale').map(numberKey));
 const entries=new Map(),moves=new Map();
 for(const row of pending.entries){
  if(!entries.has(row.docId))entries.set(row.docId,[]);
  entries.get(row.docId).push(row);
 }
 for(const row of pending.stockMovements){
  if(!moves.has(row.docId))moves.set(row.docId,[]);
  moves.get(row.docId).push(row);
 }
 const totals=new Map(),warehouseTotals=new Map();
 for(const invoice of pending.documents){
  const number=numberKey(invoice);
  if(invoice.kind!=='sale'||!number||numbers.has(number)||!Array.isArray(invoice.items)||!invoice.items.length)return false;
  numbers.add(number);
  const journal=entries.get(invoice.id),stock=moves.get(invoice.id)||[];
  if(journal?.length!==1||journal[0].source!=='document'||!journal[0].lines?.length)return false;
  if(journal[0].lines.some(line=>!Number.isFinite(+line.debit)||!Number.isFinite(+line.credit)))return false;
  if(Math.abs(journal[0].lines.reduce((sum,line)=>sum+(+line.debit)-(+line.credit),0))>.005)return false;
  entries.delete(invoice.id);
  const expected=new Map(),warehouse=invoice.warehouseId||'warehouse-main';
  for(const item of invoice.items){
   if(!item.productId)continue;
   const qty=+(item.stockQty??item.qty);
   if(!productById.has(item.productId)||!Number.isFinite(qty)||qty<=0)return false;
   expected.set(item.productId,(expected.get(item.productId)||0)+qty);
  }
  for(const move of stock){
   const qty=+move.qty;
   if(move.kind!=='out'||move.entryId!==journal[0].id||move.date!==invoice.date||
    (move.warehouseId||'warehouse-main')!==warehouse||!expected.has(move.productId)||qty<=0||
    !Number.isFinite(qty)||rounded(expected.get(move.productId)-qty)!==0)return false;
   expected.delete(move.productId);
   const id=move.productId;
   totals.set(id,(totals.get(id)||0)+qty);
   if(!warehouseTotals.has(id))warehouseTotals.set(id,new Map());
   const balances=warehouseTotals.get(id);
   balances.set(warehouse,(balances.get(warehouse)||0)+qty);
  }
  if(expected.size)return false;
  moves.delete(invoice.id);
 }
 if(entries.size||moves.size)return false;
 const latest=new Map(local.products.map(p=>[p.id,p]));
 for(const [id,product] of productById){
  const before=+product.qty,after=+latest.get(id).qty;
  if(!Number.isFinite(before)||!Number.isFinite(after)||rounded(before-(totals.get(id)||0)-after)!==0)return false;
 }
 for(const [id,balances] of warehouseTotals){
  const p=productById.get(id);
  const stock=new Map([[p.openingWarehouseId||'warehouse-main',+p.openingQty||0]]);
  const add=(warehouse,qty)=>stock.set(warehouse,(stock.get(warehouse)||0)+qty);
  for(const move of remote.stockMovements){
   if(move.productId!==id)continue;
   const qty=+move.qty||0,warehouse=move.warehouseId||'warehouse-main';
   if(move.kind==='transfer'){add(move.fromWarehouseId||'warehouse-main',-qty);if(move.toWarehouseId)add(move.toWarehouseId,qty);}
   else add(warehouse,move.kind==='count'?(+move.delta||0):move.kind==='in'?qty:-qty);
  }
  for(const [warehouse,sold] of balances)if(rounded((stock.get(warehouse)||0)-sold)<0)return false;
 }
 return true;
}
// A bulk approval may publish local records, but must keep the local ledger,
// inventory and supporting records identical to what the user sees now.
function bulkLedgerSignature(workspace){
 const presentationKeys=new Set(['reportRange','processorDashboardLayout','engineeringDashboardLayout','haAccountingPage','accountingAudit']);
 const checked={};
 for(const [key,value] of Object.entries(workspace)){
  if(presentationKeys.has(key)||value==null||Array.isArray(value)&&value.length===0)continue;
  const stripSyncStatus=row=>{
   if(key!=='documents'||!row||typeof row!=='object')return row;
   const {syncStatus,...document}=row;
   return document;
  };
  checked[key]=Array.isArray(value)&&value.every(row=>row?.id)
   ?value.map(stripSyncStatus).sort((a,b)=>String(a.id).localeCompare(String(b.id)))
   :value;
 }
 return stableJson(checked);
}
async function pushLocalWorkspace(user,fallback,{signal,decision}={}){
 if(adoptingCloud)return;
 const previous=workspaceWrites.get(user.id)||Promise.resolve();
 const next=previous.catch(()=>{}).then(()=>{
  if(signal?.aborted)throw Error('تم إيقاف محاولة التحديث.');
  if(logoutRequested||currentUser&&currentUser.id!==user.id)return;
  let data;try{data=JSON.parse(workspaceStorage.getItem(userKey(user.id))||'null');}catch{}
  data=data||fallback;
  if(!data)return;
  let base;try{base=JSON.parse(workspaceStorage.getItem(baseKey(user.id))||'null');}catch{}
  if(workspaceStorage.getItem(pendingKey(user.id))!=='1'&&base&&stableJson(data)===stableJson(base))return;
  return writeWorkspace(user,data,{signal,decision});
 });
 workspaceWrites.set(user.id,next);
 try{return await next;}finally{if(workspaceWrites.get(user.id)===next)workspaceWrites.delete(user.id);}
}
async function writeWorkspace(user,data,{signal,attempt=0,decision}={}){
 if(window.HA_ADMIN_DEMO||data?.adminDemoSandbox)throw new Error('بيانات التجربة منفصلة ولا تُرفع إلى دفتر الحساب الحقيقي.');
 if(signal?.aborted)throw new Error('تم إيقاف محاولة التحديث.');
 if(logoutRequested||currentUser&&currentUser.id!==user.id)return;
 const inputSignature=stableJson(data);
 const key=userKey(user.id),baseText=workspaceStorage.getItem(baseKey(user.id)),base=(()=>{try{return JSON.parse(baseText||'null');}catch{return null;}})(),baseRevision=workspaceStorage.getItem(revisionKey(user.id));
 const {data:remoteRow,error:readError}=await syncQuery(client.from('accounting_workspaces').select('data,updated_at').eq('user_id',user.id).maybeSingle(),signal);
 if(readError){workspaceStorage.setItem(pendingKey(user.id),'1');throw new Error('تعذر فحص آخر نسخة قبل المزامنة. بقيت الفواتير محفوظة بهذا الجهاز وستتم إعادة المحاولة عند عودة الاتصال.');}
 if(signal?.aborted||logoutRequested||currentUser&&currentUser.id!==user.id||staffContext)throw Error('تغيّر الحساب أو انتهت محاولة المزامنة.');
 const stale=decision&&(decision.local!==inputSignature||decision.base!==stableJson(base)||decision.remote!==stableJson(remoteRow?.data));
 if(stale){
  if(base&&remoteRow?.data){
   const next=mergeWorkspaces(base,data,remoteRow.data);
   showWorkspaceConflict(user,'تغيّرت البيانات. اضغط تحديث البيانات للمقارنة مجدداً.',next.conflicts,data,remoteRow.data,base);
  }
  throw Error('تغيّرت البيانات أثناء المراجعة. أعد المقارنة قبل الاعتماد.');
 }
 let outgoing=data,mergedRemote=false;
 if(remoteRow?.data){
  if(!baseRevision&&!base&&stableJson(data)!==stableJson(remoteRow.data)){workspaceStorage.setItem(pendingKey(user.id),'1');showWorkspaceConflict(user,'لا توجد نسخة مقارنة لهذا الجهاز. التعديلات محفوظة محلياً ولم نستبدل نسخة السحابة.');throw new Error('توجد نسخة سحابية سابقة ولا توجد نسخة مقارنة لهذا الجهاز. بقيت التعديلات محلياً حتى لا نستبدل بيانات الحساب.');}
  const changed=base?stableJson(base)!==stableJson(remoteRow.data):stableJson(data)!==stableJson(remoteRow.data)&&(!baseRevision||!remoteRow.updated_at||Date.parse(remoteRow.updated_at)!==Date.parse(baseRevision));
  if(changed){if(!base){workspaceStorage.setItem(pendingKey(user.id),'1');showWorkspaceConflict(user,'تعارض بالمزامنة. بقيت الفواتير محفوظة على هذا الجهاز ولم نستبدل نسخة السحابة.');throw new Error('تغيّر دفتر جهاز آخر قبل تجهيز نسخة المقارنة. احتفظنا بالتعديلات محلياً وأوقفنا الاستبدال حتى لا تضيع الفواتير.');}
   const result=mergeWorkspaces(base,data,remoteRow.data,decision?.answers);
   if(moduleType==='market'&&result.conflicts.length&&!result.problems.length&&marketSalesExtendCloud(data,remoteRow.data)){result.data={...data};if(data.accountingAudit||remoteRow.data.accountingAudit)result.data.accountingAudit=mergeAuditHistory(remoteRow.data.accountingAudit,data.accountingAudit);result.conflicts=[];}
   if(result.conflicts.length){
    workspaceStorage.setItem(pendingKey(user.id),'1');
    const warning='صار تعارض بالكمية أو التعديل بين الأجهزة. التعديلات محفوظة على هذا الجهاز؛ راجع السجلات قبل إعادة المزامنة.';
    showWorkspaceConflict(user,warning,result.conflicts,data,remoteRow.data,base);
    throw new Error(warning);
   }
   if(decision?.preserveLedger&&bulkLedgerSignature(data)!==bulkLedgerSignature(result.data)){
    throw Error('توقفت مزامنة الكل لأن الدمج يغيّر بيانات الدفتر أو المخزون على هذا الجهاز. راجع الاختلافات قبل الاعتماد.');
   }
   if(['market','processor','full'].includes(moduleType)||Object.keys(engineeringReviewLabels).some(k=>stableJson(data[k])!==stableJson(remoteRow.data[k]))){
    try{await engineeringSnapshot(user.id,{savedAt:new Date().toISOString(),base,local:data,remote:remoteRow.data,revision:remoteRow.updated_at});}
    catch(error){throw Error('توقف الدمج لعدم إمكانية حفظ نسخة احتياطية. راجع مساحة الجهاز وأعد التحديث.');}
    if(signal?.aborted||logoutRequested||staffContext||currentUser&&currentUser.id!==user.id||
      workspaceStorage.getItem(baseKey(user.id))!==baseText||stableJson(JSON.parse(workspaceStorage.getItem(key)||'null'))!==inputSignature)
     throw Error('تغيّرت بيانات الجهاز أثناء الدمج. أعد تحديث البيانات.');
   }
   outgoing=result.data;mergedRemote=true;
   if(result.notices?.length)setTimeout(()=>showSyncToast('تمت المزامنة وجمعنا حركات الجهازين. تنبيه: الكمية صارت بالسالب · '+result.notices.map(n=>n.name+' ('+n.qty+')').join('، ')+'. راجع المخزون.'),2500);
  }
 }else if(baseRevision){workspaceStorage.setItem(pendingKey(user.id),'1');throw new Error('نسخة السحابة غير موجودة بعد مزامنة سابقة. بقيت البيانات محلياً ولم نرفعها فوق نسخة غير معروفة.');}
 outgoing={...outgoing,documents:(outgoing.documents||[]).map(d=>({...d,syncStatus:'synced'})),
  ...(Array.isArray(outgoing.invoiceReviews)?{invoiceReviews:outgoing.invoiceReviews.map(r=>r.origin==='offline'?{...r,synced:true}:r)}:{})};const previousTime=Date.parse(remoteRow?.updated_at||'');const revision=new Date(Math.max(Date.now(),Number.isFinite(previousTime)?previousTime+1:0)).toISOString();rememberSelfWrite(user.id,outgoing);let writeError=null;
 if(remoteRow){const {data:written,error}=await syncQuery(client.from('accounting_workspaces').update({data:outgoing,updated_at:revision}).eq('user_id',user.id).eq('updated_at',remoteRow.updated_at).select('updated_at').maybeSingle(),signal);writeError=error;if(!error&&!written){
  if(['market','processor','engineering','full'].includes(moduleType)&&attempt<3)return writeWorkspace(user,data,{signal,attempt:attempt+1,decision});
  workspaceStorage.setItem(pendingKey(user.id),'1');const warning='تغيّر دفتر جهاز آخر أثناء المزامنة. بقيت تعديلات هذا الجهاز محفوظة ولم نستبدل آخر نسخة.';showWorkspaceConflict(user,warning);throw new Error(warning);}}
 else{
  const {error}=await syncQuery(client.from('accounting_workspaces').insert({user_id:user.id,data:outgoing,updated_at:revision}),signal);
  if(moduleType==='market'&&error?.code==='23505'&&attempt<3)return writeWorkspace(user,data,{signal,attempt:attempt+1});
  writeError=error;
 }
 if(writeError){workspaceStorage.setItem(pendingKey(user.id),'1');throw new Error('تعذر مزامنة البيانات مع السحابة. بقيت الفواتير محفوظة بهذا الجهاز.');}
 let currentLocal=null;try{currentLocal=JSON.parse(workspaceStorage.getItem(key)||'null');}catch{}const newerLocal=stableJson(currentLocal)!==inputSignature;
 if(newerLocal){
  // The server just confirmed our own snapshot. A later invoice on this device
  // must compare against that revision so the previous upload is not a conflict.
  if(!mergedRemote){
   workspaceStorage.setItem(baseKey(user.id),JSON.stringify(outgoing));
   workspaceStorage.setItem(revisionKey(user.id),revision);
  }else if(!base){
   workspaceStorage.setItem(baseKey(user.id),inputSignature);
   if(remoteRow?.updated_at)workspaceStorage.setItem(revisionKey(user.id),remoteRow.updated_at);
  }
  workspaceStorage.setItem(pendingKey(user.id),'1');
  needsReconnect=true;
  if(currentUser?.id===user.id&&!logoutRequested)queueWorkspaceUpload(user,0);
  return;
 }
 workspaceStorage.setItem(key,JSON.stringify(outgoing));
 workspaceStorage.setItem(baseKey(user.id),JSON.stringify(outgoing));
 workspaceStorage.setItem(revisionKey(user.id),revision);
 workspaceStorage.removeItem(pendingKey(user.id));
 if(currentUser?.id===user.id&&!logoutRequested){
  needsReconnect=false;showWorkspaceMessage('تمت مزامنة التعديلات مع السحابة',true);
  window.dispatchEvent(new Event('ha-accounting-synced'));
 }
}
async function prepareWorkspace(user,{signal}={}){
 if(window.HA_ADMIN_DEMO)return;
 if(signal?.aborted)throw new Error('تم إيقاف محاولة التحديث.');
 const key=userKey(user.id);
 const {data,error}=await syncQuery(client.from('accounting_workspaces').select('data,updated_at').eq('user_id',user.id).maybeSingle(),signal);
 if(signal?.aborted)throw new Error('تم إيقاف محاولة التحديث.');
 if(error)throw new Error('تعذر تحميل بيانات الحساب من السحابة.');
 let pending=workspaceStorage.getItem(pendingKey(user.id))==='1';
 if(!pending&&['engineering','full','market','processor'].includes(moduleType)&&data?.data){
  const previous=JSON.parse(workspaceStorage.getItem(baseKey(user.id))||'null'),here=JSON.parse(workspaceStorage.getItem(key)||'null');
  if(previous&&here&&stableJson(here)!==stableJson(previous)&&stableJson(here)!==stableJson(data.data)){
   pending=true;workspaceStorage.setItem(pendingKey(user.id),'1');
  }
 }
 if(data?.data&&!pending){workspaceStorage.setItem(key,JSON.stringify(data.data));workspaceStorage.setItem(baseKey(user.id),JSON.stringify(data.data));if(data.updated_at)workspaceStorage.setItem(revisionKey(user.id),data.updated_at);return;}
 let initial=null;try{initial=JSON.parse(workspaceStorage.getItem(key)||'null');}catch{}
 if(!pending&&isAdmin&&initial&&!hasTransactions(initial))initial=null;
 if(pending&&!initial)throw Error('تعذّرت قراءة بيانات الجهاز المعلّقة. لم نستبدلها.');
 if(!initial&&isAdmin){try{initial=JSON.parse(workspaceStorage.getItem('ha-accounting-v1')||'null');}catch{}if(initial&&!hasTransactions(initial))initial=null;}
 if(pending&&initial){await pushLocalWorkspace(user,initial,{signal});return;}
 if(data?.data){workspaceStorage.setItem(key,JSON.stringify(data.data));workspaceStorage.setItem(baseKey(user.id),JSON.stringify(data.data));if(data.updated_at)workspaceStorage.setItem(revisionKey(user.id),data.updated_at);return;}
 if(initial){workspaceStorage.setItem(key,JSON.stringify(initial));await pushLocalWorkspace(user,initial,{signal});}
}
async function enter(user){
 if(logoutRequested)return;
 const linked=linkedAccounts();
 if(linked&&linked[authSlot].id!==user.id)throw Error('سجّل الدخول باسم الحساب المختار، أو أزل الربط من هذا الجهاز.');
 const before=workspaceStorage.getItem(userKey(user.id));
 const cached=readCachedAccess(user.id);
 if(navigator.onLine){
  try{await checkAccess(user);rememberAccess(user);}
  catch(err){if(!cached?.active||isAccessDenied(err))throw err;applyCachedAccess(cached);needsReconnect=true;}
  try{if(!staffContext)await withSyncDeadline(signal=>prepareWorkspace(user,{signal}));}
  catch(err){const local=workspaceStorage.getItem(userKey(user.id));if(!readCachedAccess(user.id)?.active||!local)throw err;needsReconnect=true;}
 }else{
  if(!cached?.active)throw new Error('أول تسجيل دخول لهذا الحساب يحتاج إنترنت. بعده يشتغل على هذا الجهاز أوفلاين.');
  staffContext=cached.staffContext||null;isAdmin=!!cached.isAdmin;moduleType=['restaurant','wholesale','market','engineering','processor','yemen','simple','service','personal','generator','full'].includes(cached.moduleType)?cached.moduleType:'full';
 }
 if(logoutRequested)return;currentUser=user;window.HA_ACCOUNTING_IS_ADMIN=isAdmin;window.HA_ACCOUNTING_MODULE_TYPE=isAdmin?'full':moduleType;
 if(!setWorkspaceKey(user.id))return;
 showApp();if(staffContext){await window.HAStaff.refresh().catch(()=>{});return;}applySyncedWorkspace(user,(()=>{try{return stableJson(JSON.parse(before||'null'));}catch{return 'null';}})());
 try{if(user?.id)watchWorkspace(user);}catch(syncError){console.warn('تعذر تشغيل المزامنة المباشرة',syncError);}
 const company=(()=>{try{return JSON.parse(workspaceStorage.getItem(window.HA_ADMIN_DEMO?window.HA_ACCOUNTING_KEY:userKey(user.id))||'{}').company?.name;}catch{return'';}})();
 if(company)document.getElementById('companyShort').textContent=company;
}
form.addEventListener('submit',async e=>{
 e.preventDefault();loginBtn.disabled=true;showMessage('جارٍ التحقق من الحساب…');
 try{
  const {data,error}=await client.auth.signInWithPassword({email:loginEmail(document.getElementById('loginId').value),password:document.getElementById('loginPassword').value});
  if(error)throw new Error('المعرّف أو كلمة المرور غير صحيحة.');
  const linked=linkedAccounts();
  if(linked&&linked[authSlot].id!==data.user?.id){
   await client.auth.signOut({scope:'local'});
   throw Error('ادخل بالحساب المختار أو أزل ربط الحسابين للدخول بحساب آخر.');
  }
  document.getElementById('loginPassword').value='';
  await enter(data.user);if(!document.querySelector('.layout').classList.contains('authenticated'))showMessage('');
 }catch(err){if(isAccessDenied(err)&&currentUser)denyCachedAccess(currentUser,err);showMessage(err?.message||'تعذر التحقق من الحساب. إذا كان الحساب مسجلاً سابقاً، أعد المحاولة عند توفر الاتصال.');}
 finally{loginBtn.disabled=false;}
});
async function reconnectAccount(){
 if(adoptingCloud||!client||!currentUser||logoutRequested||!navigator.onLine||reconnectRunning)return;
 reconnectRunning=true;const user=currentUser;
 try{
  const {data,error}=await client.auth.getSession();if(error)throw error;
  if(!data?.session||data.session.user.id!==user.id)throw new Error('تعذر تجديد جلسة الاتصال. تبقى بيانات الحساب المحلي متاحة.');
  await checkAccess(data.session.user);if(logoutRequested||currentUser?.id!==user.id)return;rememberAccess(user);needsReconnect=false;showApp();if(staffContext){await window.HAStaff.refresh();return;}watchWorkspace(data.session.user);if(window.HA_ADMIN_DEMO)return;
  let local=null;try{local=JSON.parse(workspaceStorage.getItem(userKey(user.id))||'null');}catch{}
  if(local){const before=stableJson(local);let base=null;try{base=JSON.parse(workspaceStorage.getItem(baseKey(user.id))||'null');}catch{}const dirty=workspaceStorage.getItem(pendingKey(user.id))==='1'||(base&&stableJson(base)!==before);if(dirty)await pushLocalWorkspace(user,local);else await withSyncDeadline(signal=>prepareWorkspace(user,{signal}));applySyncedWorkspace(user,before);}
 }catch(err){
  if(logoutRequested)return;
  if(isAccessDenied(err)){denyCachedAccess(user,err);return;}
  needsReconnect=true;const cached=readCachedAccess(user.id);if(cached?.active){applyCachedAccess(cached);showApp();}showMessage('الاتصال بالخدمة غير مستقر؛ بقي الحساب والواجهة والبيانات محفوظة، وستُعاد المزامنة عند عودة الاتصال.');
 }finally{reconnectRunning=false;}
}
window.addEventListener('online',()=>{needsReconnect=true;reconnectAccount();});
function resumeAccountingSync(){
 if(document.visibilityState==='hidden'||!navigator.onLine||!currentUser||window.HA_ADMIN_DEMO)return;
 if(needsReconnect||staffContext||workspaceStorage.getItem(pendingKey(currentUser.id))==='1')reconnectAccount();
 else refreshWorkspaceOnResume?.();
}
window.addEventListener('pageshow',resumeAccountingSync);
document.addEventListener('visibilitychange',resumeAccountingSync);
setInterval(()=>{if(needsReconnect)resumeAccountingSync();},45000);
const adminDeleteStyles=document.createElement('style');adminDeleteStyles.textContent='#subscriberAdmin .admin-card{width:min(1000px,100%)}#subscriberAdmin .subscriber-row{grid-template-columns:repeat(auto-fit,minmax(110px,1fr))}#subscriberAdmin .subscriber-row [data-sub-delete]:hover{background:#ffdede}@media(max-width:700px){#subscriberAdmin .subscriber-row{grid-template-columns:1fr 1fr}#subscriberAdmin .subscriber-row button{grid-column:1/-1}}';document.head.appendChild(adminDeleteStyles);
document.getElementById('openAdmin').addEventListener('click',()=>{adminLayer.classList.add('open');adminLayer.setAttribute('aria-hidden','false');loadSubscribers();});
document.getElementById('closeAdmin').addEventListener('click',()=>{adminLayer.classList.remove('open');adminLayer.setAttribute('aria-hidden','true');});
async function adminCall(body){
 if(window.HA_ADMIN_DEMO)throw new Error('ارجع إلى حسابك الفعلي لإدارة المشتركين.');
 if(!navigator.onLine)throw new Error('إدارة الحسابات تحتاج اتصال بالإنترنت.');
 const sessionMessage='تعذر التحقق من جلسة الأدمن. سجّل خروج وادخل مرة ثانية.';
 const {data:sessionData,error:sessionError}=await client.auth.getSession();
 const session=sessionData?.session;
 if(sessionError||!session?.access_token||!session.user?.id)throw new Error(sessionMessage);
 const invoke=token=>client.functions.invoke('manage-subscribers',{
  body,
  headers:{Authorization:`Bearer ${token}`},
 });
 let result=await invoke(session.access_token);
 if(result.error?.context?.status===401){
  const {data:refreshData,error:refreshError}=await client.auth.refreshSession();
  const renewed=refreshData?.session;
  if(refreshError||!renewed?.access_token||renewed.user?.id!==session.user.id)throw new Error(sessionMessage);
  result=await invoke(renewed.access_token);
 }
 if(result.error){
  const response=result.error.context;
  if(response?.status===401)throw new Error(sessionMessage);
  if(response?.status===403)throw new Error('إدارة الحسابات متاحة للأدمن الرئيسي فقط.');
  if(response?.status===404)throw new Error('خدمة إدارة الحسابات غير متاحة حالياً.');
  if(response?.status>=500)throw new Error('صار خطأ بخدمة إدارة الحسابات. جرّب مرة ثانية.');
  let detail;
  try{detail=await response?.json();}catch{}
  if(detail?.error==='id_format')throw new Error('تأكد من صيغة معرّف تسجيل الدخول.');
  if(detail?.error==='password_too_short')throw new Error('كلمة المرور قصيرة. لازم تكون 10 أحرف على الأقل.');
  throw new Error(typeof detail?.error==='string'?detail.error:'تعذر الاتصال بخدمة إدارة الحسابات. جرّب مرة ثانية.');
 }
 if(result.data?.error)throw new Error(result.data.error);
 return result.data;
}
const moduleOptions=(selected='full')=>{const options=[['market','أسواق / تجزئة'],['engineering','الهندسة المعمارية'],['processor','المعالجات'],['yemen','الورشة الصناعية'],['simple','واجهة بسيطة'],['service','مركز صيانة واستبدال'],['personal','حسابات شخصية'],['full','نشاط آخر · كل الأقسام']];const retired={restaurant:'مطعم · تعيين سابق',wholesale:'جملة · تعيين سابق',generator:'مولدة كهرباء · تعيين سابق'};if(retired[selected])options.unshift([selected,retired[selected]]);return options.map(([value,label])=>`<option value="${value}" ${value===(selected||'full')?'selected':''}>${label}</option>`).join('')};async function loadSubscribers(){const box=document.getElementById('subscriberList');box.innerHTML='<p class="hint">جارٍ تحميل الحسابات…</p>';adminMsg('');try{const result=await adminCall({action:'list'});box.innerHTML=(result.users||[]).map(u=>`<div class="subscriber-row"><b>${escapeHtml(u.login_id)}</b><span class="subscriber-status ${u.active?'':'off'}">${u.active?'فعال':'موقوف'}</span><span>${u.expires_at?new Date(u.expires_at).toLocaleDateString('ar-IQ'):'بدون انتهاء'}</span><select data-sub-module="${escapeHtml(u.user_id)}" aria-label="نوع نشاط ${escapeHtml(u.login_id)}">${moduleOptions(u.module_type)}</select><label>حد الموظفين<input type="number" min="0" max="100" step="1" data-sub-limit="${escapeHtml(u.user_id)}" value="${Number(u.staff_limit)||0}" aria-label="عدد موظفي ${escapeHtml(u.login_id)}"></label><button type="button" data-sub-save-module="${escapeHtml(u.user_id)}">حفظ النشاط والعدد</button><button type="button" data-sub-user="${escapeHtml(u.user_id)}" data-sub-active="${!u.active}">${u.active?'إيقاف':'تفعيل'}</button><button type="button" data-sub-delete="${escapeHtml(u.user_id)}" data-sub-name="${escapeHtml(u.login_id)}" style="background:#ffeded;color:#a32626">حذف الحساب</button></div>`).join('')||'<p class="empty">ماكو حسابات مشتركين بعد.</p>';}catch(err){box.innerHTML='';adminMsg(err.message);}}
function escapeHtml(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const createSubscriberForm=document.getElementById('createSubscriber');const generatorFields=()=>{const show=createSubscriberForm.elements.moduleType.value==='generator';document.getElementById('generatorNameField')?.classList.toggle('hidden',!show);document.getElementById('generatorOwnerField')?.classList.toggle('hidden',!show);};createSubscriberForm.elements.moduleType.addEventListener('change',generatorFields);createSubscriberForm.addEventListener('reset',()=>setTimeout(generatorFields,0));generatorFields();createSubscriberForm.addEventListener('submit',async e=>{e.preventDefault();const f=e.currentTarget,d=new FormData(f);adminMsg('جارٍ إنشاء الحساب…');try{const result=await adminCall({action:'create',loginId:d.get('loginId'),password:d.get('password'),expiresAt:d.get('expiresAt')||null,moduleType:d.get('moduleType')||'full',staffLimit:Number(d.get('staffLimit')||0),generatorName:d.get('generatorName')||null,generatorOwner:d.get('generatorOwner')||null});f.reset();await loadSubscribers();adminMsg(`تم إنشاء الحساب ${result.user.login_id}. أرسل له المعرّف وكلمة المرور الآن واحفظهما بمكان آمن.`,true);}catch(err){adminMsg(err.message);}});
document.getElementById('subscriberList').addEventListener('click',async e=>{const del=e.target.closest('[data-sub-delete]');if(del){const name=del.dataset.subName||'هذا الحساب';if(!confirm(`حذف حساب «${name}» نهائياً؟ سيتم حذف تسجيل الدخول والاشتراك وبياناته السحابية، ولا يمكن التراجع.`))return;del.disabled=true;adminMsg(`جارٍ حذف حساب ${name}…`);try{const result=await adminCall({action:'delete',userId:del.dataset.subDelete});await loadSubscribers();adminMsg(result.warning||`تم حذف حساب ${name} نهائياً.`,true);}catch(err){adminMsg(err.message);del.disabled=false;}return;}const saveModule=e.target.closest('[data-sub-save-module]');if(saveModule){const userId=saveModule.dataset.subSaveModule,moduleType=document.querySelector(`[data-sub-module="${CSS.escape(userId)}"]`)?.value;saveModule.disabled=true;try{const staffLimit=Number(document.querySelector(`[data-sub-limit="${CSS.escape(userId)}"]`)?.value);if(!Number.isInteger(staffLimit)||staffLimit<0||staffLimit>100)throw Error('عدد الموظفين من 0 إلى 100.');await adminCall({action:'update',userId,moduleType,staffLimit});await loadSubscribers();adminMsg('تم حفظ نشاط المشترك وعدد الموظفين المسموح.',true);}catch(err){adminMsg(err.message);saveModule.disabled=false;}return;}const b=e.target.closest('[data-sub-user]');if(!b)return;try{await adminCall({action:'update',userId:b.dataset.subUser,active:b.dataset.subActive==='true'});await loadSubscribers();adminMsg('تم تحديث حالة الحساب.',true);}catch(err){adminMsg(err.message);}});
(async()=>{
 const restored=startOfflineFromCache();
 if(!navigator.onLine){if(!restored){hideApp();showMessage('أول تسجيل دخول لهذا الحساب يحتاج إنترنت.');}return;}
 try{
  const {data,error}=await client.auth.getSession();if(error)throw error;const session=data?.session;
  if(linkedAccounts()&&session){
   const {data:verified,error:verifyError}=await client.auth.getUser();
   if(verifyError||verified?.user?.id!==linkedAccounts()?.[authSlot]?.id){hideApp();showMessage('انتهت جلسة الحساب المحفوظة. سجّل الدخول بالحساب المختار مرة ثانية.');return;}
  }
  if(!session){if(restored){needsReconnect=true;return;}hideApp();return;}
  try{await enter(session.user);}catch(err){if(isAccessDenied(err)){denyCachedAccess(session.user,err);return;}if(!restored&&!startOfflineFromCache()){hideApp();showMessage(err.message||'تعذر التحقق من الاشتراك.');}else{needsReconnect=true;showMessage('تعذر الاتصال حالياً؛ بقيت الواجهة والبيانات المحلية متاحة.');}}
 }catch(err){if(!restored&&!startOfflineFromCache()){hideApp();showMessage('تعذر استعادة جلسة الدخول. حاول عند توفر الاتصال.');}else{needsReconnect=true;showMessage('الاتصال غير مستقر؛ بقي الحساب مفتوحاً بالبيانات المحفوظة.');}}
})();
})();
