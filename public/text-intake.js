import {picker} from './bulk-intake.mjs';
import {displayRole,displayMember} from './role-display.mjs';
import {giftDirection,validReceipt,combineUnits,faces,poolList,poolKey,priceParts,confirmation,amountOf} from './intake-selection.mjs';
import {norm} from './pool-center-core.mjs';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let account,assets=[],state={},key,busy=false,enabled=false,preview=null;
const empty=()=>({text:'',pool_ids:[],draft:{intent:'purchase',lines:[],cost_groups:[],issues:[]}});
async function api(path,body){const r=await fetch('/api/'+path,{signal:AbortSignal.timeout(65000),method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify({...body,expected_account_id:account.id}):undefined});let data;try{data=await r.json()}catch{throw Error('响应不完整，结果待确认')}if(!r.ok)throw Object.assign(Error(data.error||'请检查填写内容'),{data,status:r.status});return data}
function remember(){try{localStorage.setItem(key,JSON.stringify(state))}catch{feedback('无法保存本机草稿，请不要关闭页面。')}}
function feedback(s){$('#feedback').textContent=s}
function controls(){const pending=!!state.pending;$('#entry').disabled=busy||pending;$('#organize').disabled=busy||!state.pool_ids.length||!!state.modelPending;$('#modelCheck').hidden=!state.modelPending;$('#modelCheck').disabled=busy}
function change(){preview=null;$('#review').hidden=true;remember()}
function choices(){return assets.filter(a=>state.pool_ids.includes(poolKey(a)))}
function label(a,v){return faces([a]).find(c=>c.id===v.id)?.title||a.series}
function field(i,k,title,type='text',attrs=''){const l=state.draft.lines[i];let value=k==='amount'?(l.cost_mode==='unit'?(l.unit_cost||''):(l.total_amount!==undefined?l.total_amount:(l.total_cents===null?'':(l.total_cents/100).toFixed(2)))):l[k]??'';return `<label>${title}<input data-row="${i}" data-field="${k}" type="${type}" value="${esc(value)}" ${attrs}></label>`}
let directory=[];
function renderPools(){
 const ids=state.pool_ids,term=norm($('#searchPools').value);
 $('#poolCount').textContent='已选 '+ids.length+' / 5 个卡池';
 $('#picked').innerHTML=ids.map((id,i)=>'<button type="button" data-unpick="'+i+'">'+esc(directory.find(p=>p.id===id)?.title||'卡池已变更')+' ×</button>').join('');
 $('#pools').innerHTML=directory.filter(p=>p.terms.some(t=>t.includes(term))).map(p=>'<label><input type="checkbox" value="'+esc(p.id)+'" '+(ids.includes(p.id)?'checked':ids.length>=5?'disabled':'')+'>'+esc(p.title)+'</label>').join('')||'没有匹配卡池';
 $('#picked').querySelectorAll('button').forEach(b=>b.onclick=()=>choose(ids.filter((x,i)=>i!==+b.dataset.unpick)));
}
function choose(ids){
 if(ids.length>5)return feedback('最多选择 5 个卡池');
 state.pool_ids=ids;
 for(const l of state.draft.lines)if(!choices().some(a=>a.id===l.shared_id))delete l.checked;
 change();renderPools();renderDraft();
}
$('#pools').onchange=e=>choose(e.target.checked?[...state.pool_ids,e.target.value]:state.pool_ids.filter(x=>x!==e.target.value));
$('#searchPools').oninput=renderPools;
$('#clearPools').onclick=()=>choose([]);
function revised(l){
 delete l.checked;
 (state.draft.cost_groups||[]).forEach((g,i)=>{
  if(!g.indices.includes(state.draft.lines.indexOf(l)))return;
  g.confirmed=false;const box=$('[data-group="'+i+'"]');if(box)box.checked=false;
 });
 change();totals();
}
function totals(){
 let n=0,cost=0,unknown=0;
 const shared=new Set();
 for(const g of state.draft.cost_groups||[]){
  if(!g.confirmed||!Number.isSafeInteger(g.total_cents)||g.total_cents<0||g.indices.some(i=>!state.draft.lines[i]||state.draft.lines[i].removed||shared.has(i)||amountOf(state.draft.lines[i])!==null))continue;
  g.indices.forEach(i=>shared.add(i));cost+=g.total_cents;
 }
 state.draft.lines.forEach((l,i)=>{
  if(l.removed)return;
  const v=amountOf(l),el=$('#sum'+i);
  n+=Number(l.qty||0);
  if(!shared.has(i)){if(v==null)unknown+=Number(l.qty||0);else cost+=v}
  if(el)el.textContent=(l.qty||0)+' 张 · '+(shared.has(i)?'参与分摊':v==null?'金额待核':'¥'+(v/100).toFixed(2));
  if($('#flag'+i))$('#flag'+i).textContent=l.initial!==confirmation(l)?'已修改':'';
 });
 if($('#draftTotal'))$('#draftTotal').textContent=n+' 张 · '+(unknown===n&&unknown?'成本待补':(unknown?'已记录 ':'合计 ')+'¥'+(cost/100).toFixed(2))+(unknown?' · '+unknown+' 张待核':'');
}
function renderDraft(){
 const d=state.draft,available=faces(choices()),groups=new Map();
 $('#preview').hidden=d.intent!=='purchase';
 d.lines.forEach((l,i)=>{
  const a=available.find(c=>c.asset.id===l.shared_id&&c.id===l.variant_id);
  const title=a?(a.asset.private_pool_id?'我的 · ':'')+a.asset.series:'待选卡池或卡面';
  if(!groups.has(title))groups.set(title,[]);
  const confirmed=a&&l.checked===confirmation(l);
  l.initial??=confirmation(l);
  if(l.removed){groups.get(title).push('<p>已移除 · '+esc(a?.title||l.label)+' <button type="button" data-restore="'+i+'">恢复</button></p>');return}
  const make=(k,title,type='text',attrs='')=>field(i,k,title,type,attrs);
  const issue=l.question||'核对卡面、数量、金额和原文';
  const html='<article class="text-line" id="line-'+i+'">'+
   '<header><b>'+esc(a?[a.group,a.label,a.asset.catalog_refs?.[a.id]?.number].filter(Boolean).join(' · '):l.label||'待确认卡面')+'</b><span id="sum'+i+'"></span></header>'+
   '<details><summary>原文及修改对照 <span id="flag'+i+'"></span></summary><p>'+esc(l.evidence)+'</p><p>'+esc(l.original??=(a?.title||l.label||'未选卡')+' · 原自留 '+(l.keep||0)+' · 原数量 '+(l.qty??'待确认')+' · '+(l.prices||l.unit_cost||l.total_amount||(l.total_cents==null?'成本待补':(l.total_cents/100).toFixed(2))))+'</p></details>'+
   (confirmed?'<p>已确认 · 自留 '+l.keep+' 张 · '+esc((l.cost_mode==='prices'?l.prices:l.cost_mode==='unit'&&l.unit_cost?'单价 ¥'+l.unit_cost:amountOf(l)==null?'待补':'行总价 ¥'+(amountOf(l)/100).toFixed(2))+(l.note?' · '+l.note:''))+'</p><button type="button" data-edit="'+i+'">修改</button>':
    '<button type="button" data-card="'+i+'">'+(a?'更换卡面':'搜索选卡 *')+'</button>'+
    '<div class="text-fields">'+make('qty','新增数量 *','number','min="1" step="1"')+make('keep','其中自留 *','number','min="0" step="1"')+
    (giftDirection(l.evidence)==='ask'?'<label>赠送方向 *<select data-direction="'+i+'"><option value="">请选择</option><option value="received" '+(l.direction==='received'?'selected':'')+'>我收到的赠品</option><option value="sent" '+(l.direction==='sent'?'selected':'')+'>我送出的卡</option></select></label>':'')+
    '<label><span class="term-title">成本方式<button type="button" class="tip" aria-label="成本方式说明" data-tip="单价按数量计算，行总价只计一次。逐张采购价按填写顺序分别入批次。">ⓘ</button></span><select data-cost-mode="'+i+'">'+[['total','本行总价'],['unit','单张成本'],['prices','逐张采购价']].map(([v,t])=>'<option value="'+v+'" '+(l.cost_mode===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label>'+
    (l.cost_mode==='prices'?make('prices','逐张价格（用 + 分隔）'):make('amount',l.needs_amount?'实际金额 *':'金额（留空待补）','number','min="0" step=".000001"'+(l.needs_amount?' required':'')))+make('note','备注')+'</div>'+
    '<details><summary>日期、批次和依据</summary><div class="text-fields">'+make('date','购入日期','date')+make('source','来源','text','list="sources"')+make('batch','批次名称')+make('name','自定义名称')+make('evidence','原文依据 *')+'</div></details>'+
    '<p class="question" id="ask'+i+'">'+esc(issue)+'</p><button type="button" class="primary" data-confirm="'+i+'">确认</button>')+
    '<button type="button" data-remove="'+i+'">移除</button></article>';
  groups.get(title).push(html);
 });
 $('#draft').innerHTML=(d.intent!=='purchase'?'<p class="issue">涉及送出、盘点或更正，不能作为新增采购。请分开处理。</p>':'')+
 [...groups].map(([k,v])=>'<h2>'+esc(k)+'</h2>'+v.join('')).join('')+
 (d.cost_groups||[]).map((g,i)=>`<div class="group-cost">金额范围：${g.indices.map(n=>esc(d.lines[n]?.label||'卡面 '+(n+1))).join('、')}<label>这些卡面的原购入总支出（元）<input type="number" min="0" step=".01" data-group-amount="${i}" value="${esc(g.total_cents===null?'':(g.total_cents/100).toFixed(2))}"></label><label><input type="checkbox" data-group="${i}" ${g.confirmed?'checked':''}>确认仅按以上卡面的购入数量分摊</label><button type="button" data-ungroup="${i}">取消分摊，改为逐项填写成本</button></div>`).join('') + (d.lines.length?'<p id="draftTotal"></p>':'');
  $('#draft').querySelectorAll('[data-field]').forEach(e=>e.oninput=()=>{const l=d.lines[+e.dataset.row],k=e.dataset.field;if(k==='evidence')delete l.direction;l[k==='amount'?(l.cost_mode==='unit'?'unit_cost':'total_amount'):k]=k==='amount'?e.value:['qty','keep'].includes(k)?(e.value===''?null:Number(e.value)):e.value;revised(l)});
 $('#draft').querySelectorAll('[data-field="evidence"]').forEach(e=>e.onchange=renderDraft);
 $('#draft').querySelectorAll('[data-direction]').forEach(e=>e.onchange=()=>{const l=d.lines[+e.dataset.direction];l.direction=e.value;revised(l);$('#ask'+e.dataset.direction).textContent=e.value==='sent'?'送出的卡不能入库，请移除此项':e.value?'请核对收到的数量及成本':'请明确赠送方向'});
 $('#draft').querySelectorAll('[data-cost-mode]').forEach(e=>e.onchange=()=>{d.lines[+e.dataset.costMode].cost_mode=e.value;revised(d.lines[+e.dataset.costMode]);renderDraft()});
 $('#draft').querySelectorAll('[data-card]').forEach(e=>e.onclick=()=>{
  const i=+e.dataset.card,l=d.lines[i],pool=available.find(c=>c.asset.id===l.shared_id)?.pool;
  if(!state.pool_ids.length)return feedback('请先勾选卡池');
  picker(available,poolList(choices()),true,([card])=>{
   l.shared_id=card.asset.id;l.variant_id=card.id;revised(l);renderDraft();
   $('#line-'+i)?.scrollIntoView({block:'nearest'});
  },pool||(state.pool_ids.length===1?state.pool_ids[0]:''));
 });
 $('#draft').querySelectorAll('[data-group]').forEach(e=>e.onchange=()=>{d.cost_groups[+e.dataset.group].confirmed=e.checked;change();totals()});
 $('#draft').querySelectorAll('[data-group-amount]').forEach(e=>e.oninput=()=>{const g=d.cost_groups[+e.dataset.groupAmount];g.total_cents=e.value===''?null:Math.round(Number(e.value)*100);g.confirmed=false;$('[data-group="'+e.dataset.groupAmount+'"]').checked=false;change();totals()});
 $('#draft').querySelectorAll('[data-ungroup]').forEach(e=>e.onclick=()=>{d.cost_groups.splice(+e.dataset.ungroup,1);change();renderDraft()});

 const buttons=(key,fn)=>$('#draft').querySelectorAll('[data-'+key+']').forEach(b=>b.onclick=()=>{
  const i=+b.dataset[key],l=d.lines[i];
  if(fn(l,i)===false)return;
  change();renderDraft();$('#line-'+i)?.scrollIntoView({block:'nearest'});
 });
 buttons('confirm',(l,i)=>{
  try{
   if(!available.some(c=>c.asset.id===l.shared_id&&c.id===l.variant_id))throw Error('请先选择所选范围内的卡面');
   if(!Number.isInteger(l.qty)||l.qty<1||!Number.isInteger(l.keep)||l.keep<0||l.keep>l.qty)throw Error('请检查数量和自留');
   if(!l.evidence||!state.text.includes(l.evidence))throw Error('请展开原文依据并核对');
   if(giftDirection(l.evidence)==='ask'&&l.direction!=='received')throw Error('请明确赠送方向，送出的卡请移除');if(l.needs_amount&&amountOf(l)==null)throw Error('请核对原文，填写本行实际成本');priceParts(l);l.checked=confirmation(l);
  }catch(e){$('#ask'+i).textContent=e.message;return false}
 });
 buttons('edit',l=>revised(l));
 buttons('remove',l=>{l.removed=true;revised(l)});
 buttons('restore',l=>{l.removed=false;revised(l)});
 totals();controls();
}
function adopt(d){
 state.draft=d=combineUnits(d,state.text);
 for(const l of d.lines){
  l.question=[l.question,...(d.issues||[])].filter(Boolean).join(' · ');
  l.initial=confirmation(l);
 }
 $('#choose').open=false;
}
function errors(e){$('#feedback').innerHTML=`<b>本批全部未保存，填写内容已保留。</b><ul>${(e.data?.issues||[{reason:e.message}]).map(x=>`<li>${esc(x.series||'')} ${esc(displayRole(x.ip))} ${esc(displayMember(x.member))} ${esc(x.reason)} ${Number.isInteger(x.index)?`<button type="button" data-locate="${x.index}">定位卡面</button>`:''}</li>`).join('')}</ul>`;$('#feedback').querySelectorAll('[data-locate]').forEach(b=>b.onclick=()=>{$('#line-'+b.dataset.locate)?.scrollIntoView({block:'center'});$('#line-'+b.dataset.locate+' input')?.focus()})}
async function modelCheck(){if(state.draft.lines.length&&!confirm('取回整理结果将替换当前草稿，是否继续？'))return;busy=true;controls();try{let r=await api('text-intake/status?key='+encodeURIComponent(state.modelPending));if(r.missing){r=await api('text-intake/organize',{text:state.text,pool_ids:state.pool_ids,request_key:state.modelPending,local_only:true});if(r.missing){delete state.modelPending;remember();return feedback('没有找到已保存的整理结果，可重新整理或手动添加。')}}if(r.rejected){delete state.modelPending;remember();feedback(r.message)}else if(r.draft){adopt(r.draft);delete state.modelPending;remember();renderDraft();feedback(r.draft.intent==='purchase'?'已取回整理清单，请逐项核对后入库。':'未生成入库清单，请单独整理购入的卡。')}else feedback('整理结果尚未确认，原文已保留，可手动添加卡面。')}catch(e){if(e.status===400){delete state.modelPending;remember()}feedback(e.message)}finally{busy=false;controls()}}
$('#organize').onclick=async()=>{if(busy)return;if(state.draft.lines.length&&!confirm('重新整理将替换当前草稿，是否继续？'))return;busy=true;state.modelPending=crypto.randomUUID();remember();controls();feedback('正在整理，请稍候…');try{const r=await api('text-intake/organize',{text:state.text,pool_ids:state.pool_ids,request_key:state.modelPending});if(r.rejected){delete state.modelPending;remember();feedback(r.message)}else if(r.draft){adopt(r.draft);delete state.modelPending;remember();renderDraft();feedback(r.draft.intent==='purchase'?'已整理为草稿，尚未入库。请核对卡面、数量与金额范围。':'未生成入库清单。送出的卡请在售出或赠品仓库处理，采购内容请单独整理。')}else feedback(r.message)}catch(e){if(e.status===400){delete state.modelPending;remember()}feedback(e.message)}finally{busy=false;controls()}};
$('#modelCheck').onclick=modelCheck;
$('#text').oninput=e=>{state.text=e.target.value;for(const l of state.draft.lines)delete l.checked;change();renderDraft()};
$('#manual').onclick=()=>{state.draft.lines.push({shared_id:'',variant_id:'',qty:1,keep:0,total_cents:null,evidence:state.text,source:'',batch:'',date:'',note:''});state.draft.intent='purchase';change();renderDraft()};
$('#preview').onclick=async()=>{if(busy)return;busy=true;controls();feedback('正在校验全部卡面…');try{preview=await api('text-intake/preview',{draft:state.draft,text:state.text,pool_ids:state.pool_ids});$('#review').hidden=false;$('#review').innerHTML=`<h2>核对本次新增</h2><p>${new Set(preview.rows.map(r=>JSON.stringify([r.shared_id,Object.keys(r.variant_quantities)[0]]))).size} 款 · ${preview.rows.length} 笔明细 · 共${preview.quantity}张 · 可售${preview.quantity-preview.keep} · 自留${preview.keep}</p><p>${preview.quantity===preview.unknown_quantity?'':`已记录成本 ¥${(preview.known_cost/100).toFixed(2)} · `}${preview.unknown_quantity}张成本待补。</p>${preview.rows.map(r=>{const a=assets.find(a=>a.id===r.shared_id),v=a.variants.find(v=>v.id===Object.keys(r.variant_quantities)[0]);return `<p>${esc(label(a,v))} · ${r.variant_quantities[v.id]}张 · ${r.total_cost===''?'成本待补':'¥'+r.total_cost} · 来源${esc(r.purchase_source||'未填')} · 批次${esc(r.batch_name||'未命名')} · ${esc(r.date||'系统填入今日')}</p>`}).join('')}<button type="button" class="primary" id="save">确认入库</button><button type="button" id="back">返回修改</button>`;$('#back').onclick=()=>{$('#review').hidden=true;feedback('填写内容已保留，可继续修改。')};$('#save').onclick=()=>{state.pending={request_key:crypto.randomUUID(),source:'text',pool_ids:state.pool_ids,draft:state.draft,text:state.text,rows:preview.rows};remember();save()};feedback('整批校验通过，尚未保存。');$('#review').scrollIntoView({block:'start'})}catch(e){errors(e)}finally{busy=false;controls()}};
function saved(receipt){if(!validReceipt(receipt,state.pending))return uncertain();state.lastReceipt=receipt;delete state.pending;state.draft={intent:'purchase',lines:[],cost_groups:[],issues:[]};state.text='';$('#text').value='';remember();renderDraft();$('#review').hidden=false
 $('#review').innerHTML='<button type="button" id="viewReceipt">查看入库详情</button>'
 const open=()=>presentReceipt(receipt,()=>{$('#review').hidden=true;$('#text').focus()})
 $('#viewReceipt').onclick=open;open();feedback('保存成功，已清空本次成功提交的内容。')}
function uncertain(){feedback('保存结果待确认，填写内容已保留。请先核查原请求，避免重复入库。');$('#review').hidden=false;$('#review').innerHTML='<button type="button" id="checkSave">核查保存结果</button>';$('#checkSave').onclick=checkSave}
async function save(){if(busy)return;busy=true;controls();$('#review').innerHTML='<p>正在保存，请稍候…</p>';feedback('正在保存，请稍候');try{const r=await api('intake',state.pending);saved(r.receipt)}catch(e){if(e.status===400){delete state.pending;remember();$('#review').hidden=true;errors(e)}else uncertain()}finally{busy=false;controls()}}
async function checkSave(){if(busy)return;busy=true;controls();try{const r=await api('intake/status?key='+encodeURIComponent(state.pending.request_key));if(r.saved===true)saved(r.receipt);else if(r.saved!==false)uncertain();else{$('#review').innerHTML='<p>尚未查到保存记录。可使用原请求安全重试。</p><button type="button" id="retry">重试原请求</button>';$('#retry').onclick=save}}catch(e){uncertain()}finally{busy=false;controls()}}
try{account=await api('account');key='text-intake-v1:'+account.id;state=JSON.parse(localStorage.getItem(key)||'null')||empty();assets=await api('catalog');directory=poolList(assets);const config=await api('text-intake/config');enabled=config.enabled&&config.configured;$('#account').textContent=account.displayName||account.username;$('#availability').textContent=enabled?'':'支持站内整理和手动选卡，未启用外部模型。';renderPools();$('#text').value=state.text;renderDraft();const stock=await api('state');$('#sources').innerHTML=[...new Set(stock.batches.map(b=>b.purchase_source).filter(Boolean))].map(s=>`<option value="${esc(s)}">`).join('');if(state.pending)uncertain();else if(state.lastReceipt&&!state.draft.lines.length)feedback('上次入库记录已保存，可在库存详情查询。')}catch(e){feedback(e.status===401?'请先在库存页面登录，再返回文字录入。':e.message);$('#entry').disabled=true}
