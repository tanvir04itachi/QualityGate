import {Page,expect} from '@playwright/test';
export class EntryPage{
 constructor(readonly page:Page){}
 async signIn(email:string,password:string){
  await this.page.goto('/');await this.page.getByLabel('Email address').fill(email);await this.page.getByLabel('Password',{exact:true}).fill(password);await this.page.getByRole('button',{name:'Sign in',exact:true}).click();
 }
 async expectSignedOut(){await expect(this.page.getByRole('heading',{name:'Sign in to your workspace'})).toBeVisible();await expect(this.page.getByRole('button',{name:'Sign out'})).toHaveCount(0);}
}

