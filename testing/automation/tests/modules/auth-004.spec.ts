import {test,expect} from '@playwright/test';
import {EntryPage} from '../../pages/entry';
test('AUT-QG-01-004-V01 · logout and browser history @smoke @modules @p0 @m01 @release @regression',async({page})=>{
 const entry=new EntryPage(page),pw=process.env.QG_QA_PASSWORD;if(!pw)throw Error('Set QG_QA_PASSWORD for the authorized local fixture.');
 await entry.signIn('qa@qualitygate.test',pw);await expect(page.getByRole('heading',{name:'Execution runner'})).toBeVisible();
 await page.getByRole('button',{name:'Test cases',exact:true}).click();
 await expect(page.getByRole('heading',{name:'Test cases',exact:true})).toBeVisible();
 const bookmark=page.url();
 const second=await page.context().newPage();
 const secondEntry=new EntryPage(second);
 await second.goto(bookmark);
 await expect(second.getByRole('heading',{name:'Test cases',exact:true})).toBeVisible();
 await second.getByRole('button',{name:'Execution runner',exact:true}).click();
 await expect(second.getByRole('heading',{name:'Execution runner'})).toBeVisible();
 await page.getByRole('button',{name:'Sign out'}).click();await entry.expectSignedOut();
 await secondEntry.expectSignedOut();
 await second.reload();await secondEntry.expectSignedOut();
 await second.goBack();await secondEntry.expectSignedOut();
 await second.goto(bookmark);await secondEntry.expectSignedOut();
 await expect(second.getByRole('heading',{name:'Test cases',exact:true})).toHaveCount(0);
});

