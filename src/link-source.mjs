import {confirmed} from '../public/link-review-core.mjs';
// Read-only adapter for the public fan-run archive. Never executes source HTML/scripts.
export const SOURCE='https://cards.shiishopping.com';
export const DATA='https://gmmtv-api.hern-napha.workers.dev';
export function collectionURL(value){let u;try{u=new URL(value)}catch{throw Error('请输入完整卡池链接')}
 if(u.origin!==SOURCE||u.pathname!=='/'||u.username||u.password||u.search)throw Error('目前仅支持 cards.shiishopping.com 的系列链接');
 const match=u.hash.match(/^#collection\/([a-zA-Z0-9-]{8,80})$/);if(!match)throw Error('请使用 #collection/ 后带系列编号的链接');return {id:match[1],url:SOURCE+'/#collection/'+match[1]};}
export function imageURL(value){if(!value)return '';let u;try{u=new URL(value)}catch{throw Error('图片地址无效')}
 if(u.protocol!=='https:'||u.username||u.password||u.port||!['img.cards.shiishopping.com'].includes(u.hostname)||u.search||u.hash)throw Error('图片来源尚未支持，保留缺图待确认');return u.href;}
export async function readPublicJSON(part,fetcher=fetch){if(!['meta','cards','card-images'].includes(part))throw Error('未知读取阶段');
 const r=await fetcher(DATA+'/'+part,{redirect:'manual',signal:AbortSignal.timeout(60000),headers:{Accept:'application/json'},cf:{cacheTtl:300,cacheEverything:true}});
 if(!r.ok)throw Error('来源 '+part+' 返回 HTTP '+r.status+'；已获取草稿保留，请稍后重试');
 if(!r.headers.get('content-type')?.includes('application/json'))throw Error('来源未返回JSON，请稍后重试');
 const reader=r.body.getReader();let size=0,chunks=[];for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>16000000){await reader.cancel();throw Error('来源清单过大，读取已停止')}chunks.push(value)}
 const bytes=new Uint8Array(size);let offset=0;for(const c of chunks){bytes.set(c,offset);offset+=c.length}let data;try{data=JSON.parse(new TextDecoder().decode(bytes))}catch{throw Error('来源响应不完整，未标记完成；请重试')}
 if(part==='meta'?!Array.isArray(data.collections)||!Array.isArray(data.artists):!Array.isArray(data))throw Error('来源结构已变化，请等待适配更新');return data;
}
const norm=v=>String(v||'').toLowerCase().replace(/[^a-z0-9]/g,'');
// Ambiguous nicknames deliberately stay unresolved; grouping must never follow image position.
export function matchArtist(artist,assets){const nick=String(artist.name||'').split(/\s+/)[0],matches=new Map();
 for(const a of assets){let names;try{names=JSON.parse(a.members||'[]')}catch{continue}for(const label of names){const member=label.split(/[·•]/)[0].replace(/[-_ ]+(隐藏|普卡|普通|secret|sr|a|b)$/i,'').trim();if(norm(member)!==norm(nick))continue;const key=norm(a.ip);matches.set(key,{group:a.ip,member})}}
 const candidates=[...matches.values()];return candidates.length===1?{...candidates[0],candidates,evidence:'源艺人姓名与现有目录唯一匹配'}:{group:artist.name||nick,member:nick||artist.name,candidates,evidence:'保留源艺人身份；组合归属待确认',pending:true};
}
export function parseCards(collection,rows,artists,assets=[]){if(!Array.isArray(rows)||!Array.isArray(artists))throw Error('来源卡片资料无效');const selected=rows.filter(c=>c.collection_id===collection.id),seen=new Set(),byArtist=new Map(artists.map(a=>[a.id,a]));if(!selected.length||selected.length>500)throw Error('该系列为空或超过500款，请核对来源');
 const counts=new Map();
 for(const c of selected)if(c.artist_ids?.length===1){const id=c.artist_ids[0];counts.set(id,(counts.get(id)||0)+1)}
 return selected.map(c=>{if(typeof c.id!=='string'||seen.has(c.id))throw Error('来源卡面编号缺失或重复');seen.add(c.id);const people=(c.artist_ids||[]).map(id=>byArtist.get(id)).filter(Boolean);let match=people.length===1?matchArtist(people[0],assets):{group:people.map(a=>a.name).join(' / '),member:people.map(a=>a.name).join(' / '),pending:true,candidates:[],evidence:'多人卡面或来源艺人缺失，请确认'};
 const rarity=String(c.rarity||'').toLowerCase(),suffix=String(c.name||'').match(/\s[-–]\s*(.+)$/)?.[1]||'',secret=c.secret_card||rarity==='secret'||/^secret$/i.test(suffix),single=people.length===1&&c.artist_ids?.length===1&&counts.get(c.artist_ids[0])===1&&/^(normal|regular|ordinary|common|n)?$/i.test(c.rarity||''),version=secret?'隐藏':suffix||(['sr','ssr'].includes(rarity)?rarity.toUpperCase():single&&!match.pending?'普卡':'');
 return {source_id:c.id,source_number:String(c.coll_num||''),source_name:String(c.name||''),artist_ids:c.artist_ids||[],artist_names:people.map(a=>a.name),group:match.group,member:match.member,version,suggest_regular:single&&!secret&&!suffix,candidates:match.candidates,evidence:match.evidence,pending:!!match.pending||!version||people.length!==(c.artist_ids||[]).length,image:'',source_image:'',image_status:'pending',confirmed:false};
 }).sort((a,b)=>a.source_number.localeCompare(b.source_number,undefined,{numeric:true})||a.source_id.localeCompare(b.source_id));}
export function mergeSource(previous,incoming){const old=new Map((previous||[]).map(c=>[c.source_id,c])),changes=[];const cards=incoming.map(c=>{const p=old.get(c.source_id);old.delete(c.source_id);if(!p){changes.push({id:c.source_id,kind:'新增',name:c.source_name});return c}const changed=['source_name','source_number','source_image'].filter(k=>p[k]!==c[k]);if(changed.length)changes.push({id:c.source_id,kind:'来源资料变化',fields:changed,name:c.source_name});return {...c,...p,latest_source:c,missing_from_source:false}});for(const p of old.values()){cards.push({...p,missing_from_source:true});changes.push({id:p.source_id,kind:'源站暂缺，保留旧卡面',name:p.source_name})}return {cards,changes};}
export function importCounts(d){const cards=d.cards||[];return {acquired:cards.filter(c=>!c.missing_from_source).length,retained:cards.length,images:cards.filter(c=>c.image).length,missing:cards.filter(c=>!c.image).length,pending:cards.filter(c=>!confirmed(c)).length};}
