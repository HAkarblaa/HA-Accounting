(()=>{
'use strict';
const bridge=()=>window.HA_FINANCIAL_OVERVIEW_BRIDGE;
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const number=value=>Number(value)||0;
const decimal=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const units=new Intl.NumberFormat('en-US',{maximumFractionDigits:3});
const money=value=>decimal.format(number(value))+' د.ع';
const rate=value=>value==null?'—':decimal.format(value)+'٪';
const title='الكشف المالي الشامل';
const names={cash:'الصندوق',bank:'المصرف',sale:'المبيعات',purchase:'المشتريات',stock:'المخزون',expense:'المصروفات',income:'الإيرادات الخارجية',profit:'الربح والخسارة',partners:'الشركاء',debt:'أرصدة الجهات',transfers:'التحويلات'};
const sum=(rows,field)=>rows.reduce((n,row)=>n+number(row[field]),0);
const period=(rows,report)=>rows.filter(row=>row.date>=report.from&&row.date<=report.to);
const action=(label,type,id='')=>`<button type="button" class="btn secondary small" data-fo-action="${type}" data-fo-id="${escape(id)}">${escape(label)}</button>`;
const heading=(label,view)=>`<h3>${escape(label)}${view?' '+action('عرض التفاصيل','view',view):''}</h3>`;
const metric=(label,value,view)=>`<div><dt>${escape(label)}</dt><dd>${view?action(value,'view',view):escape(value)}</dd></div>`;
const metrics=rows=>`<dl class="fo-metrics">${rows.map(values=>metric(...values)).join('')}</dl>`;
const row=(...values)=>'<tr>'+values.map(value=>'<td>'+value+'</td>').join('')+'</tr>';
const table=(headers,rows)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+escape(h)+'</th>').join('')+
 '</tr></thead><tbody>'+(rows.join('')||`<tr><td colspan="${headers.length}">ماكو سجلات بهالفترة.</td></tr>`)+'</tbody></table></div>';
const section=(label,body,view)=>`<section class="panel fo-group">${heading(label,view)}${body}</section>`;
const sideLabel=value=>value===0?'صفر':value>0?'إلك':'عليك';
const balance=(kind,value)=>kind==='sale'?value:-value;
const idOf=r=>r.kind+':'+r.id;
const date=value=>escape(value?bridge().date(value):'—');
const refToken=ref=>ref.kind+':'+ref.id;
function refFrom(token){
 const split=token.indexOf(':');
 return {kind:token.slice(0,split),id:token.slice(split+1)};
}
function movementRef(record,scope){
 if(record.kind==='transfer')return {kind:'section-transfer',id:record.id};
 if(!['receipt','expense','income'].includes(record.kind)||record.sourceInvoice)return null;
 if(scope==='engineering')return {kind:'engineering-doc',id:record.id};
 if(record.kind==='income')return {kind:'processor-income',id:record.id};
 if(record.expenseRecord&&record.voucherId&&!record.edit)return null;
 return {kind:'voucher',id:String(record.voucherId||record.id)};
}
const style=`<style>
.fo-report{direction:rtl;color:var(--text,#163755)}
.fo-group{margin:12px 0;padding:12px;break-inside:avoid}
.fo-group h3{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 9px}
.fo-controls{display:flex;flex-wrap:wrap;align-items:end;gap:8px;margin-bottom:12px}
.fo-controls label{display:grid;gap:5px}.fo-controls input,.fo-search input{border:1px solid #b9cce1;border-radius:8px;padding:7px}
.fo-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,147px),1fr));gap:8px;margin:0}
.fo-metrics>div{border:1px solid #dce7f4;background:#edf4fc;color:#153b62;border-radius:10px;padding:9px;overflow-wrap:anywhere}
.fo-metrics dt{font-size:.84em}.fo-metrics dd{margin:5px 0 0;font-size:1.05em;font-weight:700}
.fo-summary{border-block-start:4px solid #167a83}.fo-search{margin-block:9px}
.fo-report .table-wrap{overflow:auto}.fo-report table{border-collapse:collapse;width:100%}
.fo-report th,.fo-report td{border:1px solid #d7e3ef;padding:6px;text-align:right}
.fo-report td button{margin:2px}.fo-print-heading{display:none}
@media print{.fo-print-heading{display:block}.fo-group{break-inside:auto}.fo-metrics>div{break-inside:avoid}}
</style>`;
let report=null;
function totals(data){
 const sale=period(data.invoices,data).filter(r=>r.kind==='sale'),purchase=period(data.invoices,data).filter(r=>r.kind==='purchase');
 const parties=[...data.groups.sale,...data.groups.purchase];
 const receivable=parties.reduce((n,r)=>n+Math.max(0,balance(r.kind,r.balance)),0);
 const payable=parties.reduce((n,r)=>n+Math.max(0,-balance(r.kind,r.balance)),0);
 const moneyOnHand=sum(data.cards,'closing'),historical=data.to!==data.today;
 return {sale,purchase,receivable,payable,moneyOnHand,historical,overdue:sum(parties,'overdue'),
  assets:historical?null:moneyOnHand+data.stock+receivable,
  netAssets:historical?null:moneyOnHand+data.stock+receivable-payable};
}
function reportHtml(data){
 const model=totals(data),profit=data.profit;
 const cash=data.cards.map(r=>row(action(names[r.side],'cash',r.side),money(r.opening),money(r.debit),money(r.credit),money(r.closing)));
 const products=data.products.length;
 const external=period(data.records,data).filter(r=>r.kind==='income');
 const cost=profit.cost,expense=profit.expenses+profit.writeoff;
 return section('الأموال والأرصدة',metrics([['مجموع النقد المتوفر',money(model.moneyOnHand),'funds']])+
  table(['الحساب','رصيد البداية','الداخل','الخارج','رصيد النهاية'],cash)+action('كشف التحويلات','view','transfers'))+
 section('الزبائن والمجهّزون',metrics([
  ['إجمالي المبالغ إلك',money(model.receivable),'debt'],
  ['إجمالي المبالغ عليك',money(model.payable),'debt'],
  ['المتأخر حسب الاستحقاق',money(model.overdue),'overdue'],
  ['كشف الزبائن',String(data.groups.sale.length)+' جهة','customers'],
  ['كشف المجهزين',String(data.groups.purchase.length)+' جهة','suppliers']
 ])+'<p class="hint">أرصدة الجهات حتى نهاية الفترة، وتشمل الفواتير السابقة الباقي عليها رصيد.</p>')+
 section('المبيعات',metrics([
  ['عدد فواتير البيع',String(model.sale.length),'sale'],
  ['إجمالي فواتير البيع',money(sum(model.sale,'gross')),'sale'],
  ['صافي المبيعات',money(profit.sales),'sale'],
  ['كلفة المواد المباعة',money(cost),'sale'],
  ['ربح المبيعات بعد كلفة المواد',money(profit.sales-cost),'profit']
 ]),'sale')+
 section('المشتريات',metrics([
  ['عدد فواتير الشراء',String(model.purchase.length),'purchase'],
  ['إجمالي فواتير الشراء',money(sum(model.purchase,'gross')),'purchase'],
  ['الصافي بعد المرتجعات المرتبطة',money(sum(model.purchase,'amount')),'purchase'],
  ['مدفوع الفواتير',money(sum(model.purchase,'paid')),'purchase'],
  ['المتبقي من فواتير الفترة',money(sum(model.purchase,'due')),'purchase']
 ]),'purchase')+
 section('المخزون',metrics([
  ['عدد أصناف المخزون الحالي',String(products),'stock'],
  ['قيمة المخزون الحالية بالكلفة',money(data.stock),'stock']
 ])+`<p class="hint">الرصيد الحالي بتاريخ ${date(data.today)}، وحركة المواد حسب الفترة المختارة.</p>`,'stock')+
 section('المصروفات والإيرادات الخارجية',metrics([
  ['المصروفات المسجلة',money(profit.expenses),'expense'],
  ['كلفة التالف والاستهلاك',money(profit.writeoff),'writeoff'],
  ['الإيرادات الخارجية',money(sum(external,'amount')),'income'],
  ['صافي التوصيل',money(profit.delivery),'profit']
 ]))+
 `<section class="panel fo-group fo-summary">${heading('الملخص النهائي')}
 ${metrics([['الصندوق والمصرف',money(model.moneyOnHand),'funds'],['قيمة المخزون الحالية',money(data.stock),'stock'],
  ['صافي الأصول المعروضة بعد المبالغ عليك',model.netAssets==null?'—':money(model.netAssets),'debt']])}
 ${model.historical?'<p class="hint">مجموع صافي الأصول يظهر عند اختيار اليوم كنهاية للفترة، لأن قيمة المخزون المعروضة هي الرصيد الحالي.</p>':''}
 ${metrics([['ربح المبيعات بعد كلفة المباع',money(profit.sales-cost),'profit'],
  ['المصروفات والتالف',money(expense),'expense'],['صافي الربح أو الخسارة',money(profit.total),'profit']])}</section>`+
 section('الشركاء ونسب الربح والخسارة',metrics([
  ['إجمالي رأس المال المساهم به',money(data.capitalTotal),'partners'],
  ['عدد الشركاء',String(data.partnerRows.length),'partners']
 ])+partnersTable(data),'partners');
}
function partnersTable(data){
 return table(['الشريك','مساهمته','نسبة المساهمة','نسبة الربح / الخسارة','ربح تقديري','خسارة تقديرية','الصافي المعتمد للفترة','المصروف بالفترة','المستحق'],data.partnerRows.map(p=>
  row(action(p.name,'partner',p.id),money(p.contribution),rate(p.contributionRate),rate(p.profitRate)+' / '+rate(p.lossRate),
   money(p.profit),money(p.loss),money(p.approved),money(p.paid),money(p.profitDue))))+
  (data.basisStart&&data.basisStart>data.from?`<p class="hint">تقدير الحصص يبدأ من ${date(data.basisStart)}، تاريخ سريان النسب أو المساهمة.</p>`:'')+
  '<p class="hint">المستحق يعتمد على التوزيعات المسجلة. تقدير الفترة للعرض.</p>';
}
function invoiceTable(rows){
 return table(['الرقم','التاريخ','الجهة','الإجمالي','صافي الفاتورة','المدفوع','المتبقي','المتأخر','إجراء'],rows.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(r=>
  row(action(r.number||'فتح الفاتورة','record',idOf(r)),date(r.date),escape(r.party),money(r.gross),money(r.amount),money(r.paid),money(r.due),
   money(r.overdue),action('تعديل','edit',idOf(r)))));
}
function activity(rows){
 return table(['الحركة','التاريخ','الطرف','المبلغ','البيان','إجراء'],rows.slice().sort((a,b)=>b.date.localeCompare(a.date)).map(r=>
  row(action(r.number||'فتح الحركة','record',idOf(r)),date(r.date),escape(r.party),r.amount==null?'—':money(r.amount),
   escape(r.note),r.edit?action('تعديل','edit',idOf(r)):'')));
}
function partiesTable(groups,filter){
 const query=String(filter||'').trim().toLocaleLowerCase();
 return table(['الجهة','عدد الفواتير','صافي الفواتير','المدفوع بالفواتير','الرصيد','المتأخر'],groups
  .filter(r=>r.name.toLocaleLowerCase().includes(query)).map(r=>{
   const value=balance(r.kind,r.balance);
   return row(action(r.name,'party',r.kind+':'+r.key),r.count,money(r.net),money(r.paid),
    sideLabel(value)+' '+money(Math.abs(value)),money(r.overdue));
  }));
}
function detailHtml(data,sub,q){
 const model=totals(data);
 if(sub==='funds')return table(['الحساب','بداية الفترة','الداخل','الخارج','نهاية الفترة'],data.cards.map(r=>
  row(action(names[r.side],'cash',r.side),money(r.opening),money(r.debit),money(r.credit),money(r.closing))));
 if(sub==='sale'||sub==='purchase')return invoiceTable(model[sub]);
 if(sub==='overdue')return invoiceTable(data.invoices.filter(r=>r.overdue>0));
 if(sub==='profit'){
  const p=data.profit;
  return metrics([['صافي المبيعات',money(p.sales),'sale'],['كلفة المواد المباعة',money(p.cost),'sale'],
   ['الإيرادات الأخرى الداخلة بالربح',money(p.income),'income'],['صافي التوصيل',money(p.delivery)],
   ['المصروفات',money(p.expenses),'expense'],['التالف والاستهلاك',money(p.writeoff),'writeoff'],
   ['صافي الربح أو الخسارة',money(p.total)]]);
 }
 if(sub==='partners')return partnersTable(data);
 if(sub==='stock'){
  const materials=window.HASectionRegisters.materialRows(data.products,period(data.records,data));
  return table(['المادة','الوحدة','الموجود الآن','المباع صافي','المشترى صافي','إجراء'],materials
   .filter(r=>(r.product.name+' '+(r.product.barcode||'')).toLocaleLowerCase().includes(q.toLocaleLowerCase()))
   .map(m=>row(action(m.product.name,'material',m.id),escape(m.product.unit),m.product.qty==null?'—':units.format(m.product.qty),
    units.format(m.sold-m.returnedSale),units.format(m.bought-m.returnedPurchase),m.product.id?action('تعديل المادة','edit-material',m.product.id):'')));
 }
 if(sub==='transfers')return activity(period(data.records,data).filter(r=>r.kind==='transfer'));
 if(sub==='expense')return activity(period(data.records,data).filter(r=>r.expenseRecord));
 if(sub==='income'||sub==='writeoff')return activity(period(data.records,data).filter(r=>r.kind===sub));
 return '';
}
function open(existing){
 const scope=bridge()?.scope();
 if(!scope)return;
 const today=bridge().today();
 report=existing?.scope===scope&&existing.account===bridge().account()?existing:{scope,account:bridge().account(),from:today.slice(0,8)+'01',to:today,sub:'',selected:'',search:''};
 bridge().modal(title+' · '+(scope==='engineering'?'الهندسة المعمارية':'المعالجات'),style+
  `<div class="fo-report"><div class="fo-controls">
   <label>من تاريخ<input type="date" name="fo-from" value="${escape(report.from)}" max="${today}"></label>
   <label>إلى تاريخ<input type="date" name="fo-to" value="${escape(report.to)}" max="${today}"></label>
   ${action('عرض الفترة','apply')}${action('طباعة','print')}${action('حفظ PDF','pdf')}
  </div><p role="alert" data-fo-error hidden></p><div data-fo-content></div></div>`);
 draw();
}
function draw(){
 const host=document.querySelector('[data-fo-content]');
 if(!host||!report||bridge().scope()!==report.scope)return;
 try{
  const data=bridge().read(report.scope,report.from,report.to),{sub,selected,search}=report;
  report.data=data;
  if(!sub){host.innerHTML=reportHtml(data);return;}
  let contents,searchable=false,label=names[sub]||'تفاصيل الكشف';
  if(['customers','suppliers','debt'].includes(sub)){
   searchable=true;
   contents=(sub!=='suppliers'?section('الزبائن',partiesTable(data.groups.sale,search)):'')+
    (sub!=='customers'?section('المجهزون',partiesTable(data.groups.purchase,search)):'');
  }else if(sub==='party'){
   const split=selected.indexOf(':'),group=data.groups[selected.slice(0,split)]?.find(r=>r.key===selected.slice(split+1));
   if(group){label=group.name;contents=invoiceTable(group.docs)+(group.vouchers.length?section('السندات المرتبطة',
    table(['السند','التاريخ','المبلغ','أثره على رصيد الجهة'],group.vouchers.map(v=>
     row(action(v.number||'عرض السند','voucher',refToken(v.ref)),date(v.date),money(v.amount),money(v.delta))))):'');}
  }else if(sub==='material'){
   const m=window.HASectionRegisters.materialRows(data.products,period(data.records,data)).find(r=>r.id===selected);
   if(m){
    label=m.product.name;
    contents=table(['الحركة','التاريخ','الكمية / الفرق','الوحدة','السعر المسجل','إجراء'],m.lines.map(({record:r,item:i})=>
     row(action(r.number||'عرض الحركة','record',idOf(r)),date(r.date),units.format(i.qty),escape(i.unit),
      i.price==null?'—':money(i.price),r.edit?action('تعديل','edit',idOf(r)):'')));
   }
  }else{
   searchable=sub==='stock';contents=detailHtml(data,sub,search);
  }
  host.innerHTML=`${action('رجوع للكشف الشامل','view','')}${heading(label)}${searchable?`<label class="fo-search">بحث بالاسم <input type="search" data-fo-search value="${escape(search)}"></label>`:''}${contents||'<p>ماكو تفاصيل لهذه الحركة.</p>'}`;
  const field=host.querySelector('[data-fo-search]');
  field?.addEventListener('change',()=>{report.search=field.value;draw();});
 }catch(error){
  const warning=document.querySelector('[data-fo-error]');
  warning.hidden=false;warning.textContent=error.message;
 }
}
function appendBack(actions=''){
 const body=document.getElementById('modalBody');
 if(body&&!body.querySelector('[data-fo-back]'))body.insertAdjacentHTML('beforeend','<div class="form-actions">'+actions+'<button type="button" class="btn secondary" data-fo-back>رجوع للكشف المالي</button></div>');
}
function openRecord(record,edit){
 const ref=movementRef(record,report.scope);
 if(edit&&ref?.kind==='section-transfer'){
  bridge().changeMovement(ref,false);appendBack();return;
 }
 if(!bridge().openRecord(record,edit)&&!edit){
  const items=(record.items||[]).map(i=>row(escape(i.name),units.format(i.qty),i.price==null?'—':money(i.price)));
  bridge().modal('تفاصيل الحركة · '+escape(record.number),
   `<p>${date(record.date)} · ${escape(record.party)} · ${record.amount==null?'':money(record.amount)}</p><p>${escape(record.note)}</p>`+
   (items.length?table(['المادة','الكمية / الفرق','سعر الوحدة'],items):''));
 }
 appendBack(!edit&&ref?bridge().movementActions(ref):'');
}
function print(mode){
 const data=report.data;
 if(!data)return;
 const temp=document.createElement('div');
 temp.innerHTML=reportHtml(data);
 for(const button of temp.querySelectorAll('button')){
  if(button.closest('dd,td'))button.replaceWith(document.createTextNode(button.textContent));else button.remove();
 }
 bridge().print(style+`<article class="fo-report"><h2>${title}</h2><p>${escape(data.company)} · ${date(data.from)} — ${date(data.to)}</p>${temp.innerHTML}</article>`,title,mode);
}
document.addEventListener('click',event=>{
 const control=event.target.closest('[data-financial-overview],[data-fo-action],[data-fo-back]');
 if(!control)return;
 if(control.hasAttribute('data-financial-overview')){open();return;}
 if(!report||bridge()?.scope()!==report.scope||bridge().account()!==report.account)return;
 if(control.hasAttribute('data-fo-back')){open(report);return;}
 const {foAction:type,foId:id}=control.dataset;
 if(type==='apply'){
  const from=document.querySelector('[name=fo-from]').value,to=document.querySelector('[name=fo-to]').value,warning=document.querySelector('[data-fo-error]');
  if(!from||!to||from>to||to>bridge().today()){
   warning.hidden=false;warning.textContent='اختار فترة صحيحة ونهايتها ما تتجاوز اليوم.';return;
  }
  warning.hidden=true;Object.assign(report,{from,to,sub:'',search:''});draw();return;
 }
 if(type==='view'||type==='party'||type==='material'){
  Object.assign(report,{sub:type==='view'?id:type,selected:id,search:''});draw();return;
 }
 if(type==='cash'){bridge().cash(id,report);appendBack();return;}
 if(type==='partner'){bridge().partner(id);appendBack();return;}
 if(type==='voucher'){
  const ref=refFrom(id);
  if(bridge().openVoucher(ref))appendBack(bridge().movementActions(ref));
  return;
 }
 if(type==='move-edit'||type==='move-delete'){
  try{
   if(!bridge().changeMovement(refFrom(id),type==='move-delete'))return;
   if(type==='move-delete')open(report);else appendBack();
  }catch(error){window.alert(error.message);}
  return;
 }
 if(type==='edit-material'){bridge().editMaterial(id);appendBack();return;}
 if(type==='print'||type==='pdf'){print(type);return;}
 const record=report.data?.records.find(row=>idOf(row)===id)||report.data?.invoices.find(row=>idOf(row)===id);
 if(record&&(type==='record'||type==='edit'))openRecord(record,type==='edit');
},true);
window.HAFinancialOverview={totals,reportHtml};
})();
