(()=>{
'use strict';
const copy=value=>JSON.parse(JSON.stringify(value));
const repr=value=>JSON.stringify(value??null,(key,item)=>item&&typeof item==='object'&&!Array.isArray(item)
 ?Object.fromEntries(Object.keys(item).sort().map(name=>[name,item[name]])):item);
const lookup=rows=>new Map(rows.filter(row=>row?.id!=null).map(row=>[String(row.id),row]));
function diff(before,after){
 const result={};
 for(const [key,rows] of Object.entries(before)){
  const old=lookup(rows),current=lookup(after[key]||[]),changes=[];
  for(const id of new Set([...old.keys(),...current.keys()])){
   const was=old.get(id)||null,now=current.get(id)||null;
   if(repr(was)!==repr(now))changes.push({id,before:was&&copy(was),after:now&&copy(now)});
  }
  if(changes.length)result[key]=changes;
 }
 return result;
}
function restore(current,changes){
 const next={};
 for(const [key,patches] of Object.entries(changes)){
  if(!Object.hasOwn(current,key))throw Error('دفتر الحركة المطلوب غير موجود.');
  const rows=lookup(current[key]),patchById=new Map();
  for(const patch of patches){
   if(repr(rows.get(patch.id))!==repr(patch.after))throw Error('أكو تغيير لاحق بسجل مرتبط بالفاتورة. الاسترجاع متوقف حتى تبقى الأرصدة صحيحة.');
   patchById.set(patch.id,patch);
  }
  next[key]=current[key].flatMap(row=>{
   const patch=patchById.get(String(row?.id));
   return patch?patch.before?[copy(patch.before)]:[]:[row];
  });
  for(const patch of patches)if(patch.before&&!patch.after)next[key].push(copy(patch.before));
 }
 return next;
}
function fingerprint(groups,productIds,from){
 const ids=new Set(productIds.map(String));
 const productId=item=>String(item.productId||item.materialId||'');
 return Object.entries(groups).map(([key,rows])=>[key,rows.filter(row=>row.date>=from&&
  (ids.has(productId(row))||(row.items||[]).some(item=>ids.has(productId(item)))))
  .map(row=>[String(row.id),repr([row.date,row.kind,row.type,row.qty,row.delta,row.unitCost,row.cost,
   (row.items||[]).filter(item=>ids.has(productId(item))).map(item=>[productId(item),item.qty,item.stockQty,item.price,item.cost,item.delta,item.difference,item.costLayers,item.batchId])])])
  .sort((a,b)=>a[0].localeCompare(b[0]))]);
}
window.HAInvoiceTrash={copy,diff,restore,fingerprint,repr};
})();
