export type TaskStatus = 'pending' | 'running' | 'completed' | 'failed' | 'blocked'

export type DocType = 'techAgreement' | 'reqSpec' | 'qca'

export type AgentEventType = 'task_created' | 'task_progress' | 'task_completed' | 'task_failed' | 'log' | 'self_healing' | 'task_requeued'

export type LogLevel = 'info' | 'warn' | 'error'

export interface AgentTask {
  id: string
  sessionId: string
  docType: DocType
  projectName: string
  status: TaskStatus
  progress?: number
  input: Record<string, unknown>
  output?: string
  blobKey?: string
  error?: string
  retryCount: number
  maxRetries: number
  createdAt: string
  updatedAt: string
}

export interface ToolResult {
  success: boolean
  data?: unknown
  error?: {
    code: string
    message: string
    retryable: boolean
    details?: unknown
  }
}

export interface AgentEvent {
  type: AgentEventType
  taskId: string
  timestamp: string
  message: string
  level?: LogLevel
}

export interface ToolDefinition {
  name: string
  description: string
  execute: (input: Record<string, unknown>) => Promise<ToolResult>
}

export interface PromptAdjustment {
  round: number
  feedback: string
  missingChapters?: string[]
}

export interface AgentLoopConfig {
  maxRounds: number
  maxRetries: number
  retryDelayMs: number
  backoffBaseMs: number
  backoffMaxMs: number
}

// === ExperienceDB Types ===

export interface PromptRecord {
  timestamp: string
  docType: DocType
  promptHash: string
  promptVersion: number
  validationPassed: boolean
  retryCount: number
  outputLength: number
  chapterCoverage: number
}

export interface TemplateRecord {
  docType: DocType
  structure: {
    title: string
    sections: { heading: string; level: number }[]
  }
  occurrenceCount: number
  lastSeen: string
  isOfficial: boolean
}

export interface ErrorRecord {
  timestamp: string
  errorCode: string
  docType: DocType
  missingChapters?: string[]
  contractType?: string
  fixApplied?: string
  fixPrompt?: string
}

export interface ExperienceStats {
  totalGenerations: number
  totalValidationPasses: number
  totalErrors: number
  byDocType: Record<DocType, {
    generations: number
    validationPasses: number
    avgRetryCount: number
    topErrors: string[]
  }>
  lastUpdated: string
}
