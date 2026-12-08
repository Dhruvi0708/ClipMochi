import {defineConfig,devices} from '@playwright/test';

export default defineConfig({
  testDir:'./tests/e2e',
  fullyParallel:true,
  retries:process.env.CI ? 1 : 0,
  reporter:'list',
  use:{baseURL:'http://127.0.0.1:4182',reducedMotion:'reduce',trace:'retain-on-failure'},
  webServer:{
    command:'npm run preview -- --host 127.0.0.1 --port 4182 --strictPort',
    url:'http://127.0.0.1:4182/studio.html',
    reuseExistingServer:!process.env.CI
  },
  projects:[
    {name:'chromium',use:{...devices['Desktop Chrome']}},
    {name:'firefox',use:{...devices['Desktop Firefox']}},
    {name:'webkit',use:{...devices['Desktop Safari']}}
  ]
});
