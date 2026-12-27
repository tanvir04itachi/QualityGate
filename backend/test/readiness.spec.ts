import type {Item} from '@prisma/client';
import {computeSlots} from '../src/modules/readiness';
function slots(count:number,state:string,mandatory=true,skipApproved=false){
 return Array.from({length:count},()=>({state,data:{mandatory,skipApproved}} as unknown as Item));
}
describe('SRS §6.5 independent denominator examples',()=>{
 it('accounts for blocked work and excludes only approved optional skips',()=>{
 const result=computeSlots([...slots(94,'Passed'),...slots(2,'Failed'),...slots(1,'Blocked'),...slots(1,'Not Run'),...slots(2,'Skipped',false,true)]);
 expect(result.completion).toBe(99);expect(result.passRate).toBeCloseTo(95.918367,5);
 });
 it('has no pass rate with no eligible slots',()=>{expect(computeSlots([]).passRate).toBeNull();expect(computeSlots(slots(2,'Skipped',false,true)).passRate).toBeNull();});
 it('keeps unapproved and mandatory skips unresolved',()=>{expect(computeSlots([...slots(1,'Skipped',true,true),...slots(1,'Skipped',false,false)])).toMatchObject({accounted:0,skipped:0,completion:0,passRate:0});});
});

