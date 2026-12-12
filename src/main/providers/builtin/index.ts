import deepseekConfig from './deepseek.ts'
import doubaoConfig from './doubao.ts'
import glmConfig from './glm.ts'
import kimiConfig from './kimi.ts'
import longcatConfig from './longcat.ts'
import minimaxConfig from './minimax.ts'
import mimoConfig from './mimo.ts'
import modelscopeConfig from './modelscope.ts'
import perplexityConfig from './perplexity.ts'
import qoderConfig from './qoder.ts'
import quworkConfig from './quwork.ts'
import qwenConfig from './qwen.ts'
import qwenAiConfig from './qwen-ai.ts'
import traeConfig from './trae.ts'
import workbuddyConfig from './workbuddy.ts'
import zaiConfig from './zai.ts'
import type { BuiltinProviderConfig } from '../../store/types.ts'

export const builtinProviders: BuiltinProviderConfig[] = [
  deepseekConfig,
  glmConfig,
  kimiConfig,
  minimaxConfig,
  mimoConfig,
  perplexityConfig,
  qwenConfig,
  qwenAiConfig,
  zaiConfig,
  modelscopeConfig,
  longcatConfig,
  quworkConfig,
  workbuddyConfig,
  traeConfig,
  qoderConfig,
  doubaoConfig,
]

export const builtinProviderMap: Record<string, BuiltinProviderConfig> = {
  deepseek: deepseekConfig,
  glm: glmConfig,
  kimi: kimiConfig,
  minimax: minimaxConfig,
  mimo: mimoConfig,
  perplexity: perplexityConfig,
  qwen: qwenConfig,
  'qwen-ai': qwenAiConfig,
  zai: zaiConfig,
  modelscope: modelscopeConfig,
  longcat: longcatConfig,
  quwork: quworkConfig,
  workbuddy: workbuddyConfig,
  trae: traeConfig,
  qoder: qoderConfig,
  doubao: doubaoConfig,
}

export function getBuiltinProvider(id: string): BuiltinProviderConfig | undefined {
  return builtinProviderMap[id]
}

export function getBuiltinProviders(): BuiltinProviderConfig[] {
  return builtinProviders
}

export {
  deepseekConfig,
  doubaoConfig,
  glmConfig,
  kimiConfig,
  longcatConfig,
  minimaxConfig,
  mimoConfig,
  modelscopeConfig,
  perplexityConfig,
  qoderConfig,
  quworkConfig,
  qwenConfig,
  qwenAiConfig,
  traeConfig,
  workbuddyConfig,
  zaiConfig,
}

export default builtinProviders
