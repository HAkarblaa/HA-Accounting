/* Engineering upgrade uses canonical engineering arrays, never the processor book. */
(()=>{'use strict';if(window.HAEngineeringUpgrade)return;
const clone=x=>JSON.parse(JSON.stringify(x)),fail=m=>{throw Error(m)},rnd=n=>Math.round((Number(n)+Number.EPSILON)*100)/100,esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),num=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(+n||0),B=()=>window.HA_ENGINEERING_BRIDGE;
function date(d,today){if(!/^\d{4}-\d{2}-\d{2}$/.test(d)||!Number.isFinite(Date.parse(d))||new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d||d>today)fail('اختر تاريخاً صحيحاً لا يتجاوز اليوم.');return d;}
function amount(v,min=0,precision=2){const n=Number(v);if(!Number.isFinite(n)||n<min||n>1e11||Math.abs(n*10**precision-Math.round(n*10**precision))>.001)fail('تحقق من المبلغ أو الكمية ودقتها.');return n;}
function sync(m){m.batches=m.batches||[];m.qty=m.batches.reduce((n,b)=>n+Math.max(0,+b.qty||0),0);const last=m.batches.filter(b=>b.qty>0).slice().sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt-b.createdAt).at(-1);if(last)m.cost=last.unitCost;}
function consume(m,qty){const layers=[];let left=qty;for(const b of (m.batches||[]).slice().sort((a,b)=>a.date.localeCompare(b.date)||a.createdAt-b.createdAt)){const take=Math.min(left,Math.max(0,+b.qty||0));if(take){b.qty-=take;left-=take;layers.push({batchId:b.id,qty:take,unitCost:b.unitCost});}if(left<.000001)break;}if(left>.000001)fail('المخزون لا يكفي للمنتج '+m.name);sync(m);return layers;}
function schedule(total,count,first){const cents=Math.round(total*100),base=Math.floor(cents/count),anchor=new Date(first+'T12:00:00Z');return Array.from({length:count},(_,i)=>{const t=new Date(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+i,1,12)),last=new Date(Date.UTC(t.getUTCFullYear(),t.getUTCMonth()+1,0)).getUTCDate();t.setUTCDate(Math.min(anchor.getUTCDate(),last));return{dueDate:t.toISOString().slice(0,10),amount:(base+(i<cents%count?1:0))/100,paid:0};});}
const paymentRoles=[['عامل','worker'],['أسطة','foreman'],['مهندس','engineer'],['مندوب','representative'],['مقاول','contractor']];
const paymentPurposes=['شراء مواد','تأجير الآليات','أجور عمل','نقل','صيانة'];
const paymentSavedFields={role:'roles',purpose:'purposes',label:'labels',reference:'references',memo:'memoTemplates'};
const paymentLabels=['مواد','أسطة','مصروف','نقل','إيجار','أجور','سلفة','صيانة'];
const paymentText=(value,max=100)=>String(value??'').trim().slice(0,max);
const paymentName=value=>paymentText(value).normalize('NFKC').toLocaleLowerCase('ar');
const paymentRoleKey=value=>paymentText(value,1000).normalize('NFKC').toLocaleLowerCase('ar').replace(/[أإآٱ]/g,'ا').replace(/ة/g,'ه');
const paymentRole=value=>paymentRoles.find(([label,key])=>key===value||paymentRoleKey(label)===paymentRoleKey(value));

const paymentRows=value=>Array.isArray(value)?value.filter(row=>row&&typeof row==='object'):[];
function paymentPersonRows(m,projectId){
 const belongs=row=>!row.projectId||row.projectId===projectId;
 return [...paymentRows(m.payees).filter(belongs),...paymentRows(m.representatives).filter(belongs).map(row=>({...row,type:'representative'})),
  ...paymentRows(m.contacts).filter(belongs).filter(row=>row.kind==='supplier')]
  .sort((a,b)=>Number(!!b.projectId)-Number(!!a.projectId));
}
function paymentChangeInvoice(m,voucher,remove=false){
 const invoice=m.transactions.find(t=>t.type==='material_purchase'&&t.id===voucher.purchaseInvoiceId);
 if(!invoice||(invoice.projectId||'')!==voucher.projectId)fail('الفاتورة غير موجودة ضمن المشروع المختار.');
 if((m.locked||[]).includes(invoice.id))fail('الفاتورة مرتبطة بمرتجع. راجع المرتجع قبل تعديل دفعتها.');
 const payments=invoice.payments?.length?invoice.payments.slice():dsPaymentOpening(invoice);
 const existing=payments.filter(row=>row.voucherId===voucher.id);
 if(remove){
  if(!existing.length||(+invoice.paidAmount||0)<voucher.amount-.001||Math.abs(existing.reduce((n,p)=>n+(+p.amount||0),0)-voucher.amount)>.001)fail('دفعة الفاتورة تغيّرت؛ راجع الفاتورة قبل المتابعة.');
  invoice.payments=payments.filter(row=>row.voucherId!==voucher.id);
  invoice.paidAmount=rnd(+invoice.paidAmount-voucher.amount);
  for(const entry of existing.flatMap(row=>row.installmentParts||[])){
   const installment=invoice.installments?.[entry.index];
   if(!installment||(+installment.paid||0)<entry.amount-.001)fail('تغيّر جدول الأقساط؛ تعذر عكس الدفعة.');
   installment.paid=rnd((+installment.paid||0)-entry.amount);
  }
 }else{
  const due=Math.max(0,(+invoice.amount||0)-(+invoice.paidAmount||0));
  if(existing.length||voucher.date<invoice.date||voucher.amount>due+.001)fail('راجع تاريخ الدفعة أو مبلغها مقارنة بمتبقي الفاتورة.');
  let left=voucher.amount;
  const installmentParts=[];
  for(const [index,installment] of (invoice.installments||[]).entries()){
   const take=rnd(Math.min(left,Math.max(0,(+installment.amount||0)-(+installment.paid||0))));
   if(take>0){installment.paid=rnd((+installment.paid||0)+take);installmentParts.push({index,amount:take});left=rnd(left-take);}
  }
  const parts=voucher.parts?.length?voucher.parts:[{amount:voucher.amount,paymentChannel:voucher.paymentChannel}];
  invoice.payments=[...payments,...parts.map((part,index)=>({voucherId:voucher.id,date:voucher.date,amount:part.amount,
   paymentChannel:part.paymentChannel,installmentParts:index===0?installmentParts:[]}))];
  invoice.paidAmount=rnd((+invoice.paidAmount||0)+voucher.amount);
 }
 const channels=new Set(invoice.payments.filter(row=>+row.amount>0).map(row=>row.paymentChannel||'cash'));
 invoice.paymentChannel=channels.size>1?'mixed':[...channels][0]||'cash';
}
function paymentAllocations(record){
 return record.purchaseAllocations?.length?record.purchaseAllocations:record.purchaseInvoiceId?
  [{invoiceId:record.purchaseInvoiceId,amount:record.amount}]:[];
}
function paymentApplyAllocations(m,record,remove=false){
 for(const row of paymentAllocations(record))paymentChangeInvoice(m,{...record,purchaseInvoiceId:row.invoiceId,
  amount:row.amount,parts:row.parts},remove);
}
function dsPaymentOpening(invoice){
 return +invoice.paidAmount>0?[{date:invoice.date,amount:+invoice.paidAmount,paymentChannel:invoice.paymentChannel==='bank'?'bank':'cash',invoicePayment:true}]:[];
}
function paymentAttachment(value){
 if(!value?.data)return null;
 const data=String(value.data);
 if(data.length>330000||!/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(data))fail('الصورة أكبر من الحجم المسموح أو نوعها غير مدعوم.');
 return {name:paymentText(value.name,100)||'وصل',data};
}
function saveEngineeringPayment(m,v,old,{today,uid,now,unique,audit}){
 const draftId=paymentText(v.draftId);
 const draft=draftId&&m.paymentDrafts.find(row=>row.id===draftId);
 if(draftId&&(!draft||JSON.stringify(draft)!==v.draftRevision))fail('مسودة السند تغيّرت أو تم ترحيلها. افتح السجل من جديد.');
 if(v.id&&(!old||!['expense','purchase_payment'].includes(old.type)||v.revision!==JSON.stringify(old)))fail('السند تغيّر؛ أعد فتحه.');
 if(old&&((m.locked||[]).includes(old.id)||old.invoiceId))fail('السند مرتبط بحركة أخرى؛ راجع أصل الحركة قبل تعديله.');
 const total=amount(v.amount,.01),d=date(v.date||today,today),projectId=paymentText(v.projectId);
 if(projectId&&!m.projects.some(p=>p.id===projectId))fail('المشروع غير موجود.');
 const paymentType=['supplier','expense','labor'].includes(v.paymentType)?v.paymentType:'';
 const split=Array.isArray(v.allocations)?v.allocations.filter(row=>row?.invoiceId&&row.amount!==''):[];
 const raw=split.length?split:v.purchaseInvoiceId?[{invoiceId:v.purchaseInvoiceId,amount:total}]:[];
 if(raw.length&&paymentType&&paymentType!=='supplier')fail('توزيع الفواتير متاح لتسديد المورد.');
 if(raw.length>100||new Set(raw.map(row=>String(row.invoiceId))).size!==raw.length)fail('اختر الفاتورة مرة واحدة لكل سند.');
 const linked=raw.map(row=>{
  const invoice=m.transactions.find(t=>t.id===row.invoiceId&&t.type==='material_purchase'&&!t.sharedReturnId);
  if(!invoice||(invoice.projectId||'')!==projectId)fail('اختر فواتير من المشروع نفسه.');
  return {invoice,value:amount(row.amount,.01)};
 });
 if(linked.length&&rnd(linked.reduce((n,row)=>n+row.value,0))!==total)fail('مجموع توزيع الفواتير لازم يطابق مبلغ السند.');
 const supplier=linked[0]&&(linked[0].invoice.party||linked[0].invoice.supplier||'');
 if(linked.length>1&&(!supplier||linked.some(row=>paymentName(row.invoice.party||row.invoice.supplier)!==paymentName(supplier))))
  fail('وزّع الدفعة على فواتير المورد نفسه.');
 if(supplier&&v.party&&paymentName(v.party)!==paymentName(supplier))fail('اسم المستلم لازم يطابق المورد في الفواتير المختارة.');
 const purchaseInvoiceId=linked[0]?.invoice.id||'',invoice=linked[0]?.invoice;
 const materialId=paymentText(v.materialId),material=materialId&&m.materials.find(row=>row.id===materialId);
 if(materialId&&!material)fail('المادة غير موجودة.');
 const payee=paymentText(supplier||v.party),role=paymentRole(v.role)?.[0]||paymentText(v.role),roleType=paymentRole(role)?.[1];
 const type=roleType||role||'other';
 let person=paymentPersonRows(m,projectId).find(row=>paymentName(row.name)===paymentName(payee)&&(!role||row.type===type));
 if(payee&&projectId&&!supplier&&!person){
  person={id:uid(),name:payee,type,projectId,phone:'',phones:[],note:''};
  (type==='representative'?m.representatives:m.payees).push(person);
 }
 const sourceSplit=v.cashAmount!==''&&v.cashAmount!=null||v.bankAmount!==''&&v.bankAmount!=null;
 const cashAmount=sourceSplit?amount(v.cashAmount||0):v.paymentChannel==='bank'?0:total;
 const bankAmount=sourceSplit?amount(v.bankAmount||0):v.paymentChannel==='bank'?total:0;
 if(rnd(cashAmount+bankAmount)!==total)fail('مجموع الصندوق والمصرف لازم يطابق مبلغ السند.');
 const channel=cashAmount&&bankAmount?'mixed':bankAmount?'bank':'cash';
 let cashLeft=cashAmount;
 const purchaseAllocations=linked.map(({invoice,value})=>{
  const cash=rnd(Math.min(cashLeft,value));cashLeft=rnd(cashLeft-cash);
  const bank=rnd(value-cash);
  return {invoiceId:invoice.id,number:invoice.number,amount:value,parts:[
   ...(cash?[{amount:cash,paymentChannel:'cash'}]:[]),...(bank?[{amount:bank,paymentChannel:'bank'}]:[])]};
 });
 const label=paymentText(v.label,35);
 if(label&&/[^\p{L}\p{M}]/u.test(label))fail('السبب المختصر يكون كلمة واحدة من الحروف.');
 const number=paymentText(v.number)||old?.number||unique('ENG-PV');
 if(m.transactions.some(row=>row.id!==old?.id&&row.number===number))fail('رقم السند مستخدم.');
 const record={...(old||{}),id:old?.id||uid(),number,type:purchaseInvoiceId?'purchase_payment':'expense',isReceipt:false,
  projectId,optionalVoucher:true,...stageLink(m.projects,v,old),date:d,party:'',payee,payeeId:person?.id||'',payeeRole:role,
  category:paymentText(v.category,120),paymentType,paymentLabel:label,materialId,materialName:material?.name||paymentText(v.materialName),
  reference:paymentText(v.reference,80),attachment:paymentAttachment(v.attachment),purchaseInvoiceId,
  purchaseInvoiceNumber:invoice?.number||'',purchaseAllocations,amount:total,paidAmount:total,
  paymentMode:purchaseInvoiceId?'purchase_payment':paymentType==='labor'&&v.laborKind==='advance'?'advance':'cash',
  paymentChannel:channel,payments:[...(cashAmount?[{date:d,amount:cashAmount,paymentChannel:'cash'}]:[]),
   ...(bankAmount?[{date:d,amount:bankAmount,paymentChannel:'bank'}]:[])],memo:paymentText(v.memo,1000),createdAt:old?.createdAt||now};
 if(!old&&/^ha-batch-[a-z0-9-]{15,95}$/.test(String(v.assistantBatchKey||'')))record.assistantBatchKey=v.assistantBatchKey;
 if(!old&&v.companyHeaderOverride)record.companyHeaderOverride=v.companyHeaderOverride;
 if(old)paymentApplyAllocations(m,old,true);
 paymentApplyAllocations(m,record);
 if(old){audit(record,old);m.transactions=m.transactions.map(row=>row.id===old.id?record:row);}
 else m.transactions.unshift(record);
 if(draft)m.paymentDrafts=m.paymentDrafts.filter(row=>row.id!==draft.id);
 return m;
}
function engineeringPaymentAddOption(m,input,uid){
 const name=paymentText(input.name,input.option==='memo'?1000:input.option==='label'?35:input.option==='reference'?80:100);
 if(!name)fail('اكتب الاسم أولاً.');
 const project=m.projects.find(row=>row.id===input.projectId);
 const stage=project?.constructionStages?.find(row=>row.id===input.stageId);
 const add=(list,row)=>{
  const existing=list.find(p=>paymentName(p.name)===paymentName(name));
  if(existing)return existing;
  const entry={id:uid(),name,...row};list.push(entry);return entry;
 };
 if(input.option==='project')add(m.projects,{owner:'',contractValue:0});
 else if(input.option==='stage'){
  if(!project)fail('اختَر أو أضف المشروع أولاً.');
  add(project.constructionStages ||= [],{percent:0,items:[]});
 }else if(input.option==='detail'){
  if(!stage)fail('اختَر أو أضف المرحلة أولاً.');
  add(stage.items ||= [],{percent:0});
 }else if(input.option==='owner'){
  if(!project)fail('اختَر أو أضف المشروع أولاً.');
  project.owner=name;
 }else if(input.option==='material')add(m.materials,{unit:'وحدة',qty:0,cost:0,salePrice:0,batches:[]});
 else if(Object.prototype.hasOwnProperty.call(paymentSavedFields,input.option)){
  if(input.option==='label'&&/[^\p{L}\p{M}]/u.test(name))fail('السبب المختصر كلمة واحدة.');
  const key=paymentSavedFields[input.option];
  const saved=m.paymentOptions[key];
  const list=m.paymentOptions[key]=Array.isArray(saved)?saved:typeof saved==='string'&&saved?[saved]:[];
  const equal=(left,right)=>paymentRoleKey(left)===paymentRoleKey(right);
  if(!list.some(value=>equal(value,name)))list.push(name);
 }else if(input.option==='person'){
  const role=paymentText(input.role),type=paymentRole(role)?.[1]||role||'other';
  const list=type==='representative'?m.representatives:m.payees,projectId=project?.id||'';
  if(!list.some(row=>(row.projectId||'')===projectId&&row.type===type&&paymentName(row.name)===paymentName(name))){
   list.push({id:uid(),name,type,projectId,phone:'',phones:[],note:''});
  }
 }else fail('هذا الخيار غير متاح.');
 return m;
}

