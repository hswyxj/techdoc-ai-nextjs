import { NextRequest, NextResponse } from 'next/server'
import { createSession, createTask, executeTask } from '@/lib/agent/orchestrator'
import type { DocType } from '@/lib/agent/types'
import type { AIConfig, Project } from '@/types'

interface StartRequest {
  sessionId: string
  projects: Project[]
  docTypes: DocType[]
  aiConfig: AIConfig
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json() as StartRequest
    const { sessionId, projects, docTypes, aiConfig } = body

    if (!sessionId || !projects?.length || !docTypes?.length) {
      return NextResponse.json(
        { error: 'sessionId, projects, and docTypes are required' },
        { status: 400 },
      )
    }

    if (!aiConfig?.apiUrl || !aiConfig?.apiKey) {
      return NextResponse.json(
        { error: 'AI 未配置：请先填写 API 地址和 API Key' },
        { status: 400 },
      )
    }

    createSession(sessionId, aiConfig)

    console.log(`[start] sessionId=${sessionId}, projects count=${projects.length}, docTypes count=${docTypes.length}`)

    const tasks = []
    for (const project of projects) {
      for (const docType of docTypes) {
        const task = createTask(sessionId, docType, project.name, {
          project,
          projectId: project.id,
        })
        tasks.push(task)

        // Fire and forget - task runs in background
        executeTask(sessionId, task.id).catch((error) => {
          console.error(`Task ${task.id} failed:`, error)
        })
      }
    }

    console.log(`[start] created ${tasks.length} tasks`)
    return NextResponse.json({ sessionId, tasks: tasks.map((t) => ({ id: t.id, docType: t.docType, projectName: t.projectName })) })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal error' },
      { status: 500 },
    )
  }
}
