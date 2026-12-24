import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  createUsageTrackingStream,
  ensureResponseUsage,
  estimateCompletionTokens,
  estimatePromptTokens,
  estimateTextTokens,
  isPlaceholderUsage,
  resolveTokenUsage,
} from '../../src/main/proxy/utils/tokenUsage'

async function runUsageStream(
  chunks: string[],
  request: any,
  model = 'deepseek-chat',
  requestId = 'chatcmpl-test'
): Promise<string> {
  const source = new PassThrough()
  const tracker = createUsageTrackingStream({ request, model, requestId })
  const output: string[] = []

  const done = new Promise<string>((resolve, reject) => {
    tracker.on('data', (chunk: Buffer | string) => {
      output.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'))
    })
    tracker.on('end', () => resolve(output.join('')))
    tracker.on('error', reject)
  })

  source.pipe(tracker)
  for (const chunk of chunks) {
    source.write(chunk)
  }
  source.end()
  return done
}

test('estimateTextTokens & estimatePromptTokens produce realistic non-1 counts for CJK, English, multimodal, and tools', () => {
  assert.equal(estimateTextTokens(''), 0)
  assert.equal(estimateTextTokens(null), 0)

  const enTokens = estimateTextTokens('Hello world, this is a test message for Quota2API token accounting.')
  assert.ok(enTokens >= 12 && enTokens <= 25, `unexpected English token estimate: ${enTokens}`)

  const zhTokens = estimateTextTokens('你好，请帮我总结一下这篇关于人工智能和大语言模型架构的技术文章。')
  assert.ok(zhTokens >= 15 && zhTokens <= 35, `unexpected Chinese token estimate: ${zhTokens}`)

  const promptTokens = estimatePromptTokens({
    messages: [
      { role: 'system', content: 'You are a helpful coding assistant.' },
      {
        role: 'user',
        content: [
          { type: 'text', text: '请分析这张架构图并给出优化建议' },
          { type: 'image_url', image_url: { url: 'https://example.com/arch.png', detail: 'low' } },
        ],
      },
    ],
    tools: [
      {
        type: 'function',
        function: {
          name: 'search_docs',
          description: 'Search internal documentation',
          parameters: { type: 'object', properties: { query: { type: 'string' } } },
        },
      },
    ],
  })

  assert.ok(promptTokens > 100, `expected multimodal+tools prompt tokens > 100, got ${promptTokens}`)
})

