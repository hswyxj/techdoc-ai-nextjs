'use client'

import { useState, useRef, useCallback, useEffect } from 'react'
import { useAIConfigStore } from '@/lib/store/ai-config'
import { buildAnalysisPrompt } from '@/lib/ai/prompts'
import { callAIStream, type RetryConfirmDetails } from '@/lib/ai/client'
import { tryParsePartialJSON } from '@/lib/ai/json-parser'
import { validateAnalysisResult, formatValidationErrors } from '@/lib/harness/validators'
import { toast } from 'sonner'
import type { Contract, Project } from '@/types'

const THROTTLE_MS = 300

function computeChainId(contractId: string, contracts: Contract[]): string {
  const contractMap = new Map(contracts.map(c => [c.id, c]))
  const contract = contractMap.get(contractId)
  if (!contract || contract.isGeneral) return contractId
  let current = contract
  const visited = new Set<string>()
  while (current.relatedContractId) {
    if (visited.has(current.id)) return contractId
    visited.add(current.id)
    const parent = contractMap.get(current.relatedContractId)
    if (!parent) break
    if (parent.isGeneral) return parent.id
    current = parent
  }
  return contractId
}

function mapToProjects(
  validProjects: Awaited<ReturnType<typeof validateAnalysisResult>>['valid'],
  contracts: Contract[],
): Project[] {
  const usedContractIds = new Set<string>()
  return validProjects
    .filter((p) => {
      if (usedContractIds.has(p.contractId)) return false
      if (!contracts.find((c) => c.id === p.contractId)) return false
      usedContractIds.add(p.contractId)
      return true
    })
    .map((p, i) => {
      const matchedContract = contracts.find((c) => c.id === p.contractId)
      return {
        id: p.contractId,
        contractId: p.contractId,
        chainId: computeChainId(p.contractId, contracts),
        name: p.name || `项目 ${i + 1}`,
        nameSource: matchedContract?.name ? ('user' as const) : ('ai' as const),
        partyA: matchedContract?.partyA || '',
        partyB: matchedContract?.partyB || '',
        amount: p.amount || 0,
        startDate: matchedContract?.startDate || p.startDate || '',
        endDate: matchedContract?.endDate || p.endDate || '',
        techMeaning: p.techMeaning || '',
        mechanism: '',
        techStack: [],
        benefits: '',
        functionModules: p.functionModules
          ? p.functionModules.map((m, j) => ({
              id: `${p.contractId}_mod_${j}`,
              name: m.name,
              techMeaning: m.techMeaning,
              mechanism: m.mechanism,
              techStack: m.techStack || [],
              benefits: m.benefits,
            }))
          : [],
        docxBlob: null,
        reqSpecBlob: null,
        qcaBlob: null,
      }
    })
}

export interface UseAnalysisReturn {
  run: (contracts: Contract[]) => Promise<Project[]>
  cancel: () => void
  streamingText: string
  elapsed: number
  isAnalyzing: boolean
  retryDialogOpen: boolean
  retryDialogDetails: RetryConfirmDetails | null
  onRetryConfirm: () => void
  onRetryCancel: () => void
  setRetryDialogOpen: (open: boolean) => void
}

