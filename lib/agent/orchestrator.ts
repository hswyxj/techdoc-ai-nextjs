import type { AgentTask, AgentEvent, DocType } from './types'
import { runAgentLoop } from './loop'
import type { AIConfig } from '@/types'

interface SessionState {
  tasks: Map<string, AgentTask>
  events: AgentEvent[]
  aiConfig?: AIConfig
  blobs: Map<string, Blob>
}

// Use globalThis to survive Next.js dev hot-reload (module re-instantiation)
const globalStore = globalThis as unknown as { __agentSessions?: Map<string, SessionState> }
if (!globalStore.__agentSessions) {
  globalStore.__agentSessions = new Map<string, SessionState>()
}
const sessions = globalStore.__agentSessions

function generateId(): string {
  return `task_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
}

export function createSession(sessionId: string, aiConfig?: AIConfig): void {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, { tasks: new Map(), events: [], aiConfig, blobs: new Map() })
  } else if (aiConfig) {
    sessions.get(sessionId)!.aiConfig = aiConfig
  }
}

export function createTask(
  sessionId: string,
  docType: DocType,
  projectName: string,
  input: Record<string, unknown>,
): AgentTask {
  const state = sessions.get(sessionId)
  if (!state) {
    throw new Error(`Session ${sessionId} not found. Call createSession first.`)
  }

  const task: AgentTask = {
    id: generateId(),
    sessionId,
    docType,
    projectName,
    status: 'pending',
    input,
    retryCount: 0,
    maxRetries: 3,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }

  state.tasks.set(task.id, task)
  return task
}

export function getTask(sessionId: string, taskId: string): AgentTask | undefined {
  return sessions.get(sessionId)?.tasks.get(taskId)
}

export function getSessionTasks(sessionId: string): AgentTask[] {
  const state = sessions.get(sessionId)
  if (!state) return []
  return Array.from(state.tasks.values())
}

export function getSessionEvents(sessionId: string): AgentEvent[] {
  return sessions.get(sessionId)?.events || []
}

export function storeBlob(sessionId: string, blobKey: string, blob: Blob): void {
  sessions.get(sessionId)?.blobs.set(blobKey, blob)
}

export function getBlob(sessionId: string, blobKey: string): Blob | undefined {
  return sessions.get(sessionId)?.blobs.get(blobKey)
}

export function getAllSessionBlobs(sessionId: string): Map<string, Blob> {
  const state = sessions.get(sessionId)
  return state ? new Map(state.blobs) : new Map()
}

export async function executeTask(sessionId: string, taskId: string): Promise<void> {
  const state = sessions.get(sessionId)
  if (!state) return

  const task = state.tasks.get(taskId)
  if (!task) return

  task.status = 'running'
  task.updatedAt = new Date().toISOString()

  const result = await runAgentLoop(task, state.aiConfig, {}, (event) => {
    state.events.push(event)
    if (event.type === 'task_progress') {
      const msg = event.message
      if (msg.includes('Generating')) task.progress = 10
      else if (msg.includes('generated') || msg.includes('validating')) task.progress = 70
      else if (msg.includes('Validation passed') || msg.includes('building')) task.progress = 85
    } else if (event.type === 'task_completed') {
      task.progress = 100
    }
  })

  if (result.success) {
    task.status = 'completed'
    task.output = result.output
    task.blobKey = result.blobKey
    if (result.blob && result.blobKey) {
      state.blobs.set(result.blobKey, result.blob)
    }
  } else if (task.retryCount < task.maxRetries) {
    // Level 3: Requeue if retries available
    task.retryCount++
    task.status = 'pending'
    task.error = undefined
    task.updatedAt = new Date().toISOString()

    state.events.push({
      type: 'task_requeued',
      taskId: task.id,
      timestamp: new Date().toISOString(),
      message: `Level 3: task requeued (attempt ${task.retryCount}/${task.maxRetries})`,
      level: 'warn',
    })

    // Re-execute in background
    executeTask(sessionId, taskId).catch((error) => {
      console.error(`Requeued task ${taskId} failed:`, error)
    })
  } else {
    // Max retries exhausted - escalate to blocked
    task.status = 'blocked'
    task.error = result.error
    task.updatedAt = new Date().toISOString()

    state.events.push({
      type: 'task_failed',
      taskId: task.id,
      timestamp: new Date().toISOString(),
      message: `Level 3: task blocked after ${task.maxRetries} retries: ${result.error}`,
      level: 'error',
    })
  }

  task.updatedAt = new Date().toISOString()
}

export function cleanupOldSessions(maxAgeMs: number = 30 * 24 * 60 * 60 * 1000): void {
  const now = Date.now()
  for (const [id, state] of Array.from(sessions.entries())) {
    const oldestTask = Array.from(state.tasks.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    )[0]

    if (oldestTask && now - new Date(oldestTask.createdAt).getTime() > maxAgeMs) {
      sessions.delete(id)
    }
  }
}
