'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { parseTemplate } from '@/lib/docx/template'
import type { TemplateStructure } from '@/types'
import { toast } from 'sonner'

interface Props {
  onTemplate: (t: TemplateStructure | null) => void
}

export function TemplateManager({ onTemplate }: Props) {
  const [templateName, setTemplateName] = useState<string | null>(null)

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    try {
      const structure = await parseTemplate(file)
      setTemplateName(file.name)
      onTemplate(structure)
      toast.success(`已加载模板: ${file.name}`)
    } catch {
      toast.error('模板解析失败')
    }
  }

  const handleClear = () => {
    setTemplateName(null)
    onTemplate(null)
    toast.info('已清除模板，使用默认结构')
  }

  return (
    <div className="rounded-comfortable border border-border-cream bg-ivory p-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-medium text-near-black font-serif">模板</h3>
          <p className="text-xs text-olive-gray">
            {templateName
              ? `当前: ${templateName}`
              : '使用默认模板（上传 .docx 可自定义章节结构）'}
          </p>
        </div>
        <div className="flex gap-2">
          <label className="cursor-pointer">
            <input
              type="file"
              accept=".docx"
              onChange={handleUpload}
              className="hidden"
            />
            <span className="inline-flex items-center justify-center rounded-md border border-border-warm bg-warm-sand px-3 py-1.5 text-sm text-charcoal-warm shadow-ring hover:bg-warm-sand/80 cursor-pointer">
              上传模板
            </span>
          </label>
          {templateName && (
            <Button variant="ghost" size="sm" onClick={handleClear} className="text-olive-gray hover:text-near-black">
              清除
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
