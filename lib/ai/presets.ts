import type { AIPreset } from '@/types'

export const AI_PRESETS: AIPreset[] = [
  {
    name: "Xiaomi MiMo",
    protocol: "openai",
    apiUrl: "https://token-plan-cn.xiaomimimo.com/v1/chat/completions",
    model: "mimo-v2.5",
  },
  {
    name: "Xiaomi MiMo",
    protocol: "anthropic",
    apiUrl: "https://token-plan-cn.xiaomimimo.com/anthropic/v1/messages",
    model: "mimo-v2.5",
  },
  {
    name: "MiniMax",
    protocol: "openai",
    apiUrl: "https://api.minimaxi.com/v1/chat/completions",
    model: "MiniMax-M2.7",
  },
  {
    name: "MiniMax",
    protocol: "anthropic",
    apiUrl: "https://api.minimaxi.com/anthropic/v1/messages",
    model: "MiniMax-M2.7",
  },
  {
    name: "DeepSeek",
    protocol: "anthropic",
    apiUrl: "https://api.deepseek.com/anthropic/v1/messages",
    model: "deepseek-v4-pro",
  },
  {
    name: "火山方舟",
    protocol: "anthropic",
    apiUrl: "https://ark.cn-beijing.volces.com/api/coding/v1/messages",
    model: "",
  },
  {
    name: "Zhipu GLM",
    protocol: "anthropic",
    apiUrl: "https://open.bigmodel.cn/api/anthropic/v1/messages",
    model: "glm-5",
  }
]
