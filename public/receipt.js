function receiptCardKey(x){
 return JSON.stringify([x.shared_id||x.item_id||x.batch_id,x.variant_id||x.member||''])
}
;(()=>{
const roles=import('/role-display.mjs').then(m=>window.roleDisplay||=m).catch(()=>({displayRole:String,displayMember:s=>s}))
window.presentReceipt=async(r,again)=>{
 const {displayRole,displayMember}=await roles
 const e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
 const price=x=>'¥'+(x/100).toFixed(2),d=document.createElement('dialog')
 d.className='rvreceipt'
 const lines=r.lines.filter(x=>typeof x==='object'),series=[...new Set(lines.map(x=>x.series))],pending=new Set(lines.filter(x=>!x.cost_known).map(receiptCardKey)).size
 d.innerHTML=`<div class="receipt-banner"><div class="receipt-mark"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg></div><div><h2>入库成功</h2><div>已添加至我的库存</div></div><button aria-label="关闭">✕</button></div>
 <div class="rvstats"><div>入库款数<b>${new Set(lines.map(receiptCardKey)).size} 款</b></div><div>入库数量<b>${r.quantity} 张</b></div><div>${pending?'已记录成本':'总成本'}<b>${pending===lines.length?'待补':price(r.cost)}</b></div></div>
 ${pending?'<p class="rvpending">其中 '+pending+' 项成本待补</p>':''}
 <div class="rvscroll">${series.map(name=>`<h3>${e(name)}</h3><table><thead><tr><th>组合 / 卡面</th><th>数量</th><th>单价</th><th>成本</th></tr></thead><tbody>${lines.filter(x=>x.series===name).map(x=>`<tr><td><a href="/inventory?item=${encodeURIComponent(x.item_id)}">${e(displayRole(x.ip))}<span>${e(displayMember(x.member)||'普卡')}</span></a></td><td>${x.qty}</td><td>${x.cost_known?price(x.total_cost/x.qty):'待补'}</td><td>${x.cost_known?price(x.total_cost):'待补'}</td></tr>`).join('')}</tbody></table>`).join('')}</div>
 <div class="rvfoot"><button>继续录入</button><a class="primary" href="/inventory">返回库存</a></div>`
 document.body.append(d);d.showModal();d.querySelector('.receipt-banner button').onclick=()=>d.close()
 d.querySelector('.rvfoot button').onclick=()=>{d.close();again()}
 d.onclick=ev=>{if(ev.target!==d)return;const r=d.getBoundingClientRect();if(ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom)d.close()}
 d.onclose=()=>d.remove()
}
})();
