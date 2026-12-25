/**
 * Management API - Configuration Routes
 * Provides configuration management endpoints
 */

import Router from '@koa/router'
import type { Context } from 'koa'
import { managementAuthMiddleware } from '../../middleware/managementAuth'
import ConfigManager from '../../../store/config'
import {
  isForbiddenObjectKey,
  maskConfig,
  maskSensitiveValue,
} from '../../../utils/configMasking'
import type {
  ManagementApiResponse,
  AppConfig,
  ConfigUpdateRequest,
} from '../../../../shared/types'

const router = new Router({ prefix: '/v0/management/config' })

router.use(managementAuthMiddleware)

router.get('/', async (ctx: Context) => {
  try {
    const config = ConfigManager.get()
    const maskedConfig = maskConfig(config)

    ctx.body = {
      success: true,
      data: maskedConfig,
    } as ManagementApiResponse<Record<string, unknown>>
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    ctx.status = 500
    ctx.body = {
      success: false,
      error: {
        code: 'internal_error',
        message: errorMessage,
      },
    } as ManagementApiResponse
  }
})

router.put('/', async (ctx: Context) => {
  try {
    const updates = ctx.request.body as ConfigUpdateRequest

    if (!updates || typeof updates !== 'object') {
      ctx.status = 400
      ctx.body = {
        success: false,
        error: {
          code: 'invalid_request',
          message: 'Request body must be a valid configuration object',
        },
      } as ManagementApiResponse
      return
    }

    const validation = ConfigManager.validate(updates as Partial<AppConfig>)

    if (!validation.valid) {
      ctx.status = 400
      ctx.body = {
        success: false,
        error: {
          code: 'validation_error',
          message: validation.errors.join('; '),
          details: { errors: validation.errors },
        },
      } as ManagementApiResponse
      return
    }

    const updatedConfig = ConfigManager.update(updates as Partial<AppConfig>)
    const maskedConfig = maskConfig(updatedConfig)

    ctx.body = {
      success: true,
      data: maskedConfig,
    } as ManagementApiResponse<Record<string, unknown>>
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    ctx.status = 500
    ctx.body = {
      success: false,
      error: {
        code: 'internal_error',
        message: errorMessage,
      },
    } as ManagementApiResponse
  }
})

router.get('/:key', async (ctx: Context) => {
  try {
    const key = ctx.params.key as keyof AppConfig

    const config = ConfigManager.get()

    if (isForbiddenObjectKey(String(key)) || !Object.prototype.hasOwnProperty.call(config, key)) {
      ctx.status = 404
      ctx.body = {
        success: false,
        error: {
          code: 'config_key_not_found',
          message: `Configuration key '${key}' not found`,
        },
      } as ManagementApiResponse
      return
    }

    const value = config[key]
    const maskedValue = maskSensitiveValue(value, key)

    ctx.body = {
      success: true,
      data: maskedValue,
    } as ManagementApiResponse<unknown>
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    ctx.status = 500
    ctx.body = {
      success: false,
      error: {
        code: 'internal_error',
        message: errorMessage,
      },
    } as ManagementApiResponse
  }
})

router.put('/:key', async (ctx: Context) => {
  try {
    const key = ctx.params.key as keyof AppConfig
    const { value } = ctx.request.body as { value: unknown }

    if (value === undefined) {
      ctx.status = 400
      ctx.body = {
        success: false,
        error: {
          code: 'invalid_request',
          message: 'Request body must contain a "value" field',
        },
      } as ManagementApiResponse
      return
    }

    const config = ConfigManager.get()

    if (isForbiddenObjectKey(String(key)) || !Object.prototype.hasOwnProperty.call(config, key)) {
      ctx.status = 404
      ctx.body = {
        success: false,
        error: {
          code: 'config_key_not_found',
          message: `Configuration key '${key}' not found`,
        },
      } as ManagementApiResponse
      return
    }

    const updates = { [key]: value } as Partial<AppConfig>
    const validation = ConfigManager.validate(updates)

    if (!validation.valid) {
      ctx.status = 400
      ctx.body = {
        success: false,
        error: {
          code: 'validation_error',
          message: validation.errors.join('; '),
          details: { errors: validation.errors },
        },
      } as ManagementApiResponse
      return
    }

    const updatedConfig = ConfigManager.update(updates)
    const maskedValue = maskSensitiveValue(updatedConfig[key], key)

    ctx.body = {
      success: true,
      data: maskedValue,
    } as ManagementApiResponse<unknown>
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : 'Unknown error'
    ctx.status = 500
    ctx.body = {
      success: false,
      error: {
        code: 'internal_error',
        message: errorMessage,
      },
    } as ManagementApiResponse
  }
})

export default router
