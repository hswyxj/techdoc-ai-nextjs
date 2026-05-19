'use client'

import { useState, useCallback, useEffect } from 'react'
import { useProjectStore } from '@/lib/store/project'
import { useAIConfigStore } from '@/lib/store/ai-config'
import { useAnalysis } from '@/hooks/use-analysis'
import { toast } from 'sonner'

const STORAGE_KEY_AGENT_MODE = 'agent-mode'
const STORAGE_KEY_SESSION_ID = 'agent-session-id'

interface UseAgentFlowReturn {
  agentMode: boolean
  setAgentMode: (value: boolean | ((prev: boolean) => boolean)) => void
  agentSessionId: string | null
  startAgent: () => Promise<void>
  completeAgent: () => void
  reset: () => void
  isAgentRunning: boolean
  isAnalyzing: boolean
  analysis: ReturnType<typeof useAnalysis>
}

export function useAgentFlow(): UseAgentFlowReturn {
  const [agentMode, setAgentMode] = useState(true)
  const [agentSessionId, setAgentSessionId] = useState<string | null>(null)
  const [isAgentRunning, setIsAgentRunning] = useState(false)
  const [hydrated, setHydrated] = useState(false)
  const analysis = useAnalysis()

  // 客户端挂载后从 localStorage 恢复，避免 hydration mismatch
  useEffect(() => {
    try {
      const savedMode = localStorage.getItem(STORAGE_KEY_AGENT_MODE)
      if (savedMode !== null) setAgentMode(savedMode === 'true')
      const savedSession = localStorage.getItem(STORAGE_KEY_SESSION_ID)
      if (savedSession) setAgentSessionId(savedSession)
    } catch { /* ignore */ }
    setHydrated(true)
  }, [])

  useEffect(() => {
    if (!hydrated) return
    try { localStorage.setItem(STORAGE_KEY_AGENT_MODE, String(agentMode)) } catch { /* ignore */ }
  }, [agentMode, hydrated])

  useEffect(() => {
    if (!hydrated) return
    try {
      if (agentSessionId) {
        localStorage.setItem(STORAGE_KEY_SESSION_ID, agentSessionId)
      } else {
        localStorage.removeItem(STORAGE_KEY_SESSION_ID)
      }
    } catch { /* ignore */ }
  }, [agentSessionId, hydrated])

  const handleSetAgentMode = useCallback((value: boolean | ((prev: boolean) => boolean)) => {
    setAgentMode((prev) => {
      const next = typeof value === 'function' ? value(prev) : value
      if (!next) {
        setAgentSessionId(null)
      }
      return next
    })
  }, [])

  const completeAgent = useCallback(() => {
    setIsAgentRunning(false)
  }, [])

  const reset = useCallback(() => {
    setAgentSessionId(null)
    setIsAgentRunning(false)
    useProjectStore.getState().setCurrentStep(1)
  }, [])

  const startAgent = useCallback(async () => {
    const contracts = useProjectStore.getState().contracts
    const { config: aiConfig } = useAIConfigStore.getState()

    if (contracts.length === 0) {
      toast.error('请先添加合同')
      return
    }
    if (!aiConfig.apiUrl || !aiConfig.apiKey) {
      toast.error('请先配置 AI 的 API 地址和 API Key')
      return
    }

    setIsAgentRunning(true)

    // Step 1 → Step 2
    useProjectStore.getState().setCurrentStep(2)

    // 执行分析（AnalysisView 展示流式输出）
    useProjectStore.getState().setProjects([])
    const result = await analysis.run(contracts)
    if (result.length === 0) {
      reset()
      return
    }

    // 存储结果 + 启动 session
    useProjectStore.getState().setProjects(result)
    const sessionId = `session-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`

    try {
      const res = await fetch('/api/agent/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId,
          projects: result,
          docTypes: ['techAgreement', 'reqSpec', 'qca'],
          aiConfig,
        }),
      })

      if (res.ok) {
        setAgentSessionId(sessionId)
      } else {
        toast.error(`Agent 任务启动失败 (HTTP ${res.status})，请重试`)
        reset()
      }
    } catch {
      toast.error('网络错误，请检查连接后重试')
      reset()
    }
  }, [analysis, reset])

  return {
    agentMode,
    setAgentMode: handleSetAgentMode,
    agentSessionId,
    startAgent,
    completeAgent,
    reset,
    isAgentRunning,
    isAnalyzing: analysis.isAnalyzing,
    analysis,
  }
}
