'use client'

import { useState, useCallback, useMemo, useRef, useEffect } from 'react'
import { Semaphore } from '@/lib/concurrency'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Badge } from '@/components/ui/badge'
import { useProjectStore } from '@/lib/store/project'
import { buildProjectTree, type TreeProjectGroup } from '@/lib/contract-utils'
import { callAIStream, type RetryConfirmDetails } from '@/lib/ai/client'
import {
  buildTechAgreementPrompt,
  buildFunctionalSpecPrompt,
  buildQCAPrompt,
} from '@/lib/ai/prompts'
import { parseAIContent } from '@/lib/docx/parser'
import { buildDocx, generateFilename } from '@/lib/docx/builder'
import { saveBlobs } from '@/lib/idb'
import { validateDocument, docTypeLabel } from '@/lib/harness/validators'
import { TemplateManager } from './template-manager'
import { ConfirmDialog } from '@/components/ui/dialog'
import { toast } from 'sonner'
import { saveAs } from 'file-saver'
import type { TemplateStructure, Project, DocType } from '@/types'

const AI_OUTPUT_ESTIMATED_LENGTH = 40000 // 预估 AI 输出字符数，用于计算流式进度（实际输出可能更长，进度上限 0.95）

export function DocGenerator() {
  const {
    contracts,
    projects,
    updateProject,
    clearProjectBlobs,
    isGenerating,
    setGenerating,
    generationProgress,
    setGenerationProgress,
  } = useProjectStore()

  const [template, setTemplate] = useState<TemplateStructure | null>(null)
  const [streamingText, setStreamingText] = useState<string>('')
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const pendingTaskCount = useMemo(() => {
    let count = 0
    for (const project of projects) {
      if (!project.docxBlob) count++
      if (!project.reqSpecBlob) count++
      if (!project.qcaBlob) count++
    }
    return count
  }, [projects])
  const [clearDialogOpen, setClearDialogOpen] = useState(false)
  const [clearDialogGroup, setClearDialogGroup] = useState<TreeProjectGroup | null>(null)
  const retryResolverRef = useRef<((value: boolean) => void) | null>(null)
  const [retryDialogOpen, setRetryDialogOpen] = useState(false)
  const [retryDialogDetails, setRetryDialogDetails] = useState<RetryConfirmDetails | null>(null)
  const streamingEndRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    streamingEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [streamingText])

  const generateForProject = useCallback(
    async (
      project: Project,
      docType: DocType,
      onChunk?: (text: string) => void,
      onProgress?: (progress: number) => void
    ) => {
      let prompt: { system: string; user: string }
      if (docType === 'techAgreement') {
        prompt = buildTechAgreementPrompt(project, undefined)
      } else if (docType === 'reqSpec') {
        prompt = buildFunctionalSpecPrompt(project,  undefined)
      } else {
        prompt = buildQCAPrompt(project, undefined)
      }

      const estimatedLength = AI_OUTPUT_ESTIMATED_LENGTH
      let fullText = ''
      for await (const chunk of callAIStream([
        { role: 'system', content: prompt.system },
        { role: 'user', content: prompt.user },
      ], {
        onRetryConfirm: async (details) => {
          setRetryDialogDetails(details)
          setRetryDialogOpen(true)
          return new Promise<boolean>((resolve) => {
            retryResolverRef.current = resolve
          })
        },
      })) {
        fullText += chunk
        onChunk?.(fullText)
        onProgress?.(Math.min(fullText.length / estimatedLength, 0.95))
      }

      onProgress?.(1)
      onChunk?.('')
      const parsed = parseAIContent(fullText)

      const { result, errorMessage, warningMessage } = validateDocument(parsed, docType)
      if (warningMessage) {
        toast.warning(warningMessage)
      }
      if (!result.success) {
        toast.error(errorMessage)
        throw new Error(`${docTypeLabel(docType)}生成质量不达标: ${result.errors[0]}`)
      }

      const blob = await buildDocx(result.data!)
      return blob
    },
    [template]
  )

  const handleGenerateAll = async () => {
    if (projects.length === 0) {
      toast.error('没有可生成的项目')
      return
    }

    setGenerating(true)
    const semaphore = new Semaphore(3) // 最大并发 3 个 AI 请求
    let completed = 0
    let success = 0
    let failed = 0
    const taskProgressMap = new Map<string, number>() // 追踪每个任务的流式进度

    const updateTotalProgress = () => {
      const streamingProgress = Array.from(taskProgressMap.values()).reduce((sum, p) => sum + p, 0)
      setGenerationProgress(completed + streamingProgress, tasks.length)
    }

    // 收集所有待生成任务（跳过已生成的）
    const tasks: Array<{ project: Project; docType: DocType }> = []
    for (const project of projects) {
      for (const docType of ['techAgreement', 'reqSpec', 'qca'] as const) {
        const hasBlob =
          (docType === 'techAgreement' && project.docxBlob) ||
          (docType === 'reqSpec' && project.reqSpecBlob) ||
          (docType === 'qca' && project.qcaBlob)
        if (!hasBlob) {
          tasks.push({ project, docType })
        }
      }
    }

    const total = tasks.length
    setGenerationProgress(0, total)

    if (total === 0) {
      setGenerating(false)
      toast.info('所有文档已生成，无需重复生成')
      return
    }

    const processTask = async (task: { project: Project; docType: DocType }) => {
      const taskKey = `${task.project.id}-${task.docType}`
      await semaphore.acquire()
      taskProgressMap.set(taskKey, 0)

      try {
        const blob = await generateForProject(
          task.project,
          task.docType,
          undefined,
          (progress) => {
            taskProgressMap.set(taskKey, progress)
            updateTotalProgress()
          }
        )
        let blobKey: 'docxBlob' | 'reqSpecBlob' | 'qcaBlob'
        if (task.docType === 'techAgreement') {
          blobKey = 'docxBlob'
        } else if (task.docType === 'reqSpec') {
          blobKey = 'reqSpecBlob'
        } else {
          blobKey = 'qcaBlob'
        }
        updateProject(task.project.id, { [blobKey]: blob })
        try {
          await saveBlobs(task.project.id, { [blobKey]: blob })
        } catch (saveErr: unknown) {
          const saveMsg = saveErr instanceof Error ? saveErr.message : '未知错误'
          toast.error(`保存失败 - ${task.project.name}: ${saveMsg}`)
        }
        success++
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : '未知错误'
        toast.error(`生成失败 - ${task.project.name}: ${msg}`)
        failed++
      } finally {
        taskProgressMap.delete(taskKey)
        completed++
        setGenerationProgress(completed, total)
        semaphore.release()
      }
    }

    // 并发执行所有任务
    await Promise.all(tasks.map(processTask))

    setGenerating(false)
    setStreamingText('')
    toast.success(`生成完成: ${success} 成功, ${failed} 失败`)
  }

  const handleDownload = (project: Project, docType: DocType) => {
    let blob: Blob | null
    let docName: string
    if (docType === 'techAgreement') {
      blob = project.docxBlob
      docName = '技术协议'
    } else if (docType === 'reqSpec') {
      blob = project.reqSpecBlob
      docName = '功能需求规格说明书'
    } else {
      blob = project.qcaBlob
      docName = '项目研发进度和质量控制说明'
    }
    if (!blob) {
      toast.error('文档尚未生成')
      return
    }
    const filename = generateFilename(
      project.name,
      project.contractId,
      docName
    )
    saveAs(blob, filename)
  }

  const handleDownloadAll = () => {
    for (const project of projects) {
      for (const docType of ['techAgreement', 'reqSpec', 'qca'] as const) {
        handleDownload(project, docType)
      }
    }
  }

  // 构建树形项目分组
  const treeGroups = useMemo(() => {
    return buildProjectTree(contracts, projects)
  }, [contracts, projects])

  // 新增链条自动展开
  useEffect(() => {
    setExpandedGroups((prev) => {
      const next = new Set(prev)
      for (const group of treeGroups) {
        if (!next.has(group.rootContract.id)) {
          next.add(group.rootContract.id)
        }
      }
      return next
    })
  }, [treeGroups])

  const toggleGroup = (contractId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev)
      if (next.has(contractId)) {
        next.delete(contractId)
      } else {
        next.add(contractId)
      }
      return next
    })
  }

  const handleClearGroupBlobs = (group: TreeProjectGroup) => {
    setClearDialogGroup(group)
    setClearDialogOpen(true)
  }

  const handleConfirmClearGroupBlobs = async () => {
    if (!clearDialogGroup) return
    const projectIds = clearDialogGroup.items.map((item) => item.project.id)
    await clearProjectBlobs(projectIds)
    toast.success(`已清空 ${clearDialogGroup.rootContract.partyA} → ${clearDialogGroup.rootContract.partyB} 链条的生成文档`)
  }

  const progressPercent =
    generationProgress.total > 0
      ? Math.round((generationProgress.current / generationProgress.total) * 100)
      : 0

  const allGenerated = projects.every(
    (p) => p.docxBlob && p.reqSpecBlob && p.qcaBlob
  )

  return (
    <div className="space-y-5">
      {/* 先隐藏 */}
      {false && (<TemplateManager onTemplate={setTemplate} />)}

      {isGenerating && (
        <div className="space-y-2">
          <Progress value={progressPercent} className="h-2 bg-warm-sand" />
          <p className="text-xs text-olive-gray">
            {progressPercent}% - 正在生成文档，请稍候...
          </p>
        </div>
      )}

      {isGenerating && streamingText && (
        <div className="rounded-comfortable border border-border-cream bg-ivory p-4 max-h-48 overflow-y-auto">
          <pre className="text-xs text-stone-gray whitespace-pre-wrap font-mono">
            {streamingText}
          </pre>
          <div ref={streamingEndRef} />
        </div>
      )}

      <div className="space-y-3">
        {treeGroups.map((group) => {
          const isExpanded = expandedGroups.has(group.rootContract.id)
          const subCount = group.items.length - 1
          const visibleItems = isExpanded
            ? group.items
            : group.items.filter((item) => item.indentLevel === 0)

          return (
          <div key={group.rootContract.id} className="border-t border-border-cream pt-6 space-y-3">
            <div
              className="flex items-center gap-2 cursor-pointer select-none"
              onClick={() => toggleGroup(group.rootContract.id)}
            >
              <span className="text-xs text-stone-gray w-4 text-center">
                {subCount > 0 ? (isExpanded ? '▼' : '▶') : ' '}
              </span>
              <h3 className="text-sm font-medium text-terracotta font-serif">
                链条：{group.rootContract.partyA} → {group.rootContract.partyB}
              </h3>
              <span className="text-xs text-olive-gray">
                ({group.items.length}个项目{subCount > 0 && !isExpanded ? `，${subCount}个已收起` : ''})
              </span>
              <Button
                size="sm"
                variant="ghost"
                disabled={isGenerating}
                onClick={() => handleClearGroupBlobs(group)}
                className="ml-auto text-xs text-stone-gray hover:text-red-500"
              >
                清空生成文档
              </Button>
            </div>
            <div className="space-y-3">
              {visibleItems.map((item) => (
                <div
                  key={item.project.id}
                  style={{ marginLeft: item.indentLevel * 24 }}
                  className="rounded-comfortable border border-border-cream bg-ivory p-5"
                >
                  <div className="flex items-center justify-between mb-2.5">
                    <h3 className="text-sm font-medium text-near-black font-serif">{item.project.name}</h3>
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!item.project.docxBlob}
                        onClick={() => handleDownload(item.project, 'techAgreement')}
                        className="bg-warm-sand text-charcoal-warm border-border-warm shadow-ring"
                      >
                        技术协议
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!item.project.reqSpecBlob}
                        onClick={() => handleDownload(item.project, 'reqSpec')}
                        className="bg-warm-sand text-charcoal-warm border-border-warm shadow-ring"
                      >
                        功能需求规格
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={!item.project.qcaBlob}
                        onClick={() => handleDownload(item.project, 'qca')}
                        className="bg-warm-sand text-charcoal-warm border-border-warm shadow-ring"
                      >
                        研发进度与质量控制
                      </Button>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mb-2.5">
                    <div className="grid gap-1">
                      <label className="text-xs text-olive-gray">项目开始时间</label>
                      <Input
                        type="date"
                        value={item.project.startDate}
                        onChange={(e) => updateProject(item.project.id, { startDate: e.target.value })}
                        className="bg-parchment border-border-warm rounded-generous h-8 text-sm"
                      />
                    </div>
                    <div className="grid gap-1">
                      <label className="text-xs text-olive-gray">项目结束时间</label>
                      <Input
                        type="date"
                        value={item.project.endDate}
                        onChange={(e) => updateProject(item.project.id, { endDate: e.target.value })}
                        className="bg-parchment border-border-warm rounded-generous h-8 text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex gap-2 text-xs">
                    <Badge
                      variant={item.project.docxBlob ? 'default' : 'outline'}
                      className={
                        item.project.docxBlob ? 'bg-status-green/10 text-status-green' : 'border-border-warm text-stone-gray'
                      }
                    >
                      技术协议 {item.project.docxBlob ? '✓' : '—'}
                    </Badge>
                    <Badge
                      variant={item.project.reqSpecBlob ? 'default' : 'outline'}
                      className={
                        item.project.reqSpecBlob
                          ? 'bg-status-green/10 text-status-green'
                          : 'border-border-warm text-stone-gray'
                      }
                    >
                      功能需求规格 {item.project.reqSpecBlob ? '✓' : '—'}
                    </Badge>
                    <Badge
                      variant={item.project.qcaBlob ? 'default' : 'outline'}
                      className={
                        item.project.qcaBlob
                          ? 'bg-status-green/10 text-status-green'
                          : 'border-border-warm text-stone-gray'
                      }
                    >
                      研发进度与质量控制 {item.project.qcaBlob ? '✓' : '—'}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )})}
      </div>

      <div className="flex gap-3">
        <Button
          onClick={handleGenerateAll}
          disabled={isGenerating || projects.length === 0 }
          className="bg-terracotta text-ivory hover:bg-terracotta/90 rounded-generous shadow-ring-terracotta"
        >
          {isGenerating
            ? `生成中... (${progressPercent}%)`
            : `生成全部文档 (${pendingTaskCount})`}
        </Button>
        {allGenerated && (
          <Button onClick={handleDownloadAll} variant="outline" className="bg-warm-sand text-charcoal-warm border-border-warm shadow-ring">
            全部下载
          </Button>
        )}
      </div>

      <ConfirmDialog
        open={clearDialogOpen}
        onOpenChange={setClearDialogOpen}
        title="确认清空文档"
        description={
          clearDialogGroup
            ? `确定要清空「${clearDialogGroup.rootContract.partyA} → ${clearDialogGroup.rootContract.partyB}」链条的所有生成文档吗？此操作不可撤销。`
            : ''
        }
        confirmText="清空"
        variant="destructive"
        onConfirm={handleConfirmClearGroupBlobs}
      />

      <ConfirmDialog
        open={retryDialogOpen}
        onOpenChange={setRetryDialogOpen}
        title="重试确认"
        description={
          retryDialogDetails
            ? `连续失败 ${retryDialogDetails.consecutiveFailures} 次（共已重试 ${retryDialogDetails.totalRetries}/${retryDialogDetails.maxTotalRetries} 次），是否继续重试？`
            : ''
        }
        confirmText="继续重试"
        cancelText="停止"
        variant="destructive"
        onConfirm={() => retryResolverRef.current?.(true)}
        onCancel={() => retryResolverRef.current?.(false)}
      />
    </div>
  )
}
