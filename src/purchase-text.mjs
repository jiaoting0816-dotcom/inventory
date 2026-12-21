import {giftDirection,faces,priceParts,confirmation} from '../public/intake-selection.mjs';
import {norm,seriesDate} from '../public/pool-center-core.mjs';
import {validateTextDraft} from './text-intake-draft.mjs';

function seriesMatches(a,text){
 const name=norm(a.series),s=norm(text),month=seriesDate(a.series).split('-')[1];
 const aliases=[name,...a.series.match(/[a-z]{4,}/ig)||[],...a.series.match(/[\u4e00-\u9fa5]{2,}/g)||[]];
 if(name.includes('日本'))aliases.push('日闪','日本');
 return (!month||!text.match(/\d{1,2}月/)||+text.match(/(\d{1,2})月/)[1]===+month)&&
 aliases.some(x=>{const k=norm(x);return s.includes(k)||k.length>5&&k.endsWith('s')&&s.includes(k.slice(0,-1))});
}
function candidates(line,directory){
 const s=norm(line);
 const pools=directory.filter(c=>seriesMatches(c.asset,line));
 const scope=pools.length?pools:directory;
 const matches=scope.filter(c=>{
  const first=c.member.split(/[ ·-]/)[0];
  return [first,c.asset.ip,...(c.asset.search_aliases||[])].some(x=>x&&(
    norm(x).length>2?s.includes(norm(x)):line.toLowerCase().split(/[^a-z]+/).includes(norm(x))));
 });
 if(!matches.length)return [];
 const variant=/隐藏|隱藏|secret/i.test(line)?'隐藏':line.match(/(?:^|[^a-z])(SSR|SR|[A-D])(?=\s*\d*张|$)/i)?.[1]?.toUpperCase()||(/普卡/.test(line)?'普卡':'');
 const exact=variant?matches.filter(c=>c.version===variant):matches;
 const group=exact.filter(c=>norm(c.member.split('·')[0])===norm(c.asset.ip)&&s.includes(norm(c.asset.ip)));
 return group.length&&exact.every(c=>c.asset.id===group[0].asset.id)&&!exact.some(c=>c!==group[0]&&s.includes(norm(c.member.split('·')[0])))?group:exact;
}
const clauses=text=>text.split(/[;；\n]+|[，,](?=\s*(?:购买(?!价)|获赠|赠送|收到|购入(?!价)))/).map(s=>s.trim()).filter(Boolean);
export function narrow(text,assets){
 const directory=faces(assets),ids=new Set();
 for(const line of clauses(text)){
  const hits=candidates(line,directory);
  if(!hits.length)return assets;
  hits.forEach(c=>ids.add(c.asset.id));
 }
 return assets.filter(a=>ids.has(a.id));
}
const outbound=text=>clauses(String(text)).some(s=>giftDirection(s)==='out');
const priceConflict=clause=>(clause.match(/购买价|购入价|单价|每张|价格/g)||[]).length>1||/另付|另加|运费|邮费|手续费|税费|服务费|包邮|含邮|补差/.test(clause);
// Conservative offline path for one named card per clause and explicit lists of prices.
export function structuredPurchase(text,assets){
 if(outbound(text))return {intent:'correction',lines:[],cost_groups:[],issues:['原文涉及送出或售出，不能作为获赠入库']};
 if(!text?.trim()||text.length>12000||/更正|盘点|自留|估算|补成本|卖出|售出|送出|支出|合计|总价|退回/.test(text))return null;
 const directory=faces(assets),lines=[];
 for(const evidence of clauses(text)){
  const gift=giftDirection(evidence);
  const amounts=evidence.match(/(?:购买价|购入价|单价|每张|价格)\s*[：:]?\s*[¥￥]?([0-9]+(?:\.\d{1,2})?(?:\s*[和、,，+]\s*[¥￥]?\d+(?:\.\d{1,2})?)*)\s*元?$/);
  if(priceConflict(evidence)){
   const matched=candidates(evidence.split(/购买价|购入价|单价|每张|价格|另付|运费|邮费/)[0],directory);
   const c=matched.length===1?matched[0]:null;
   lines.push({shared_id:c?.asset.id||'',variant_id:c?.id||'',label:c?.title||'待核对',qty:Number(evidence.match(/(\d+)\s*张/)?.[1])||null,keep:0,
    evidence,cost_mode:'total',total_cents:null,needs_amount:true,question:'存在多笔报价或附加费用，请对照原文，填写本行实际采购成本后再确认'});
   continue;
  }
  if(gift&&amounts||!gift&&(!amounts||!/^购[买入]/.test(evidence)))return null;
  const label=amounts?evidence.slice(0,amounts.index):evidence;
  const hits=candidates(label,directory);
  if(hits.length!==1||!seriesMatches(hits[0].asset,label))return null;
  const c=hits[0],prices=amounts?.[1].match(/\d+(?:\.\d+)?/g)||[];
  const quantities=[...label.matchAll(/(\d+)\s*张/g)];
  if(quantities.length>1||gift&&!quantities.length)return null;
  const qty=quantities.length?Number(quantities[0][1]):prices.length;
  const unit=prices.length===1&&/(单价|每张)/.test(evidence);
  const question=gift?(gift==='ask'?'请明确赠送方向，仅收到的赠品可以入库':'请确认收到赠品，按零成本入库'):!quantities.length?
    (prices.length===2?'两笔价格是否各对应 1 张'+(norm(c.member.split('·')[0])===norm(c.asset.ip)?'团体':'')+c.version+'？':'请确认数量，每笔价格按一张计算'):
    !unit&&qty!==prices.length?'价格笔数和数量不一致，请核对后修改':'请核对数量与采购价';
  lines.push({shared_id:c.asset.id,variant_id:c.id,label:c.title,qty,keep:0,total_cents:gift?0:null,
    ...(gift?{cost_mode:'total'}:unit?{cost_mode:'unit',unit_cost:prices[0]}:{cost_mode:'prices',prices:prices.join(' + ')}),
    evidence,question});
 }
 return lines.length?{intent:'purchase',lines,cost_groups:[],issues:[]}:null;
}

