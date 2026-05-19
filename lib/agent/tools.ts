import type { ToolDefinition, ToolResult, DocType } from './types'
import { buildTechAgreementPrompt, buildFunctionalSpecPrompt, buildQCAPrompt } from '@/lib/ai/prompts'
import { validateDocument } from '@/lib/harness/validators'
import { parseAIContent } from '@/lib/docx/parser'
import { buildDocx } from '@/lib/docx/builder'
import type { AIConfig, Project } from '@/types'
import {
  recordPrompt,
  recordTemplate,
  recordError,
  updateStats,
  getPreventionHints,
} from './experience-db'

function extractErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options: {
    maxRetries: number
    baseMs: number
    maxMs: number
    isRetryable: (error: unknown) => boolean
  },
): Promise<T> {
  let lastError: unknown
  for (let attempt = 0; attempt <= options.maxRetries; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      if (attempt < options.maxRetries && options.isRetryable(error)) {
        const delay = Math.min(options.baseMs * Math.pow(2, attempt), options.maxMs)
        await new Promise((resolve) => setTimeout(resolve, delay))
      }
    }
  }
  throw lastError
}

const PROMPT_BUILDERS: Record<DocType, (project: Project) => { system: string; user: string }> = {
  techAgreement: (project) => buildTechAgreementPrompt(project),
  reqSpec: (project) => buildFunctionalSpecPrompt(project),
  qca: (project) => buildQCAPrompt(project),
}

async function callAI(
  system: string,
  user: string,
  aiConfig: AIConfig | undefined,
  backoffConfig?: { baseMs: number; maxMs: number },
): Promise<string> {
  if (!aiConfig?.apiUrl || !aiConfig?.apiKey) {
    throw new Error('AI 未配置：请先填写 API 地址和 API Key')
  }

  const baseMs = backoffConfig?.baseMs ?? 1000
  const maxMs = backoffConfig?.maxMs ?? 16000

  return retryWithBackoff(
    async () => {
      const messages = [
        { role: 'system' as const, content: system },
        { role: 'user' as const, content: user },
      ]
      const fullText = aiConfig.protocol === 'anthropic'
        ? await callAnthropicAPI(aiConfig, messages)
        : await callOpenAIAPI(aiConfig, messages)
      return fullText
    },
    {
      maxRetries: 3,
      baseMs,
      maxMs,
      isRetryable: (error) => {
        const message = extractErrorMessage(error)
        return /timeout|fetch|network|aborted|ECONNRESET|ECONNREFUSED|连接|超时/i.test(message)
      },
    },
  )
}

async function callOpenAIAPI(
  aiConfig: AIConfig,
  messages: { role: string; content: string }[],
): Promise<string> {
  const isApiKeyStyle = aiConfig.apiKeyStyle === 'api-key'
  const tokenParam = isApiKeyStyle ? 'max_completion_tokens' : 'max_tokens'

  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (isApiKeyStyle) {
    headers['api-key'] = aiConfig.apiKey
  } else {
    headers['Authorization'] = `Bearer ${aiConfig.apiKey}`
  }

  const res = await fetch(aiConfig.apiUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: aiConfig.model,
      [tokenParam]: aiConfig.maxTokens,
      stream: true,
      messages,
      thinking: { type: 'disabled' },
    }),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`OpenAI API 错误 (${res.status}): ${err}`)
  }

  return readSSEStream(res)
}

