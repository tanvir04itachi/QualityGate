import {test,expect} from '@playwright/test';
import {login,navigate} from '../../fixtures/workspace';
test('AUT-QG-02-004-V02 · project QA cannot administer grants @modules @m02',async({page})=>{
 await login(page,'QA');await expect(page.getByRole('button',{name:'Members & projects',exact:true})).toHaveCount(0);
 await page.goto('/?view=organization');await expect(page.getByRole('heading',{name:'Execution runner'})).toBeVisible();await expect(page.getByRole('button',{name:'Grant project role'})).toHaveCount(0);
});
test('AUT-QG-01-005-V01 · identical recovery guidance @m01 @modules',async({page})=>{
 for(const email of ['qa@qualitygate.test','unregistered@example.test']){
  await page.goto('/');await page.getByRole('button',{name:'Forgot password?'}).click();await page.getByLabel('Email address').fill(email);await page.getByRole('button',{name:'Request recovery'}).click();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('Contact your workspace administrator for a single-use reset token.');
 }
});
test('AUT-QG-16-001-V02 · protected failure dominates summary @m16 @modules',async({page,browser,baseURL})=>{
 await login(page,'ST');await navigate(page,'Quality summary');
 await expect(page.getByText('Blocked',{exact:true})).toBeVisible();
 const gate=page.getByRole('row').filter({hasText:'Unresolved critical defects'});await expect(gate).toContainText('Failed');
 const response=page.waitForEvent('download');await page.getByRole('link',{name:'Export summary'}).click();const download=await response;
 const stream=await download.createReadStream();if(!stream)throw Error('Missing CSV download');const chunks=[];for await(const chunk of stream)chunks.push(chunk);
 const csv=Buffer.concat(chunks).toString();
 const heading=await page.getByRole('combobox',{name:'Release candidate'}).locator('option:checked').textContent();
 const releaseKey=heading?.split(' · ')[0];
 expect(csv).toContain('"Release","Gate","Label","Actual","Threshold","Numerator","Denominator","Result","Type"');
 const protectedRow=csv.split(/\r?\n/).find(line=>line.startsWith(`"${releaseKey}","PG-04",`));
 const overview=page.getByRole('main');
 await navigate(page,'Overview');await expect(overview.locator('.readiness')).toContainText('Blocked');
 await expect(overview.locator('.metrics > div').filter({hasText:'Unresolved critical defects'}).locator('strong')).toHaveText('1');
 const lead=await browser.newPage({baseURL});
 try{
  await login(lead,'QL');await navigate(lead,'Quality gates');await expect(lead.locator('.readiness').first()).toContainText('Blocked');
  await expect(lead.getByRole('row').filter({hasText:'PG-04'}).first()).toContainText('Failed');
 }finally{await lead.context().close();}
 expect(protectedRow).toMatch(/^"[^"]+","PG-04","Unresolved critical defects","1","0","[^"]*","[^"]*","FAIL","Blocking"$/i);
});

