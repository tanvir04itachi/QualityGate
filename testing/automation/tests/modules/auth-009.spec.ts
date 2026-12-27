import {test,expect} from '@playwright/test';
test('AUT-QG-01-009-V01 · five public demo actors @modules @m01',async({page})=>{
 await page.goto('/');await page.getByRole('button',{name:'Explore fictional demo'}).click();
 for(const role of ['QA Engineer','Developer','QA Lead','Release Manager','Project Manager'])await expect(page.getByRole('button',{name:role,exact:true})).toBeVisible();
 for(const role of ['Platform Admin','Organization Admin','Auditor','Automation Engineer','Stakeholder'])await expect(page.getByRole('button',{name:role,exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'QA Engineer',exact:true}).click();await expect(page.getByText('Fictional demo',{exact:true})).toBeVisible();await expect(page.getByRole('heading',{name:'Execution runner'})).toBeVisible();
});

