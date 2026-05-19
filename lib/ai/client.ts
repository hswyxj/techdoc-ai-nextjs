import { useAIConfigStore } from '@/lib/store/ai-config'
import type { Message } from '@/types'
import type { SSEMessage } from '@/lib/ai/types'

export interface RetryConfirmDetails {
  consecutiveFailures: number
  totalRetries: number
  maxTotalRetries: number
}

interface CallAIStreamOptions {
  timeout?: number
  retryCount?: number
  retryDelay?: number
  maxTotalRetries?: number
  onRetryConfirm?: (details: RetryConfirmDetails) => Promise<boolean>
}

function isRetryableError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }

  const retryablePatterns = [
    'BodyStreamBuffer was aborted',
    'aborted',
    'network',
    'fetch failed',
    '连接',
    '超时',
    'timeout',
    'ECONNRESET',
    'ECONNREFUSED',
  ]

  const errorMessage = error.message.toLowerCase()
  return retryablePatterns.some(
    (pattern) => errorMessage.includes(pattern.toLowerCase())
  )
}

function getRetryDelay(attempt: number, baseDelay: number): number {
  return Math.min(baseDelay * Math.pow(2, attempt), 30000)
}

async function* executeStreamRequest(
  messages: Message[],
  timeout: number
): AsyncGenerator<string> {
  const { config } = useAIConfigStore.getState()

  if (!config.apiUrl || !config.apiKey) {
    throw new Error('AI 未配置：请先填写 API 地址和 API Key')
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)

  try {
    const res = await fetch('/api/ai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        protocol: config.protocol,
        apiUrl: config.apiUrl,
        apiKey: config.apiKey,
        model: config.model,
        maxTokens: config.maxTokens,
        apiKeyStyle: config.apiKeyStyle,
        messages,
        timeout,
      }),
      signal: controller.signal,
    })

    if (!res.ok) {
      const data = await res.json().catch(() => null)
      throw new Error(`API 错误 (${res.status}): ${data?.error || res.statusText}`)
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
          const message: SSEMessage = JSON.parse(data)
          if (message.type === 'chunk') {
            yield message.content
          } else if (message.type === 'error') {
            throw new Error(message.message)
          } else if (message.type === 'done') {
            return
          }
        } catch (err) {
          if (err instanceof SyntaxError && err.message.includes('Unexpected end of JSON input')) {
            continue
          }
          console.warn('SSE chunk 解析失败:', err)
        }
      }
    }

    // Process remaining buffer (last line without newline)
    if (buffer.trim().startsWith('data: ')) {
      const data = buffer.trim().slice(6)
      if (data !== '[DONE]') {
        try {
          const message: SSEMessage = JSON.parse(data)
          if (message.type === 'chunk') {
            yield message.content
          } else if (message.type === 'error') {
            throw new Error(message.message)
          }
        } catch {
          // Ignore parse errors on final buffer
        }
      }
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function* callAIStream(
  messages: Message[],
  options?: CallAIStreamOptions
): AsyncGenerator<string> {
  const timeout = options?.timeout ?? 120000
  const maxRetries = options?.retryCount ?? 3
  const maxTotalRetries = options?.maxTotalRetries ?? 10
  const baseDelay = options?.retryDelay ?? 2000

  let consecutiveFailures = 0
  let totalRetries = 0

  while (true) {
    try {
      yield* executeStreamRequest(messages, timeout)
      return
    } catch (error) {
      consecutiveFailures++
      totalRetries++

      if (!isRetryableError(error)) {
        throw error
      }

      if (totalRetries >= maxTotalRetries) {
        throw new Error(`已达到最大重试次数 (${maxTotalRetries})，停止重试`)
      }

      if (consecutiveFailures >= maxRetries) {
        if (options?.onRetryConfirm) {
          const continueRetry = await options.onRetryConfirm({
            consecutiveFailures,
            totalRetries,
            maxTotalRetries,
          })
          if (!continueRetry) {
            throw error
          }
        } else {
          throw error
        }
        consecutiveFailures = 0
      }

      const delay = getRetryDelay(consecutiveFailures - 1, baseDelay)
      console.warn(
        `流式请求失败，${delay / 1000}秒后重试 (连续 ${consecutiveFailures}/${maxRetries}，总计 ${totalRetries}/${maxTotalRetries})`,
        error instanceof Error ? error.message : error
      )
      await new Promise((resolve) => setTimeout(resolve, delay))
    }
  }
}
