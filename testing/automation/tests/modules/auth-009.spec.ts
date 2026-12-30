import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {navigate} from '../../fixtures/workspace';
import {Repository} from '../../pages/records';
test('AUT-QG-01-009-V01 · public demo actors and sessions stay isolated @modules @m01',async({page,browser,baseURL})=>{
 await page.goto('/');await page.getByRole('button',{name:'Explore fictional demo'}).click();
 for(const role of ['QA Engineer','Developer','QA Lead','Release Manager','Project Manager'])await expect(page.getByRole('button',{name:role,exact:true})).toBeVisible();
 for(const role of ['Platform Admin','Organization Admin','Auditor','Automation Engineer','Stakeholder'])await expect(page.getByRole('button',{name:role,exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'QA Engineer',exact:true}).click();await expect(page.getByText('Fictional demo',{exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Execution runner'})).toBeVisible();
 const title='Private demo case '+randomUUID();
 await new Repository(page,'Test cases').create({Title:title,Steps:'Check the fictional receipt.','Expected result':'Receipt is visible.'});
 await page.getByRole('combobox',{name:'Demo role'}).selectOption('DEV');
 await expect(page.getByRole('heading',{name:'Defect tracker',exact:true})).toBeVisible();
 await expect(page.locator('.identity')).toContainText('Theo Chen');
 await expect(page.getByRole('button',{name:'Members & projects',exact:true})).toHaveCount(0);
 await expect(page.getByRole('button',{name:'Platform operations',exact:true})).toHaveCount(0);
 const other=await browser.newPage({baseURL});
 try {
  await other.goto('/');
  await other.getByRole('button',{name:'Explore fictional demo'}).click();
  await other.getByRole('button',{name:'QA Engineer',exact:true}).click();
  await expect(other.getByRole('heading',{name:'Execution runner'})).toBeVisible();
  await navigate(other,'Test cases');
  await other.getByRole('textbox',{name:'Search records'}).fill(title);
  await expect(other.getByText('No matching records.',{exact:true})).toBeVisible();
 } finally {
  await other.context().close();
 }
});