export function reviewedPurchase(draft,assets,text){
 if(typeof text!=='string'||!text.trim()||text.length>12000||!Array.isArray(draft?.lines)||draft.lines.length>200)throw Error('请核对原文和清单');
 if(outbound(text))return {issues:[{reason:'原文涉及送出或售出，请分开处理，不能作为获赠入库'}]};
 const lines=[],map=[],issues=[];
 for(const [i,l] of draft.lines.entries()){
  map.push([]);
  if(l.removed)continue;
  if(!l.checked||l.checked!==confirmation(l)){issues.push({index:i,reason:'此项尚未确认，或内容已修改'});continue}
  if(!Number.isInteger(l.keep)||l.keep<0||l.keep>l.qty)issues.push({index:i,reason:'请核对自留数量'});
  const add=x=>{map[i].push(lines.length);lines.push(x)};
  try{
   if(giftDirection(l.evidence)==='ask'&&l.direction!=='received')throw Error('请确认赠送方向，送出的卡不能入库');
   const prices=priceParts(l);
   if((l.needs_amount||priceConflict(l.evidence||''))&&!prices&&!(l.cost_mode==='unit'?l.unit_cost:l.total_amount))throw Error('请核对多笔金额的归属并填写本行实际成本');
   if(!prices)add(l.cost_mode==='unit'?{...l,unit_cost:l.unit_cost??''}:l);
   else prices.forEach((cost,j)=>add({...l,qty:1,keep:j>=prices.length-l.keep?1:0,cost_mode:'total',total_cents:cost,total_amount:undefined}));
  }catch(e){issues.push({index:i,reason:e.message})}
 }
 if(issues.length)return {issues};
 if(lines.length>200)throw Error('逐笔明细超过 200 行，请分批核对');
 const cost_groups=(draft.cost_groups||[]).map(g=>{
  if(!Array.isArray(g.indices)||g.indices.some(n=>!map[n]?.length))throw Error('分摊范围发生变化，请取消分摊后重新核对');
  return {...g,indices:g.indices.flatMap(n=>map[n])};
 });
 const r=validateTextDraft({...draft,lines,cost_groups},assets,text);
 for(const issue of r.issues)if(Number.isInteger(issue.index))issue.index=map.findIndex(ids=>ids.includes(issue.index));
 return r;
}
