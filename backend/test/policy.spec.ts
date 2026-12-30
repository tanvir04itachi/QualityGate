import {assess,decide,rateText,readGroup} from '../src/modules/policy';
import {parseAny,parseReport} from '../src/modules/imports';
const pct={n:100,d:1},unknown={n:0,d:0};
const vals={completion:pct,passRate:unknown,design:pct,verification:pct,openHigh:unknown,smoke:pct,regression:pct,automation:pct};
const rule=(metric:string)=>({metric,operator:'>=',threshold:95,label:metric});
it('preserves unknown through AND while OR can use a passing sibling',()=>{
 expect(assess(readGroup({operator:'AND',rules:[rule('completion'),rule('passRate')]}),vals)).toBe('UNKNOWN');
 expect(assess(readGroup({operator:'OR',rules:[rule('completion'),rule('passRate')]}),vals)).toBe('PASS');
});
it('compares fractional thresholds without display rounding',()=>{
 expect(decide({n:200,d:3},66.67,'>=')).toBe('FAIL');expect(decide({n:200,d:3},66.66,'>=')).toBe('PASS');
});
it('keeps protected checks outside policy groups and bounds nesting',()=>{
 expect(()=>readGroup(rule('PG-04'))).toThrow();let group:unknown=rule('passRate');for(let i=0;i<6;i++)group={operator:'AND',rules:[group]};expect(()=>readGroup(group)).toThrow();
});
it('extracts JUnit outcomes, durations and names',()=>{
 const rows=parseReport('<testsuite><testcase name="a" time="0.2"/><testcase classname="checkout" name="b"><failure message="receipt missing"/></testcase></testsuite>');
 expect(rows[0]).toMatchObject({name:'a',outcome:'Passed',duration:0.2});expect(rows[1]).toMatchObject({name:'checkout.b',outcome:'Failed',observation:'receipt missing'});
 expect(()=>parseReport('<testsuite/>')).toThrow();
});
it('AT-20 follows the §6.5 truth table for AND and OR groups, nested to five levels',()=>{
 const state={PASS:{metric:'completion',operator:'>=',threshold:95,label:'p'},FAIL:{metric:'design',operator:'<',threshold:95,label:'f'},UNKNOWN:{metric:'passRate',operator:'>=',threshold:95,label:'u'}};
 const names=['PASS','FAIL','UNKNOWN'] as const;
 for(const a of names)for(const b of names){
  const pair=[a,b],rules=pair.map(x=>state[x]);
  const and=pair.includes('FAIL')?'FAIL':pair.includes('UNKNOWN')?'UNKNOWN':'PASS',or=pair.includes('PASS')?'PASS':pair.includes('UNKNOWN')?'UNKNOWN':'FAIL';
  expect([a,b,assess(readGroup({operator:'AND',rules}),vals),assess(readGroup({operator:'OR',rules}),vals)]).toEqual([a,b,and,or]);
 }
 let group:unknown=state.PASS;for(let i=0;i<4;i++)group={operator:i%2?'OR':'AND',rules:[group]};
 expect(assess(readGroup(group),vals)).toBe('PASS');
});
it('AT-20 refuses unknown metrics and operators, empty groups, bad thresholds and more than 50 rules',()=>{
 const ok=rule('passRate');
 for(const bad of [{...ok,metric:'coverage'},{...ok,operator:'!='},{...ok,threshold:101},{...ok,threshold:-1},{...ok,threshold:'95'},{...ok,threshold:NaN},{...ok,label:' '},{...ok,script:'x'},{...rule('openHigh'),threshold:1.5}])expect(()=>readGroup({operator:'AND',rules:[bad]})).toThrow();
 for(const bad of [{operator:'AND',rules:[]},{operator:'NOT',rules:[ok]},{operator:'AND'},{operator:'AND',rules:[ok],extra:1},null,'x',[]])expect(()=>readGroup(bad)).toThrow();
 expect(()=>readGroup({operator:'OR',rules:Array(50).fill(ok)})).not.toThrow();
 expect(()=>readGroup({operator:'OR',rules:[{operator:'AND',rules:Array(26).fill(ok)},{operator:'AND',rules:Array(25).fill(ok)}]})).toThrow();
});
it('AT-40 rejects malformed, deep and entity-bearing reports without reading anything outside them',()=>{
 for(const xml of ['','<testsuite>','<testsuite><testcase name="a"/></testsuites>','<!DOCTYPE t [<!ENTITY a "b">]><testsuite><testcase name="&a;"/></testsuite>','<testsuite><testcase name="&xxe;"/></testsuite>','<testsuite>'.repeat(30)+'</testsuite>'.repeat(30)])expect(()=>parseAny('junit',xml)).toThrow(/report/i);
 let deep:unknown={title:'s',specs:[{title:'t',tests:[{results:[{status:'passed'}]}]}]};for(let i=0;i<2000;i++)deep={title:'s',suites:[deep]};
 expect(()=>parseAny('playwright',JSON.stringify({suites:[deep]}))).toThrow(/report/i);
 for(const json of ['','{','[]','null','{"results":{}}','{"results":[{"name":"a"}]}'])for(const format of ['playwright','qualitygate'] as const)expect(()=>parseAny(format,json)).toThrow(/report/i);
});
test('a displayed rate keeps two decimals and never rounds up to a whole number',()=>{
 expect([9400/98,189900/1999,99.999,95,200/3,0,100].map(rateText)).toEqual(['95.92%','94.99%','99.99%','95.00%','66.67%','0.00%','100.00%']);
});
