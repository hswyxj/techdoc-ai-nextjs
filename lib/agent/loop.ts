import type { AgentTask, AgentLoopConfig, AgentEvent } from './types'
import type { AIConfig, ParsedContent } from '@/types'
import { getTool } from './tools'

const DEFAULT_CONFIG: AgentLoopConfig = {
  maxRounds: 10,
  maxRetries: 1,
  retryDelayMs: 1000,
  backoffBaseMs: 1000,
  backoffMaxMs: 16000,
}

interface LoopResult {
  success: boolean
  output?: string
  blobKey?: string
  blob?: Blob
  error?: string
  events: AgentEvent[]
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export async function runAgentLoop(
  task: AgentTask,
  aiConfig: AIConfig | undefined,
  config: Partial<AgentLoopConfig> = {},
  onEvent?: (event: AgentEvent) => void,
): Promise<LoopResult> {
  const cfg = { ...DEFAULT_CONFIG, ...config }
  const events: AgentEvent[] = []

  function emit(
    type: AgentEvent['type'],
    message: string,
    level: AgentEvent['level'] = 'info',
  ) {
    const event: AgentEvent = {
      type,
      taskId: task.id,
      timestamp: new Date().toISOString(),
      message,
      level,
    }
    events.push(event)
    onEvent?.(event)
  }

  let lastRawText = ''
  let lastSystemPrompt = ''
  let lastUserPrompt = ''
  let generateRetryCount = 0
  let validationFeedback: string | undefined

  for (let round = 0; round < cfg.maxRounds; round++) {
    emit('log', `Round ${round + 1}/${cfg.maxRounds}`)

    // Step 1: Generate document text
    const generateTool = getTool('generate_doc')
    if (!generateTool) {
      emit('log', 'generate_doc tool not found', 'error')
      return { success: false, error: 'generate_doc tool not available', events }
    }

    emit('task_progress', 'Generating document content...')
    const genResult = await generateTool.execute({
      project: task.input.project,
      docType: task.docType,
      feedbackContext: validationFeedback,
      aiConfig,
    })

    if (!genResult.success) {
      emit('log', `Generate failed: ${genResult.error?.message}`, 'error')

      if (genResult.error?.retryable && generateRetryCount < cfg.maxRetries) {
        generateRetryCount++
        emit('log', `Retrying (${generateRetryCount}/${cfg.maxRetries})...`)
        await sleep(cfg.retryDelayMs)
        continue
      }

      return { success: false, error: genResult.error?.message, events }
    }

    lastRawText = (genResult.data as { rawText: string }).rawText
    lastSystemPrompt = (genResult.data as { systemPrompt: string }).systemPrompt
    lastUserPrompt = (genResult.data as { userPrompt: string }).userPrompt
    emit('task_progress', 'Document generated, validating...')

    // Step 2: Validate
    const validateTool = getTool('validate_doc')
    if (!validateTool) {
      emit('log', 'validate_doc tool not found', 'error')
      return { success: false, error: 'validate_doc tool not available', events }
    }

    const valResult = await validateTool.execute({
      rawText: lastRawText,
      docType: task.docType,
    })

    if (valResult.success) {
      emit('task_progress', 'Validation passed, building document...')

      // Step 3: Build docx
      const buildTool = getTool('build_docx')
      if (!buildTool) {
        emit('log', 'build_docx tool not found', 'error')
        return { success: false, error: 'build_docx tool not available', events }
      }

      const buildResult = await buildTool.execute({
        parsed: (valResult.data as { parsed: ParsedContent }).parsed,
        docType: task.docType,
        projectId: (task.input as { projectId: string }).projectId,
      })

      if (buildResult.success) {
        const buildData = buildResult.data as { blobKey: string; blob: Blob }
        const blobKey = buildData.blobKey
        emit('task_completed', `Document built successfully. Blob: ${blobKey}`)

        // Record successful experience
        const recordTool = getTool('record_experience')
        if (recordTool) {
          await recordTool.execute({
            docType: task.docType,
            validationPassed: true,
            retryCount: generateRetryCount,
            rawText: lastRawText,
            promptVersion: 1,
            systemPrompt: lastSystemPrompt,
            userPrompt: lastUserPrompt,
          })
        }

        return { success: true, output: lastRawText, blobKey, blob: buildData.blob, events }
      }

      emit('log', `Build failed: ${buildResult.error?.message}`, 'error')
      return { success: false, error: buildResult.error?.message, events }
    }

    // Validation failed - build feedback for next round (Level 2 self-healing)
    const valErrorDetails = valResult.error?.details as
      | { errors?: string[] }
      | undefined
    const missingChapters = valErrorDetails?.errors || []
    const missingInfo =
      missingChapters.join('、') ||
      valResult.error?.message ||
      '未知错误'
    validationFeedback = `文档验证失败: ${missingInfo}。请在生成时确保修正这些问题，包含所有必要章节。`
    emit(
      'self_healing',
      `Level 2: injecting corrective feedback into prompt (attempt ${round + 2}): ${missingInfo}`,
      'warn',
    )

    // Record validation error for experience learning (C1 fix)
    const recordTool = getTool('record_experience')
    if (recordTool) {
      await recordTool.execute({
        docType: task.docType,
        validationPassed: false,
        retryCount: generateRetryCount,
        rawText: lastRawText,
        promptVersion: 1,
        errorCode: 'VALIDATION_CHAPTER_MISSING',
        missingChapters: missingChapters.length > 0 ? missingChapters : undefined,
        systemPrompt: lastSystemPrompt,
        userPrompt: lastUserPrompt,
      })
    }
  }

  // Record failure experience
  const recordTool = getTool('record_experience')
  if (recordTool) {
    await recordTool.execute({
      docType: task.docType,
      validationPassed: false,
      retryCount: generateRetryCount,
      rawText: lastRawText,
      promptVersion: 1,
      errorCode: 'MAX_ROUNDS_EXCEEDED',
      systemPrompt: lastSystemPrompt,
      userPrompt: lastUserPrompt,
    })
  }

  return {
    success: false,
    output: lastRawText,
    error: `Exceeded max rounds (${cfg.maxRounds})`,
    events,
  }
}
