import type { ParsedContent, ParsedSection } from '@/types'

export function parseAIContent(raw: string): ParsedContent {
  const lines = raw.split('\n')
  const sections: ParsedSection[] = []
  let title = ''
  let currentSection: ParsedSection | null = null

  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) continue

    const headingMatch = matchHeading(trimmed)
    if (headingMatch) {
      const { heading, level } = headingMatch
      if (level === 1 && !title) {
        title = heading
      }
      currentSection = { heading, level, paragraphs: [] }
      sections.push(currentSection)
      continue
    }

    if (currentSection) {
      currentSection.paragraphs.push(trimmed)
    } else {
      currentSection = { heading: title || '正文', level: 1, paragraphs: [trimmed] }
      sections.push(currentSection)
    }
  }

  return { title: title || '文档', sections }
}

function matchHeading(line: string): { heading: string; level: number } | null {
  const stripped = stripBold(line)

  const mdMatch = stripped.match(/^(#{1,3})\s+(.+)$/)
  if (mdMatch) {
    return { heading: mdMatch[2].trim(), level: mdMatch[1].length }
  }

  const cnMatch = stripped.match(/^([一二三四五六七八九十]+)[、.]\s*(.+)$/)
  if (cnMatch) {
    return { heading: cnMatch[2].trim(), level: 1 }
  }

  const numMatch = stripped.match(/^(\d+(?:\.\d+)*)[、.]\s*(.+)$/)
  if (numMatch) {
    const depth = numMatch[1].split('.').length
    return { heading: numMatch[2].trim(), level: Math.min(depth, 3) }
  }

  return null
}

export function stripBold(text: string): string {
  return text.replace(/\*\*(.+?)\*\*/g, '$1')
}
