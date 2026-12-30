import {test,expect} from '@playwright/test';
import {EntryPage} from '../../pages/entry';
test('AUT-QG-01-002-V01 · active QA sign-in and session persistence @smoke @modules @p0 @m01 @m @release @regression',async({page})=>{
 const password=process.env.QG_QA_PASSWORD;if(!password)throw Error('Set QG_QA_PASSWORD for the authorized local fixture.');
 await new EntryPage(page).signIn('qa@qualitygate.test',password);
 await expect(page.getByRole('heading',{name:'Execution runner'})).toBeVisible();
 await page.reload();await expect(page.getByRole('heading',{name:'Execution runner'})).toBeVisible();
});
test('AUT-QG-01-002-V02 · generic sign-in denial @modules @m01',async({page})=>{
 const entry=new EntryPage(page);
 await page.goto('/');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByLabel('Email address')).toBeFocused();
 await page.getByLabel('Email address').fill('qa@qualitygate.test');
 await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await expect(page.getByLabel('Password',{exact:true})).toBeFocused();
 for(const email of ['qa@qualitygate.test','unregistered@example.test']){
  await entry.signIn(email,'incorrect fixture password');await expect(page.getByRole('main').getByRole('alert')).toHaveText('Invalid email or password.');await entry.expectSignedOut();
 }
});

