'use client'

import { useMemo } from 'react'
import { Button } from '@/components/ui/button'
import { useProjectStore } from '@/lib/store/project'
import type { UseAnalysisReturn } from '@/hooks/use-analysis'
import { RelationTree } from './relation-tree'
import { ProjectCard } from './project-card'
import { buildProjectTree } from '@/lib/contract-utils'
import { ConfirmDialog } from '@/components/ui/dialog'

interface AnalysisViewProps {
  analysis: UseAnalysisReturn
}

export function AnalysisView({ analysis }: AnalysisViewProps) {
  const { contracts, projects, setProjects } =
    useProjectStore()

  const handleAnalyze = async () => {
    const result = await analysis.run(contracts)
    if (result.length > 0) setProjects(result)
  
  }

  const treeGroups = useMemo(() => {
    return buildProjectTree(contracts, projects)
  }, [contracts, projects])

  return (
    <div className="grid grid-cols-[280px_1fr] gap-8">
      <div className="space-y-5">
        <h2 className="text-sm font-medium text-olive-gray font-serif">关联关系</h2>
        <div className="rounded-comfortable border border-border-cream bg-ivory p-5">
          <RelationTree />
        </div>
        <Button
          onClick={handleAnalyze}
          disabled={analysis.isAnalyzing || contracts.length === 0}
          className="w-full bg-terracotta text-ivory hover:bg-terracotta/90 rounded-generous shadow-ring-terracotta"
        >
          {analysis.isAnalyzing ? '分析中...' : '开始 AI 分析'}
        </Button>

        {analysis.isAnalyzing && (
          <div className="flex items-center gap-3">
            <Button
              onClick={analysis.cancel}
              variant="outline"
              size="sm"
              className="border-border-warm text-stone-gray"
            >
              取消
            </Button>
            <span className="text-xs text-olive-gray font-mono">
              {Math.floor(analysis.elapsed / 60)}:{String(analysis.elapsed % 60).padStart(2, '0')}
            </span>
          </div>
        )}

        {analysis.isAnalyzing && analysis.streamingText && (
          <div className="rounded-comfortable border border-border-cream bg-ivory p-4 max-h-64 overflow-y-auto">
            <pre className="text-xs text-stone-gray whitespace-pre-wrap font-mono">
              {analysis.streamingText}
            </pre>
          </div>
        )}
      </div>

      <div className="space-y-4">
        <h2 className="text-sm font-medium text-olive-gray font-serif">
          项目分析结果
          {projects.length > 0 && (
            <span className="ml-2 text-near-black">({projects.length})</span>
          )}
        </h2>
        {projects.length === 0 ? (
          <div className="rounded-generous border border-dashed border-border-warm p-10 text-center text-stone-gray">
            {analysis.isAnalyzing ? 'AI 正在分析中...' : '点击「开始 AI 分析」生成项目信息'}
          </div>
        ) : (
          <div className="space-y-6">
            {treeGroups.map((group) => (
              <div key={group.rootContract.id} className="space-y-3">
                <div className="items-center">
                  <h3 className="text-sm font-medium text-terracotta font-serif">
                    链条：{group.rootContract.partyA} → {group.rootContract.partyB}
                  </h3>
                  <div className="text-xs text-olive-gray">({group.items.length}个项目)</div>
                </div>
                <div className="grid gap-4">
                  {group.items.map((item) => (
                    <div
                      key={item.project.id}
                      style={{ marginLeft: item.indentLevel * 24 }}
                    >
                      <ProjectCard project={item.project} />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={analysis.retryDialogOpen}
        onOpenChange={analysis.setRetryDialogOpen}
        title="重试确认"
        description={
          analysis.retryDialogDetails
            ? `连续失败 ${analysis.retryDialogDetails.consecutiveFailures} 次（共已重试 ${analysis.retryDialogDetails.totalRetries}/${analysis.retryDialogDetails.maxTotalRetries} 次），是否继续重试？`
            : ''
        }
        confirmText="继续重试"
        cancelText="停止"
        variant="destructive"
        onConfirm={analysis.onRetryConfirm}
        onCancel={analysis.onRetryCancel}
      />
    </div>
  )
}
