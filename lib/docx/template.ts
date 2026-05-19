import mammoth from 'mammoth'
import type { TemplateStructure } from '@/types'

export async function parseTemplate(file: File): Promise<TemplateStructure> {
  const arrayBuffer = await file.arrayBuffer()
  const result = await mammoth.extractRawText({ arrayBuffer })
  const text = result.value
  const lines = text.split('\n')

  const sections: { heading: string; level: number }[] = []
  let title = ''

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue

    const mdMatch = trimmed.match(/^(#{1,3})\s+(.+)$/)
    if (mdMatch) {
      const level = mdMatch[1].length
      const heading = mdMatch[2].trim()
      if (level === 1 && !title) title = heading
      sections.push({ heading, level })
      continue
    }

    const cnMatch = trimmed.match(/^([一二三四五六七八九十]+)[、.]\s*(.+)$/)
    if (cnMatch) {
      const heading = cnMatch[2].trim()
      if (!title) title = heading
      sections.push({ heading, level: 1 })
      continue
    }

    const numMatch = trimmed.match(/^(\d+(?:\.\d+)*)[、.]\s*(.+)$/)
    if (numMatch) {
      const depth = numMatch[1].split('.').length
      sections.push({ heading: numMatch[2].trim(), level: Math.min(depth, 3) })
      continue
    }

    if (trimmed.length < 30 && !trimmed.includes('。') && !trimmed.includes('，')) {
      if (!title) title = trimmed
      sections.push({ heading: trimmed, level: 1 })
    }
  }

  return { title: title || '模板', sections }
}
