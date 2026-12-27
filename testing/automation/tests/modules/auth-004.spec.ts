import {test,expect} from '@playwright/test';
import {EntryPage} from '../../pages/entry';
test('AUT-QG-01-004-V01 · logout and browser history @smoke @modules @p0 @m01 @release @regression',async({page})=>{
 const entry=new EntryPage(page),pw=process.env.QG_QA_PASSWORD;if(!pw)throw Error('Set QG_QA_PASSWORD for the authorized local fixture.');
 await entry.signIn('qa@qualitygate.test',pw);await expect(page.getByRole('heading',{name:'Execution runner'})).toBeVisible();
 await page.getByRole('button',{name:'Sign out'}).click();await entry.expectSignedOut();await page.goto('/');await page.goBack();await page.reload();await entry.expectSignedOut();
});

