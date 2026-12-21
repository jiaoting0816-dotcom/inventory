// Account-specific display preferences are stored in the account payload, not localStorage.
function financeVisible(){return db?.preferences?.showFinance===true}
function costText(amount,known=true){return known?yuan(amount):'待补'}
function profitText(s){return s.unassigned?'待核算':s.cost_known===false?'待核算（成本待补）':yuan(s.revenue-s.cost)}
function stockCost(i){return financialStockCost(i)}
function downloadFile(name,content,type='text/csv;charset=utf-8'){let a=document.createElement('a'),url=URL.createObjectURL(new Blob([content],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)}
function saveViewSettings(){stockSettings()}
const settingsButton=document.createElement('button');settingsButton.textContent='录入与显示设置';settingsButton.onclick=saveViewSettings;document.querySelector('nav').append(settingsButton);
const originalIntake=openIntake;
openIntake=function(id,forceDetailed=false){if(id||forceDetailed||db.preferences?.entryMode==='detailed'||!db.preferences){originalIntake(id);if(!id)import('./bulk-intake.mjs').then(m=>m.bindName());if(!id)$('#fields').insertAdjacentHTML('afterbegin','<button type="button" id="switchSimple">切换简易录入</button>');if($('#switchSimple'))$('#switchSimple').onclick=()=>{$('#modal').close();simpleIntake()};return}simpleIntake()};
function simpleIntake(asset){mode='simple';selected=null;photo='';modal('简易入库',`<p class="hint">只需名称和数量。不填成本则标为“未记录”，不计算利润。</p>${asset?`<div class="asset-selected">${asset.image?`<img src="${esc(asset.image)}" alt="卡图">`:''}<b>${esc(asset.series)} · ${esc(asset.ip)}</b><p>${esc(JSON.parse(asset.members).join(' / '))}</p></div><input type="hidden" name="shared_id" value="${esc(asset.id)}">`:'<button type="button" id="pickShared">从共享卡图库选择</button> <button type="button" id="switchDetailed">切换详细录入</button>'}<div class="grid">${field('name','名称 *','text',asset?asset.series+' · '+asset.ip:'','required maxlength="150"')}${field('qty',asset&&JSON.parse(asset.members).length?'数量 *（'+JSON.parse(asset.members).map(esc).join(' / ')+'）':'数量 *','text','','required placeholder="'+(asset&&JSON.parse(asset.members).length?'例如 2-3，未持有填 0':'例如 3')+'"')}</div><details><summary>更多信息（选填）</summary><div class="grid">${asset?'':field('category','类型')+field('series','系列')+field('ip','角色')}${field('keep_qty','其中自留数量（包含在总数量中）','text','','placeholder="例如 1，组合填 1-0"')}<label>成本录入方式<select id="costMode" name="cost_mode"><option value="total">本批总成本</option><option value="unit">单张成本</option></select></label><label><span id="costLabel">本批总成本（元，可留空）</span><input id="costAmount" name="total_cost" type="number" min="0" step="0.01"></label><p id="costPreview" class="hint"></p>${field('date','入库日期（留空为今天）','date')}${field('location','存放位置')}${field('note','备注')}${asset?'':'<label>图片<input id="simplePhoto" type="file" accept="image/png,image/jpeg,image/webp"></label>'}</div></details>`,'保存入库');bindCost();if($('#switchDetailed'))$('#switchDetailed').onclick=()=>{$('#modal').close();openIntake(undefined,true)};if($('#pickShared'))$('#pickShared').onclick=()=>{$('#modal').close();libraryPanel()};if($('#simplePhoto'))$('#simplePhoto').onchange=async e=>{try{photo=await compress(e.target.files[0])}catch(err){$('#error').textContent=err.message}}}
let bulkValidated='',bulkRequest=null;
bulk=async function(){
 const [module,assets,account]=await Promise.all([import('./bulk-intake.mjs'),accountRequest('catalog'),accountRequest('account')]).catch(err=>{toast(err.message);return []});
 if(!module)return;
 mode='bulk-v2';bulkRequest=null;bulkValidated='';modal('批量入库',`<fieldset id="bulkSheet"><button type="button" class="primary" id="pickIntake">＋ 从卡池选卡</button><details id="manualBatch"><summary>手动添加 / Excel 或 CSV</summary><label>录入方式<select id="bulkMode"><option value="simple">简易录入</option><option value="detailed">详细录入</option></select></label><div id="bulkGuide"></div><div id="lineEditor"></div><button type="button" id="bulkTemplate">下载模板</button><input id="csvfile" type="file" accept=".csv,.tsv,.txt"><textarea id="bulktext" class="bulkbox"></textarea><button type="button" id="pasteLines">加入粘贴内容</button></details><h3>本次入库清单${panels.help('intake')}</h3><div id="intakeLines"></div><button type="button" id="undoLines" hidden>撤销移除</button><label>整笔总成本（选填，按全部行新增张数均摊）<input inputmode="decimal" id="allocateAll" placeholder="留空使用各行金额"></label><button type="button" id="previewBulk">检查并预览</button><div id="bulkPreview" aria-live="polite"></div></fieldset>`,'确认入库');$('#submit').disabled=true;$('#bulkTemplate').onclick=()=>downloadFile('简易入库模板.csv','\uFEFF名称,数量,系列,角色,单件成本,入库日期,存放位置,备注\r\n');let revision=0;let changed=()=>{revision++;bulkValidated='';$('#submit').disabled=true;$('#bulkPreview').innerHTML='';};const bulkMode=$('#bulkMode');
bulkMode.value=(db.preferences?.bulkEntry||db.preferences?.entryMode)==='detailed'?'detailed':'simple';
const editor=module.bulkEditor({assets,invalidate:changed,parseBulk});
$('#lineEditor').oninput=changed;
const unadded=()=>[...document.querySelectorAll('#lineEditor input')].some(el=>el.value.trim());
let prev=bulkMode.value;
function guide(){if(unadded()||$('#bulktext').value.trim()){bulkMode.value=prev;$('#error').textContent='请先加入或清空已填写内容';return}
 prev=bulkMode.value;const detailed=bulkMode.value==='detailed',header=detailed?'分类,系列,CP,成员,版本,数量,总成本':'名称,数量,总成本';
 $('#bulkGuide').textContent=header+'（成本选填）';bulkLineEditor(header,editor.add);$('#bulktext').placeholder=header;
 $('#bulkTemplate').textContent=detailed?'下载详细模板':'下载简易模板';$('#bulkTemplate').onclick=()=>downloadFile('入库.csv','\uFEFF'+header+'\n');
 changed()}
bulkMode.onchange=guide;guide();
 const pending=localStorage.getItem('pending-bulk:'+account.id);
 if(pending){
  bulkRequest=JSON.parse(pending);bulkValidated=pending;
  $('#bulkSheet').disabled=true;$('#submit').disabled=false;$('#submit').textContent='核查并安全重试';
  $('#error').textContent='上次保存结果待确认，保留 '+bulkRequest.rows.length+' 行。核查后未保存的将按原请求重试';
 }
 $('#bulktext').oninput=changed;$('#csvfile').onchange=async e=>{changed();try{const f=e.target.files[0];if(!f)return;if(/\.xlsx?$/i.test(f.name))throw Error('请在 Excel 中另存为 CSV UTF-8，或选中单元格复制粘贴；此入口不直接读取 Excel 工作簿');if(f.size>5000000)throw Error('文件超过5MB，请分批导入');let bytes=await f.arrayBuffer(),text;try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('gb18030').decode(bytes)}$('#bulktext').value=text;$('#error').textContent='文件已读取，请点击检查并预览'}catch(err){$('#error').textContent=err.message;e.target.value=''}};$('#previewBulk').onclick=async()=>{let button=$('#previewBulk');button.disabled=true;try{if(unadded()){
 $('#manualBatch').open=true;$('#lineEditor .lineInput > button').click();
 if(unadded())throw Error('上方还有未加入的内容，请补齐或清空')
}
const rows=editor.rows(),token=revision;
const result=await accountRequest('intake/preview',{rows,expected_account_id:account.id});
if(token!==revision||!button.isConnected)return;
bulkValidated=JSON.stringify(rows);
bulkRequest={request_key:crypto.randomUUID(),expected_account_id:account.id,entryMode:bulkMode.value,source:'bulk',rows};
const known=rows.filter(r=>r.total_cost!=='');
$('#bulkPreview').innerHTML=`<p><b>${rows.length} 行 · ${result.quantity} 张</b> · ${known.length?'已记录 '+yuan(known.reduce((n,r)=>n+Math.round(+r.total_cost*100),0)):''} ${rows.length-known.length?(rows.length-known.length)+' 行成本待补':''} · 未保存</p>${result.rows.map((r,i)=>'<p>'+esc(editor.title(i)||r.name)+' · '+rows[i].qty+' 张 · 自留 '+editor.keep(i)+' 张 · '+(rows[i].total_cost===''?'待补':'¥'+esc(rows[i].total_cost))+'</p>').join('')}`;$('#error').textContent='';$('#submit').disabled=false;$('#bulkPreview').scrollIntoView({block:'nearest'})}catch(err){bulkValidated='';$('#submit').disabled=true;$('#error').textContent=err.message}finally{button.disabled=false}}};$('#bulk').onclick=()=>bulk();
const existingSubmit=$('#form').onsubmit;
$('#form').onsubmit=async e=>{if(!['simple','bulk-v2'].includes(mode))return existingSubmit(e);e.preventDefault();if(busy)return;busy=true;$('#submit').disabled=true;try{let rows;if(mode==='simple')rows=[{...Object.fromEntries(new FormData(e.target)),simple:true,image:photo}];else{
 if(!bulkValidated||!bulkRequest)throw Error('请先检查并预览');
 await saveBulkRequest(bulkRequest)
}
if(mode==='simple')await post('/api/intake',{rows,source:'quick'});$('#modal').close();await load();toast('已入库')}catch(err){$('#error').textContent=err.message}finally{busy=false;$('#submit').disabled=false}};
async function libraryPanel(){try{const assets=await accountRequest('library');me=me||await accountRequest('account');accountPanel('共享卡图库',`<p class="hint">只共享卡图、系列和成员信息。你的数量、成本、销售和备注始终留在个人仓库。卡图仅供已登录测试账号使用。</p><input id="librarySearch" placeholder="搜索年份、活动、角色" aria-label="搜索共享卡图">${me.role==='owner'?'<button id="standardRoles">CP 标准名称与别名</button> <button id="shareOwn">从我的库存分享卡图</button> <button id="libraryImport">导入共享卡图包</button>':''}<div id="libraryResults"></div>`);let draw=()=>{const q=$('#librarySearch').value.trim().toLowerCase(),matches=assets.filter(a=>(a.category+' '+a.series+' '+a.ip).toLowerCase().includes(q));$('#libraryResults').innerHTML=matches.length?`<div class="library-grid">${matches.map(a=>{let imgs=JSON.parse(a.member_images),sources=Object.values(imgs);return `<article><div class="library-cover">${(sources.length?sources:a.image?[a.image]:[]).map(src=>`<img src="${esc(src)}" alt="${esc(a.ip)}" loading="lazy">`).join('')}</div><b>${esc(a.series)}</b><p>${esc(a.ip)} · ${esc(JSON.parse(a.members).join(' / '))}</p><button data-use-asset="${a.id}">选用并填写数量</button>${me.role==='owner'?` <button data-unpublish="${a.id}">下架</button>`:''}</article>`}).join('')}</div>`:'<p class="empty">暂无匹配卡图。管理员可从自己的库存选择图片加入。</p>';$('#libraryResults').querySelectorAll('[data-use-asset]').forEach(b=>b.onclick=()=>{accountDialog.close();simpleIntake(assets.find(a=>a.id===b.dataset.useAsset))});$('#libraryResults').querySelectorAll('[data-unpublish]').forEach(b=>b.onclick=async()=>{try{await accountRequest('library/unpublish',{id:b.dataset.unpublish});await libraryPanel()}catch(e){$('#accountError').textContent=e.message}})};$('#librarySearch').oninput=draw;draw();if($('#shareOwn'))$('#shareOwn').onclick=publishPanel;if($('#libraryImport'))$('#libraryImport').onclick=libraryImportPanel}catch(e){toast(e.message)}}
function publishPanel(){const items=db.items.filter(i=>i.image||Object.values(JSON.parse(i.member_images||'{}')).some(Boolean)).filter(i=>![i.image,...Object.values(JSON.parse(i.member_images||'{}'))].some(v=>v?.startsWith('/api/library-media/')));accountPanel('选择要分享的卡图',`<p class="hint">仅分享选中款式的卡图、分类和成员顺序，不分享名称备注、数量、成本、位置或销售记录。请选用可供测试者共享使用的图片。已分享的同系列、同角色会更新图片，并保留原有引用链接。</p><form id="shareForm"><p><button type="button" id="shareAll">全选</button> <button type="button" id="shareNone">取消全选</button> <span id="shareCount">已选 0 组</span></p><div class="share-options">${items.map(i=>`<label class="check-line"><input type="checkbox" name="ids" value="${i.id}">${esc(i.category)} / ${esc(i.series)} / ${esc(i.ip)}</label>`).join('')||'<p>你的仓库还没有可分享图片。</p>'}</div><button class="primary">将所选卡图加入共享库</button></form>`);const countShare=()=>{$('#shareCount').textContent='已选 '+$('#shareForm').querySelectorAll('[name=ids]:checked').length+' 组'};$('#shareAll').onclick=()=>{$('#shareForm').querySelectorAll('[name=ids]').forEach(x=>x.checked=true);countShare()};$('#shareNone').onclick=()=>{$('#shareForm').querySelectorAll('[name=ids]').forEach(x=>x.checked=false);countShare()};$('#shareForm').onchange=countShare;$('#shareForm').onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;$('#shareAll').disabled=true;$('#shareNone').disabled=true;try{let ids=new FormData(e.target).getAll('ids').map(Number);if(!ids.length)throw Error('请至少选择一组卡图');for(let n=0;n<ids.length;n+=50){b.textContent='正在分享 '+Math.min(n+50,ids.length)+' / '+ids.length;await accountRequest('library/publish',{ids:ids.slice(n,n+50)})}await libraryPanel();toast('卡图已分享')}catch(err){$('#accountError').textContent=err.message;b.disabled=false;$('#shareAll').disabled=false;$('#shareNone').disabled=false;b.textContent='将所选卡图加入共享库'}}}
const libraryButton=document.createElement('button');libraryButton.textContent='共享卡图库';libraryButton.onclick=libraryPanel;document.querySelector('nav').append(libraryButton);

