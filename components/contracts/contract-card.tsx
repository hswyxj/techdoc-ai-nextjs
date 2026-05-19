'use client'

import { useEffect, useMemo, useRef } from 'react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { useProjectStore } from '@/lib/store/project'
import { findRelatedContracts } from '@/lib/contract-utils'
import type { Contract } from '@/types'

interface Props {
  contract: Contract
  isSelected: boolean
  onSelect: () => void
  indentLevel: number
  allContracts: Contract[]
}

export function ContractCard({ contract, isSelected, onSelect, indentLevel, allContracts }: Props) {
  const { updateContract, removeContract } = useProjectStore()
  const partyARef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!contract.partyA && partyARef.current) {
      partyARef.current.focus()
    }
  }, [contract.id])

  const isGeneral = contract.isGeneral

  // 父合同选择器：排除自身及其所有下游，按 order 排序
  const parentOptions = useMemo(() => {
    const excludedIds = new Set(findRelatedContracts(contract.id, allContracts))
    return allContracts
      .filter((c) => !excludedIds.has(c.id))
      .sort((a, b) => a.order - b.order)
  }, [contract.id, allContracts])

  return (
    <Card
      onClick={onSelect}
      style={{ marginLeft: `${indentLevel * 24}px` }}
      className={`bg-ivory p-5 transition-colors rounded-comfortable cursor-pointer ${
        isSelected
          ? 'border-2 border-status-green shadow-[0px_0px_0px_1px_#22c55e]'
          : 'border border-border-cream'
      } ${
        isGeneral
          ? 'border-l-4 border-l-status-gold'
          : 'border-l-4 border-l-status-purple'
      }`}
    >
      <div className="flex items-start justify-between mb-3" >
        <div className="flex items-center gap-2">
          {isGeneral ? (
            <Badge className="bg-status-gold/10 text-status-gold">总包</Badge>
          ) : (
            <Badge className="bg-status-purple/10 text-status-purple">
              分包 {contract.order + 1}
            </Badge>
          )}
          <Badge variant="outline" className="text-xs border-border-warm text-stone-gray">
            {contract.type === 'upstream' ? '上游' : '下游'}
          </Badge>
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={(e) => {
            e.stopPropagation()
            removeContract(contract.id)
          }}
          className="h-7 text-xs text-error-crimson hover:text-error-crimson/80"
        >
          删除
        </Button>
      </div>

      <div className="grid gap-2.5" >
        <div className="grid gap-1">
          <Label className="cursor-pointer text-xs text-olive-gray">项目名称（选填）</Label>
          <Input
            onClick={(e) => e.stopPropagation()}
            value={contract.name}
            onChange={(e) => updateContract(contract.id, { name: e.target.value })}
            placeholder="留空则 AI 自动生成"
            className="bg-parchment border-border-warm rounded-generous h-9 text-sm"
          />
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <Label className="cursor-pointer text-xs text-olive-gray">甲方（必填）</Label>
            <Input
              onClick={(e) => e.stopPropagation()}
              ref={partyARef}
              value={contract.partyA}
              onChange={(e) =>
                updateContract(contract.id, { partyA: e.target.value })
              }
              placeholder="甲方名称"
              className="bg-parchment border-border-warm rounded-generous h-9 text-sm"
            />
          </div>
          <div className="grid gap-1">
            <Label className="cursor-pointer text-xs text-olive-gray">乙方（必填）</Label>
            <Input
              onClick={(e) => e.stopPropagation()}
              value={contract.partyB}
              onChange={(e) =>
                updateContract(contract.id, { partyB: e.target.value })
              }
              placeholder="乙方名称"
              className="bg-parchment border-border-warm rounded-generous h-9 text-sm"
            />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <Label className="cursor-pointer text-xs text-olive-gray">项目开始时间（必填）</Label>
            <Input
              type="date"
              required
              onClick={(e) => e.stopPropagation()}
              value={contract.startDate}
              onChange={(e) =>
                updateContract(contract.id, { startDate: e.target.value })
              }
              className="bg-parchment border-border-warm rounded-generous h-9 text-sm"
            />
          </div>
          <div className="grid gap-1">
            <Label className="cursor-pointer text-xs text-olive-gray">项目结束时间（必填）</Label>
            <Input
              type="date"
              required
              onClick={(e) => e.stopPropagation()}
              value={contract.endDate}
              onChange={(e) =>
                updateContract(contract.id, { endDate: e.target.value })
              }
              className="bg-parchment border-border-warm rounded-generous h-9 text-sm"
            />
          </div>
        </div>
        <div className="grid gap-1 mt-2">
          <Label className="cursor-pointer text-xs text-olive-gray">上级合同</Label>
          <select
            onClick={(e) => e.stopPropagation()}
            value={contract.relatedContractId ?? ''}
            onChange={(e) => {
              const value = e.target.value
              updateContract(contract.id, {
                relatedContractId: value || undefined,
                isManualLink: value ? true : false,
              })
            }}
            className="bg-parchment border-border-warm rounded-generous h-9 text-sm px-2"
          >
            <option value="">无（作为总包）</option>
            {parentOptions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name || `${c.partyA || '未知甲方'} → ${c.partyB || '未知乙方'}`}
              </option>
            ))}
          </select>
        </div>
      </div>
    </Card>
  )
}
