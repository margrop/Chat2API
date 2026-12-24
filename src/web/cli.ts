import { runCli } from './server'

runCli().catch((error) => {
  console.error('[Quota2API Web] Fatal startup error:', error)
  process.exit(1)
})
