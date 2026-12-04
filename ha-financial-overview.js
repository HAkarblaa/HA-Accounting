(()=>{
'use strict';
const bridge=()=>window.HA_FINANCIAL_OVERVIEW_BRIDGE;
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const number=value=>Number(value)||0;
const decimal=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const units=new Intl.NumberFormat('en-US',{maximumFractionDigits:3});
const money=value=>{
 const currency=report?.data?.currency;
 return decimal.format(number(value))+' '+escape(!currency||currency==='IQD'?'د.ع':currency);
};
const rate=value=>value==null?'—':decimal.format(value)+'٪';
const title='الكشف المالي الشامل';
const groupKeys=['funds','vouchers','parties','sales','purchase','stock','pnl','summary','partners','tickets'];
const groupLabels=['الأموال والأرصدة','سندات القبض والدفع','الزبائن والمجهّزون','المبيعات','المشتريات','المخزون','المصروفات والإيرادات','الملخص النهائي','الشركاء','وصولات الصيانة'];
const names={freight:'أجور النقل والتوصيل',vouchers:'سندات القبض والدفع',receipts:'سندات القبض',payments:'سندات الدفع',tickets:'وصولات الصيانة والاستبدال',cash:'الصندوق',bank:'المصرف',sale:'المبيعات',purchase:'المشتريات',stock:'المخزون',expense:'المصروفات',income:'الإيرادات الخارجية',profit:'الربح والخسارة',partners:'الشركاء',debt:'أرصدة الجهات',transfers:'التحويلات'};
const sum=(rows,field)=>rows.reduce((n,row)=>n+number(row[field]),0);
const period=(rows,report)=>rows.filter(row=>row.date>=report.from&&row.date<=report.to);
const action=(label,type,id='')=>`<button type="button" class="btn secondary small" data-fo-action="${type}" data-fo-id="${escape(id)}">${escape(label)}</button>`;
const heading=(label,view)=>`<h3>${escape(label)}${view?' '+action('عرض التفاصيل','view',view):''}</h3>`;
const metric=(label,value,view)=>`<div><dt>${escape(label)}</dt><dd>${view?action(value,'view',view):escape(value)}</dd></div>`;
const metrics=rows=>`<dl class="fo-metrics">${rows.map(values=>metric(...values)).join('')}</dl>`;
const row=(...values)=>'<tr>'+values.map(value=>'<td>'+value+'</td>').join('')+'</tr>';
const table=(headers,rows)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(h=>'<th>'+escape(h)+'</th>').join('')+
 '</tr></thead><tbody>'+(rows.join('')||`<tr><td colspan="${headers.length}">ماكو سجلات بهالفترة.</td></tr>`)+'</tbody></table></div>';
const section=(label,body,view,key='')=>`<section class="panel fo-group" data-fo-group="${key}">${heading(label,view)}${body}</section>`;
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
 if(record.entryRef)return {kind:'entry',id:record.id};
 if(!['processor','engineering'].includes(scope)||!['receipt','expense','income'].includes(record.kind)||record.sourceInvoice)return null;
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
.fo-report [hidden],#view [data-expanded-hidden]{display:none!important}
.fo-custom{display:grid;gap:8px;margin-block:12px;padding:10px}
.fo-custom fieldset{display:grid;gap:6px;border:1px solid #dce7f4;border-radius:8px}
.fo-custom label{display:flex;align-items:center;gap:8px}
@media(max-width:600px){.fo-group{padding:8px}.fo-controls input{max-width:42vw}}

.fo-report td button{margin:2px}.fo-print-heading{display:none}
@media print{.fo-print-heading{display:block}.fo-group{break-inside:auto}.fo-metrics>div{break-inside:avoid}}
</style>`;
let report=null;
function totals(data){
 const sale=period(data.invoices,data).filter(r=>r.kind==='sale'),purchase=period(data.invoices,data).filter(r=>r.kind==='purchase');
 const parties=[...data.groups.sale,...data.groups.purchase];
 const receivable=parties.reduce((n,r)=>n+Math.max(0,balance(r.kind,r.balance)),0);
 const payable=parties.reduce((n,r)=>n+Math.max(0,-balance(r.kind,r.balance)),0)+sum((data.freight?.charges||[]).filter(r=>!r.included),'remaining');
 const moneyOnHand=sum(data.cards,'closing'),historical=data.hasStock!==false&&data.to!==data.today;
 return {sale,purchase,receivable,payable,moneyOnHand,historical,overdue:sum(parties,'overdue'),
  assets:historical?null:moneyOnHand+data.stock+receivable,
  netAssets:historical?null:moneyOnHand+data.stock+receivable-payable};
}
function vouchersInPeriod(data,kind){
 return period(data.vouchers||[],data).filter(v=>!kind||v.kind===kind);
}
function voucherSummary(data){
 const receipts=vouchersInPeriod(data,'receipt'),payments=vouchersInPeriod(data,'payment');
 return metrics([
  ['عدد سندات القبض',String(receipts.length),'receipts'],['إجمالي سندات القبض',money(sum(receipts,'amount')),'receipts'],
  ['عدد سندات الدفع',String(payments.length),'payments'],['إجمالي سندات الدفع',money(sum(payments,'amount')),'payments']
 ]);
}
function voucherDetails(data,view,search){
 const kind=view==='receipts'?'receipt':view==='payments'?'payment':'';
 const query=String(search||'').trim().toLocaleLowerCase();
 const rows=vouchersInPeriod(data,kind).filter(v=>[v.number,v.party].some(t=>String(t||'').toLocaleLowerCase().includes(query)))
  .sort((a,b)=>b.date.localeCompare(a.date));
 return table(['نوع السند','رقم السند','التاريخ','الجهة','المبلغ المسجّل','البيان'],rows.map(v=>
  row(v.kind==='receipt'?'قبض':'دفع',v.ref?action(v.number||'فتح السند','voucher',refToken(v.ref)):escape(v.number||'—'),
   date(v.date),escape(v.party||'—'),money(v.amount),escape(v.note||'—'))));
}
function reportHtml(data){
 const model=totals(data),profit=data.profit;
 const cash=data.cards.map(r=>row(action(names[r.side],'cash',r.side),money(r.opening),money(r.debit),money(r.credit),money(r.closing)));
 const products=data.products.length;
 const external=period(data.records,data).filter(r=>r.kind==='income');
 const cost=profit.cost,expense=profit.expenses+profit.writeoff;
 const incomeLabel=data.scope==='processor'||data.scope==='engineering'||data.workshop?'الإيرادات الخارجية':'الإيرادات الأخرى';
 const expenseMetric=['المصروفات المسجلة',money(profit.expenses),'expense'];
 const grossTitle=data.workshop?'الفرق بين المبيعات والمشتريات':'ربح المبيعات بعد كلفة المواد';
 const gross=profit.sales-(data.workshop?profit.purchases:cost);
 const partnerLink=!['engineering','processor'].includes(data.scope)?action('إدارة الشركاء ورأس المال','partner-book'):'';
 return section('الأموال والأرصدة',metrics([['مجموع النقد المتوفر',money(model.moneyOnHand),'funds']])+
  table(['الحساب','رصيد البداية','الداخل','الخارج','رصيد النهاية'],cash)+
  (data.hasTransfers!==false?action('كشف التحويلات','view','transfers')+action('تحويل جديد','transfer-new'):''),'','funds')+
 section('سندات القبض والدفع',voucherSummary(data)+
  '<p class="hint">المجاميع حسب مبالغ السندات الأصلية المسجلة في الفترة. حركات الإرجاع والتحويلات تظهر في كشوفها.</p>','vouchers','vouchers')+
 section('الزبائن والمجهّزون',metrics([
  ['إجمالي المبالغ إلك',money(model.receivable),'debt'],
  ['إجمالي المبالغ عليك',money(model.payable),'debt'],
  ['المتأخر حسب الاستحقاق',money(model.overdue),'overdue'],
  ['كشف الزبائن',String(data.groups.sale.length)+' جهة','customers'],
  ['كشف المجهزين',String(data.groups.purchase.length)+' جهة','suppliers']
 ])+'<p class="hint">أرصدة الجهات حتى نهاية الفترة، وتشمل الفواتير السابقة الباقي عليها رصيد.</p>','','parties')+
 section(data.hasTickets?'فواتير تسليمات الصيانة':'المبيعات',metrics([
  ['عدد فواتير البيع',String(model.sale.length),'sale'],
  ['إجمالي فواتير البيع',money(sum(model.sale,'gross')),'sale'],
  ['صافي المبيعات',money(profit.sales),'sale'],
  ...(data.workshop?[]:[['كلفة المواد المباعة',money(cost),'sale']]),
  [grossTitle,money(gross),'profit']
 ]),'sale','sales')+
 (data.hasPurchases===false?'':section('المشتريات',metrics([
  ['عدد فواتير الشراء',String(model.purchase.length),'purchase'],
  ['إجمالي فواتير الشراء',money(sum(model.purchase,'gross')),'purchase'],
  ['الصافي بعد المرتجعات المرتبطة',money(sum(model.purchase,'amount')),'purchase'],
  ['مدفوع الفواتير',money(sum(model.purchase,'paid')),'purchase'],
  ['المتبقي من فواتير الفترة',money(sum(model.purchase,'due')),'purchase']
 ]),'purchase','purchase'))+
 (data.hasStock===false?'':section('المخزون',metrics([
  ['عدد أصناف المخزون الحالي',String(products),'stock'],
  ['قيمة المخزون الحالية بالكلفة',money(data.stock),'stock']
 ])+`<p class="hint">الرصيد الحالي بتاريخ ${date(data.today)}، وحركة المواد حسب الفترة المختارة.</p>`,'stock','stock'))+
 section('المصروفات والإيرادات',metrics([
  expenseMetric,
  ...(data.freight?[
   ['أجور النقل ضمن المصروفات',money(data.freightCost),'freight'],
   ['أجور نقل منفصلة متبقية حتى نهاية الفترة',money(sum(data.freight.charges.filter(r=>!r.included),'remaining')),'freight']
  ]:[]),
  ...(data.workshop||data.personal?[]:[['التالف وفروقات المخزون المحتسبة',money(profit.writeoff),'writeoff']]),
  [incomeLabel,money(data.scope==='processor'||data.scope==='engineering'?sum(external,'amount'):profit.income),'income'],
  ...(['processor','engineering'].includes(data.scope)?[['صافي التوصيل',money(profit.delivery),'profit']]:[])
 ]),'','pnl')+
 (data.hasTickets?section('وصولات الصيانة والاستبدال',metrics([['الوصولات المسجلة',String(period(data.records,data).filter(r=>r.kind==='ticket').length),'tickets']]),'tickets','tickets'):'')+
 `<section class="panel fo-group fo-summary" data-fo-group="summary">${heading('الملخص النهائي')}
 ${metrics([['الصندوق والمصرف',money(model.moneyOnHand),'funds'],...(data.hasStock===false?[]:[['قيمة المخزون الحالية',money(data.stock),'stock']]),
  ['صافي الأرصدة المعروضة بعد المبالغ عليك',model.netAssets==null?'—':money(model.netAssets),'debt']])}
 ${model.historical?'<p class="hint">مجموع صافي الأصول يظهر عند اختيار اليوم كنهاية للفترة، لأن قيمة المخزون المعروضة هي الرصيد الحالي.</p>':''}
 ${metrics([[grossTitle,money(gross),'profit'],['المصروفات والتالف',money(expense),'expense'],
  [data.workshop?'صافي دفتر الورشة':'صافي الربح أو الخسارة',money(profit.total),'profit']])}
 ${data.profitHint?`<p class="hint">${escape(data.profitHint)}</p>`:''}</section>`+
 (data.hasPartners===false?'':section('الشركاء ونسب الربح والخسارة',metrics([
  ['إجمالي رأس المال المساهم به',money(data.capitalTotal),'partners'],
  ['عدد الشركاء',String(data.partnerRows.length),'partners']
 ])+partnerLink+partnersTable(data),'partners','partners'));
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
   money(r.overdue),r.edit?action('تعديل','edit',idOf(r)):'')));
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
function freightTable(data,showOutstanding=false,search='',bulk=false){
 const charged=period(data.freight?.charges||[],data);
 const query=String(search).trim().toLocaleLowerCase();
 const entries=(showOutstanding?(data.freight?.charges||[]).filter(r=>r.date>=data.from||r.remaining>0||r.unsettledLegacy):charged)
  .filter(r=>[r.number,r.party].some(value=>String(value||'').toLocaleLowerCase().includes(query)))
  .sort((a,b)=>b.date.localeCompare(a.date));
 const credits=period(data.freight?.credits||[],data);
 return metrics([['أجور النقل خلال الفترة',money(sum(charged,'amount'))],
  ['أجور النقل المسترجعة خلال الفترة',money(sum(credits,'amount'))],
  ['صافي مصروف النقل خلال الفترة',money(data.freightCost)]])+
  '<p class="hint">المدفوع والمتبقي لغاية نهاية الفترة المحددة. الكشف يضم ما سبق وبقي مستحقاً.</p>'+
  (bulk?'<div class="form-actions fo-freight-tools"><label><input type="checkbox" data-fo-freight-all '+(entries.some(r=>r.canBulk)?'':'disabled')+
   '> تحديد الكل الظاهر</label><span data-fo-freight-count role="status">المحدد 0</span>'+
   action('ربط المحدد بالفواتير','freight-bulk','included')+action('فصل النقل عن المحدد','freight-bulk','separate')+'</div>'+
   '<p role="status" data-fo-freight-message></p>':'')+
  table([...(bulk?['تحديد']:[]),'الفاتورة','التاريخ','الجهة','حساب النقل','الأجرة الأصلية','المدفوع','المتبقي','الحالة','الإجراء'],entries.map(r=>
   row(...(bulk?[r.canBulk?`<input type="checkbox" aria-label="تحديد فاتورة ${escape(r.number)}" data-fo-freight-id="${escape(r.id)}">`:'—']:[]),
    action(r.number||'فتح الفاتورة','voucher',refToken(r.ref)),date(r.date),escape(r.party||'—'),
    r.included?'مع الفاتورة':'منفصل',money(r.amount),r.unsettledLegacy?'غير موثّق':money(r.paid),
    r.remaining==null?'—':money(r.remaining),r.unsettledLegacy?'تحتاج مراجعة':r.remaining?(r.paid?'مدفوع جزئياً':'آجل'):'مسدّد',
    action('ربط / فصل','freight-edit',r.id))));
}
function detailHtml(data,sub,q){
 const model=totals(data);
 if(sub==='funds')return table(['الحساب','بداية الفترة','الداخل','الخارج','نهاية الفترة'],data.cards.map(r=>
  row(action(names[r.side],'cash',r.side),money(r.opening),money(r.debit),money(r.credit),money(r.closing))));
 if(sub==='sale'||sub==='purchase')return invoiceTable(model[sub]);
 if(sub==='overdue')return invoiceTable(data.invoices.filter(r=>r.overdue>0));
 if(sub==='profit'){
  const p=data.profit;
  return metrics([['صافي المبيعات',money(p.sales),'sale'],data.workshop?['صافي المشتريات',money(p.purchases),'purchase']:['كلفة المواد المباعة',money(p.cost),'sale'],
   ['الإيرادات الأخرى',money(p.income),'income'],...(['processor','engineering'].includes(data.scope)?[['صافي التوصيل',money(p.delivery)]]:[]),
   ['المصروفات',money(p.expenses),'expense'],...(data.workshop?[]:[['التالف وفروقات المخزون المحتسبة',money(p.writeoff),'writeoff']]),
   [data.workshop?'صافي دفتر الورشة':'صافي الربح أو الخسارة',money(p.total)]])+(data.profitHint?`<p>${escape(data.profitHint)}</p>`:'');
 }
 if(sub==='partners')return (!['engineering','processor'].includes(data.scope)?action('إدارة الشركاء','partner-book'):'')+partnersTable(data);
 if(sub==='stock'){
  const registers=window.HASectionRegisters,materials=registers.materialRows(data.products,period(data.records,data));
  const demandRecords=kind=>data.records.filter(r=>r.kind===kind&&(kind!=='return'||r.originalKind==='sale'))
   .map(r=>({date:r.date,items:(r.items||[]).map(i=>({id:i.productId,qty:i.qty}))}));
  const counts=registers.inventoryDemand({sales:demandRecords('sale'),returns:demandRecords('return')},data.to);
  const levels={high:'سحب عالي',medium:'سحب متوسط',none:'بدون سحب'};
  return table(['المادة','الوحدة','الموجود الآن','المباع صافي','المشترى صافي','السحب آخر 30 يوم','إجراء'],materials
   .filter(r=>(r.product.name+' '+(r.product.barcode||'')).toLocaleLowerCase().includes(q.toLocaleLowerCase()))
   .map(m=>{
    const net=counts.get(String(m.product.id))||0,level=registers.demandLevel(net);
    return row(action(m.product.name,'material',m.id),escape(m.product.unit),m.product.qty==null?'—':units.format(m.product.qty),
     units.format(m.sold-m.returnedSale),units.format(m.bought-m.returnedPurchase),
     m.product.id?`<span class="sr-demand-tag sr-demand-${level}">${levels[level]} · ${units.format(net)}</span>`:'—',
     m.product.id&&!data.workshop?action('تعديل المادة','edit-material',m.product.id):'');
   }));
 }
 if(sub==='transfers')return action('تحويل جديد','transfer-new')+activity(period(data.records,data).filter(r=>r.kind==='transfer'));
 if(['vouchers','receipts','payments'].includes(sub))return voucherDetails(data,sub,q);
 if(sub==='tickets')return activity(period(data.records,data).filter(r=>r.kind==='ticket'));
 if(sub==='freight')return freightTable(data,true,q,true);
 if(sub==='expense'){
  const rows=period(data.records,data).filter(r=>r.expenseRecord&&!String(r.id).startsWith('freight:'));
  return activity(rows)+(data.freight?section('أجور النقل والتوصيل',freightTable(data)):'' );
 }
 if(sub==='income'||sub==='writeoff')return activity(period(data.records,data).filter(r=>r.kind===sub));
 return '';
}
function open(existing,initialSub=''){
 const scope=bridge()?.scope();
 if(!scope)return;
 const today=bridge().today();
 report=existing?.scope===scope&&existing.account===bridge().account()?existing:{scope,account:bridge().account(),from:initialSub==='freight'?'2000-01-01':today.slice(0,8)+'01',to:today,sub:initialSub,selected:'',search:''};
 bridge().modal(title+' · '+(bridge().label?.(scope)||''),style+
  `<div class="fo-report"><div class="fo-controls">
   <label>من تاريخ<input type="date" name="fo-from" value="${escape(report.from)}" max="${today}"></label>
   <label>إلى تاريخ<input type="date" name="fo-to" value="${escape(report.to)}" max="${today}"></label>
   ${action('عرض الفترة','apply')}${action('طباعة','print')}${action('حفظ PDF','pdf')}${action('تخصيص العرض','customize')}
  </div><p role="alert" data-fo-error hidden></p><div data-fo-content></div></div>`);
 draw();
}
function draw(){
 const host=document.querySelector('[data-fo-content]');
 if(!host||!report||bridge().scope()!==report.scope)return;
 try{
  const data=bridge().read(report.scope,report.from,report.to),{sub,selected,search}=report;
  report.data=data;
  if(!sub){
   host.innerHTML=(data.unknown?.length?`<p class="notice">حركات تحتاج سعر صرف حتى تدخل بالحسبة · ${data.unknown.map(escape).join('، ')}</p>`:'')+reportHtml(data);
   const preferences=readPrefs('report',report.scope);
   for(const group of host.querySelectorAll('[data-fo-group]'))group.hidden=preferences[group.dataset.foGroup]===false;
   return;
  }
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
   searchable=['stock','vouchers','receipts','payments','freight'].includes(sub);contents=detailHtml(data,sub,search);
  }
  host.innerHTML=`${action('رجوع للكشف الشامل','view','')}${heading(label)}${searchable?`<label class="fo-search">بحث بالاسم أو الرقم <input type="search" data-fo-search value="${escape(search)}"></label>`:''}${contents||'<p>ماكو تفاصيل لهذه الحركة.</p>'}`;
  if(sub==='freight')bindFreightSelection(host);
  const field=host.querySelector('[data-fo-search]');
  field?.addEventListener('change',()=>{report.search=field.value;draw();});
 }catch(error){
  const warning=document.querySelector('[data-fo-error]');
  warning.hidden=false;warning.textContent=error.message;
 }
}
function bindFreightSelection(host){
 const all=host.querySelector('[data-fo-freight-all]'),count=host.querySelector('[data-fo-freight-count]');
 if(!all||!count)return;
 const boxes=[...host.querySelectorAll('[data-fo-freight-id]')];
 const buttons=host.querySelectorAll('[data-fo-action="freight-bulk"]');
 const update=()=>{
  const checked=boxes.filter(box=>box.checked).length;
  all.checked=checked>0&&checked===boxes.length;
  all.indeterminate=checked>0&&checked<boxes.length;
  count.textContent='المحدد '+checked;
  for(const button of buttons)button.disabled=checked===0;
 };
 all.addEventListener('change',()=>{for(const box of boxes)box.checked=all.checked;update();});
 for(const box of boxes)box.addEventListener('change',update);
 update();
}
function applyFreightBatch(included){
 const rows=new Map((report.data?.freight?.charges||[]).map(r=>[String(r.id),r]));
 const selected=[...document.querySelectorAll('[data-fo-freight-id]:checked')]
  .map(box=>rows.get(box.dataset.foFreightId)).filter(r=>r?.canBulk&&r.included!==included)
  .map(({id,bulkRevision:revision})=>({id,revision}));
 const message=()=>document.querySelector('[data-fo-freight-message]');
 if(!selected.length){message().textContent='الفواتير المحددة بالحالة المطلوبة أصلاً.';return;}
 if(!window.confirm((included?'ربط أجور النقل بـ ':'فصل أجور النقل عن ')+selected.length+' فاتورة؟'))return;
 try{
  const changed=bridge().freightBatch(report.scope,selected,included);
  draw();
  const output=message();
  if(output)output.textContent='تم تعديل أجور النقل لـ '+changed+' فاتورة.';
 }catch(error){const output=message();if(output)output.textContent=error.message;}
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
 const voucherView=['vouchers','receipts','payments'].includes(report.sub);
 const freightView=report.sub==='freight';
 const paperTitle=voucherView||freightView?names[report.sub]:title;
 temp.innerHTML=freightView?freightTable(data,true,report.search):voucherView?voucherDetails(data,report.sub,report.search):reportHtml(data);
 const prefs=readPrefs('report',report.scope);
 for(const group of temp.querySelectorAll('[data-fo-group]'))if(prefs[group.dataset.foGroup]===false)group.remove();
 for(const button of temp.querySelectorAll('button')){
  if(button.closest('dd,td'))button.replaceWith(document.createTextNode(button.textContent));else button.remove();
 }
 bridge().print(style+`<article class="fo-report"><h2>${paperTitle}</h2><p>${escape(data.company)} · ${date(data.from)} — ${date(data.to)}</p>${temp.innerHTML}</article>`,paperTitle,mode);
}
document.addEventListener('click',event=>{
 const control=event.target.closest('[data-financial-overview],[data-fo-action],[data-fo-back],[data-expanded-dashboard-customize]');
 if(!control)return;
 if(control.hasAttribute('data-financial-overview')){open(undefined,control.dataset.financialOverview==='freight'?'freight':'');return;}
 if(control.hasAttribute('data-expanded-dashboard-customize')){customizeDashboard();return;}
 if(!report||bridge()?.scope()!==report.scope||bridge().account()!==report.account)return;
 if(control.hasAttribute('data-fo-back')){open(report);return;}
 const {foAction:type,foId:id}=control.dataset;
 if(type==='apply'){
  const from=document.querySelector('[name=fo-from]').value,to=document.querySelector('[name=fo-to]').value,warning=document.querySelector('[data-fo-error]');
  if(!from||!to||from>to||to>bridge().today()){
   warning.hidden=false;warning.textContent='اختار فترة صحيحة ونهايتها ما تتجاوز اليوم.';return;
  }
  warning.hidden=true;Object.assign(report,{from,to,sub:report.sub==='freight'?'freight':'',search:''});draw();return;
 }
 if(type==='view'||type==='party'||type==='material'){
  Object.assign(report,{sub:type==='view'?id:type,selected:id,search:''});draw();return;
 }
 if(type==='cash'){bridge().cash(id,report);appendBack();return;}
 if(type==='partner-book'){bridge().partnerBook();appendBack();return;}
 if(type==='transfer-new'){window.HASectionRegisters?.transfer(undefined,'cash',()=>open(report));appendBack();return;}
 if(type==='customize'){customizeReport();return;}
 if(type==='save-report-prefs'){saveReportPrefs();return;}
 if(type==='cancel-report-prefs'){open(report);return;}
 if(type==='partner'){bridge().partner(id);appendBack();return;}
 if(type==='freight-bulk'){applyFreightBatch(id==='included');return;}
 if(type==='freight-edit'){bridge().freight(id,()=>open(report));appendBack();return;}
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
function prefsKey(type,scope){
 return 'ha-accounting:overview:'+bridge().account()+':'+scope+':'+type;
}
function readPrefs(type,scope){
 try{return JSON.parse(localStorage.getItem(prefsKey(type,scope))||'{}')||{};}catch{return {};}
}
function storePrefs(form,type,scope){
 const prefs=readPrefs(type,scope);
 for(const option of form.querySelectorAll('[type=checkbox]'))prefs[option.value]=option.checked;
 try{localStorage.setItem(prefsKey(type,scope),JSON.stringify(prefs));return true;}
 catch{
  form.querySelector('[role=alert]').textContent='تعذّر حفظ تفضيل العرض على هذا الجهاز.';
  return false;
 }
}
function preferenceInputs(options,prefs){
 return options.map(item=>`<label><input type="checkbox" value="${escape(item.key)}" ${prefs[item.key]===false?'':'checked'}>${escape(item.label)}</label>`).join('');
}
function customizeReport(){
 const data=report.data;
 if(!data)return;
 const hidden=new Set([
  ...(!data.hasTickets?['tickets']:[]),...(data.hasPartners===false?['partners']:[]),
  ...(data.hasStock===false?['stock']:[]),...(data.hasPurchases===false?['purchase']:[])
 ]);
 const choices=groupKeys.map((key,i)=>({key,label:groupLabels[i]})).filter(item=>!hidden.has(item.key));
 bridge().modal('تخصيص الكشف المالي',style+`<form class="fo-custom" data-expanded-report-prefs>
  <fieldset><legend>الأقسام الظاهرة</legend>${preferenceInputs(choices,readPrefs('report',report.scope))}</fieldset>
  <p role="alert"></p><div>${action('حفظ العرض','save-report-prefs')}${action('إلغاء','cancel-report-prefs')}</div>
 </form>`);
}
function saveReportPrefs(){
 const form=document.querySelector('[data-expanded-report-prefs]');
 if(form&&storePrefs(form,'report',report.scope))open(report);
}
function dashboardItems(){
 const root=document.querySelector('#view');
 if(!root)return [];
 const groups=[
  {key:'tiles',label:'الاختصارات',selector:'.dashboard-tiles > button,.personal-quick-card,.haym-quick button'},
  {key:'stats',label:'الأرصدة والإحصائيات',selector:'.dashboard-summary-cards > .stat,.simple-home .cards > .stat,.service-center .cards > .stat,.haym-card'}
 ];
 return groups.map(group=>{
  const items=[...root.querySelectorAll(group.selector)].flatMap(node=>{
   const name=node.querySelector('.label,strong,h3,b')?.textContent.trim()||node.getAttribute('aria-label')||'';
   if(!name)return [];
   const key=group.key+':'+(node.dataset.dashboardDetail||node.dataset.quick||node.dataset.personalMoney||node.dataset.go&&node.dataset.go+':'+name||name);
   return [{node,key,label:name}];
  });
  return {...group,items};
 }).filter(group=>group.items.length);
}
function dashboardActive(){
 const scope=bridge()?.scope();
 if(!scope||['processor','engineering'].includes(scope))return '';
 const page=window.HA_SECTION_REGISTERS?.page();
 return page==='dashboard'||scope==='service'&&page==='service'||scope==='workshop'&&page==='yemen'?scope:'';
}
function mountDashboard(){
 const scope=dashboardActive();
 if(!scope)return;
 const root=document.querySelector('#view'),groups=dashboardItems();
 if(!groups.length)return;
 const prefs=readPrefs('dashboard',scope);
 for(const {items} of groups)for(const {node,key} of items)node.toggleAttribute('data-expanded-hidden',prefs[key]===false);
 const head=root.querySelector('.page-head,.haym-hero,.service-center .panel-head');
 if(!head||head.querySelector('[data-expanded-dashboard-customize]'))return;
 const button=document.createElement('button');
 button.type='button';button.className='btn secondary small';button.dataset.expandedDashboardCustomize='';
 button.textContent='تخصيص مربعات اللوحة';head.append(button);
}
function customizeDashboard(){
 const scope=dashboardActive();
 if(!scope)return;
 const account=bridge().account(),prefs=readPrefs('dashboard',scope);
 bridge().modal('تخصيص مربعات اللوحة',style+`<form class="fo-custom" id="expandedDashboardPrefs">
  ${dashboardItems().map(group=>`<fieldset><legend>${group.label}</legend>${preferenceInputs(
   [...new Map(group.items.map(item=>[item.key,item])).values()],prefs)}</fieldset>`).join('')}
  <p role="alert"></p><div><button type="submit" class="btn">حفظ العرض</button></div>
 </form>`);
 const form=document.getElementById('expandedDashboardPrefs');
 form.onsubmit=event=>{
  event.preventDefault();
  if(scope!==dashboardActive()||account!==bridge().account()||!storePrefs(form,'dashboard',scope))return;
  document.getElementById('modal').close();mountDashboard();
 };
}
const dashboardStyle=document.createElement('style');
dashboardStyle.textContent='#view [data-expanded-hidden]{display:none!important}';
document.head.append(dashboardStyle);
const dashboardRoot=document.getElementById('view');
if(dashboardRoot){
 let queued=false;
 const schedule=()=>{
  if(queued)return;
  queued=true;requestAnimationFrame(()=>{queued=false;mountDashboard();});
 };
 new MutationObserver(schedule).observe(dashboardRoot,{childList:true,subtree:true});
 window.addEventListener('ha-accounting-auth-ready',schedule);
 schedule();
}

window.HAFinancialOverview={totals,reportHtml,mountDashboard};
})();
