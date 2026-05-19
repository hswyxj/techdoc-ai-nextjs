'use client'

import { useState, useEffect, useCallback } from 'react'
import type { AgentTask } from '@/lib/agent/types'
import { TaskCard } from './task-card'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'
import { toast } from 'sonner'

interface TaskBoardProps {
  sessionId: string
  onComplete?: (tasks: AgentTask[]) => void
  onBackToStart?: () => void
}

export function TaskBoard({ sessionId, onComplete, onBackToStart }: TaskBoardProps) {
  const [tasks, setTasks] = useState<AgentTask[]>([])
  const [isPolling, setIsPolling] = useState(true)
  const [isDownloading, setIsDownloading] = useState(false)
  const [emptyPollCount, setEmptyPollCount] = useState(0)

  const fetchTasks = useCallback(async () => {
    try {
      const res = await fetch(`/api/agent/tasks/all?sessionId=${sessionId}`)
      if (!res.ok) {
        setEmptyPollCount(prev => prev + 1)
        return
      }
      const data = await res.json()
      const newTasks = data.tasks || []
      setTasks(newTasks)
      if (newTasks.length === 0) {
        setEmptyPollCount(prev => prev + 1)
      } else {
        setEmptyPollCount(0)
      }
    } catch {
      setEmptyPollCount(prev => prev + 1)
    }
  }, [sessionId])

  useEffect(() => {
    if (!isPolling) return

    const interval = setInterval(fetchTasks, 2000)
    fetchTasks()

    return () => clearInterval(interval)
  }, [fetchTasks, isPolling])

  useEffect(() => {
    if (tasks.length === 0) return

    const allDone = tasks.every(
      (t) => t.status === 'completed' || t.status === 'failed' || t.status === 'blocked',
    )

    if (allDone) {
      setIsPolling(false)
      onComplete?.(tasks)
    }
  }, [tasks, onComplete])

  const completedTasks = tasks.filter(t => t.status === 'completed' && t.blobKey)

  const handleDownload = useCallback(async (blobKey: string, projectName: string, docType: string) => {
    try {
      const res = await fetch(`/api/agent/download?sessionId=${sessionId}&blobKey=${blobKey}`)
      if (!res.ok) {
        toast.error('下载失败：文档未找到或已过期')
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const docTypeLabels: Record<string, string> = {
        techAgreement: '技术协议',
        reqSpec: '需求规格',
        qca: '进度报告',
      }
      a.download = `${projectName}_${docTypeLabels[docType] || docType}.docx`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    } catch {
      toast.error('下载失败')
    }
  }, [sessionId])

  const handleBatchDownload = async () => {
    setIsDownloading(true)
    try {
      const res = await fetch(`/api/agent/download/zip?sessionId=${sessionId}`)
      if (!res.ok) {
        let errorMsg = '下载失败'
        try {
          const err = await res.json()
          errorMsg = err.error || errorMsg
        } catch {
          // Non-JSON error response
        }
        toast.error(errorMsg)
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `项目文档_${sessionId.slice(0, 8)}.zip`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
      toast.success('批量下载已开始')
    } catch {
      toast.error('下载失败')
    } finally {
      setIsDownloading(false)
    }
  }

  // Session 过期：连续 3 次空轮询
  if (tasks.length === 0 && emptyPollCount >= 3) {
    return (
      <div className="text-center py-8">
        <p className="text-stone-gray mb-1">任务会话已过期</p>
        <p className="text-xs text-olive-gray mb-3">可能是服务器重启导致，请重新开始分析</p>
        {onBackToStart && (
          <Button onClick={onBackToStart} variant="outline" size="sm">
            返回重新开始
          </Button>
        )}
      </div>
    )
  }

  if (tasks.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        暂无任务
      </div>
    )
  }

  const totalTasks = tasks.length
  const completedCount = tasks.filter(
    (t) => t.status === 'completed' || t.status === 'failed' || t.status === 'blocked',
  ).length

  // 实时进度：已完成任务算 100%，运行中任务用 progress 字段
  const progressSum = tasks.reduce((sum, t) => {
    if (t.status === 'completed' || t.status === 'failed' || t.status === 'blocked') return sum + 100
    if (t.status === 'running' && t.progress != null) return sum + t.progress
    return sum
  }, 0)
  const generationPercent = totalTasks > 0 ? Math.round(progressSum / totalTasks) : 0
  const isGenerating = totalTasks > 0 && completedCount < totalTasks

  return (
    <div className="space-y-3">
      {isGenerating && (
        <div className="space-y-2">
          <Progress value={generationPercent} className="h-2 bg-warm-sand" />
          <p className="text-xs text-olive-gray">
            {generationPercent}% - 正在生成文档，已完成 {completedCount}/{totalTasks}...
          </p>
        </div>
      )}

      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold">任务看板</h3>
        <div className="flex items-center gap-3">
          <Button
            onClick={handleBatchDownload}
            disabled={completedTasks.length === 0 || isDownloading}
            variant="outline"
            size="sm"
          >
            {isDownloading ? '打包中...' : '批量下载 ZIP'}
          </Button>
          <span className="text-sm text-muted-foreground">
            {tasks.filter((t) => t.status === 'completed').length}/{tasks.length} 完成
          </span>
        </div>
      </div>
      <div className="grid gap-3">
        {tasks.map((task) => (
          <TaskCard key={task.id} task={task} onDownload={handleDownload} />
        ))}
      </div>
    </div>
  )
}
