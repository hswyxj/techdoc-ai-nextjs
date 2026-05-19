export interface Message {
  role: "system" | "user"
  content: string
}

export interface AIConfig {
  protocol: "openai" | "anthropic"
  apiUrl: string
  apiKey: string
  model: string
  maxTokens: number
  apiKeyStyle?: "bearer" | "api-key"
}

export interface Contract {
  id: string
  name: string
  partyA: string
  partyB: string
  type: "upstream" | "downstream"
  isGeneral: boolean
  order: number
  relatedContractId?: string
  isManualLink?: boolean  // true = 用户手动设置的父子关系，自动推断时不覆盖
  startDate: string
  endDate: string
}

export interface Project {
  id: string
  contractId: string
  chainId?: string  // 链条ID，标识项目属于哪条链条（可选，客户端计算填充）
  name: string
  nameSource: "user" | "ai"
  partyA: string
  partyB: string
  amount: number
  startDate: string
  endDate: string
  techMeaning: string
  mechanism: string
  techStack: TechStackItem[]
  benefits: string
  functionModules?: FunctionModule[]
  docxBlob: Blob | null
  reqSpecBlob: Blob | null
  qcaBlob: Blob | null
}

export interface TechStackItem {
  name: string
  desc: string
}

export interface FunctionModule {
  id: string
  name: string
  techMeaning: string
  mechanism: string
  techStack: TechStackItem[]
  benefits: string
}

export interface ParsedContent {
  title: string
  sections: ParsedSection[]
}

export interface ParsedSection {
  heading: string
  level: number
  paragraphs: string[]
}

export interface TemplateStructure {
  title: string
  sections: { heading: string; level: number }[]
}

export type DocType = 'techAgreement' | 'reqSpec' | 'qca'

export interface AIPreset {
  name: string
  protocol: "openai" | "anthropic"
  apiUrl: string
  model: string
  apiKeyStyle?: "bearer" | "api-key"
}