function apply(source,command,env){const m=clone(source),v=clone(command.input||{}),today=env.today,uid=env.uid,now=env.now||Date.now();m.quotes=m.quotes||[];m.writeoffs=m.writeoffs||[];const old=(command.type==='quote'?m.quotes:m.transactions).find(t=>t.id===v.id),beforeRecord=old?clone(old):null;function unique(prefix){let n=m.transactions.length+m.quotes.length+m.writeoffs.length+(m.deletedRecords||[]).length+1,s;do{s=prefix+'-'+String(n++).padStart(5,'0')}while(m.transactions.some(t=>t.number===s)||m.quotes.some(t=>t.number===s)||m.writeoffs.some(t=>t.number===s));return s;}function audit(target,before){const snapshot=o=>{const {editHistory,...rest}=o||{};return clone(rest)};target.editHistory=target.editHistory||[];target.editHistory.push({id:uid(),at:now,date:today,before:snapshot(beforeRecord||before),after:snapshot(target),reason:'تعديل بيانات الهندسة'});}
 m.paymentOptions ||= {};m.paymentDrafts ||= [];m.payees ||= [];m.representatives ||= [];
 if(command.type==='payment-option')return engineeringPaymentAddOption(m,v,uid);
 if(command.type==='payment-voucher')return saveEngineeringPayment(m,v,old,{today,uid,now,unique,audit});
 if(command.type==='payment-voucher-remove'){
  if(!old||old.type!=='purchase_payment'||(m.locked||[]).includes(old.id))fail('سند الدفع المرتبط غير متاح.');
  paymentApplyAllocations(m,old,true);
  m.transactions=m.transactions.filter(row=>row.id!==old.id);
  return m;
 }
 if(['payment-draft','payment-draft-delete'].includes(command.type)){
  const previous=m.paymentDrafts.find(row=>row.id===v.id);
  if(!v.id||previous&&JSON.stringify(previous)!==v.revision||!previous&&v.revision)fail('المسودة تغيّرت. أعد فتحها.');
  if(command.type==='payment-draft-delete')m.paymentDrafts=m.paymentDrafts.filter(row=>row.id!==v.id);
  else{
   const vals={};
   for(const key of ['project','stage','detail','role','person','purpose','material','amount','date','number','memo','reference','paymentChannel','purchaseInvoiceId','projectId','stageId','stageItemId','label','paymentType','laborKind','cashAmount','bankAmount'])
    vals[key]=paymentText(v.values?.[key],key==='memo'?1000:120);
   vals.attachment=paymentAttachment(v.values?.attachment);
   vals.allocations=(Array.isArray(v.values?.allocations)?v.values.allocations:[]).slice(0,100).map(row=>({invoiceId:paymentText(row.invoiceId),amount:paymentText(row.amount,32)}));
   const draft={id:v.id,values:vals,updatedAt:now};
   m.paymentDrafts=previous?m.paymentDrafts.map(row=>row.id===v.id?draft:row):[draft,...m.paymentDrafts];
  }
  return m;
 }
 if(command.type==='invoice'&&v.dateOnly&&old?.payments?.some(row=>row.voucherId&&row.date<v.date))
  fail('تاريخ الفاتورة لازم يكون بتاريخ السند المرتبط أو قبله.');
 if(command.type==='delete'&&old?.type==='purchase_payment')fail('احذف سند الدفع من تفاصيله حتى تنعكس دفعة الفاتورة.');
 if(old?.payments?.some(row=>row.voucherId)&&(command.type==='delete'||command.type==='invoice'&&!v.dateOnly))
  fail('الفاتورة عليها سند دفع مرتبط. عدّل أو احذف السند قبل تعديل مبالغ الفاتورة.');
 if(command.type==='invoice'&&v.newMaterials?.length){const ids=new Map();for(const n of v.newMaterials.filter(n=>(v.items||[]).some(i=>i.materialId===n.id))){const name=String(n.name||'').trim();if(!name||m.materials.some(p=>p.name.trim().toLocaleLowerCase()===name.toLocaleLowerCase()))fail('اسم المنتج الجديد فارغ أو مكرر.');if(n.barcode&&m.materials.some(p=>p.barcode===n.barcode))fail('الباركود مكرر.');const id=uid();ids.set(n.id,id);m.materials.push({id,name,unit:String(n.unit||'وحدة'),cost:amount(n.cost),salePrice:amount(n.salePrice),barcode:String(n.barcode||''),categoryId:'',expiryDate:n.expiryDate||'',qty:0,batches:[]});}v.items=(v.items||[]).map(i=>({...i,materialId:ids.get(i.materialId)||i.materialId}));}
 if(command.type==='layout'){m.layout=clone(v);return m;}
 if(command.type==='construction-link'){
  if(!old||old.projectId!==v.projectId||!['material_purchase','material_sale','receipt','expense','purchase_payment'].includes(old.type))fail('المستند لا يتبع المشروع.');
  if((old.stageId||'')!==v.previousStageId||(old.stageItemId||'')!==v.previousStageItemId)fail('تغيّر ربط المستند؛ أعد فتحه.');
  const links=stageLink(m.projects,v,old);
  if((old.stageId||'')!==links.stageId||(old.stageItemId||'')!==links.stageItemId){Object.assign(old,links);audit(old,beforeRecord);}
  return m;
 }
 if(command.type==='material'){const existing=m.materials.find(p=>p.id===v.id),name=String(v.name||'').trim();if(!name||m.materials.some(p=>p.id!==v.id&&p.name.trim().toLocaleLowerCase()===name.toLocaleLowerCase()))fail('اسم المنتج فارغ أو مكرر.');if(v.expiryDate)date(v.expiryDate,'9999-12-31');if(v.barcode&&m.materials.some(p=>p.id!==v.id&&p.barcode===String(v.barcode).trim()))fail('الباركود مستخدم لمنتج آخر.');const data={name,unit:String(v.unit||'وحدة'),categoryId:v.categoryId||'',cost:amount(v.cost),salePrice:amount(v.salePrice),barcode:String(v.barcode||'').trim(),expiryDate:v.expiryDate||''};if(existing){Object.assign(existing,data);sync(existing);}else{const qty=amount(v.qty,0,3),id=uid(),p={id,...data,batches:qty?[{id:'eng-opening-'+id,qty,purchasedQty:qty,unitCost:data.cost,date:today,reference:'رصيد افتتاحي',opening:true,createdAt:now}]:[]};sync(p);m.materials.push(p);}return m;}
 if(command.type==='delete'){if(!old)fail('السجل غير موجود.');if((m.locked||[]).includes(old.id))fail('الأصل مرتبط بمرتجع محفوظ.');if(old.type.startsWith('material_')&&!old.directSale){const ids=new Set((old.items||[]).map(i=>i.materialId));if(m.transactions.some(t=>t.id!==old.id&&(t.date>old.date||t.date===old.date&&t.createdAt>old.createdAt)&&(t.items||[]).some(i=>ids.has(i.materialId)))||m.writeoffs.some(w=>ids.has(w.materialId)&&(w.date>old.date||w.date===old.date&&w.createdAt>old.createdAt)))fail('عالج أحدث حركة مخزون أولاً.');for(const i of old.items){const p=m.materials.find(p=>p.id===i.materialId);if(!p)fail('المادة الأصلية مفقودة.');if(old.type==='material_purchase'){const b=p.batches.find(b=>b.id===i.batchId);if(!b||Math.abs(b.qty-b.purchasedQty)>.000001)fail('دفعة الشراء مستخدمة.');p.batches=p.batches.filter(b=>b.id!==i.batchId);}else{if(!i.costLayers?.length)fail('طبقات كلفة الفاتورة القديمة غير متوفرة.');for(const l of i.costLayers){const b=p.batches.find(b=>b.id===l.batchId);if(!b)fail('دفعة الكلفة الأصلية مفقودة.');b.qty+=l.qty;}}sync(p);}}m.deletedRecords=m.deletedRecords||[];m.deletedRecords.push({id:uid(),at:now,record:clone(old)});m.transactions=m.transactions.filter(t=>t.id!==old.id);return m;}
 if(command.type==='invoice'||command.type==='quote'){
  const d=date(v.date,today),purchase=v.kind==='purchase';if(v.projectId&&!m.projects.some(p=>p.id===v.projectId))fail('المشروع غير موجود.');if(old&&v.revision!==JSON.stringify(old))fail('تغيرت الفاتورة؛ أعد فتحها.');if(old&&v.dateOnly){if((m.returnDates||{})[old.id]&&d>m.returnDates[old.id])fail('تاريخ الفاتورة لا يصير بعد مرتجعها.');const before={number:old.number,date:old.date,amount:old.amount,paidAmount:old.paidAmount,paymentMode:old.paymentMode};for(const p of old.payments||[])if(p.date===old.date&&p.invoicePayment)p.date=d;old.date=d;audit(old,before);return m;}if(old&&(m.locked||[]).includes(old.id))fail('الفاتورة مرتبطة بمرتجع. عدل المرتجع من سجله؛ تبقى معلومات الأصل محفوظة.');
  const affected=new Set([...(old?.items||[]).map(i=>i.materialId),...(v.items||[]).map(i=>i.materialId)].filter(Boolean));if(old&&command.type==='invoice'&&!old.directSale){if(m.transactions.some(t=>t.id!==old.id&&t.type.startsWith('material_')&&(t.date>old.date||t.date===old.date&&t.createdAt>old.createdAt)&&(t.items||[]).some(i=>affected.has(i.materialId)))||m.writeoffs.some(t=>(t.date>old.date||t.date===old.date&&t.createdAt>old.createdAt)&&affected.has(t.materialId)))fail('توجد حركة مواد لاحقة؛ صحح الأحدث أولاً لحماية دفعات الكلفة.');for(const i of old.items||[]){const p=m.materials.find(p=>p.id===i.materialId);if(!p)fail('مادة أصل الفاتورة غير موجودة.');if(old.type==='material_purchase'){const b=p.batches.find(b=>b.id===i.batchId);if(!b||Math.abs(b.qty-b.purchasedQty)>.000001)fail('دفعة الشراء مستخدمة؛ لا يمكن إعادة كتابة كلفتها.');p.batches=p.batches.filter(b=>b.id!==i.batchId);}else{if(!i.costLayers?.length)fail('فاتورة قديمة بلا طبقات كلفة؛ استخدم كشفها بدلاً من تعديل موادها.');for(const l of i.costLayers){const b=p.batches.find(b=>b.id===l.batchId);if(!b)fail('دفعة أصلية مفقودة.');b.qty+=l.qty;}}sync(p);}}
  const currency=v.currency==='USD'?'USD':'IQD',rate=currency==='USD'?amount(v.exchangeRate,.000001,6):1,items=(v.items||[]).map(i=>{const p=m.materials.find(p=>p.id===i.materialId);if(!v.directSale&&!p)fail('اختر المنتج من القائمة.');if(i.expiryDate)date(i.expiryDate,'9999-12-31');return{materialId:v.directSale?'':p.id,name:v.directSale?String(i.name||'').trim():p.name,unit:p?.unit||'قطعة',qty:amount(i.qty,.001,3),currencyPrice:amount(i.price),price:rnd(amount(i.price)*rate),expiryDate:i.expiryDate||'',cost:v.directSale?rnd(amount(i.cost)*rate):0,...(v.directSale?{directSale:true}:{})}});if(!items.length||items.some(i=>!i.name))fail('أضف المنتجات وأسماءها.');const sub=rnd(items.reduce((n,i)=>n+i.qty*i.currencyPrice,0)),discount=amount(v.discount),taxRate=amount(v.taxRate);if(discount>sub||taxRate>100)fail('الخصم أو الضريبة غير صحيح.');const tax=rnd((sub-discount)*taxRate/100),delivery=amount(v.deliveryFee),separate=!!old?.deliverySeparate,foreignAmount=rnd(sub-discount+tax+(separate?0:delivery));if(foreignAmount<=0)fail('قيمة الفاتورة يجب أن تكون موجبة.');const total=rnd(foreignAmount*rate),goods=rnd((sub-discount+tax)*rate),mode=['cash','credit','installment'].includes(v.paymentMode)?v.paymentMode:'credit',status=v.deliveryPaymentStatus||'invoice',min=status==='paid'&&!separate?delivery:0,max=foreignAmount-(status==='credit'&&!separate?delivery:0),foreignPaid=mode==='cash'?max:Math.min(max,amount(v.paidAmount));if(foreignPaid<min-.001)fail('راجع المدفوع وحالة التوصيل.');const paid=rnd(foreignPaid*rate);let installments=[];const first=v.firstDue||d;if(mode==='installment'){date(first,'9999-12-31');const count=amount(v.installmentCount,1,0);if(count>60)fail('عدد الأقساط بحد أقصى 60.');if(first<d)fail('استحقاق القسط لا يسبق الفاتورة.');installments=schedule(Math.max(0,total-paid),count,first);}else if((mode==='credit'||status==='credit')&&max>foreignPaid){date(first,'9999-12-31');if(first<d)fail('الاستحقاق لا يسبق الفاتورة.');}
  const number=String(v.number||'').trim()||unique(command.type==='quote'?'ENG-Q':purchase?'ENG-PUR':'ENG-SAL');if(m.transactions.some(t=>t.id!==v.id&&t.number===number)||command.type==='quote'&&m.quotes.some(q=>q.id!==old?.id&&q.number===number))fail('رقم الفاتورة مستخدم.');const record={...(old||{}),id:old?.id||uid(),number,type:purchase?'material_purchase':'material_sale',date:d,projectId:v.projectId||'',...stageLink(m.projects,v,old),party:String(v.party||'').trim()||'بدون تحديد',supplier:purchase?String(v.party||''):'',customer:purchase?'':String(v.party||''),representative:String(v.representative||''),currency,exchangeRate:rate,amount:total,subtotal:rnd(sub*rate),discount:rnd(discount*rate),taxRate,taxAmount:rnd(tax*rate),foreignAmount,foreignSubtotal:sub,foreignDiscount:discount,foreignDeliveryFee:delivery,deliveryFee:rnd(delivery*rate),deliverySeparate:separate,deliveryInTotal:!separate,deliveryMode:old?.deliveryMode||'paid',deliveryPaymentStatus:status,paidAmount:command.type==='quote'?0:paid,paymentMode:mode,paymentChannel:v.paymentChannel==='bank'?'bank':'cash',firstDue:first,installmentCount:installments.length,installments,items,directSale:!!v.directSale,memo:String(v.memo||'').slice(0,1000),createdAt:old?.createdAt||now,upgradeVersion:1};
  if(!old&&command.type==='invoice'&&Object.keys(v.companyHeaderOverride||{}).length)record.companyHeaderOverride=v.companyHeaderOverride;
  if(command.type==='quote'){
   if(old?.convertedId)fail('عرض السعر مرتبط بفاتورة.');
   if(old){audit(record,old);m.quotes=m.quotes.map(q=>q.id===old.id?record:q);}else m.quotes.unshift(record);
   return m;
  }
  if(!v.directSale)for(const i of items){const p=m.materials.find(p=>p.id===i.materialId);if(m.transactions.some(t=>t.id!==old?.id&&t.date>d&&(t.items||[]).some(x=>x.materialId===p.id))||m.writeoffs.some(w=>w.date>d&&w.materialId===p.id)||(m.stocktakes||[]).some(t=>t.date>d&&(t.items||[]).some(i=>i.materialId===p.id)))fail('رتب حركات المادة زمنياً؛ توجد فاتورة أحدث.');if(purchase){const lineNet=sub?rnd(goods*(i.qty*i.currencyPrice)/sub):0;const batch={id:uid(),qty:i.qty,purchasedQty:i.qty,unitCost:lineNet/i.qty,date:d,reference:number,createdAt:now};p.batches.push(batch);i.batchId=batch.id;i.costWithDelivery=batch.unitCost;}else{i.costLayers=consume(p,i.qty);i.cost=i.costLayers.reduce((n,l)=>n+l.qty*l.unitCost,0)/i.qty;}sync(p);}
  let payments=old?(old.payments||[]).map(p=>({...p})):[];if(old&&!payments.length&&old.paidAmount>0)payments=[{date:old.date,amount:old.paidAmount,paymentChannel:old.paymentChannel||'cash',note:'دفعة سابقة محفوظة'}];let remaining=paid;payments=payments.map(p=>{const take=Math.min(p.amount,remaining);remaining-=take;return{...p,amount:take}}).filter(p=>p.amount>0);if(remaining>.001)payments.push({date:old?today:d,amount:rnd(remaining),paymentChannel:record.paymentChannel,invoicePayment:!old,note:old?'تعديل الدفعة':'الدفعة الأولى'});record.payments=payments;const channels=[...new Set(payments.map(p=>p.paymentChannel||'cash'))];record.paymentChannel=channels.length>1?'mixed':channels[0]||record.paymentChannel;if(old){audit(record,{number:old.number,date:old.date,amount:old.amount,paidAmount:old.paidAmount,paymentMode:old.paymentMode,party:old.party});m.transactions=m.transactions.map(t=>t.id===old.id?record:t);}else m.transactions.unshift(record);if(v.quoteId){const q=m.quotes.find(q=>q.id===v.quoteId);if(!q||q.convertedId)fail('عرض السعر محول سابقاً.');q.convertedId=record.id;q.status='converted';}return m;
 }
 if(command.type==='settle'){if(!old||!['material_sale','material_purchase','expense'].includes(old.type))fail('الفاتورة غير موجودة.');const n=amount(v.amount,.01),d=date(v.date,today),due=(m.due||{})[old.id]??Math.max(0,old.amount-old.paidAmount);if(d<old.date||n>due+.001)fail('التاريخ أو مبلغ التسديد يتجاوز المتبقي.');old.payments=old.payments||[];if(!old.payments.length&&old.paidAmount>0)old.payments.push({date:old.date,amount:old.paidAmount,paymentChannel:old.paymentChannel||'cash',note:'دفعة سابقة'});const split=v.paymentChannel==='mixed',cashPart=split?amount(v.cashPart,.01):v.paymentChannel==='bank'?0:n;
 if(split&&cashPart>=n)fail('حصة الصندوق لازم تكون أقل من مبلغ الدفعة.');
 const bankPart=rnd(n-cashPart);
 old.paidAmount=rnd((+old.paidAmount||0)+n);
 if(cashPart)old.payments.push({date:d,amount:cashPart,paymentChannel:'cash'});
 if(bankPart)old.payments.push({date:d,amount:bankPart,paymentChannel:'bank'});let left=n;for(const p of old.installments||[]){const take=Math.min(left,Math.max(0,p.amount-p.paid));p.paid=rnd(p.paid+take);left-=take;}return m;}
 if(command.type==='cash'){const d=date(v.date,today),n=amount(v.amount,.01),receipt=v.kind==='receipt';if(v.projectId&&!m.projects.some(p=>p.id===v.projectId))fail('المشروع غير موجود.');if(old&&v.revision!==JSON.stringify(old))fail('السند تغير؛ أعد فتحه.');if(old&&v.dateOnly){if((m.returnDates||{})[old.id]&&d>m.returnDates[old.id])fail('تاريخ السند لا يصير بعد إرجاعه.');const before={number:old.number,date:old.date,amount:old.amount,paidAmount:old.paidAmount};old.date=d;audit(old,before);return m;}if(old&&(m.locked||[]).includes(old.id))fail('السند مرتبط بإرجاع؛ صحح الإرجاع من سجله.');const party=String(v.party||'').trim();if(!party)fail('أدخل اسم الجهة.');
 const ownerInstallmentId=receipt?String(v.ownerInstallmentId??old?.ownerInstallmentId??''):'';
 if(ownerInstallmentId){
  const selected=m.projects.find(project=>project.id===v.projectId)?.ownerInstallments?.find(row=>row.id===ownerInstallmentId);
  if(!selected)fail('اختر دفعة من نفس المشروع.');
  if(selected.stageId&&selected.stageId!==String(v.stageId||''))fail('اختَر مرحلة الدفعة المحددة.');
  const received=ownerInstallmentPaid(m,v.projectId,ownerInstallmentId,old?.id);
  if(rnd(n+received)>Number(selected.amount))fail('المبلغ يتجاوز المتبقي على الدفعة. تگدر تسجل الزيادة بسند مستقل.');
 }
 const record={...(old||{}),id:old?.id||uid(),number:String(v.number||'').trim()||unique(receipt?'ENG-RV':'ENG-PV'),type:receipt?'receipt':'expense',isReceipt:receipt,ownerReceipt:receipt&&!!(v.ownerReceipt||old?.ownerReceipt||ownerInstallmentId),ownerInstallmentId,projectId:v.projectId||'',...stageLink(m.projects,v,old),date:d,party:receipt?party:'',payee:receipt?'':party,payeeId:receipt?'':(m.payees.find(p=>p.name===party&&p.projectId&&p.projectId===v.projectId)||m.payees.find(p=>p.name===party&&!p.projectId))?.id||(old?.payee===party?old.payeeId:'')||'',amount:n,paidAmount:receipt?n:amount(v.paidAmount??n),purpose:receipt?String(v.purpose??old?.purpose??'').trim().slice(0,120):old?.purpose||'',category:receipt?'':String(v.category||'مصروف هندسي').trim().slice(0,120),reference:receipt?'':String(v.reference||'').trim().slice(0,80),paymentMode:receipt?(v.paymentChannel==='bank'?'bank':'cash'):(old?.paymentMode||'cash'),paymentChannel:v.paymentChannel==='bank'?'bank':'cash',memo:String(v.memo||''),createdAt:old?.createdAt||now,upgradeVersion:1};if(!old&&Object.keys(v.companyHeaderOverride||{}).length)record.companyHeaderOverride=v.companyHeaderOverride;if(record.paidAmount>n)fail('المدفوع لا يتجاوز المبلغ.');if(old?.payments?.length){let left=record.paidAmount;const keepChannel=old.payments.some(p=>p.paymentChannel==='bank')&&old.payments.some(p=>p.paymentChannel!=='bank');record.payments=old.payments.map(p=>{const n=Math.min(left,+p.amount||0);left-=n;return{...p,amount:n,paymentChannel:keepChannel?(p.paymentChannel||'cash'):record.paymentChannel}}).filter(p=>p.amount>0);if(left>.001)record.payments.push({date:today,amount:rnd(left),paymentChannel:record.paymentChannel,note:'تعديل المدفوع'});}if(m.transactions.some(t=>t.id!==old?.id&&t.number===record.number))fail('رقم السند مستخدم.');if(old){audit(record,{number:old.number,date:old.date,amount:old.amount,party:old.party||old.payee});m.transactions=m.transactions.map(t=>t.id===old.id?record:t);}else m.transactions.unshift(record);return m;}
 if(['stocktake','stocktake-delete','stocktake-note'].includes(command.type)){
  const counts=m.stocktakes ||= [],prior=v.id&&counts.find(row=>row.id===v.id);
  if(v.id&&(!prior||JSON.stringify(prior)!==v.revision))fail('تغيّر سجل الجرد؛ أعد فتحه.');
  if(command.type==='stocktake-note'){
   if(!prior)fail('سجل الجرد غير موجود.');
   prior.memo=String(v.memo||'').trim().slice(0,1000);
   return m;
  }
  const projectId=prior?.projectId||(!prior?v.projectId:'')||'';
  if(projectId&&!m.projects.some(p=>p.id===projectId))fail('المشروع غير موجود.');
  const lotsFor=p=>{
   if(!projectId)return p.batches||[];
   const projected=new Set(m.transactions.filter(t=>t.type==='material_purchase'&&t.projectId===projectId)
    .flatMap(t=>(t.items||[]).filter(i=>i.materialId===p.id).map(i=>i.batchId)));
   return (p.batches||[]).filter(lot=>lot.projectId?lot.projectId===projectId:projected.has(lot.id));
  };
  const rows=v.items||[];
  const targetIds=new Set([...rows,...(prior?.items||[])].map(row=>row.materialId));
  const touches=t=>targetIds.has(t.materialId)||(t.items||[]).some(i=>targetIds.has(i.materialId||i.productId));
  const later=(t,d,stamp)=>t.date>d||t.date===d&&(+t.createdAt||0)>stamp;
  const books=[...m.transactions,...m.writeoffs,...counts];
  if(prior){
   if(!prior.exactStocktake)fail('الجرد السابق ما يحتوي تفاصيل الدفعات الأصلية. تقدر تعدّل ملاحظاته.');
   if(books.some(t=>t.id!==prior.id&&touches(t)&&later(t,prior.date,prior.createdAt)))fail('راجع حركة المخزون الأحدث قبل تعديل أو حذف الجرد.');
   for(const row of prior.items){
    const material=m.materials.find(p=>p.id===row.materialId);
    if(!material||!Array.isArray(material.batches))fail('دفعات مادة الجرد غير متاحة.');
    if(row.addedBatchId){
     const b=material.batches.find(lot=>lot.id===row.addedBatchId);
     if(!b||Math.abs(b.qty-row.difference)>.000001||Math.abs(b.purchasedQty-row.difference)>.000001)fail('دفعة الجرد تغيّرت بعد تسجيله.');
     material.batches=material.batches.filter(lot=>lot.id!==row.addedBatchId);
    }
    for(const l of row.consumed||[]){
     const b=material.batches.find(lot=>lot.id===l.batchId);
     if(!b||+b.qty+(+l.qty)>+b.purchasedQty+.000001)fail('دفعة الجرد الأصلية تغيّرت.');
     b.qty+=l.qty;
    }
    sync(material);
   }
  }
  if(command.type==='stocktake-delete'){
   if(!prior)fail('سجل الجرد غير موجود.');
   m.stocktakes=counts.filter(row=>row.id!==prior.id);return m;
  }
  const d=date(v.date,today),items=[];
  if(!rows.length||new Set(rows.map(row=>row.materialId)).size!==rows.length)fail('راجع قائمة المواد؛ الجرد يحتاج مواد غير مكررة.');
  if(books.some(t=>t.id!==prior?.id&&touches(t)&&later(t,d,prior?.createdAt||now)))fail('رتّب تاريخ الجرد بعد حركات المخزون.');
  const nextId=prior?.id||uid(),stamp=prior?.createdAt||now;
  for(const row of rows){
   const p=m.materials.find(p=>p.id===row.materialId);
   if(!p)fail('المنتج غير موجود.');
   const lots=lotsFor(p),countedQty=amount(row.countedQty,0,3),systemQty=projectId?lots.reduce((n,b)=>n+Math.max(0,+b.qty||0),0):p.qty,delta=Number((countedQty-systemQty).toFixed(3));
   let addedBatchId='',consumed=[];
   p.batches ||= [];
   if(delta>0){
    addedBatchId=uid();p.batches.push({id:addedBatchId,qty:delta,purchasedQty:delta,unitCost:p.cost||0,date:d,createdAt:stamp,reference:'جرد مخزون',...(projectId?{projectId}:{})});
   }else if(delta<0)consumed=consume({...p,batches:lots},-delta);
   sync(p);items.push({materialId:p.id,name:p.name,unit:p.unit,systemQty,countedQty,difference:delta,unitCost:p.cost,addedBatchId,consumed});
  }
  const used=new Set(counts.map(row=>row.number));
  let nextNumber=counts.length+1;
  while(used.has('ENG-ST-'+String(nextNumber).padStart(5,'0')))nextNumber++;
  const record={id:nextId,number:prior?.number||'ENG-ST-'+String(nextNumber).padStart(5,'0'),projectId,date:d,memo:String(v.memo||'').slice(0,1000),items,createdAt:stamp,exactStocktake:true};
  m.stocktakes=prior?counts.map(row=>row.id===prior.id?record:row):[...counts,record];
  return m;
 }
 if(command.type==='writeoff-delete'){
  const row=m.writeoffs.find(w=>w.id===v.id),p=row&&m.materials.find(material=>material.id===row.materialId);
  if(!row||!p||!Array.isArray(row.costLayers)||!row.costLayers.length)fail('دفعات الإخراج الأصلية غير متاحة.');
  const later=t=>t.date>row.date||t.date===row.date&&(+t.createdAt||0)>(+row.createdAt||0);
  if([...m.transactions,...(m.stocktakes||[]),...m.writeoffs].some(t=>t.id!==row.id&&later(t)&&
   (t.materialId===p.id||t.items?.some(i=>i.materialId===p.id))))fail('راجع حركة المخزون الأحدث قبل حذف هذا الإخراج.');
  const restored=new Map();
  for(const l of row.costLayers)restored.set(l.batchId,(restored.get(l.batchId)||0)+(+l.qty||0));
  if(Math.abs([...restored.values()].reduce((sum,n)=>sum+n,0)-row.qty)>.000001)fail('كميات دفعات الإخراج الأصلية غير متطابقة.');
  for(const [id,qty] of restored){
   const batch=p.batches?.find(b=>b.id===id);
   if(!batch||qty<=0||+batch.qty+qty>+batch.purchasedQty+.000001)fail('تغيّرت الدفعات الأصلية بعد الإخراج.');
   batch.qty=+batch.qty+qty;
  }
  sync(p);m.writeoffs=m.writeoffs.filter(w=>w.id!==row.id);
  return m;
 }
 if(command.type==='writeoff'){const prior=m.writeoffs.find(w=>w.id===v.id);if(prior){if(v.revision!==JSON.stringify(prior))fail('تغير سجل الإخراج؛ أعد فتحه.');if(m.transactions.some(t=>(t.date>prior.date||t.date===prior.date&&t.createdAt>prior.createdAt)&&(t.items||[]).some(i=>i.materialId===prior.materialId))||m.writeoffs.some(w=>w.id!==prior.id&&w.materialId===prior.materialId&&(w.date>prior.date||w.date===prior.date&&w.createdAt>prior.createdAt)))fail('توجد حركة مخزون أحدث؛ صححها أولاً.');const original=m.materials.find(p=>p.id===prior.materialId);if(!original)fail('المنتج الأصلي مفقود.');for(const l of prior.costLayers){const batch=original.batches.find(b=>b.id===l.batchId);if(!batch)fail('دفعة الكلفة مفقودة.');batch.qty+=l.qty;}sync(original);}const p=m.materials.find(p=>p.id===v.materialId);if(!p)fail('اختر المنتج.');const qty=amount(v.qty,.001,3),d=date(v.date,today);if(m.transactions.some(t=>t.date>d&&(t.items||[]).some(i=>i.materialId===p.id))||m.writeoffs.some(t=>t.date>d&&t.materialId===p.id))fail('توجد حركة مخزون أحدث؛ سجل الإخراج بالترتيب الزمني.');const layers=consume(p,qty),cost=rnd(layers.reduce((n,l)=>n+l.qty*l.unitCost,0)),id=prior?.id||uid();const record={id,number:prior?.number||unique(v.kind==='use'?'ENG-USE':'ENG-WO'),materialId:p.id,name:p.name,qty,date:d,costLayers:layers,totalCost:cost,projectId:v.projectId||'',kind:v.kind==='use'?'use':'writeoff',note:String(v.memo||''),createdAt:prior?.createdAt||now,editHistory:[...(prior?.editHistory||[]),...(prior?[{at:now,before:clone(prior),after:{qty,totalCost:cost,date:d}}]:[])]};if(prior)m.writeoffs=m.writeoffs.map(w=>w.id===prior.id?record:w);else m.writeoffs.push(record);return m;}
 fail('عملية هندسية غير معروفة.');}
