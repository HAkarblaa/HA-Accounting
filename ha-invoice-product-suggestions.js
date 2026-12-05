(()=>{
'use strict';
const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let sequence=0;
function normalize(value){
 return String(value??'').toLowerCase().normalize('NFKC')
  .replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)-(d<'۰'?0x660:0x6f0)))
  .replace(/[\u0610-\u061a\u064b-\u065f\u0670\u0640]/g,'')
  .replace(/[أإآٱ]/g,'ا').replace(/[ىی]/g,'ي').replace(/ة/g,'ه').trim();
}
function searchIndex(products){
 const rows=products.map(product=>{
  const name=normalize(product.name),barcode=normalize(product.barcode),sku=normalize(product.sku);
  const alternate=/^0[0-9]{12}$/.test(barcode)?barcode.slice(1):/^[0-9]{12}$/.test(barcode)?'0'+barcode:'';
  return {product,name,barcode,sku,alternate,text:[name,barcode,sku,alternate].join(' ')};
 });
 return value=>{
  const query=normalize(value);
  if(!query)return [];
  const words=query.split(/\s+/);
  const ranks=[[],[],[]];
  for(const row of rows){
   if(!words.every(word=>row.text.includes(word)))continue;
   const exact=query===row.barcode||query===row.sku||query===row.alternate||query===row.name;
   ranks[exact?0:row.name.startsWith(query)?1:2].push(row.product);
  }
  return ranks.flat().slice(0,6);
 };
}
function attach({input,products,describe,onSelect,retainValue=false}){
 const root=input.closest('.ha-invoice-product-search');
 if(!root)return null;
 const list=root.querySelector('.ha-invoice-product-options');
 const find=searchIndex(products);
 list.id='ha-invoice-options-'+(++sequence);
 input.setAttribute('role','combobox');
 input.setAttribute('aria-autocomplete','list');
 input.setAttribute('aria-controls',list.id);
 let results=[],active=-1;
 function close(){
  list.hidden=true;
  active=-1;
  input.setAttribute('aria-expanded','false');
  input.removeAttribute('aria-activedescendant');
 }
 function refresh(){
  results=find(input.value);
  if(!normalize(input.value)){close();return;}
  active=-1;
  input.removeAttribute('aria-activedescendant');
  list.innerHTML=results.length?results.map((product,i)=>{
   const {price,stock}=describe(product);
   return `<div id="${list.id}-${i}" role="option" aria-selected="false" data-option="${i}" class="ha-invoice-product-option">
    <span class="ha-invoice-product-details"><strong>${escape(product.name)}</strong><small>${escape(stock)}</small></span>
    ${price==null?'':`<span class="ha-invoice-product-price">${escape(price)}</span>`}
   </div>`;
  }).join(''):'<div class="ha-invoice-product-empty" role="presentation">ماكو صنف مطابق.</div>';
  list.hidden=false;
  input.setAttribute('aria-expanded','true');
 }
 function choose(index){
  if(!results[index])return;
  const product=results[index];
  close();
  if(retainValue)input.value=String(product.name??'');
  onSelect(product);
  if(!retainValue){
   input.value='';
   input.dispatchEvent(new Event('input',{bubbles:true}));
  }
 }
 input.addEventListener('input',event=>{if(!event.isComposing)refresh();});
 input.addEventListener('search',refresh);
 input.addEventListener('compositionend',refresh);
 input.addEventListener('focus',refresh);
 input.addEventListener('keydown',event=>{
  if(event.isComposing)return;
  if(event.key==='Escape'&&!list.hidden){event.preventDefault();event.stopPropagation();close();return;}
  if(event.key==='Enter'){
   event.preventDefault();
   if(!list.hidden&&active>=0)choose(active);
   else if(list.hidden)refresh();
   return;
  }
  if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
  event.preventDefault();
  if(list.hidden)refresh();
  if(!results.length)return;
  const direction=event.key==='ArrowDown'?1:-1;
  active=active<0?(direction>0?0:results.length-1):(active+direction+results.length)%results.length;
  const options=list.querySelectorAll('[data-option]');
  options.forEach((option,i)=>option.setAttribute('aria-selected',String(i===active)));
  input.setAttribute('aria-activedescendant',options[active].id);
  options[active].scrollIntoView({block:'nearest',inline:'nearest'});
 });
 // Keep the input focused while selecting with the mouse. Touch can still scroll the list.
 list.addEventListener('mousedown',event=>{if(event.target.closest('[data-option]'))event.preventDefault();});
 list.addEventListener('click',event=>{
  const option=event.target.closest('[data-option]');
  if(option)choose(+option.dataset.option);
 });
 const form=input.form;
 form?.addEventListener('pointerdown',event=>{if(!root.contains(event.target))close();});
 root.addEventListener('focusout',event=>{
  if(event.relatedTarget&&!root.contains(event.relatedTarget))close();
 });
 close();
 return {close,refresh};
}
window.HAInvoiceProductSuggestions={attach};
})();
