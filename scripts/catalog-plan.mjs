// Offline planner. Input is a public directory projection, never a user export.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {publicAsset} from '../src/library.mjs';
import {roleIdentity} from '../src/pool-identity.mjs';
import {imageURL} from '../src/link-source.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
const parse=(s,d)=>typeof s==='string'?JSON.parse(s):s??d;
import {checkSourceKeys,printed as number} from '../src/catalog-keys.mjs';
const clean=s=>s.replace(/^單人 · /,'').replace(/^角色 · /,'').replaceAll('隱藏','隐藏');
const key=(...xs)=>JSON.stringify(xs);
export function scope(path){
 return JSON.parse(execFileSync('python3',['-B',new URL('./frozen-scope.py',import.meta.url).pathname,path],{maxBuffer:32000000}));
}
export function reference({pools,rows}){
 const sources=Object.fromEntries(pools.map(p=>[p.来源池ID,[p.来源池名,p.收藏分类,p.来源日期,p.图鉴类型,p.系列号]]));
 const lookups=Object.fromEntries(rows.filter(r=>r.处置.startsWith('跳过')).map(r=>[r.旧版本参考ID,[r.来源池ID,r.原卡号,r.来源卡面ID]]));
 return {sources,lookups,quarantined:rows.filter(r=>r.处置==='隔离').map(r=>r.来源卡面ID)};
}
function identityOf(a){return key(a.category,a.series,a.ip,a.pool_id,a.cp_id,a.variants)}
export function lockBaseline(frozen,bytes){
 if(hash(bytes)!=='c8e52fce9a8f3a8ead3990bfae1eef59efdeeb181998684aa113288254b461b3')throw Error('基线目录快照发生变化');
 const rows=JSON.parse(bytes)[0].results.map(x=>({
  id:x.id,active:1,payload:JSON.stringify({...x,identity:JSON.parse(x.identity_info||'null'),member_images:'{}'})
 }));
 frozen.identities=new Map(rows.map(r=>[r.id,identityOf(publicAsset(r))]));
 return rows;
}
function index(directory){
 const ids=new Set(),variants=new Map(),sources=new Map(),slots=new Map(),roles=new Map(),members=new Map();
 const add=(map,id,x)=>{if(!map.has(id))map.set(id,[]);map.get(id).push(x)};
 function link(pool,card,num,variant){
  if(!pool||!card)return;
  if(!sources.get(card)?.some(x=>x.pool===pool&&x.variant===variant))add(sources,card,{pool,variant,num:number(num)});
  if(num)add(slots,key(pool,number(num)),card);
 }
 for(const row of directory){
  const p=parse(row.payload,{}),asset=publicAsset(row);ids.add(row.id);
  if(p.private_pool_id||p.scope==='private')throw Error('只接受公共目录');
  const role=key(p.category,p.series,roleIdentity(p.ip));
  add(roles,role,asset);
  for(const v of asset.variants){
   add(variants,v.id,asset);
   add(members,key(role,roleIdentity(v.name)),v.id);
  }
  for(const [v,c] of Object.entries(parse(p.source_cards,{})))link(c.collection_id,c.card_id,c.number,v);
  const pool=p.source?.id||p.pool_source;
  for(const c of parse(p.cards,[]))if(c.source_id)link(pool,c.source_id,c.source_number,'source-shii-'+pool+'-'+c.id);
 }
 return {ids,variants,sources,slots,roles,members};
}
export function plan(scope,directory){
 const verified=new Map(scope.rows.filter(r=>r.处置.startsWith('跳过')).map(r=>[r.旧版本参考ID,r.旧目录参考ID]));
 const unique=checkSourceKeys(scope.rows.map(r=>({pool:r.来源池ID,card:r.来源卡面ID,num:r.原卡号})));
 const db=index(directory), groups=new Map(), audit=[],seen=new Set(),reserved=new Set();
 for(const r of scope.rows){
  const pool=r.来源池ID,card=r.来源卡面ID;
  if(!db.sources.get(card)?.some(x=>x.pool===pool))continue;
  const k=key(pool,number(r.原卡号));
  db.slots.set(k,[...(db.slots.get(k)||[]),card]);
 }
 for(const r of scope.rows){
  const pool=r.来源池ID,card=r.来源卡面ID,num=r.原卡号,series=r.系列名称,ip=clean(r.候选归属);
  const v='shii:'+pool+':'+card;
  const role=key('小卡',series,roleIdentity(ip));
  const line={series:r.系列号,pool,card,num,action:r.处置,image:r.图片处理};
  audit.push(line);
  const conflict=why=>{line.action='冲突';line.reason=why};
  if(r.处置==='隔离')continue;
  if(!unique(pool,card,num)){conflict('输入来源编号重复或缺失');continue}
  const refs=db.sources.get(card)||[],slot=db.slots.get(key(pool,number(num)))||[];
  if(refs.length>1||refs.some(x=>x.pool!==pool||x.num&&x.num!==number(num))||slot.some(id=>id!==card)){
   conflict('来源换池、换号或重复');continue;
  }
  if(r.处置!=='候选'){
   const target=r.旧版本参考ID,found=db.variants.get(target)||[];
   if(found.length!==1||scope.identities&&scope.identities.get(found[0].id)!==identityOf(found[0])||found[0].id!==r.旧目录参考ID||!found[0].active||reserved.has(target)
      ||refs.some(x=>x.variant!==target)||r.处置==='跳过已有来源'&&!refs.length)conflict('旧引用需核查');
   reserved.add(target);continue;
  }
  const id=hash('shii:group:'+key(r.系列号,r.候选归属));
  const member=clean(r.候选成员或合照)+' · '+clean(r.版本);
  const collision=key(role,roleIdentity(member));
  if(refs.length){
   const target=db.variants.get(refs[0].variant)||[];
   if(target.length!==1||!target[0].active||reserved.has(refs[0].variant))conflict('重复或孤立来源');
   else {line.action='已存在';line.variant=refs[0].variant;reserved.add(line.variant)}
   continue;
  }
  if(!ip||!r.候选成员或合照||!r.版本||db.ids.has(id)||db.variants.has(v)||db.members.has(collision)||seen.has(collision)){
   conflict('目录编号或同归属成员版本冲突');continue;
  }
  seen.add(collision);
  const historical=db.roles.get(role)||[];
  if(historical.some(a=>scope.identities&&scope.identities.get(a.id)!==identityOf(a)||a.variants.some(v=>verified.get(v.id)!==a.id))){
   conflict('同池同组合存在未对照的人工版本，简称或全名需核查');continue;
  }
  if(historical.length>1||historical.some(a=>!a.active)){conflict('历史归属不唯一');continue}
  if(!groups.has(id)){
   const identity={pool_id:historical[0]?.pool_id||'shii-'+hash('series:'+r.系列号),cp_id:historical[0]?.cp_id||'cp-'+roleIdentity(ip),variants:{}};
   groups.set(id,{category:'小卡',series,ip,identity,image:'',members:[],member_images:{},source_cards:{},catalog_release:'1221-v1'});
  }
  const g=groups.get(id);
  g.members.push(member);g.identity.variants[member]=v;
  g.source_cards[v]={collection_id:pool,card_id:card,number:num,url:'https://cards.shiishopping.com/#collection/'+pool,
    version:r.版本,role:r.角色,rarity:r.原稀有度,secret:r.原隐藏标记==='true',edition:r.套卡款别,original:r.图鉴名称};
  if(r.图片处理==='待验证图片')g.member_images[member]=imageURL(r.复查图片地址);
  line.variant=v;line.group=id;
 }
 const additions=Array.from(groups,([id,g])=>({id,active:1,payload:JSON.stringify({...g,members:JSON.stringify(g.members),member_images:JSON.stringify(g.member_images)})}));
 const counts={};for(const r of audit)counts[r.action]=(counts[r.action]||0)+1;
 return {audit,counts,additions};
}
export function apply(db,scope,{interruptAfter=Infinity}={}){
 db.exec('BEGIN IMMEDIATE');
 try{
  const result=plan(scope,db.prepare('SELECT * FROM shared_assets').all());
  if(result.counts.冲突)throw Error('发现冲突，停止追加');
  const insert=db.prepare('INSERT INTO shared_assets (id,payload,active,created_at) VALUES (?,?,1,?)');
  let count=0;
  for(const row of result.additions){
   insert.run(row.id,row.payload,Date.now());
   if(++count===interruptAfter)throw Error('演练中断');
  }
  db.exec('COMMIT');return result;
 }catch(e){db.exec('ROLLBACK');throw e}
}