const routes={dashboard:'engineering',sales:'engineering-sales',purchases:'engineering-purchases',vouchers:'engineering-vouchers',inventory:'engineering-inventory',returns:'engineering-returns',partners:'engineering-partners',quotes:'engineering-quotes',pos:'engineering-pos',consumption:'engineering-consumption',debts:'engineering-debts',dues:'engineering-dues',expenses:'engineering-expenses',people:'engineering-contacts',projects:'engineering-projects',payees:'engineering-payees',representatives:'engineering-representatives',reports:'engineering-analytics'};
const read=()=>B().read(),today=()=>B().today(),button=(text,action,id='')=>`<button type="button" class="btn secondary small" data-engx="${action}" data-engx-id="${esc(id)}">${text}</button>`,field=(label,html,full=false)=>`<div class="field${full?' full':''}"><label>${label}</label>${html}</div>`,input=(name,type,value='',extra='')=>`<input name="${name}" type="${type}" value="${esc(value)}" ${extra}>`,options=(rows,value,blank=true)=>`${blank?'<option value="">بدون تحديد</option>':''}${rows.map(p=>`<option value="${esc(p.id)}" ${p.id===value?'selected':''}>${esc(p.name)}</option>`).join('')}`;
function modal(title,html){B().modal(title,html);const f=document.querySelector('#modal form');if(f)f.dataset.engScope=B().scope();return f;}
const receiptProjectRequired='اختَر المشروع حتى يتسجل القبض بحسابه.';
function error(f,msg){let box=f.querySelector('.processor-form-error');if(!box){box=document.createElement('div');box.className='notice processor-form-error';f.prepend(box);}box.hidden=false;box.textContent=msg;}
function notifyAssistantEngineeringVoucher(form,state,id){
 if(id&&form.closest('[data-assistant-embedded]'))
  form.dispatchEvent(new CustomEvent('ha-assistant-voucher-result',{bubbles:true,detail:{kind:'engineering',state,id}}));
}
function values(f){return Object.fromEntries(new FormData(f));}
function commit(f,type,v){B().commit({scope:f.dataset.engScope,type,input:v});B().close();B().refresh();}
function stageLink(projects,input,old){
 const projectId=String(input.projectId||'');
 const inherit=old?.projectId===projectId;
 const stageId=String(input.stageId??(inherit?old.stageId:'')??'');
 const stageItemId=String(input.stageItemId??(inherit&&stageId===old?.stageId?old.stageItemId:'')??'');
 if(!stageId&&!stageItemId)return {stageId:'',stageItemId:''};
 const project=projects.find(row=>row.id===projectId);
 const stage=project?.constructionStages?.find(row=>row.id===stageId);
 if(!stage||stageItemId&&!stage.items?.some(row=>row.id===stageItemId))fail('اختر مرحلة وتفصيلاً من نفس المشروع.');
 return {stageId,stageItemId};
}
function stageFields(){
 return field('مرحلة البناء', '<select name="stageId"></select>')+
  field('التفصيل', '<select name="stageItemId"></select>');
}
function bindStageFields(form,projects,selected={}){
 const project=form.elements.namedItem('projectId'),stage=form.elements.namedItem('stageId'),item=form.elements.namedItem('stageItemId');
 const stages=()=>projects.find(row=>row.id===project.value)?.constructionStages||[];
 const fill=(select,rows,label,id)=>{
  select.replaceChildren(new Option(label,''),...rows.map(row=>new Option(row.name,row.id)));
  select.value=rows.some(row=>row.id===id)?id:'';
  select.disabled=!rows.length;
 };
 const items=id=>fill(item,stages().find(row=>row.id===stage.value)?.items||[],'بدون تفصيل',id);
 const refresh=(stageId,itemId)=>{
  fill(stage,stages(),'بدون مرحلة',stageId);
  items(itemId);
 };
 refresh(selected.stageId,selected.stageItemId);
 project.addEventListener('change',()=>refresh('',''));
 stage.addEventListener('change',()=>items(''));
}

