'use client'

import { AIConfigPanel } from '@/components/ai-config/ai-config-panel'
import { StepNav } from '@/components/shared/step-nav'
import { BottomBar } from '@/components/shared/bottom-bar'
import { ContractList } from '@/components/contracts/contract-list'
import { AnalysisView } from '@/components/analysis/analysis-view'
import { DocGenerator } from '@/components/generation/doc-generator'
import { useProjectStore } from '@/lib/store/project'
import { useAgentFlow } from '@/hooks/use-agent-flow'
import { TaskBoard } from '@/components/task-board/task-board'
import { Button } from '@/components/ui/button'
import { useEffect } from 'react'

export default function Home() {
  const currentStep = useProjectStore((s) => s.currentStep)
  const hydrateBlobs = useProjectStore((s) => s.hydrateBlobs)
  const { agentMode, setAgentMode, agentSessionId, startAgent, completeAgent, reset, isAgentRunning, analysis } = useAgentFlow()

  useEffect(() => {
    hydrateBlobs()
  }, [hydrateBlobs])

  const handleBackToStart = () => {
    reset()
  }

  return (
    <main className="min-h-screen flex flex-col bg-parchment">
      <div className="border-b border-border-cream bg-ivory px-8 py-5 flex items-center justify-between">
        <div>
          <h1 className="text-xl font-serif font-medium text-near-black">
            AI智能项目技术文档分析整理系统
          </h1>
          <p className="text-xs text-olive-gray mt-0.5">
            AI-Powered Technical Document Generator
          </p>
        </div>
        <div className="flex items-center gap-3">
          {agentMode && !isAgentRunning && currentStep!== 1 && (
            <Button onClick={handleBackToStart} variant="ghost" size="sm" className="text-olive-gray">
              ← 返回首页
            </Button>
          )}
          <span className="text-xs text-olive-gray">
            Agent 模式
          </span>
          <Button
            variant={agentMode ? 'default' : 'outline'}
            size="sm"
            onClick={() => setAgentMode((prev) => !prev)}
            disabled={isAgentRunning}
          >
            {agentMode ? '关闭' : '开启'}
          </Button>
        </div>
      </div>

      <div className="max-h-[calc(100vh-160px)] overflow-y-auto flex-1 flex flex-col">
        <div className="flex gap-3 item-center max-w-4xl mx-auto w-full px-8 py-4">
          <AIConfigPanel />
          {agentMode && (
            <div className="space-y-4">
              <div className="h-full items-center flex">
                <Button
                  className="bg-terracotta text-ivory hover:bg-terracotta/90 shadow-ring-terracotta"
                  onClick={startAgent}
                  disabled={isAgentRunning}
                >
                  {isAgentRunning ? 'Agent 分析生成中...' : 'Agent 分析生成'}
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="border-b border-border-cream bg-parchment">
          <StepNav agentMode={agentMode} />
        </div>

        <div className="flex-1 overflow-auto max-w-4xl mx-auto w-full px-8 py-6">
          {currentStep === 1 && (
            <div>
              <ContractList />
            </div>
          )}
          {currentStep === 2 && !agentSessionId && <AnalysisView analysis={analysis} />}
          {currentStep === 2 && agentMode && agentSessionId && (
            <TaskBoard sessionId={agentSessionId} onComplete={completeAgent} onBackToStart={handleBackToStart} />
          )}
          {currentStep === 3 && !agentMode && <DocGenerator />}
        </div>
      </div>

      <BottomBar agentMode={agentMode} />
    </main>
  )
}
