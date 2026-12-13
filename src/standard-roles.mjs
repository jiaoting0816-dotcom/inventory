import {roleIdentity} from './pool-identity.mjs'
import {rolePairs,displayRole} from '../public/role-display.mjs'

const normalize=s=>String(s||'').toLowerCase().replace(/[\s._/'’-]/g,'')
const synonyms={'cp-singchimon':'cp-sc','cp-greatbright':'cp-gb','cp-brightgreat':'cp-gb','cp-savefranc':'cp-sf','cp-barcodekin':'cp-bk'}
const key=id=>synonyms[id]||id
const setting='standard-roles-v1'
export async function roleConfig(db){
 const raw=(await db.prepare('SELECT value FROM settings WHERE key=?').bind(setting).first())?.value
 return {raw,config:raw?JSON.parse(raw):{version:0,roles:{}}}
}
export function roleOptions(assets,config){
 const options=new Map(rolePairs.map(r=>[r[0],r]))
 // A previously unlisted public group can only be configured through its own fixed ID.
 for(const a of assets){
  if(a.private_pool_id||!/^cp-[a-z0-9-]+$/.test(a.cp_id))continue
  const code=key(a.cp_id).slice(3)
  if(options.has(code)||['lykn','clover','jasper','felizz'].includes(code))continue
  const members=new Set((a.variants||[]).map(v=>normalize(v.name.split(/[·-]/)[0])).filter(x=>x&&!['隐藏','普卡','secret','sr'].includes(x)))
  if(members.size===2)options.set(code,[code,a.ip])
 }
 for(const [id,c] of Object.entries(config.roles))if(!options.has(id.slice(3)))options.set(id.slice(3),[id.slice(3),c.name])
 const opts=[...options.values()].map(([code,label,...aliases])=>{
  const id='cp-'+code
  const linked=assets.filter(a=>key(a.cp_id)===id&&!a.private_pool_id)
  const custom=config.roles[id]||{}
  return {id,name:custom.name||label,aliases:[...new Set([code,label,...aliases,...(custom.aliases||[]),...linked.map(a=>a.ip)])],
   pools:[...new Set(linked.map(a=>a.series))],count:linked.length}
 })
 return {version:config.version,roles:opts}
}
export function propose(assets,config,body){
 const {roles}=roleOptions(assets,config),old=roles.find(r=>r.id===body.id)
 if(!old||config.version!==body.version)throw Error('标准名称已变化，请重新查看')
 const name=String(body.name||'').trim().replace(/^[a-z]/,x=>x.toUpperCase())
 if(!name||name.length>60||!normalize(name)||!Array.isArray(body.aliases)||body.aliases.length>60)throw Error('请填写名称和有效别名')
 const aliases=[...new Set([...old.aliases,old.name,...body.aliases.map(x=>String(x).trim()).filter(Boolean)])]
 const blocked=new Set(roles.filter(r=>r.id!==old.id).flatMap(r=>[r.name,...r.aliases]).concat(assets.filter(a=>key(a.cp_id)!==old.id).map(a=>a.ip),['LYKN','JASPER','CLOVER','FELIZZ']).map(normalize))
 for(const x of [name,...aliases]){
  if(x.length>60||!normalize(x)||blocked.has(normalize(x))||rolePairs.some(r=>'cp-'+r[0]!==old.id&&r[0]===roleIdentity(x)))throw Error('名称或别名与另一组合、单人或团体冲突：'+x)
 }
 const next={version:config.version+1,roles:{...config.roles,[old.id]:{name,aliases}}}
 return {next,preview:{...old,old:old.name,name,aliases}}
}
export function standardId(config,name){
 const ids=Object.entries(config.roles).filter(([,r])=>[r.name,...r.aliases].some(x=>normalize(x)===normalize(name)))
 if(ids.length>1)throw Error('组合别名不唯一，请确认归属')
 return ids[0]?.[0].slice(3)||roleIdentity(name)
}
export function displayAsset(a,config){
 if(a.private_pool_id)return a
 const id=key(a.cp_id),label=rolePairs.find(r=>'cp-'+r[0]===id)
 if(!label&&!config.roles[id])return a
 const info=config.roles[id],name=info?.name|| (label.some(x=>normalize(x)===normalize(a.ip))?displayRole(label[0]):a.ip)
 return {...a,original_ip:a.ip,ip:name,search_aliases:[...new Set([...(a.search_aliases||[]),a.ip,...(label||[]),...(info?.aliases||[]),name])]}
}
export async function rolesRequest(db,account,assets,body){
 if(account.role!=='owner')throw Error('仅管理员可维护标准名称')
 const {raw,config}=await roleConfig(db)
 if(!body)return roleOptions(assets,config)
 const {next,preview}=propose(assets,config,body)
 if(body.preview===true)return preview
 if(body.confirm!==JSON.stringify(preview))throw Error('请重新预览实际变动')
 const result=await (raw?db.prepare('UPDATE settings SET value=? WHERE key=? AND value=?').bind(JSON.stringify(next),setting,raw):db.prepare('INSERT OR IGNORE INTO settings(key,value) VALUES(?,?)').bind(setting,JSON.stringify(next))).run()
 if(!result.meta.changes)throw Error('其他管理员已修改，请刷新后重试')
 return {ok:true}
}

// Resolve configured aliases for new manual public entries only.
export function canonicalInput(config,value){
 const code=standardId(config,value)
 return config.roles['cp-'+code]?code:value
}
