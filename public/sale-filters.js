// Keep the two screens independent, including their dependent classification options.
const saleFilters=(()=>{
 const fields=['search','category','seriesFilter','roleFilter']
 const values={},opened=new Set()
 let last='stock'
 const range=document.createElement('div')
 range.className='sale-range';range.hidden=true
 range.innerHTML='<label>售出日期 <input id="saleFrom" aria-label="开始日期" type="date"></label><span>至</span><input id="saleTo" aria-label="结束日期" type="date"><button type="button">清空筛选</button>'
 $('.toolbar').after(range)
 const search=$('#search'),placeholder=search.placeholder
 function restore(v){
  $('#category').value=v.category||'';filterOptions()
  $('#seriesFilter').value=v.seriesFilter||'';filterOptions()
  $('#roleFilter').value=v.roleFilter||'';search.value=v.search||''
 }
 range.oninput=()=>render()
 range.querySelector('button').onclick=()=>{restore({});$('#saleFrom').value=$('#saleTo').value='';render()}
 function switchView(){
  if(view!==last){
   values[last]=Object.fromEntries(fields.map(k=>[k,$('#'+k).value]))
   last=view;restore(values[view]||{})
  }
  const sales=view==='sales'
  range.hidden=!sales;$('#status').hidden=sales
  search.placeholder=sales?'订单号、系列、CP、成员、版本或备注':placeholder
  search.setAttribute('aria-label',sales?'搜索售出记录':'搜索库存')
 }
 function selected(){
  const query=search.value.trim().toLowerCase().split(/\s+/),from=$('#saleFrom').value,to=$('#saleTo').value
  const items=new Map(db.items.map(i=>[i.id,i])),orders=new Map(db.orders.map(o=>[o.id,o]))
  return db.sales.filter(l=>{
   const i=items.get(l.item_id),o=orders.get(l.order_id)
   if(!i||from&&l.date<from||to&&l.date>to)return false
   if(['category','seriesFilter','roleFilter'].some((k,j)=>$('#'+k).value&&$('#'+k).value!==i[['category','series','ip'][j]]))return false
   if(!query[0])return true
   const id=String(l.order_id||l.id)
   const text=[i.ip,i.series,i.name,...i.search_aliases||[],window.roleDisplay?.roleSearch(i.ip),l.member,orderLineName(l),o?.note,l.note].join(' ').toLowerCase()
   return query.every(term=>term.startsWith('#')?id===term.replace(/^#/,''):text.includes(term)||term===id)
  }).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id)
 }
 $('#list').addEventListener('toggle',e=>{
  const id=e.target.dataset.salesKey
  if(id&&e.target.isConnected)e.target.open?opened.add(id):opened.delete(id)
 },true)
 return {switchView,selected,opened,hasDate:()=>!!($('#saleFrom').value||$('#saleTo').value)}
})()
