// Navigation is not a purchase draft. Never discard pending request receipts here.
export function landing(store,search=''){
 const params=new URLSearchParams(search),requested=params.get('private');
 if(requested)return {id:'private:'+requested};
 if(params.get('public'))return {assetId:params.get('public')};
 store.current=null;
 if(params.get('return')!=='1'){store.tab='public';store.filters={};store.filtersByTab={};store.homeScroll=0;}
 return {id:null};
}
export function draftState(d){
 if(d?.pending)return '保存结果待确认';
 if(!d)return '';
 const filled=o=>Object.values(o||{}).some(v=>v!==''&&v!==undefined&&v!==null);
 return filled(d.quantities)||filled(d.costs)||filled(d.names)||d.totalCost||d.note||d.date?'有入库草稿':'';
}
