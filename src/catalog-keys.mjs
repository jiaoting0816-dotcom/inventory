// Card IDs are site-wide. Printed numbers are local to a collection.
// Compare numeric equivalents only. Never change the original printed value.
export const printed=value=>String(value??'').trim().replace(/^#/,'').replace(/^0+(?=\d)/,'');
export function checkSourceKeys(rows){
 const ids=new Map(),slots=new Map();
 for(const {pool,card,num} of rows){
  const slot=JSON.stringify([pool,printed(num)]);
  slots.set(slot,(slots.get(slot)||0)+1);
  ids.set(card,(ids.get(card)||0)+1);
 }
 return (pool,card,num)=>!!pool&&!!card&&!!printed(num)&&ids.get(card)===1&&slots.get(JSON.stringify([pool,printed(num)]))===1;
}