async function callAnthropicAPI(
  aiConfig: AIConfig,
  messages: { role: string; content: string }[],
): Promise<string> {
  const systemMsg = messages.find((m) => m.role === 'system')
  const nonSystemMsgs = messages.filter((m) => m.role !== 'system')

  const res = await fetch(aiConfig.apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${aiConfig.apiKey}`,
    },
    body: JSON.stringify({
      model: aiConfig.model,
      max_tokens: aiConfig.maxTokens,
      stream: true,
      system: systemMsg?.content ?? '',
      messages: nonSystemMsgs,
    }),
  })

  if (!res.ok) {
    const err = await res.text()
    throw new Error(`Anthropic API 错误 (${res.status}): ${err}`)
  }

  return readAnthropicSSEStream(res)
}

async function readSSEStream(res: Response): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) throw new Error('无法读取响应流')

  const decoder = new TextDecoder()
  let buffer = ''
  let fullText = ''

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
      if (data === '[DONE]') return fullText

      try {
        const parsed = JSON.parse(data)
        const content = parsed.choices?.[0]?.delta?.content
        if (content) fullText += content
      } catch {
        // Skip unparseable lines
      }
    }
  }

  return fullText
}

async function readAnthropicSSEStream(res: Response): Promise<string> {
  const reader = res.body?.getReader()
  if (!reader) throw new Error('无法读取响应流')

  const decoder = new TextDecoder()
  let buffer = ''
  let fullText = ''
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
            if (content) fullText += content
          }
        } catch {
          // Skip unparseable lines
        }
      }

      if (currentEvent === 'message_stop') {
        return fullText
      }
    }
  }

  return fullText
}

const generateDocTool: ToolDefinition = {
  name: 'generate_doc',
  description: 'Generate a document of the specified type for a project.',
  execute: async (input): Promise<ToolResult> => {
    try {
      const project = input.project as Project
      const docType = input.docType as DocType

      if (!project || !docType) {
        return {
          success: false,
          error: { code: 'INVALID_INPUT', message: 'project and docType required', retryable: false },
        }
      }

      const builder = PROMPT_BUILDERS[docType]
      if (!builder) {
        return {
          success: false,
          error: { code: 'UNKNOWN_DOC_TYPE', message: `Unknown doc type: ${docType}`, retryable: false },
        }
      }

      const { system, user } = builder(project)

      // Level 3 experience injection: add prevention hints from error history
      const hints = getPreventionHints(docType)
      const experienceContext = hints.length > 0 ? hints.join('\n') : ''

      // Level 2 self-healing: add corrective feedback from previous round
      const feedbackContext = input.feedbackContext as string | undefined

      let adjustedUser = user
      if (experienceContext) {
        adjustedUser = `${adjustedUser}\n\n${experienceContext}`
      }
      if (feedbackContext) {
        adjustedUser = `${adjustedUser}\n\n注意：上次生成存在以下问题，请修正：\n${feedbackContext}`
      }

      const rawText = await callAI(system, adjustedUser, input.aiConfig as AIConfig | undefined)

      if (!rawText || rawText.trim().length === 0) {
        return {
          success: false,
          error: { code: 'EMPTY_RESPONSE', message: 'AI returned empty response', retryable: true },
        }
      }

      return { success: true, data: { rawText, docType, projectId: project.id, systemPrompt: system, userPrompt: adjustedUser } }
    } catch (error) {
      const message = extractErrorMessage(error)
      const retryable = /timeout|fetch|network|aborted/i.test(message)
      return {
        success: false,
        error: { code: 'AI_CALL_FAILED', message, retryable },
      }
    }
  },
}

const validateDocTool: ToolDefinition = {
  name: 'validate_doc',
  description: 'Validate generated document text against structural requirements.',
  execute: async (input): Promise<ToolResult> => {
    try {
      const rawText = input.rawText as string
      const docType = input.docType as DocType

      if (!rawText || !docType) {
        return {
          success: false,
          error: { code: 'INVALID_INPUT', message: 'rawText and docType required', retryable: false },
        }
      }

      const parsed = parseAIContent(rawText)
      const validation = validateDocument(parsed, docType)

      const isValid = validation.errorMessage === ''
      return {
        success: isValid,
        data: {
          parsed,
          validation,
          rawText,
          docType,
        },
        error: isValid
          ? undefined
          : {
              code: 'VALIDATION_FAILED',
              message: validation.errorMessage,
              retryable: true,
              details: validation.result,
            },
      }
    } catch (error) {
      return {
        success: false,
        error: { code: 'PARSE_ERROR', message: extractErrorMessage(error), retryable: false },
      }
    }
  },
}

const buildDocxTool: ToolDefinition = {
  name: 'build_docx',
  description: 'Build a Word document from parsed content.',
  execute: async (input): Promise<ToolResult> => {
    try {
      const parsed = input.parsed as ReturnType<typeof parseAIContent>
      const docType = input.docType as DocType
      const projectId = input.projectId as string

      if (!parsed || !docType || !projectId) {
        return {
          success: false,
          error: { code: 'INVALID_INPUT', message: 'parsed, docType, and projectId required', retryable: false },
        }
      }

      const blob = await buildDocx(parsed)
      const blobKey = `${projectId}_${docType}_${Date.now()}`

      return { success: true, data: { blob, blobKey, docType, projectId } }
    } catch (error) {
      return {
        success: false,
        error: { code: 'DOCX_BUILD_FAILED', message: extractErrorMessage(error), retryable: false },
      }
    }
  },
}

const recordExperienceTool: ToolDefinition = {
  name: 'record_experience',
  description: 'Record the outcome of a document generation for future learning.',
  execute: async (input): Promise<ToolResult> => {
    try {
      const docType = input.docType as DocType
      const validationPassed = input.validationPassed as boolean
      const retryCount = (input.retryCount as number) || 0
      const rawText = input.rawText as string
      const promptVersion = (input.promptVersion as number) || 1
      const errorCode = input.errorCode as string | undefined
      const missingChapters = input.missingChapters as string[] | undefined
      const systemPrompt = (input.systemPrompt as string) || 'unknown'
      const userPrompt = (input.userPrompt as string) || 'unknown'

      if (!docType) {
        return {
          success: false,
          error: { code: 'INVALID_INPUT', message: 'docType required', retryable: false },
        }
      }

      // Record prompt effect
      const parsed = rawText ? parseAIContent(rawText) : null
      const chapterCoverage = parsed
        ? parsed.sections.length / Math.max(1, parsed.sections.length + (missingChapters?.length || 0))
        : 0

      recordPrompt({
        docType,
        system: systemPrompt,
        user: userPrompt,
        promptVersion,
        validationPassed,
        retryCount,
        outputLength: rawText?.length || 0,
        chapterCoverage,
      })

      // Record template if validation passed
      if (validationPassed && parsed) {
        recordTemplate(docType, parsed)
      }

      // Record error if validation failed
      if (!validationPassed && errorCode) {
        recordError({
          timestamp: new Date().toISOString(),
          errorCode,
          docType,
          missingChapters,
        })
      }

      // Update stats
      updateStats(docType, validationPassed, retryCount, errorCode)

      return { success: true, data: { recorded: true } }
    } catch (error) {
      return {
        success: false,
        error: { code: 'RECORD_FAILED', message: extractErrorMessage(error), retryable: false },
      }
    }
  },
}

export const ALL_TOOLS: ToolDefinition[] = [generateDocTool, validateDocTool, buildDocxTool, recordExperienceTool]

export function getTool(name: string): ToolDefinition | undefined {
  return ALL_TOOLS.find((t) => t.name === name)
}