function projectField(m,selected,fixed=''){
 const project=fixed&&m.projects.find(p=>p.id===fixed);
 if(project)return field('المشروع',`<span>${esc(project.name)}</span><input type="hidden" name="projectId" value="${esc(project.id)}">`);
 return field('المشروع',`<select name="projectId">${options(m.projects,selected)}</select>`);
}
function invoice(kind='sale',id='',direct=false,quoteId='',projectId='',construction={}){
 const m=read(),x=(kind==='quote'?m.quotes:m.transactions).find(t=>t.id===id)||m.quotes.find(t=>t.id===quoteId)||{},editing=!!id,quote=kind==='quote',sale=kind!=='purchase',mode=['cash','installment'].includes(x.paymentMode)?x.paymentMode:'credit',currency=editing&&x.currency==='USD'?'USD':'IQD',storedRate=x.currency==='USD'?(+x.exchangeRate||1):1,rate=currency==='USD'?storedRate:1;
 const f=modal(quote?(editing?'تعديل عرض سعر هندسي':'عرض سعر هندسي'):(editing?'تعديل ':'')+(sale?'فاتورة بيع هندسية':'فاتورة شراء هندسية'),`${quote?'':(id?window.HAInvoiceLayout?.companyHeader?.(window.HAInvoiceLayout?.companyForDocument?.(window.HA_ACCOUNTING_COMPANY,x)||window.HA_ACCOUNTING_COMPANY):window.HAInvoiceLayout?.documentHeaderEditor?.(window.HA_ACCOUNTING_COMPANY,'processorInvoiceForm'))||''}<form id="processorInvoiceForm" data-hpw-kind="${sale?'sale':'purchase'}" class="processor-invoice-form engineering-advanced-invoice">
 ${currency==='USD'?'<p class="notice">فاتورة قديمة بالدولار؛ أسعار بنودها عند التعديل تبقى بعملة الأصل. الدفعات الجديدة تسجّل بالدينار.</p>':''}
 <section class="processor-invoice-section"><div class="processor-invoice-fields">${field(sale?'الزبون':'المجهز',input('party','text',x.party,'list="engPartyNames"'))}${field('رقم الفاتورة',input('number','text',editing?x.number:'','placeholder="تلقائي عند الحفظ"'))}${field('التاريخ',input('date','date',editing?x.date:today(),'required'))}${projectField(m,x.projectId,!id&&!quoteId?projectId:'')}${stageFields()}${field('المندوب',input('representative','text',x.representative))}${field('سعر التوصيل',input('deliveryFee','number',currency==='USD'?(x.foreignDeliveryFee??((x.deliveryFee||0)/rate)):(x.deliveryFee||0),'id="processorDeliveryFee" min="0" step="0.01"'))}${field(x.deliverySeparate?'حالة توصيل قديم منفصل':'حالة التوصيل',`<select name="deliveryPaymentStatus" id="processorDeliveryStatus"><option value="invoice">حسب الفاتورة</option><option value="paid" ${x.deliveryPaymentStatus==='paid'?'selected':''}>مدفوع</option><option value="credit" ${x.deliveryPaymentStatus==='credit'?'selected':''}>آجل</option></select>${x.deliverySeparate?'<small>هذا الوصل قديم: التوصيل يبقى منفصلاً عن إجمالي المواد.</small>':''}`)}</div></section>
 <section class="processor-invoice-section"><div class="processor-invoice-section-title"><span>منتجات الهندسة ${direct?'— بيع مباشر':''}</span><div class="toolbar"><button type="button" id="processorAddLine" class="btn secondary small">＋ منتج</button>${!sale?'<button type="button" id="processorQuickProductToggle" class="btn secondary small">منتج جديد للمخزون</button>':''}</div></div><div class="table-wrap"><table class="processor-lines-table"><thead><tr><th>المنتج</th><th>الكمية</th><th>انتهاء الصلاحية</th>${direct?'<th>الكلفة الداخلية</th>':''}<th>سعر الوحدة</th><th>الإجمالي</th><th>حذف</th></tr></thead><tbody id="processorLines"></tbody></table></div></section>
 <section class="processor-invoice-section"><div class="processor-invoice-section-title">الخصم والضرائب والتوصيل</div><div class="processor-invoice-fields">${field('الخصم',input('discount','number',(x.discount||0)/rate,'min="0" step="0.01"'))}${field('الضريبة ٪',input('taxRate','number',x.taxRate||0,'min="0" max="100" step="0.01"'))}</div></section>
 <section class="processor-invoice-section"><div class="processor-invoice-section-title">الدفع</div><div class="processor-invoice-fields">${field('طريقة الدفع',`<select name="mode" id="processorMode"><option value="cash" ${!editing||mode==='cash'?'selected':''}>نقدي</option><option value="credit" ${editing&&mode==='credit'?'selected':''}>آجل</option><option value="installment" ${mode==='installment'?'selected':''}>أقساط</option></select>`)}${field('المدفوع',input('paidAmount','number',(x.paidAmount||0)/rate,'id="processorPaid" min="0" step="0.01"'))}${field(editing?'قناة الدفعة الجديدة':'الحساب النقدي',`<select name="paymentChannel"><option value="cash">الصندوق</option><option value="bank" ${x.paymentChannel==='bank'?'selected':''}>المصرف</option></select>`)}<div id="processorInstallmentFields" class="processor-conditional-payment" hidden>${field('عدد الأقساط',input('installmentCount','number',x.installmentCount||3,'min="1" max="60"'))}${field('أول قسط',input('firstDue','date',x.firstDue||today()))}</div><div id="processorCreditFields" class="processor-conditional-payment" hidden>${field('تاريخ استحقاق الآجل',input('creditDue','date',x.firstDue||today()))}</div></div></section>
 ${!sale?`<div id="processorQuickProductPanel" hidden><strong>منتج جديد — يحفظ مع الفاتورة فقط</strong><div class="form-grid">${field('اسم المنتج','<input id="egxQuickName" maxlength="100">')}${field('الوحدة','<input id="egxQuickUnit" value="وحدة">')}${field('الباركود','<input id="egxQuickBarcode">')}${field('سعر الشراء بعملة الفاتورة','<input type="number" id="egxQuickCost" min="0" step="0.01" value="0">')}${field('سعر البيع بعملة الفاتورة','<input type="number" id="egxQuickPrice" min="0" step="0.01" value="0">')}</div><button type="button" class="btn" id="egxQuickAdd">إضافة إلى الفاتورة</button></div>`:''}
 <div class="processor-invoice-breakdown"><span>مجموع المنتجات <b id="processorSubtotal"></b></span><span>الخصم <b id="processorDiscountAmount"></b></span><span>الضريبة <b id="processorTaxAmount"></b></span><span>التوصيل <b id="processorDeliveryAmount"></b></span><span>الإجمالي <b id="processorGrandTotal"></b></span></div><div class="processor-invoice-summary"><div><small>الإجمالي</small><strong id="processorTotal"></strong></div><div><small>المدفوع</small><strong id="processorPaidSummary"></strong></div><div><small>المتبقي</small><strong id="processorRemaining"></strong></div></div>${field('ملاحظات الوصل',`<textarea name="memo" rows="1">${esc(x.memo)}</textarea>`,true)}<datalist id="engPartyNames">${m.contacts.filter(c=>(!c.projectId||c.projectId===(x.projectId||projectId))&&c.kind===(sale?'customer':'supplier')).map(c=>`<option value="${esc(c.name)}">`).join('')}</datalist><div class="form-actions"><button type="button" class="btn secondary" data-engx="cancel">إلغاء</button><button type="submit" class="btn">${quote?'حفظ العرض':editing?'حفظ التعديل':'حفظ الفاتورة'}</button></div></form>`);
 bindStageFields(f,m.projects,{...x,...construction});
 const lines=f.querySelector('#processorLines'),byName=t=>m.materials.find(p=>[p.name,p.barcode,p.sku].includes(t)),fmt=n=>num(n)+(currency==='USD'?' $':' د.ع');function refresh(){
 if(!quote&&!direct){
  const items=editing?(x.items||[]).map(i=>({productId:i.materialId,qty:i.qty})):[];
  const products=new Map(m.materials.map(p=>[String(p.id),p]));
  const rows=[...lines.rows].map(row=>({id:row.querySelector('.eng-material-id').value,qty:+row.querySelector('.pqty').value||0,hint:row.querySelector('.processor-stock-hint')}));
  window.HA_INVOICE_STOCK?.render(rows,kind,id=>products.get(id),items);
 }
 let sub=0;for(const r of lines.children){const total=(+r.querySelector('.pqty').value||0)*(+r.querySelector('.pprice').value||0);sub+=total;r.querySelector('.ptotal').textContent=fmt(total);}const v=values(f),tax=(sub-(+v.discount||0))*(+v.taxRate||0)/100,total=rnd(sub-(+v.discount||0)+tax+(x.deliverySeparate?0:(+v.deliveryFee||0))),max=Math.max(0,total-(v.deliveryPaymentStatus==='credit'&&!x.deliverySeparate?(+v.deliveryFee||0):0));const paid=f.querySelector('#processorPaid');if(v.mode==='cash')paid.value=max;if(v.mode!=='cash'&&lastMode==='cash')paid.value=0;paid.readOnly=v.mode==='cash';lastMode=v.mode;f.querySelector('#processorInstallmentFields').hidden=v.mode!=='installment';f.querySelector('#processorCreditFields').hidden=v.mode!=='credit'&&v.deliveryPaymentStatus!=='credit';const p=Math.max(0,+paid.value||0);for(const [id,n]of Object.entries({processorSubtotal:sub,processorDiscountAmount:+v.discount||0,processorTaxAmount:tax,processorDeliveryAmount:+v.deliveryFee||0,processorGrandTotal:total,processorTotal:total,processorPaidSummary:p,processorRemaining:Math.max(0,total-p)}))f.querySelector('#'+id).textContent=fmt(n);}
 let lastMode=editing?mode:'cash',pendingMaterials=[];function add(i={},first=false){const p=m.materials.find(p=>p.id===i.materialId),row=document.createElement('tr'),searchId='engscan-'+Math.random().toString(36).slice(2);row.innerHTML=`<td><div class="processor-product-search"><input class="input psearch" id="${searchId}" list="engProductNames" value="${esc(i.name||p?.name||'')}" placeholder="اسم المنتج أو الباركود" autocomplete="off"><input type="hidden" class="eng-material-id" value="${esc(i.materialId||'')}"></div><button type="button" class="btn secondary small" data-engx="scan" data-engx-id="${searchId}">📷</button>${!quote&&!direct?window.HA_INVOICE_STOCK?.hint||'':''}</td><td>${input('','number',i.qty||1,'class="pqty" min="0.001" step="0.001"')}</td><td>${input('','date',i.expiryDate??p?.expiryDate??'','class="pexpiry"')}</td>${direct?`<td>${input('','number',(i.cost||0)/rate,'class="pcost" min="0" step="0.01"')}</td>`:''}<td>${input('','number',currency==='USD'?(i.currencyPrice??((i.price||0)/rate)):((i.price??(i.currencyPrice!=null?i.currencyPrice*storedRate:(sale?p?.salePrice:p?.cost)))||0),'class="pprice" min="0" step="0.01"')}</td><td class="ptotal"></td><td><button type="button" class="btn danger small premove">حذف</button></td>`;const headers=[...f.querySelectorAll('.processor-lines-table thead th')];
 for(const [index,cell] of [...row.children].entries())cell.dataset.label=headers[index]?.textContent.trim()||'إجراء';
 row.querySelector('.psearch').addEventListener('input',event=>{const p=byName(event.target.value);row.querySelector('.eng-material-id').value=p?.id||'';if(p&&!direct){row.querySelector('.pprice').value=(sale?p.salePrice:p.cost)/rate;row.querySelector('.pexpiry').value=p.expiryDate||'';row.querySelector('.pexpiry').dispatchEvent(new Event('input',{bubbles:true}));}refresh();});row.querySelector('.premove').onclick=()=>{row.remove();refresh();};if(first)lines.prepend(row);else lines.append(row);B().dates(row);refresh();if(first)window.HA_FOCUS_INVOICE_LINE?.(row);}
 const dl=document.createElement('datalist');dl.id='engProductNames';dl.innerHTML=m.materials.map(p=>`<option value="${esc(p.name)}" label="${esc(p.barcode||'')} · متاح ${p.qty}">`).join('');f.append(dl);const quick=f.querySelector('#processorQuickProductPanel');if(quick){f.querySelector('#processorQuickProductToggle').onclick=()=>quick.hidden=!quick.hidden;f.querySelector('#egxQuickAdd').onclick=()=>{try{const name=f.querySelector('#egxQuickName').value.trim(),barcode=f.querySelector('#egxQuickBarcode').value.trim(),cost=amount(f.querySelector('#egxQuickCost').value),price=amount(f.querySelector('#egxQuickPrice').value);if(!name||m.materials.some(p=>p.name===name||barcode&&p.barcode===barcode))fail('اسم المنتج أو الباركود فارغ أو مكرر.');const p={id:'pending-'+Math.random().toString(36).slice(2),name,unit:f.querySelector('#egxQuickUnit').value||'وحدة',barcode,cost:rnd(cost*rate),salePrice:rnd(price*rate),qty:0,batches:[]};m.materials.push(p);pendingMaterials.push(p);const option=document.createElement('option');option.value=name;dl.append(option);for(const r of [...lines.children])if(!r.querySelector('.psearch').value)r.remove();quick.hidden=true;add({materialId:p.id,name:p.name,qty:1,price:cost*rate,currencyPrice:cost},true);}catch(err){error(f,err.message);}};}f.querySelector('#processorAddLine').onclick=()=>add({},true);(x.items?.length?x.items:[{}]).forEach(item=>add(item));f.addEventListener('input',refresh);f.addEventListener('change',refresh);refresh();window.HAProcessorDesign?.decorate();
 const collect=()=>{const v=values(f);return{...v,stageId:v.stageId||'',stageItemId:v.stageItemId||'',currency,exchangeRate:rate,newMaterials:pendingMaterials,kind:kind==='quote'?'sale':kind,paymentMode:v.mode,firstDue:v.mode==='credit'?v.creditDue:v.firstDue,items:[...lines.children].map(r=>({materialId:r.querySelector('.eng-material-id').value,name:r.querySelector('.psearch').value,qty:r.querySelector('.pqty').value,price:r.querySelector('.pprice').value,cost:r.querySelector('.pcost')?.value||0,expiryDate:r.querySelector('.pexpiry').value})),directSale:direct}};function fp(v){const z={...v};delete z.date;return JSON.stringify(z);}const initial=fp(collect());let done=false;f.onsubmit=e=>{e.preventDefault();if(done)return;try{const v=collect(),print=f.dataset.hpwPrint==='1';if(projectId&&!id&&!quoteId)v.projectId=projectId;v.id=id;v.revision=editing?JSON.stringify(x):undefined;v.dateOnly=editing&&fp(collect())===initial;v.quoteId=quoteId;if(!editing&&!quote)v.companyHeaderOverride=window.HAInvoiceLayout?.readDocumentHeader?.(f);const recordId=B().commit({scope:f.dataset.engScope,type:quote?'quote':'invoice',input:v});done=true;B().close();B().refresh();if(print&&!quote)setTimeout(()=>{try{B().printInvoice(recordId);}catch(printError){alert('الفاتورة محفوظة؛ تعذر فتح الطباعة. افتحها من سجل الفواتير.');}},0);}catch(err){error(f,err.message);}};
}
function engineeringPaymentImage(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)
  return Promise.reject(Error('اختَر صورة JPG أو PNG أو WebP أصغر من 12 ميغابايت.'));
 return new Promise((resolve,reject)=>{
  const url=URL.createObjectURL(file),image=new Image();
  image.onerror=()=>{URL.revokeObjectURL(url);reject(Error('تعذر قراءة الصورة.'));};
  image.onload=()=>{
   URL.revokeObjectURL(url);
   try{
    const scale=Math.min(1,1200/Math.max(image.width,image.height)),canvas=document.createElement('canvas');
    canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));
    const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(image,0,0,canvas.width,canvas.height);
    let data=canvas.toDataURL('image/jpeg',.8);
    for(let quality=.65;data.length>330000&&quality>=.25;quality-=.15)data=canvas.toDataURL('image/jpeg',quality);
    resolve(paymentAttachment({name:file.name,data}));
   }catch(err){reject(err);}
  };
  image.src=url;
 });
}
const paymentSearchKey=value=>paymentRoleKey(value).replace(/[\u064b-\u065f\u0670\u0640\u200e\u200f]/g,'').replace(/[ىی]/g,'ي').replace(/ک/g,'ك').replace(/\s+/g,' ');
function bindPaymentSuggestions(control,list,available){
 if(!control||!list)return;
 const matching=()=>{
  const query=paymentSearchKey(control.value);
  const matches=[],partial=[];
  for(const [key,value] of available()){
   if(!query||key.startsWith(query))matches.push(value);
   else if(control.name==='person'&&partial.length<30&&key.includes(query))partial.push(value);
   if(matches.length===30)break;
  }
  return matches.concat(partial).slice(0,30);
 };
 let hover=-1,current=[];
 const close=()=>{list.hidden=true;control.setAttribute('aria-expanded','false');control.removeAttribute('aria-activedescendant');hover=-1;};
 const choose=value=>{
  control.value=value;
  control.dispatchEvent(new Event('input',{bubbles:true}));
  control.dispatchEvent(new Event('change',{bubbles:true}));
  close();
 };
 const draw=()=>{
  if(!control.isConnected)return;
  try{
  current=matching();hover=-1;
  list.textContent='';
  current.forEach((value,index)=>{
   const option=document.createElement('button');option.type='button';option.className='eng-pay-suggestion';
   option.textContent=value;option.id=list.id+'-'+index;option.setAttribute('role','option');option.tabIndex=-1;
   option.addEventListener('mousedown',event=>event.preventDefault());option.onclick=()=>{choose(value);control.focus();close();};
   list.appendChild(option);
  });
  if(!current.length&&control.name==='person'&&control.value.trim()){
   const hint=document.createElement('div');hint.className='eng-pay-empty';
   hint.textContent='ماكو اسم مطابق. تگدر تكتب اسم جديد وتضغط «إضافة».';
   list.appendChild(hint);
  }
  list.hidden=!list.childElementCount;control.setAttribute('aria-expanded',String(!list.hidden));control.removeAttribute('aria-activedescendant');
  }catch(error){
   current=[];close();
   console.warn('تعذّر عرض اقتراحات سند الدفع',control.name,error);
  }
 };
 control.setAttribute('aria-controls',list.id);
 control.setAttribute('aria-autocomplete','list');
 control.addEventListener('input',draw);
 control.addEventListener('focus',draw);
 control.addEventListener('keydown',event=>{
  if(event.isComposing||event.keyCode===229)return;
  if(event.key==='Escape'&&!list.hidden){event.preventDefault();event.stopPropagation();close();return;}
  if(['ArrowDown','ArrowUp'].includes(event.key)){
   if(list.hidden)draw();
   if(!current.length)return;
   event.preventDefault();
   hover=event.key==='ArrowDown'?(hover+1)%current.length:(hover<=0?current.length-1:hover-1);
   [...list.children].forEach((item,index)=>item.setAttribute('aria-selected',String(index===hover)));
   control.setAttribute('aria-activedescendant',list.children[hover].id);
   list.children[hover].scrollIntoView({block:'nearest'});
  }else if(event.key==='Enter'&&(!list.hidden&&hover>=0||control.tagName==='INPUT')){
   event.preventDefault();
   if(!list.hidden&&hover>=0)choose(current[hover]);else close();
  }
 });
 control.addEventListener('blur',()=>{setTimeout(()=>{if(document.activeElement!==control&&!list.contains(document.activeElement))close();},0);});
}

