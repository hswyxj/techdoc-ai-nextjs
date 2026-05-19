import type { Contract, Project } from '@/types'

export interface TreeProject {
  project: Project
  indentLevel: number
  contract: Contract
}

export interface TreeProjectGroup {
  rootContract: Contract
  items: TreeProject[]
}

/**
 * 根据 ID 查找合同
 */
export function findContractById(
  id: string,
  contracts: Contract[]
): Contract | undefined {
  return contracts.find((c) => c.id === id)
}

/**
 * 递归查找所有下游合同（含自身）
 */
export function findRelatedContracts(
  id: string,
  contracts: Contract[]): string[] {
  const result: string[] = [id]
  const children = contracts.filter((c) => c.relatedContractId === id)
  for (const child of children) {
    result.push(...findRelatedContracts(child.id, contracts))
  }
  return result
}

/**
 * 递归查找某个合同的所有下游合同 ID（不含自身）
 */
function findAllDownstream(
  id: string,
  sorted: Contract[]
): string[] {
  const children = sorted.filter((c) => c.relatedContractId === id)
  let result: string[] = []
  for (const child of children) {
    result.push(child.id)
    result = result.concat(findAllDownstream(child.id, sorted))
  }
  return result
}

/**
 * 找到目标合同及其所有下游合同之后的插入位置
 */
export function findInsertPosition(
  targetContractId: string,
  contracts: Contract[]
): number {
  const sorted = [...contracts].sort((a, b) => a.order - b.order)
  const targetIndex = sorted.findIndex((c) => c.id === targetContractId)
  if (targetIndex === -1) {
    return contracts.length
  }

  const downstreamIds = findAllDownstream(targetContractId, sorted)
  const downstreamSet = new Set(downstreamIds)
  let lastIndex = targetIndex
  for (let i = targetIndex + 1; i < sorted.length; i++) {
    if (downstreamSet.has(sorted[i].id)) {
      lastIndex = i
    }
  }
  return lastIndex + 1
}

/**
 * 根据甲乙方名称重新计算所有合同的关联性（全量扫描，支持多分支）
 * - 手动设置的合同（isManualLink: true）保留原有 relatedContractId 不被覆盖
 * - 自动推断的合同：在已处理合同中找 partyA === 当前合同.partyB 的候选
 * - 多个候选时选 order 最大的（遍历顺序中最后出现的，物理距离最近）
 */
export function recalculateRelationships(
  contracts: Contract[]
): Contract[] {
  const sorted = [...contracts].sort((a, b) => a.order - b.order)

  // 第一步：重置所有非手动设置的合同关系
  const reset: Contract[] = sorted.map((c) => {
    if (c.isManualLink) {
      // 手动设置的合同：保留 relatedContractId，重新推导 isGeneral 和 type
      return {
        ...c,
        isGeneral: !c.relatedContractId,
        type: c.relatedContractId ? "downstream" : "upstream",
      }
    }
    return {
      ...c,
      relatedContractId: undefined,
      isGeneral: true,
      type: "upstream" as const,
    }
  })

  // 第二步：为非手动设置的合同找父合同
  for (let i = 0; i < reset.length; i++) {
    const current = reset[i]
    if (current.isManualLink) continue

    // 在已处理的合同中找 partyA === current.partyB 的候选
    const candidates = reset.slice(0, i).filter(
      (c) => c.partyA === current.partyB
    )

    if (candidates.length > 0) {
      // 选 order 最大的（遍历顺序中最后出现的，物理距离最近的直接供应商）
      const parent = candidates[candidates.length - 1]
      reset[i] = {
        ...current,
        relatedContractId: parent.id,
        type: "downstream",
        isGeneral: false,
      }
    }
  }

  return reset
}

/**
 * 计算合同的缩进层级（最大深度 10）
 */
export function getIndentLevel(
  contract: Contract,
  contracts: Contract[],
  maxDepth: number = 10
): number {
  if (!contract.relatedContractId || maxDepth <= 0) {
    return 0
  }
  const parent = findContractById(contract.relatedContractId, contracts)
  if (!parent) {
    return 0
  }
  return 1 + getIndentLevel(parent, contracts, maxDepth - 1)
}

/**
 * 判断拖拽目标是否有效（不能拖到自己的下游下面）
 */
export function isValidDropTarget(
  draggedId: string,
  targetId: string,
  contracts: Contract[]
): boolean {
  const draggedContract = contracts.find((c) => c.id === draggedId)
  if (!draggedContract) {
    return false
  }

  function isDescendant(targetId: string, contract: Contract): boolean {
    const children = contracts.filter(
      (c) => c.relatedContractId === contract.id
    )
    for (const child of children) {
      if (child.id === targetId) {
        return true
      }
      if (isDescendant(targetId, child)) {
        return true
      }
    }
    return false
  }

  return !isDescendant(targetId, draggedContract)
}

/**
 * 将合同和项目构建为树形分组结构
 * 按总包合同分组，递归遍历子合同，匹配对应项目
 */
export function buildProjectTree(
  contracts: Contract[],
  projects: Project[]
): TreeProjectGroup[] {
  const sorted = [...contracts].sort((a, b) => a.order - b.order)
  const projectMap = new Map(projects.map((p) => [p.contractId, p]))
  const roots = sorted.filter((c) => c.isGeneral)

  const groups: TreeProjectGroup[] = []

  for (const root of roots) {
    const items: TreeProject[] = []

    const rootProject = projectMap.get(root.id)
    if (rootProject) {
      items.push({ project: rootProject, indentLevel: 0, contract: root })
    }

    const traverse = (contract: Contract, depth: number) => {
      const children = sorted
        .filter((c) => c.relatedContractId === contract.id)
        .sort((a, b) => a.order - b.order)

      for (const child of children) {
        const childProject = projectMap.get(child.id)
        if (childProject) {
          items.push({ project: childProject, indentLevel: depth, contract: child })
        }
        traverse(child, depth + 1)
      }
    }

    traverse(root, 1)

    if (items.length > 0) {
      groups.push({ rootContract: root, items })
    }
  }

  return groups
}
