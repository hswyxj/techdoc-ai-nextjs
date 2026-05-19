import { NextRequest } from 'next/server'
import type { SSEMessage } from '@/lib/ai/types'

interface RequestBody {
  protocol: 'openai' | 'anthropic'
  apiUrl: string
  apiKey: string
  model: string
  maxTokens: number
  apiKeyStyle?: 'bearer' | 'api-key'
  messages: { role: string; content: string }[]
  timeout?: number
}

function encodeSSE(message: SSEMessage): string {
  return `data: ${JSON.stringify(message)}\n\n`
}

export async function POST(req: NextRequest): Promise<Response> {
  const encoder = new TextEncoder()

  try {
    const body: RequestBody = await req.json()
    const { protocol, apiUrl, apiKey, model, maxTokens, apiKeyStyle, messages, timeout } = body

    if (!apiUrl || !apiKey) {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue(encoder.encode(encodeSSE({ type: 'error', message: '缺少 apiUrl 或 apiKey' })))
          controller.close()
        },
      })
      return new Response(stream, {
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          'Connection': 'keep-alive',
        },
      })
    }

    const stream = new ReadableStream({
      async start(controller) {
        const send = (msg: SSEMessage) => {
          controller.enqueue(encoder.encode(encodeSSE(msg)))
        }

        // AbortController for upstream AI API timeout
        const upstreamController = new AbortController()
        const upstreamTimeoutMs = timeout ?? (protocol === 'anthropic' ? 180000 : 90000)
        const upstreamTimeout = setTimeout(() => upstreamController.abort(), upstreamTimeoutMs)

        // Detect client disconnect
        req.signal.addEventListener('abort', () => {
          upstreamController.abort()
          try {
            controller.close()
          } catch {
            // Controller may already be closed
          }
        })

        try {
          if (protocol === 'anthropic') {
            await streamAnthropic(send, apiUrl, apiKey, model, maxTokens, messages, upstreamController.signal)
          } else {
            await streamOpenAI(send, apiUrl, apiKey, model, maxTokens, apiKeyStyle, messages, upstreamController.signal)
          }
          send({ type: 'done', content: '' })
        } catch (err: unknown) {
          if (err instanceof Error && err.name === 'AbortError') {
            send({ type: 'error', message: '请求超时或客户端断开' })
          } else {
            const message = err instanceof Error ? err.message : 'Unknown error'
            send({ type: 'error', message })
          }
        } finally {
          clearTimeout(upstreamTimeout)
          try {
            controller.close()
          } catch {
            // Controller may already be closed
          }
        }
      },
    })

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error'
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(encodeSSE({ type: 'error', message })))
        controller.close()
      },
    })
    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    })
  }
}

async function streamOpenAI(
  send: (msg: SSEMessage) => void,
  apiUrl: string,
  apiKey: string,
  model: string,
  maxTokens: number,
  apiKeyStyle: 'bearer' | 'api-key' | undefined,
  messages: { role: string; content: string }[],
  signal?: AbortSignal
) {
  const isApiKeyStyle = apiKeyStyle === 'api-key'
  const tokenParam = isApiKeyStyle ? 'max_completion_tokens' : 'max_tokens'

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (isApiKeyStyle) {
    headers['api-key'] = apiKey
  } else {
    headers['Authorization'] = `Bearer ${apiKey}`
  }

  const res = await fetch(apiUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model,
      [tokenParam]: maxTokens,
      stream: true,
      messages,
      thinking: {
        type: "disabled"
      }
    }),
    signal,
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`OpenAI API 错误 (${res.status}): ${err}`)
  }

  const reader = res.body?.getReader()
  if (!reader) throw new Error('无法读取响应流')

  const decoder = new TextDecoder()
  let buffer = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed || !trimmed.startsWith('data: ')) continue

      const data = trimmed.slice(6)
      if (data === '[DONE]') return

      try {
        const parsed = JSON.parse(data)
        const content = parsed.choices?.[0]?.delta?.content
        if (content) {
          send({ type: 'chunk', content })
        }
      } catch (parseErr) {
        console.warn('上游 OpenAI SSE 数据解析失败:', parseErr, '原始数据:', data)
      }
    }
  }
}

async function streamAnthropic(
  send: (msg: SSEMessage) => void,
  apiUrl: string,
  apiKey: string,
  model: string,
  maxTokens: number,
  messages: { role: string; content: string }[],
  signal?: AbortSignal
) {
  const systemMsg = messages.find((m) => m.role === 'system')
  const nonSystemMsgs = messages.filter((m) => m.role !== 'system')

  const res = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      "Authorization": `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model,
      max_tokens: maxTokens,
      stream: true,
      system: systemMsg?.content ?? '',
      messages: nonSystemMsgs,
    }),
    signal,
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Anthropic API 错误 (${res.status}): ${err}`)
  }

  const reader = res.body?.getReader()
  if (!reader) throw new Error('无法读取响应流')

  const decoder = new TextDecoder()
  let buffer = ''
  let currentEvent = ''
  let currentBlockType = ''

  while (true) {
    const { done, value } = await reader.read()
    if (done) break

    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''

    for (const line of lines) {
      const trimmed = line.trim()

      if (trimmed.startsWith('event: ')) {
        currentEvent = trimmed.slice(7)
        continue
      }

      if (trimmed.startsWith('data: ')) {
        try {
          const parsed = JSON.parse(trimmed.slice(6))

          if (currentEvent === 'content_block_start') {
            currentBlockType = parsed.content_block?.type ?? ''
          }

          if (currentEvent === 'content_block_delta' && currentBlockType === 'text') {
            const content = parsed.delta?.text
            if (content) {
              send({ type: 'chunk', content })
            }
          }
        } catch (parseErr) {
          console.warn('上游 Anthropic SSE 数据解析失败:', parseErr, '原始数据:', trimmed.slice(6))
        }
      }

      if (currentEvent === 'message_stop') {
        return
      }
    }
  }
}
