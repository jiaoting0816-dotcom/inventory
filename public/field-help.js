// One explanation at a time, including when the caller is inside a modal.
(()=>{
 let anchor,popup,pinned=false;
 function hide(restore=false){
  const source=anchor;
  popup?.remove();source?.removeAttribute('aria-describedby');
  popup=null;anchor=null;pinned=false;
  if(restore&&source?.isConnected)source.focus({preventScroll:true});
 }
 function show(el,pin){
  if(anchor===el&&pinned){if(pin)hide(true);return}
  hide();anchor=el;pinned=pin;
  popup=document.createElement('div');popup.className='term-pop';popup.id='active-term';
  popup.setAttribute('role',pin?'dialog':'tooltip');
  popup.setAttribute('aria-label',el.getAttribute('aria-label')||'说明');
  el.setAttribute('aria-describedby',popup.id);
  const body=document.createElement('span');body.textContent=el.dataset.tip;popup.append(body);
  if(pin){
   const close=document.createElement('button');close.type='button';close.textContent='×';close.setAttribute('aria-label','关闭说明');
   close.onclick=()=>hide(true);popup.append(close);
  }
  (el.closest('dialog')||document.body).append(popup);
  const r=el.getBoundingClientRect(),h=popup.offsetHeight;
  popup.style.left=Math.max(8,Math.min(innerWidth-popup.offsetWidth-8,r.left-18))+'px';
  popup.style.top=Math.max(8,Math.min(innerHeight-h-8,r.bottom+h+12>innerHeight?r.top-h-6:r.bottom+6))+'px';
  if(pin)popup.querySelector('button').focus({preventScroll:true});
 }
 window.addEventListener('click',e=>{
  const el=e.target.closest('[data-tip]');
  if(el){e.stopImmediatePropagation();e.preventDefault();show(el,true)}
  else if(!popup?.contains(e.target))hide();
 },true);
 window.addEventListener('keydown',e=>{
  if(!popup)return;
  if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();hide(true)}
  if(e.key==='Tab'&&pinned){e.preventDefault();hide(true)}
 },true);
 document.addEventListener('pointerover',e=>{if(!pinned&&e.pointerType==='mouse'&&e.target.matches('[data-tip]'))show(e.target,false)});
 document.addEventListener('pointerout',e=>{if(!pinned&&anchor===e.target)hide()});
 document.addEventListener('scroll',e=>{if(!popup?.contains(e.target))hide()},true);
 document.addEventListener('close',()=>hide(),true);
 window.addEventListener('resize',()=>hide());
})();
