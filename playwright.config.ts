import { defineConfig, devices } from '@playwright/test'

const endpoint = process.env.NEATOS_PLAYWRIGHT_WS
const token = process.env.NEATOS_PLAYWRIGHT_TOKEN
if (!endpoint || !token) throw new Error('Configure NEATOS_PLAYWRIGHT_WS and NEATOS_PLAYWRIGHT_TOKEN for the Railway browser-test service')

export default defineConfig({
  testDir: './e2e',
  workers: 1,
  webServer: {
    command: 'node .output/server/index.mjs',
    env: { HOST: '127.0.0.1', PORT: '3000' },
    url: 'http://127.0.0.1:3000',
    reuseExistingServer: true,
    timeout: 120_000
  },
  use: {
    baseURL: 'http://127.0.0.1:3000',
    connectOptions: {
      wsEndpoint: endpoint,
      headers: { Authorization: `Bearer ${token}`, 'x-neatos-purpose': 'repository-e2e', 'x-neatos-repository': 'PrimeUpYourLife/TelegramRichTextEditor' },
      exposeNetwork: '127.0.0.1:3000'
    },
    trace: 'on-first-retry'
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    }
  ]
})
