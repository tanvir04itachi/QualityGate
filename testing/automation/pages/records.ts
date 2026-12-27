import {expect,Page} from '@playwright/test';
import {navigate} from '../fixtures/workspace';
export class Repository{
 constructor(readonly page:Page, readonly view:string){}
 async open(title:string){
  await navigate(this.page,this.view);await this.page.getByRole('textbox',{name:'Search records'}).fill(title);
  await this.page.getByRole('button',{name:title,exact:true}).click();await expect(this.dialog).toBeVisible();
 }
 get dialog(){return this.page.getByRole('dialog');}
 async create(values:Record<string,string>){
  await navigate(this.page,this.view);await this.page.getByRole('button',{name:'Create record'}).click();
  for(const [key,value] of Object.entries(values)){
   const field=this.dialog.getByLabel(key,{exact:true});const tag=await field.evaluate(el=>el.tagName);
   if(tag==='SELECT')await field.selectOption({label:value});else await field.fill(value);
  }
  await this.dialog.getByRole('button',{name:'Create record'}).click();await expect(this.dialog).toBeHidden();
 }
 async act(name:string,notes?:string){
  await this.dialog.getByRole('button',{name,exact:true}).click();
  if(notes)await this.dialog.getByLabel('Notes',{exact:true}).fill(notes);
  await this.dialog.getByRole('button',{name,exact:true}).click();await expect(this.dialog).toBeHidden();
 }
 async close(){await this.dialog.getByRole('button',{name:'Close dialog'}).click();}
}

