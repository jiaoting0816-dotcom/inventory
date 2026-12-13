const pairs=[
 ['ks','KristSingto'],['og','OffGun'],['tn','TayNew'],['em','EarthMix'],['bp','BounPrem'],
 ['ppw','PondPhuwin'],['fb','ForceBook'],['jd','JoongDunk'],['js','JimmySea'],['fkt','FirstKhaotang','FirstKhaotung'],
 ['gf','GeminiFourth'],['sk','SeaKeen'],['ps','PerthSanta'],['we','WilliamEst'],['jm','JuniorMark'],
 ['jg','JossGawin'],['mo','MarkOhm'],['lm','LukeMick','LuckMick'],['ca','ChokunAston'],['sf','SaveFranc'],
 ['sj','SurfJava'],['ap','AlmondProgress'],['ab','AouBoom'],['op','OhmPoon'],['tm','ThamMac'],['ws','WinnySatang'],
 ['tp','TeshowPing','TeeshowPing'],['bk','BarcodeKin'],['sc','SingChimon'],['gb','GreatBright','BrightGreat'],
 ['sn','SkyNani'],['dt','DewTee']
];
const singles=['Win','Nanon','Ohm','Chimon','Winny','Satang','Ping','Barcode','Kin','Sing','Great','Bright'];
const teams=['LYKN','JASPER','CLOVER','FELIZZ'];
const key=value=>String(value||'').toLowerCase().replace(/[\s._/'’-]/g,'');
const pair=value=>pairs.find(a=>a.some(x=>key(x)===key(value)));
export const roleKey=value=>pair(value)?.[0]||key(value);
export const roleSearch=value=>[...(pair(value)||[]),value].join(' ');
export function displayMember(value){
 return String(value||'').replace(/\b[a-z]/g,c=>c.toUpperCase()).replace(/\bSr\b/g,'SR').replace(/\bSsr\b/g,'SSR');
}
export function displayRole(value){
 return pair(value)?.[1]||teams.find(x=>key(x)===key(value))||displayMember(value);
}
export function roleRank(value,memberCount=1){
 const p=pair(value);
 if(p)return pairs.indexOf(p);
 const team=teams.findIndex(x=>key(x)===key(value));
 if(team>=0)return 300+team;
 const solo=singles.findIndex(x=>key(x)===key(value));
 if(solo>=0)return 100+solo;
 return memberCount>1?90:200;
}

export const distinctMembers=labels=>new Set(labels.map(name=>String(name).split(/\s*·\s*|-(?:隐藏|普卡|a|b|sr|ssr|[0-9]+)$/i)[0].toLowerCase())).size;
export const rolePairs=pairs;
