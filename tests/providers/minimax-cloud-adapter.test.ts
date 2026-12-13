import test from 'node:test'
import assert from 'node:assert/strict'
import { PassThrough } from 'node:stream'
import {
  buildMiniMaxCloudSignedRequest,
  createMiniMaxCloudStreamTransform,
  collectMiniMaxCloudResponse,
} from '../../src/main/proxy/adapters/minimax.ts'

test('buildMiniMaxCloudSignedRequest builds deterministic x-signature for GET and POST', () => {
  const getReq = buildMiniMaxCloudSignedRequest({
    baseUrl: 'https://agent.minimax.cn',
    path: '/minimax-cloud/api/v1/agent',
    token: 'fake-jwt-token',
    userId: '100001',
    now: 1797167610000,
  })
  assert.equal(getReq.headers['x-timestamp'], '1797167610')
  assert.equal(getReq.headers['x-signature'], '67026d686693b5de9821e57ef3142ae6')
  assert.equal(getReq.headers.token, 'fake-jwt-token')
  assert.equal(getReq.headers['Accept-Encoding'], 'gzip, deflate, br')
  assert.equal(getReq.url.includes('https://agent.minimax.cn/minimax-cloud/api/v1/agent?'), true)

  const postBody = {
    model: {
      provider_id: 'minimax',
      model_id: 'MiniMax-M4',
      reasoning: true,
      thinking: { effort: 'default' },
      context_limit: 400000,
    },
  }
  const postReq = buildMiniMaxCloudSignedRequest({
    baseUrl: 'https://agent.minimax.cn',
    path: '/minimax-cloud/api/v1/agent/404386703589836/session',
    token: 'fake-jwt-token',
    userId: '100001',
    body: postBody,
    now: 1797167963000,
  })
  assert.equal(postReq.headers['x-timestamp'], '1797167963')
  assert.equal(postReq.headers['x-signature'], 'b320e2c2652b4d94e2aa13931f57357a')
  assert.equal(postReq.bodyJson, JSON.stringify(postBody))
})

test('createMiniMaxCloudStreamTransform converts type 6 thinking/content chunks into OpenAI SSE', async () => {
  const source = new PassThrough()
  const out = createMiniMaxCloudStreamTransform(source, 'MiniMax-M4', 'sess-123')

  const collected: string[] = []
  out.on('data', (chunk) => {
    collected.push(typeof chunk === 'string' ? chunk : chunk.toString('utf8'))
  })

  const done = new Promise<void>((resolve) => out.on('end', () => resolve()))

  source.write('data:{"type":10}\n\n')
  source.write('data:{"type":6,"agent_message_chunk":{"thinking_content":"Step 1","chunk_index":0}}\n\n')
  source.write('data:{"type":6,"agent_message_chunk":{"msg_content":"Hello ","chunk_index":1}}\n\n')
  source.write('data:{"type":6,"agent_message_chunk":{"msg_content":"world!","chunk_index":2}}\n\n')
  source.write('data:{"type":6,"agent_message_chunk":{"finish":true,"finish_reason":"stop","chunk_index":3}}\n\n')
  source.end()

  await done

  const raw = collected.join('')
  assert.equal(raw.includes('data: [DONE]'), true)

  const jsonLines = raw
    .split('\n')
    .filter((l) => l.startsWith('data: ') && l !== 'data: [DONE]')
    .map((l) => JSON.parse(l.slice(6)))

  const reasoning = jsonLines.map((c) => c.choices?.[0]?.delta?.reasoning_content || '').join('')
  const content = jsonLines.map((c) => c.choices?.[0]?.delta?.content || '').join('')
  const lastFinish = jsonLines[jsonLines.length - 1]?.choices?.[0]?.finish_reason

  assert.equal(reasoning, 'Step 1')
  assert.equal(content, 'Hello world!')
  assert.equal(lastFinish, 'stop')
})

test('collectMiniMaxCloudResponse assembles non-stream completion with reasoning and usage', async () => {
  const source = new PassThrough()
  const resultPromise = collectMiniMaxCloudResponse(source, 'MiniMax-M4', 'sess-456')

  source.write('data:{"type":6,"agent_message_chunk":{"thinking_content":"Plan A"}}\n\n')
  source.write('data:{"type":6,"agent_message_chunk":{"msg_content":"Final answer"}}\n\n')
  source.write(
    'data:{"type":2,"agent_message":{"role":"assistant","msg_content":"Final answer","thinking_content":"Plan A","finish_reason":"stop","usage":{"input_tokens":120,"output_tokens":45,"total_tokens":165}}}\n\n'
  )
  source.end()

  const result = await resultPromise
  assert.equal(result.id, 'sess-456')
  assert.equal(result.model, 'MiniMax-M4')
  assert.equal(result.choices[0].message.content, 'Final answer')
  assert.equal(result.choices[0].message.reasoning_content, 'Plan A')
  assert.equal(result.choices[0].finish_reason, 'stop')
  assert.deepEqual(result.usage, {
    prompt_tokens: 120,
    completion_tokens: 45,
    total_tokens: 165,
  })
})
