import type { Project } from '@/types'

export interface PartialAnalysisResult {
  projects: Partial<Project>[]
  complete: boolean
}

export function tryParsePartialJSON(text: string, expectedCount?: number): PartialAnalysisResult | null {
  if (!text || text.trim().length === 0) {
    return null
  }

  // Strip markdown code block wrapper (```json ... ``` or ``` ... ```)
  const stripped = text.replace(/^```(?:json)?\s*\n?/i, '').replace(/\n?```\s*$/i, '').trim()

  // Try full parse first
  try {
    const parsed = JSON.parse(stripped)
    if (parsed?.projects && Array.isArray(parsed.projects)) {
      const complete = expectedCount != null
        ? parsed.projects.length >= expectedCount
        : true
      return { projects: parsed.projects, complete }
    }
    // AI 可能直接返回数组而非 { projects: [...] } 包装
    if (Array.isArray(parsed) && parsed.length > 0 && parsed[0]?.contractId) {
      const complete = expectedCount != null
        ? parsed.length >= expectedCount
        : true
      return { projects: parsed, complete }
    }
    return null
  } catch {
    // Parse failed, try to fix common partial JSON issues
  }

  // Strategy 1: Try to close incomplete JSON structure
  try {
    // Count open/close braces and brackets
    let braceCount = 0
    let bracketCount = 0
    let inString = false
    let escapeNext = false

    for (const char of stripped) {
      if (escapeNext) {
        escapeNext = false
        continue
      }
      if (char === '\\') {
        escapeNext = true
        continue
      }
      if (char === '"') {
        inString = !inString
        continue
      }
      if (inString) continue

      if (char === '{') braceCount++
      else if (char === '}') braceCount--
      else if (char === '[') bracketCount++
      else if (char === ']') bracketCount--
    }

    // Try to close the JSON
    let fixed = stripped

    // Remove trailing incomplete string
    fixed = fixed.replace(/,\s*"[^"]*$/, '')

    // Remove trailing comma
    fixed = fixed.replace(/,\s*$/, '')

    // Close open brackets/braces
    for (let i = 0; i < bracketCount; i++) {
      fixed += ']'
    }
    for (let i = 0; i < braceCount; i++) {
      fixed += '}'
    }

    const parsed = JSON.parse(fixed)
    if (parsed?.projects && Array.isArray(parsed.projects)) {
      const complete = expectedCount != null
        ? parsed.projects.length >= expectedCount
        : false
      return { projects: parsed.projects, complete }
    }
  } catch {
    // Strategy 2 failed
  }

  // Strategy 2: Try to extract projects array incrementally
  try {
    const projectsMatch = stripped.match(/"projects"\s*:\s*\[/)
    if (!projectsMatch) return null

    const startIndex = stripped.indexOf(projectsMatch[0]) + projectsMatch[0].length - 1
    let depth = 0
    let endIndex = startIndex

    for (let i = startIndex; i < stripped.length; i++) {
      const char = stripped[i]
      if (char === '[' || char === '{') depth++
      else if (char === ']' || char === '}') {
        depth--
        if (depth === 0) {
          endIndex = i + 1
          break
        }
      }
    }

    if (endIndex > startIndex) {
      const projectsJson = stripped.substring(startIndex, endIndex)

      // Extract individual project objects using bracket counting
      const validProjects: Partial<Project>[] = []
      let depth = 0
      let objStart = -1
      let inStr = false
      let esc = false

      for (let i = 0; i < projectsJson.length; i++) {
        const ch = projectsJson[i]
        if (esc) { esc = false; continue }
        if (ch === '\\') { esc = true; continue }
        if (ch === '"') { inStr = !inStr; continue }
        if (inStr) continue

        if (ch === '{') {
          if (depth === 0) objStart = i
          depth++
        } else if (ch === '}') {
          depth--
          if (depth === 0 && objStart >= 0) {
            try {
              const obj = JSON.parse(projectsJson.substring(objStart, i + 1))
              if (obj.name || obj.contractId) {
                validProjects.push(obj)
              }
            } catch {
              // Skip invalid objects
            }
            objStart = -1
          }
        }
      }

      if (validProjects.length > 0) {
        const complete = expectedCount != null
          ? validProjects.length >= expectedCount
          : false
        return { projects: validProjects, complete }
      }
    }
  } catch {
    // Strategy 3 failed
  }

  return null
}
