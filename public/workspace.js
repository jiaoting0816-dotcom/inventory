const panels=(()=>{
const labels={qty:'主库存',available:'可售数量',held:'自留数量',cost:'库存成本',avg:'平均单价',sold:'售出数量',orders:'订单数',paid:'买家实付',ship:'邮费',fee:'平台手续费',net:'净收入',cogs:'已售成本',profit:'销售利润',gift:'赠品支出',after:'扣赠后利润',groups:'组合数'}
const notes={scope:'全部包含已售罄的卡。有库存包含可售和自留。有可售只看可售数量大于 0 的组合，仅自留只看全部自留的组合。赠品不计入主库存。',qty:'可售数量＋自留数量，不含赠品。',cost:'仍在手中的可售卡和自留卡的采购成本。',avg:'库存成本 ÷ 主库存数量。',fee:'平台从本单扣除的实际金额。未收费填 0，已经填写扣费后金额时请勿重复扣除。',net:'买家实付 − 邮费 − 平台手续费。尚未扣除已售卡的采购成本。',profit:'净收入 − 已售卡的采购成本。',gift:'随单赠品和转入散装赠品盒时已计入支出的成本。',after:'销售利润 − 赠品支出。',cogs:'按实际售出卡面对应的采购批次计算。',held:'本人保留的卡，仍计入库存成本。',available:'当前可以售出的数量，不含自留。'}
const zones={home:'Overview',cat:'一级分类',series:'系列常驻',more:'系列展开',detail:'卡面汇总',batch:'批次明细',preview:'售出预览',order:'售出记录',warehouse:'赠品仓库'}
const defaults={warehouse:['gift'],home:['qty','available','held','cost','sold','net','profit','gift','after'],cat:['qty','cost','avg','profit'],more:['held','sold','net','gift','after'],series:['groups','qty','cost','avg','profit','available'],detail:['qty','available','held','cost','avg'],batch:['date','src','counts','unit','total'],order:['paid','ship','fee','net','profit','gift','after'],preview:['net','cogs','profit','gift','after'],scope:'全部'}
const colsB={date:'购入日期',src:'来源',counts:'入库 / 剩余',unit:'单价',total:'批次成本',left:'剩余成本'}
const options=k=>k==='warehouse'?['gift']:k==='batch'?Object.keys(colsB):k==='order'?['paid','ship','fee','net','cogs','profit','gift','after']:k==='detail'?['qty','available','held','cost','avg']:k==='preview'?['net','cogs','profit','gift','after']:Object.keys(labels)

Object.assign(notes,{scope:notes.scope+' 无库存包含售罄和全部转出的卡面。',paid:'买家实际支付总额，含运费。',ship:'本单由卖方承担的实际邮费。',net:notes.net+' 例如实付 125 元，邮费 8 元，手续费 1 元，净收入 116 元。',sold:'已售出的数量，不含赠品。',orders:'同一次售出仅计一单。',groups:'该范围内的库存汇总行数。',unit:'本批购入总成本 ÷ 原购入数量。',total:'本批原始购入成本，含已售部分。',left:'本批尚未转出或售出的成本。'})
function keys(z){
 const f=displayFields(),custom=f.sections?.[z]
 if(z==='warehouse'&&!custom&&f.sections)return f.gift?['gift']:[]
 if(z==='more'&&!custom&&f.sections)return []
 if(custom)return [...new Set([...defaults[z],...options(z)])].filter(k=>custom.includes(k))
 if(!db.preferences?.display&&db.preferences?.showFinance!==false)return defaults[z]
 if(z==='series'&&!f.series||z==='cat'&&!f.category)return []
 return defaults[z].filter(k=>f[({cogs:'cost',unit:'cost',total:'cost',avg:'average'})[k]||k]!==false)
}
function flags(z){
 const f=Object.fromEntries(keys(z).map(k=>[k,true]))
 return {...f,cost:z==='order'||z==='preview'?f.cogs:f.cost,average:f.avg}
}
const help=k=>notes[k]?`<button class="tip" type="button" aria-label="${labels[k]||colsB[k]||'库存范围'}说明" data-tip="${esc(notes[k])}">ⓘ</button>`:''
let tip
function hide(){tip?.remove();tip=null}
function explain(el){
 hide();if(!el?.dataset.tip)return
 tip=document.createElement('div');tip.className='explanation';tip.setAttribute('role','tooltip');tip.textContent=el.dataset.tip;
 (el.closest('dialog')||document.body).append(tip)
 const r=el.getBoundingClientRect()
 tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-10,r.left-20))+'px'
 tip.style.top=(r.bottom+tip.offsetHeight+12>innerHeight?r.top-tip.offsetHeight-4:r.bottom+4)+'px'
}
for(const e of ['focusin','click','pointerover'])document.addEventListener(e,ev=>{if(ev.target.matches('[data-tip]'))explain(ev.target);else if(e!=='pointerover')hide()},true)
document.addEventListener('pointerout',e=>{if(e.pointerType==='mouse'&&e.target.matches('[data-tip]'))hide()})
document.addEventListener('scroll',hide,true)
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&tip){e.preventDefault();hide()}})
function settings(initial='home'){
 const f=displayFields()
 accountPanel('显示设置',`<form id="viewSettings">
 <div class="zscope"><span>默认库存范围${help('scope')}</span><select name="scope" aria-label="默认库存范围">${Object.entries(stockScopes).map(([k,v])=>`<option value="${k}">${v}</option>`).join('')}</select></div>
 <div class="zone-tabs">${Object.entries({...zones,csv:'CSV 导出'}).map(([z,t])=>`<button type="button" data-panel="${z}">${t}</button>`).join('')}</div>
 ${Object.entries({...zones,csv:'普通 CSV 导出'}).map(([z,title])=>`<section data-zone="${z}"><div class="zhead"><b>${title} · 已选 <output></output> 项</b>
 <button type="button" data-set="all">全选</button><button type="button" data-set="none">全部隐藏</button></div>
 ${z==='series'?'<small>常驻最多 6 项。其余指标请在「系列展开」选择。</small>':''}<div class="zchecks">${(z==='csv'?Object.keys(financeLabels):options(z)).map(k=>`<div><label><input type="checkbox" name="${z}" value="${k}" ${(z==='csv'?f[k]:keys(z).includes(k))?'checked':''}>${(z==='csv'?financeLabels[k]:labels[k]||colsB[k])}</label>${help(k)}</div>`).join('')}</div></section>`).join('')}
 <small>页面、普通导出各自独立。净收入导出含实付、邮费及手续费。完整备份和分享范围不受影响。</small>
 <div class="zfoot"><button type="button" data-set="default">恢复本区默认</button><button type="submit" name="sectionOnly">保存本区</button><button type="button" id="cancelView">取消</button><button class="primary">保存设置</button></div></form>`)
 const form=$('#viewSettings')
 form.elements.scope.value=f.scope
 $('#cancelView').onclick=()=>accountDialog.close()
 let current
 const count=()=>{
  const n=current.querySelectorAll('input:checked').length,pin=current.dataset.zone==='series'
  current.querySelector('output').textContent=n+(pin?'/6':'')
  for(const box of current.querySelectorAll('input'))box.disabled=pin&&n>=6&&!box.checked
  current.querySelector('[data-set=all]').disabled=pin
 }
 function choose(z){
  for(const el of form.querySelectorAll('[data-panel]'))el.setAttribute('aria-pressed',String(el.dataset.panel===z))
  for(const el of form.querySelectorAll('[data-zone]')){el.hidden=el.dataset.zone!==z;if(!el.hidden)current=el}
  count()
 }
 function sync(){
  if(['more','series'].includes(current.dataset.zone)){
   const other=current.dataset.zone==='more'?'series':'more'
   for(const el of current.querySelectorAll('input:checked'))form.querySelector('input[name='+other+'][value='+el.value+']').checked=false
  }
  count()
 }
 choose(typeof initial==='string'?initial:'home');form.onchange=sync
 form.onclick=e=>{
  if(e.target.dataset.panel)return choose(e.target.dataset.panel)
  const op=e.target.dataset.set;if(!op)return
  for(const el of current.querySelectorAll('input'))el.checked=op==='all'||op==='default'&&(el.name==='csv'?['category','series','net'].includes(el.value):defaults[el.name].includes(el.value))
  sync()
 }
 form.onsubmit=async e=>{
  e.preventDefault()
  const data=new FormData(form),sections=Object.fromEntries(Object.keys(zones).map(z=>[z,data.getAll(z)]))
  const display={sections,scope:data.get('scope')}
  for(const k of Object.keys(financeLabels))display[k]=data.getAll('csv').includes(k)
  if(e.submitter.name==='sectionOnly'){
   const z=current.dataset.zone
   if(z!=='csv')for(const k of Object.keys(financeLabels))display[k]=f[k]
   for(const key of Object.keys(zones))if(key!==z)sections[key]=keys(key)
   if(z==='series'||z==='more'){
    const other=z==='more'?'series':'more'
    sections[other]=sections[other].filter(k=>!sections[z].includes(k))
   }
   display.scope=f.scope
  }
  if(sections.series.length>6&&sections.series.length!==keys('series').length){choose('series');$('#accountError').textContent='常驻最多选择 6 项';return}
  e.submitter.disabled=true
  try{
   await accountRequest('preferences',{expected_account_id:me.id,entryMode:db.preferences?.entryMode==='simple'?'simple':'detailed',display,showFinance:db.preferences?.showFinance===true})
   $('#stockScope').value=display.scope;accountDialog.close();await load();$('#xInputs:not(:disabled)')?.dispatchEvent(new Event('input',{bubbles:true}));toast('显示设置已保存')
  }catch(err){$('#accountError').textContent=err.message}finally{e.submitter.disabled=false}
 }
}
function summary(items,selected){
 const x=financeTotals(db,items),ids=items&&new Set(items.flatMap(i=>i.source_ids||[i.id]))
 const sales=selected||db.sales.filter(s=>!ids||ids.has(s.item_id))
 const held=db.batches.reduce((n,b)=>n+(!b.deletion&&b.reserved&&(!ids||ids.has(b.item_id))?b.remaining:0),0)
 const v=lineFigures(db,sales),gifts=(db.gifts||[]).filter(g=>g.sent&&(!ids||ids.has(g.item_id)))
 return {...x,...v,items,selected,sales,gifts,held,available:x.qty-held,groups:(db.inventory_summaries||db.items).filter(g=>!ids||(g.source_ids||[g.id]).some(id=>ids.has(id))).length,avg:x.average,...(selected?{sold:sales.reduce((n,s)=>n+s.qty,0),hasGift:!!orderGiftCount(sales)}:{pending:x.pending,giftPending:x.giftPending,profit:x.profit,after:x.after,gift:x.gift,hasGift:!!gifts.length})}
}
function value(x,k){
 if(x.waiting&&k==='gift')return '待分摊'
 if(x.waiting&&['paid','ship','fee','net'].includes(k))return '待分摊'
 const v=x[k],signed=['profit','after'].includes(k)
 if(['qty','sold','held','available','groups','orders'].includes(k))return v
 if((k==='cost'&&x.unknown===x.qty&&x.qty)||(k==='avg'&&x.unknown))return '待补'
 const pending=k==='cost'?x.unknown:k==='gift'?x.giftPending:k==='after'?x.pending+x.giftPending:signed||k==='cogs'?x.pending:0
 if(signed&&pending&&x.sales.every(s=>s.unassigned||s.cost_known===false))return '待核算'
 if((signed||k==='cogs')&&pending)return (v==null?'':`<span>已知 ${yuan(v)}</span> `)+`<small>${pending} 笔待核算</small>`
 return v==null?'—':`<span class="${signed?v<0?'loss':'gain':''}">${signed&&v>0?'+':signed&&v<0?'−':''}${yuan(signed?Math.abs(v):v)}</span>${pending?'<small>已知部分 · '+pending+(k==='cost'?' 张待补':' 笔待核算')+'</small>':''}`
}
function strip(z,x,name){return keys(z).map(k=>`<span>${labels[k]} <span>${ledger.metric(x,k,name,z,value(x,k))}</span></span>`).join('')+ledger.notice(z,x)}
let compactOverview
function overview(items,selected){
 document.body.classList.toggle('og-sales',view==='sales')
 const compact=compactOverview??(view==='sales')
 $('#stats').classList.toggle('og-folded',compact)
 $('#stockScope').hidden=view!=='stock'
 const x=summary()
 const filtered=['#category','#search','#seriesFilter','#roleFilter'].some(s=>$(s).value)||(view==='sales'?saleFilters.hasDate():!!$('#status').value||$('#stockScope').value!=='all')
 $('#stats').innerHTML=(keys('home').length?'<h2>Overview <button type="button" id="ogToggle" aria-expanded="'+!compact+'">'+(compact?'展开':'收起')+'</button></h2>':'')+keys('home').map(k=>`<div class="stat ${k===(x.hasGift?'after':'profit')?'og-key':''}"><span>${labels[k]}${help(k)}</span><strong>${ledger.metric(x,k,'全部累计','home',value(x,k))}</strong></div>`).join('')+ledger.notice('home',x)+
 (filtered?`<div class="zstrip">当前筛选 · ${selected?selected.length+' 条销售':items.length+' 款'} ${strip('home',summary(items,selected),'当前筛选')}</div>`:'')
 if($('#ogToggle'))$('#ogToggle').onclick=()=>{compactOverview=!compact;overview(items,selected)}
}
function series(rows,name){
 const cols=keys('series').slice(0,6),x=rows&&summary(cumulativeGroup('series',rows[0]))
 return `<div class="zseries ${x?'':'zheader'}" style="--cols:${cols.length||1}"><b>${x?esc(name):'系列名称'}</b>${cols.map(k=>`<span>${x?'<small>'+labels[k]+'</small>'+ledger.metric(x,k,name+' · 系列累计','series',value(x,k)):labels[k]}</span>`).join('')}<span class="expandText"></span></div>`
}
function category(rows){return `<div class="zstrip">${strip('cat',summary(cumulativeGroup('category',rows[0])),rows[0].category+' · 分类累计')}</div>${series()}`}
function extra(rows){
 const pin=keys('series'),cols=[...new Set([...pin.slice(6),...keys('more')])].filter(k=>!pin.slice(0,6).includes(k))
 if(!cols.length)return ''
 const x=summary(cumulativeGroup('series',rows[0]))
 return '<div class="dextra">'+cols.map(k=>'<div><small>'+labels[k]+'</small>'+ledger.metric(x,k,rows[0].series+' · 系列累计','more',value(x,k))+'</div>').join('')+ledger.notice('more',x)+'</div>'
}
return {keys,flags,help,settings,overview,category,series,extra,value,labels:{...labels,...colsB}}
})()
function stockSettings(){panels.settings()}
function renderFigures(items,selected){ledger.clear();panels.overview(items,selected)}


