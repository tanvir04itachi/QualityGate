import {createRequire} from 'node:module';
import {readFile,mkdir} from 'node:fs/promises';
import {fileURLToPath,pathToFileURL} from 'node:url';
import path from 'node:path';
import assert from 'node:assert/strict';
const require=createRequire(new URL('../automation/package.json',import.meta.url));
const {chromium,expect}=require('@playwright/test');
const root=fileURLToPath(new URL('../../',import.meta.url));
const origin=process.env.APP_ORIGIN||'http://localhost:3000';
if(!['localhost','127.0.0.1'].includes(new URL(origin).hostname))throw Error('Developer smoke requires local fixtures.');
const browser=await chromium.launch(process.env.QG_BROWSER_CHANNEL?{channel:process.env.QG_BROWSER_CHANNEL}:{});
const output=path.join(root,'testing/reports/developer');
await mkdir(output,{recursive:true});
try {
 const context=await browser.newContext(),page=await context.newPage();
 await page.goto(pathToFileURL(path.join(root,'docs/requirements/QualityGate_Prototype.html')).href);
 const selector=page.locator('#roleSelect');const opts=await selector.locator('option').allTextContents();assert.ok(opts.length>=10);
 await selector.selectOption({index:2});
 const toggle=page.getByRole('button',{name:/wireframe/i}).first();if(await toggle.count())await toggle.click();
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:path.join(output,'prototype-mobile.png')});
 console.log('PASS · local design prototype role selector and mobile render');
 const raw=await readFile(path.join(root,'.local/qa-accounts.txt'),'utf8');
 const password=raw.match(/^Password: (.+)$/m)[1].trim();
 for(const [role,heading] of Object.entries({QA:'Execution runner',DEV:'Defect tracker',AE:'Automation runs',QL:'Quality gates',RM:'Releases',PM:'Requirements',ST:'Quality summary',AU:'Audit history',OA:'Members & projects',PA:'Platform operations'})){
  const ctx=await browser.newContext({viewport:{width:1440,height:900}}),p=await ctx.newPage();
  await p.goto(origin);await p.getByLabel('Email address').fill(role.toLowerCase()+'@qualitygate.test');await p.getByLabel('Password',{exact:true}).fill(password);await p.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(p.getByRole('heading',{name:heading,exact:true})).toBeVisible({timeout:15000});
  if(role==='QL'){await expect(p.getByText('Unresolved critical defects',{exact:false}).first()).toBeVisible();await p.screenshot({path:path.join(output,'gates-desktop.png')});}
  if(role==='QA'){
   await p.getByRole('button',{name:'Checkout preserves the order',exact:true}).click();await expect(p.getByRole('dialog')).toBeVisible();await p.getByRole('button',{name:'Close dialog'}).click();
   await p.setViewportSize({width:390,height:844});await p.getByRole('button',{name:'Toggle navigation'}).click();await p.getByRole('button',{name:'Test cases',exact:true}).click();await expect(p.getByRole('heading',{name:'Test cases',exact:true})).toBeVisible();await p.screenshot({path:path.join(output,'cases-mobile.png')});
  }
  await p.getByRole('button',{name:'Sign out'}).click();await expect(p.getByLabel('Email address')).toBeVisible();await ctx.close();console.log('PASS · '+role+' landing and sign-out');
 }
 await context.close();
}finally{await browser.close();}