function engineeringPaymentForm(id='',projectId='',construction={},draftId=''){
 let model=read();
 const old=id&&model.transactions.find(t=>t.id===id);
 const draft=draftId&&model.paymentDrafts.find(t=>t.id===draftId);
 if(id&&!old||draftId&&!draft)return;
 const draftValues=draft?.values||{};
 const template=old||draftValues;
 const initialProject=model.projects.find(row=>row.id===(template.projectId||projectId));
 const initialStage=paymentRows(initialProject?.constructionStages).find(row=>row.id===(template.stageId||construction.stageId));
 const initialDetail=paymentRows(initialStage?.items).find(row=>row.id===(template.stageItemId||construction.stageItemId));
 const look=(key,label,val,max=120)=>`<div class="field"><label for="eng-pay-input-${key}">${label}</label>
  <div class="eng-pay-search eng-pay-completion">
   <input id="eng-pay-input-${key}" name="${key}" value="${esc(val)}" autocomplete="off" maxlength="${max}" role="combobox" aria-expanded="false">
   <button type="button" class="btn secondary small" data-pay-add="${key}">＋ إضافة</button>
   <div role="listbox" id="eng-pay-${key}" class="eng-pay-suggestions" hidden></div>
  </div></div>`;
 const companyHeader=old?window.HAInvoiceLayout?.companyHeader?.(window.HAInvoiceLayout?.companyForDocument?.(window.HA_ACCOUNTING_COMPANY,old)||window.HA_ACCOUNTING_COMPANY):
  window.HAInvoiceLayout?.documentHeaderEditor?.(window.HA_ACCOUNTING_COMPANY,'engPaymentOptional');
 const f=modal(old?'تعديل سند دفع هندسي':'سند دفع هندسي',`
 <form id="engPaymentOptional" class="eng-pay-form eng-pay-compact">
  <div class="eng-pay-actions form-actions" role="group" aria-label="إجراءات السند">
   <button type="submit" class="btn">${old?'حفظ التعديل':'ترحيل السند'}</button>
   ${old?'':'<button type="button" class="btn secondary" data-save-pay-draft>حفظ مسودة</button>'}
   <button type="button" class="btn secondary" data-engx="cancel">إلغاء</button>
  </div>
  <p class="notice" data-payment-notice role="status" hidden></p>
  <div class="eng-pay-grid">
   ${look('project','المشروع',draftValues.project??initialProject?.name??'')}
   <label class="field">نوع الدفع<select name="paymentType"><option value="">اختياري</option>
    <option value="supplier">تسديد فاتورة مورد</option><option value="expense">مصروف مباشر</option><option value="labor">أجور أو سلفة</option></select></label>
   ${look('person','اسم المستلم',old?.payee||old?.party||draftValues.person||'')}
   ${look('reference','رقم الفاتورة / المرجع (اختياري)',template.reference||'',80)}
   <label class="field">المبلغ بالدينار<input name="amount" type="number" min="0.01" step="0.01" inputmode="decimal" value="${esc(old?.amount??draftValues.amount??'')}"></label>
   <label class="field">جهة الدفع<select name="paymentChannel"><option value="">الصندوق تلقائياً</option><option value="cash">الصندوق</option><option value="bank">المصرف</option></select></label>
  </div>
  <div class="eng-pay-grid">
   ${look('role','صفة المستلم',old?.payeeRole||draftValues.role||'')}
   ${look('stage','مرحلة البناء',draftValues.stage??initialStage?.name??'')}
   ${look('purpose','الغرض',old?.category||draftValues.purpose||'')}
  </div>
  <div class="eng-pay-grid eng-pay-date-notes">
    <label class="field">التاريخ<input name="date" type="date" max="${today()}" value="${esc(old?.date??draftValues.date??today())}"></label>
    <div class="field eng-pay-notes"><label for="eng-pay-input-memo">التفاصيل</label><div class="eng-pay-completion">
     <textarea id="eng-pay-input-memo" name="memo" rows="2" placeholder="اكتب تفاصيل الدفع هنا..." maxlength="1000">${esc(template.memo||'')}</textarea>
     <div role="listbox" id="eng-pay-memo" class="eng-pay-suggestions" hidden></div>
    </div></div>
  </div>
  <div data-pay-labor hidden class="eng-pay-grid eng-pay-dependent">
   <label class="field">أجور أو سلفة<select name="laborKind"><option value="">أجور</option><option value="advance">سلفة</option></select></label>
  </div>
  <details class="eng-pay-fold" data-pay-invoices>
   <summary>ربط وتوزيع دفعة على الفواتير (اختياري)</summary>
   <div class="eng-pay-grid">
    <label class="field">ربط فاتورة شراء<select name="purchaseInvoiceId"></select><small data-pay-due></small></label>
    <button type="button" class="btn secondary small" data-pay-allocation-add>＋ توزيع مبلغ على فاتورة</button>
    <div class="field full" data-pay-allocations></div>
   </div>
  </details>
  <details class="eng-pay-fold" data-pay-extra>
   <summary>خيارات إضافية</summary>
   <div class="eng-pay-grid">
    ${look('label','السبب · كلمة واحدة',old?.paymentLabel||draftValues.label||'',35)}
    ${look('detail','التفصيل',draftValues.detail??initialDetail?.name??'')}
    ${look('material','المادة',old?.materialName||draftValues.material||'')}
    <label class="field">رقم السند<input name="number" maxlength="100" value="${esc(template.number||'')}" placeholder="تلقائي عند الترحيل"></label>
    <label class="field">إرفاق صورة الوصل<input type="file" accept="image/jpeg,image/png,image/webp" data-pay-file></label>
    <label class="field">من الصندوق<input name="cashAmount" type="number" min="0" step="0.01" inputmode="decimal"></label>
    <label class="field">من المصرف<input name="bankAmount" type="number" min="0" step="0.01" inputmode="decimal"></label>
    <div class="field full" data-pay-attachment></div>
    <div class="field"><button type="button" class="btn secondary small" data-pay-add="memo">＋ حفظ كقالب تفاصيل</button></div>
   </div>
  </details>
 </form>${companyHeader?`<details class="eng-pay-fold eng-pay-company"><summary>ترويسة السند</summary>${companyHeader}</details>`:''}`);
 const fieldOf=name=>f.elements.namedItem(name),notice=f.querySelector('[data-payment-notice]');
 const show=message=>{notice.hidden=!message;notice.textContent=message;};
 const find=(rows,value)=>paymentName(value)?paymentRows(rows).find(row=>paymentName(row.name)===paymentName(value)):undefined;
 const val=key=>fieldOf(key).value,project=()=>find(model.projects,val('project'));
 const stage=()=>find(project()?.constructionStages||[],val('stage'));
 const detail=()=>find(stage()?.items||[],val('detail'));
 const optionsByField=new Map();
 const list=(name,rows)=>{
  const names=new Map();
  for(const row of Array.isArray(rows)?rows:[]){
   const raw=row?.name??row;
   if(typeof raw!=='string'&&typeof raw!=='number')continue;
   const text=String(raw).trim(),key=paymentSearchKey(text);
   if(key&&!names.has(key))names.set(key,text);
  }
  optionsByField.set(name,names);
 };
 let directoryPeople=[];
 function loadDirectory(){
  const projectId=project()?.id||'';
  let source;
  try{source=B().paymentDirectory?.(f.dataset.engScope,projectId);}
  catch(error){directoryPeople=[];list('person',[]);list('role',[]);show(error.message);return;}
  const people=paymentPersonRows(source||model,projectId);
  directoryPeople=people;
  const roles=(source||model).paymentOptions?.roles;
  const labels=people.map(person=>paymentRole(person.type)?.[0]||(!['other','supplier'].includes(person.type)?person.type:''));
  list('role',[...paymentRoles.map(([label])=>label),...(Array.isArray(roles)?roles:typeof roles==='string'?[roles]:[]),...labels]);
  const type=paymentRole(val('role'))?.[1]||val('role');
  const preferred=row=>!type||(paymentRole(row.type)?.[1]||row.type)===type;
  list('person',[...people.filter(preferred),...people.filter(row=>!preferred(row)),...(source?.transactions||[])]);
 }
 for(const key of ['person','role'])fieldOf(key).addEventListener('focus',loadDirectory);
 for(const key of ['project','stage','detail','role','person','purpose','material','label','memo','reference']){
  bindPaymentSuggestions(fieldOf(key),f.querySelector('#eng-pay-'+key),()=>optionsByField.get(key)||[]);
 }
 const dueFor=invoice=>Math.max(0,(model.due?.[invoice.id]??((+invoice.amount||0)-(+invoice.paidAmount||0)))+
  paymentAllocations(old||{}).filter(row=>row.invoiceId===invoice.id).reduce((n,row)=>n+row.amount,0));
 const holder=f.querySelector('[data-pay-allocations]');
 const activeInvoices=()=>model.transactions.filter(row=>row.type==='material_purchase'&&
  (row.projectId||'')===(project()?.id||'')&&(!(model.locked||[]).includes(row.id)&&dueFor(row)>.001||
   paymentAllocations(old||{}).some(link=>link.invoiceId===row.id)));
 const getAllocations=()=>[...holder.querySelectorAll('[data-pay-allocation]')].map(row=>({
  invoiceId:row.querySelector('select').value,amount:row.querySelector('input').value
 })).filter(row=>row.invoiceId||row.amount);
 const refreshAllocationSelect=select=>{
  const selected=select.value, invoices=activeInvoices();
  select.replaceChildren(new Option('اختيار الفاتورة',''),...invoices.map(row=>
   new Option((row.number||'—')+' · '+(row.party||row.supplier||'—')+' · '+num(dueFor(row))+' د.ع',row.id)));
  if(selected&&!invoices.some(row=>row.id===selected))select.add(new Option('فاتورة تحتاج مراجعة',selected));
  select.value=selected;
 };
 function allocationRow(value={}){
  if(holder.childElementCount>=100)return;
  const row=document.createElement('div');row.dataset.payAllocation='';
  row.className='form-actions';
  row.innerHTML='<select aria-label="فاتورة التوزيع"></select><input type="number" min="0.01" step="0.01" inputmode="decimal" aria-label="مبلغ الفاتورة" placeholder="مبلغ الفاتورة">'+
   '<button type="button" class="btn secondary small">إزالة</button>';
  const select=row.querySelector('select');
  if(value.invoiceId)select.add(new Option(value.invoiceId,value.invoiceId,true,true));
  refreshAllocationSelect(select);row.querySelector('input').value=value.amount??'';
  row.querySelector('button').onclick=()=>row.remove();
  holder.append(row);
 }
 f.querySelector('[data-pay-allocation-add]').onclick=()=>allocationRow();
 fieldOf('paymentType').onchange=()=>{
  const kind=val('paymentType');
  f.querySelector('[data-pay-labor]').hidden=kind!=='labor';
  if(kind==='supplier')f.querySelector('[data-pay-invoices]').open=true;
 };
 fieldOf('paymentType').value=old?.paymentType||(old?.paymentMode==='advance'?'labor':old?.purchaseInvoiceId?'supplier':draftValues.paymentType||'');
 fieldOf('laborKind').value=old?.paymentMode==='advance'?'advance':draftValues.laborKind||'';
 fieldOf('paymentType').onchange();
 if(old?.paymentChannel==='mixed'){
  fieldOf('cashAmount').value=rnd((old.payments||[]).filter(row=>row.paymentChannel==='cash').reduce((n,row)=>n+(+row.amount||0),0));
  fieldOf('bankAmount').value=rnd((old.payments||[]).filter(row=>row.paymentChannel==='bank').reduce((n,row)=>n+(+row.amount||0),0));
 }else{
  fieldOf('cashAmount').value=draftValues.cashAmount||'';
  fieldOf('bankAmount').value=draftValues.bankAmount||'';
 }
 let attachment=template.attachment||null,pending=false,saving=false;
 const drawAttachment=()=>{
  const holder=f.querySelector('[data-pay-attachment]');holder.replaceChildren();
  if(!attachment)return;
  const link=document.createElement('a');link.href=attachment.data;link.download=attachment.name;link.textContent=attachment.name;
  const remove=document.createElement('button');remove.type='button';remove.className='btn secondary small';remove.textContent='حذف المرفق';
  remove.onclick=()=>{attachment=null;f.querySelector('[data-pay-file]').value='';drawAttachment();};
  holder.append(link,remove);
 };
 const dueLabel=()=>{
  const invoice=model.transactions.find(t=>t.id===val('purchaseInvoiceId'));
  f.querySelector('[data-pay-due]').textContent=invoice?'المتبقي على الفاتورة '+num(dueFor(invoice))+' د.ع':'';
 };
 function refresh(selectedInvoice=val('purchaseInvoiceId')){
  const p=project(),s=stage();
  list('project',model.projects);list('stage',p?.constructionStages||[]);list('detail',s?.items||[]);
  const saved=key=>{
   const raw=model.paymentOptions?.[key];
   return Array.isArray(raw)?raw:typeof raw==='string'?[raw]:[];
  };
  loadDirectory();
  list('label',[...paymentLabels,...saved('labels')]);
  list('reference',saved('references'));list('memo',saved('memoTemplates'));
  list('purpose',[...paymentPurposes,...saved('purposes')]);list('material',model.materials);
  const invoices=activeInvoices();
  const select=fieldOf('purchaseInvoiceId');
  select.replaceChildren(new Option('بدون فاتورة',''),...invoices.map(row=>new Option(row.number+' · '+(row.party||row.supplier||'—'),row.id)));
  select.value=invoices.some(row=>row.id===selectedInvoice)?selectedInvoice:'';
  holder.querySelectorAll('select').forEach(refreshAllocationSelect);
  dueLabel();
 }
 ['project','stage'].forEach(key=>fieldOf(key).addEventListener('change',()=>{
  if(key==='project'){fieldOf('stage').value='';fieldOf('detail').value='';}
  if(key==='stage')fieldOf('detail').value='';
  refresh();
 }));
 let suggestedRole='';
 fieldOf('role').addEventListener('input',()=>{suggestedRole='';});
 fieldOf('person').addEventListener('change',()=>{
  if(val('role')&&val('role')!==suggestedRole)return;
  if(suggestedRole){fieldOf('role').value='';suggestedRole='';}
  if(!val('person').trim())return;
  const person=directoryPeople.find(row=>paymentName(row.name)===paymentName(val('person')));
  if(!person?.type||['other','supplier'].includes(person.type))return;
  suggestedRole=paymentRole(person.type)?.[0]||person.type;
  fieldOf('role').value=suggestedRole;
 });
 fieldOf('purchaseInvoiceId').onchange=dueLabel;
 fieldOf('paymentChannel').value=template.paymentChannel==='bank'?'bank':template.paymentChannel==='cash'?'cash':'';
 const initialAllocations=old?.purchaseAllocations?.length>1?old.purchaseAllocations:draftValues.allocations||[];
 refresh(initialAllocations.length?'':template.purchaseInvoiceId||'');
 initialAllocations.forEach(allocationRow);drawAttachment();
 if(initialAllocations.length||val('purchaseInvoiceId'))f.querySelector('[data-pay-invoices]').open=true;
 f.querySelectorAll('[data-pay-add]').forEach(button=>button.onclick=()=>{
  const option=button.dataset.payAdd;
  const name=val(option).trim()||window.prompt('اكتب الاسم الجديد:','')?.trim();
  if(!name)return;
  if(saving||pending)return;
  try{
   const linkedInvoice=val('purchaseInvoiceId'),previousProject=project()?.id,previousStage=stage()?.id;
   B().commit({scope:f.dataset.engScope,type:'payment-option',input:{option,name,projectId:project()?.id,stageId:stage()?.id,role:val('role')}});
   model=read();fieldOf(option).value=name;
   if(option==='project'&&project()?.id!==previousProject){fieldOf('stage').value='';fieldOf('detail').value='';}
   if(option==='stage'&&stage()?.id!==previousStage)fieldOf('detail').value='';
   refresh(linkedInvoice);show(option==='person'?'تمت الإضافة إلى دليل فرق الهندسة.':option==='material'?'تمت الإضافة إلى كتالوج مواد الهندسة.':'تمت الإضافة.');
  }catch(err){show(err.message);}
 });
 f.querySelector('[data-pay-file]').onchange=async event=>{
  const file=event.target.files[0];if(!file)return;
  pending=true;show('جارٍ تجهيز الصورة…');
  try{attachment=await engineeringPaymentImage(file);drawAttachment();show('');}catch(err){show(err.message);}
  finally{pending=false;}
 };
 const entryId=draft?.id||'eng-pay-draft-'+Math.random().toString(36).slice(2)+'-'+Date.now();
 const readValues=()=>({...values(f),attachment,allocations:getAllocations(),projectId:project()?.id||'',stageId:stage()?.id||'',stageItemId:detail()?.id||''});
 function finish(wantDraft){
  if(saving||pending)return;
  saving=true;
  try{
   const v=readValues(),shouldDraft=!old&&(wantDraft||!v.amount);
   let postedId='';
   if(shouldDraft){
    B().commit({scope:f.dataset.engScope,type:'payment-draft',input:{id:entryId,revision:draft?JSON.stringify(draft):'',values:v}});
   }else{
    if(v.allocations.some(row=>!row.invoiceId||row.amount===''))fail('أكمل بيانات سطور توزيع الدفعة أو احذفها، وتقدر تحفظها مسودة.');
    if(v.allocations.length&&v.purchaseInvoiceId)fail('اختر الربط بفاتورة واحدة أو توزيع الدفعة على الفواتير.');
    if(v.project.trim()&&!v.projectId)fail('أضف المشروع أو اختَره من الاقتراحات.');
    if(v.stage.trim()&&!v.stageId||v.detail.trim()&&!v.stageItemId)fail('أضف المرحلة أو التفصيل، أو اختَره من الاقتراحات.');
    const material=find(model.materials,v.material);
    postedId=B().commit({scope:f.dataset.engScope,type:'payment-voucher',input:{...v,id:old?.id,revision:old?JSON.stringify(old):undefined,
     draftId:draft?.id,draftRevision:draft?JSON.stringify(draft):undefined,party:v.person,category:v.purpose,
     materialId:material?.id||'',materialName:v.material,companyHeaderOverride:window.HAInvoiceLayout?.readDocumentHeader?.(f)}});
   }
   const inAssistant=!!f.closest('[data-assistant-embedded]');
   if(shouldDraft)notifyAssistantEngineeringVoucher(f,'draft',entryId);
   else notifyAssistantEngineeringVoucher(f,'posted',postedId);
   B().close();B().refresh();
   if(shouldDraft&&!inAssistant)engineeringPaymentDrafts(project()?.id||'');
   else if(postedId&&!inAssistant)B().viewRecord(postedId);
  }catch(err){show(err.message);saving=false;}
 }
 f.querySelector('[data-save-pay-draft]')?.addEventListener('click',()=>finish(true));
 f.addEventListener('invalid',event=>{const fold=event.target.closest('.eng-pay-fold');if(fold)fold.open=true;},true);
 f.onsubmit=event=>{event.preventDefault();finish(false);};
}
function engineeringPaymentDrafts(projectId=''){
 const model=read();
 const draftRows=model.paymentDrafts.filter(row=>!projectId||row.values.projectId===projectId);
 const postedRows=model.transactions.filter(row=>['expense','purchase_payment'].includes(row.type)&&
  !row.sharedReturnId&&(!projectId||row.projectId===projectId));
 B().modal('سندات الدفع والمسودات',`<div data-eng-payment-drafts><button type="button" class="btn" data-eng-draft-new>＋ سند جديد</button>
  <h3>المسودات</h3>
  ${table(['رقم المسودة / السبب','المشروع','المستلم','المبلغ','الإجراء'],draftRows.map(row=>`<tr><td><button type="button" class="btn secondary small" data-eng-draft-edit="${esc(row.id)}">${esc([row.values.label,row.values.number||'مسودة'].filter(Boolean).join('، '))}</button></td><td>${esc(row.values.project||'—')}</td>
  <td>${esc(row.values.person||'—')}</td><td>${row.values.amount?num(row.values.amount):'—'}</td><td>
  <button type="button" class="btn secondary small" data-eng-draft-edit="${esc(row.id)}">متابعة</button>
  <button type="button" class="btn secondary small" data-eng-draft-delete="${esc(row.id)}">حذف المسودة</button></td></tr>`).join(''))}
  <h3>السندات المرحّلة</h3>
  ${table(['السند','التاريخ','المستلم','المبلغ'],postedRows.map(row=>`<tr>
   <td><button type="button" class="btn secondary small" data-eng-payment-view="${esc(row.id)}">${esc([row.paymentLabel,row.number||'تفاصيل'].filter(Boolean).join('، '))}</button> ${B().recordActions('doc',row.id)}</td>
   <td>${esc(B().date(row.date))}</td><td>${esc(row.payee||'—')}</td><td>${num(row.amount)}</td></tr>`).join(''))}
  <p class="notice" data-eng-draft-notice hidden></p></div>`);
 const root=document.querySelector('[data-eng-payment-drafts]'),scope=B().scope();
 root.onclick=event=>{
  if(event.target.closest('[data-eng-draft-new]'))return engineeringPaymentForm('',projectId);
  const view=event.target.closest('[data-eng-payment-view]');
  if(view)return B().viewRecord(view.dataset.engPaymentView);
  const edit=event.target.closest('[data-eng-draft-edit]');
  if(edit)return engineeringPaymentForm('',projectId,{},edit.dataset.engDraftEdit);
  const remove=event.target.closest('[data-eng-draft-delete]');
  if(!remove||!window.confirm('حذف مسودة سند الدفع؟'))return;
  try{
   const row=draftRows.find(d=>d.id===remove.dataset.engDraftDelete);
   B().commit({scope,type:'payment-draft-delete',input:{id:row.id,revision:JSON.stringify(row)}});
   engineeringPaymentDrafts(projectId);
  }catch(err){const notice=root.querySelector('[data-eng-draft-notice]');notice.hidden=false;notice.textContent=err.message;}
 };
}

