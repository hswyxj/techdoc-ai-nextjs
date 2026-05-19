import * as fs from 'fs'
import * as path from 'path'
import * as crypto from 'crypto'
import type { DocType, PromptRecord, TemplateRecord, ErrorRecord, ExperienceStats } from './types'

const EXPERIENCE_DIR = path.join(process.cwd(), '.experience')

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true })
  }
}

function getDir(subdir: string): string {
  const dir = path.join(EXPERIENCE_DIR, subdir)
  ensureDir(dir)
  return dir
}

function hashPrompt(system: string, user: string): string {
  return crypto.createHash('md5').update(system + user).digest('hex').slice(0, 12)
}

// === Prompt Records ===

export function recordPrompt(record: Omit<PromptRecord, 'promptHash' | 'timestamp'> & { system: string; user: string }): void {
  const dir = getDir('prompts')
  const promptHash = hashPrompt(record.system, record.user)
  const filename = `${record.docType}_${new Date().toISOString().slice(0, 10)}.jsonl`
  const filepath = path.join(dir, filename)

  const entry: PromptRecord = { ...record, timestamp: new Date().toISOString(), promptHash }
  fs.appendFileSync(filepath, JSON.stringify(entry) + '\n')
}

export function queryPromptRecords(docType: DocType, limit: number = 50): PromptRecord[] {
  const dir = getDir('prompts')
  if (!fs.existsSync(dir)) return []

  const files = fs.readdirSync(dir).filter((f) => f.startsWith(docType) && f.endsWith('.jsonl'))

  const records: PromptRecord[] = []
  for (const file of files.sort().reverse()) {
    const content = fs.readFileSync(path.join(dir, file), 'utf-8')
    const lines = content.trim().split('\n').filter(Boolean)
    for (const line of lines) {
      try {
        records.push(JSON.parse(line) as PromptRecord)
      } catch {
        // Skip corrupted JSONL lines
      }
    }
    if (records.length >= limit) break
  }

  return records.slice(0, limit)
}

export function getBestPromptVersion(docType: DocType): { promptHash: string; promptVersion: number } | null {
  const records = queryPromptRecords(docType, 100)
  if (records.length === 0) return null

  const passed = records.filter((r) => r.validationPassed)
  if (passed.length === 0) return null

  const byVersion = new Map<number, PromptRecord[]>()
  for (const r of passed) {
    const arr = byVersion.get(r.promptVersion) || []
    arr.push(r)
    byVersion.set(r.promptVersion, arr)
  }

  let bestVersion = 0
  let bestScore = -1
  for (const [version, versionRecords] of Array.from(byVersion.entries())) {
    const allForVersion = records.filter((r) => r.promptVersion === version)
    const passRate = versionRecords.length / allForVersion.length
    const avgRetries = versionRecords.reduce((sum: number, r: PromptRecord) => sum + r.retryCount, 0) / versionRecords.length
    const score = passRate * 100 - avgRetries * 10
    if (score > bestScore) {
      bestScore = score
      bestVersion = version
    }
  }

  const bestRecords = byVersion.get(bestVersion) || []
  return { promptHash: bestRecords[0].promptHash, promptVersion: bestVersion }
}

// === Template Records ===

export function recordTemplate(docType: DocType, parsed: { title: string; sections: { heading: string; level: number }[] }): void {
  const dir = getDir('templates')
  const filepath = path.join(dir, `${docType}.json`)

  let templates: TemplateRecord[] = []
  if (fs.existsSync(filepath)) {
    try {
      templates = JSON.parse(fs.readFileSync(filepath, 'utf-8') as string) as TemplateRecord[]
    } catch {
      templates = []
    }
  }

  const structureKey = parsed.sections.map((s) => `${s.level}:${s.heading}`).join('|')
  const existing = templates.find((t) => {
    const existingKey = t.structure.sections.map((s) => `${s.level}:${s.heading}`).join('|')
    return existingKey === structureKey
  })

  if (existing) {
    existing.occurrenceCount++
    existing.lastSeen = new Date().toISOString()
    if (existing.occurrenceCount >= 3 && !existing.isOfficial) {
      existing.isOfficial = true
    }
  } else {
    templates.push({
      docType,
      structure: { title: parsed.title, sections: parsed.sections },
      occurrenceCount: 1,
      lastSeen: new Date().toISOString(),
      isOfficial: false,
    })
  }

  fs.writeFileSync(filepath, JSON.stringify(templates, null, 2))
}

