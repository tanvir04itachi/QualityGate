import {expect,Page} from '@playwright/test';
import {EntryPage} from '../pages/entry';
export async function login(page:Page,role:string){
 const password=process.env.QG_QA_PASSWORD;if(!password)throw Error('Set QG_QA_PASSWORD for the isolated workbook fixture.');
 await new EntryPage(page).signIn(role.toLowerCase()+'@qualitygate.test',password);
 await expect(page.getByRole('button',{name:'Sign out'})).toBeVisible();
}
export async function navigate(page:Page,label:string){
 const menu=page.getByRole('button',{name:'Toggle navigation'}),link=page.locator('aside').getByRole('button',{name:label,exact:true});
 if(!await link.isVisible() && await menu.isVisible())await menu.click();
 await link.click();await expect(page.getByRole('heading',{name:label,exact:true})).toBeVisible();
}

