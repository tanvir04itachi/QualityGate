import {defineConfig,devices} from '@playwright/test';
const baseURL=process.env.QG_BASE_URL||'http://localhost:3000';
const developer=process.env.QG_DEVELOPER_RUN;
if (developer && !/^[a-zA-Z0-9_-]+$/.test(developer)) throw new Error('Invalid developer run label.');
const output=developer?`../reports/private/developer/${developer}`:'../reports/private/independent';
export default defineConfig({testDir:'./tests',fullyParallel:false,workers:1,retries:0,reporter:[['list'],['html',{open:'never',outputFolder:output+'/html'}],['junit',{outputFile:output+'/results.xml'}]],outputDir:output+'/artifacts',use:{baseURL,trace:'retain-on-failure',screenshot:'only-on-failure'},projects:[{name:'chromium',use:{...devices['Desktop Chrome']}},{name:'firefox',use:{...devices['Desktop Firefox']}},{name:'webkit',use:{...devices['Desktop Safari']}}]});