export function getOfficialTemplate(docType: DocType): TemplateRecord | null {
  const dir = getDir('templates')
  const filepath = path.join(dir, `${docType}.json`)

  if (!fs.existsSync(filepath)) return null

  let templates: TemplateRecord[]
  try {
    templates = JSON.parse(fs.readFileSync(filepath, 'utf-8') as string) as TemplateRecord[]
  } catch {
    return null
  }
  const official = templates.filter((t) => t.isOfficial)
  if (official.length === 0) return null

  return official.sort((a, b) => new Date(b.lastSeen).getTime() - new Date(a.lastSeen).getTime())[0]
}

// === Error Records ===

export function recordError(record: ErrorRecord): void {
  const dir = getDir('errors')
  const filename = `${record.errorCode}_${new Date().toISOString().slice(0, 10)}.jsonl`
  const filepath = path.join(dir, filename)

  fs.appendFileSync(filepath, JSON.stringify(record) + '\n')
}

export function queryErrors(docType: DocType, errorCode?: string, limit: number = 20): ErrorRecord[] {
  const dir = getDir('errors')
  if (!fs.existsSync(dir)) return []

  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jsonl'))
  const records: ErrorRecord[] = []

  for (const file of files.sort().reverse()) {
    const content = fs.readFileSync(path.join(dir, file), 'utf-8')
    const lines = content.trim().split('\n').filter(Boolean)
    for (const line of lines) {
      try {
        const record = JSON.parse(line) as ErrorRecord
        if (record.docType === docType) {
          if (!errorCode || record.errorCode === errorCode) {
            records.push(record)
          }
        }
      } catch {
        // Skip corrupted JSONL lines
      }
    }
    if (records.length >= limit) break
  }

  return records.slice(0, limit)
}

export function getPreventionHints(docType: DocType): string[] {
  const errors = queryErrors(docType, 'VALIDATION_CHAPTER_MISSING', 20)
  if (errors.length === 0) return []

  const chapterCounts = new Map<string, number>()
  for (const error of errors) {
    for (const chapter of error.missingChapters || []) {
      chapterCounts.set(chapter, (chapterCounts.get(chapter) || 0) + 1)
    }
  }

  const hints: string[] = []
  for (const [chapter, count] of Array.from(chapterCounts.entries())) {
    if (count > 1) {
      hints.push(`注意：此类型文档中"${chapter}"章节容易被遗漏（历史出现 ${count} 次），请务必包含。`)
    }
  }
  return hints
}

// === Stats ===

export function getStats(): ExperienceStats {
  const statsPath = path.join(EXPERIENCE_DIR, 'stats.json')
  if (fs.existsSync(statsPath)) {
    try {
      return JSON.parse(fs.readFileSync(statsPath, 'utf-8') as string) as ExperienceStats
    } catch {
      // Fall through to default
    }
  }
  return {
    totalGenerations: 0,
    totalValidationPasses: 0,
    totalErrors: 0,
    byDocType: {} as ExperienceStats['byDocType'],
    lastUpdated: new Date().toISOString(),
  }
}

export function updateStats(docType: DocType, passed: boolean, retryCount: number, errorCode?: string): void {
  const stats = getStats()
  stats.totalGenerations++
  if (passed) stats.totalValidationPasses++
  if (errorCode) stats.totalErrors++

  if (!stats.byDocType[docType]) {
    stats.byDocType[docType] = { generations: 0, validationPasses: 0, avgRetryCount: 0, topErrors: [] }
  }
  const docStats = stats.byDocType[docType]
  docStats.generations++
  if (passed) docStats.validationPasses++
  docStats.avgRetryCount = (docStats.avgRetryCount * (docStats.generations - 1) + retryCount) / docStats.generations
  if (errorCode && !docStats.topErrors.includes(errorCode)) {
    docStats.topErrors.push(errorCode)
    if (docStats.topErrors.length > 5) docStats.topErrors.shift()
  }

  stats.lastUpdated = new Date().toISOString()
  const statsPath = path.join(EXPERIENCE_DIR, 'stats.json')
  ensureDir(EXPERIENCE_DIR)
  fs.writeFileSync(statsPath, JSON.stringify(stats, null, 2))
}
