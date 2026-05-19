import { z } from 'zod'
import type { ParsedContent, DocType } from '@/types'
import { DOC_TYPE_CONSTRAINTS } from './constraints'

export const TechStackItemSchema = z.object({
  name: z.string().min(1, '技术名称不能为空'),
  desc: z.string().min(1, '技术描述不能为空'),
})

export const FunctionModuleSchema = z.object({
  name: z.string().min(1, '模块名称不能为空'),
  techMeaning: z.string().min(20, '技术内涵过短'),
  mechanism: z.string().min(20, '实现机制过短'),
  techStack: z.array(TechStackItemSchema).min(2, '至少需要2项技术栈'),
  benefits: z.string().min(10, '应用效益过短'),
})

export const ProjectAnalysisSchema = z.object({
  contractId: z.string().min(1, 'contractId 不能为空'),
  name: z.string().min(1, '项目名称不能为空'),
  techMeaning: z.string().min(30, '技术概述过短').max(300, '技术概述过长'),
  amount: z.number().min(0),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式必须为 YYYY-MM-DD'),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '日期格式必须为 YYYY-MM-DD'),
  functionModules: z.array(FunctionModuleSchema).min(2, '至少需要2个功能模块'),
})

export const AnalysisResultSchema = z.object({
  projects: z.array(ProjectAnalysisSchema).min(1, '至少需要1个项目'),
})

export type ValidatedProject = z.infer<typeof ProjectAnalysisSchema>

// --- ParsedContent 结构校验 ---

export const ParsedSectionSchema = z.object({
  heading: z.string().min(1, '章节标题不能为空'),
  level: z.number().int().min(1).max(3),
  paragraphs: z.array(z.string().min(1)),
})

export const ParsedContentSchema = z.object({
  title: z.string().min(1, '文档标题不能为空'),
  sections: z.array(ParsedSectionSchema).min(1, '文档至少需要1个章节'),
})

// --- 文档类型业务校验 ---

export interface DocValidationResult {
  success: boolean
  data?: ParsedContent
  errors: string[]
  warnings: string[]
}

// 备选关键词：当主关键词匹配失败时，尝试匹配这些备选词
const ALT_HEADING_KEYWORDS: Record<string, string[]> = {
  '功能模块': ['技术方案', '模块设计', '模块技术', '技术设计'],
  '项目概述': ['项目背景', '项目简介', '概述'],
  '研发进度': ['开发进度', '进度计划', '项目进度'],
  '质量控制': ['质量管理', '质量保障', '质量保证'],
  '引言': ['前言', '简介', '背景', '文档介绍', '编写目的', '目的'],
  '总体描述': ['系统概述', '系统描述', '整体描述', '系统总体', '产品概述'],
  '功能需求': ['功能描述', '功能规格', '功能说明', '功能要求'],
  '非功能需求': ['性能需求', '非功能', '质量需求', '性能要求'],
  '数据需求': ['数据描述', '数据设计', '数据规格'],
  '接口需求': ['接口设计', '接口描述', 'API需求', '对外接口'],
  '界面需求': ['界面设计', 'UI需求', '用户界面', '交互设计', '界面要求'],
  '测试计划': ['测试方案', '测试策略'],
  '风险': ['风险分析', '风险评估', '风险管理'],
  '沟通': ['沟通计划', '沟通管理', '协调机制'],
}

function headingMatchesKeyword(heading: string, keyword: string): boolean {
  if (heading.includes(keyword)) return true
  const alts = ALT_HEADING_KEYWORDS[keyword]
  if (alts) {
    for (const alt of alts) {
      if (heading.includes(alt)) return true
    }
  }
  return false
}

export function validateDocContent(
  content: ParsedContent,
  docType: DocType
): DocValidationResult {
  const errors: string[] = []
  const warnings: string[] = []

  const structResult = ParsedContentSchema.safeParse(content)
  if (!structResult.success) {
    const msgs = structResult.error.issues.map(
      (i) => `结构: ${i.path.join('.')}: ${i.message}`
    )
    return { success: false, errors: msgs, warnings: [] }
  }

  const constraint = DOC_TYPE_CONSTRAINTS[docType]

  for (const chapter of constraint.chapters) {
    const matched = content.sections.find((s) =>
      headingMatchesKeyword(s.heading, chapter.headingKeyword)
    )
    if (!matched && chapter.required) {
      errors.push(`缺少必需章节: "${chapter.headingKeyword}"`)
    }
  }

  return {
    success: errors.length === 0,
    data: content,
    errors,
    warnings,
  }
}
