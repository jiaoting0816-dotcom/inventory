(() => {
const h=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=c=>(c/100).toFixed(2), money=c=>c==null?'待补':'¥'+num(c), cost=b=>b.cost_known===false?null:b.total_cost;
const time=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toLocaleString('zh-CN',{hour12:false}):v;
const title=b=>[window.roleDisplay?.displayRole(b.ip)||b.ip,window.roleDisplay?.displayMember(b.member)||b.member||b.name,b.reserved?'自留':''].filter(Boolean).join(' · ');
const sum=(rows,fn)=>rows.reduce((n,b)=>n+fn(b),0);
const unique=(rows,k)=>[...new Set(rows.map(b=>b[k]||''))];
const pendingKey=(id,k)=>'purchase-save:'+id+':'+k;
async function api(path,body){
 const trace=crypto.randomUUID();let res,data;
 try{res=await fetch('/api/'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','X-Request-Id':trace},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000),cache:'no-store'});data=await res.json()}catch{throw Error('连接中断或未收到有效响应 · 编号 '+(res?.headers.get('cf-ray')||trace))}
 if(!res.ok)throw Object.assign(Error((data.error||'暂时无法完成')+' · 编号 '+(data.trace||trace)),{definite:res.status<500&&!!data.error});return data;
}
function viewChange(c){
 const line=b=>b?`${b.qty} 张 / ${money(cost(b))} · ${h(b.date)} ${h(b.purchase_source)} ${h(b.note)}`:'—';
 const value=s=>s?`${s.qty} 张 / ${money(s.cost)}${s.reserved?' 自留':''}`:'—';
 return `<h3>${c.action==='revoke'?'撤销':'更正'} · ${c.changes.length} 条变动</h3><p>${h(c.reason)}</p>${c.changes.map(x=>`<p><b>${h(title(x.before||x.after))}</b><br>${line(x.before)} → ${line(x.after)}</p>`).join('')}${c.stock.filter(x=>value(x.before)!==value(x.after)).map(x=>`<p>在库批次 #${x.id}　${value(x.before)} → ${value(x.after)}</p>`).join('')}${c.orders.map(x=>`<p>订单 #${h(x.before.order)} · 销售 #${x.id}　成本 ${money(x.before.cost)} → ${money(x.after.cost)}，利润 ${money(x.before.profit)} → ${money(x.after.profit)}</p>`).join('')}${c.gifts.map(x=>`<p>赠品 #${x.id}　${money(x.before)} → ${money(x.after)}</p>`).join('')}`;
}
async function list(root,id,active){
 let page=await api('purchases');if(!active())return;if(page.account!==id)throw Error('账号已切换，请刷新');
 root.innerHTML=`<div class="purch"><h1>入库记录</h1><div class="p-filters"><input type="search" aria-label="搜索入库记录" placeholder="系列、CP、来源、备注"><label>从 <input type="date"></label><label>至 <input type="date"></label><button>重置</button></div><p role="status"></p><div class="p-scroll"><table><thead><tr><th>购入日期</th><th>系列</th><th>款数</th><th>数量</th><th>总成本</th><th>备注</th><th>操作</th></tr></thead><tbody></tbody></table></div></div>`;
 const [q,from,to]=root.querySelectorAll('input'),tbody=root.querySelector('tbody'),msg=root.querySelector('[role=status]');
 function render(){let n=0;tbody.innerHTML=page.entries.map(({receipt:r,exact,closed,rows},i)=>{
 const a=rows.length?rows:r.lines,dates=unique(a,'date').map(d=>d||r.date||r.saved_at?.slice(0,10)||''),k=r.request_key;
 if(!dates.some(d=>(!from.value||d>=from.value)&&(!to.value||d<=to.value))||!q.value.trim().toLowerCase().split(/\s+/).every(w=>[k,r.source,...[...a,...r.lines].flatMap(b=>[b.ip,window.roleDisplay?.roleSearch(b.ip),b.series,b.name,b.member,b.batch_id,b.purchase_source,b.batch_name,b.note])].join(' ').toLowerCase().includes(w)))return '';
 n++;return `<tr data-i="${i}"><td>${h(dates.join(' / '))}${!a[0]?.date&&!r.date?'<small>保存日</small>':''}</td><td>${h(unique(a,'series').join('、'))}<small>${sessionStorage.getItem(pendingKey(id,k))?'结果待确认':closed?'已撤销 / 作废':!exact?'仅原始凭证':''}</small></td><td>${closed?0:new Set(a.map(receiptCardKey)).size}</td><td>${closed?0:sum(a,b=>b.qty)}</td><td>${closed?'—':a.some(b=>cost(b)==null)?'含待补':money(sum(a,cost))}</td><td>${h(unique(a,'note').join(' '))}</td><td><button data-act="view">查看</button>${exact&&!closed?'<button data-act="edit">编辑</button><button class="p-danger" data-act="revoke">撤销</button>':''}</td></tr>`}).join('');msg.textContent=`共 ${n} 笔入库`}
 root.querySelector('.p-filters').oninput=render;root.querySelector('.p-filters button').onclick=()=>{q.value=from.value=to.value='';render()};render();
 tbody.onclick=e=>{const b=e.target.closest('[data-act]');if(!b)return;editor(page,page.entries[b.closest('tr').dataset.i],b.dataset.act,null,async()=>{page=await api('purchases');if(page.account!==id)throw Error('账号已变化');if(active()){render();msg.textContent+=' · 采购已更新'}})};
}
async function byBatch(n,id,refresh){const page=await api('purchases');if(page.account!==id)throw Error('账号已切换');const entry=page.entries.find(x=>x.rows.some(b=>b.batch_id===n));if(!entry)return false;editor(page,entry,'edit',n,refresh);return true}
function editor(page,entry,action,focus,refresh){
 const {receipt:r,rows:orig,history,exact}=entry,key=pendingKey(page.account,r.request_key),d=document.createElement('dialog'),$=sel=>d.querySelector(sel),startY=scrollY;
 let pending=JSON.parse(sessionStorage.getItem(key)||'null'),retry=false,busy=false,done=false,assets=[],plan=null;
 if(pending)action=pending.action;
 const view=action==='view',revoke=action==='revoke',rows=orig.map(b=>({...b,price:b.cost_known?num(b.total_cost/b.qty):''}));
 const common=k=>unique(orig,k).length===1?orig[0][k]:'';
 d.className='purch p-dialog';document.body.append(d);
 d.innerHTML=`<header><strong>${view?'入库详情':revoke?'撤销本次入库':'编辑本次入库'}</strong><button data-close aria-label="关闭">×</button></header><main><details ${!exact||entry.closed?'open':''}><summary>原始回执 · ${r.pending?"含待补":money(r.cost)} · ${h(time(r.saved_at))} · ${r.quantity} 张</summary>${r.lines.map(b=>`<p>#${h(b.batch_id)} ${h(b.series)} · ${h(title(b))}　${b.qty} 张 / ${money(cost(b))} ${h(b.date)} ${h(b.purchase_source)} ${h(b.note)}</p>`).join('')}</details>${history.map(c=>`<details><summary>${h(time(c.at))} · ${c.action==='edit'?'更正':'撤销'}记录</summary>${viewChange(c)}</details>`).join('')}
 <section id="p-fields">${view&&orig.length&&!entry.closed?`<p><b>当前总成本　${orig.some(b=>cost(b)==null)?"含待补":money(sum(orig,cost))}</b></p>`:""}${!exact?'<p>早期记录缺少完整批次关联，请到卡面详情逐批更正。</p>':entry.closed?'<p>全部批次已作废，原始凭证已保留。</p>':''}
 ${view||revoke?orig.map(b=>`<p>${h(b.date)} · ${h(b.series)} · ${h(title(b))}　购入 ${b.qty} / 剩 ${b.remaining}　${money(cost(b))} ${h(b.purchase_source)} ${h(b.note)}</p>`).join(''):`<div class="p-filters">${[['date','购入日期'],['purchase_source','来源'],['note','备注']].map(([k,l])=>`<label>${l}<input type="${k==='date'?'date':'text'}" data-meta="${k}" value="${h(common(k))}" placeholder="${unique(orig,k).length>1?'各行不同，留原值':''}"></label>`).join('')}</div>
 <label><span class="term-title">成本方式<em>*</em><button class="tip" type="button" aria-label="成本方式说明" data-tip="手填单价显示两位小数，未修改的单价按原精度计算。均摊时按各卡面购入数量分配本次总成本。留空待补，填 0 表示确认零成本。">ⓘ</button></span><select id="p-mode"><option value="unit">各卡面手填单价</option><option value="total">按购入数量均摊</option></select></label>
 <label id="p-amount" hidden>本次实际总成本（元） <input inputmode="decimal" placeholder="待补" value="${orig.some(b=>!b.cost_known)?'':num(sum(orig,cost))}"></label>
 <small id="p-tip" hidden>均摊将重新分配全部购入成本，含已售和已转出的部分。切回单价保留填写。</small><div id="p-rows"></div><button id="p-add">＋ 补入遗漏卡面</button><div id="p-picker" hidden><input type="search" placeholder="搜索系列、组合、成员"><select aria-label="选择遗漏卡面"></select><button>添加</button></div>`}
 ${view?'':`<label class="p-reason">${revoke?'撤销':'更正'}原因 <em>*</em><input id="p-reason" required maxlength="1000" placeholder="请填写原因"></label>`}</section>
 <section id="p-review" hidden></section></main><footer><strong id="p-sum"></strong><div role="status"></div><div><button data-close>${view?'关闭':'取消'}</button>${view?'':'<button id="p-back" hidden>返回修改</button><button id="p-go" class="p-primary"></button>'}</div></footer>`;
 const fields=$('#p-fields'),review=$('#p-review'),mode=$('#p-mode'),total=$('#p-amount input'),go=$('#p-go'),back=$('#p-back'),msg=$('[role=status]');
 d.oncancel=e=>{if(busy)e.preventDefault()};d.onclose=()=>{d.remove();window.scrollTo(0,startY)};d.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>{if(!busy)d.close()});d.showModal();if(view)return;
 function update(){const divide=mode.value==='total';$('#p-amount').hidden=!divide;
 $('#p-tip').hidden=!divide;
 const count=sum(rows,b=>+b.qty||0);let seen=0,last=0,amount=0,unknown=0;
 rows.forEach((b,i)=>{const el=$(`[data-idx="${i}"]`),q=+b.qty||0;seen+=q;let value;
 if(divide){const curr=count?Math.round(Math.round(+total.value*100)*seen/count):0;value=total.value===''?null:curr-last;last=curr}
 else value=b.touched||!b.batch_id?(b.price===''?null:Math.round(+b.price*100)*q):!b.cost_known?null:Math.round(b.total_cost*q/b.originalQty);
 el.querySelector('[data-price]').hidden=divide;el.querySelector('output').textContent=(divide&&value!=null&&q?'单价 '+money(value/q)+'\n':'')+'小计 '+(Number.isFinite(value)?money(value):'待补');if(Number.isFinite(value))amount+=value;else unknown++});
 $('#p-sum').textContent=`${count} 张 · ${unknown?'已知 '+money(amount)+'，'+unknown+' 行待补':'合计 '+money(amount)}`}
 function draw(){const box=$('#p-rows');box.innerHTML=rows.map((b,i)=>`<div data-idx="${i}" class="p-line ${focus===b.batch_id?'p-focus':''}"><span>${h(title(b))}<small>${h(b.series)} · ${b.batch_id?'原 '+b.originalQty+' 张 / '+money(cost(b)):'新增'}</small></span><label>购入 <em>*</em><input type="number" min="1" max="1000000" required value="${h(b.qty)}"></label><label data-price>单价（元）<input inputmode="decimal" placeholder="待补" value="${h(b.price)}"></label><output></output><button class="p-danger">移除</button></div>`).join('');
 box.querySelectorAll('.p-line').forEach((el,i)=>{const [q,u]=el.querySelectorAll('input');q.oninput=()=>{rows[i].qty=q.value;update()};u.oninput=()=>{rows[i].price=u.value;rows[i].touched=true;update()};el.querySelector('button').onclick=()=>{rows.splice(i,1);draw()}});update()}
 if(!revoke){rows.forEach(b=>b.originalQty=b.qty);mode.onchange=total.oninput=update;draw();$('.p-focus')?.scrollIntoView({block:'center'});
 $('#p-add').onclick=async()=>{try{if(!assets.length)assets=await api('catalog');const picker=$('#p-picker'),q=picker.querySelector('input'),select=picker.querySelector('select');picker.hidden=false;
 const opts=assets.flatMap(a=>{const names=JSON.parse(a.members||'[]');return (names.length?names:['']).map(member=>({member,series:a.series,ip:a.ip,name:a.name,shared_id:a.id}))});q.value=orig[0].series;
 q.oninput=()=>{select.innerHTML=opts.map((b,i)=>{const text=b.series+' · '+title(b);return (text+' '+b.ip+' '+(window.roleDisplay?.roleSearch(b.ip)||'')).toLowerCase().includes(q.value.trim().toLowerCase())?`<option value="${i}">${h(text)}</option>`:''}).join('')};q.oninput();q.focus();picker.querySelector('button').onclick=()=>{if(!select.value)return;rows.push({...opts[+select.value],qty:1,price:''});draw();picker.hidden=true;$('#p-rows .p-line:last-child input').focus()}
 }catch(e){msg.textContent=e.message}}}
 function input(){if(!$('#p-reason').reportValidity())return;
 const body={action,reason:$('#p-reason').value,purchase:r.request_key,revision:page.revision,expected_account_id:page.account,request_key:crypto.randomUUID()};if(revoke)return body;
 for(const el of d.querySelectorAll('[data-meta]'))if(el.value!==common(el.dataset.meta))body[el.dataset.meta]=el.value;
 for(const el of d.querySelectorAll('.p-line input[type=number]'))if(!el.reportValidity())return;
 for(const el of mode.value==='total'?[total]:d.querySelectorAll('[data-price] input')){el.setCustomValidity(el.value&&!/^\d+(\.\d{1,2})?$/.test(el.value)?'金额须为非负数，最多两位小数':'');if(!el.reportValidity())return}
 return {...body,mode:mode.value,total:total.value,rows:rows.map(b=>({...b.batch_id?{batch_id:b.batch_id}:{shared_id:b.shared_id,member:b.member},qty:b.qty,...(b.touched||!b.batch_id?{unit:b.price}:{})}))}}
 function buttons(){fields.inert=busy;go.disabled=back.disabled=busy;back.hidden=!plan||!!pending||done;go.textContent=done?'完成':pending?(retry?'用原请求重试':'核查原请求'):plan?(revoke?'确认撤销':'确认保存'):'预览影响';go.classList.toggle('p-warn',revoke&&!done);d.querySelectorAll('[data-close]').forEach(b=>{b.disabled=busy;b.hidden=done||!!pending&&b.closest('footer')!==null})}
 const restore=()=>{plan=null;review.hidden=true;fields.hidden=false;msg.textContent='';buttons();$('main').scrollTop=pos};let pos=0;back.onclick=restore;
 async function success(c){done=true;pending=null;sessionStorage.removeItem(key);sessionStorage.removeItem(key+':draft');fields.hidden=true;review.hidden=false;review.innerHTML=viewChange(c);msg.textContent=revoke?'采购已撤销，原凭证已保留':'采购更正已保存，相关成本已更新';try{await refresh()}catch{msg.textContent+='。列表刷新失败，请重新打开。'}}
 if(pending){const saved=JSON.parse(sessionStorage.getItem(key+':draft')||'null');if(saved){$('#p-reason').value=saved.reason;if(!revoke){rows.splice(0,rows.length,...saved.rows);d.querySelectorAll('[data-meta]').forEach((el,i)=>el.value=saved.meta[i]);mode.value=saved.mode;total.value=saved.total;draw()}}fields.hidden=true;$('#p-sum').textContent='';msg.textContent='保存结果待确认，请先核查原请求。'}buttons();
 go.onclick=async()=>{if(done)return d.close();if(busy)return;msg.textContent='';busy=true;buttons();
 try{
 if(pending&&!retry){msg.textContent='正在核查原请求…';const s=await api('purchase/status?key='+encodeURIComponent(pending.request_key));if(s.account!==page.account)throw Error('账号已变化');if(s.change)return await success(s.change);plan=pending;retry=true;review.hidden=false;review.innerHTML='<h3>暂未查到记录</h3><p>仅可用原请求安全重试，若数据已变化，将要求重新核对。</p>';msg.textContent='请确认是否重试';back.hidden=true;return}
 if(!plan){fields.inert=false;const body=input();fields.inert=true;if(!body)return;msg.textContent='正在核对采购与关联记录…';const p=await api('purchase/preview',body);if(p.saved)return await success(p.change);plan={...body,token:p.token};pos=$('main').scrollTop;fields.hidden=true;review.hidden=false;review.innerHTML=(revoke?'<b class="p-danger">整笔撤销将扣除本次采购全部有效数量与成本。</b>':'')+viewChange(p.change);$('main').scrollTop=0;msg.textContent='请核对以上变化，尚未保存';return}
 if(!pending)sessionStorage.setItem(key+':draft',JSON.stringify({rows,meta:[...d.querySelectorAll('[data-meta]')].map(el=>el.value),reason:$('#p-reason').value,mode:mode?.value,total:total?.value}));sessionStorage.setItem(key,JSON.stringify(plan));pending=plan;retry=false;msg.textContent='正在保存，请稍候…';const result=await api('purchase/save',pending);if(!result.saved)throw Error('未收到保存确认');await success(result.change)
 }catch(e){if(pending&&!e.definite){msg.textContent='保存结果待确认。'+e.message;return}if(!pending||e.definite){sessionStorage.removeItem(key);sessionStorage.removeItem(key+':draft');pending=null;restore();msg.textContent='未保存 · '+e.message;msg.scrollTop=0}}
 finally{busy=false;buttons()}};
}
window.Purchases={list,byBatch};
})();