function ownerInstallmentPaid(model,projectId,planId,excludeId=''){
 const receipts=(model.transactions||[]).filter(row=>row.projectId===projectId&&row.ownerInstallmentId===planId&&row.type==='receipt'&&!row.sharedReturnId&&row.id!==excludeId);
 const reversals=new Map();
 for(const row of model.returns||[]){
  if(row.sourceKind!=='receipt'||!row.sourceId)continue;
  reversals.set(row.sourceId,(reversals.get(row.sourceId)||0)+(+row.amount||0));
 }
 return rnd(receipts.reduce((total,row)=>total+Math.max(0,(+row.amount||0)-(reversals.get(row.id)||0)),0));
}
function bindEngineeringReceipt(form,model,record,selected){
 const fields=form.elements,project=fields.namedItem('projectId'),stage=fields.namedItem('stageId'),item=fields.namedItem('stageItemId'),party=fields.namedItem('party');
 const projects=model.projects;
 bindStageFields(form,projects,selected);
 let suggestedOwner=projects.find(row=>row.id===project.value)?.owner||'';
 if(!record.id&&!party.value)party.value=suggestedOwner;
 project.addEventListener('change',()=>{
  const selectedProject=projects.find(row=>row.id===project.value);
  const owner=selectedProject?.owner||'';
  if(!party.value.trim()||party.value===suggestedOwner)party.value=owner;
  suggestedOwner=owner;
  const notice=form.querySelector('.processor-form-error');
  if(selectedProject&&notice?.textContent===receiptProjectRequired){notice.hidden=true;notice.textContent='';}
 });
 const installment=fields.namedItem('ownerInstallmentId'),total=fields.namedItem('amount');
 function refreshPlans(preferred=''){
  const plans=projects.find(row=>row.id===project.value)?.ownerInstallments||[];
  installment.replaceChildren(new Option('بدون ربط بدفعة',''),...plans.map(plan=>{
   const left=Math.max(0,rnd(plan.amount-ownerInstallmentPaid(model,project.value,plan.id,record.id)));
   const option=new Option(plan.title+' · المتبقي '+num(left)+' د.ع',plan.id);
   option.disabled=left<=0&&plan.id!==preferred;
   return option;
  }));
  installment.value=plans.some(plan=>plan.id===preferred)?preferred:'';
 }
 function selectPlan(){
  const plan=projects.find(row=>row.id===project.value)?.ownerInstallments?.find(row=>row.id===installment.value);
  if(!plan)return;
  const left=Math.max(0,rnd(plan.amount-ownerInstallmentPaid(model,project.value,plan.id,record.id)));
  if(!total.value)total.value=left||'';
  if(plan.stageId&&stage.value!==plan.stageId){
   stage.value=plan.stageId;stage.dispatchEvent(new Event('change'));
  }
 }
 project.addEventListener('change',()=>refreshPlans());
 installment.addEventListener('change',selectPlan);
 refreshPlans(record.ownerInstallmentId||selected.ownerInstallmentId||'');
 if(!record.id)selectPlan();
 const choices=[
  [project,'project','إضافة مشروع'],[stage,'stage','إضافة مرحلة'],[item,'detail','إضافة تفصيل'],[party,'owner','حفظ صاحب المشروع']
 ];
 for(const [control,option,label] of choices){
  const button=document.createElement('button');
  button.type='button';button.className='btn secondary small';button.textContent=label;
  control.closest('.field').append(button);
  button.onclick=()=>{
   const name=option==='owner'?party.value.trim():window.prompt(label,'')?.trim();
   if(!name)return;
   const previousProject=project.value,previousStage=stage.value,payer=party.value,linkedPlan=installment.value;
   try{
    B().commit({scope:form.dataset.engScope,type:'payment-option',input:{option,name,projectId:project.value,stageId:stage.value}});
    projects.splice(0,projects.length,...read().projects);
    if(option==='project'){
     const created=projects.find(row=>paymentName(row.name)===paymentName(name));
     if(!created)return;
     if(project.tagName==='SELECT'){
      if(![...project.options].some(row=>row.value===created.id))project.add(new Option(created.name,created.id));
      project.value=created.id;
     }else{
      project.value=created.id;
      const display=project.closest('.field').querySelector('[readonly]');
      if(display)display.value=created.name;
     }
     project.dispatchEvent(new Event('change'));
    }else if(option==='stage'||option==='detail'){
     project.dispatchEvent(new Event('change'));party.value=payer;refreshPlans(linkedPlan);
     const newStage=projects.find(row=>row.id===previousProject)?.constructionStages?.find(row=>option==='stage'?paymentName(row.name)===paymentName(name):row.id===previousStage);
     if(newStage){
      stage.value=newStage.id;
      stage.dispatchEvent(new Event('change'));
      if(option==='detail')item.value=newStage.items?.find(row=>paymentName(row.name)===paymentName(name))?.id||'';
     }
    }
   }catch(err){error(form,err.message);}
  };
 }
}

function cash(kind='receipt',id='',projectId='',fixedProject=false,construction={}){
 const m=read(),x=m.transactions.find(t=>t.id===id)||{};
 if(kind==='payment'&&(!id||x.optionalVoucher||x.type==='purchase_payment'))return engineeringPaymentForm(id,projectId,construction);
 const f=modal((id?'تعديل ':'')+(kind==='receipt'?'سند قبض هندسي':'سند دفع هندسي'),`${(id?window.HAInvoiceLayout?.companyHeader?.(window.HAInvoiceLayout?.companyForDocument?.(window.HA_ACCOUNTING_COMPANY,x)||window.HA_ACCOUNTING_COMPANY):window.HAInvoiceLayout?.documentHeaderEditor?.(window.HA_ACCOUNTING_COMPANY,'engAdvancedCash'))||''}<form id="engAdvancedCash" class="processor-mobile-form" data-ha-voucher-kind="${kind}" data-ha-voucher-scope="engineering" data-ha-voucher-id="${esc(id)}" ${id?'data-ha-voucher-edit="1"':''}>${id?'':'<input type="hidden" name="kind" value="'+kind+'">'}<div class="form-grid">${id?field('نوع السند',`<select name="kind"><option value="receipt" ${kind==='receipt'?'selected':''}>قبض</option><option value="payment" ${kind==='payment'?'selected':''}>دفع</option></select>`):''}${field('رقم السند',input('number','text',x.number,'placeholder="تلقائي"'))}${field('التاريخ',input('date','date',x.date||today(),'required'))}${projectField(m,x.projectId||projectId,kind==='receipt'?'':!id&&fixedProject?projectId:'')}${stageFields()}${field(kind==='receipt'?'المبلغ مستلم من صاحب المشروع':'ندفع إلى',input('party','text',x.party||x.payee,'list="engCashParties" required'))}${kind==='receipt'?field('دفعة صاحب المشروع المرتبطة','<select name="ownerInstallmentId"></select>'):''}${field('الحساب النقدي',`<select name="paymentChannel"><option value="cash">الصندوق</option><option value="bank" ${x.paymentChannel==='bank'||x.paymentMode==='bank'?'selected':''}>المصرف</option></select>`)}${kind==='payment'||id?field('نوع المصروف',input('category','text',x.category||'مصروف هندسي')):''}${field('المبلغ بالدينار',input('amount','number',x.amount||'','min="0.01" step="0.01" required'))}${kind==='payment'||id?field('رقم الوصل أو المرجع',input('reference','text',x.reference,'maxlength=80')):''}${id&&kind==='payment'?field('المدفوع فعلياً',input('paidAmount','number',x.paidAmount??x.amount,'min="0" step="0.01" required')):''}${kind==='receipt'?field('الغرض',input('purpose','text',x.purpose,'maxlength=120')):''}${field('البيان',`<textarea name="memo" rows="3">${esc(x.memo)}</textarea>`)}</div><datalist id="engCashParties">${[...m.contacts,...m.payees].filter(p=>!p.projectId||p.projectId===(x.projectId||projectId)).map(p=>`<option value="${esc(p.name)}">`).join('')}</datalist><div class="form-actions"><button type="button" data-engx="cancel" class="btn secondary">إلغاء</button><button type="submit" class="btn">حفظ السند</button></div></form>`);window.HAVoucherDesign?.decorate();if(kind==='receipt')bindEngineeringReceipt(f,m,x,{...x,...construction});else bindStageFields(f,m.projects,{...x,...construction});const first=values(f);let done=false;f.onsubmit=e=>{e.preventDefault();if(done)return;try{const v=values(f);if(projectId&&!id&&fixedProject&&kind!=='receipt')v.projectId=projectId;if(kind==='receipt'&&!v.projectId)fail(receiptProjectRequired);const strip=o=>{const z={...o};delete z.date;return JSON.stringify(z)};v.id=id;v.revision=id?JSON.stringify(x):undefined;v.dateOnly=id&&strip(v)===strip({...first,id,revision:JSON.stringify(x)});v.stageId=v.stageId||'';v.stageItemId=v.stageItemId||'';if(kind==='receipt')v.ownerReceipt=!!x.ownerReceipt||!id||!!v.ownerInstallmentId;if(!id)v.companyHeaderOverride=window.HAInvoiceLayout?.readDocumentHeader?.(f);const postedId=B().commit({scope:f.dataset.engScope,type:'cash',input:v});done=true;notifyAssistantEngineeringVoucher(f,'posted',postedId);try{B().close();B().refresh();}catch(uiError){console.error('Engineering voucher saved; view refresh failed',uiError);const notice=document.createElement('div');notice.className='notice';notice.setAttribute('role','status');notice.style.cssText='position:fixed;bottom:24px;left:12px;right:12px;z-index:3000;background:#fff4da;padding:14px;text-align:center';notice.textContent='تم حفظ السند؛ تعذر تحديث الواجهة. راجع سجل السندات قبل إعادة التسجيل.';document.body.append(notice);setTimeout(()=>notice.remove(),12000);}}catch(err){error(f,err.message);}};}
