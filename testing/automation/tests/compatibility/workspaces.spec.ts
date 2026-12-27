import {test,expect} from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import {login,navigate} from '../../fixtures/workspace';
import cases from '../../data/responsive.json';
for(const spec of cases){
 for(const [width,height] of [[1440,900],[768,1024],[360,800]]){
  test(spec.id+' · '+spec.title+' · '+width+'×'+height+' '+spec.tags,async({page},info)=>{
   await page.setViewportSize({width,height});
   if(spec.view==='entry'){
    await page.goto('/');const email=page.getByLabel('Email address');await email.focus();await page.keyboard.press('Tab');await expect(page.getByLabel('Password',{exact:true})).toBeFocused();
    await page.keyboard.press('Tab');await page.keyboard.press('Enter');await expect(email).toBeFocused();
   }else{
    await login(page,spec.actor);await navigate(page,spec.view);
    const navigation=page.locator('aside').getByRole('button',{name:spec.view,exact:true});
    if(width<850){const menu=page.getByRole('button',{name:'Toggle navigation'});await menu.focus();await page.keyboard.press('Enter');}
    await navigation.focus();await page.keyboard.press('Space');await expect(page.getByRole('heading',{name:spec.view,exact:true})).toBeVisible();
    const open=page.getByRole('button',{name:/^Open [A-Z]+-/}).first();
    if(await open.isVisible()){
     await open.focus();await page.keyboard.press('Enter');await expect(page.getByRole('dialog')).toBeVisible();await page.keyboard.press('Escape');await expect(open).toBeFocused();
    }
    await page.getByRole('button',{name:'Sign out'}).focus();await page.keyboard.press('Shift+Tab');await page.keyboard.press('Tab');await expect(page.getByRole('button',{name:'Sign out'})).toBeFocused();
   }
   expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
   const report=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa']).analyze();
   await info.attach('accessibility',{body:JSON.stringify(report.violations),contentType:'application/json'});
   await info.attach('viewport',{body:await page.screenshot(),contentType:'image/png'});
   expect(report.violations.filter(v=>['serious','critical'].includes(v.impact||''))).toEqual([]);
  });
 }
}