load().catch(e=>{$('#list').innerHTML='<div class="empty">无法读取数据，请检查网络后刷新页面。</div>'});
function chooseSeriesForm(){
 const types={public:'公共',private:'私人',legacy:'原库存'};
 return `<label>类型 / 系列<select id="financeSeries">${db.finance_groups.map(g=>`<option value="${g.anchor}">${esc(g.category)} / ${esc(g.series)} · ${types[g.scope]}</option>`).join('')}</select></label>`;
}
function chosenSeries(){return db.finance_groups.find(g=>g.anchor===Number($('#financeSeries').value))||{item_ids:[]}}
function bulkCostPanel(){
 accountPanel('批量补录成本',`<p>仅补齐所选待补成本批次，已有成本不会覆盖。</p>${chooseSeriesForm()}<div id="costBatchChoices"></div><label><span class="term-title">原始总购入支出（元）<em>*</em>${panels.help('refill')}</span><input id="estimateTotal" type="number" min="0" step="0.01" placeholder="包含已售及转为赠品部分"></label><p class="hint">请包含已售和已转为赠品部分的购入成本。</p><label class="check-line"><input id="costEstimated" type="checkbox">金额记不清，按估算记录</label><button id="estimatePreview">预览分摊</button><div id="estimateSummary" aria-live="polite"></div><button id="estimateSave" disabled>确认补录成本</button>`);
 let pending=null,revision=0;
 const clear=()=>{revision++;pending=null;$('#estimateSave').disabled=true;$('#estimateSummary').innerHTML='';$('#accountError').textContent=''};
 const draw=()=>{clear();const ids=chosenSeries().item_ids,rows=db.batches.filter(b=>ids.includes(b.item_id)&&!b.deletion&&b.cost_known===false);$('#costBatchChoices').innerHTML=rows.map(b=>{const i=db.items.find(i=>i.id===b.item_id),sold=db.allocations.filter(a=>a.batch_id===b.id).reduce((n,a)=>n+a.qty,0),gifts=(db.gifts||[]).filter(g=>g.batch_id===b.id).reduce((n,g)=>n+g.remaining+g.sent,0);return `<label class="check-line"><input type="checkbox" data-cost-batch="${b.id}" checked><span>#${b.id} · ${esc(i.ip||i.name)} / ${esc(b.member||'未拆分')} · ${esc(b.date)}<small>原购入 ${b.qty} · 剩余 ${b.remaining} · 已售 ${sold} · 赠品（含已赠）${gifts}</small></span></label>`}).join('')||'<p>该系列没有待补成本批次。</p>';$('#costBatchChoices').onchange=clear};
 $('#financeSeries').onchange=draw;$('#estimateTotal').oninput=clear;$('#costEstimated').onchange=clear;
 $('#estimatePreview').onclick=async()=>{clear();const version=revision,button=$('#estimatePreview');button.disabled=true;try{const {category,series,anchor}=chosenSeries(),r={category,series,anchor,kind:'cost',expected_account_id:me?.id,ids:[...document.querySelectorAll('[data-cost-batch]:checked')].map(e=>+e.dataset.costBatch),total:$('#estimateTotal').value,estimated:$('#costEstimated').checked},p=await accountRequest('bulk-cost/preview',r);if(version!==revision)return;pending={...r,token:p.token,request_key:crypto.randomUUID()};const saleCost=p.lines.reduce((n,l)=>n+l.allocations.reduce((n,a)=>n+a.cost,0),0),giftCost=p.lines.reduce((n,l)=>n+l.gifts.reduce((n,g)=>n+g.sent_cost+g.remaining_cost,0),0),left=p.lines.reduce((n,l)=>n+l.remaining_cost,0);$('#estimateSummary').innerHTML=`<p><b>${p.ids.length} 个批次 · 原购入 ${p.qty} 张 · ${p.estimated?'估算':'实际'}总支出 ${yuan(p.total)}</b></p><p>按原购入数量分摊：平均 ${yuan(p.total/p.qty)}/张（仅展示值，计算保留总额）</p><p>剩余库存 ${yuan(left)} ＋ 已售 ${yuan(saleCost)} ＋ 赠品 ${yuan(giftCost)} ＝ ${yuan(p.total)}</p><div class="table-wrap"><table><thead><tr><th>批次</th><th>原数量</th><th>分摊总成本</th><th>剩余成本</th></tr></thead><tbody>${p.lines.map(l=>`<tr><td>#${l.batch_id} ${esc(l.member||l.name)}</td><td>${l.qty}</td><td>${yuan(l.total_cost)}</td><td>${yuan(l.remaining_cost)}</td></tr>`).join('')}</tbody></table></div><h3>历史销售影响</h3>${p.sales.length?p.sales.map(s=>`<p>销售 #${s.id}：成本 ${s.before_known?yuan(s.before_cost):'待补'} → ${s.cost_known?yuan(s.cost):'部分成本待补'}；利润 ${s.before_known&&!s.before_pending?yuan(s.revenue-s.before_cost):'待核算'} → ${s.cost_known&&!s.after_pending?yuan((s.after_revenue??s.revenue)-s.cost):'待核算'}</p>`).join(''):'<p>不影响已有销售成本或利润。</p>'}<p>确认后同步更新上述成本及利润，并保存补录记录；库存数量不变。</p>`;$('#estimateSave').disabled=false}catch(e){$('#accountError').textContent=e.message}finally{button.disabled=false}};
 $('#estimateSave').onclick=async()=>{if(!pending)return;const request=pending,button=$('#estimateSave');button.disabled=true;button.textContent='正在保存，请稍候';const controls=[...accountDialog.querySelectorAll('input,select,#estimatePreview')];controls.forEach(e=>e.disabled=true);try{let saved=false;if(request.attempted){const current=await accountRequest('state');saved=current.cost_entries?.some(e=>e.request_key===request.request_key)}request.attempted=true;if(!saved)await accountRequest('bulk-cost',request);await load();accountDialog.close();toast('成本已补录，相关库存与销售成本已更新')}catch(e){$('#accountError').textContent='保存结果请核查：'+e.message+'。再次点击会先检查原请求，不会重复补录。';button.disabled=false;button.textContent='核查结果 / 安全重试'}finally{controls.forEach(e=>e.disabled=false)}};
 draw();
}
function seriesOrderPanel(){let category=[...new Set(db.items.map(i=>i.category))][0],order=[];accountPanel('二级分类排序',`<label>一级分类<select id="orderCategory">${[...new Set(db.items.map(i=>i.category))].map(c=>`<option>${esc(c)}</option>`).join('')}</select></label><p>上方的系列会先显示。排序仅影响你的账号。</p><button id="orderDate">恢复年月倒序</button><div id="seriesOrderRows"></div><button id="orderSave">保存排序</button>`);const draw=()=>{$('#seriesOrderRows').innerHTML=order.map((s,n)=>`<div style="display:flex;gap:8px;align-items:center;margin:8px 0"><span style="flex:1">${esc(s)}</span><button data-up="${n}" ${n?'':'disabled'}>上移</button><button data-down="${n}" ${n<order.length-1?'':'disabled'}>下移</button></div>`).join('');$('#seriesOrderRows').querySelectorAll('button').forEach(b=>b.onclick=()=>{let n=+(b.dataset.up??b.dataset.down),to=n+(b.dataset.up!==undefined?-1:1);[order[n],order[to]]=[order[to],order[n]];draw()})};const reset=()=>{category=$('#orderCategory').value;let saved=db.preferences?.seriesOrder?.[category]||[];order=[...new Set(db.items.filter(i=>i.category===category).map(i=>i.series))].sort((a,b)=>(saved.includes(a)?saved.indexOf(a):1e6)-(saved.includes(b)?saved.indexOf(b):1e6)||seriesNewestFirst(a,b));draw()};$('#orderCategory').onchange=reset;$('#orderDate').onclick=()=>{order.sort(seriesNewestFirst);draw()};$('#orderSave').onclick=async()=>{try{await accountRequest('series-order',{category,series:order});await load();accountDialog.close();toast('排序已保存')}catch(e){$('#accountError').textContent=e.message}};reset()}
for(const [label,fn]of [['批量补录成本',bulkCostPanel],['二级分类排序',seriesOrderPanel]]){let b=document.createElement('button');b.textContent=label;b.onclick=fn;document.querySelector('.actions').append(b)}
const originalProfitText=profitText;profitText=function(s){return originalProfitText(s)+(s.cost_estimated?'（估算成本）':'')};
function bulkSalesPanel(){accountPanel('批量补填估算销售金额',`<p>只修改已有销售记录，不再扣库存。按售出件数分摊总售价和总邮费，平台手续费逐单填写；原金额保存在订单修改记录中。</p>${chooseSeriesForm()}<div id="bulkSalesRows"></div><label>所选订单估算总售价（含邮费）<input id="bulkGross" type="number" min="0" step="0.01"></label><label>所选订单总邮费<input id="bulkShipping" type="number" min="0" step="0.01" value="0"></label><button id="salesPreview">预览修改</button><p id="salesSummary"></p><button id="salesSave" disabled>确认修改所选订单金额</button>`);let pending=null;const clear=()=>{pending=null;$('#salesSave').disabled=true;$('#salesSummary').textContent=''};const draw=()=>{clear();let ids=chosenSeries().item_ids,lines=db.sales.filter(x=>ids.includes(x.item_id)),keys=[...new Set(lines.map(x=>x.order_id?'o'+x.order_id:'s'+x.id))];$('#bulkSalesRows').innerHTML=keys.map(k=>{let all=db.sales.filter(x=>(x.order_id?'o'+x.order_id:'s'+x.id)===k);return `<label class="check-line"><input type="checkbox" data-order-key="${k}" data-sale-ids="${all.map(x=>x.id).join(',')}">${esc(k)} · ${all.reduce((n,x)=>n+x.qty,0)} 件 · 原净收入 ${yuan(lineFigures(db,all).net)}${all.some(x=>!ids.includes(x.item_id))?'（含其他系列，整单修改）':''}</label><div hidden data-charge="${k}">${feeField(db.orders.find(o=>o.id===all[0].order_id)?.fee,'charge-'+k)}</div>`}).join('')||'<p>这个系列还没有售出记录。</p>';$('#bulkSalesRows').oninput=e=>{clear();const k=e.target.dataset.orderKey;if(k)$('#charge-'+k).parentElement.parentElement.hidden=!e.target.checked}};$('#financeSeries').onchange=draw;$('#bulkGross').oninput=$('#bulkShipping').oninput=clear;$('#salesPreview').onclick=async()=>{try{clear();let ids=[...$('#bulkSalesRows').querySelectorAll('input:checked')].flatMap(x=>x.dataset.saleIds.split(',').map(Number)),r={ids,gross:$('#bulkGross').value,shipping:$('#bulkShipping').value,fees:Object.fromEntries([...$('#bulkSalesRows').querySelectorAll('input:checked')].map(x=>[x.dataset.orderKey,$('#charge-'+x.dataset.orderKey).value]))},p=await accountRequest('bulk-sales/preview',r);pending={...r,token:p.token};$('#salesSummary').textContent=`将修改 ${p.qty} 件已售物品：总售价 ${yuan(p.gross)} − 邮费 ${yuan(p.shipping)} − 手续费 ${yuan(p.fee)} = 净收入 ${yuan(p.gross-p.shipping-p.fee)}。不增加销售数量、不扣库存。`;$('#salesSave').disabled=false}catch(e){$('#accountError').textContent=e.message}};$('#salesSave').onclick=async()=>{if(!pending)return;$('#salesSave').disabled=true;try{await accountRequest('bulk-sales',pending);await load();accountDialog.close();toast('估算销售金额已保存')}catch(e){$('#accountError').textContent=e.message;pending=null}};draw()}
let bulkSalesButton=document.createElement('button');bulkSalesButton.textContent='批量补销售金额';bulkSalesButton.onclick=bulkSalesPanel;document.querySelector('.actions').append(bulkSalesButton);
const costProfitText=profitText;profitText=function(s){return costProfitText(s)+(s.revenue_estimated?'（估算售价）':'')};
function newBulkSalePanel(){
 const key='p1:bulk-sale:'+me.id;
 let plan,attempt=0,busy=false;
 const entries=db.items.flatMap(i=>{
  const names=new Set(db.batches.filter(b=>b.item_id===i.id&&!b.deletion).map(b=>b.member));
  return [...names].map(member=>{
   const bs=db.batches.filter(b=>b.item_id===i.id&&b.member===member&&!b.reserved&&!b.deletion&&b.remaining).sort((a,b)=>a.date.localeCompare(b.date)||a.id-b.id);
   return {item_id:i.id,member,label:[i.series,i.ip,member||i.name].join(' / '),bs,available:bs.reduce((n,b)=>n+b.remaining,0)};
  }).filter(e=>e.available);
 });
 accountPanel('批量登记新销售',`<fieldset id="giftFields"><label>筛选卡片<input id="newSaleSearch" type="search" placeholder="系列、角色或成员"></label>
 <div id="newSaleRows" class="p1-picker">${entries.map((e,n)=>`<label class="p1-choice"><span>${esc(e.label)} · 可售 ${e.available}</span><input type="number" data-sale-entry="${n}" min="0" max="${e.available}" value="0"></label>`).join('')||'没有可售库存'}</div>
 <label>实付（含邮费）<span class="op-required">*</span><input id="newSaleGross" type="number" min="0" step=".01" required></label>
 <label>承担邮费<input id="newSaleShipping" type="number" min="0" step=".01" value="0"></label>
 ${feeField(0,"newSaleFee")}<label>售出日期 <span class="op-required">*</span><input id="newSaleDate" type="date" required value="${today()}"></label>
 <label class="check-line"><input id="newSaleEstimated" type="checkbox">金额为估算</label>
 <details><summary>＋ 添加赠品（选填）</summary><div id="bulkGifts"></div></details></fieldset>
 <p id="newSaleSummary" aria-live="polite"></p><button id="newSalePreview">检查并预览</button> <button class="primary" id="newSaleSave" disabled>确认登记并扣库存</button>`);
 const area=$('#giftFields'),review=$('#newSalePreview'),save=$('#newSaleSave'),info=$('#newSaleSummary'),gifts=orderPicker($('#bulkGifts'),null,entries);
 const read=()=>({rows:[...area.querySelectorAll('[data-sale-entry]')].filter(el=>+el.value>0).map(el=>{
  const {item_id,member}=entries[el.dataset.saleEntry];return {item_id,member,qty:el.value};
 }),gross:$('#newSaleGross').value,shipping:$('#newSaleShipping').value,fee:$('#newSaleFee').value,date:$('#newSaleDate').value,estimated:$('#newSaleEstimated').checked,gifts:gifts(),expected_account_id:me.id});
 const f=panels.flags('preview');
 function totals(r){
  const net=Math.round(+r.gross*100)-Math.round(+r.shipping*100)-Math.round(+r.fee*100),gift=gifts.update();
  let cost=0,known=true;
  for(const x of r.rows){
   let qty=+x.qty;if(!Number.isSafeInteger(qty))return '数量必须为整数';
   for(const b of entries.find(e=>e.item_id===x.item_id&&e.member===x.member).bs){
    if(!qty||b.date>r.date)break;
    const q=Math.min(b.remaining,qty);
    cost+=Number((BigInt(b.remaining_cost)*BigInt(q)+BigInt(Math.floor(b.remaining/2)))/BigInt(b.remaining));qty-=q;
    if(b.cost_known===false)known=false;
   }
   if(qty)return '售出日期前可售库存不足';
  }
  return ['实付 '+(r.gross?yuan(+r.gross*100):'待填'),'邮费 '+yuan(+r.shipping*100),'手续费 '+yuan(+r.fee*100),f.net&&r.gross?'净收 '+yuan(net):'',f.cost?'售出成本 '+costText(cost,known):'',f.profit&&r.gross?(known?(net>=cost?'盈利 ':'亏损 ')+yuan(Math.abs(net-cost)):'利润待核算'):'',saleLiveGifts(f,gift,known&&r.gross?net-cost:null),r.gross&&+r.gross===0?'零元亦计销售，赠品请使用赠品仓':''].filter(Boolean).join(' · ');
 }
 $('#newSaleSearch').oninput=e=>area.querySelectorAll('#newSaleRows label').forEach(el=>el.hidden=!el.textContent.toLowerCase().includes(e.target.value.toLowerCase()));
 area.oninput=()=>{attempt++;plan=null;save.disabled=true;info.textContent=totals(read())};
 review.onclick=async()=>{
  if(busy||![...area.querySelectorAll('input')].every(x=>x.reportValidity()))return;
  const v=++attempt,r={...read(),request_key:crypto.randomUUID()};
  save.disabled=true;review.disabled=true;
  try{
   const p=await accountRequest('bulk-sale-new/preview',r);
   if(v!==attempt)return;
   const gift=p.gift_lines||[],expense=gift.reduce((n,l)=>n+l.cost,0);
   plan={...r,token:p.token,gift_token:p.gift_token};
   info.textContent=totals(r)+(gift.length?'\n随单赠品 '+gift.reduce((n,g)=>n+g.qty,0)+' 张'+(f.gift?' · 支出 '+costText(expense,gift.every(l=>l.known)):''):'')+'\n'+p.lines.map(l=>entries.find(e=>e.item_id===l.item_id&&e.member===l.member).label+' × '+l.qty+(f.net?' · 净收 '+yuan(l.revenue):'')).join('\n');
   save.disabled=false;area.querySelector('details').open=false;save.scrollIntoView({block:'center'});
  }catch(e){info.textContent=e instanceof SyntaxError?'响应异常，请重新预览':e.message}
  finally{review.disabled=false}
 };
 function pending(){
  review.disabled=area.disabled=true;save.disabled=false;save.textContent='核查结果 / 安全重试';info.textContent='订单结果待确认，已保留原订单。';
 }
 if(sessionStorage.getItem(key)){plan=JSON.parse(sessionStorage.getItem(key));pending()}
 save.onclick=async()=>{
  if(!plan||busy)return;
  busy=area.disabled=save.disabled=review.disabled=true;
  try{
   if(sessionStorage.getItem(key))await load();
   sessionStorage.setItem(key,JSON.stringify(plan));
   if(!db.summary_sale_requests?.includes(plan.request_key)&&!db.orders.some(o=>o.request_key===plan.request_key)){
    const res=await fetch('/api/bulk-sale-new',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(plan),signal:AbortSignal.timeout(30000)});
    const data=await res.json();
    if(res.status===400){sessionStorage.removeItem(key);area.disabled=review.disabled=false;info.textContent=data.error;plan=null;return}
    if(!data.ok)throw Error();
   }
   await load();sessionStorage.removeItem(key);accountDialog.close();toast('新订单已登记');
  }catch{pending()}finally{busy=false}
 };
}
let newBulkSaleButton=document.createElement('button');newBulkSaleButton.textContent='批量登记新销售';newBulkSaleButton.onclick=newBulkSalePanel;document.querySelector('.actions').append(newBulkSaleButton);

function libraryImportPanel(){accountPanel('导入共享卡图包',`<p>仅导入卡图、分类和成员信息，不增加或覆盖任何个人库存。相同系列、角色的图片会更新，已有隐藏款会保留。</p><label>卡图包文件<input id="libraryPackage" type="file" accept=".json,application/json"></label><p id="libraryPackageSummary"></p><button id="libraryPackageSave" disabled>确认加入共享图库</button>`);let pack=null;$('#libraryPackage').onchange=async()=>{try{pack=JSON.parse(await $('#libraryPackage').files[0].text());if(pack.format!=='merch-shared-library-v1'||!Array.isArray(pack.groups)||!pack.groups.length)throw Error('请使用共享卡图包');$('#libraryPackageSummary').textContent=`共 ${pack.groups.length} 组，${pack.groups.reduce((n,g)=>n+Object.keys(JSON.parse(g.member_images)).length,0)} 张卡面`;$('#libraryPackageSave').disabled=false}catch(e){pack=null;$('#libraryPackageSave').disabled=true;$('#accountError').textContent=e.message}};$('#libraryPackageSave').onclick=async()=>{if(!pack)return;const b=$('#libraryPackageSave');b.disabled=true;$('#libraryPackage').disabled=true;try{for(let n=0;n<pack.groups.length;n+=10){b.textContent=`正在导入 ${Math.min(n+10,pack.groups.length)} / ${pack.groups.length} 组`;await accountRequest('library/import',{groups:pack.groups.slice(n,n+10)})}await libraryPanel();toast('共享卡图已全部导入')}catch(e){$('#accountError').textContent=e.message+'；可重新导入，不会增加库存';b.disabled=false;$('#libraryPackage').disabled=false;b.textContent='重试导入'}}}
async function saveBulkRequest(body){
 const key='pending-bulk:'+body.expected_account_id,sheet=$('#bulkSheet');
 sheet.disabled=true;
 try{
  const {validReceipt}=await import('/intake-selection.mjs');const pending=localStorage.getItem(key);
  if(pending){
   if(JSON.parse(pending).request_key!==body.request_key)throw Error('请先核对上次保存');
   const status=await accountRequest('intake/status?key='+encodeURIComponent(body.request_key));
   if(status.saved===true&&validReceipt(status.receipt,body)){localStorage.removeItem(key);return}
   if(status.saved!==false)throw Error('原请求结果待确认');
  }else localStorage.setItem(key,JSON.stringify(body));
  const r=await fetch('/api/intake',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(30000)});
  const data=await r.json();
  if(!r.ok||!data.ok||!validReceipt(data.receipt,body))throw Object.assign(Error(data.error||'保存待确认'),{definite:r.status===400});
  localStorage.removeItem(key);
 }catch(err){
  if(err.definite){sheet.disabled=false;localStorage.removeItem(key);throw err}
  $('#submit').textContent='核查并安全重试';const result=$('#bulkPreview');if(!result.querySelector('[role=alert]'))result.innerHTML='<p role="alert">保存结果待确认，将先核查原请求。</p>'+result.innerHTML.replace(' · 未保存','');result.scrollIntoView({block:'start'});throw Error('保存结果待确认，请核查原请求');
 }
}