;(()=>{
 const nav=$('aside nav'),link=(url)=>Object.assign(document.createElement('a'),{href:url})
 const nodes=[...nav.querySelectorAll('[data-view]'),link('/pools?history=1'),giftButton,libraryButton,textEntry,link('/inventory-share'),settingsButton,accountButton]
 const titles=['我的库存','售出记录','入库记录','赠品仓库','卡池中心','文字录入','分享管理','显示设置','账号设置']
 nodes.forEach((el,i)=>{
  el.dataset.symbol=['▦','↗','↙','♧','▤','✎','⇄','☷','◎'][i]
  el.textContent=titles[i]
  el.classList.add('nav-link')
 })
 nav.replaceChildren(...nodes)
 const menu=document.createElement('button')
 menu.id='slideNav';menu.textContent='☰ 菜单';menu.setAttribute('aria-expanded','false')
 nav.before(menu)
 function show(open){nav.classList.toggle('showNav',open);menu.setAttribute('aria-expanded',String(open))}
 menu.onclick=()=>show(!nav.classList.contains('showNav'))
 document.addEventListener('click',e=>{if(!menu.contains(e.target))show(false)})
 document.addEventListener('keydown',e=>{if(e.key==='Escape')show(false)})
})()


document.addEventListener('click',async e=>{
 if(!e.target.closest('#standardRoles'))return
 try{
  const {roles,version}=await accountRequest('standard-roles')
  accountPanel('CP 标准名称与别名',`<p>按固定组合编号同步公共卡池的显示和搜索。旧称继续可搜，私人卡池和采购原始记录保留。</p>
   <label>组合<select id="standardChoice">${roles.map((r,i)=>`<option value="${i}">${esc(r.name)} · ${r.count} 组</option>`).join('')}</select></label>
   <label><span>标准显示名 <span class="loss">*</span></span><input required maxlength="60" id="standardName"></label>
   <label>新增别名（逗号分隔）<input id="standardAliases"></label><p id="existingAliases"></p>
   <div id="standardImpact"></div><button id="standardPreview">预览影响</button>
   <button class="primary" id="standardSave" hidden>确认保存</button>`)
  const choice=$('#standardChoice'),name=$('#standardName'),aliases=$('#standardAliases'),impact=$('#standardImpact'),save=$('#standardSave'),review=$('#standardPreview')
  let data,revision=0
  function reset(){revision++;save.hidden=true;impact.textContent='';$('#accountError').textContent=''}
  choice.onchange=()=>{reset();const r=roles[choice.value];name.value=r.name;aliases.value='';$('#existingAliases').textContent='保留别名 · '+r.aliases.join(' / ')}
  choice.onchange();name.oninput=aliases.oninput=reset
  review.onclick=async()=>{
   reset();if(!name.reportValidity())return
   const v=revision
   data={expected_account_id:me.id,id:roles[choice.value].id,name:name.value,aliases:aliases.value.split(/[,，、]/),version}
   try{
    const p=await accountRequest('standard-roles',{...data,preview:true})
    if(v!==revision)return
    impact.textContent=p.old+' → '+p.name+'，影响 '+p.count+' 个关联组合。'+p.pools.join('、')
    data.confirm=JSON.stringify(p);save.hidden=false
   }catch(err){$('#accountError').textContent=err.message}
  }
  save.onclick=async()=>{save.disabled=true;try{await accountRequest('standard-roles',data);accountDialog.close();await load();toast('已更新公共组合显示')}catch(err){$('#accountError').textContent=err.message}finally{save.disabled=false}}
 }catch(err){toast(err.message)}
})


