/* Each section has its own partner book. Monetary amounts use integer hundredths. */
(()=>{'use strict';if(window.HAProcessorPartners)return;
const copy=x=>JSON.parse(JSON.stringify(x)),fail=message=>{throw Error(message)},round=n=>Math.round((Number(n)+Number.EPSILON)*100),money=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(n),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const kinds={contribution:'مساهمة رأس مال',capital:'سحب رأس مال',profit:'صرف أرباح'};
function book(value){return{partners:[],plans:[],transactions:[],distributions:[],...copy(value||{})};}
function date(value,today){if(!/^\d{4}-\d{2}-\d{2}$/.test(value)||!Number.isFinite(Date.parse(value))||new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value||value>today)fail('اختر تاريخاً صحيحاً لا يتجاوز اليوم.');return value;}
function cents(value,signed=false){const n=Number(value);if(String(value).trim()===''||!Number.isFinite(n)||Math.abs(n)>1e11||(!signed&&n<=0)||Math.abs(n*100-Math.round(n*100))>0.001)fail('أدخل مبلغاً صحيحاً بحد أقصى منزلتين عشريتين.');return round(n);}
function percent(value){const n=Number(value);if(String(value).trim()===''||!Number.isFinite(n)||n<0||n>100||Math.abs(n*100-Math.round(n*100))>0.001)fail('النسبة من صفر إلى 100 وبمنزلتين عشريتين كحد أقصى.');return round(n);}
function rows(b,id,to='9999-12-31'){const result=b.transactions.filter(x=>x.partnerId===id&&x.date<=to).map(x=>({...x,capital:x.kind==='contribution'?x.cents:x.kind==='capital'?-x.cents:0,profit:x.kind==='profit'?-x.cents:0,label:kinds[x.kind]}));for(const d of b.distributions)if(d.to<=to){const a=d.shares.find(x=>x.partnerId===id);if(a)result.push({id:d.id,date:d.to,createdAt:d.createdAt,label:d.cents>=0?'حصة ربح معتمدة':'حصة خسارة معتمدة',capital:a.cents<0?a.cents:0,profit:a.cents>0?a.cents:0,note:d.note,period:d.from+' — '+d.to,rate:a.rate});}return result.sort((a,z)=>a.date.localeCompare(z.date)||(a.createdAt||0)-(z.createdAt||0));}
function balance(b,id,to){return rows(b,id,to).reduce((s,r)=>({capital:s.capital+r.capital,profit:s.profit+r.profit}),{capital:0,profit:0});}
function allocate(total,rates){const sign=total<0?-1:1,amount=Math.abs(total),parts=rates.map((r,i)=>({partnerId:r.partnerId,rate:r.rate,cents:Number(BigInt(amount)*BigInt(r.rate)/10000n),remainder:Number(BigInt(amount)*BigInt(r.rate)%10000n),i}));let left=amount-parts.reduce((n,r)=>n+r.cents,0);const ordered=parts.slice().sort((a,b)=>b.remainder-a.remainder||a.i-b.i);for(let i=0;i<left;i++)ordered[i].cents++;return parts.map(({partnerId,rate,cents})=>({partnerId,rate,cents:cents*sign}));}
function preview(b,input,today){const from=date(input.from,today),to=date(input.to,today);if(from>to)fail('بداية الفترة يجب أن تسبق نهايتها.');if(b.distributions.some(x=>from<=x.to&&to>=x.from))fail('هذه الفترة تتداخل مع توزيع معتمد؛ لا يمكن توزيع الربح مرتين.');if(b.distributions.some(x=>x.to>=from))fail('اعتمد الفترات بالترتيب الزمني.');const plan=b.plans.filter(x=>x.date<=from).at(-1);if(!plan)fail('احفظ نسب الشركاء بتاريخ لا يتجاوز بداية الفترة أولاً.');if(b.plans.some(x=>x.date>from&&x.date<=to))fail('النسب تغيرت داخل هذه الفترة؛ قسمها إلى فترتين عند تاريخ التغيير.');const total=cents(input.amount,true);if(!total)fail('لا يوجد ربح أو خسارة لتوزيعها.');const eligible=plan.shares.filter(s=>b.partners.some(p=>p.id===s.partnerId&&p.date<=from));if(eligible.length!==plan.shares.length)fail('أحد الشركاء لم يبدأ في تاريخ بداية الفترة.');const rates=eligible.map(s=>({partnerId:s.partnerId,rate:total>=0?s.profit:s.loss}));if(rates.reduce((n,r)=>n+r.rate,0)!==10000)fail('مجموع نسب الربح والخسارة يجب أن يكون 100٪.');return{from,to,cents:total,planId:plan.id,shares:allocate(total,rates)};}
function apply(source,command,env){const m=copy(source),b=m.book=book(m.book),today=env.today,uid=env.uid,stamp=env.now||Date.now(),input=command.input||{},partner=b.partners.find(p=>p.id===input.partnerId);function account(code,name,type){let a=m.accounts.find(a=>a.code===code);if(a&&a.type!==type)fail('نوع الحساب '+code+' غير مناسب؛ راجع دليل الحسابات.');if(!a){a={id:uid(),code,name,type,sub:'حسابات الشركاء'};m.accounts.push(a);}return a.id;}
 function post(id,pid,d,total,lines,note){if(!Number.isFinite(total)||!lines.length||lines.some(l=>!Number.isFinite(l.debit)||!Number.isFinite(l.credit))||Math.abs(lines.reduce((n,l)=>n+l.debit-l.credit,0))>.001)fail('القيد غير متوازن.');m.entries.push({id:uid(),number:'PT-'+id,date:d,source:'processor-partner',processorPartnerId:pid,partnerRecordId:id,kind:'partner',cashId:input.cashId||null,total,memo:note,createdAt:stamp,lines});}
 if(command.type==='profile'){const name=String(input.name||'').trim();if(!name||name.length>100)fail('أدخل اسم الشريك، بحد أقصى 100 حرف.');if(b.partners.some(p=>p.id!==input.partnerId&&p.name.trim().toLocaleLowerCase()===name.toLocaleLowerCase()))fail('اسم الشريك موجود.');const start=date(input.date,today);if(partner&&start!==partner.date&&(rows(b,partner.id).length||b.plans.some(p=>p.shares.some(s=>s.partnerId===partner.id))))fail('تاريخ بداية الشريك مرتبط بحركات أو نسب محفوظة.');const data={name,phone:String(input.phone||'').trim().slice(0,40),address:String(input.address||'').trim().slice(0,250),note:String(input.note||'').trim().slice(0,1000),date:start};if(partner){partner.history=partner.history||[];partner.history.push({at:stamp,before:{name:partner.name,phone:partner.phone,address:partner.address,note:partner.note,date:partner.date}});Object.assign(partner,data);}else b.partners.push({id:uid(),...data,active:true,createdAt:stamp});}
 else if(command.type==='plan'){const d=date(input.date,today);if(b.plans.some(p=>p.date>d)||b.distributions.some(x=>x.to>=d))fail('احفظ النسب الجديدة بتاريخ لاحق لآخر نسب محفوظة وآخر فترة معتمدة.');const previous=b.plans.find(p=>p.date===d);
  if(previous&&input.revision!==JSON.stringify(previous))fail('تغيرت النسب؛ افتح النموذج من جديد.');
  const active=b.partners.filter(p=>p.active!==false&&p.date<=d),shares=(input.shares||[]).map(s=>({partnerId:s.partnerId,profit:percent(s.profit),loss:percent(s.loss)}));if(!active.length||shares.length!==active.length||new Set(shares.map(s=>s.partnerId)).size!==active.length||shares.some(s=>!active.some(p=>p.id===s.partnerId)))fail('حدد نسب جميع الشركاء الفعالين في هذا التاريخ.');for(const key of ['profit','loss'])if(shares.reduce((n,s)=>n+s[key],0)!==10000)fail('مجموع نسب الربح ومجموع نسب الخسارة يجب أن يساويا 100٪ كلٌ على حدة.');const plan={id:previous?.id||uid(),date:d,shares,createdAt:previous?.createdAt||stamp,note:String(input.note||'').slice(0,1000)};
  if(previous){
   plan.history=[...(previous.history||[]),{at:stamp,shares:previous.shares,note:previous.note}];
   b.plans[b.plans.indexOf(previous)]=plan;
  }else b.plans.push(plan);}
 else if(command.type==='transaction'||command.type==='settle'){if(!partner||partner.active===false)fail('اختر شريكاً فعالاً.');const d=date(input.date,today);if(d<partner.date||rows(b,partner.id).some(x=>x.date>d))fail('سجل الحركة بتاريخ لا يسبق بداية الشريك أو آخر حركة له.');const cash=m.accounts.find(a=>a.id===input.cashId&&['1101','1102'].includes(a.code)&&a.type==='asset');if(!cash)fail('اختر حساب الصندوق أو المصرف.');const balances=balance(b,partner.id,d),movements=command.type==='settle'?[{kind:'capital',cents:balances.capital},{kind:'profit',cents:balances.profit}].filter(x=>x.cents>0):[{kind:input.kind,cents:cents(input.amount)}];if(command.type==='settle'&&(balances.capital<0||balances.profit<0||!movements.length))fail('يجب تسوية الخسائر أو وجود رصيد مستحق أولاً.');for(const movement of movements){const k=movement.kind,n=movement.cents;if(!Object.hasOwn(kinds,k))fail('نوع الحركة غير صحيح.');if(k==='capital'&&n>balances.capital||k==='profit'&&n>balances.profit)fail('المبلغ يتجاوز الرصيد المستحق لهذا النوع.');const id=uid(),equity=k==='profit'?account('2205','أرباح الشركاء المستحقة','liability'):account('3101','رأس المال','equity'),amount=n/100,inc=k==='contribution',note=String(input.note||'').slice(0,1000),record={id,partnerId:partner.id,date:d,cents:n,kind:k,cashId:cash.id,note,createdAt:stamp};b.transactions.push(record);post(id,partner.id,d,amount,inc?[{accountId:cash.id,debit:amount,credit:0},{accountId:equity,debit:0,credit:amount}]:[{accountId:equity,debit:amount,credit:0},{accountId:cash.id,debit:0,credit:amount}],kinds[k]+' · '+partner.name+(note?' · '+note:''));}}
 else if(command.type==='edit-transaction'){
  const movement=b.transactions.find(row=>row.id===input.id&&row.partnerId===partner?.id);
  if(!movement||input.revision!==JSON.stringify(movement))fail('تغيرت الحركة؛ افتح الكشف من جديد.');
  const d=date(input.date,today);
  if(d<partner.date)fail('تاريخ الحركة لازم يكون بعد بداية الشريك أو بنفس اليوم.');
  const cash=m.accounts.find(a=>a.id===input.cashId&&['1101','1102'].includes(a.code)&&a.type==='asset');
  if(!cash)fail('اختر حساب الصندوق أو المصرف.');
  const n=cents(input.amount),note=String(input.note||'').slice(0,1000);
  if(partner.active===false&&(n!==movement.cents||d!==movement.date||cash.id!==movement.cashId))
   fail('الشريك موقوف بعد التسوية؛ يسمح بتعديل بيان الحركة.');
  const linked=m.entries.filter(entry=>entry.source==='processor-partner'&&entry.partnerRecordId===movement.id&&entry.processorPartnerId===partner.id);
  if(linked.length!==1)fail('تعذر تحديد القيد المرتبط بهذي الحركة.');
  const old={date:movement.date,cents:movement.cents,cashId:movement.cashId,note:movement.note};
  Object.assign(movement,{date:d,cents:n,cashId:cash.id,note});
  let capital=0,profit=0;
  for(const row of rows(b,partner.id)){
   capital+=row.capital;
   profit+=row.profit;
   if(row.kind==='capital'&&capital<0||row.kind==='profit'&&profit<0)
    fail('هذا التعديل يخلي سحب رأس المال أو صرف الأرباح يتجاوز الرصيد بتاريخ الحركة.');
  }
  const entry=linked[0],amount=n/100;
  const equity=movement.kind==='profit'?account('2205','أرباح الشركاء المستحقة','liability'):account('3101','رأس المال','equity');
  const lines=movement.kind==='contribution'
   ?[{accountId:cash.id,debit:amount,credit:0},{accountId:equity,debit:0,credit:amount}]
   :[{accountId:equity,debit:amount,credit:0},{accountId:cash.id,debit:0,credit:amount}];
  movement.history=[...(movement.history||[]),{at:stamp,before:old}];
  Object.assign(entry,{date:d,cashId:cash.id,total:amount,lines,memo:kinds[movement.kind]+' · '+partner.name+(note?' · '+note:'')});
 }
 else if(command.type==='edit-distribution-note'){
  const record=b.distributions.find(row=>row.id===input.id);
  if(!record||input.revision!==JSON.stringify(record))fail('تغير سجل التوزيع؛ افتحه من جديد.');
  const note=String(input.note||'').trim().slice(0,1000);
  if(!note)fail('اكتب بيان التوزيع.');
  record.history=[...(record.history||[]),{at:stamp,note:record.note}];
  record.note=note;
 }
 else if(command.type==='distribution'){const d=preview(b,input,today);if(input.previewKey!==JSON.stringify(d))fail('تغيرت النسب أو الفترة. اعرض المعاينة مجدداً قبل الاعتماد.');const note=String(input.note||'').trim();if(!note)fail('اكتب بيان أساس مبلغ الربح أو الخسارة المعتمد.');const retained=account('3201','الأرباح المحتجزة','equity'),target=d.cents>0?account('2205','أرباح الشركاء المستحقة','liability'):account('3101','رأس المال','equity'),id=uid();for(const share of d.shares){if(!share.cents)continue;const amount=Math.abs(share.cents)/100;post(id,share.partnerId,d.to,amount,d.cents>0?[{accountId:retained,debit:amount,credit:0},{accountId:target,debit:0,credit:amount}]:[{accountId:target,debit:amount,credit:0},{accountId:retained,debit:0,credit:amount}],(d.cents>0?'تخصيص ربح':'تخصيص خسارة')+' · '+b.partners.find(p=>p.id===share.partnerId).name);}b.distributions.push({...d,id,note:note.slice(0,1000),createdAt:stamp,basis:copy(input.basis||{})});}
 else if(command.type==='archive'){if(!partner)fail('الشريك غير موجود.');const bal=balance(b,partner.id);if(bal.capital||bal.profit)fail('سوِّ رأس المال والأرباح قبل إيقاف الشريك.');const rate=b.plans.at(-1)?.shares.find(s=>s.partnerId===partner.id);if(rate&&(rate.profit||rate.loss))fail('احفظ نسباً جديدة بحصة صفر لهذا الشريك قبل إيقافه.');partner.active=false;partner.archivedAt=stamp;}
 else fail('العملية غير معروفة.');return m;
}
function estimate(data,from,to){const between=x=>x.date>=from&&x.date<=to;
 if(data.engineering&&data.profitRows){
  const rows=data.profitRows.filter(between),sum=component=>rows.filter(row=>row.component===component).reduce((total,row)=>total+(+row.value||0),0);
  return {sales:sum('sales'),cost:-sum('cost'),income:sum('income'),delivery:sum('delivery'),
   expenses:-sum('expense'),writeoff:-sum('writeoff'),total:round(rows.reduce((total,row)=>total+(+row.value||0),0))/100};
 }
let sales=0,cost=0;for(const d of (data.docs||[]).filter(d=>d.kind==='sale'&&between(d))){sales+=(+d.subtotal||d.items?.reduce((n,i)=>n+(+i.qty||0)*(+i.price||0),0)||0)-(+d.discount||0);cost+=(d.items||[]).reduce((n,i)=>n+(+i.qty||0)*(+i.cost||0),0);}for(const r of (data.returns||[]).filter(r=>r.kind==='sale_return'&&between(r))){const original=(data.docs||[]).find(d=>String(d.id)===String(r.sourceId));
 const goods=(+r.amount||0)-(+r.deliveryAmount||0),originalGoods=original?(+original.amount||0)-(original.deliveryInTotal?(+original.deliveryFee||0):0):0;
 const tax=r.taxAmount??(originalGoods?goods*(+original.taxAmount||0)/originalGoods:0);
 sales-=goods-(+tax||0);cost-=(r.items||[]).reduce((n,i)=>n+(+i.qty||0)*(+i.cost||0),0);}const income=(data.externalIncome||[]).filter(between).reduce((n,x)=>n+(+x.amount||0),0),delivery=(data.delivery||[]).filter(between).reduce((n,x)=>n+(x.kind==='income'?1:-1)*(+x.amount||0),0),expenses=(data.expenses||[]).filter(between).reduce((n,x)=>n+(+x.amount||0),0),writeoff=(data.writeoffs||[]).filter(between).reduce((n,x)=>n+(+x.totalCost||0),0);return{sales,cost,income,delivery,expenses,writeoff,total:(round(sales-cost+income+delivery-expenses-writeoff))/100};}
const primaryBridge=()=>window.HA_ENGINEERING_BRIDGE?.active()?window.HA_ENGINEERING_PARTNER_BRIDGE:window.HA_PARTNER_BRIDGE,
bridge=()=>window.HA_EXPANDED_PARTNER_BRIDGE?.allowed()?window.HA_EXPANDED_PARTNER_BRIDGE:primaryBridge(),read=()=>bridge()?.read(),today=()=>bridge().today(),showMoney=n=>{const c=bridge()?.currency?.();return money(n/100)+' '+esc(!c||c==='IQD'?'د.ع':c);},field=(label,control)=>'<div class="field"><label>'+label+'</label>'+control+'</div>',input=(name,type,value='',attrs='')=>`<input name="${name}" type="${type}" value="${esc(value)}" ${attrs}>`,button=(label,action,value='')=>`<button type="button" class="btn secondary small" data-pp="${action}" data-pp-id="${esc(value)}">${label}</button>`;
function dialog(title,html){bridge().modal(title,html);const form=document.querySelector('#modal #ppForm');if(form)form.dataset.ppScope=bridge().scope();document.querySelector('#modal [data-pp-cancel]')?.addEventListener('click',()=>bridge().close());return form;}
function formHTML(fields,submit='حفظ'){return`<form id="ppForm"><p class="notice" data-pp-error hidden></p><div class="form-grid">${fields}</div><div data-pp-preview></div><div class="form-actions"><button class="btn" type="submit">${submit}</button><button class="btn secondary" type="button" data-pp-cancel>إلغاء</button></div></form>`;}
function error(form,message){const el=form.querySelector('[data-pp-error]');el.hidden=false;el.textContent=message;}
function values(form){return Object.fromEntries(new FormData(form));}
function bindSave(form,type,extra={}){let saved=false;form.onsubmit=e=>{e.preventDefault();if(saved)return;try{bridge().commit({type,scope:form.dataset.ppScope,input:{...values(form),...extra}});saved=true;bridge().close();bridge().refresh();}catch(err){error(form,err.message);}};}
function showPartnerNotice(message){
 const modal=document.getElementById('modal');
 const host=modal?.open?modal.querySelector('#modalBody'):document.querySelector('#view .pp-page')||document.getElementById('view');
 if(!host)return;
 let notice=host.querySelector('[data-pp-notice]');
 if(!notice){
  notice=document.createElement('p');
  notice.className='notice';
  notice.dataset.ppNotice='';
  notice.setAttribute('role','alert');
  host.prepend(notice);
 }
 notice.textContent=message;
}
function profile(id,message=''){
 const currentBridge=bridge();
 const scope=currentBridge.scope();
 const key=id?'edit:'+id:'new';
 let form=window.HA_WORKSPACE_FORMS?.focusExistingForm?.(form=>
  form.id==='ppForm'&&form.dataset.ppProfile===key&&form.dataset.ppScope===scope
 );
 if(!form){
  const p=read().book.partners.find(partner=>partner.id===id)||{};
  form=dialog(p.id?'تعديل معلومات الشريك':'إضافة شريك',formHTML(
   field('اسم الشريك',input('name','text',p.name,'required maxlength="100"'))+
   field('تاريخ البداية',input('date','date',p.date||today(),'required'))+
   field('الهاتف',input('phone','tel',p.phone))+
   field('العنوان',input('address','text',p.address))+
   field('الملاحظات',`<textarea name="note" rows="3">${esc(p.note)}</textarea>`),
   'حفظ الشريك'
  ));
  form.dataset.ppProfile=key;
  bindSave(form,'profile',{partnerId:p.id});
 }
 if(message)error(form,message);
 form.querySelector('[name="name"]')?.focus({preventScroll:true});
}
function requirePartner(){
 profile('', 'احفظ بيانات الشريك أولاً، وبعدها ارجع للخيار اللي اخترته.');
}
function contributionsByPartner(book,partners,to){
 const byId=new Map(partners.map(partner=>[partner.id,0]));
 for(const movement of book.transactions){
  if(movement.kind==='contribution'&&movement.date<=to&&byId.has(movement.partnerId)){
   byId.set(movement.partnerId,byId.get(movement.partnerId)+(+movement.cents||0));
  }
 }
 const total=[...byId.values()].reduce((sum,value)=>sum+value,0);
 return {byId,total};
}
function suggestedCapitalRates(contributions){
 const {byId,total}=contributions;
 if(total<=0)return new Map();
 const denominator=BigInt(total);
 const shares=[...byId].map(([id,cents])=>{
  const points=BigInt(cents)*10000n;
  return {id,rate:Number(points/denominator),remainder:points%denominator};
 });
 const left=10000-shares.reduce((sum,share)=>sum+share.rate,0);
 shares.sort((a,b)=>a.remainder===b.remainder?0:a.remainder>b.remainder?-1:1);
 for(const share of shares.slice(0,left))share.rate++;
 return new Map(shares.map(share=>[share.id,share.rate]));
}
function planForm(id){const m=read(),active=m.book.partners.filter(p=>p.active!==false);if(!active.length){requirePartner();return;}const prev=m.book.plans.at(-1),form=dialog('نسب الربح والخسارة',formHTML(field('بدء تطبيق النسب',input('date','date',today(),'required'))+`<div class="field full"><button type="button" class="btn secondary" data-pp-capital-rates>تعبئة النسب حسب المساهمات</button><p class="hint">تعبئة مقترحة حسب المساهمات إلى تاريخ بدء الخطة. راجع النسب واضغط حفظ لاعتمادها.</p></div>`+active.map(p=>{const s=prev?.shares.find(x=>x.partnerId===p.id);return`<div class="field full pp-rate-row" data-pp-rate="${esc(p.id)}"><strong>${esc(p.name)}</strong><label>ربح ٪${input('profit-'+p.id,'number',(s?.profit||0)/100,'min="0" max="100" step="0.01" required')}</label><label>خسارة ٪${input('loss-'+p.id,'number',(s?.loss||0)/100,'min="0" max="100" step="0.01" required')}</label></div>`}).join('')+field('البيان',input('note','text',prev?.note||''))));
 const target=[...form.querySelectorAll('[data-pp-rate]')].find(row=>row.dataset.ppRate===id);
 target?.querySelector('input')?.focus();
 form.querySelector('[data-pp-capital-rates]').onclick=()=>{
  try{
   const start=date(values(form).date,today());
   const current=read().book;
   const eligible=active.filter(partner=>partner.date<=start);
   const rates=suggestedCapitalRates(contributionsByPartner(current,eligible,start));
   if(!rates.size)fail('سجّل مساهمات رأس المال أولاً.');
   if(eligible.length!==active.length)fail('اختر تاريخ بدء يشمل جميع الشركاء المعروضين.');
   for(const row of form.querySelectorAll('[data-pp-rate]')){
    const rate=rates.get(row.dataset.ppRate)||0;
    for(const input of row.querySelectorAll('input'))input.value=String(rate/100);
   }
   form.querySelector('[data-pp-error]').hidden=true;
  }catch(err){error(form,err.message);}
 };
 form.onsubmit=e=>{e.preventDefault();try{const v=values(form);bridge().commit({type:'plan',scope:form.dataset.ppScope,input:{date:v.date,note:v.note,revision:prev?.date===v.date?JSON.stringify(prev):undefined,shares:active.map(p=>({partnerId:p.id,profit:v['profit-'+p.id],loss:v['loss-'+p.id]}))}});bridge().close();bridge().refresh();}catch(err){error(form,err.message);}};}
function transaction(kind='contribution',id='',settle=false){const m=read(),partners=m.book.partners.filter(p=>p.active!==false);if(!partners.length){requirePartner();return;}const options=partners.map(p=>`<option value="${esc(p.id)}" ${p.id===id?'selected':''}>${esc(p.name)}</option>`).join(''),accounts=m.accounts.filter(a=>['1101','1102'].includes(a.code)&&a.type==='asset').map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join(''),form=dialog(settle?'تسوية مستحقات الشريك':kinds[kind],formHTML(field('الشريك',`<select name="partnerId">${options}</select>`)+field('التاريخ',input('date','date',today(),'required'))+field('الحساب النقدي',`<select name="cashId" required>${accounts}</select>`)+(settle?'<p class="notice field full">تسجل التسوية سحب رأس المال وصرف الأرباح المتبقية بحركتين منفصلتين من الحساب المحدد. راجع الكشف قبل الحفظ.</p>':field('المبلغ بالدينار',input('amount','number','','min="0.01" step="0.01" required')))+field('البيان',`<textarea name="note" rows="3"></textarea>`)));bindSave(form,settle?'settle':'transaction',settle?{}:{kind});}
function editTransaction(id){
 const m=read(),record=m.book.transactions.find(row=>row.id===id);
 if(!record)return;
 const options=m.accounts.filter(a=>['1101','1102'].includes(a.code)&&a.type==='asset')
  .map(a=>`<option value="${esc(a.id)}" ${a.id===record.cashId?'selected':''}>${esc(a.name)}</option>`).join('');
 const form=dialog('تعديل '+kinds[record.kind],formHTML(
  field('الشريك',esc(m.book.partners.find(p=>p.id===record.partnerId)?.name))+
  field('التاريخ',input('date','date',record.date,'required'))+
  field('المبلغ بالدينار',input('amount','number',record.cents/100,'min="0.01" step="0.01" required'))+
  field('الحساب النقدي',`<select name="cashId" required>${options}</select>`)+
  field('البيان',`<textarea name="note" rows="3">${esc(record.note)}</textarea>`),'حفظ التعديل'));
 bindSave(form,'edit-transaction',{id,partnerId:record.partnerId,revision:JSON.stringify(record)});
}
function editDistributionNote(id){
 const record=read().book.distributions.find(row=>row.id===id);
 if(!record)return;
 const form=dialog('تعديل بيان الفترة المعتمدة',formHTML(
  field('الفترة',esc(bridge().date(record.from))+' — '+esc(bridge().date(record.to)))+
  field('البيان',`<textarea name="note" rows="3" required>${esc(record.note)}</textarea>`)));
 bindSave(form,'edit-distribution-note',{id,revision:JSON.stringify(record)});
}
function distribution(){const m=read();if(!m.book.partners.some(p=>p.active!==false)){requirePartner();return;}const to=today(),period=currentPeriod(m.book,to),planStart=m.book.plans.find(plan=>plan.date<=to)?.date;
 const from=period.from>to?to:planStart&&planStart>period.from?planStart:period.from,form=dialog('معاينة توزيع الربح أو الخسارة',formHTML(field('من تاريخ',input('from','date',from,'required'))+field('إلى تاريخ',input('to','date',to,'required'))+`<div class="field full"><button type="button" class="btn secondary" data-pp-estimate>جلب تقدير الفترة للمراجعة</button><p class="hint">تقدير الفواتير بعد الخصم والمرتجعات والكلفة، والتوصيل والإيرادات الخارجية والمصاريف والتالف. راجع الرواتب والضرائب والتسويات الأخرى قبل اعتماد المبلغ. المساهمات والسحوبات مستبعدة.</p><p data-pp-basis></p></div>`+field('صافي الربح المعتمد / الخسارة بالسالب — د.ع',input('amount','number','','step="0.01" required'))+field('بيان أساس المبلغ المعتمد',`<textarea name="note" rows="3" required></textarea>`),'معاينة الحصص'));let prepared=null,basis={};const amount=form.querySelector('[name=amount]'),box=form.querySelector('[data-pp-preview]'),submit=form.querySelector('[type=submit]');form.querySelector('[data-pp-estimate]').onclick=()=>{try{const v=values(form);date(v.from,today());date(v.to,today());if(v.from>v.to)fail('الفترة غير صحيحة.');basis=estimate(bridge().estimateData(),v.from,v.to);amount.value=basis.total;form.querySelector('[data-pp-basis]').textContent='التقدير '+money(basis.total)+' د.ع · كلفة المبيعات '+money(basis.cost)+' · المصاريف '+money(basis.expenses)+' · التالف '+money(basis.writeoff);prepared=null;box.replaceChildren();submit.textContent='معاينة الحصص';}catch(err){error(form,err.message);}};form.addEventListener('input',()=>{prepared=null;box.replaceChildren();submit.textContent='معاينة الحصص';});form.onsubmit=e=>{e.preventDefault();try{const v=values(form),next=preview(read().book,v,today()),key=JSON.stringify(next);if(prepared!==key){prepared=key;box.innerHTML='<div class="table-wrap"><table><thead><tr><th>الشريك</th><th>النسبة</th><th>الحصة</th></tr></thead><tbody>'+next.shares.map(s=>'<tr><td>'+esc(m.book.partners.find(p=>p.id===s.partnerId)?.name)+'</td><td>'+s.rate/100+'٪</td><td>'+showMoney(s.cents)+'</td></tr>').join('')+'</tbody></table></div><p class="notice">هذه معاينة. الاعتماد يخصص الحصص ولا يصرف نقداً. اضغط اعتماد لتسجيلها نهائياً.</p>';submit.textContent='اعتماد الحصص';return;}bridge().commit({type:'distribution',scope:form.dataset.ppScope,input:{...v,previewKey:key,basis}});bridge().close();bridge().refresh();}catch(err){prepared=null;submit.textContent='معاينة الحصص';error(form,err.message);}};}
function statement(id){const m=read(),p=m.book.partners.find(p=>p.id===id);if(!p)return;let filtered=rows(m.book,id),from='2000-01-01',to=today();function content(print=false){const opening=rows(m.book,id).filter(r=>r.date<from).reduce((s,r)=>({capital:s.capital+r.capital,profit:s.profit+r.profit}),{capital:0,profit:0});let capital=opening.capital,profit=opening.profit;const lines=filtered.filter(r=>r.date>=from&&r.date<=to).map(r=>{capital+=r.capital;profit+=r.profit;return`<tr><td>${esc(bridge().date(r.date))}</td><td>${esc(r.label)}</td><td>${showMoney(r.capital)}</td><td>${showMoney(r.profit)}</td><td>${showMoney(capital)}</td><td>${showMoney(profit)}</td><td>${esc(r.period||'')}${r.rate!==undefined?' · '+r.rate/100+'٪':''} ${esc(r.note||'')}${r.history?.length?' · معدّلة':''}</td>${print?'':`<td>${r.kind?button('تعديل الحركة','edit-transaction',r.id):button('تعديل البيان','edit-distribution-note',r.id)}</td>`}</tr>`}).join('');return`<section class="pp-statement" dir="rtl"><h2>كشف حساب الشريك: ${esc(p.name)}</h2><p>${esc(p.phone||'')} ${esc(p.address||'')}</p><p>من ${esc(bridge().date(from))} إلى ${esc(bridge().date(to))}</p><p>رصيد بداية الفترة: رأس المال ${showMoney(opening.capital)} · الأرباح ${showMoney(opening.profit)}</p><div class="table-wrap"><table><thead><tr><th>التاريخ</th><th>الحركة</th><th>تغير رأس المال</th><th>تغير الأرباح</th><th>رصيد رأس المال</th><th>أرباح مستحقة</th><th>البيان</th>${print?'':'<th>إجراء</th>'}</tr></thead><tbody>${lines||`<tr><td colspan="${print?7:8}">لا توجد حركات ضمن الفترة.</td></tr>`}</tbody></table></div><p>رصيد نهاية الفترة: رأس المال ${showMoney(capital)} · الأرباح ${showMoney(profit)} · الإجمالي ${showMoney(capital+profit)}</p></section>`;}
bridge().modal('كشف الشريك',`<div class="pp-ledger"><div class="form-grid">${field('من',input('from','date',from))}${field('إلى',input('to','date',to))}</div><div class="form-actions">${button('عرض','ledger-filter')}${button('طباعة','ledger-print')}${button('حفظ PDF','ledger-pdf')}</div><div data-pp-ledger-body>${content()}</div></div>`);const root=document.querySelector('#modal .pp-ledger'),scope=bridge().scope();root.onclick=e=>{const control=e.target.closest('[data-pp]'),action=control?.dataset.pp;if(!action)return;
 if(action==='edit-transaction'||action==='edit-distribution-note'){
  if(bridge().scope()===scope){if(action==='edit-transaction')editTransaction(control.dataset.ppId);else editDistributionNote(control.dataset.ppId);}
  return;
 }if(action==='ledger-filter'){const a=root.querySelector('[name=from]').value,z=root.querySelector('[name=to]').value;try{date(a,today());date(z,today());if(a>z)fail('الفترة غير صحيحة.');from=a;to=z;root.querySelector('[data-pp-ledger-body]').innerHTML=content();}catch(err){showPartnerNotice(err.message);}}else if(action==='ledger-print'||action==='ledger-pdf')bridge().print('<style>.pp-statement{font:12px Tahoma;direction:rtl}.pp-statement table{width:100%;border-collapse:collapse}.pp-statement td,.pp-statement th{border:1px solid #b8cbd9;padding:6px;text-align:right}</style>'+content(true),'كشف الشريك '+p.name,action==='ledger-print'?'print':'pdf');};}
function numPercent(points){return money(points/100)+'٪';}
function dayAfter(date,days=1){
 const day=new Date(date+'T00:00:00Z');
 day.setUTCDate(day.getUTCDate()+days);
 return day.toISOString().slice(0,10);
}
function currentPeriod(b,end){
 const monthStart=end.slice(0,8)+'01';
 const lastApproved=b.distributions.reduce((latest,d)=>d.to>latest?d.to:latest,'');
 return {from:lastApproved>=monthStart?dayAfter(lastApproved):monthStart,to:end};
}
function estimateShares(b,data,end,fromDate){
 const period=fromDate?{from:fromDate,to:end}:currentPeriod(b,end),shares=new Map();
 const plans=b.plans.filter(plan=>plan.date<=end).slice().sort((a,z)=>a.date.localeCompare(z.date));
 const first=plans[0]?.date;
 if(period.from>period.to)return {...period,shares,hasPlan:!!first};
 if(!first){
  const partners=b.partners.filter(partner=>partner.active!==false&&partner.date<=end);
  const rates=suggestedCapitalRates(contributionsByPartner(b,partners,end));
  if(rates.size){
   const ids=partners.filter(partner=>rates.get(partner.id)>0);
   const firstContribution=b.transactions.reduce((earliest,row)=>
    row.kind==='contribution'&&rates.get(row.partnerId)>0&&row.date<earliest?row.date:earliest,end);
   const from=firstContribution>period.from?firstContribution:period.from;
   const total=round(estimate(data,from,end).total);
   for(const share of allocate(total,ids.map(p=>({partnerId:p.id,rate:rates.get(p.id)})))){
    shares.set(share.partnerId,{profit:Math.max(0,share.cents),loss:Math.max(0,-share.cents)});
   }
   return {...period,from,shares,hasPlan:false,automatic:true,rates};
  }
  return {...period,shares,hasPlan:false};
 }
 const from=first>period.from?first:period.from;
 const changes=plans.filter(plan=>plan.date>from);
 const activePlans=[plans.filter(plan=>plan.date<=from).at(-1),...changes];
 const boundaries=[from,...changes.map(plan=>plan.date),dayAfter(end)];
 for(let i=0;i<boundaries.length-1;i++){
  const start=boundaries[i],stop=dayAfter(boundaries[i+1],-1);
  const total=round(estimate(data,start,stop).total);
  if(!total)continue;
  const plan=activePlans[i];
  const rates=plan.shares.map(share=>({partnerId:share.partnerId,rate:total>0?share.profit:share.loss}));
  if(rates.reduce((sum,share)=>sum+share.rate,0)!==10000)continue;
  for(const share of allocate(total,rates)){
   const current=shares.get(share.partnerId)||{profit:0,loss:0};
   if(share.cents>0)current.profit+=share.cents;
   else current.loss-=share.cents;
   shares.set(share.partnerId,current);
  }
 }
 return {...period,from,shares,hasPlan:true};
}
function partnerCard(b,p,plan,contributions,capitalRates,live){
 const ledger=rows(b,p.id);
 const balances=balance(b,p.id);
 const approved=ledger.reduce((sum,r)=>sum+Math.max(0,r.profit),0);
 const paid=ledger.reduce((sum,r)=>sum+(r.kind==='profit'?r.cents:0),0);
 const losses=ledger.reduce((sum,r)=>sum+(!r.kind&&r.capital<0?-r.capital:0),0);
 const pending=live.shares.get(p.id)||{profit:0,loss:0};
 const hasRates=live.rates?.has(p.id)||b.plans.some(plan=>plan.shares.some(s=>s.partnerId===p.id));
 const published=plan?.shares.find(s=>s.partnerId===p.id);
 const metric=(label,value)=>`<div><dt>${label}</dt><dd>${value}</dd></div>`;
 return `<article class="pp-partner-card">
  <h3>${esc(p.name)}${p.active===false?' · موقوف':''}</h3>
  <p class="hint">بداية ${esc(bridge().date(p.date))}${[p.phone,p.address].filter(Boolean).map(value=>' · '+esc(value)).join('')}</p>
  <dl>
   ${metric('المساهمة',showMoney(contributions.byId.get(p.id)||0))}
   ${metric('نسبة المساهمة',capitalRates.size?numPercent(capitalRates.get(p.id)||0):'—')}
   ${metric('نسب الربح / الخسارة',published?numPercent(published.profit)+' / '+numPercent(published.loss):live.rates?.has(p.id)?numPercent(live.rates.get(p.id))+' حسب المساهمة':'غير محددة')}
   ${metric('رأس المال المتبقي',showMoney(balances.capital))}
   ${metric('ربح تقديري غير معتمد',hasRates?showMoney(pending.profit):'—')}
   ${metric('خسارة تقديرية غير معتمدة',hasRates?showMoney(pending.loss):'—')}
   ${metric('الربح المعتمد',showMoney(approved))}
   ${metric('الخسارة المعتمدة',showMoney(losses))}
   ${metric('أرباح مصروفة',showMoney(paid))}
   ${metric('أرباح مستحقة',showMoney(balances.profit))}
  </dl>
  <div class="pp-actions">${button('كشف الحساب','ledger',p.id)}${button('تعديل المعلومات','edit',p.id)}${p.active!==false?button('تعديل النسب','plan',p.id):''}
   ${p.active!==false?button('مساهمة','contribution',p.id)+button('سحب رأس مال','capital',p.id)+button('صرف أرباح','profit',p.id)+button('تسوية','settle',p.id)+button('إيقاف بعد التسوية','archive',p.id):''}
  </div>
 </article>`;
}
function periodSummary(data,{from,to}){
 const basis=estimate(data,from,to);
 const sum=key=>(data[key]||[]).reduce((total,row)=>row.date>=from&&row.date<=to?total+(+row.amount||0):total,0);
 const sales=data.engineering&&!data.profitRows?sum('sales'):basis.sales;
 const purchases=data.engineering?sum('purchases'):(data.docs||[]).reduce((total,row)=>
  row.kind==='purchase'&&row.date>=from&&row.date<=to?total+(+row.amount||0):total,0)
  -(data.returns||[]).reduce((total,row)=>
  row.kind==='purchase_return'&&row.date>=from&&row.date<=to?total+(+row.amount||0):total,0);
 const metrics=[['المبيعات',sales],['المشتريات',purchases],['صافي الربح أو الخسارة',basis.total]];
 if(!data.engineering||data.profitRows)metrics.splice(2,0,['كلفة المباع',basis.cost],['المصروفات والتالف',basis.expenses+basis.writeoff]);
 const guidance=data.engineering
  ?'صافي الفترة يحسم كلفة المواد المباعة والمصاريف. مشتريات المخزون تظهر ضمن حركة الفترة.'
  :'صافي الفترة يحسم كلفة المواد المباعة والمصاريف. إجمالي المشتريات معروض ضمن حركة الفترة.';
 return `<section class="panel pp-period"><h2>حركة الفترة قبل التوزيع</h2><p class="hint">${guidance}</p>
 <dl>${metrics.map(([label,value])=>`<div><dt>${label}</dt><dd>${showMoney(round(value))}</dd></div>`).join('')}</dl></section>`;
}
function page(){if(!bridge()?.allowed())return'<p class="notice">القسم متاح لصاحب الحساب.</p>';const m=read(),b=m.book,latest=b.plans.at(-1),contributions=contributionsByPartner(b,b.partners,today()),capitalRates=suggestedCapitalRates(contributions),data=b.partners.length?bridge().estimateData():{},live=estimateShares(b,data,today()),totals=b.partners.reduce((s,p)=>{const z=balance(b,p.id);return{capital:s.capital+z.capital,profit:s.profit+z.profit}},{capital:0,profit:0});return`<div class="engineering-page pp-page"><div class="page-head"><div><h1>الشركاء ورأس المال</h1><p>${window.HA_ENGINEERING_BRIDGE?.active()?'دفتر الهندسة الحالي':bridge()?.label?esc('دفتر '+bridge().label()):'دفتر المعالجات الحالي'} · رأس المال منفصل عن الأرباح والتوزيعات.</p></div></div><div class="toolbar">${button('＋ إضافة شريك','new')}${button('نسب الربح والخسارة','plan')}${button('مساهمة جديدة','contribution')}${button('سحب رأس مال','capital')}${button('صرف أرباح','profit')}${button('معاينة توزيع فترة','distribution')}${button('كشوف الشركاء','statements')}${button('طباعة التقرير','report-print')}${button('حفظ PDF','report-pdf')}</div><div class="cards"><div class="stat"><span class="label">الشركاء الفعالون</span><div class="value">${b.partners.filter(p=>p.active!==false).length}</div></div><div class="stat"><span class="label">إجمالي مساهمات الشركاء</span><div class="value">${showMoney(contributions.total)}</div></div><div class="stat"><span class="label">رأس المال بعد الخسائر والسحوبات</span><div class="value">${showMoney(totals.capital)}</div></div><div class="stat"><span class="label">الأرباح المخصصة غير المصروفة</span><div class="value">${showMoney(totals.profit)}</div></div></div>${b.partners.length&&live.from<=live.to?periodSummary(data,live):''}<section class="panel"><h2>الشركاء وكشوفهم</h2>
 ${b.partners.length?`<p class="hint">${live.from>live.to?'ماكو أيام غير معتمدة بالشهر الحالي.':!live.hasPlan&&!live.automatic?'سجّل رأس المال أو احفظ نسب الربح والخسارة حتى تظهر الحصص التقديرية.':`تقدير الفترة من ${esc(bridge().date(live.from))} إلى ${esc(bridge().date(live.to))}. ${live.automatic?'النسب المقترحة حسب مساهمات الشركاء الحالية. احفظ النسب قبل اعتماد الحصص.':'الحسبة حسب النسب السارية. تُضاف الحصص للأرباح المستحقة عند الاعتماد.'}`}</p>
 <div class="pp-partner-grid">${b.partners.map(partner=>partnerCard(b,partner,latest,contributions,capitalRates,live)).join('')}</div>`:'<p>أضف الشركاء وسجّل مساهماتهم ثم اعتمد نسب الربح والخسارة.</p>'}
 </section><section class="panel"><h2>سجل نسب الربح والخسارة</h2>${b.plans.slice().reverse().map(p=>`<details><summary>سارية من ${esc(bridge().date(p.date))}</summary><p>${p.shares.map(s=>esc(b.partners.find(p=>p.id===s.partnerId)?.name)+' : ربح '+s.profit/100+'٪ · خسارة '+s.loss/100+'٪').join('<br>')}</p></details>`).join('')||'<p>لم تحفظ نسب بعد.</p>'}</section><section class="panel"><h2>الفترات المعتمدة</h2>${b.distributions.slice().reverse().map(d=>`<details><summary>${esc(bridge().date(d.from))} — ${esc(bridge().date(d.to))} · ${showMoney(d.cents)}</summary><p>${esc(d.note)} ${button('تعديل البيان','edit-distribution-note',d.id)}</p>${d.shares.map(s=>`<p>${esc(b.partners.find(p=>p.id===s.partnerId)?.name)} · ${s.rate/100}٪ · ${showMoney(s.cents)}</p>`).join('')}</details>`).join('')||'<p>لا توجد توزيعات معتمدة. الاعتماد يثبت حصص الشركاء؛ الصرف يسجل بشكل منفصل.</p>'}</section></div>`;}
function reportHTML(){const root=document.createElement('div');root.innerHTML=page();root.querySelectorAll('button,.toolbar,.pp-actions').forEach(n=>n.remove());root.querySelectorAll('details').forEach(n=>n.setAttribute('open',''));return '<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>body{font:12px Tahoma,Arial;color:#173f5f}table{width:100%;border-collapse:collapse;table-layout:fixed}th,td{padding:7px;border:1px solid #bfd0de;text-align:right;overflow-wrap:anywhere}h1{font-size:21px}h2{font-size:17px}.cards{display:flex;gap:16px;flex-wrap:wrap;margin:12px 0}.stat{padding:10px;border:1px solid #d8e3ec}.value{font-size:17px;font-weight:bold;margin-top:6px}.panel{margin:18px 0}.hint{display:block;font-size:10px}.pp-partner-card{border:1px solid #d8e3ec;padding:12px;margin:8px 0;break-inside:avoid}.pp-partner-card dl{display:grid;grid-template-columns:repeat(2,1fr);gap:6px}.pp-partner-card dd{margin:0;font-weight:bold}details{margin:8px 0}</style></head><body><h1>'+esc(read().company?.name||'')+'</h1>'+root.innerHTML+'</body></html>';}
function chooseStatement(){const b=read().book;bridge().modal('كشوف الشركاء','<div class="pp-actions">'+b.partners.map(p=>button('كشف '+p.name,'ledger',p.id)).join('')+'</div>');}
function action(key,id){if(!bridge()?.allowed())return;try{if(key==='new'||key==='edit')profile(id);else if(key==='plan')planForm(id);else if(key==='edit-distribution-note')editDistributionNote(id);else if(Object.hasOwn(kinds,key))transaction(key,id);else if(key==='settle')transaction('capital',id,true);else if(key==='distribution')distribution();else if(key==='ledger')statement(id);else if(key==='statements')chooseStatement();else if(key==='archive'){if(confirm('إيقاف الشريك بعد تسوية رصيده؟ سجلاته تبقى محفوظة.')){bridge().commit({type:'archive',input:{partnerId:id}});bridge().refresh();}}else if(key==='report-print'||key==='report-pdf')bridge().print(reportHTML(),'الشركاء ورأس المال',key==='report-print'?'print':'pdf');}catch(err){showPartnerNotice(err.message);}}
window.HAProcessorPartners={apply,preview,allocate,balance,rows,estimate,estimateShares,page,action,book};
if(typeof document!=='undefined'){document.addEventListener('click',e=>{const button=e.target.closest('[data-pp]');if(!button||button.closest('.pp-ledger'))return;e.preventDefault();action(button.dataset.pp,button.dataset.ppId);});if(window.HA_APP_PAGE?.()==='processor-partners')bridge()?.refresh();}
})();
