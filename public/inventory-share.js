import {displayRole, displayMember, roleRank, roleSearch} from './role-display.mjs';

const root=document.querySelector('#shareMain');
const picture=document.querySelector('#sharePicture');
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const owner=new URLSearchParams(location.search).get('by');
const button=(selector,fn)=>root.querySelector(selector).onclick=fn;
let model,selected;
async function api(action,body){
 const response=await fetch('/api/inventory-share/'+action,{cache:'no-store',
  ...(body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...body,expected_account_id:model?.owner_id})}:{})});
 if(response.status===401)throw Error('请先登录对应账号，再打开分享页。');
 if(response.status===404)throw Error('此分享不可用，可能已暂停或收回权限。');
 const result=await response.json();
 if(!response.ok)throw Error(result.error||'暂时无法读取，请重试。');
 return result;
}
function status(message){root.querySelector('#shareStatus').textContent=message}
async function action(event,fn){
 const el=event.currentTarget;el.disabled=true;
 try{await fn()}catch(e){status(e.message)}
 finally{el.disabled=false}
}
async function manage(){
 const [mine,incoming]=await Promise.all([api('manage'),api('incoming')]);
 model=mine;selected=null;
 root.innerHTML=`<h1>分享库存</h1><p>朋友登录获授权的账号后可查看你的可售卡面和数量。</p>
 <section class="panel"><h2>我分享的库存</h2>
 <button id="pause">${mine.paused?'恢复全部分享':'暂停全部分享'}</button>
 <p>${mine.paused?'已暂停':'分享开启'}</p>
 <label>查找朋友（完整用户名）<input id="friend" type="search" autocomplete="off"></label>
 <button id="find">查找账号</button><div id="found"></div>
 <label>搜索授权记录<input id="grantSearch" type="search"></label><div id="grantList"></div>
 <section id="grantEditor" hidden></section>
 <p id="shareStatus" role="status"></p></section>
 <section class="panel"><h2>朋友分享给我的库存</h2>
 ${incoming.owners.map(o=>`<p><a href="/inventory-share?by=${encodeURIComponent(o.id)}">${esc(o.name)} · @${esc(o.username)}</a></p>`).join('')||'<p>暂无授权。</p>'}</section>`;
 function list(){
  const q=root.querySelector('#grantSearch').value.trim().toLowerCase();
  const rows=model.grants.filter(g=>String(g.name+' '+g.username).toLowerCase().includes(q));
  root.querySelector('#grantList').innerHTML=rows.map((x,i)=>`<div class="share-grant">
   <span>${esc(x.name)} · @${esc(x.username)}<small>${x.scope==='all'?'全部卡池':x.pools.length+' 个指定卡池'}</small></span>
   <button data-edit="${i}">编辑范围</button><button data-remove="${i}">移除</button></div>`).join('')||'<p>暂无匹配记录。</p>';
  root.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>edit(rows[+b.dataset.edit]));
  root.querySelectorAll('[data-remove]').forEach(b=>b.onclick=e=>action(e,async()=>{
   const g=rows[+b.dataset.remove];
   if(!confirm('移除 @'+g.username+' 的查看权限？'))return;
   await api('remove',{viewer_id:g.id});await manage();status('已移除查看权限。');
  }));
 }
 root.querySelector('#grantSearch').oninput=list;list();
 button('#pause',e=>action(e,async()=>{await api('pause',{paused:!model.paused});await manage();status(mine.paused?'已恢复分享。':'已暂停全部分享。')}));
 button('#find',e=>action(e,async()=>{
  const result=await api('search?username='+encodeURIComponent(root.querySelector('#friend').value.trim()));
  const user=result.users[0],node=root.querySelector('#found');
  node.innerHTML=user?`<button id="chooseFriend">${esc(user.name)} · @${esc(user.username)}</button>`:'未找到该用户名。';
  if(user)button('#chooseFriend',()=>edit(model.grants.find(x=>x.id===user.id)||user));
 }));
}
function edit(user){
 selected=user;
 const node=root.querySelector('#grantEditor');node.hidden=false;
 node.innerHTML=`<h3>授权给 ${esc(user.name)} · @${esc(user.username)}</h3>
 <label>范围<select id="shareScope"><option value="selected">指定卡池</option><option value="all">全部卡池，含以后新增卡池</option></select></label>
 <fieldset id="sharePools"><legend>请选择卡池</legend>
 <label>筛选卡池<input id="grantPoolSearch" type="search"></label><div class="share-pool-list">
 ${model.pools.map((p,i)=>`<label class="share-pool-check"><input type="checkbox" value="${i}" ${user.pools?.includes(p.id)?'checked':''}>${esc(p.series)}</label>`).join('')}
 </div></fieldset><button class="primary" id="grantSave">保存查看权限</button><button id="grantCancel">取消</button>`;
 const scope=node.querySelector('#shareScope');scope.value=user.scope||'selected';
 scope.onchange=()=>node.querySelector('#sharePools').hidden=scope.value==='all';scope.onchange();
 node.querySelector('#grantPoolSearch').oninput=e=>node.querySelectorAll('.share-pool-check').forEach(x=>{x.hidden=!x.textContent.toLowerCase().includes(e.target.value.toLowerCase())});
 button('#grantSave',e=>action(e,async()=>{
  const viewer=selected;
  await api('grant',{viewer_id:viewer.id,scope:scope.value,pools:[...node.querySelectorAll('input:checked')].map(x=>model.pools[+x.value].id)});
  await manage();status('已保存查看权限。朋友可从自己的分享库存页打开。');
 }));
 button('#grantCancel',()=>node.hidden=true);
 node.scrollIntoView({block:'nearest'});
}
async function view(){
 const result=await api('view/'+encodeURIComponent(owner));
 root.innerHTML=`<h1>${esc(result.name)} 的可售库存</h1>
 <div class="share-filters"><label>卡池<select id="viewPool"><option value="">全部卡池</option>
 ${result.pools.map((p,i)=>`<option value="${i}">${esc(p.series)}</option>`).join('')}</select></label>
 <label>搜索卡池、组合或成员<input id="viewSearch" type="search"></label>
 <button id="reloadShare">刷新数量</button></div><div id="sharedCards"></div>`;
 function render(){
  const pool=root.querySelector('#viewPool').value;
  const query=root.querySelector('#viewSearch').value.trim().toLowerCase();
  root.querySelector('#sharedCards').innerHTML=result.pools.map((p,n)=>{
   if(pool!==''&&+pool!==n)return '';
   const cards=p.cards.filter(c=>[p.series,c.group,c.name,...(c.aliases||[]),displayRole(c.group),roleSearch(c.group)].join(' ').toLowerCase().includes(query))
    .sort((a,b)=>roleRank(a.group)-roleRank(b.group));
   if(!cards.length)return '';
   return `<section class="panel"><h2>${esc(p.series)}</h2><div class="share-card-grid">
    ${cards.map(c=>`<article>${c.image?`<button data-picture="${esc(c.image)}" aria-label="查看 ${esc(c.name)} 大图"><img src="${esc(c.image)}" loading="lazy" alt=""></button>`:'<span class="share-missing">暂无卡图</span>'}
    <div><small>${esc(displayRole(c.group))}</small><b>${esc(displayMember(c.name))}</b><span>可售 ${c.qty} 张</span></div></article>`).join('')}</div></section>`;
  }).join('')||'<p>此范围内暂无可售卡面。</p>';
  root.querySelectorAll('[data-picture] img').forEach(img=>img.onerror=()=>{
   const empty=document.createElement('span');empty.className='share-missing';empty.textContent='暂无卡图';img.closest('button').replaceWith(empty);
  });
  root.querySelectorAll('[data-picture]').forEach(b=>b.onclick=()=>{
   const img=picture.querySelector('img');img.src=b.dataset.picture;img.alt=b.getAttribute('aria-label');picture.showModal();
  });
 }
 root.querySelector('#viewPool').onchange=render;root.querySelector('#viewSearch').oninput=render;render();
 button('#reloadShare',()=>start());
}
picture.querySelector('button').onclick=()=>picture.close();
async function start(){try{await (owner?view():manage())}catch(e){root.innerHTML=`<h1>分享库存</h1><p role="alert">${esc(e.message)}</p><a href="/login">前往登录</a> · <a href="/inventory-share">返回分享库存</a>`}}
start();
