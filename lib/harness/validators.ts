import { ProjectAnalysisSchema, AnalysisResultSchema, type ValidatedProject, validateDocContent, type DocValidationResult } from './schemas'
import { DOC_TYPE_CONSTRAINTS } from './constraints'
import type { ParsedContent, DocType } from '@/types'

interface ValidationResult {
  valid: ValidatedProject[]
  invalid: Array<{ index: number; errors: string[] }>
}

export function validateAnalysisResult(raw: unknown): ValidationResult {
  const result = AnalysisResultSchema.safeParse(raw)
  if (result.success) {
    return { valid: result.data.projects, invalid: [] }
  }

  if (raw && typeof raw === 'object' && 'projects' in raw && Array.isArray(raw.projects)) {
    return validateProjectsIndividually(raw.projects)
  }

  // AI 可能直接返回数组而非 { projects: [...] } 包装
  if (Array.isArray(raw) && raw.length > 0) {
    return validateProjectsIndividually(raw)
  }

  return { valid: [], invalid: [{ index: -1, errors: ['整体结构不匹配：缺少 projects 数组'] }] }
}

function validateProjectsIndividually(projects: unknown[]): ValidationResult {
  const valid: ValidatedProject[] = []
  const invalid: Array<{ index: number; errors: string[] }> = []

  for (let i = 0; i < projects.length; i++) {
    const projectResult = ProjectAnalysisSchema.safeParse(projects[i])
    if (projectResult.success) {
      valid.push(projectResult.data)
    } else {
      invalid.push({
        index: i,
        errors: projectResult.error.issues.map(
          (issue) => `${issue.path.join('.')}: ${issue.message}`
        ),
      })
    }
  }

  return { valid, invalid }
}

export function formatValidationErrors(invalid: Array<{ index: number; errors: string[] }>): string {
  if (invalid.length === 0) return ''

  const lines = invalid.map((item) => {
    const prefix = item.index >= 0 ? `项目${item.index + 1}` : '全局'
    return `${prefix}: ${item.errors.join('; ')}`
  })

  return `${invalid.length}个项目校验失败:\n${lines.join('\n')}`
}

export function validateDocument(
  content: ParsedContent,
  docType: DocType
): { result: DocValidationResult; errorMessage: string; warningMessage: string } {
  console.log(`validateDocument ===  ${docType} ,${content}`)
  
  const result = validateDocContent(content, docType)

  const errorMessage =
    result.errors.length > 0
      ? `${DOC_TYPE_CONSTRAINTS[docType].label}校验失败:\n${result.errors.map((e) => `  - ${e}`).join('\n')}`
      : ''

  const warningMessage =
    result.warnings.length > 0
      ? `${DOC_TYPE_CONSTRAINTS[docType].label}建议改进:\n${result.warnings.map((w) => `  - ${w}`).join('\n')}`
      : ''

  return { result, errorMessage, warningMessage }
}

export function docTypeLabel(docType: DocType): string {
  return DOC_TYPE_CONSTRAINTS[docType].label
}
