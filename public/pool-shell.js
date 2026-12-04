// One header position and navigation treatment across card-pool workflows.
export function pageHeader(title,back='/pools?return=1',label='← 卡池中心',onBack){
 const link=document.querySelector('#pageBack'),name=document.querySelector('#pageName');
 if(!link||!name)return;
 name.textContent=title;link.textContent=label;link.href=back;
 link.onclick=onBack?e=>{if(e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();onBack()}}:null;
}
document.addEventListener('keydown',e=>{if(e.key==='Escape')for(const menu of document.querySelectorAll('.action-menu[open]')){menu.open=false;menu.querySelector('summary').focus()}});
document.addEventListener('click',e=>{for(const menu of document.querySelectorAll('.action-menu[open]'))if(!menu.contains(e.target))menu.open=false});
