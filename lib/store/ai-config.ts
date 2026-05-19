import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AIConfig } from '@/types'

interface AIConfigState {
  config: AIConfig
  isConnected: boolean
  setConfig: (config: Partial<AIConfig>) => void
  testConnection: () => Promise<boolean>
}

const defaultConfig: AIConfig = {
  protocol: "anthropic",
  apiUrl: "",
  apiKey: "",
  model: "",
  maxTokens: 100000,
}

export const useAIConfigStore = create<AIConfigState>()(
  persist(
    (set) => ({
      config: defaultConfig,
      isConnected: false,

      setConfig: (partial) =>
        set((state) => ({ config: { ...state.config, ...partial } })),

      testConnection: async () => {
        try {
          const { callAIStream } = await import('@/lib/ai/client')
          const generator = callAIStream(
            [{ role: 'user', content: "说'ok'" }],
            { timeout: 10000 }
          )
          const result = await generator.next()
          if (!result.done) {
            set({ isConnected: true })
            return true
          }
          set({ isConnected: false })
          return false
        } catch {
          set({ isConnected: false })
          return false
        }
      },
    }),
    { name: "ai_cfg" }
  )
)
