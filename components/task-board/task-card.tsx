'use client'

import type { AgentTask } from '@/lib/agent/types'
import { Card } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Progress } from '@/components/ui/progress'

const STATUS_CONFIG: Record<
  string,
  { label: string; colorClass: string; borderClass: string }
> = {
  pending: {
    label: '排队中',
    colorClass: 'bg-stone-gray/10 text-stone-gray',
    borderClass: 'border-l-4 border-l-stone-gray',
  },
  running: {
    label: '生成中',
    colorClass: 'bg-terracotta/10 text-terracotta',
    borderClass: 'border-l-4 border-l-terracotta',
  },
  completed: {
    label: '已完成',
    colorClass: 'bg-status-green/10 text-status-green',
    borderClass: 'border-l-4 border-l-status-green',
  },
  failed: {
    label: '失败',
    colorClass: 'bg-error-crimson/10 text-error-crimson',
    borderClass: 'border-l-4 border-l-error-crimson',
  },
  blocked: {
    label: '已阻塞',
    colorClass: 'bg-error-crimson/10 text-error-crimson',
    borderClass: 'border-l-4 border-l-error-crimson',
  },
}

const DOC_TYPE_LABELS: Record<string, string> = {
  techAgreement: '技术协议',
  reqSpec: '需求规格',
  qca: '进度报告',
}

interface TaskCardProps {
  task: AgentTask
  onDownload?: (blobKey: string, projectName: string, docType: string) => void
}

export function TaskCard({ task, onDownload }: TaskCardProps) {
  const statusConfig = STATUS_CONFIG[task.status] || STATUS_CONFIG.pending

  return (
    <Card
      className={`bg-ivory p-5 transition-colors rounded-comfortable border border-border-cream ${statusConfig.borderClass}`}
    >
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2">
          <Badge className={statusConfig.colorClass}>{statusConfig.label}</Badge>
          <Badge variant="outline" className="text-xs border-border-warm text-stone-gray">
            {DOC_TYPE_LABELS[task.docType] || task.docType}
          </Badge>
        </div>
        {task.status === 'completed' && task.blobKey && onDownload && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => onDownload(task.blobKey!, task.projectName, task.docType)}
            className="h-7 text-xs"
          >
            下载文档
          </Button>
        )}
      </div>

      <p className="text-sm font-medium text-near-black mb-1">{task.projectName}</p>

      {task.status === 'failed' && task.error && (
        <p className="text-xs text-error-crimson">{task.error}</p>
      )}
      {task.status === 'blocked' && (
        <div>
          <p className="text-xs text-error-crimson">{task.error || '任务已阻塞'}</p>
          <p className="text-xs text-olive-gray">
            已重试 {task.retryCount}/{task.maxRetries} 次
          </p>
        </div>
      )}
      {task.status === 'running' && (
        <div className="space-y-1">
          {/* <Progress value={task.progress ?? 0} className="h-1.5 bg-warm-sand" /> */}
          <p className="text-xs text-olive-gray">
            {task.progress != null ? `${task.progress}% - ` : ''}正在生成中{task.retryCount > 0 ? ` (第 ${task.retryCount + 1} 次尝试)` : ''}...
          </p>
        </div>
      )}
    </Card>
  )
}
