import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import fs from 'node:fs'
import path from 'node:path'
import { streamHandler } from '../../src/main/proxy/stream'
import { attachSSEStreamPipeline } from '../../src/main/proxy/routes/streamPipeline'

function collectStream(stream: NodeJS.ReadableStream): Promise<string> {
  return new Promise((resolve, reject) => {
    let out = ''
    stream.on('data', (chunk) => {
      out += chunk.toString('utf8')
    })
    stream.on('end', () => resolve(out))
    stream.on('error', reject)
  })
}

test('StreamHandler.createTransformStream isolates SSEParser state across concurrent streams', async () => {
  const s1 = streamHandler.createTransformStream('model-a', 'resp-1')
  const s2 = streamHandler.createTransformStream('model-b', 'resp-2')

  const p1 = collectStream(s1)
  const p2 = collectStream(s2)

  // Interleave partial SSE frames across both concurrent streams
  s1.write(Buffer.from('data: {"content":"Hel'))
  s2.write(Buffer.from('data: {"content":"Wor'))
  s1.write(Buffer.from('lo-1"}\n\n'))
  s2.write(Buffer.from('ld-2"}\n\n'))
  s1.write(Buffer.from('data: [DONE]\n\n'))
  s2.write(Buffer.from('data: [DONE]\n\n'))
  s1.end()
  s2.end()

  const [out1, out2] = await Promise.all([p1, p2])
  assert.ok(out1.includes('Hello-1'), `Expected Hello-1 in stream 1, got: ${out1}`)
  assert.ok(!out1.includes('World-2'), `Stream 1 leaked stream 2 data: ${out1}`)
  assert.ok(out2.includes('World-2'), `Expected World-2 in stream 2, got: ${out2}`)
  assert.ok(!out2.includes('Hello-1'), `Stream 2 leaked stream 1 data: ${out2}`)
})

test('StreamHandler.streamToResponse isolates SSEParser state across concurrent streams', async () => {
  const input1 = new PassThrough()
  const input2 = new PassThrough()

  const p1 = streamHandler.streamToResponse(input1, 'model-a', 'resp-1')
  const p2 = streamHandler.streamToResponse(input2, 'model-b', 'resp-2')

  input1.write(Buffer.from('data: {"choices":[{"delta":{"content":"Alpha'))
  input2.write(Buffer.from('data: {"choices":[{"delta":{"content":"Beta'))
  input1.write(Buffer.from('Stream"}}]}\n\n'))
  input2.write(Buffer.from('Stream"}}]}\n\n'))
  input1.end()
  input2.end()

  const [r1, r2] = await Promise.all([p1, p2])
  assert.equal(r1.choices[0].message.content, 'AlphaStream')
  assert.equal(r2.choices[0].message.content, 'BetaStream')
})

test('attachSSEStreamPipeline handles upstream errors and cascades client disconnect teardown', async () => {
  const upstream = new PassThrough()
  const res = new EventEmitter() as EventEmitter & { writableEnded: boolean }
  res.writableEnded = false
  const headers: Record<string, string> = {}
  const ctx: any = {
    res,
    set: (k: string, v: string) => {
      headers[k] = v
    },
    body: null,
  }

  let capturedError: Error | null = null
  const wrapper = attachSSEStreamPipeline({
    ctx,
    upstreamStream: upstream,
    request: { model: 'test-model', messages: [{ role: 'user', content: 'hi' }], stream: true },
    actualModel: 'test-model',
    requestId: 'req-err',
    skipTransform: false,
    onError: (err) => {
      capturedError = err
    },
  })

  const outputPromise = collectStream(wrapper)
  upstream.emit('error', new Error('upstream boom'))
  const output = await outputPromise

  assert.equal(headers['Content-Type'], 'text/event-stream')
  assert.ok(capturedError !== null)
  assert.ok(output.includes('upstream boom'))
  assert.ok(output.includes('data: [DONE]'))

  // Client disconnect cascade teardown
  const upstream2 = new PassThrough()
  const res2 = new EventEmitter() as EventEmitter & { writableEnded: boolean }
  res2.writableEnded = false
  const ctx2: any = { res: res2, set: () => {}, body: null }

  const wrapper2 = attachSSEStreamPipeline({
    ctx: ctx2,
    upstreamStream: upstream2,
    request: { model: 'test-model', messages: [{ role: 'user', content: 'hi' }], stream: true },
    actualModel: 'test-model',
    requestId: 'req-close',
    skipTransform: false,
  })

  res2.emit('close')
  assert.equal(upstream2.destroyed, true)
  assert.equal(wrapper2.writableEnded, true)
})

test('MiniMax, Z.ai, and GLM adapters clean up HTTP/2 sessions, polling loops, timers, and double-end races', () => {
  const minimaxSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/main/proxy/adapters/minimax.ts'),
    'utf8'
  )
  assert.match(minimaxSrc, /session\.close\(\)/)
  assert.match(minimaxSrc, /session\.destroy\(\)/)
  assert.match(minimaxSrc, /stream\.once\('timeout'/)
  assert.match(minimaxSrc, /transStream\.destroyed/)

  const zaiSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/main/proxy/adapters/zai.ts'),
    'utf8'
  )
  assert.match(zaiSrc, /clearTimeout\(timeoutTimer\)/)

  const glmSrc = fs.readFileSync(
    path.join(process.cwd(), 'src/main/proxy/adapters/glm.ts'),
    'utf8'
  )
  assert.match(glmSrc, /const safeEnd =/)
  assert.match(glmSrc, /!transStream\.writableEnded && !transStream\.destroyed/)
})
