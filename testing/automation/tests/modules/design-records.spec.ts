import {test,expect,type Locator} from '@playwright/test';
import {randomUUID} from 'node:crypto';
import {login,navigate} from '../../fixtures/workspace';
import {Repository} from '../../pages/records';
// Tracing two open windows stalls WebKit. Failures still keep a screenshot.
test.use({trace:'off'});
test('AUT-QG-04-001-V01 · distinct draft requirement identities @smoke @modules @m04',async({page})=>{
 await login(page,'PM');const repo=new Repository(page,'Requirements'),keys=[];
 const moduleName='Workbook module '+randomUUID();
 const modules=new Repository(page,'Project modules');
 await modules.create({Title:moduleName});
 const moduleRow=page.getByRole('row').filter({hasText:moduleName});
 const moduleKey=(await moduleRow.locator('small').first().textContent())?.trim();
 expect(moduleKey).toMatch(/^MOD-/);
 for(const type of ['Functional','Nonfunctional']){
  const title='QA '+type+' '+randomUUID();await repo.create({Title:title,Type:type,Acceptance:'Visible acceptance conditions remain versioned.',Module:`${moduleKey} · ${moduleName} (Active)`});await repo.open(title);
  await expect(repo.dialog.getByText('Draft',{exact:true})).toBeVisible();await expect(repo.dialog.getByText('Revision 1',{exact:true})).toBeVisible();
  await expect(repo.dialog.getByText(moduleName,{exact:false}).first()).toBeVisible();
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

test('AUT-QG-04-002-V02 · rejection requires a reason and survives resubmission @p0', async ({page,browser,baseURL}) => {
 const reviewer=await browser.newPage({baseURL});
 try {
  await login(page,'PM');await login(reviewer,'QL');
  const author=new Repository(page,'Requirements'),review=new Repository(reviewer,'Requirements');
  const title='Rejected requirement '+randomUUID();
  await author.create({Title:title,Acceptance:'The receipt displays the checkout total.'});
  await author.open(title);await author.act('Submit');
  await review.open(title);
  await review.dialog.getByRole('button',{name:'Reject',exact:true}).click();
  const notes=review.dialog.getByLabel('Notes',{exact:true});
  await review.dialog.getByRole('button',{name:'Reject',exact:true}).click();
  await expect(notes).toBeFocused();
  await notes.fill('Add the currency to the acceptance condition.');
  await review.dialog.getByRole('button',{name:'Reject',exact:true}).click();
  await expect(review.dialog).toBeHidden();
  await author.open(title);
  await expect(author.dialog.getByText('Rejected',{exact:true})).toBeVisible();
  await author.dialog.getByRole('button',{name:'Revise',exact:true}).click();
  await author.dialog.getByLabel('Acceptance',{exact:true}).fill('The receipt displays the amount and currency.');
  await author.dialog.getByRole('button',{name:'Revise',exact:true}).click();
  await expect(author.dialog).toBeHidden();
  await author.open(title);
  await expect(author.dialog.getByText('Draft',{exact:true})).toBeVisible();
  await author.act('Submit');
  await review.open(title);await review.act('Approve','Currency is explicit.');
  await review.open(title);
  await expect(review.dialog.getByText('Approved',{exact:true})).toBeVisible();
  const rejection=review.dialog.locator('details').filter({hasText:/v3 · reject/});
  await rejection.locator('summary').click();
  await expect(rejection).toContainText('Add the currency to the acceptance condition.');
  await expect(rejection).toContainText('The receipt displays the checkout total.');
 } finally {
  await reviewer.context().close();
 }
});

test('AUT-QG-04-002-V03 · approval is unavailable in Draft and to a tester @p0', async ({page,browser,baseURL}) => {
 const tester=await browser.newPage({baseURL});
 try {
  await login(page,'PM');await login(tester,'QA');
  const author=new Repository(page,'Requirements'),observer=new Repository(tester,'Requirements');
  const title='Unauthorized review '+randomUUID();
  await author.create({Title:title,Acceptance:'Review requires an independent authorized person.'});
  await observer.open(title);
  await expect(observer.dialog.getByText('Draft',{exact:true})).toBeVisible();
  await expect(observer.dialog.getByRole('button',{name:'Approve',exact:true})).toHaveCount(0);
  await observer.close();
  await author.open(title);await author.act('Submit');
  await observer.open(title);
  await expect(observer.dialog.getByText('In Review',{exact:true})).toBeVisible();
  await expect(observer.dialog.getByRole('button',{name:'Approve',exact:true})).toHaveCount(0);
  await expect(observer.dialog.locator('summary').filter({hasText:/ · approve · /})).toHaveCount(0);
 } finally {
  await tester.context().close();
 }
});

test('AUT-QG-04-005-V02 · maximum Unicode requirement title remains legible on mobile @p2', async ({page}) => {
 await login(page,'PM');
 await page.setViewportSize({width:360,height:800});
 const repo=new Repository(page,'Requirements');
 const prefix='Unicode title '+randomUUID().slice(0,8)+' ';
 const title=prefix+'ঢ'.repeat(160-prefix.length);
 await navigate(page,'Requirements');
 await page.getByRole('button',{name:'Create record',exact:true}).click();
 const input=repo.dialog.getByLabel('Title',{exact:true});
 await expect(input).toHaveAttribute('maxlength','160');
 await input.fill(title+'X');
 await expect(input).toHaveValue(title);
 await repo.dialog.getByLabel('Acceptance',{exact:true}).fill('The full Unicode title is visible in the detail.');
 await repo.dialog.getByRole('button',{name:'Create record',exact:true}).click();
 await expect(repo.dialog).toBeHidden();
 await repo.open(title);
 const heading=repo.dialog.getByRole('heading',{name:title,exact:true});
 await expect(heading).toBeVisible();
 const fits=(target:Locator)=>target.evaluate(el=>el.scrollWidth<=el.clientWidth);
 expect(await fits(heading)).toBe(true);
 expect(await fits(repo.dialog)).toBe(true);
 await repo.dialog.getByRole('button',{name:'Revise',exact:true}).click();
 const revised=prefix+'ণ'.repeat(160-prefix.length);
 await repo.dialog.getByLabel('Title',{exact:true}).fill(revised);
 await repo.dialog.getByLabel('Acceptance',{exact:true}).fill('First condition\nSecond condition\n'+'ঢ'.repeat(200));
 await repo.dialog.getByRole('button',{name:'Revise',exact:true}).click();
 await expect(repo.dialog).toBeHidden();
 await repo.open(revised);
 await repo.dialog.getByText('Compare two versions',{exact:true}).click();
 const changes=repo.dialog.getByRole('region',{name:'Changes between versions'});
 await expect(changes).toContainText('First condition');
 await expect(changes).toContainText('The full Unicode title is visible in the detail.');
 expect(await fits(changes)).toBe(true);
 expect(await fits(repo.dialog)).toBe(true);
 await repo.close();
 const link=page.getByRole('button',{name:revised,exact:true});
 expect(await fits(link)).toBe(true);
 expect((await link.boundingBox())!.width).toBeLessThan(328);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
});

test('AUT-QG-06-006-V01 · search and priority filters keep the correct case order @p2', async ({page}) => {
 await login(page,'QA');
 const repo=new Repository(page,'Test cases');
 const search='Filter matrix '+randomUUID().slice(0,8);
 for(const priority of ['P3','P1','P0']){
  await repo.create({Title:search+' '+priority,Priority:priority,Steps:'Open the case record.', 'Expected result':'The record is visible.'});
 }
 await page.getByRole('textbox',{name:'Search records'}).fill(search);
 await page.getByRole('combobox',{name:'Filter by status'}).selectOption('Draft');
 await page.getByRole('combobox',{name:'Sort by',exact:true}).selectOption('priority.asc');
 const matching=page.getByRole('row').filter({hasText:search});
 await expect(matching).toHaveCount(3);
 for(const [i, priority] of ['P0','P1','P3'].entries()){
  await expect(matching.nth(i).getByRole('cell',{name:priority,exact:true})).toBeVisible();
 }
 const priority=page.getByRole('combobox',{name:'Filter by priority'});
 await priority.selectOption('P1');
 await expect(matching).toHaveCount(1);
 await expect(matching.first()).toContainText(search+' P1');
 await page.getByRole('combobox',{name:'Filter by type'}).selectOption('Smoke');
 await expect(page.getByText('No matching records.',{exact:true})).toBeVisible();
 await page.getByRole('combobox',{name:'Filter by type'}).selectOption('Functional');
 await expect(matching).toHaveCount(1);
 await priority.selectOption('P2');
 await expect(page.getByText('No matching records.',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'Clear filters'}).click();
 await expect(page.getByRole('textbox',{name:'Search records'})).toHaveValue('');
 await expect(priority).toHaveValue('');
 await expect(page.getByRole('region',{name:'Test cases',exact:true}).getByRole('row').nth(3)).toBeVisible();
});