test('resolveTokenUsage replaces hardcoded 1/1/2 placeholders, splits total-only counts, and preserves genuine upstream usage', () => {
  assert.equal(isPlaceholderUsage({ prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 }, 40, 25), true)
  assert.equal(isPlaceholderUsage({ prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 }, 40, 25), true)
  assert.equal(isPlaceholderUsage({ prompt_tokens: 120, completion_tokens: 80, total_tokens: 200 }, 110, 75), false)

  // Placeholder 1/1/2 -> replaced by real estimates
  const replaced = resolveTokenUsage(
    { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    42,
    68
  )
  assert.deepEqual(replaced, {
    prompt_tokens: 42,
    completion_tokens: 68,
    total_tokens: 110,
  })

  // DeepSeek-style total-only usage -> split proportionally so prompt + completion === total
  const split = resolveTokenUsage(
    { prompt_tokens: 0, completion_tokens: 0, total_tokens: 300 },
    100,
    200
  )
  assert.equal(split.total_tokens, 300)
  assert.equal(split.prompt_tokens + split.completion_tokens, 300)
  assert.equal(split.prompt_tokens, 100)
  assert.equal(split.completion_tokens, 200)

  // Genuine upstream usage -> preserved verbatim
  const genuine = resolveTokenUsage(
    { prompt_tokens: 512, completion_tokens: 256, total_tokens: 768 },
    480,
    240
  )
  assert.deepEqual(genuine, {
    prompt_tokens: 512,
    completion_tokens: 256,
    total_tokens: 768,
  })
})

test('ensureResponseUsage populates accurate usage on non-streaming responses including reasoning and tool calls', () => {
  const req = {
    messages: [
      { role: 'user' as const, content: '帮我查一下今天北京和上海的天气，并对比两地温差。' },
    ],
  }
  const resp = ensureResponseUsage(
    {
      id: 'chatcmpl-1',
      object: 'chat.completion',
      created: 1700000000,
      model: 'deepseek-reasoner',
      choices: [
        {
          index: 0,
          message: {
            role: 'assistant',
            reasoning_content: '需要先调用天气查询工具获取北京和上海的实时气温数据，然后做差值计算。',
            content: '北京今天晴，气温 12°C；上海今天多云，气温 18°C，两地温差约 6°C。',
          },
          finish_reason: 'stop',
        },
      ],
      usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
    },
    req
  )

  assert.ok(resp.usage.prompt_tokens > 10, `expected prompt_tokens > 10, got ${resp.usage.prompt_tokens}`)
  assert.ok(resp.usage.completion_tokens > 30, `expected completion_tokens > 30, got ${resp.usage.completion_tokens}`)
  assert.equal(resp.usage.total_tokens, resp.usage.prompt_tokens + resp.usage.completion_tokens)

  const toolCompletion = estimateCompletionTokens({
    content: null,
    toolCalls: [
      { function: { name: 'get_weather', arguments: '{"city":"Beijing","unit":"celsius"}' } },
    ],
  })
  assert.ok(toolCompletion > 10, `expected toolCompletion > 10, got ${toolCompletion}`)
})

test('createUsageTrackingStream emits accurate usage before [DONE], replaces 1/1/2 placeholders, and handles split chunks', async () => {
  const request = {
    messages: [{ role: 'user', content: '请用简洁的中文解释什么是量子纠缠？' }],
  }

  // Case 1: Stream without usage (split across arbitrary chunk boundaries)
  const chunk1 = `data: ${JSON.stringify({
    id: 'chatcmpl-s1',
    object: 'chat.completion.chunk',
    created: 1700000001,
    model: 'deepseek-chat',
    choices: [{ index: 0, delta: { role: 'assistant', content: '量子纠缠是量子力学中的一种非局域关联现象，' }, finish_reason: null }],
  })}\n\n`
  const chunk2 = `data: ${JSON.stringify({
    id: 'chatcmpl-s1',
    object: 'chat.completion.chunk',
    created: 1700000001,
    model: 'deepseek-chat',
    choices: [{ index: 0, delta: { content: '两个或多个粒子即使相距遥远也会保持瞬时关联状态。' }, finish_reason: null }],
  })}\n\ndata: ${JSON.stringify({
    id: 'chatcmpl-s1',
    object: 'chat.completion.chunk',
    created: 1700000001,
    model: 'deepseek-chat',
    choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
  })}\n\ndata: [DONE]\n\n`

  // Intentionally split chunk1 in the middle of JSON
  const rawOut = await runUsageStream([chunk1.slice(0, 40), chunk1.slice(40), chunk2], request)
  const events = rawOut
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())

  assert.equal(events[events.length - 1], '[DONE]')
  const usageEvent = JSON.parse(events[events.length - 2])
  assert.deepEqual(usageEvent.choices, [])
  assert.ok(usageEvent.usage.prompt_tokens > 10)
  assert.ok(usageEvent.usage.completion_tokens > 20)
  assert.equal(usageEvent.usage.total_tokens, usageEvent.usage.prompt_tokens + usageEvent.usage.completion_tokens)

  // Case 2: Stream with hardcoded 1/1/2 placeholder on finish chunk -> replaced in-place
  const placeholderOut = await runUsageStream(
    [
      `data: ${JSON.stringify({
        id: 'chatcmpl-s2',
        object: 'chat.completion.chunk',
        created: 1700000002,
        model: 'glm-4',
        choices: [{ index: 0, delta: { content: '这是一段来自智谱清言的流式测试回复内容。' }, finish_reason: null }],
      })}\n\n`,
      `data: ${JSON.stringify({
        id: 'chatcmpl-s2',
        object: 'chat.completion.chunk',
        created: 1700000002,
        model: 'glm-4',
        choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
      })}\n\n`,
      'data: [DONE]\n\n',
    ],
    request,
    'glm-4'
  )
  const placeholderEvents = placeholderOut
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('data:') && l !== 'data: [DONE]')
    .map((l) => JSON.parse(l.slice(5).trim()))
  const finalChunk = placeholderEvents[placeholderEvents.length - 1]
  assert.ok(finalChunk.usage.prompt_tokens > 10)
  assert.ok(finalChunk.usage.completion_tokens > 10)
  assert.equal(finalChunk.usage.total_tokens, finalChunk.usage.prompt_tokens + finalChunk.usage.completion_tokens)

  // Case 3: stream_options.include_usage === false -> no usage emitted
  const disabledOut = await runUsageStream(
    [chunk1, chunk2],
    { ...request, stream_options: { include_usage: false } }
  )
  assert.equal(disabledOut.includes('"usage"'), false)
})

test('no built-in proxy adapter hardcodes placeholder prompt_tokens: 1', () => {
  const adaptersDir = join(process.cwd(), 'src/main/proxy/adapters')
  const files = readdirSync(adaptersDir).filter((f) => f.endsWith('.ts'))
  for (const file of files) {
    const source = readFileSync(join(adaptersDir, file), 'utf8')
    assert.equal(
      source.includes('prompt_tokens: 1'),
      false,
      `Adapter ${file} still contains hardcoded placeholder prompt_tokens: 1`
    )
  }
})
