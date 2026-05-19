'use client'

import { Button } from '@/components/ui/button'
import { useProjectStore } from '@/lib/store/project'
import { useAIConfigStore } from '@/lib/store/ai-config'
import { toast } from 'sonner'

interface BottomBarProps {
  agentMode?: boolean
}

export function BottomBar({ agentMode = false }: BottomBarProps) {
  const { currentStep, nextStep, prevStep, contracts, isAnalyzing, isGenerating } = useProjectStore()
  const config = useAIConfigStore((s) => s.config)

  if (agentMode) return null

  const isBusy = isAnalyzing || isGenerating

  const canNext = () => {
    if (currentStep === 1) {
      if (contracts.length === 0) {
        toast.error('请至少添加一个合同')
        return false
      }
      const incomplete = contracts.find((c) => !c.partyA || !c.partyB)
      if (incomplete) {
        toast.error('请填写所有合同的甲方和乙方')
        return false
      }
      const missingDate = contracts.find((c) => !c.startDate || !c.endDate)
      if (missingDate) {
        toast.error('请填写所有合同的项目开始时间和结束时间')
        return false
      }
      if (!config.apiUrl || !config.apiKey) {
        toast.error('请先配置 AI 连接')
        return false
      }
      return true
    }
    return true
  }

  const handleNext = () => {
    if (canNext()) nextStep()
  }

  return (
    <div className="flex items-center justify-between border-t border-border-cream px-8 py-5 bg-ivory">
      <Button
        variant="outline"
        onClick={prevStep}
        disabled={currentStep === 1 || isBusy}
        className="border-border-warm text-charcoal-warm hover:bg-warm-sand"
      >
        ← 返回
      </Button>
      <Button
        onClick={handleNext}
        disabled={currentStep === 3 || isBusy}
        className="bg-terracotta text-ivory hover:bg-terracotta/90 rounded-generous shadow-ring-terracotta"
      >
        下一步 →
      </Button>
    </div>
  )
}
