'use client'

import { cn } from '@/lib/utils'
import { useProjectStore } from '@/lib/store/project'

const ALL_STEPS = ['合同配置', 'AI 分析', '文档生成']

interface StepNavProps {
  agentMode?: boolean
}

export function StepNav({ agentMode = false }: StepNavProps) {
  const currentStep = useProjectStore((s) => s.currentStep)
  const steps = agentMode ? ALL_STEPS.slice(0, 2) : ALL_STEPS

  return (
    <div className="flex items-center justify-center gap-3 py-5">
      {steps.map((label, i) => {
        const step = (i + 1) as 1 | 2 | 3
        const isActive = step === currentStep
        const isDone = agentMode
          ? (step < currentStep || (step === 2 && currentStep >= 3))
          : step < currentStep

        return (
          <div key={label} className="flex items-center gap-2.5">
            <div
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-full text-sm font-medium transition-colors',
                isActive && 'bg-terracotta text-ivory',
                isDone && 'bg-terracotta/10 text-terracotta',
                !isActive && !isDone && 'bg-warm-sand text-stone-gray'
              )}
            >
              {isDone ? '✓' : step}
            </div>
            <span
              className={cn(
                'text-sm',
                isActive ? 'text-near-black font-medium' : 'text-olive-gray'
              )}
            >
              {label}
            </span>
            {i < steps.length - 1 && (
              <div
                className={cn(
                  'mx-2 h-px w-14',
                  step < currentStep ? 'bg-terracotta/30' : 'bg-border-cream'
                )}
              />
            )}
          </div>
        )
      })}
    </div>
  )
}
