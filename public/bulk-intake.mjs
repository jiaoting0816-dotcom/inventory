import {faces,poolList,filteredFaces,quickName} from './intake-selection.mjs';
import {norm} from './pool-center-core.mjs';
const $=s=>document.querySelector(s),escape=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function bindName(){
 const name=$('#fields [name=name]'),series=$('#seriesChoice'),ip=$('#roleChoice');
 if(!series||!ip||!name||name.readOnly)return;
 const label=name.closest('label');
 $('#quantityFields').before(label);
 let manual=!!name.value;
 const refresh=()=>{
  const auto=quickName(series.value,ip.value);
  if(!manual)name.value=auto;
  name.required=!auto;
  name.placeholder=auto||'例如 小熊挂件';
  name.setCustomValidity(name.value.trim()&&!quickName(name.value,'')?'请填写可辨认的名称':'');
  label.firstChild.textContent=auto?'周边名称（可修改）':'周边名称 *';
 };
 name.oninput=()=>{manual=!!name.value;refresh()};
 for(const select of [$('#typeChoice'),series,ip])select.addEventListener('change',refresh);
 refresh();
}
export function prepareList(list,total=''){
 if(!list.length||list.length>500)throw Error('请添加 1 至 500 行');
 const rows=list.map(({input,card,qty,keep,amount,unit},i)=>{
  const err=m=>{throw Error('第 '+(i+1)+' 项 · '+(card?.title||input?.name)+' · '+m)};
  if(!/^[1-9]\d*$/.test(qty)||+qty>1000000||!/^\d+$/.test(keep||'0')||+keep>+qty)err('请检查数量和自留');
  if(amount!==''&&!/^\d+(\.\d{1,2})?$/.test(amount))err('请输入非负金额，最多两位小数');
  const row={...input,qty:+qty,keep_qty:keep||'0',cost_mode:'total',total_cost:amount};
  delete row.cost;
  if(unit&&amount!=='')row.total_cost=(Math.round(+amount*100)*qty/100).toFixed(2);
  if(card){
   const a=card.asset;
   row.shared_id=a.id;row.name=(a.series+' · '+(a.original_ip||a.ip)).slice(0,150);
   row.variant_quantities={[card.id]:+qty};
   row.keep_qty=card.member?a.variants.map(v=>v.id===card.id?keep||0:0).join('-'):keep||'0';
  }
  return row;
 });
 if(total!==''){
  if(!/^\d+(\.\d{1,2})?$/.test(total)||+total>1e8)throw Error('请填写有效的整笔成本');
  if(rows.some(r=>r.total_cost!==''))throw Error('均摊覆盖全部行，请先清空行金额，或取消整笔均摊');
  const cents=BigInt(Math.round(+total*100)),n=BigInt(rows.reduce((s,r)=>s+r.qty,0));
  let cum=0n,used=0n;
  for(const r of rows){cum+=BigInt(r.qty);const due=(cum*cents+n/2n)/n;r.total_cost=(Number(due-used)/100).toFixed(2);used=due}
 }
 return rows;
}
export function picker(all,pools,replace,finish,initial=''){
 const d=document.createElement('dialog'),chosen=new Set(),filter={pool:initial};
 d.className='intakePicker';
 d.innerHTML='<h2>选择卡面</h2><div class="pickGrid"><select aria-label="分类" data-key="category"></select><input type="search" aria-label="搜索卡池" placeholder="搜索卡池" data-key="seriesQuery"><select aria-label="卡池" data-key="pool"></select><select aria-label="组合" data-key="group"></select><select aria-label="版本" data-key="version"></select><input type="search" aria-label="卡面搜索" placeholder="CP、成员或卡号" data-key="q"></div><button id="resetPick">清空筛选</button><div id="pickResults"></div><footer><button id="cancelPick">取消</button><button class="primary" id="finishPick"></button></footer>';
 document.body.append(d);d.onclose=()=>d.remove();
 const find=k=>d.querySelector('[data-key="'+k+'"]');
 function options(k,title,items){
  find(k).innerHTML='<option value="">'+title+'</option>'+items.map(([id,label])=>'<option value="'+escape(id)+'">'+escape(label)+'</option>').join('');
  find(k).value=filter[k]||'';
 }
 function render(){
  options('category','全部分类',[...new Set(pools.map(p=>p.category))].map(k=>[k,k]));
  const available=pools.filter(p=>(!filter.category||filter.category===p.category)&&p.terms.some(t=>t.includes(norm(filter.seriesQuery))));
  options('pool','选择卡池',available.map(p=>[p.id,p.title]));
  const inPool=all.filter(c=>c.pool===filter.pool);
  options('group','全部组合 / 个人',[...new Map(inPool.map(c=>[c.groupId,c.group]))]);
  options('version','全部版本',[...new Set(inPool.filter(c=>!filter.group||c.groupId===filter.group).map(c=>c.version).filter(Boolean))].map(k=>[k,k]));
  const results=filteredFaces(all,filter);
  $('#pickResults').innerHTML=filter.pool?results.map(c=>'<button type="button" data-face="'+escape(c.id)+'" aria-pressed="'+chosen.has(c)+'">'+(c.image?'<img loading="lazy" src="'+escape(c.image)+'" alt="">':'<span>暂无图片</span>')+'<strong>'+escape(c.group)+'</strong>'+escape([c.label,c.asset.catalog_refs?.[c.id]?.number].filter(Boolean).join(' · '))+'</button>').join('')||'当前筛选无匹配卡面':'请先选择卡池';
  $('#finishPick').textContent='完成选择（'+chosen.size+'）';$('#finishPick').disabled=!chosen.size;
  $('#pickResults').querySelectorAll('img').forEach(img=>img.onerror=()=>img.replaceWith('图片待补'));
  $('#pickResults').querySelectorAll('button').forEach(b=>b.onclick=()=>{
   const c=results.find(x=>x.id===b.dataset.face);
   if(chosen.has(c))chosen.delete(c);else{if(replace)chosen.clear();chosen.add(c)}
   render();d.querySelectorAll('[data-face]').forEach(x=>{if(x.dataset.face===c.id)x.focus({preventScroll:true})});
  });
 }
 d.querySelectorAll('[data-key]').forEach(e=>e.oninput=()=>{
  const k=e.dataset.key;filter[k]=e.value;
  if(['category','seriesQuery'].includes(k))filter.pool='';
  if(['category','seriesQuery','pool'].includes(k))filter.group='';
  if(k!=='q'&&k!=='version')filter.version='';
  render();
 });
 $('#resetPick').onclick=()=>{for(const k in filter)filter[k]='';find('q').value=find('seriesQuery').value='';render()};
 $('#cancelPick').onclick=()=>d.close();
 $('#finishPick').onclick=()=>{finish([...chosen]);d.close()};
 render();d.showModal();
}
export function bulkEditor({assets,invalidate,parseBulk}){
 const list=[],undo=[],all=faces(assets),pools=poolList(assets);
 const error=msg=>$('#error').textContent=msg;
 const line=input=>({input,qty:String(input.qty),amount:input.total_cost??input.cost??'',unit:input.cost!==undefined,keep:input.keep_qty||''});
 function draw(){
  invalidate();
  $('#undoLines').hidden=!undo.length;
  $('#intakeLines').innerHTML=list.map((r,i)=>'<div class="purchaseRow"><b>'+escape(r.card?.title||r.input.name)+'</b>'+
   ['qty','keep','amount'].map((k,j)=>'<label>'+['数量 *','自留','金额（元）'][j]+'<input data-i="'+i+'" data-k="'+k+'" inputmode="decimal" value="'+escape(r[k])+'" placeholder="'+(j===2?'待补':'0')+'"></label>').join('')+
   '<label>计价<select data-i="'+i+'" data-k="unit"><option value="">行总价</option><option value="1" '+(r.unit?'selected':'')+'>单价</option></select></label><div><button type="button" data-replace="'+i+'">更换</button><button type="button" data-copy="'+i+'">另加一行</button><button type="button" data-drop="'+i+'">移除</button></div></div>').join('')||'尚未添加卡面';
  document.querySelectorAll('#intakeLines [data-k]').forEach(e=>e.oninput=()=>{list[e.dataset.i][e.dataset.k]=e.dataset.k==='unit'?!!e.value:e.value;invalidate()});
  document.querySelectorAll('[data-replace]').forEach(e=>e.onclick=()=>picker(all,pools,true,([card])=>{const r=list[e.dataset.replace];r.card=card;r.input={};draw()}));
  document.querySelectorAll('#intakeLines [data-copy]').forEach(e=>e.onclick=()=>{list.splice(+e.dataset.copy+1,0,{...list[e.dataset.copy],qty:'1',keep:'',amount:''});draw()});
  document.querySelectorAll('#intakeLines [data-drop]').forEach(e=>e.onclick=()=>{const i=+e.dataset.drop;undo.push([i,list.splice(i,1)[0]]);draw()});
 }
 function add(rows){
  for(const row of rows){
   const entry=line(row);
   if(row.member&&row.version){
    const hits=all.filter(c=>c.asset.category===row.category&&c.asset.series===row.series&&[c.asset.ip,...(c.asset.search_aliases||[])].some(x=>norm(x)===norm(row.ip))&&
    (norm(c.member)===norm(row.member+'·'+row.version)||norm(c.member)===norm(row.member)&&row.version==='普卡'||norm(c.member.split(/[ ·]/)[0])===norm(row.member)&&c.version===row.version));
    if(hits.length===1)entry.card=hits[0];else entry.needsCard=true;
   }
   list.push(entry);
  }
  draw();
 }
 function paste(){
  if(!$('#bulktext').value.trim())return;
  const rows=parseBulk($('#bulktext').value);
  if($('#bulkMode').value==='detailed'&&rows.some(r=>!r.series||!r.ip||!r.member||!r.version))throw Error('详细录入需要系列、组合、成员和版本');
  add(rows);$('#bulktext').value='';
 }
 $('#pickIntake').onclick=()=>picker(all,pools,false,cards=>{list.push(...cards.map(card=>({...line({qty:1}),card})));draw()});
 $('#pasteLines').onclick=()=>{try{paste()}catch(e){error(e.message)}};
 $('#undoLines').onclick=()=>{const [i,r]=undo.pop();list.splice(i,0,r);draw()};
 $('#allocateAll').oninput=invalidate;
 draw();
 return {add,title:i=>list[i]?.card?.title,keep:i=>+list[i]?.keep||0,rows(){
  paste();
  const bad=list.find(r=>r.needsCard&&!r.card);
  if(bad)throw Error(bad.input.name+' 未匹配到唯一版本，请点更换选择卡面');
  return prepareList(list,$('#allocateAll').value.trim());
 }};
}
