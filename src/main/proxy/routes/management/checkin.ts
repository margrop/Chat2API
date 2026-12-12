/**
 * Management API - Auto Check-in Routes
 * GET  /v0/management/checkin/status
 * PUT  /v0/management/checkin/config
 * POST /v0/management/checkin/run
 */

import Router from '@koa/router'
import type { Context } from 'koa'
import { managementAuthMiddleware } from '../../middleware/managementAuth'
import { checkinManager } from '../../../checkin'
import type { CheckinConfig, ManagementApiResponse } from '../../../../shared/types'

const router = new Router({ prefix: '/v0/management/checkin' })

router.use(managementAuthMiddleware)

router.get('/status', async (ctx: Context) => {
  ctx.body = {
    success: true,
    data: {
      config: checkinManager.getConfig(),
      status: checkinManager.getStatus(),
    },
  } as ManagementApiResponse
})

router.put('/config', async (ctx: Context) => {
  const body = (ctx.request.body || {}) as Partial<CheckinConfig>
  const updated = checkinManager.updateConfig(body)

  ctx.body = {
    success: true,
    data: {
      config: updated,
      status: checkinManager.getStatus(),
    },
  } as ManagementApiResponse
})

router.post('/run', async (ctx: Context) => {
  const body = (ctx.request.body || {}) as {
    accountId?: string
    providerId?: string
    force?: boolean
  }

  const summary = await checkinManager.runCheckin({
    accountId: body.accountId,
    providerId: body.providerId,
    force: body.force ?? true,
  })

  ctx.body = {
    success: true,
    data: summary,
  } as ManagementApiResponse
})

export default router
