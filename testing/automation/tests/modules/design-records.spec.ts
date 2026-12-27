import {test,expect} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {login,navigate} from '../../fixtures/workspace';
import {Repository} from '../../pages/records';
test('AUT-QG-04-001-V01 · distinct draft requirement identities @smoke @modules @m04',async({page})=>{
 await login(page,'PM');const repo=new Repository(page,'Requirements'),keys=[];
 for(const type of ['Functional','Nonfunctional']){
  const title='QA '+type+' '+randomUUID();await repo.create({Title:title,Type:type,Acceptance:'Visible acceptance conditions remain versioned.'});await repo.open(title);
  await expect(repo.dialog.getByText('Draft',{exact:true})).toBeVisible();await expect(repo.dialog.getByText('Revision 1',{exact:true})).toBeVisible();
  keys.push(await repo.dialog.locator('small').first().textContent());await expect(repo.dialog.getByText(type,{exact:true})).toBeVisible();await repo.close();
 }
 expect(new Set(keys).size).toBe(2);expect(keys.every(k=>/^REQ-/.test(k||''))).toBe(true);
});
test('AUT-QG-04-001-V02 · mandatory fields prevent incomplete requirement @modules @m04',async({page})=>{
 await login(page,'PM');await navigate(page,'Requirements');await page.getByRole('button',{name:'Create record'}).click();const d=page.getByRole('dialog');
 await d.getByRole('button',{name:'Create record'}).click();await expect(d.getByLabel('Title',{exact:true})).toBeFocused();
 await d.getByLabel('Title',{exact:true}).fill('Incomplete requirement');await d.getByRole('button',{name:'Create record'}).click();await expect(d.getByLabel('Acceptance')).toBeFocused();
 await d.getByRole('button',{name:'Close dialog'}).click();await page.getByLabel('Search records').fill('Incomplete requirement');await expect(page.getByText('No matching records.')).toBeVisible();
});
test('AUT-QG-04-002-V01 · independent approval and immutable submission history @modules @m04',async({browser,baseURL})=>{
 const author=await browser.newContext({baseURL}),reviewer=await browser.newContext({baseURL});
 try{
  const p=await author.newPage(),r=await reviewer.newPage();await login(p,'PM');await login(r,'QL');
  const a=new Repository(p,'Requirements'),b=new Repository(r,'Requirements'),title='Peer review '+randomUUID();
  await a.create({Title:title,Acceptance:'Refund is recorded against the original payment.'});await a.open(title);await a.act('Submit');await a.open(title);
  await expect(a.dialog.getByRole('button',{name:'Approve',exact:true})).toHaveCount(0);
  await b.open(title);await b.act('Approve','Reviewed the acceptance condition.');await b.open(title);
  await expect(b.dialog.getByText('Approved',{exact:true})).toBeVisible();
  await expect(b.dialog.locator('summary').filter({hasText:'approve'})).toHaveCount(1);await expect(b.dialog.locator('summary').filter({hasText:'submit'})).toHaveCount(1);
 }finally{await author.close();await reviewer.close();}
});
test('AUT-QG-06-003-V01 · QA Lead cannot review their own case @modules @m06',async({page})=>{
 await login(page,'QL');const repo=new Repository(page,'Test cases'),title='Independent case '+randomUUID();
 await repo.create({Title:title,Steps:'Open order history. Select the first purchase.','Expected result':'A receipt is displayed.'});await repo.open(title);await repo.act('Submit');await repo.open(title);
 await expect(repo.dialog.getByText('In Review',{exact:true})).toBeVisible();await expect(repo.dialog.getByRole('button',{name:'Approve',exact:true})).toHaveCount(0);
});
test('AUT-QG-06-002-V02 · steps and expected result required @modules @m06',async({page})=>{
 await login(page,'QA');await navigate(page,'Test cases');await page.getByRole('button',{name:'Create record'}).click();const d=page.getByRole('dialog');
 await d.getByLabel('Title',{exact:true}).fill('Case validation');await d.getByRole('button',{name:'Create record'}).click();await expect(d.getByLabel('Steps')).toBeFocused();
 await d.getByLabel('Steps').fill('Choose checkout');await d.getByRole('button',{name:'Create record'}).click();await expect(d.getByLabel('Expected result')).toBeFocused();
});