function bulkLineEditor(header){
 const area=$('#lineEditor'),box=$('#bulktext')
 const cols=header.split(',')
 area.innerHTML=`<div class="lineInput">${cols.map(k=>{
  const number=['数量','总成本'].includes(k)
  return `<label>${k}${k==='总成本'?panels.help('total'):'<span class="loss"> *</span>'}<input aria-label="${k}" ${number?'type="number" min="'+(k==='数量'?1:0)+'" step="'+(k==='数量'?1:0.01)+'"':'maxlength="150"'}></label>`
 }).join('')}<button type="button">加入清单</button></div>`
 area.querySelector('button').onclick=()=>{
  const fields=[...area.querySelectorAll('input')]
  for(const el of fields){
   el.setCustomValidity(!el.value.trim()&&el!==fields.at(-1)?'请填写'+el.getAttribute('aria-label'):'')
   el.oninput=()=>el.setCustomValidity('')
   if(!el.reportValidity())return
  }
  if(box.value.trim()&&!box.value.startsWith(header+'\n')){$('#error').textContent='已有不同表头，请先完成原清单，或在下方直接按原表头补行。';return}
  box.value=(box.value.trim()||header)+'\n'+fields.map(el=>'"'+el.value.trim().replaceAll('"','""')+'"').join(',')
  box.dispatchEvent(new Event('input'))
  fields.forEach(el=>{if(!['分类','系列','CP'].includes(el.getAttribute('aria-label')))el.value=''})
  $('#error').textContent=''
 }
}
