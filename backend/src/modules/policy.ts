import {z} from 'zod';
import {BadRequestException} from '@nestjs/common';
export const metricNames=['completion','passRate','design','verification','openHigh','smoke','regression','automation'] as const;
type Metric=typeof metricNames[number];
type Leaf={metric:Metric;operator:'>='|'>'|'<='|'<'|'=';threshold:number;label:string};
export type Expression=Leaf|{operator:'AND'|'OR';rules:Expression[]};
const leaf=z.strictObject({metric:z.enum(metricNames),operator:z.enum(['>=','>','<=','<','=']),threshold:z.number().finite().nonnegative(),label:z.string().trim().min(1).max(100)});
export function readGroup(raw:unknown):Expression{
 let count=0;
 function visit(raw:unknown,depth:number):Expression{
  if(depth>5)throw new BadRequestException('Policy nesting exceeds five levels.');
  const group=z.strictObject({operator:z.enum(['AND','OR']),rules:z.array(z.unknown()).min(1).max(50)}).safeParse(raw);
  if(group.success)return {...group.data,rules:group.data.rules.map(r=>visit(r,depth+1))};
  const rule=leaf.safeParse(raw);
  if(!rule.success || ++count>50)throw new BadRequestException('Invalid configurable rule or too many leaves.');
  const {metric,threshold}=rule.data;
  if(metric==='openHigh'?!Number.isInteger(threshold):threshold>100)throw new BadRequestException('Threshold outside metric range.');
  return rule.data;
 }
 return visit(raw,1);
}
export type Truth='PASS'|'FAIL'|'UNKNOWN';
export type Rational={n:number;d:number};
export const percent=(n:number,d:number):Rational=>({n:n*100,d});
/** Text for a rate: two decimals, but a value below a whole number never rounds up to it, so 94.9975 reads 94.99. */
export const rateText=(value:number)=>{const near=Math.round(value*100)/100;return(Number.isInteger(near)&&value<near-1e-9?near-0.01:near).toFixed(2)+'%';};
export function decide(value:Rational,threshold:number,op:Leaf['operator']):Truth{
 if(value.d===0)return 'UNKNOWN';
 // PostgreSQL slot counts are integers. Convert the decimal threshold to a rational before comparing.
 const [mantissa,exponent]=threshold.toString().toLowerCase().split('e');
 const digits=mantissa.replace('.','');
 const places=(mantissa.split('.')[1]?.length||0)-Number(exponent||0);
 const left=BigInt(value.n)*10n**BigInt(Math.max(0,places));
 const right=BigInt(value.d)*BigInt(digits)*10n**BigInt(Math.max(0,-places));
 return (op==='>='?left>=right:op==='>'?left>right:op==='<='?left<=right:op==='<'?left<right:left===right)?'PASS':'FAIL';
}
export function assess(group:Expression,values:Record<Metric,Rational>):Truth{
 if('metric' in group)return decide(values[group.metric],group.threshold,group.operator);
 const results=group.rules.map(r=>assess(r,values));
 if(group.operator==='AND')return results.includes('FAIL')?'FAIL':results.includes('UNKNOWN')?'UNKNOWN':'PASS';
 return results.includes('PASS')?'PASS':results.includes('UNKNOWN')?'UNKNOWN':'FAIL';
}

