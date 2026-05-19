import { NextRequest, NextResponse } from 'next/server'
import { getTask, getSessionTasks } from '@/lib/agent/orchestrator'

export const dynamic = 'force-dynamic'

export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const sessionId = request.nextUrl.searchParams.get('sessionId')

  if (!sessionId) {
    return NextResponse.json({ error: 'sessionId query param required' }, { status: 400 })
  }

  // If id is "all", return all session tasks
  if (params.id === 'all') {
    const tasks = getSessionTasks(sessionId)
    console.log(`[tasks/all] sessionId=${sessionId}, tasks count=${tasks.length}`)
    return NextResponse.json({ tasks })
  }

  const task = getTask(sessionId, params.id)
  if (!task) {
    return NextResponse.json({ error: 'Task not found' }, { status: 404 })
  }

  return NextResponse.json({ task })
}
