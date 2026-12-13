/**
 * Auto Model Routing & Cross-Provider/Account Dispersion Utilities
 *
 * When a client requests the virtual `auto` (case-insensitive) model:
 * - Every enabled provider with `autoModelEnabled !== false` participates.
 * - Each provider routes `auto` to its configured model index (`autoModelIndex`, default 0 = 1st model).
 * - Candidates are interleaved across distinct providers so consecutive requests
 *   disperse evenly across different channels and different accounts.
 */

import type { EffectiveModel, Provider } from '../../store/types'

export const AUTO_MODEL_ID = 'auto'

/**
 * Check whether the requested model name is the virtual Auto model.
 */
export function isAutoModelName(model?: string | null): boolean {
  return typeof model === 'string' && model.trim().toLowerCase() === AUTO_MODEL_ID
}

/**
 * Check whether a provider participates in Auto model routing.
 * Enabled by default unless explicitly set to `false`.
 */
export function isProviderAutoModelEnabled(
  provider: Pick<Provider, 'enabled' | 'autoModelEnabled'>
): boolean {
  return Boolean(provider.enabled) && provider.autoModelEnabled !== false
}

/**
 * Normalize a provider's configured 0-based Auto model index against its effective model list.
 * Defaults to 0 (the 1st model in the list) and clamps safely to [0, modelCount - 1].
 */
export function getNormalizedAutoModelIndex(
  autoModelIndex: number | undefined,
  modelCount: number
): number {
  if (modelCount <= 0) {
    return 0
  }
  if (typeof autoModelIndex !== 'number' || !Number.isFinite(autoModelIndex)) {
    return 0
  }
  const intIndex = Math.floor(autoModelIndex)
  if (intIndex < 0) return 0
  if (intIndex >= modelCount) return modelCount - 1
  return intIndex
}

/**
 * Resolve the target model for a provider when handling an `auto` request.
 */
export function resolveProviderAutoModel(
  provider: Pick<Provider, 'autoModelIndex'>,
  effectiveModels: EffectiveModel[]
): EffectiveModel | null {
  if (!Array.isArray(effectiveModels) || effectiveModels.length === 0) {
    return null
  }
  const index = getNormalizedAutoModelIndex(provider.autoModelIndex, effectiveModels.length)
  return effectiveModels[index] ?? effectiveModels[0] ?? null
}

/**
 * Interleave candidates across distinct providers so round-robin selection
 * disperses requests across different channels AND different accounts:
 *   [A1, A2, A3, B1, B2, C1] -> [A1, B1, C1, A2, B2, A3]
 */
export function interleaveCandidatesByProvider<T extends { provider: { id: string } }>(
  candidates: T[]
): T[] {
  if (candidates.length <= 1) {
    return candidates
  }

  const buckets = new Map<string, T[]>()
  const providerOrder: string[] = []

  for (const candidate of candidates) {
    const pid = candidate.provider.id
    let bucket = buckets.get(pid)
    if (!bucket) {
      bucket = []
      buckets.set(pid, bucket)
      providerOrder.push(pid)
    }
    bucket.push(candidate)
  }

  const interleaved: T[] = []
  let maxDepth = 0
  for (const bucket of buckets.values()) {
    if (bucket.length > maxDepth) {
      maxDepth = bucket.length
    }
  }

  for (let depth = 0; depth < maxDepth; depth++) {
    for (const pid of providerOrder) {
      const bucket = buckets.get(pid)!
      if (depth < bucket.length) {
        interleaved.push(bucket[depth])
      }
    }
  }

  return interleaved
}
