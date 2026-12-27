import {test,expect} from '@playwright/test';
import {login,navigate} from '../../fixtures/workspace';
for(const [role,start] of Object.entries({QA:'Execution runner',DEV:'Defect tracker',PM:'Requirements',QL:'Quality gates',RM:'Releases'})){
 test('AUT-QG-01-014-V01 · private '+role+' workspace and browser navigation @roles @m01',async({page})=>{
  await login(page,role);await expect(page.getByRole('heading',{name:start,exact:true})).toBeVisible();
  if(role==='QA'||role==='DEV')await expect(page.getByLabel('Assigned to me')).toBeChecked();
  await expect(page.locator('aside').getByRole('button',{name:'Members & projects'})).toHaveCount(0);
  await navigate(page,start);await navigate(page,'Quality summary');await page.goBack();await expect(page.getByRole('heading',{name:start,exact:true})).toBeVisible();await page.reload();await expect(page.getByRole('heading',{name:start,exact:true})).toBeVisible();
 });
}

