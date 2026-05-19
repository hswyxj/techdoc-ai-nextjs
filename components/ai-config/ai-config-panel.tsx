'use client'

import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible'
import { useAIConfigStore } from '@/lib/store/ai-config'
import { AI_PRESETS } from '@/lib/ai/presets'
import { toast } from 'sonner'

export function AIConfigPanel() {
  const [open, setOpen] = useState(false)
  const { config, setConfig, testConnection, isConnected } = useAIConfigStore()
  const [testing, setTesting] = useState(false)

  const filteredPresets = useMemo(
    () => AI_PRESETS.filter((p) => p.protocol === config.protocol),
    [config.protocol]
  )

  const handlePreset = (preset: (typeof AI_PRESETS)[number]) => {
    setConfig({ ...preset,  apiKey: "" })
    toast.success(`已选择 ${preset.name}`)
  }

  const handleTest = async () => {
    setTesting(true)
    const ok = await testConnection()
    setTesting(false)
    if (ok) {
      toast.success('连接成功')
    } else {
      toast.error('连接失败，请检查配置')
    }
  }

  return (
    <Collapsible open={open} onOpenChange={setOpen} className="flex-1 rounded-generous border border-border-cream bg-ivory">
      <CollapsibleTrigger className="flex w-full items-center justify-between px-5 py-3.5">
        <span className="text-sm font-medium text-near-black">⚙ AI 配置</span>
        <span className="text-xs text-stone-gray">
          {isConnected ? '✓ 已连接' : '未连接'}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-4 border-t border-border-cream px-5 pb-5 pt-4">


        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label className="text-xs text-olive-gray">协议类型</Label>
            <select
              value={config.protocol}
              onChange={(e) =>
                setConfig({
                  protocol: e.target.value as 'openai' | 'anthropic',
                  apiUrl: '',
                  apiKey: '',
                  model: '',
                  apiKeyStyle: undefined,
                })
              }
              className="rounded-generous border border-border-warm bg-parchment px-3 py-2 text-sm text-near-black focus:border-focus-blue focus:outline-none"
            >
              <option value="openai">OpenAI 兼容</option>
              <option value="anthropic">Anthropic</option>
            </select>
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-olive-gray">供应商</Label>
            <div className="flex flex-wrap gap-2">
              {filteredPresets.map((p, i) => (
                <Button
                  key={i+p.name}
                  variant="outline"
                  size="sm"
                  onClick={() => handlePreset(p)}
                  className={
                    config.apiUrl === p.apiUrl
                      ? 'border-terracotta bg-terracotta/5 text-terracotta shadow-ring-terracotta'
                      : 'bg-warm-sand text-charcoal-warm border-border-warm shadow-ring hover:bg-warm-sand/80'
                  }
                >
                  {p.name}
                </Button>
              ))}
              <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handlePreset({
                    name: "",
                    protocol: config.protocol,
                    apiUrl: '',
                    model: '',
                    apiKeyStyle: undefined,
                  })}
                  className={
                    config.apiUrl === ''
                      ? 'border-terracotta bg-terracotta/5 text-terracotta shadow-ring-terracotta'
                      : 'bg-warm-sand text-charcoal-warm border-border-warm shadow-ring hover:bg-warm-sand/80'
                  }
                >
                  其他
                </Button>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-olive-gray">API 地址</Label>
            <Input
              value={config.apiUrl}
              onChange={(e) => setConfig({ apiUrl: e.target.value })}
              placeholder="https://api.example.com/v1/chat/completions"
              className="bg-parchment border-border-warm rounded-generous"
            />
          </div>
          <div className="grid gap-1.5">
            <Label className="text-xs text-olive-gray">API Key</Label>
            <Input
              type="password"
              value={config.apiKey}
              onChange={(e) => setConfig({ apiKey: e.target.value })}
              placeholder="sk-..."
              className="bg-parchment border-border-warm rounded-generous"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label className="text-xs text-olive-gray">模型</Label>
              <Input
                value={config.model}
                onChange={(e) => setConfig({ model: e.target.value })}
                placeholder="gpt-4o"
                className="bg-parchment border-border-warm rounded-generous"
              />
            </div>
            <div className="grid gap-1.5">
              <Label className="text-xs text-olive-gray">Max Tokens</Label>
              <Input
                type="number"
                value={config.maxTokens}
                onChange={(e) =>
                  setConfig({ maxTokens: parseInt(e.target.value) || 4096 })
                }
                className="bg-parchment border-border-warm rounded-generous"
              />
            </div>
          </div>
        </div>

        <Button
          onClick={handleTest}
          disabled={testing || !config.apiUrl || !config.apiKey}
          size="sm"
          variant="outline"
          className="bg-warm-sand text-charcoal-warm border-border-warm shadow-ring"
        >
          {testing ? '测试中...' : '测试连接'}
        </Button>
      </CollapsibleContent>
    </Collapsible>
  )
}
