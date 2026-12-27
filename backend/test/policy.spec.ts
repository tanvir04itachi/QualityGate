import {assess,decide,readGroup} from '../src/modules/policy';
import {parseReport} from '../src/modules/imports';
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

