(()=>{
'use strict';
const api=()=>window.HA_SECTION_REGISTERS;
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=value=>Number(value)||0;
const key=value=>String(value??'').normalize('NFKC').toLocaleLowerCase().replace(/\s+/g,' ').trim();
const format=new Intl.NumberFormat('en-US',{maximumFractionDigits:2});
const currency=()=>{const c=api()?.currency?.();return !c||c==='IQD'?'د.ع':c;};
const money=value=>format.format(number(value))+' '+esc(currency());
const qty=value=>new Intl.NumberFormat('en-US',{maximumFractionDigits:3}).format(number(value));
const amount=(rows,field)=>rows.reduce((sum,row)=>sum+number(row[field]),0);
const titles={sale:'فرز مبيعات الزبائن',purchase:'فرز مشتريات المجهزين',materials:'كشف حركة المواد',activity:'كشف الحركات',transfer:'تحويل بين الصندوق والمصرف'};
const labels={sale:'فاتورة بيع',purchase:'فاتورة شراء',receipt:'سند قبض',expense:'مصروف / سند دفع',return:'مرتجع',stocktake:'جرد مخزون',adjustment:'تسوية مخزون',writeoff:'استهلاك / تالف',income:'إيراد خارجي',partner:'حركة شريك',transfer:'تحويل نقدي',ticket:'وصل صيانة / استبدال',entry:'قيد مالي'};
const button=(text,action,value='')=>`<button type="button" class="btn secondary small" data-sr-action="${action}" data-sr-value="${esc(value)}">${text}</button>`;
const table=(heads,rows)=>`<div class="table-wrap"><table><thead><tr>${heads.map(x=>'<th>'+x+'</th>').join('')}</tr></thead><tbody>${rows.join('')||`<tr><td colspan="${heads.length}">ماكو سجلات ضمن الفلتر.</td></tr>`}</tbody></table></div>`;
const row=(...cells)=>'<tr>'+cells.map(cell=>'<td>'+cell+'</td>').join('')+'</tr>';
const range=(rows,from,to)=>rows.filter(r=>(!from||r.date>=from)&&(!to||r.date<=to));
function parties(records,kind){
 const groups=new Map();
 for(const record of records){
  if(record.kind!==kind)continue;
  const name=record.party?.trim()||'بدون تحديد',id=key(name);
  if(!groups.has(id))groups.set(id,{id,name,invoices:[]});
  groups.get(id).invoices.push(record);
 }
 return [...groups.values()].map(g=>({...g,gross:amount(g.invoices,'gross'),net:amount(g.invoices,'amount'),due:amount(g.invoices,'due')}))
  .sort((a,b)=>b.net-a.net||a.name.localeCompare(b.name,'ar'));
}
function materialRows(products,records){
 const groups=new Map(),names=new Map();
 for(const product of products){
  const id='id:'+product.id,nameKey=key(product.name)+'|'+key(product.unit);
  groups.set(id,{id,product,sold:0,bought:0,returnedSale:0,returnedPurchase:0,lines:[]});
  names.set(nameKey,names.has(nameKey)?null:id);
 }
 for(const record of records){
  if(!['sale','purchase','return','stocktake','writeoff','adjustment'].includes(record.kind))continue;
  for(const item of record.items||[]){
   const nameKey=key(item.name)+'|'+key(item.unit);
   const id=item.productId?'id:'+item.productId:names.get(nameKey)||'name:'+nameKey;
   if(!groups.has(id))groups.set(id,{id,product:{name:item.name,unit:item.unit},sold:0,bought:0,returnedSale:0,returnedPurchase:0,lines:[]});
   const material=groups.get(id);
   if(record.kind==='sale')material.sold+=number(item.qty);
   if(record.kind==='purchase')material.bought+=number(item.qty);
   if(record.kind==='return'&&record.originalKind==='sale')material.returnedSale+=number(item.qty);
   if(record.kind==='return'&&record.originalKind==='purchase')material.returnedPurchase+=number(item.qty);
   material.lines.push({record,item});
  }
 }
 return [...groups.values()].sort((a,b)=>a.product.name.localeCompare(b.product.name,'ar'));
}
const token=r=>r.kind+':'+r.id;
const sort=(a,b)=>String(b.date||'').localeCompare(String(a.date||''))||String(a.number||'').localeCompare(String(b.number||''));
const recordNumber=r=>button(esc(r.number||'—'),'detail',token(r));
const detailButtons=r=>button('تفاصيل','detail',token(r))+(r.edit?button('تعديل','edit',token(r)):'');
function invoicesTable(records){
 return table(['التاريخ','الفاتورة','الجهة','إجمالي الفاتورة','بعد المرتجعات','المتبقي','الإجراء'],[...records].sort(sort).map(r=>
  row(esc(api().date(r.date)),recordNumber(r),esc(r.party),money(r.gross),money(r.amount),money(r.due),detailButtons(r))));
}
function activityTable(records){
 return table(['التاريخ','الحركة','الرقم','الجهة / البيان','المبلغ','الإجراء'],[...records].sort(sort).map(r=>
  row(esc(api().date(r.date)),labels[r.kind]||esc(r.kind),recordNumber(r),esc([r.party,r.note].filter(Boolean).join(' · ')),r.amount==null?'—':money(r.amount),detailButtons(r))));
}
function materialTable(list){
 return table(['المادة','الوحدة','الموجود الآن','المشتراة صافي','المباعة صافي','الحركات','الإجراء'],list.map(x=>
  row(esc(x.product.name),esc(x.product.unit),x.product.qty==null?'—':qty(x.product.qty),qty(x.bought-x.returnedPurchase),
   qty(x.sold-x.returnedSale),qty(x.lines.length),button('كشف المادة','material',x.id)+(x.product.id?button('تعديل المادة','edit-material',x.product.id):''))));
}
let report=null;
function draw(){
 const host=document.querySelector('[data-sr-content]');
 const controls=document.querySelector('[data-sr-controls]');
 if(!host||!controls||api().scope()!==report.scope)return;
 const from=controls.querySelector('[name=from]').value,to=controls.querySelector('[name=to]').value,q=key(controls.querySelector('[name=q]').value);
 const filter=controls.querySelector('[name=kind]')?.value||'';
 Object.assign(report,{from,to,q:controls.querySelector('[name=q]').value,filter});
 if(from&&to&&from>to){host.textContent='اختر تاريخ نهاية بعد تاريخ البداية أو بنفس اليوم.';return;}
 const source=api().read(),records=range(source.records,from,to);
 if(['sale','purchase'].includes(report.type)){
  const groups=parties(records,report.type).filter(group=>group.id.includes(q)||group.invoices.some(r=>key(r.number).includes(q)));
  const current=groups.find(group=>group.id===report.selected);
  host.innerHTML=current?button('رجوع للفرز','back')+`<h3>${esc(current.name)} · ${current.invoices.length} فاتورة · ${money(current.net)}</h3>`+invoicesTable(current.invoices)
   :table([report.type==='sale'?'الزبون':'المجهّز','عدد الفواتير','إجمالي الفواتير','الصافي بعد المرتجعات','المتبقي','الإجراء'],groups.map(g=>row(
    esc(g.name),g.invoices.length,money(g.gross),money(g.net),money(g.due),button('كشف الفواتير','party',g.id))))+
    `<p class="hint">عدد الفواتير حسب تاريخ الإصدار، والصافي يخصم المرتجعات المرتبطة المسجّلة حتى اليوم.</p>`;
 }else if(report.type==='materials'){
  const materials=materialRows(source.products,records),current=materials.find(m=>m.id===report.selected);
  host.innerHTML=current?button('رجوع للمواد','back')+`<h3>${esc(current.product.name)}</h3>`+
   table(['التاريخ','الحركة','الرقم','الجهة / البيان','الكمية','سعر الوحدة','الإجراء'],current.lines.slice().sort((a,b)=>sort(a.record,b.record)).map(({record:r,item})=>
    row(esc(api().date(r.date)),labels[r.kind],recordNumber(r),esc(r.party||r.note),qty(item.qty),item.price==null?'—':money(item.price),detailButtons(r))))
   :materialTable(materials.filter(x=>key(x.product.name+' '+(x.product.barcode||'')).includes(q)))+
    '<p class="hint">الموجود هو الرصيد الحالي. المبيعات والمشتريات حسب الفترة المختارة، بعد خصم مرتجعات الفترة.</p>';
 }else host.innerHTML=activityTable(records.filter(r=>(!filter||r.kind===filter)&&key([r.number,r.party,r.note,labels[r.kind]].join(' ')).includes(q)));
}
function open(type,options={}){
 const scope=api()?.scope();
 if(!scope)return;
 report={type,scope,from:'',to:'',q:'',filter:'',selected:null,...options};
 api().modal(titles[type],`<div class="sr-controls" data-sr-controls>
  <label>من تاريخ<input type="date" value="${esc(report.from)}" name="from"></label>
  <label>إلى تاريخ<input type="date" value="${esc(report.to)}" name="to"></label>
  <label>بحث<input type="search" name="q" value="${esc(report.q)}" autocomplete="off"></label>
  ${type==='activity'?'<label>نوع الحركة<select name="kind"><option value="">الكل</option>'+Object.entries(labels).map(([key,label])=>`<option value="${key}" ${key===report.filter?'selected':''}>${label}</option>`).join('')+'</select></label>':''}
  ${button('طباعة','print')}${button('حفظ PDF','pdf')}
 </div><div data-sr-content></div>`);
 const controls=document.querySelector('[data-sr-controls]');
 controls?.addEventListener('input',draw);controls?.addEventListener('change',draw);
 draw();
}
function transfer(id,from='cash',onSaved){
 const scope=api()?.scope();
 if(!scope||scope==='workshop')return;
 const [cash,bank]=api().balances();
 const existing=id?api().read().records.find(r=>r.kind==='transfer'&&r.id===id):null;
 if(id&&!existing)return;
 api().modal(id?'تعديل التحويل':titles.transfer,`<form id="srTransfer"><div class="sr-controls">
  <label>الاتجاه<select name="direction"><option value="cash" ${(existing?.from||from)==='cash'?'selected':''}>من الصندوق إلى المصرف</option>
  <option value="bank" ${(existing?.from||from)==='bank'?'selected':''}>من المصرف إلى الصندوق</option></select></label>
  <label>التاريخ<input type="date" name="date" value="${esc(existing?.date||api().today())}" required></label>
  <label>المبلغ (${esc(currency())})<input name="amount" type="number" min="0.01" step="0.01" value="${esc(existing?.amount)}" required></label>
  <label>البيان<input name="note" maxlength="250" value="${esc(existing?.note)}" required></label></div>
  <p class="hint">الصندوق ${money(cash)} · المصرف ${money(bank)}. المبلغ يطلع من الحساب المصدر ويدخل للحساب الثاني.</p><p role="alert" data-sr-error hidden></p>
  <div class="form-actions"><button class="btn" type="submit">حفظ التحويل</button>${button('إلغاء','close')}</div></form>`);
 const form=document.getElementById('srTransfer');
 let saved=false;
 form.onsubmit=e=>{
  e.preventDefault();
  if(saved||api().scope()!==scope)return;
  try{
   api().saveTransfer({...Object.fromEntries(new FormData(form)),id,revision:existing?.revision});
   saved=true;api().close();api().refresh();
   if(onSaved)onSaved();else open('activity',{filter:'transfer'});
  }catch(error){const el=form.querySelector('[data-sr-error]');el.hidden=false;el.textContent=error.message;}
 };
}
function detail(r){
 const stay={...report};
 if(!api().openRecord(r,false)){
  const items=(r.items||[]).map(i=>row(esc(i.name),qty(i.qty),i.price==null?'—':money(i.price)));
  api().modal((labels[r.kind]||'تفاصيل الحركة')+' · '+esc(r.number),
   `<p>${esc(api().date(r.date))} · ${esc(r.party)} ${r.amount==null?'':'· '+money(r.amount)}</p>
    <p>${esc(r.note)}</p>${items.length?table(['المادة','الكمية / الفرق','سعر الوحدة'],items):''}
    ${r.edit?button('تعديل','edit',token(r)):''}`);
 }
 const body=document.getElementById('modalBody');
 if(body){body.insertAdjacentHTML('beforeend',button('رجوع للكشف','resume')+(r.edit&&['sale','purchase','receipt','expense'].includes(r.kind)?button('تعديل الحركة','edit',token(r)):''));report=stay;}
}
const demandLabels={high:'سحب عالي',medium:'سحب متوسط',none:'بدون سحب'};
function inventoryDemand(data,end){
 const start=new Date(end+'T12:00:00Z');
 start.setUTCDate(start.getUTCDate()-29);
 const from=start.toISOString().slice(0,10),net=new Map();
 for(const [rows,sign] of [[data.sales,1],[data.returns,-1]]){
  for(const record of range(rows,from,end)){
   for(const item of record.items){
    if(item.id==null||item.id==='')continue;
    const id=String(item.id);
    net.set(id,(net.get(id)||0)+sign*number(item.qty));
   }
  }
 }
 return new Map([...net].map(([id,count])=>[id,Math.max(0,Math.round(count*1000)/1000)]));
}
function demandLevel(count){return count>=10?'high':count>0?'medium':'none';}
function mountDemand(root,route){
 if(!['processor-inventory','engineering-inventory','inventory'].includes(route)||root.querySelector('[data-sr-demand-controls]'))return;
 const edit=route==='processor-inventory'?'[data-processor-product-edit]':route==='engineering-inventory'?
  '[data-engx="material"][data-engx-id]':'[data-edit-product]';
 const buttons=[...root.querySelectorAll('tbody '+edit)];
 if(!buttons.length)return;
 const totals=inventoryDemand(api().demand(),api().today());
 const rows=buttons.map((button,index)=>{
  const id=button.dataset.processorProductEdit||button.dataset.engxId||button.dataset.editProduct;
  const tr=button.closest('tr'),count=totals.get(id)||0,level=demandLevel(count);
  const tag=document.createElement('span');
  tag.className='sr-demand-tag sr-demand-'+level;
  tag.textContent=demandLabels[level]+' · '+qty(count);
  tag.title='صافي الوحدات المباعة خلال آخر 30 يوم';
  tr.dataset.srDemandLevel=level;
  const prior=tr.querySelector('.demand-badge');
  if(prior)prior.replaceWith(tag);else tr.cells[0].append(document.createElement('br'),tag);
  return {tr,count,level,index};
 });
 const table=rows[0].tr.closest('.table-wrap')||rows[0].tr.closest('table');
 table.insertAdjacentHTML('beforebegin',`<div class="sr-demand-controls" data-sr-demand-controls>
  <label>سحب آخر 30 يوم
   <select aria-label="تصنيف سحب المادة" data-sr-demand-filter>
    <option value="">الكل</option>${Object.entries(demandLabels).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}
   </select>
  </label>
  <label><input type="checkbox" data-sr-demand-sort> الأكثر مبيعاً أولاً</label>
  <span class="hint">عالي 10 فأكثر · متوسط أقل من 10 · بدون سحب صفر. العدد بعد المرتجعات.</span>
 </div>`);
 const controls=table.previousElementSibling,filter=controls.querySelector('[data-sr-demand-filter]'),sorter=controls.querySelector('[data-sr-demand-sort]');
 controls.addEventListener('change',event=>{
  for(const item of rows)item.tr.toggleAttribute('data-sr-demand-hidden',!!filter.value&&item.level!==filter.value);
  if(event.target===sorter){
   const body=rows[0].tr.parentNode;
   const sorted=[...rows].sort((a,b)=>(sorter.checked?b.count-a.count:0)||a.index-b.index);
   for(const item of sorted)body.append(item.tr);
  }
 });
}
function mount(root){
 if(!api()?.scope()||!root||root.hidden)return;
 const route=api().page();
 mountDemand(root,route);
 const head=root.querySelector('.page-head,.haym-hero,.service-center .panel-head');
 if(!head||head.querySelector('[data-sr-toolbar]'))return;
 const scope=api().scope();
 const main=['sale',...(scope==='service'?[]:['purchase']),...(scope==='personal'?[]:['materials']),'activity',...(scope==='workshop'?[]:['transfer'])];
 const focus=route.endsWith('sales')||route.endsWith('pos')?['sale']:route.endsWith('purchases')?['purchase']:
  route.endsWith('inventory')||route.endsWith('stocktake')?['materials']:[];
 head.insertAdjacentHTML('beforeend',`<div class="sr-toolbar" data-sr-toolbar>${[...new Set([...focus,...main])].map(type=>button(titles[type],type)).join('')}</div>`);
 if(!['processor','engineering'].includes(scope))return;
 const shortcuts=[
  [/^(إجمالي )?المبيعات$/,'sale',''],
  [/^(إجمالي )?المشتريات$/,'purchase',''],
  [/رصيد المخزون|المبلغ الكلي بالمخزن|قيمة المخزون/,'materials',''],
  [/التالف|الاستهلاك/,'activity','writeoff'],
  [/المصروفات|مصروف التوصيل/,'activity','expense'],
  [/الإيرادات الخارجية/,'activity','income']
 ];
 for(const card of root.querySelectorAll('.stat')){
  const label=(card.querySelector('.label')?.textContent||'').trim();
  const match=shortcuts.find(([pattern])=>pattern.test(label));
  if(!match)continue;
  const target=card.closest('button,a')||card;
  // Register on the tile itself so the shortcut occupies no extra grid cell.
  target.dataset.srTile=match[1];
  target.dataset.srFilter=match[2];
  if(!target.matches('button,a')){
   target.tabIndex=0;
   target.setAttribute('role','button');
   target.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' '){event.preventDefault();target.click();}
   });
  }
 }
}
document.addEventListener('click',event=>{
 const tile=event.target.closest('[data-sr-tile]');
 if(tile&&api()?.scope()){
  event.preventDefault();event.stopImmediatePropagation();
  open(tile.dataset.srTile,{filter:tile.dataset.srFilter});
  return;
 }
 const control=event.target.closest('[data-sr-action]');
 if(!control||!api()?.scope())return;
 const {srAction:action,srValue:value}=control.dataset;
 if(action==='transfer'){transfer(value,control.dataset.srDirection);return;}
 if(Object.hasOwn(titles,action)){open(action);return;}
 if(action==='close'){api().close();return;}
 if(!report||report.scope!==api().scope())return;
 if(action==='resume'){open(report.type,report);return;}
 if(action==='back'){report.selected=null;draw();return;}
 if(action==='party'||action==='material'){report.selected=value;draw();return;}
 if(action==='edit-material'){api().editMaterial(value);return;}
 if(action==='print'||action==='pdf'){
  const content=document.querySelector('[data-sr-content]')?.cloneNode(true);
  if(content){content.querySelectorAll('button').forEach(button=>button.remove());api().print(content.innerHTML,titles[report.type],action);}
  return;
 }
 const record=api().read().records.find(r=>token(r)===value);
 if(!record)return;
 if(action==='detail')detail(record);
 if(action==='edit'){if(record.kind==='transfer')transfer(record.id);else api().openRecord(record,true);}
},true);
window.HASectionRegisters={mount,parties,materialRows,range,inventoryDemand,demandLevel,transfer};
const mainView=document.getElementById('view');
const stockStyle=document.createElement('style');
stockStyle.textContent='[data-sr-demand-hidden]{display:none!important}';
document.head.append(stockStyle);
window.addEventListener('ha-accounting-auth-ready',()=>mount(mainView));
if(mainView){
 let workshopPending=false;
 new MutationObserver(()=>{
  if(api()?.scope()!=='workshop'||workshopPending)return;
  workshopPending=true;requestAnimationFrame(()=>{workshopPending=false;mount(mainView);});
 }).observe(mainView,{childList:true,subtree:true});
 mount(mainView);
}
})();