function material(id=''){const m=read(),p=m.materials.find(p=>p.id===id)||{},f=modal(id?'تعديل المنتج الهندسي':'إضافة منتج هندسي',`<form id="engProductForm"><div class="form-grid">${field('اسم المنتج',input('name','text',p.name,'required maxlength="100"'))}${field('الوحدة',input('unit','text',p.unit||'وحدة','required'))}${field('القسم',`<select name="categoryId">${options(m.categories,p.categoryId)}</select>`)}${!id?field('الرصيد الافتتاحي',input('qty','number',0,'min="0" step="0.001"')):''}${field('كلفة الوحدة',input('cost','number',p.cost||0,'min="0" step="0.01" '+(id?'readonly title="كلفة الدفعات تُعدل من فواتير الشراء"':'')))}${field('سعر البيع',input('salePrice','number',p.salePrice||0,'min="0" step="0.01"'))}${field('الباركود',input('barcode','text',p.barcode||''))}${field('انتهاء الصلاحية (اختياري)',input('expiryDate','date',p.expiryDate||''))}</div><div class="form-actions"><button type="button" data-engx="cancel" class="btn secondary">إلغاء</button><button class="btn">حفظ المنتج</button></div></form>`);f.onsubmit=e=>{e.preventDefault();try{commit(f,'material',{...values(f),id});}catch(err){error(f,err.message);}};}
function movement(kind='writeoff',id=''){const m=read(),x=m.writeoffs.find(w=>w.id===id)||{},f=modal(kind==='use'?'استهلاك مواد مشروع':'إخراج تالف أو منتهي',`<form id="engUseForm"><div class="form-grid">${field('المنتج',`<select name="materialId" required>${options(m.materials,x.materialId||'',false)}</select>`)}${field('المشروع',`<select name="projectId">${options(m.projects,x.projectId)}</select>`)}${field('التاريخ',input('date','date',x.date||today(),'required'))}${field('الكمية',input('qty','number',x.qty||'','min="0.001" step="0.001" required'))}${field('السبب / الملاحظات',input('memo','text',x.note||'','required'))}</div><p class="hint">يسحب من دفعات المخزون بالكلفة؛ لا ينشئ دفعة نقدية أو ديناً، ولا يغير الوصل الأصلي.</p><div class="form-actions"><button type="button" data-engx="cancel" class="btn secondary">إلغاء</button><button class="btn">حفظ الإخراج</button></div></form>`);f.onsubmit=e=>{e.preventDefault();try{commit(f,'writeoff',{...values(f),kind,id,revision:id?JSON.stringify(x):undefined});}catch(err){error(f,err.message);}};}
function settle(id){
 const m=read(),x=m.transactions.find(t=>t.id===id),due=m.due[id]||0;
 if(!x||due<=.001)return;
 const title=x.type==='material_sale'?'استلام دفعة هندسية':'تسجيل دفعة هندسية';
 const f=modal(title,`<form id="engSettleForm" class="processor-mobile-form">
 <p class="notice">${esc(x.number)} · ${esc(x.party||x.payee||'')}<br>المتبقي <b>${num(due)} د.ع</b></p>
 <div class="form-grid">${field('التاريخ',input('date','date',today(),'required'))}
 ${field('المبلغ بالدينار',input('amount','number',due,'min="0.01" step="0.01" inputmode="decimal" required'))}
 ${field('الصندوق / المصرف',`<select name="paymentChannel"><option value="cash">الصندوق</option><option value="bank">المصرف</option><option value="mixed">الصندوق والمصرف</option></select>`)}
 <div class="field full" hidden><label>حصة الصندوق (د.ع)</label>${input('cashPart','number','','min="0.01" step="0.01" inputmode="decimal" disabled')}<small class="hint">باقي مبلغ الدفعة يُسجّل بالمصرف.</small></div></div>
 <div class="form-actions"><button data-engx="cancel" type="button" class="btn secondary">إلغاء</button><button class="btn">حفظ الدفعة</button></div></form>`);
 const channel=f.elements.paymentChannel,part=f.elements.cashPart;
 channel.onchange=()=>{const split=channel.value==='mixed';part.closest('.field').hidden=!split;part.disabled=!split;part.required=split;};
 f.onsubmit=e=>{e.preventDefault();try{commit(f,'settle',{...values(f),id});}catch(err){error(f,err.message);}};
}
function stocktake(id=''){
 const m=read(),old=id&&m.stocktakes?.find(row=>row.id===id);
 if(id&&!old)return;
 const legacy=old&&!old.exactStocktake;
 const rows=old?old.items:m.materials.map(p=>({materialId:p.id,name:p.name,systemQty:p.qty,countedQty:p.qty}));
 const f=modal(old?'تعديل جرد المخزون':'جرد مخزون الهندسة',`<form id="engUpgradeStocktake">
  <div class="form-grid">${field('التاريخ',input('date','date',old?.date||today(),legacy?'readonly':'required'))}
   ${field('ملاحظات',input('memo','text',old?.memo||''))}</div>
  ${legacy?'<p class="hint">هذا الجرد محفوظ بصيغة قديمة. متاح تعديل الملاحظات.</p>':
   table(['المنتج','الرصيد قبل الجرد','الكمية الفعلية'],rows.map(p=>`<tr data-material="${esc(p.materialId)}">
    <td>${esc(p.name)}</td><td>${num(p.systemQty)}</td><td><input class="egx-count" type="number" value="${esc(p.countedQty)}" min="0" step="0.001" required></td></tr>`).join(''))}
  <div class="form-actions"><button type="button" data-engx="cancel" class="btn secondary">إلغاء</button><button class="btn">حفظ الجرد</button></div></form>`);
 f.onsubmit=e=>{
  e.preventDefault();
  try{commit(f,legacy?'stocktake-note':'stocktake',{...values(f),id,revision:old?JSON.stringify(old):'',
   items:[...f.querySelectorAll('[data-material]')].map(r=>({materialId:r.dataset.material,countedQty:r.querySelector('input').value}))});}
  catch(err){error(f,err.message);}
 };
}
const columns=['التاريخ','الرقم','المشروع','الجهة','الإجمالي — د.ع','المدفوع — د.ع','المتبقي — د.ع','الإجراءات'];
function table(headers,rows){return'<div class="table-wrap"><table><thead><tr>'+headers.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+ (rows||'<tr><td colspan="'+headers.length+'">لا توجد سجلات.</td></tr>')+'</tbody></table></div>';}
function txRows(list,m){return list.map(t=>`<tr><td>${esc(B().date(t.date))}</td><td>${button(esc([t.paymentLabel,t.number].filter(Boolean).join('، ')),'view',t.id)}</td><td>${esc(m.projects.find(p=>p.id===t.projectId)?.name||'بدون مشروع')}</td><td>${esc(t.party||t.payee)}</td><td>${num(t.amount)} د.ع</td><td>${num(t.paidAmount)}</td><td>${num(m.due[t.id]||0)}</td><td><div class="egx-actions">${button('التفاصيل','view',t.id)}${B().recordActions('doc',t.id)}${['material_sale','material_purchase','receipt','expense'].includes(t.type)?`<button type="button" class="btn secondary small" data-ha-edit-header="engineering" data-ha-header-id="${esc(t.id)}">تعديل الترويسة</button>`:''}${button('طباعة','print',t.id)}${button('PDF','pdf',t.id)}${button('كشف','ledger',t.party||t.payee||'')}${button('إرجاع','return',t.id)}${(m.due[t.id]||0)>0?button('تسديد','settle',t.id):''}</div></td></tr>`).join('');}
function expenseRegister(m){
 const manual=m.transactions.filter(t=>!t.sharedReturnId&&t.type==='expense');
 const {paidRows,balances}=B().freightStatus(m.transactions);
 const freight=paidRows.map(t=>({...t,paidAmount:t.amount,paymentChannel:t.channel,memo:t.description}));
 const list=[...manual,...freight].sort((a,b)=>b.date.localeCompare(a.date));
 const remaining=t=>Math.max(0,+m.due[t.id]||0);
 const isPaid=t=>Math.max(0,+t.paidAmount||0);
 const channel=t=>{
  if(t.invoiceId&&!t.channel)return 'غير موثقة';
  const channels=new Set((t.payments||[]).filter(p=>+p.amount>0).map(p=>p.paymentChannel||'cash'));
  if(channels.size>1||t.paymentChannel==='mixed')return 'الصندوق والمصرف';
  return (channels.values().next().value||t.paymentChannel||t.paymentMode)==='bank'?'المصرف':'الصندوق';
 };
 const projects=new Map(m.projects.map(p=>[p.id,p.name]));
 const kind=t=>t.category||'مصروف هندسي',categories=[...new Set(list.map(kind))].sort((a,b)=>a.localeCompare(b,'ar'));
 const rows=list.map(t=>`<tr data-eng-expense-date="${esc(t.date)}" data-eng-expense-kind="${esc(kind(t))}" data-eng-expense-project="${esc(t.projectId||'')}" data-eng-expense-amount="${+t.amount||0}" data-eng-expense-paid="${isPaid(t)}" data-eng-expense-due="${remaining(t)}" data-eng-expense-freight="${t.invoiceId?t.amount:0}">
 <td>${esc(B().date(t.date))}</td><td>${button(esc([t.paymentLabel,t.number].filter(Boolean).join('، ')),'view',t.id)}</td><td>${esc(projects.get(t.projectId)||'بدون مشروع')}</td><td>${esc(t.payee||t.party||'—')}</td><td>${esc(kind(t))}</td>
 <td>${esc(t.reference||'—')}</td><td>${esc(t.memo||'—')}</td><td>${isPaid(t)?esc(channel(t)):'—'}</td>
 <td>${num(t.amount)} د.ع</td><td>${num(isPaid(t))} د.ع</td><td>${num(remaining(t))} د.ع</td>
 <td>${t.invoiceId?button('التفاصيل','expense-detail',t.id)+button('فتح فاتورة الشراء','view',t.invoiceId):`${button('التفاصيل','view',t.id)} ${button('تعديل','edit',t.id)} <button type="button" class="btn secondary small" data-ha-edit-header="engineering" data-ha-header-id="${esc(t.id)}">تعديل الترويسة</button> ${button('طباعة','print',t.id)} ${button('PDF','pdf',t.id)} ${button('كشف','ledger',t.payee||t.party||'')} ${(m.due[t.id]||0)>0?button('تسديد','settle',t.id):''} ${button('إرجاع','return',t.id)} ${button('حذف','delete',t.id)}`}</td></tr>`).join('');
 return `<p class="hint">السجل يعرض جميع أنواع المصروفات المسجلة بسندات الدفع، وأجور النقل المسددة المرتبطة بفواتير الشراء.</p>
 <form data-eng-expense-filter class="processor-expense-filter"><div class="form-grid">
 ${field('من تاريخ',input('from','date'))}${field('إلى تاريخ',input('to','date'))}
 ${field('النوع',`<select name="category"><option value="">كل الأنواع</option>${categories.map(c=>`<option>${esc(c)}</option>`).join('')}</select>`)}
 ${field('المشروع',`<select name="projectId"><option value="">كل المشاريع</option>${options(m.projects,'',false)}</select>`)}
 ${field('بحث',input('search','text','','placeholder="السند، المستلم أو المرجع"'))}
 </div><div class="form-actions"><button class="btn" type="submit">عرض</button><button class="btn secondary" type="reset">مسح الفلاتر</button></div></form>
 <p class="notice" data-eng-expense-total aria-live="polite">${expenseTotals(list.length,list.reduce((n,t)=>n+(+t.amount||0),0),list.reduce((n,t)=>n+isPaid(t),0),list.reduce((n,t)=>n+remaining(t),0),freight.reduce((n,t)=>n+t.amount,0))}</p>
 <p class="hint" data-eng-expense-empty hidden>ماكو مصروفات تطابق الفلاتر.</p>
  ${table(['التاريخ','السند / الفاتورة','المشروع','المستلم','النوع','المرجع','الملاحظات','الدفع من','المبلغ','المدفوع','المتبقي','الإجراءات'],rows)}
 ${B().freightReview(balances)}`;
}
function expenseTotals(count,sum,paid,due,freight){
 return count+' حركة · الإجمالي '+num(sum)+' د.ع · المدفوع '+num(paid)+' د.ع · المتبقي '+num(due)+' د.ع · منها نقل مدفوع '+num(freight)+' د.ع';
}
function bindExpenseFilter(root){
 const form=root.querySelector('[data-eng-expense-filter]');
 if(!form)return;
 const rows=[...root.querySelectorAll('[data-eng-expense-date]')],total=root.querySelector('[data-eng-expense-total]'),empty=root.querySelector('[data-eng-expense-empty]');
 function applyFilters(filters){
  let sum=0,count=0,paid=0,due=0,freight=0;
  const query=String(filters.search||'').trim().toLowerCase();
  for(const row of rows){
   const d=row.dataset,visible=(!filters.from||d.engExpenseDate>=filters.from)&&(!filters.to||d.engExpenseDate<=filters.to)&&(!filters.category||d.engExpenseKind===filters.category)&&(!filters.projectId||d.engExpenseProject===filters.projectId)&&(!query||[...row.cells].slice(0,8).some(cell=>cell.textContent.toLowerCase().includes(query)));
   row.hidden=!visible;
   if(visible){sum+=Number(d.engExpenseAmount);paid+=Number(d.engExpensePaid);due+=Number(d.engExpenseDue);freight+=Number(d.engExpenseFreight);count++;}
  }
  total.textContent=expenseTotals(count,sum,paid,due,freight);empty.hidden=count>0||!rows.length;
 }
 form.onsubmit=e=>{e.preventDefault();const filters=values(form);if(filters.from&&filters.to&&filters.from>filters.to){alert('تاريخ البداية لازم يسبق تاريخ النهاية.');return;}applyFilters(filters);};
 form.onreset=()=>applyFilters({});
}
function dashboard(){const m=read(),cards=[['sales','فواتير المبيعات','🧾'],['purchases','فواتير المشتريات','🛒'],['vouchers','سندات القبض والدفع','💵'],['inventory','مخزون المنتجات','📦'],['returns','المرتجعات والإرجاعات','↩'],['quotes','عروض الأسعار','▤'],['pos','نقطة البيع','▣'],['consumption','الاستهلاك والتالف','◒'],['partners','الشركاء ورأس المال','♧'],['people','الزبائن والمجهزون','👥'],['debts','الديون','◷'],['dues','الأقساط والمستحقات','◷'],['expenses','المصروفات','−'],['projects','المشاريع والبيوت','🏗'],['payees','المستلمون','♙'],['representatives','المندوبون','♙'],['reports','التقارير والكشوف','▥']];const native=document.createElement('div');native.innerHTML=B().nativeDashboard();native.querySelectorAll('[data-go="engineering-report"]').forEach(n=>n.dataset.go='engineering-analytics');native.querySelectorAll('[data-go="daily-report"]').forEach(n=>n.dataset.go='engineering-daily');native.querySelectorAll('.page-head,.engineering-module-grid,.engineering-stocktake-panel').forEach(n=>n.remove());const html=`<div class="engineering-page egx-dashboard"><div class="page-head"><div><h1>لوحة الهندسة المعمارية</h1><p>مشاريع ومواد وفواتير وشركاء الهندسة · بيانات مستقلة عن المعالجات</p></div>${button('تخصيص المربعات','layout')}</div><div class="processor-module-grid dashboard-tiles">${cards.map(([k,n,i])=>`<button type="button" class="processor-module-card" data-engx="${k.startsWith('return-list:')?k:'go:'+k}" data-egx-tile="${k}" style="--card-color:#159a8c"><span class="module-ico dashboard-tile-icon">${i}</span><strong>${n}</strong><small>السجل والكشف والعمليات</small></button>`).join('')}</div><div class="engineering-legacy-dashboard">${B().funds?.()||''}${native.innerHTML}</div></div>`;return html;}
function page(route){if(!B()?.allowed())return'<p class="notice">هذا القسم لصاحب حساب الهندسة.</p>';if(route==='engineering-partners')return window.HAProcessorPartners.page();if(route==='engineering-returns')return B().returnsPage();if(['engineering','dashboard'].includes(route))return dashboard();const m=read();let title='',toolbar='',body='';
 if(route==='engineering-expenses'){
  title='مصروفات الهندسة';toolbar=button('＋ إضافة مصروف','payment');body=expenseRegister(m);
 }
 else if(['engineering-sales','engineering-purchases','engineering-pos','engineering-vouchers'].includes(route)){const sale=['engineering-sales','engineering-pos'].includes(route),purchase=route==='engineering-purchases',voucher=route==='engineering-vouchers',list=m.transactions.filter(t=>!t.sharedReturnId&&(sale?t.type==='material_sale':purchase?t.type==='material_purchase':['expense','receipt','purchase_payment'].includes(t.type)));title=sale?(route==='engineering-pos'?'نقطة بيع الهندسة':'مبيعات الهندسة'):purchase?'مشتريات الهندسة':'سندات القبض والدفع';toolbar=sale?button('＋ فاتورة بيع','sale')+button('بيع مباشر','direct'):purchase?button('＋ فاتورة شراء','purchase'):button('＋ سند قبض','receipt')+button('− سند دفع / مصروف','payment');body=table(columns,txRows(list.slice().sort((a,b)=>b.date.localeCompare(a.date)),m));}
 else if(route==='engineering-inventory'){title='مخزون منتجات الهندسة';toolbar=button('＋ منتج','material')+button('الأقسام','categories')+button('الجرد','stocktake')+button('تالف أو منتهي','writeoff')+button('استهلاك مشروع','use');body=table(['المنتج','القسم','الكمية','الكلفة','سعر البيع','الباركود','الصلاحية','الإجراءات'],m.materials.map(p=>{const days=p.expiryDate?Math.ceil((Date.parse(p.expiryDate)-Date.parse(today()))/86400000):null;return`<tr class="${days===null?'':days<0?'egx-expired':days<=30?'egx-near':''}"><td>${esc(p.name)}</td><td>${esc(m.categories.find(c=>c.id===p.categoryId)?.name||'بدون قسم')}</td><td>${num(p.qty)}</td><td>${num(p.cost)}</td><td>${num(p.salePrice)}</td><td>${esc(p.barcode)}</td><td>${p.expiryDate?esc(B().date(p.expiryDate)):'—'}${days!==null?(days<0?' · منتهي':days<=30?' · قريب الانتهاء':''):''}</td><td>${B().recordActions('material',p.id)}</td></tr>`}).join(''))+(m.stocktakes?.length?'<h3>سجل الجرد</h3>'+
 table(['الرقم','التاريخ','عدد المواد','الإجراءات'],m.stocktakes.slice().reverse().map(row=>`<tr><td>${esc(row.number)}</td>
 <td>${esc(B().date(row.date))}</td><td>${row.items?.length||0}</td><td>${B().recordActions('stocktake',row.id)}</td></tr>`).join('')):'');}
 else if(route==='engineering-quotes'){title='عروض أسعار الهندسة';toolbar=button('＋ عرض سعر','quote');body=table(['التاريخ','الرقم','الزبون','المبلغ','الحالة','الإجراءات'],m.quotes.map(q=>`<tr><td>${esc(B().date(q.date))}</td><td>${esc(q.number)}</td><td>${esc(q.party)}</td><td>${num(q.amount)} د.ع</td><td>${q.convertedId?'محول لفاتورة':'مفتوح'}</td><td>${button('طباعة العرض','quote-print',q.id)}${q.convertedId?'':B().recordActions('quote',q.id)}${!q.convertedId?button('تحويل إلى بيع','quote-convert',q.id):''}</td></tr>`).join(''));}
 else if(route==='engineering-consumption'){title='استهلاك مواد المشاريع والتالف';toolbar=button('استهلاك مشروع','use')+button('تالف / منتهي','writeoff');body='<p class="hint">الكلفة هنا للمتابعة المخزنية، ولا تخصم مرة ثانية من مشتريات المشروع المسجلة ولا تنشئ دفعة نقدية.</p>'+table(['التاريخ','الرقم','المنتج','المشروع','النوع','الكمية','الكلفة','السبب','الإجراء'],m.writeoffs.map(w=>`<tr><td>${esc(B().date(w.date))}</td><td>${esc(w.number)}</td><td>${esc(w.name)}</td><td>${esc(m.projects.find(p=>p.id===w.projectId)?.name||'—')}</td><td>${w.kind==='use'?'استهلاك':'تالف'}</td><td>${num(w.qty)}</td><td>${num(w.totalCost)}</td><td>${esc(w.note)}</td><td>${B().recordActions('writeoff',w.id)}</td></tr>`).join(''));}
 else if(route==='engineering-debts'){title='ديون ومستحقات الهندسة';body=table(columns,txRows(m.transactions.filter(t=>!t.sharedReturnId&&(m.due[t.id]||0)>0),m));}
 else if(route==='engineering-dues'){title='الأقساط واستحقاقات الهندسة';let rows='';for(const t of m.transactions.filter(t=>!t.sharedReturnId&&m.due[t.id]>0)){let left=m.due[t.id];for(const p of t.installments?.length?t.installments:[{dueDate:t.firstDue||t.date,amount:left,paid:0}]){const remaining=Math.min(left,Math.max(0,p.amount-(p.paid||0)));left-=remaining;if(remaining>0)rows+=`<tr class="${p.dueDate<today()?'egx-overdue':''}"><td>${esc(B().date(p.dueDate))}</td><td>${esc(t.number)}</td><td>${esc(t.party)}</td><td>${num(remaining)}</td><td>${button('التفاصيل','view',t.id)} ${B().recordActions('doc',t.id)} ${button('تسجيل دفعة','settle',t.id)}</td></tr>`;}}body=table(['الاستحقاق','الفاتورة','الجهة','المتبقي','الإجراء'],rows);}
 else if(route==='engineering-contacts'){title='زبائن ومجهزو الهندسة';toolbar=button('إضافة زبون','customer')+button('إضافة مجهز','supplier');const names=new Set([...m.contacts.map(c=>c.name),...m.transactions.filter(t=>!t.sharedReturnId).map(t=>t.party||t.payee).filter(Boolean)]);body=table(['الاسم','النوع','الهاتف','الإجراءات'],[...names].map(name=>{const p=m.contacts.find(c=>c.name===name);return`<tr><td>${esc(name)}</td><td>${p?.kind==='supplier'?'مجهز':p?.kind==='customer'?'زبون':'جهة مشروع'}</td><td>${esc(p?.phone)}</td><td>${button('كشف الحساب','ledger',name)}</td></tr>`}).join(''));}
 return`<div class="engineering-page egx-page"><div class="page-head"><div><h1>${title}</h1><p>دفتر الهندسة المعمارية</p></div></div><div class="toolbar">${toolbar}${button('طباعة الكشف','report')}${button('حفظ PDF','report-pdf')}</div><section class="panel">${body}</section></div>`;}
