import type { Contract, Project, TemplateStructure } from '@/types'
import { OUTPUT_FORMAT, CHAIN_RULES, MODULE_RULES, DOC_CHAPTER_RULES } from '@/lib/harness/constraints'

function formatModulesDescription(project: Project): string {
  const modules = project.functionModules ?? []
  if (modules.length === 0) {
    return '(暂无功能模块信息，请根据项目技术方向自行划分4-6个功能模块)'
  }
  return modules
    .map(
      (m, i) =>
        `模块${i + 1}：${m.name}\n- 技术内涵：${m.techMeaning}\n- 实现机制：${m.mechanism}\n- 核心技术栈：${m.techStack.map((t) => `${t.name}（${t.desc}）`).join('、')}\n- 应用效益：${m.benefits}`
    )
    .join('\n\n')
}

function formatTemplateDesc(template?: TemplateStructure): string {
  if (!template) return ''
  return `\n模板结构:\n- 标题: ${template.title}\n${template.sections.map((s) => `- ${'  '.repeat(s.level - 1)}${s.heading}`).join('\n')}\n`
}

export function buildAnalysisPrompt(contracts: Contract[]): { system: string; user: string } {
  const sorted = [...contracts].sort((a, b) => a.order - b.order)

  const chains = sorted
    .filter((c) => c.isGeneral)
    .map((general) => ({
      id: general.id,
      general,
      subs: sorted.filter((c) => c.relatedContractId === general.id),
    }))

  let contractList = ''
  let contractIndex = 1

  for (const chain of chains) {
    const chainNumber = chains.indexOf(chain) + 1
    contractList += `链条${chainNumber}（总包合同ID: ${chain.id}）：\n`
    const startDateStr = chain.general.startDate ? `，开始时间=${chain.general.startDate}` : ''
    const endDateStr = chain.general.endDate ? `，结束时间=${chain.general.endDate}` : ''
    contractList += `  ${contractIndex}. 合同${contractIndex}（上游，总包）：甲方=${chain.general.partyA}，乙方=${chain.general.partyB}${chain.general.name ? `，项目名=${chain.general.name}` : ''}${startDateStr}${endDateStr}\n`
    contractIndex++

    for (const sub of chain.subs) {
      const subStartDateStr = sub.startDate ? `，开始时间=${sub.startDate}` : ''
      const subEndDateStr = sub.endDate ? `，结束时间=${sub.endDate}` : ''
      contractList += `  ${contractIndex}. 合同${contractIndex}（下游，分包）：甲方=${sub.partyA}，乙方=${sub.partyB}${sub.name ? `，项目名=${sub.name}` : ''}${subStartDateStr}${subEndDateStr}\n`
      contractIndex++
    }
    contractList += '\n'
  }

  const contractIdWhitelist = sorted.map((c) => c.id).join(', ')

  return {
    system:
      '你是互联网科技领域的资深架构工程师，精通云计算、大数据、人工智能、物联网、区块链、网络安全、移动开发、DevOps等技术方向。只返回JSON，不要其他内容。',
    user: `请分析以下合同信息，为每个合同生成技术协议内容。

合同列表：
${contractList}
${CHAIN_RULES}

核心要求：
1. 业务范围匹配：根据甲乙方名称推断行业和业务领域，生成的项目名称和内容应与双方业务高度相关。
2. 上下游关联：在techMeaning中说明该项目属于哪条链、承接了上游哪些部分。下游功能模块需说明与上游模块的对应关系（细化、延伸还是独立补充）。
3. 按链条顺序输出：同一条链的项目必须连续输出，不得交叉。

每个项目包含：
- contractId: 必须是以下合同ID之一: ${contractIdWhitelist}
- name: 项目名称（如合同未提供，基于技术方向生成）
- techMeaning: 项目总体技术概述（${MODULE_RULES.lengths.techMeaning}），需包含上下游关联说明
- amount: 预估合同金额（万元，合理估算）
- startDate: 项目开始日期（必须使用合同中提供的日期，格式YYYY-MM-DD）
- endDate: 项目结束日期（必须使用合同中提供的日期，格式YYYY-MM-DD）
- functionModules: 功能模块数组（${MODULE_RULES.count}），每个模块包含：
  - name: 模块名称
  - techMeaning: 技术内涵（${MODULE_RULES.lengths.moduleTechMeaning}），下游模块需说明与上游模块的关联
  - mechanism: 实现机制（${MODULE_RULES.lengths.moduleMechanism}）
  - techStack: 核心技术栈（${MODULE_RULES.techStack}，每项含name和desc）
  - benefits: 应用效益（${MODULE_RULES.lengths.benefits}）

${OUTPUT_FORMAT.json}：
{"projects":[{"contractId":"对应合同的id","name":"...","techMeaning":"...","amount":0,"startDate":"...","endDate":"...","functionModules":[{"name":"...","techMeaning":"...","mechanism":"...","techStack":[{"name":"...","desc":"..."}],"benefits":"..."}]}]}`,
  }
}