// Rehearsal only. Require the exact pre-append business fingerprint. A later
// inventory, draft, media, setting or catalog edit makes rollback fail closed.
export function fingerprint(db){
 const result={};
 for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all()){
  if(!/^[a-zA-Z0-9_]+$/.test(name))throw Error('未知表名');
  const rows=db.prepare('SELECT * FROM "' +name+ '" ORDER BY rowid').all();
  result[name]={count:rows.length,sha256:hash(JSON.stringify(rows))};
 }
 return result;
}
export function rollbackSimulation(db,rows,before){
 if(db.prepare('PRAGMA database_list').all().some(x=>x.file))throw Error('仅限隔离内存演练');
 db.exec('BEGIN IMMEDIATE');
 try{
  const now=fingerprint(db);
  for(const name of Object.keys(now))if(name!=='shared_assets'&&now[name].sha256!==before[name]?.sha256)throw Error('存在后续引用或业务变更，保留目录');
  const remove=db.prepare('DELETE FROM shared_assets WHERE id=? AND payload=? AND active=1');
  for(const row of rows){
   if(JSON.parse(row.payload).catalog_release!=='1221-v1'||remove.run(row.id,row.payload).changes!==1)throw Error('目录已变化');
  }
  if(JSON.stringify(fingerprint(db))!==JSON.stringify(before))throw Error('目录基线不符');
  db.exec('COMMIT');
 }catch(e){db.exec('ROLLBACK');throw e}
}
