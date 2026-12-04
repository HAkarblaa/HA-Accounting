/* Main-admin examples. This module never reads or writes a cloud workspace. */
(()=>{'use strict';
const clone=x=>JSON.parse(JSON.stringify(x));
function addPartnerExamples(s,env,version){
 const {date:day,partners:api}=env;
 if(!api||!s.adminDemoSandbox)return;
 const done={...version.partnerExamples};
 function seed(scope,book,entries,accounts,write){
  if(done[scope])return;
  const seeded=book?.partners?.length===2&&book.partners.every(p=>
   /^demo-extra-/.test(p.id)&&p.active!==false&&!p.history?.length)&&
   book.plans?.length===1&&!book.plans[0].history?.length&&book.transactions?.length===2&&
   book.transactions.every(row=>/^demo-extra-/.test(row.id)&&row.kind==='contribution'&&!row.history?.length)&&
   !book.distributions?.length;
  if(!seeded){done[scope]='custom';return;}
  const from=[book.plans[0].date,...book.partners.map(p=>p.date),...book.transactions.map(row=>row.date)].sort().at(-1);
  const lossDay=day(-1);
  if(from>=lossDay)return;
  const cashId=accounts.find(a=>a.code==='1101')?.id;
  let sequence=0,model={book,entries,accounts};
  function post(type,input){
   model=api.apply(model,{type,input},{today:day(0),uid:()=>`demo-partner-${scope}-${++sequence}`,now:2+sequence});
  }
  function distribute(date,amount,note){
   const input={from:date,to:date,amount,note};
   const preview=api.preview(model.book,input,day(0));
   post('distribution',{...input,previewKey:JSON.stringify(preview)});
  }
  distribute(from,100000,'توزيع ربح فترة سابقة · مثال للأدمن');
  distribute(lossDay,-20000,'توزيع خسارة فترة سابقة · مثال للأدمن');
  const partnerId=book.partners[0].id;
  post('transaction',{partnerId,kind:'profit',date:lossDay,cashId,amount:25000,note:'صرف جزء من الأرباح · جرّب تعديل الحركة من الكشف'});
  post('transaction',{partnerId,kind:'capital',date:lossDay,cashId,amount:50000,note:'سحب جزء من رأس المال · قابل للتعديل'});
  write(model);
  done[scope]=1;
 }
 const p=s.processorData;
 if(p?.partnership)seed('processor',p.partnership,s.entries,s.accounts,m=>{
  p.partnership=m.book;s.entries=m.entries;s.accounts=m.accounts;
  if(p.docs?.some(d=>d.id==='demo-pr-sale')&&!p.docs.some(d=>d.id==='demo-partner-processor-sale')){
   p.docs.push({id:'demo-partner-processor-sale',number:'DEMO-PT-SI-001',kind:'sale',directSale:true,
    party:'زبون المعالجات التجريبي',date:day(0),amount:300000,subtotal:300000,paid:300000,
    paymentMode:'cash',currency:'IQD',exchangeRate:1,createdAt:20,items:[
     {name:'توريد تجريبي مباشر',unit:'دفعة',qty:1,price:300000,cost:180000}
    ],memo:'بيع مباشر لتجربة حصة أرباح الشركاء'});
  }
 });
 const e=s.engineeringPartnerData;
 if(e)seed('engineering',e.book,e.entries,e.accounts,m=>{
  s.engineeringPartnerData={...e,...m};
  const rows=s.engineeringTransactions;
  if(rows?.some(r=>r.number==='DEMO-ENG-SI-001')&&!rows.some(r=>r.id==='demo-partner-engineering-expense')){
   rows.push({id:'demo-partner-engineering-expense',number:'DEMO-PT-ENG-PV-001',type:'expense',
    date:day(0),amount:160000,paidAmount:160000,paymentChannel:'cash',category:'تشغيل',
    projectId:s.engineeringProjects?.[0]?.id||'',payee:'مكتب النقل التجريبي',
    memo:'مصروف تشغيل لتجربة حصة خسارة الشركاء',createdAt:20});
  }
 });
 version.partnerExamples=done;
}
function addRegisterExamples(s,day,version){
 if(!s.adminDemoSandbox||version.sectionRegisters)return;
 const date=day(0),cash=s.accounts.find(a=>a.code==='1101'),bank=s.accounts.find(a=>a.code==='1102');
 const p=s.processorData;
 if(p?.docs?.some(d=>d.id==='demo-pr-sale')&&cash&&bank){
  const id='demo-register-pr-transfer';
  if(!s.entries.some(e=>e.id===id))s.entries.push({
   id,number:'DEMO-PR-TR-001',date,total:30000,memo:'إيداع تجريبي من الصندوق إلى المصرف',
   kind:'transfer',source:'treasury',processorVoucher:true,cashId:cash.id,createdAt:25,lines:[
    {accountId:bank.id,debit:30000,credit:0},{accountId:cash.id,debit:0,credit:30000}
   ]
  });
  const sample=p.docs.find(d=>d.id==='demo-partner-processor-sale');
  if(sample&&!p.docs.some(d=>d.id==='demo-register-pr-sale')){
   p.docs.push({...sample,id:'demo-register-pr-sale',number:'DEMO-PR-SI-002',date,party:'متجر الرافدين التجريبي',
    amount:90000,subtotal:90000,paid:90000,createdAt:26,items:[{name:'توريد مباشر تجريبي',unit:'دفعة',qty:1,price:90000,cost:65000}]});
   p.contacts ||= [];
   if(!p.contacts.some(c=>c.name==='متجر الرافدين التجريبي'))p.contacts.push({id:'demo-register-pr-customer',name:'متجر الرافدين التجريبي',kind:'customer'});
  }
 }
 const eng=s.engineeringTransactions;
 const sample=eng?.find(d=>d.number==='DEMO-ENG-SI-001');
 if(sample){
  if(!eng.some(e=>e.id==='demo-register-eng-transfer'))eng.push({
   id:'demo-register-eng-transfer',number:'DEMO-ENG-TR-001',type:'funds_transfer',date,from:'bank',amount:20000,
   note:'سحب تجريبي من المصرف إلى الصندوق',createdAt:25
  });
  if(!eng.some(e=>e.id==='demo-register-eng-sale'))eng.push({
   ...sample,id:'demo-register-eng-sale',number:'DEMO-ENG-SI-002',date,party:'شركة الرافدين التجريبية',customer:'شركة الرافدين التجريبية',
   amount:60000,subtotal:60000,foreignAmount:60000,foreignSubtotal:60000,paidAmount:60000,payments:[],createdAt:26,
   directSale:true,items:[{name:'توريد إنشائي تجريبي',unit:'دفعة',qty:1,price:60000,cost:45000,directSale:true}]
  });
 }
 if(p?.docs?.some(d=>d.id==='demo-pr-sale')&&sample)version.sectionRegisters=1;
}
function addDemandExamples(s,env,version){
 if(!s.adminDemoSandbox)return;
 const {date:day,engineering}=env;
 const done={...version.stockDemand};
 const date=day(0),amounts=[14,5,0],p=s.processorData;
 if(!done.processor&&p?.docs?.some(d=>d.id==='demo-pr-sale')){
  const names=['رز عنبر','شاي أسود','بهارات مشكلة'];
  const unit='عبوة',cost=1000,price=1500;
  for(const [i,sold] of amounts.entries()){
   const id='demo-demand-pr-'+i,name=names[i]+' · تجربة السحب';
   if(!p.products.some(product=>product.id===id))p.products.push({
    id,name,unit,qty:24-sold,batchBaseQty:24,batchBaseCost:cost,cost,price,lastPurchaseCost:cost,
    batchTrackingVersion:1,lots:[{id:'opening-'+id,source:'opening',date,createdAt:1,qtyReceived:24,remainingQty:24-sold,unitCost:cost}]
   });
   if(sold&&!p.docs.some(doc=>doc.id==='sale-'+id))p.docs.push({
    id:'sale-'+id,number:'DEMO-DEMAND-PR-'+(i+1),kind:'sale',date,party:'متجر الرافدين التجريبي',paymentMode:'cash',
    currency:'IQD',exchangeRate:1,amount:sold*price,subtotal:sold*price,paid:sold*price,batchTracked:true,createdAt:32+i,
    items:[{productId:id,name,unit,qty:sold,price,cost}]
   });
  }
  done.processor=1;
 }
 if(!done.engineering&&engineering&&s.engineeringTransactions?.some(d=>d.number==='DEMO-ENG-SI-001')){
  const names=['براغي تثبيت','وصلات أنابيب','مفصلات أبواب'];
  let seq=0;
  let model={materials:s.engineeringMaterials,projects:s.engineeringProjects,transactions:s.engineeringTransactions,
   quotes:s.engineeringQuotes,writeoffs:s.engineeringWriteoffs,stocktakes:s.engineeringStocktakes};
  for(const [i,sold] of amounts.entries()){
   const name=names[i]+' · تجربة السحب',id='demo-demand-eng-'+i;
   if(model.materials.some(item=>item.id===id||item.name===name))continue;
   const uid=()=>`demo-demand-eng-move-${++seq}`;
   model=engineering.apply(model,{type:'material',input:{name,unit:'قطعة',qty:24,cost:1000,salePrice:1500}},
    {today:date,uid:()=>id,now:30+i});
   if(sold)model=engineering.apply(model,{type:'invoice',input:{
    kind:'sale',date,number:'DEMO-DEMAND-ENG-'+(i+1),party:'شركة الرافدين التجريبية',currency:'IQD',
    discount:0,taxRate:0,deliveryFee:0,paymentMode:'cash',paymentChannel:'cash',paidAmount:sold*1500,
    items:[{materialId:id,qty:sold,price:1500}]
   }},{today:date,uid,now:35+i});
  }
  s.engineeringMaterials=model.materials;
  s.engineeringTransactions=model.transactions;
  done.engineering=1;
 }
 version.stockDemand=done;
}
function addRetailAndProcessingExamples(s,env,version){
 const {date:day,partners,trash}=env;
 const main='warehouse-main',side='demo-market-warehouse';
 const barcode=index=>{
  const body='2900000101'+String(index).padStart(2,'0');
  const sum=[...body].reduce((n,d,i)=>n+(+d)*(i%2?3:1),0);
  return body+(10-sum%10)%10;
 };
 const account=code=>{
  const row=s.accounts.find(a=>a.code===code);
  if(!row)throw Error('حساب التجربة غير موجود: '+code);
  return row.id;
 };
 const dr=(code,amount)=>({accountId:account(code),debit:amount,credit:0});
 const cr=(code,amount)=>({accountId:account(code),debit:0,credit:amount});
 const add=(rows,row)=>{if(!rows.some(x=>x.id===row.id))rows.push(row);};
 function entry(id,number,date,memo,lines,extra={}){
  return {id,number,date,memo,lines,total:lines.reduce((sum,l)=>sum+l.debit,0),...extra};
 }
 const customer={id:'demo-market-customer',name:'متجر الربيع — زبون تجريبي',kind:'customer',phone:'',address:'الحي التجريبي',balance:0};
 const supplier={id:'demo-market-supplier',name:'مجهز السلة — مجهز تجريبي',kind:'supplier',phone:'',address:'سوق الجملة التجريبي',balance:0};
 if(!version.marketDetails&&(s.documents||[]).some(doc=>doc.id==='demo-doc-sale-1')){
  s.warehouses ||= [];
  s.productCategories ||= [];
  s.invoiceReviews ||= [];
  add(s.warehouses,{id:side,name:'مخزن الفرع التجريبي'});
  const inventory=[
   ['milk','بريملاك تجريبي','أغذية أطفال',2400,3500,35,6],
   ['rice','رز عنبر تجريبي','مواد غذائية',2500,3500,20,8],
   ['tea','شاي أسود تجريبي','مواد غذائية',1200,1700,23,12],
   ['oil','زيت طبخ تجريبي','مواد غذائية',3000,4200,15,6],
   ['tissue','مناديل تجريبية','مواد منزلية',900,1400,18,12],
   ['soap','صابون تجريبي','مواد منزلية',700,1100,24,10]
  ];
  const products=inventory.map(([key,name,category,cost,salePrice,qty,cartonUnits],i)=>({
   id:'demo-market-'+key,name,category,unit:'عبوة',sku:'DEMO-MKT-'+(i+1),barcode:barcode(i+1),
   qty,openingQty:qty,openingCost:cost,cost,purchasePrice:cost,salePrice,minQty:5,openingWarehouseId:main,
   cartonUnits,cartonPurchasePrice:cost*cartonUnits,cartonSalePrice:salePrice*cartonUnits,
   expiryDate:i===0?day(5):i<4?day(45):''
  }));
  add(s.contacts,customer);add(s.contacts,supplier);
  for(const [i,name] of ['أغذية أطفال','مواد غذائية','مواد منزلية'].entries()){
   if(!s.productCategories.some(c=>c.name===name))add(s.productCategories,{id:'demo-market-category-'+i,name,color:['#8b5cf6','#008b77','#3f7cff'][i]});
  }
  products.forEach(product=>add(s.products,product));
  const opening=products.reduce((sum,p)=>sum+p.openingQty*p.openingCost,0);
  add(s.entries,entry('demo-market-opening','DEMO-MKT-OPEN',day(-12),'الرصيد الافتتاحي لأصناف التجربة',[dr('1301',opening),cr('3101',opening)],{source:'opening'}));
  function invoice(key,kind,offset,party,product,qty,price,mode,paid,warehouseId=main){
   const sale=kind==='sale',date=day(offset),id='demo-market-doc-'+key,number='DEMO-MKT-'+key.toUpperCase();
   const amount=qty*price,remaining=amount-paid,cost=product?qty*product.cost:0;
   const [firstDue,secondDue]=[day(5),day(35)];
   const installments=mode==='installment'?[firstDue,secondDue].map((dueDate,i)=>({id:id+'-due-'+i,dueDate,amount:remaining/2,paid:0})):[];
   const doc={id,kind,number,date,party:party.name,warehouseId,currency:'IQD',amount,subtotal:amount,discount:0,tax:0,taxRate:0,
    paymentMode:mode,downPayment:paid,payments:0,firstDue,installments,paid:!remaining,memo:'فاتورة تجريبية قابلة للمعاينة',items:[{
     productId:product?.id||'',name:product?.name||'خدمة توصيل تجريبية',qty,stockQty:qty,price,unitType:'piece',unitsPerPackage:1,unitLabel:product?.unit||'خدمة'
    }],device:{id:'demo-market-device-one',label:'حاسبة الكاشير التجريبية'}};
   const lines=[];
   if(sale){
    if(paid)lines.push(dr('1101',paid));
    if(remaining)lines.push(dr('1201',remaining));
    lines.push(cr('4101',amount));
    if(cost)lines.push(dr('5101',cost),cr('1301',cost));
   }else{
    lines.push(dr('1301',amount));
    if(paid)lines.push(cr('1102',paid));
    if(remaining)lines.push(cr('2101',remaining));
   }
   const journal=entry(id+'-entry','JE-'+number,date,doc.memo,lines,{source:'document',docId:id});
   const move=product&&{id:id+'-move',docId:id,entryId:journal.id,kind:sale?'out':'in',productId:product.id,warehouseId,date,qty,unitCost: sale?product.cost:price,total:sale?cost:amount,memo:doc.memo,createdAt:100+offset};
   return {doc,journal,move};
  }
  const post=({doc,journal,move})=>{
   if(s.documents.some(row=>row.id===doc.id))return;
   add(s.documents,doc);add(s.entries,journal);
   if(move){
    add(s.stockMovements,move);
    const p=s.products.find(p=>p.id===move.productId);
    p.qty+=move.kind==='in'?move.qty:-move.qty;
   }
  };
  post(invoice('pi-101','purchase',-8,supplier,products[0],18,2400,'credit',8000));
  post(invoice('pi-102','purchase',-7,supplier,products[1],10,2500,'cash',25000,side));
  post(invoice('si-101','sale',-3,customer,products[0],14,3500,'cash',49000));
  post(invoice('si-102','sale',-2,customer,products[2],4,1700,'credit',1800));
  post(invoice('si-103','sale',-1,customer,products[1],6,3500,'installment',5000,side));
  const approved=invoice('si-104','sale',0,customer,products[0],4,3500,'cash',14000);
  const reviewId='demo-market-review-approved';
  const reviewDoc={...approved.doc,id:reviewId,number:'DEMO-MKT-ORIGINAL-104'};
  approved.doc.reviewOrigin={sourceId:reviewId,number:reviewDoc.number,date:reviewDoc.date,approvedBy:approved.doc.device};
  post(approved);
  add(s.invoiceReviews,{id:reviewId,doc:reviewDoc,origin:'offline',status:'approved',synced:true,device:approved.doc.device,
   originalNumber:reviewDoc.number,postedId:approved.doc.id,postedNumber:approved.doc.number,reviewedAt:Date.parse(day(0))});
  for(const [i,status,synced] of [[1,'pending',false],[2,'pending',true],[3,'rejected',true]]){
   const {doc}=invoice('review-'+i,'sale',0,customer,products[i],1,products[i].salePrice,'cash',products[i].salePrice);
   const device={id:'demo-market-device-two',label:'موبايل الكاشير التجريبي'};
   doc.reviewCashId=account('1101');doc.device=device;
   add(s.invoiceReviews,{id:doc.id,doc,origin:'offline',status,synced,device,originalNumber:doc.number,
    ...(status==='rejected'?{reason:'فاتورة تجريبية مستبعدة أثناء المراجعة',reviewedAt:Date.parse(day(0))}:{})});
  }
  const oil=s.products.find(p=>p.id===products[3].id);
  add(s.stockMovements,{id:'demo-market-transfer-stock',date:day(-4),productId:oil.id,kind:'transfer',qty:5,
   fromWarehouseId:main,toWarehouseId:side,unitCost:oil.cost,total:5*oil.cost,memo:'تحويل للمخزن الفرعي',createdAt:96});
  const tissue=s.products.find(p=>p.id===products[4].id);
  add(s.entries,entry('demo-market-count-entry','DEMO-MKT-ADJ',day(-1),'تسوية جرد تجريبية',[dr('5202',tissue.cost),cr('1301',tissue.cost)],{source:'stock'}));
  add(s.stockMovements,{id:'demo-market-count-stock',entryId:'demo-market-count-entry',date:day(-1),productId:tissue.id,kind:'count',
   qty:1,delta:-1,unitCost:tissue.cost,total:tissue.cost,warehouseId:main,memo:'فرق جرد عبوة واحدة',createdAt:99});
  tissue.qty-=1;
  s.simpleStocktakes ||= [];
  add(s.simpleStocktakes,{id:'demo-market-stocktake',number:'DEMO-MKT-ADJ',date:day(-1),warehouseId:main,
   warehouseName:'المخزن الرئيسي',entryId:'demo-market-count-entry',createdAt:Date.parse(day(-1)),
   items:[{productId:tissue.id,name:tissue.name,unit:tissue.unit,expected:tissue.openingQty,counted:tissue.qty,delta:-1}]});
  add(s.entries,entry('demo-market-transfer-cash','DEMO-MKT-TR',day(0),'إيداع من الصندوق إلى المصرف',[dr('1102',22000),cr('1101',22000)],
   {kind:'transfer',source:'treasury',cashId:account('1101')}));
  add(s.entries,entry('demo-market-receipt','DEMO-MKT-RV',day(0),'قبض جزء من حساب الزبون',[dr('1101',2000),cr('1201',2000)],
   {kind:'receipt',source:'treasury',cashId:account('1101'),contactId:customer.id,contactName:customer.name,contactKind:'customer'}));
  add(s.entries,entry('demo-market-payment','DEMO-MKT-PV',day(0),'تسديد جزء من حساب المجهز',[dr('2101',5000),cr('1102',5000)],
   {kind:'payment',source:'treasury',cashId:account('1102'),contactId:supplier.id,contactName:supplier.name,contactKind:'supplier'}));
  const expense={id:'demo-market-expense',entryId:'demo-market-expense-entry',number:'DEMO-MKT-EXP',date:day(0),category:'نقل',
   description:'تحميل بضاعة الفرع التجريبي',amount:3500,accountName:'النقل والاتصالات',expenseId:account('6103'),cashId:account('1101')};
  add(s.simpleExpenses,expense);
  add(s.entries,entry(expense.entryId,expense.number,expense.date,expense.description,[dr('6103',expense.amount),cr('1101',expense.amount)],
   {source:'simple-expense',simpleExpenseId:expense.id,processorExpense:false}));
  add(s.entries,entry('demo-market-income','DEMO-MKT-INC',day(0),'إيراد تغليف تجريبي خارج المبيعات',[dr('1101',5000),cr('4201',5000)],{source:'journal'}));
  if(trash){
   const {doc,journal}=invoice('si-deleted','sale',0,customer,null,1,3500,'cash',3500);
   s.invoiceTrash ||= [];
   const after={documents:s.documents,entries:s.entries,products:s.products,stockMovements:s.stockMovements};
   const before={...after,documents:[...after.documents,doc],entries:[...after.entries,journal]};
   add(s.invoiceTrash,{id:'demo-market-invoice-trash',at:Date.parse(day(0)),record:doc,actor:'الأدمن التجريبي',
    restorePlan:{changes:trash.diff(before,after),productIds:[],afterStock:trash.fingerprint({docs:s.documents,moves:s.stockMovements},[],'0000-01-01')}});
  }
  version.marketDetails=1;
 }
 if(partners&&!version.marketPartners&&version.marketDetails){
  s.generalPartnerBooks ||= {};
  if(!s.generalPartnerBooks.general){
   let model={accounts:s.accounts,book:partners.book(),entries:[]},index=0;
   const post=(type,input)=>{model=partners.apply(model,{type,input},{today:day(0),uid:()=> 'demo-market-partners-'+(++index),now:index});};
   post('profile',{name:'شريك الأسواق الأول — تجربة',date:day(-10)});
   post('profile',{name:'شريك الأسواق الثاني — تجربة',date:day(-10)});
   const [a,b]=model.book.partners;
   post('plan',{date:day(-10),shares:[{partnerId:a.id,profit:60,loss:60},{partnerId:b.id,profit:40,loss:40}]});
   post('transaction',{partnerId:a.id,kind:'contribution',date:day(-9),cashId:account('1101'),amount:600000});
   post('transaction',{partnerId:b.id,kind:'contribution',date:day(-9),cashId:account('1102'),amount:400000});
   s.generalPartnerBooks.general=model.book;s.accounts=model.accounts;
   for(const row of model.entries)add(s.entries,{...row,sectionPartnerBook:'general'});
  }
  version.marketPartners=1;
 }
 const p=s.processorData;
 if(!version.processingDetails&&p?.docs?.some(d=>d.id==='demo-pr-purchase')){
  const material={id:'demo-proc-material',name:'طحين أبيض تجريبي',unit:'كيس',barcode:barcode(20),category:'مواد تجهيز',
   qty:10,batchBaseQty:10,batchBaseCost:8000,cost:8000,price:12000,lastPurchaseCost:8000,lots:[],batchTrackingVersion:1};
  add(p.products,material);
  p.categories ||= [];
  if(!p.categories.some(c=>c.name===material.category))add(p.categories,{id:'demo-proc-category',name:material.category});
  const vendor={...supplier,id:'demo-proc-supplier',name:'مجهز الطحين — تجربة المعالجات'};
  const client={...customer,id:'demo-proc-customer',name:'مخبز الغد — تجربة المعالجات'};
  add(p.contacts,vendor);add(p.contacts,client);
  function document({id,kind,date,qty,price,paid,paymentMode,deliveryFee=0,separate=false,installments=[]}){
   const goods=qty*price,amount=goods+(separate?0:deliveryFee),party=kind==='purchase'?vendor.name:client.name;
   return {id,kind,date,number:id.replace('demo-proc-','DEMO-PR-').toUpperCase(),party,amount,subtotal:goods,goodsAmount:goods,discount:0,taxRate:0,taxAmount:0,
    currency:'IQD',exchangeRate:1,foreignSubtotal:goods,foreignGoodsAmount:goods,foreignAmount:amount,foreignPaid:paid,
    foreignDeliveryFee:deliveryFee,deliveryFee,deliveryInTotal:!separate,deliverySeparate:separate,deliveryMode:separate?'paid':'invoice',
    deliveryPaymentStatus:deliveryFee?'credit':'invoice',...(separate?{freightPayments:[]}:{}),
    batchTracked:true,createdAt:Date.parse(date),paymentMode,downPayment:paid,paid,firstDue:day(14),installments,
    payments:paid?[{id:id+'-paid',date,amount:paid,channel:'bank',kind:'paid'}]:[],memo:'حركة توضيحية للأدمن الرئيسي',
    items:[{productId:material.id,name:material.name,qty,unit:material.unit,price,cost:material.cost,expiryDate:day(30)}]};
  }
  add(p.docs,document({id:'demo-proc-pi-linked',kind:'purchase',date:day(-7),qty:15,price:8000,paid:42000,paymentMode:'credit',deliveryFee:12000}));
  add(p.docs,document({id:'demo-proc-pi-separate',kind:'purchase',date:day(-6),qty:10,price:8000,paid:80000,paymentMode:'cash',deliveryFee:9000,separate:true}));
  const separate=p.docs.find(d=>d.id==='demo-proc-pi-separate');
 separate.freightPayments=[{id:'demo-proc-freight-payment',date:day(-2),channel:'bank',amount:3000}];
 const sale='demo-proc-si-installments';
  add(p.docs,document({id:sale,kind:'sale',date:day(0),qty:8,price:12000,paid:36000,paymentMode:'installment',
   installments:[{id:sale+'-1',amount:30000,paid:0,dueDate:day(14)},{id:sale+'-2',amount:30000,paid:0,dueDate:day(44)}]}));
  p.externalIncome ||= [];
  add(p.externalIncome,{id:'demo-proc-external-income',number:'DEMO-PR-INC',date:day(0),amount:14000,paidAmount:14000,
   paymentChannel:'cash',type:'external_income',memo:'إيراد خدمة تجهيز خارج الفاتورة',party:client.name});
  const expense={id:'demo-proc-expense',entryId:'demo-proc-expense-entry',number:'DEMO-PR-EXP',date:day(0),category:'تشغيل',
   description:'تحميل وتغليف مواد تجريبية',amount:6500,accountName:'مصروفات عامة',expenseId:account('6104'),cashId:account('1101'),payee:'عامل تحميل تجريبي'};
  add(s.simpleExpenses,expense);
  add(s.entries,entry(expense.entryId,expense.number,expense.date,expense.description,[dr('6104',expense.amount),cr('1101',expense.amount)],
   {source:'simple-expense',simpleExpenseId:expense.id,processorExpense:true}));
  version.processingDetails=1;
 }
}

function expand(source,env){
 if(source?.adminDemoSandbox!==true)return source;
 const s=clone(source),day=env.date,api=env.partners;let seq=0;const uid=()=> 'demo-extra-'+(++seq),version={...(s.adminDemoSections||{})},empty=keys=>keys.every(k=>!Array.isArray(s[k])||!s[k].length),aid=code=>s.accounts.find(a=>a.code===code)?.id;
 const entry=(id,number,amount,debit,credit,extra={})=>{if(!debit||!credit)throw Error('دليل حسابات التجربة غير مكتمل');s.entries.push({id,number,date:day(0),memo:'حركة توضيحية في مساحة التجربة',total:amount,lines:[{accountId:debit,debit:amount,credit:0},{accountId:credit,debit:0,credit:amount}],...extra});};
 if(!version.personal){
  if(empty(['personalAppointments']))s.personalAppointments=[{id:'demo-appointment',title:'متابعة حسابات المشروع',date:day(0),endDate:day(0),time:'10:00',endTime:'11:00',status:'scheduled',person:'زبون توضيحي',phone:'',location:'المكتب التجريبي',note:'مثال قابل للتعديل',createdAt:1,updatedAt:1},{id:'demo-appointment-next',title:'موعد تسديد',date:day(3),endDate:day(3),time:'12:00',endTime:'13:00',status:'scheduled',person:'مجهز توضيحي',phone:'',location:'',note:'',createdAt:2,updatedAt:2}];
  if(empty(['personalBudgets']))s.personalBudgets=[{id:'demo-budget',month:day(0).slice(0,7),accountId:aid('6104'),amount:250000}];
  if(empty(['personalSavingsGoals']))s.personalSavingsGoals=[{id:'demo-saving',name:'شراء معدات للمكتب',target:1000000,saved:250000,dueDate:day(60)}];
  if(empty(['personalBills']))s.personalBills=[{id:'demo-bill',name:'اشتراك الإنترنت التجريبي',expenseAccountId:aid('6103'),cashAccountId:aid('1101'),amount:35000,frequency:'monthly',nextDate:day(7),active:true}];
  version.personal=1;
 }
 if(!version.service){
  if(empty(['serviceTickets','serviceExpenses'])){
   const p=(s.products||[]).find(p=>p.id==='demo-product-printer')||(s.products||[])[0];
   if(p){s.serviceTickets=[{id:'demo-service-ticket',number:'DEMO-SRV-001',date:day(0),createdAt:1,receivedTime:'09:00',customer:'زبون الصيانة التجريبي',phone:'',customerType:'citizen',warehouseId:'warehouse-main',problem:'قطعة مستلمة بانتظار الإرسال — مثال تجريبي',items:[{productId:p.id,productName:p.name,qty:1,immediateQty:0,shippedQty:0,returnedQty:0,deliveredQty:0,unitPrice:p.serviceCitizenPrice||p.salePrice||5000,warehouseId:'warehouse-main',shipmentLog:[],deliveryLog:[]}]}];}
   const id='demo-service-expense';s.serviceExpenses=[{id,date:day(0),time:'09:30',category:'نقل',description:'نقل قطع للصيانة — تجربة',amount:2500,accountName:'مصروفات عامة',memo:'',entryId:'demo-service-expense-entry'}];
   entry('demo-service-expense-entry','DEMO-SRV-EXP-001',2500,aid('6104'),aid('1101'),{source:'service-expense',serviceExpenseId:id});
  }
  version.service=1;
 }
 if(!version.workshop){
  const old=s.yemen||{},keys=['invoices','movements','products','contacts','orders','workshop','maintenance'];
  if(keys.every(k=>!Array.isArray(old[k])||!old[k].length)){
   s.yemen={...old,settings:{...old.settings,shopName:'الورشة الصناعية — تجربة الأدمن',baseCode:'IQD',baseName:'دينار عراقي',foreignCode:'USD',foreignName:'دولار أمريكي',rate:1500},categories:[{id:'demo-ym-category',name:'مواد الورشة'}],contacts:[{id:'demo-ym-customer',kind:'customer',name:'زبون الورشة التجريبي',phone:'',address:''},{id:'demo-ym-supplier',kind:'supplier',name:'مجهز الورشة التجريبي',phone:'',address:''}],products:[{id:'demo-ym-raw',name:'لوح خشب تجريبي',category:'مواد الورشة',qty:7,unit:'لوح',cost:20000,price:30000},{id:'demo-ym-made',name:'رف خشبي تجريبي',category:'مواد الورشة',qty:2,unit:'قطعة',cost:20000,price:35000}],invoices:[{id:'demo-ym-purchase',type:'purchase',number:'DEMO-YM-PI-001',date:day(-2),party:'مجهز الورشة التجريبي',currency:'IQD',rate:1,baseAmount:200000,paymentMode:'credit',notes:'شراء مواد للورشة',items:[{productId:'demo-ym-raw',name:'لوح خشب تجريبي',unit:'لوح',qty:10,price:20000}]},{id:'demo-ym-sale',type:'sale',number:'DEMO-YM-SI-001',date:day(0),party:'زبون الورشة التجريبي',currency:'IQD',rate:1,baseAmount:30000,paymentMode:'cash',notes:'بيع نقدي تجريبي',items:[{productId:'demo-ym-raw',name:'لوح خشب تجريبي',unit:'لوح',qty:1,price:30000}]}],movements:[{id:'demo-ym-income',kind:'income',date:day(0),party:'عمل إضافي — تجربة',detail:'إيراد خارج الفواتير',paymentMode:'cash',amount:15000,currency:'IQD',rate:1,baseAmount:15000},{id:'demo-ym-expense',kind:'expense',date:day(0),party:'نقل تجريبي',detail:'نقل مواد الورشة',paymentMode:'cash',amount:3000,currency:'IQD',rate:1,baseAmount:3000}],orders:[{id:'demo-ym-order',date:day(0),customer:'زبون الورشة التجريبي',product:'رف خشبي تجريبي',qty:2,price:35000,status:'جديد'}],workshop:[{id:'demo-ym-work',date:day(-1),material:'لوح خشب تجريبي',materialQty:2,product:'رف خشبي تجريبي',qty:2,cost:20000}],maintenance:[{id:'demo-ym-maintenance',date:day(0),customer:'زبون الورشة التجريبي',phone:'',item:'باب خشبي',problem:'صيانة المفصلات',amount:15000,status:'جديد',notes:'مثال للتجربة'}]};
  }
  version.workshop=1;
 }
 if(!version.partners&&api){
  function partners(accounts){let m={book:api.book(),entries:[],accounts:clone(accounts)};const post=(type,input)=>{m=api.apply(m,{type,input},{today:day(0),uid,now:1});};
   post('profile',{name:'الشريك الأول — تجربة',date:day(-3),phone:''});post('profile',{name:'الشريك الثاني — تجربة',date:day(-3),phone:''});const [a,b]=m.book.partners.map(p=>p.id);post('plan',{date:day(-3),shares:[{partnerId:a,profit:60,loss:60},{partnerId:b,profit:40,loss:40}]});
   post('transaction',{partnerId:a,kind:'contribution',date:day(-2),cashId:aid('1101'),amount:600000});post('transaction',{partnerId:b,kind:'contribution',date:day(-2),cashId:aid('1102'),amount:400000});return m;}
  s.processorData=s.processorData||{};const p=s.processorData.partnership;if(!p||['partners','plans','transactions','distributions'].every(k=>!p[k]?.length)){const m=partners(s.accounts);s.processorData.partnership=m.book;s.accounts=m.accounts;s.entries.push(...m.entries);}
  const e=s.engineeringPartnerData;if(!e||['partners','plans','transactions','distributions'].every(k=>!e.book?.[k]?.length)&&!e.entries?.length){s.engineeringPartnerData={...partners(s.accounts),company:clone(s.company)};}
  version.partners=1;
 }
 if(!version.expenses){if(empty(['simpleExpenses'])){s.simpleExpenses=[{id:'demo-simple-expense',number:'DEMO-SEXP-001',date:day(0),category:'تشغيل',description:'مصروف مكتب تجريبي',amount:5000,accountName:'مصروفات عامة',entryId:'demo-simple-expense-entry'}];entry('demo-simple-expense-entry','DEMO-SEXP-001',5000,aid('6104'),aid('1101'),{source:'simple-expense',simpleExpenseId:'demo-simple-expense',processorExpense:false});}version.expenses=1;}
 if(!version.processorExtras&&s.processorData){const p=s.processorData,product=p.products?.[0];
  if(!p.quotes?.length&&product)p.quotes=[{id:'demo-pr-quote',number:'DEMO-QT-001',party:'زبون المعالجات التجريبي',date:day(0),validUntil:day(14),items:[{productId:product.id,name:product.name,unit:product.unit||'قطعة',qty:2,price:15000,expiryDate:day(20)}],subtotal:30000,discount:0,taxRate:0,taxAmount:0,deliveryFee:0,amount:30000,memo:'عرض تجريبي غير مرحّل',currency:'IQD',createdAt:1,updatedAt:'demo-quote-revision'}];
  version.processorExtras=1;
 }
 if(!version.generator){if(!s.generatorDemoData)s.generatorDemoData=generator(day);version.generator=1;}
 addPartnerExamples(s,env,version);
 addRegisterExamples(s,day,version);
 addDemandExamples(s,env,version);
 addRetailAndProcessingExamples(s,env,version);
 s.adminDemoSections=version;return s;
}
function generator(day){const month=day(0).slice(0,7);return {settings:{name:'المولدة — تجربة الأدمن',owner:'الأدمن الرئيسي (تجربة)',phone:'',area:'منطقة افتراضية',ampPrice:18000,fuelPrice:900,oilPrice:0,workerCost:0,operatingCost:0,currency:'د.ع'},subscribers:[['أحمد — تجربة',5,'normal'],['علي — تجربة',10,'golden'],['حسين — تجربة',6,'normal']].map(([name,amps,ampType],i)=>({id:'demo-gen-sub-'+i,name,amps,ampType,phone:'',area:'حي تجريبي',address:'عنوان افتراضي '+(i+1),fuseNo:String(101+i),notes:'بيانات افتراضية',createdAt:i+1})),collections:[{id:'demo-gen-col-1',subId:'demo-gen-sub-0',month,amount:90000,date:day(0),method:'نقدي',notes:'تسديد كامل',createdAt:1},{id:'demo-gen-col-2',subId:'demo-gen-sub-1',month,amount:90000,date:day(0),method:'نقدي',notes:'تسديد جزئي',createdAt:2}],expenses:[{id:'demo-gen-expense',type:'أخرى',title:'نقل وقود — تجربة',qty:1,unitPrice:10000,amount:10000,date:day(0),notes:''}],fuel:[{id:'demo-gen-fuel',liters:100,price:900,total:90000,date:day(0),notes:'تعبئة تجريبية'}],maintenance:[{id:'demo-gen-maintenance',title:'صيانة دورية — تجربة',cost:15000,tech:'فني تجريبي',date:day(0),notes:''}]};}
window.HAAdminDemo={expand};
if(typeof document!=='undefined'){const seed=()=>{const b=window.HA_ADMIN_DEMO_BRIDGE;if(!b?.allowed())return;try{window.HA_ENGINEERING_BRIDGE?.seedDemo?.();b.seed(expand);}catch(e){console.warn('تعذر إكمال أمثلة التجربة',e);}};window.HAAdminDemo.seed=seed;window.addEventListener('ha-accounting-auth-ready',seed);seed();}
})();
