/**
 * Auto Check-in Adapter Registry
 */

import type { CheckinAdapter } from '../types'
import { minimaxCheckinAdapter } from './minimax'
import { workbuddyCheckinAdapter } from './workbuddy'
import { traeCheckinAdapter } from './trae'
import { qoderCheckinAdapter } from './qoder'
import { quworkCheckinAdapter } from './quwork'
import { doubaoCheckinAdapter } from './doubao'
import { modelscopeCheckinAdapter, longcatCheckinAdapter } from './quota-refresh'

export const checkinAdapters: CheckinAdapter[] = [
  minimaxCheckinAdapter,
  workbuddyCheckinAdapter,
  traeCheckinAdapter,
  qoderCheckinAdapter,
  quworkCheckinAdapter,
  doubaoCheckinAdapter,
  modelscopeCheckinAdapter,
  longcatCheckinAdapter,
]

export const checkinAdapterMap: Record<string, CheckinAdapter> = Object.fromEntries(
  checkinAdapters.map((adapter) => [adapter.providerId, adapter])
)

export function getCheckinAdapter(providerId: string): CheckinAdapter | undefined {
  return checkinAdapterMap[providerId]
}

export function getSupportedCheckinProviders(): string[] {
  return checkinAdapters.map((adapter) => adapter.providerId)
}

export {
  minimaxCheckinAdapter,
  workbuddyCheckinAdapter,
  traeCheckinAdapter,
  qoderCheckinAdapter,
  quworkCheckinAdapter,
  doubaoCheckinAdapter,
  modelscopeCheckinAdapter,
  longcatCheckinAdapter,
}
