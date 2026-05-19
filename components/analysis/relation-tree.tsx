'use client'

import { useProjectStore } from '@/lib/store/project'
import { Badge } from '@/components/ui/badge'
import type { Contract } from '@/types'

const MAX_TREE_DEPTH = 10

function TreeNode({
  contract,
  contracts,
  depth,
  isLast = false,
}: {
  contract: Contract
  contracts: Contract[]
  depth: number
  isLast?: boolean
}) {
  const children = contracts
    .filter((c) => c.relatedContractId === contract.id)
    .sort((a, b) => a.order - b.order)

  return (
    <div style={{ marginLeft: depth > 0 ? 16 : 0 }}>
      <div className="flex items-center gap-2 py-0.5">
        {depth > 0 && (
          <span className="text-stone-gray text-xs">
            {isLast ? '└─' : '├─'}
          </span>
        )}
        <span className="text-dark-warm">
          {contract.partyA} → {contract.partyB}
        </span>
        {contract.isGeneral && (
          <Badge className="bg-status-gold/10 text-status-gold text-xs">
            总包
          </Badge>
        )}
      </div>
      {children.length > 0 && depth < MAX_TREE_DEPTH && (
        <div className="border-l-2 border-status-purple/30 ml-2">
          {children.map((child, index) => (
            <TreeNode
              key={child.id}
              contract={child}
              contracts={contracts}
              depth={depth + 1}
              isLast={index === children.length - 1}
            />
          ))}
        </div>
      )}
      {children.length > 0 && depth >= MAX_TREE_DEPTH && (
        <div className="ml-4 text-xs text-stone-gray py-0.5">
          ... 还有 {children.length} 个子合同（层级过深已折叠）
        </div>
      )}
    </div>
  )
}

export function RelationTree() {
  const contracts = useProjectStore((s) => s.contracts)
  const sorted = [...contracts].sort((a, b) => a.order - b.order)

  // 按总包合同分组
  const chains = sorted
    .filter((c) => c.isGeneral)
    .map((general) => ({
      id: general.id,
      general,
    }))

  if (chains.length === 0) {
    return (
      <div className="text-sm text-stone-gray p-4">
        未指定合同
      </div>
    )
  }

  return (
    <div className="space-y-4 text-sm">
      {chains.map((chain, index) => (
        <div key={chain.id} className="space-y-1">
          <div className="font-medium text-terracotta font-serif">
            链条{index + 1}：{chain.general.partyA} → {chain.general.partyB}
          </div>
          <div className="ml-4">
            {sorted
              .filter((c) => c.relatedContractId === chain.general.id)
              .sort((a, b) => a.order - b.order)
              .map((child) => (
                <TreeNode
                  key={child.id}
                  contract={child}
                  contracts={sorted}
                  depth={1}
                />
              ))}
          </div>
        </div>
      ))}
    </div>
  )
}
