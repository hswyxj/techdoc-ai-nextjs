import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Contract, Project } from '@/types'
import { loadAllBlobs, cleanupOrphanBlobs, deleteBlobsBatch } from '@/lib/idb'
import {
  findRelatedContracts,
  findInsertPosition,
  recalculateRelationships,
} from '@/lib/contract-utils'

interface ProjectState {
  contracts: Contract[]
  projects: Project[]
  currentStep: 1 | 2 | 3
  isAnalyzing: boolean
  isGenerating: boolean
  selectedContractId?: string
  generationProgress: { current: number; total: number }

  addContract: (targetContractId?: string) => string
  setSelectedContractId: (id: string | undefined) => void
  reorderContracts: (newOrder: string[]) => void
  removeContract: (id: string) => void
  updateContract: (id: string, updates: Partial<Contract>) => void
  setProjects: (projects: Project[]) => void
  updateProject: (id: string, updates: Partial<Project>) => void
  setCurrentStep: (step: 1 | 2 | 3) => void
  nextStep: () => void
  prevStep: () => void
  setAnalyzing: (v: boolean) => void
  setGenerating: (v: boolean) => void
  setGenerationProgress: (current: number, total: number) => void
  clearProjectBlobs: (projectIds: string[]) => Promise<void>
  hydrateBlobs: () => Promise<void>
}

function genId(): string {
  return Math.random().toString(36).slice(2, 10)
}

export const useProjectStore = create<ProjectState>()(
  persist(
    (set, get) => ({
      contracts: [],
      projects: [],
      currentStep: 1,
      isAnalyzing: false,
      isGenerating: false,
      generationProgress: { current: 0, total: 0 },
      selectedContractId: undefined,

      setSelectedContractId: (id) => set({ selectedContractId: id }),

      reorderContracts: (newOrder) => {
        const { contracts } = get()
        const reordered = newOrder.map((id, index) => {
          const contract = contracts.find((c) => c.id === id)
          if (!contract) {
            throw new Error(`Contract not found: ${id}`)
          }
          return { ...contract, order: index }
        })
        const recalculated = recalculateRelationships(reordered)
        set({ contracts: recalculated })
      },

      addContract: (targetContractId?: string) => {
        const { contracts } = get()
        const id = genId()
        let newContract: Contract
        let insertPosition = contracts.length

        if (targetContractId) {
          const target = contracts.find((c) => c.id === targetContractId)
          insertPosition = findInsertPosition(targetContractId, contracts)
          newContract = {
            id,
            partyA: target?.partyB ?? '',
            partyB: '',
            name: '',
            type: "downstream",
            isGeneral: false,
            order: insertPosition,
            relatedContractId: targetContractId,
            isManualLink: true,
            startDate: '',
            endDate: '',
          }
        } else {
          newContract = {
            id,
            partyA: '',
            partyB: '',
            name: '',
            type: "upstream",
            isGeneral: true,
            order: contracts.length,
            startDate: '',
            endDate: '',
          }
        }

        const shiftedContracts = contracts.map((c) => {
          if (targetContractId && c.order >= insertPosition) {
            return { ...c, order: c.order + 1 }
          }
          return c
        })

        set({
          contracts: [...shiftedContracts, newContract],
          selectedContractId: id,
        })
        return id
      },

      removeContract: (id) => {
        const { contracts, selectedContractId } = get()

        const toDelete = findRelatedContracts(id, contracts)
        const toDeleteSet = new Set(toDelete)
        // 清理存活合同中指向已删除合同的悬空引用
        const filtered = contracts
          .filter((c) => !toDeleteSet.has(c.id))
          .map((c) => {
            if (c.relatedContractId && toDeleteSet.has(c.relatedContractId)) {
              return { ...c, relatedContractId: undefined, isManualLink: false }
            }
            return c
          })
        const recalculated = recalculateRelationships(filtered)
        const reordered = recalculated.map((c, i) => ({ ...c, order: i }))

        const newSelectedId =
          selectedContractId && toDelete.includes(selectedContractId)
            ? undefined
            : selectedContractId

        set({ contracts: reordered, selectedContractId: newSelectedId })
      },

      updateContract: (id, updates) => {
        const { contracts } = get()
        const updated = contracts.map((c) => {
          if (c.id !== id) return c
          const patched = { ...c, ...updates }
          // 手动修改 relatedContractId 时标记为手动设置
          if (updates.relatedContractId !== undefined && !updates.isManualLink) {
            patched.isManualLink = true
          }
          // 选择"无"（relatedContractId 为 undefined）时清除手动标记
          if (updates.relatedContractId === undefined && updates.isManualLink === false) {
            patched.isManualLink = false
          }
          return patched
        })

        // partyA 或 partyB 变更时触发全量重算（isManualLink 的合同会被跳过）
        if (updates.partyA !== undefined || updates.partyB !== undefined) {
          const recalculated = recalculateRelationships(updated)
          set({ contracts: recalculated })
        } else {
          set({ contracts: updated })
        }
      },

      setProjects: (projects) => set({ projects }),

      updateProject: (id, updates) => {
        const { projects } = get()
        set({
          projects: projects.map((p) =>
            p.id === id ? { ...p, ...updates } : p
          ),
        })
      },

      setCurrentStep: (step) => set({ currentStep: step }),

      nextStep: () => {
        const { currentStep } = get()
        if (currentStep < 3) set({ currentStep: (currentStep + 1) as 1 | 2 | 3 })
      },

      prevStep: () => {
        const { currentStep } = get()
        if (currentStep > 1) set({ currentStep: (currentStep - 1) as 1 | 2 | 3 })
      },

      setAnalyzing: (v) => set({ isAnalyzing: v }),
      setGenerating: (v) => set({ isGenerating: v }),
      setGenerationProgress: (current, total) =>
        set({ generationProgress: { current, total } }),

      clearProjectBlobs: async (projectIds) => {
        const { projects } = get()
        const clearedProjects = projects.map((p) => {
          if (!projectIds.includes(p.id)) return p
          return { ...p, docxBlob: null, reqSpecBlob: null, qcaBlob: null }
        })
        set({ projects: clearedProjects })
        await deleteBlobsBatch(projectIds)
      },

      hydrateBlobs: async () => {
        const { projects } = get()
        const validIds = projects.map((p) => p.id)
        await cleanupOrphanBlobs(validIds)
        const allBlobs = await loadAllBlobs()
        const blobMap = new Map(allBlobs.map((b) => [b.projectId, b]))
        const hydrated = projects.map((p) => {
          const blobs = blobMap.get(p.id)
          return {
            ...p,
            docxBlob: blobs?.docxBlob ?? p.docxBlob ?? null,
            reqSpecBlob: blobs?.reqSpecBlob ?? p.reqSpecBlob ?? null,
            qcaBlob: blobs?.qcaBlob ?? p.qcaBlob ?? null,
          }
        })
        set({ projects: hydrated })
      },
    }),
    {
      name: "project_store",
      partialize: (state) => ({
        contracts: state.contracts,
        projects: state.projects.map((p) => ({
          ...p,
          functionModules: p.functionModules || [],
          docxBlob: undefined,
          reqSpecBlob: undefined,
          qcaBlob: undefined,
        })),
        currentStep: state.currentStep,
      }),
    }
  )
)