export function buildTechAgreementPrompt(
  project: Project,
  template?: TemplateStructure
): { system: string; user: string } {
  return {
    system: `你是技术文档专家。${OUTPUT_FORMAT.text}`,
    user: `请为以下项目生成技术协议文档内容：

项目名称：${project.name}
甲方：${project.partyA}
乙方：${project.partyB}
项目开始时间：${project.startDate}
项目结束时间：${project.endDate}
项目总体技术概述：${project.techMeaning}
功能模块：
${formatModulesDescription(project)}
${formatTemplateDesc(template)}

要求：
1. 第一行为文档标题"技术协议"
2. 按章节组织：项目概述、功能模块技术方案
3. ${DOC_CHAPTER_RULES.numbering}

重要：功能模块技术方案部分必须基于提供的功能模块信息，每个模块需详细描述以下内容：
- 模块名称
- 技术内涵：该模块的核心技术原理和实现思路（150-200字）
- 实现机制：具体的实现路径和技术方案（150-200字）
- 核心技术栈：该模块使用的关键技术（5-6项）
- 应用效益：该模块能带来的具体效益（150-200字）
`,
  }
}

export function buildFunctionalSpecPrompt(
  project: Project,
  template?: TemplateStructure
): { system: string; user: string } {
  return {
    system: `你是软件需求分析专家。${OUTPUT_FORMAT.text}`,
    user: `请为以下项目生成功能需求规格说明书：

项目名称：${project.name}
甲方：${project.partyA}
乙方：${project.partyB}
项目开始时间：${project.startDate}
项目结束时间：${project.endDate}
项目总体技术概述：${project.techMeaning}
功能模块：
${formatModulesDescription(project)}
${formatTemplateDesc(template)}

要求生成1个封面和8个章节：
1. 引言与背景 — 编写目的、术语、参考资料
2. 总体描述 — 产品概述、用户画像、运行环境、约束
3. 功能需求 — 基于功能模块，每个功能点的输入/输出/逻辑/规则/异常处理
4. 非功能需求 — 性能、安全、可靠性、可用性
5. 数据需求 — 实体定义、数据字典
6. 接口需求 — 外部接口、内部API设计
7. 界面需求 — UI规范、页面描述

${DOC_CHAPTER_RULES.numbering}。
`,
  }
}

export function buildQCAPrompt(
  project: Project,
  template?: TemplateStructure
): { system: string; user: string } {
  return {
    system: `你是软件项目管理专家。${OUTPUT_FORMAT.text}`,
    user: `请为以下项目生成项目研发进度和质量控制说明文档：

项目名称：${project.name}
甲方：${project.partyA}
乙方：${project.partyB}
项目开始时间：${project.startDate}
项目结束时间：${project.endDate}
项目总体技术概述：${project.techMeaning}
功能模块：
${formatModulesDescription(project)}
${formatTemplateDesc(template)}

要求生成1个封面和8个章节：

1. 项目概述 — 项目背景、目标、范围、参与方
2. 研发进度计划 — 项目阶段划分、里程碑、时间节点
3. 功能模块开发计划 — 各模块开发任务、依赖关系、交付物
4. 质量控制策略 — 质量目标、质量标准、质量保证措施
5. 测试计划 — 单元测试、集成测试、系统测试、验收测试
6. 风险管理 — 风险识别、风险评估、应对措施
7. 沟通与协作 — 团队协作机制、沟通计划、文档管理

${DOC_CHAPTER_RULES.numbering}。`,
  }
}