export function useAnalysis(): UseAnalysisReturn {
  const config = useAIConfigStore((s) => s.config)
  const [streamingText, setStreamingText] = useState<string>('')
  const [elapsed, setElapsed] = useState<number>(0)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [retryDialogOpen, setRetryDialogOpen] = useState(false)
  const [retryDialogDetails, setRetryDialogDetails] = useState<RetryConfirmDetails | null>(null)

  const abortRef = useRef<AbortController | null>(null)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const throttleRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; lastText: string }>({
    timer: null,
    lastText: '',
  })
  const retryResolverRef = useRef<((value: boolean) => void) | null>(null)

  const flushThrottledText = useCallback(() => {
    const { timer, lastText } = throttleRef.current
    if (timer) clearTimeout(timer)
    throttleRef.current.timer = null
    setStreamingText(lastText)
  }, [])

  const startElapsedTimer = useCallback(() => {
    setElapsed(0)
    timerRef.current = setInterval(() => {
      setElapsed((prev) => prev + 1)
    }, 1000)
  }, [])

  const stopElapsedTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      stopElapsedTimer()
      if (throttleRef.current.timer) clearTimeout(throttleRef.current.timer)
    }
  }, [stopElapsedTimer])

  const runAnalysisWithValidation = useCallback(async (
    inputContracts: Contract[],
    retryCount: number,
  ): Promise<Project[]> => {
    const { system, user } = buildAnalysisPrompt(inputContracts)

    let jsonText = ''
    for await (const chunk of callAIStream([
      { role: 'system', content: system },
      { role: 'user', content: user },
    ], {
      onRetryConfirm: async (details) => {
        setRetryDialogDetails(details)
        setRetryDialogOpen(true)
        return new Promise<boolean>((resolve) => {
          retryResolverRef.current = resolve
        })
      },
    })) {
      if (abortRef.current?.signal.aborted) {
        throw new Error('用户取消分析')
      }
      jsonText += chunk
      throttleRef.current.lastText = jsonText
      if (!throttleRef.current.timer) {
        throttleRef.current.timer = setTimeout(() => {
          setStreamingText(throttleRef.current.lastText)
          throttleRef.current.timer = null
        }, THROTTLE_MS)
      }
    }
    flushThrottledText()
    setStreamingText('')

    const partial = tryParsePartialJSON(jsonText, inputContracts.length)
    const { valid, invalid } = validateAnalysisResult(partial)

    if (invalid.length > 0) {
      toast.warning(formatValidationErrors(invalid))
    }

    if (partial && !partial.complete) {
      toast.warning(`AI 输出被截断，仅恢复出 ${valid.length} 个项目，可能不完整`)
    }

    const projects = mapToProjects(valid, inputContracts)

    if (projects.length === 0 && retryCount === 0) {
      toast.info('校验未通过，正在自动重试...')
      return runAnalysisWithValidation(inputContracts, retryCount + 1)
    }

    return projects
  }, [config, flushThrottledText])

  const run = useCallback(async (contracts: Contract[]): Promise<Project[]> => {
    if (contracts.length === 0) {
      toast.error('请先添加合同')
      return []
    }
    if (!config.apiUrl || !config.apiKey) {
      toast.error('请先配置 AI 连接')
      return []
    }

    const controller = new AbortController()
    abortRef.current = controller
    setIsAnalyzing(true)
    startElapsedTimer()

    try {
      const result = await runAnalysisWithValidation(contracts, 0)

      if (result.length === 0) {
        throw new Error('AI 未返回有效的项目数据')
      }

      toast.success(`成功分析 ${result.length} 个项目`)
      return result
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '分析失败'
      if (msg !== '用户取消分析') {
        toast.error(msg)
      }
      return []
    } finally {
      stopElapsedTimer()
      setIsAnalyzing(false)
      abortRef.current = null
    }
  }, [config, startElapsedTimer, stopElapsedTimer, runAnalysisWithValidation])

  const cancel = useCallback(() => {
    abortRef.current?.abort()
    stopElapsedTimer()
    flushThrottledText()
  }, [stopElapsedTimer, flushThrottledText])

  const onRetryConfirm = useCallback(() => {
    retryResolverRef.current?.(true)
    setRetryDialogOpen(false)
  }, [])

  const onRetryCancel = useCallback(() => {
    retryResolverRef.current?.(false)
    setRetryDialogOpen(false)
  }, [])

  return {
    run,
    cancel,
    streamingText,
    elapsed,
    isAnalyzing,
    retryDialogOpen,
    retryDialogDetails,
    onRetryConfirm,
    onRetryCancel,
    setRetryDialogOpen,
  }
}
