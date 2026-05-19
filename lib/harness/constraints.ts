export const OUTPUT_FORMAT = {
  json: '严格按JSON格式返回，不要包含任何Markdown标记或代码块包裹',
  text: '只输出纯文本。不要HTML/Markdown格式标记',
} as const

export const CHAIN_RULES = `合同按排序形成多条独立项目链，每条链以总包开头，后续合同的甲方等于前一个合同的乙方则为该链的下游分包。如果总包合同没有任何下游合同引用它，则该合同为孤立总包，作为独立的单项目链。不同链条之间的项目彼此独立，不得跨链条引用。`

export const MODULE_RULES = {
  count: '每个项目包含 3-5 个功能模块',
  techStack: '每个模块核心技术栈 3-5 项，每项含 name 和 desc',
  lengths: {
    techMeaning: '项目总体技术概述 100-150字',
    moduleTechMeaning: '技术内涵 150-200字',
    moduleMechanism: '实现机制 150-200字',
    benefits: '应用效益 150-200字',
  },
} as const

export const DOC_CHAPTER_RULES = {
  numbering: '每章节用"一、""二、"等中文数字编号',
} as const

export interface DocChapterConstraint {
  headingKeyword: string
  required: boolean
}

export interface DocTypeConstraint {
  label: string
  chapters: DocChapterConstraint[]
}

export const DOC_TYPE_CONSTRAINTS: Record<import('@/types').DocType, DocTypeConstraint> = {
  techAgreement: {
    label: '技术协议',
    chapters: [
      { headingKeyword: '项目概述', required: true },
      { headingKeyword: '功能模块', required: true },
    ],
  },
  reqSpec: {
    label: '功能需求规格说明书',
    chapters: [
      { headingKeyword: '引言', required: true },
      { headingKeyword: '总体描述', required: true },
      { headingKeyword: '功能需求', required: true },
      { headingKeyword: '非功能需求', required: true },
      { headingKeyword: '数据需求', required: true },
      { headingKeyword: '接口需求', required: true },
      { headingKeyword: '界面需求', required: true },
    ],
  },
  qca: {
    label: '研发进度和质量控制说明',
    chapters: [
      { headingKeyword: '项目概述', required: true },
      { headingKeyword: '研发进度', required: true },
      { headingKeyword: '功能模块', required: true },
      { headingKeyword: '质量控制', required: true },
      { headingKeyword: '测试计划', required: true },
      { headingKeyword: '风险', required: true },
      { headingKeyword: '沟通', required: true },
    ],
  },
} as const
