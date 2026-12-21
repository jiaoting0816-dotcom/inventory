import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
const code=file=>readFileSync('public/'+file,'utf8');

test('field notes stay distinct from amounts, gift notices and navigation',()=>{
 const v={panels:{keys:()=>['profit'],labels:{profit:'销售利润'},flags:()=>({profit:true}),help:k=>'<button type="button">'+k+'</button>'},yuan:v=>String(v)};
 vm.runInNewContext(code('order-review.js'),v);
 const html=v.orderSettlement('preview',{profit:4200,gift:1100,after:3100},1);
 assert.match(html,/销售利润<button type="button">profit/);
 assert.doesNotMatch(html,/未扣|已选|1100|3100|显示设置/);
 assert.match(v.orderSettlement('preview',{profit:null,pending:true},0),/待核算/);
 assert.ok(!code('ledger.js').includes('销售利润未扣赠品支出'));
});
test('sale display removes only exact repeated group names',()=>{
 const v={window:{}};vm.runInNewContext(code('order-review.js'),v);
 assert.equal(v.saleCardName('CLOVER','CLOVER · 隐藏'),'CLOVER · 隐藏');
 assert.equal(v.saleCardName('SeaKeen','Sea · A'),'SeaKeen · Sea · A');
});
test('help is available on all entry pages and keeps financial definitions',()=>{
 for(const name of ['inventory','pools','link-import','text-intake']){
  const s=code(name+'.html');
  assert.match(s,/field-help\.js/);assert.match(s,/field-help\.css/);
 }
 for(const note of ['可售数量＋自留数量','买家实付 − 邮费 − 平台手续费','显示设置','净收入减已售成本','系列按赠品原卡池统计','只计一次'])assert.ok(code('workspace.js').includes(note));
});