const groups=[
 {id:'eng-projects',label:'المشاريع والبيوت',icon:'🏗',pages:['engineering-projects'],items:[['projects','المشاريع والبيوت','🏗'],['project-new','إضافة مشروع','＋'],['payees','المستلمون وكشوفهم','♙'],['representatives','المندوبون وكشوفهم','♙']]},
 {id:'eng-sales',label:'المبيعات',icon:'🧾',pages:['engineering-sales','engineering-pos','engineering-quotes'],items:[['sale','فاتورة بيع جديدة','＋'],['direct','بيع مباشر دون مخزون','↗'],['go:sales','سجل المبيعات','▤'],['go:pos','نقطة البيع والباركود','▣'],['quote','عرض سعر جديد','▧'],['go:quotes','عروض الأسعار','☷']]},
 {id:'eng-purchases',label:'المشتريات',icon:'🛒',pages:['engineering-purchases'],items:[['purchase','فاتورة شراء جديدة','＋'],['go:purchases','سجل المشتريات','▤']]},
 {id:'eng-returns',label:'المرتجعات',icon:'↩',pages:['engineering-returns'],items:[['go:returns','المرتجعات · فتح السجل','↩'],['return-sale','مرتجع فاتورة بيع','🧾'],['return-purchase','مرتجع فاتورة شراء','🛒'],['return-receipt','مرتجع سند قبض','＋'],['return-payment','مرتجع سند دفع','−'],['return-statement','كشف المرتجعات','▥']]},
 {id:'eng-stock',label:'المخزون والمواد',icon:'📦',pages:['engineering-inventory','engineering-consumption'],items:[['material','إضافة منتج','＋'],['go:inventory','المنتجات والرصيد والصلاحية','▦'],['categories','الأقسام','▧'],['stocktake','جرد المخزون','✓'],['use','استهلاك مواد مشروع','◒'],['writeoff','تالف أو منتهي','⊖'],['go:consumption','سجل الاستهلاك والتالف','☷']]},
 {id:'eng-cash',label:'القبض والدفع',icon:'💵',pages:['engineering-vouchers'],items:[['receipt','سند قبض','＋'],['payment','سند دفع','−'],['go:vouchers','السندات وكشفها','☷'],['cash-ledger','كشف الصندوق','▥'],['bank-ledger','كشف المصرف','▥']]},
 {id:'eng-people',label:'الزبائن والمجهزون',icon:'👥',pages:['engineering-contacts'],items:[['customer','إضافة زبون','＋'],['supplier','إضافة مجهز','＋'],['go:people','الجهات وكشوفها','♙']]},
 {id:'eng-debts',label:'الديون والمستحقات',icon:'◷',pages:['engineering-debts','engineering-dues'],items:[['go:debts','الديون','▤'],['go:dues','الأقساط والاستحقاقات','◷']]},
 {id:'eng-partners',label:'الشركاء ورأس المال',icon:'♧',pages:['engineering-partners'],items:[['go:partners','الشركاء وأرصدتهم','♧'],['partner-new','إضافة شريك','＋'],['partner-plan','نسب الربح والخسارة','٪'],['partner-contribution','مساهمة رأس مال','＋'],['partner-capital','سحب رأس مال','−'],['partner-profit','صرف أرباح','↗'],['partner-distribution','توزيع فترة','≋'],['partner-statements','كشوف الشركاء','▥']]},
 {id:'eng-expenses',label:'المصروفات',icon:'−',pages:['engineering-expenses'],items:[['payment','إضافة مصروف','＋'],['go:expenses','السجل والكشف','▥']]},
 {id:'eng-reports',label:'التقارير والإعدادات',icon:'▥',pages:['engineering-analytics','engineering-daily','engineering-report','daily-report','settings'],items:[['reports','التقارير الهندسية','▥'],['daily','التقرير اليومي','◷'],['settings','الإعدادات والنسخ الاحتياطي','⚙']]}
];
function navigation(){if(!B()?.active())return null;return{key:'engineering-upgrade-v1',enabled:true,home:{page:'engineering',label:'لوحة الهندسة',action:'dashboard'},groups,run};}
function run(action,check=false){if(!B()?.allowed())return false;const valid=action.startsWith('return-list:')&&['sale','purchase','receipt','payment'].includes(action.slice(12))||['dashboard','sale','purchase','direct','quote','receipt','payment','material','categories','stocktake','use','writeoff','reports','projects','project-new','payees','representatives','daily','settings','customer','supplier','cash-ledger','bank-ledger','return-statement',...['sale','purchase','receipt','payment'].map(k=>'return-'+k),...['new','plan','contribution','capital','profit','distribution','statements'].map(k=>'partner-'+k),...Object.keys(routes).map(k=>'go:'+k)].includes(action);if(!valid)return false;if(check)return true;try{if(action.startsWith('return-list:')){B().returnList(action.slice(12));return true;}if(action.startsWith('go:')){B().go(routes[action.slice(3)]);return true;}if(action.startsWith('partner-')){B().go(routes.partners);window.HAProcessorPartners.action(action.slice(8));return true;}if(action.startsWith('return-')){B().go(routes.returns);B().returnAction(action.slice(7));return true;}if(action==='sale'||action==='purchase'||action==='quote')invoice(action);else if(action==='direct')invoice('sale','',true);else if(action==='receipt'||action==='payment')cash(action);else if(action==='material')material();else if(action==='use'||action==='writeoff')movement(action);else B().native(action);return true;}catch(err){alert(err.message);return false;}}
function layout(){const groups=[['sections','الأقسام','.egx-dashboard .processor-module-grid'],['stats','الإحصائيات','.egx-dashboard .engineering-dashboard-summary-cards']],html=groups.map(([id,label,selector])=>{const host=document.querySelector(selector),nodes=[...host?.children||[]];return `<h3>${label}</h3><ol class="egx-layout" data-layout-group="${id}">${nodes.map(n=>`<li draggable="true" data-key="${esc(id==='sections'?n.dataset.egxTile:n.dataset.egxStat)}"><label><input type="checkbox" ${n.hidden?'':'checked'}> ${esc(n.querySelector('strong,.label')?.textContent||n.textContent)}</label><button type="button" data-up>↑</button><button type="button" data-down>↓</button></li>`).join('')}</ol>`}).join(''),f=modal('تخصيص مربعات وإحصائيات الهندسة',`<form id="engLayoutForm"><p>إخفاء وإرجاع وترتيب المربعات بالأسهم أو بالسحب.</p>${html}<div class="form-actions"><button class="btn">حفظ الترتيب</button><button data-engx="cancel" type="button" class="btn secondary">إلغاء</button></div></form>`);let dragging;f.querySelectorAll('li').forEach(li=>{li.ondragstart=()=>dragging=li;li.ondragover=e=>e.preventDefault();li.ondrop=e=>{e.preventDefault();if(dragging&&dragging!==li&&dragging.parentElement===li.parentElement)li.before(dragging)};li.querySelector('[data-up]').onclick=()=>{if(li.previousElementSibling)li.previousElementSibling.before(li)};li.querySelector('[data-down]').onclick=()=>{if(li.nextElementSibling)li.nextElementSibling.after(li)}});f.onsubmit=e=>{e.preventDefault();try{const pref={};for(const ol of f.querySelectorAll('ol')){const value={order:[...ol.children].map(n=>n.dataset.key),hidden:[...ol.children].filter(n=>!n.querySelector('input').checked).map(n=>n.dataset.key)};if(ol.dataset.layoutGroup==='sections')Object.assign(pref,value);else pref.stats=value;}commit(f,'layout',pref);}catch(err){error(f,err.message);}};}
function mount(root){if(!B()?.active())return;bindExpenseFilter(root);const prefs=read().layout||{};for(const [selector,group,idKey]of [['.egx-dashboard .processor-module-grid',prefs,'egxTile'],['.egx-dashboard .engineering-dashboard-summary-cards',prefs.stats||{},'egxStat']]){const host=root.querySelector(selector);if(!host)continue;for(const [i,n]of [...host.children].entries())if(!n.dataset[idKey])n.dataset[idKey]=n.querySelector('.label,strong')?.textContent||'stat-'+i;const nodes=new Map([...host.children].map(n=>[n.dataset[idKey],n])),order=[...(group.order||[]),...nodes.keys()].filter((v,i,a)=>a.indexOf(v)===i);for(const key of order){const n=nodes.get(key);if(n){host.append(n);n.hidden=(group.hidden||[]).includes(key);}}}}
function handle(action,id){if(!B()?.allowed())return;try{if(action==='cancel')B().close();else if(action==='layout')layout();else if(action==='view')B().viewRecord?.(id);else if(action==='expense-detail')B().viewExpense?.(id);else if(action==='edit'){const x=read().transactions.find(t=>t.id===id);if(x?.type.startsWith('material_'))invoice(x.type==='material_sale'?'sale':'purchase',id,!!x.directSale);else cash(x?.type==='receipt'?'receipt':'payment',id);}else if(action==='writeoff-edit'){const w=read().writeoffs.find(w=>w.id===id);if(w)movement(w.kind==='use'?'use':'writeoff',id);}else if(action==='material')material(id);else if(action==='delete')B().recordAction('delete','doc',id);else if(action==='settle')settle(id);else if(action==='print'||action==='pdf')B().printInvoice(id,action==='pdf'?'pdf':'print');else if(action==='ledger')B().ledger('party',id);else if(action==='return'){B().go(routes.returns);B().returnSource(id);}else if(action==='quote-convert'){const q=read().quotes.find(q=>q.id===id);if(q&&!q.convertedId)invoice('sale','',!!q.directSale,id);}else if(action==='quote-print')B().printQuote(id);else if(action==='scan')B().scan(id);else if(action==='report'||action==='report-pdf')window.HABusinessPrint?.report(action==='report-pdf'?'pdf':'print');else run(action);}catch(err){const f=document.querySelector('#modal form');if(f)error(f,err.message);else alert(err.message);}}
window.HAEngineeringUpgrade={apply,ownerInstallmentPaid,stageFields,bindStageFields,engineeringPaymentDrafts,engineeringPaymentForm,handle,page,dashboard,mount,navigation,run,invoice,cash,material,stocktake,settle,consume,schedule};if(typeof document!=='undefined'){B()?.seedDemo?.();document.addEventListener('click',e=>{const b=e.target.closest('[data-engx]');if(!b)return;e.preventDefault();handle(b.dataset.engx,b.dataset.engxId);});if(B()?.active())B().refresh();}
})();
