// Retain original elements and handlers, including import and account actions.
(()=>{
 const area=document.querySelector('.actions'),remaining=new Set(area.querySelectorAll('button'))
 const take=label=>[...remaining].find(b=>b.textContent.includes(label))
 const action=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;return b}
 const menus=[]
 function hide(){for(const [b,p] of menus){p.hidden=true;b.setAttribute('aria-expanded','false')}}
 function menu(title,buttons,primary=false){
  const box=document.createElement('div'),panel=document.createElement('div')
  box.className='stock-dock';panel.className='stock-panel';panel.hidden=true
  const trigger=action(title+' ▾',()=>{const reveal=panel.hidden;hide();panel.hidden=!reveal;trigger.setAttribute('aria-expanded',String(reveal))})
  if(primary)trigger.className='primary'
  trigger.setAttribute('aria-expanded','false')
  for(const b of buttons.filter(Boolean)){b.classList.remove('primary');panel.append(b);remaining.delete(b)}
  panel.onclick=hide;box.append(trigger,panel);area.append(box);menus.push([trigger,panel])
 }
 const pool=take('快速入库')
 pool.textContent='卡池入库';pool.onclick=()=>location.assign('/pools')
 area.append(action('显示设置',()=>panels.settings()))
 menu('＋ 入库',[pool,action('快速手动入库',()=>openIntake(null,true)),action('文字录入',()=>location.assign('/text-intake')),take('批量入库'),take('卡图包')],true)
 menu('库存管理',[...new Set([take('批量登记'),take('补录成本'),take('补销售'),take('分类管理'),take('二级分类排序'),...remaining])])
 document.querySelector('#shareInventory').onclick=()=>location.assign('/inventory-share')
 document.addEventListener('click',e=>{if(!e.target.closest('.stock-dock'))hide()})
 document.addEventListener('keydown',e=>{if(e.key==='Escape')hide()})
})()
