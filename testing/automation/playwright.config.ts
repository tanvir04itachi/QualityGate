import {defineConfig,devices} from '@playwright/test';
const baseURL=process.env.QG_BASE_URL||'http://localhost:3000';
export default defineConfig({testDir:'./tests',fullyParallel:false,workers:1,retries:0,reporter:[['list'],['html',{open:'never',outputFolder:'../reports/private/independent/html'}],['junit',{outputFile:'../reports/private/independent/results.xml'}]],outputDir:'../reports/private/independent/artifacts',use:{baseURL,trace:'retain-on-failure',screenshot:'only-on-failure'},projects:[{name:'chromium',use:{...devices['Desktop Chrome']}},{name:'firefox',use:{...devices['Desktop Firefox']}},{name:'webkit',use:{...devices['Desktop Safari']}}]});

