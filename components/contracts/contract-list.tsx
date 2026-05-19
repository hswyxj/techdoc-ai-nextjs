'use client'

import { useMemo } from 'react'
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
  arrayMove,
} from '@dnd-kit/sortable'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useProjectStore } from '@/lib/store/project'
import { ContractCard } from './contract-card'
import { getIndentLevel } from '@/lib/contract-utils'

export function ContractList() {
  const {
    contracts,
    selectedContractId,
    addContract,
    setSelectedContractId,
    reorderContracts,
  } = useProjectStore()

  const sortedContracts = useMemo(
    () => [...contracts].sort((a, b) => a.order - b.order),
    [contracts]
  )

  const contractIds = useMemo(
    () => sortedContracts.map((c) => c.id),
    [sortedContracts]
  )

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  )

  function handleDragEnd(event: { active: { id: string | number }; over: { id: string | number } | null }) {
    const { active, over } = event
    if (!over || active.id === over.id) {
      return
    }

    const oldIndex = contractIds.indexOf(String(active.id))
    const newIndex = contractIds.indexOf(String(over.id))
    const newOrder = arrayMove(contractIds, oldIndex, newIndex)
    reorderContracts(newOrder)
  }

  function handleCardSelect(contractId: string) {
    if (selectedContractId === contractId) {
      setSelectedContractId(undefined)
    } else {
      setSelectedContractId(contractId)
    }
  }

  function handleAddDownstream() {
    if (!selectedContractId) {
      return
    }

    const selectedContract = contracts.find((c) => c.id === selectedContractId)
    if (!selectedContract) {
      return
    }

    if (!selectedContract.partyA.trim()) {
      toast.error('请填写甲方名称')
      return
    }

    if (!selectedContract.partyB.trim()) {
      toast.error('请填写乙方名称')
      return
    }

    addContract(selectedContractId)
  }

  return (
    <div className="space-y-5">
      <div className="flex gap-3">
        <Button
          variant="outline"
          size="sm"
          onClick={handleAddDownstream}
          disabled={!selectedContractId}
          className="border-status-purple/30 text-status-purple hover:bg-status-purple/5 bg-transparent disabled:opacity-50 disabled:cursor-not-allowed"
        >
          + 添加下游项目
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => addContract()}
          disabled={!!selectedContractId}
          className="border-status-gold/30 text-status-gold hover:bg-status-gold/5 bg-transparent disabled:opacity-50 disabled:cursor-not-allowed"
        >
          + 添加新项目
        </Button>
      </div>

      {contracts.length === 0 ? (
        <div className="rounded-generous border border-dashed border-border-warm p-10 text-center text-stone-gray">
          暂无合同，请点击上方按钮添加
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={handleDragEnd}
        >
          <SortableContext
            items={contractIds}
            strategy={verticalListSortingStrategy}
          >
            <div className="grid gap-3">
              {sortedContracts.map((c) => (
                <ContractCard
                  key={c.id}
                  contract={c}
                  isSelected={selectedContractId === c.id}
                  onSelect={() => handleCardSelect(c.id)}
                  indentLevel={getIndentLevel(c, contracts)}
                  allContracts={contracts}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  )
}
