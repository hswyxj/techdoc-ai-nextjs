# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

AI智能项目技术文档分析整理系统 — 基于 AI 大模型的 Web 端技术文档自动生成工具。用户上传合同 Word 文档，系统通过 AI 分析提取项目信息，最终生成标准技术文档。支持 Agent 模式：一键完成分析+文档生成，带三级自愈和经验积累。

## 开发命令

```bash
npm run dev          # 启动开发服务器
npm run build        # 构建生产版本
npm run lint         # 代码检查
npm run graph:build  # 生成代码审查知识图谱
```

无测试框架，无 test 脚本。

## 回答偏好

- 回复使用中文
- 代码修改前先简要说明修改思路，不要直接给出代码
- 遇到有多种实现方案时，列出选项让我选择，而不是直接选一种

## 技术栈

| 层级 | 技术选型 |
|------|---------|
| 框架 | Next.js App Router |
| 语言 | TypeScript 严格模式 |
| 状态管理 | Zustand + persist 中间件（localStorage） |
| UI | shadcn/ui（Radix UI + Tailwind CSS） |
| AI 集成 | OpenAI / Anthropic 双协议，SSE 流式响应 |
| 文档处理 | mammoth.js（解析）+ docx.js（生成）+ JSZip（ZIP 打包） |
| 持久化 | localStorage（配置）+ IndexedDB（Blob） |

## 核心架构

### 数据流

单页应用（`app/page.tsx`），三步向导通过 `currentStep` 状态控制：

```
Step 1: ContractList → 用户配置上下游合同
        ↓
Step 2: Agent 模式 → 一键分析+生成（useAnalysis hook → /api/agent/start → TaskBoard）
        非 Agent 模式 → AnalysisView → AI 分析 → ProjectCard 编辑
        ↓
Step 3: DocGenerator → AI 生成文档 → docx.js 打包下载
```

### AI API 三层结构（项目最核心部分）

1. **提示词构建** (`lib/ai/prompts.ts`)：builder 函数返回 `{ system, user }`
2. **服务端代理** (`app/api/ai/route.ts`)：根据 `protocol` 字段适配 OpenAI/Anthropic 协议，返回 SSE 流
3. **客户端消费** (`lib/ai/client.ts`)：`callAIStream()` 是 AsyncGenerator，逐 chunk yield 文本

**注意**：Anthropic 协议下 `system` 需从 messages 提取并作为顶层字段发送（`route.ts` 中有专门处理）。两个协议的 SSE 事件格式不同，解析逻辑分别处理。

**流式 JSON 恢复**（`lib/ai/json-parser.ts`）：`tryParsePartialJSON()` 三级恢复策略：
1. 完整 JSON 解析
2. 括号计数闭合
3. 逐对象增量提取

### Agent 系统（三级自愈）

Agent 模式是项目的核心差异化能力。架构：`orchestrator → loop → tools`。

**数据流**：
```
/app/api/agent/start → orchestrator.startSession()
  → loop.runLoop() 循环调用 AI + 执行工具
  → tools 提供 read_contract / generate_document / download_file 等
  → 任务状态存储在内存中，通过 /api/agent/tasks/all 轮询
```

**三级自愈机制**：

| 级别 | 触发条件 | 处理逻辑 | 终止条件 |
|------|---------|---------|---------|
| Level 1 指数退避重试 | 网络错误、API 超时 | 指数退避（1s→2s→4s），最多 4 次尝试 | 成功或尝试耗尽 |
| Level 2 校验反馈自愈 | AI 生成文档未通过结构校验 | 将缺失章节作为纠正反馈注入 prompt，重新生成 | 校验通过或超过 10 轮 |
| Level 3 经验积累 | 每次文档生成完成 | 记录 prompt 效果、校验结果到 `.experience/` | — |

**经验系统**：`.experience/` 目录（JSONL 文件，已 gitignore）存储历史 prompt、模板、错误记录。生成前从经验库获取预防提示追加到 prompt 末尾（最多 5 条，30 天老化）。

**任务进度跟踪**：`AgentTask` 类型含 `progress?: number` 字段（0-100），orchestrator 在 `task_progress` 事件中实时更新（生成 10% → 校验 70% → 构建 85% → 完成 100%）。TaskBoard 每 2 秒轮询，总进度 = (已完成×100 + 运行中 progress 之和) / 总数。

### 状态持久化

Zustand + persist 中间件存 localStorage，**Blob 不进 localStorage**：

- `project.ts` store：`partialize` 剥离 `docxBlob`、`reqSpecBlob`、`qcaBlob`
- `lib/idb.ts`：IndexedDB CRUD，独立存储 Blob
- 启动时 `hydrateBlobs()` 从 IndexedDB 恢复 Blob 到项目状态
- `use-agent-flow.ts`：`agentMode` 和 `agentSessionId` 持久化到 localStorage，刷新页面可恢复 Agent 会话（初始值统一为 `true` 避免 hydration mismatch，`useEffect` 挂载后从 localStorage 覆盖）

### 合同关系推断

`lib/contract-utils.ts` 的 `recalculateRelationships()` 自动推断上下游：按 `order` 排序，匹配 `partyA[N] === partyB[N-1]`（供应链模式）。新增/删除/重排合同时必须调用此函数。

### Hook 架构

- `hooks/use-analysis.ts`：提取的分析逻辑 hook，Agent 模式和非 Agent 模式复用。管理流式输出、计时器、取消、重试对话框。
- `hooks/use-agent-flow.ts`：Agent 模式状态管理 hook。封装 `agentMode`/`agentSessionId`/`isAgentRunning` 状态，localStorage 持久化，hydration 安全。切换关闭 Agent 模式时自动清空 session。任务全部完成后 `completeAgent()` 重置 `isAgentRunning`。

## 目录结构

```
app/page.tsx                     # 主页面（单页应用）
app/api/ai/route.ts              # AI API 代理路由（SSE 流式响应）
app/api/agent/                   # Agent API
  start/route.ts                 #   启动 Agent 会话
  tasks/[id]/route.ts            #   查询任务状态（含 "all" 查询全部）
  download/route.ts              #   下载单个文档
  download/zip/route.ts          #   批量下载 ZIP（JSZip）
components/
  ui/                            # shadcn/ui 基础组件
  shared/                        # StepNav、BottomBar
  contracts/                     # Step 1：合同管理
  analysis/                      # Step 2：AI 分析（非 Agent 模式）
  generation/                    # Step 3：文档生成
  ai-config/                     # AI 配置面板
  task-board/                    # Agent 模式任务看板
hooks/
  use-analysis.ts                # 分析逻辑 hook（流式、校验、重试）
  use-agent-flow.ts              # Agent 模式状态管理（持久化、session、进度）
lib/
  ai/                            # client.ts、prompts.ts、types.ts、presets.ts、json-parser.ts
  agent/                         # orchestrator.ts、loop.ts、tools.ts、types.ts、experience-db.ts
  docx/                          # parser.ts、template.ts、builder.ts
  store/                         # project.ts、ai-config.ts
  harness/                       # AI 输出校验（Zod schemas、约束规则、验证器）
  contract-utils.ts              # 合同关系推断
  idb.ts                         # IndexedDB 持久化
types/index.ts                   # 核心类型定义
.experience/                     # Agent 经验数据（gitignore，不要提交）
```

## 分层架构

- **展示层** (`app/*`, `components/*`)：UI 组件、页面布局
- **业务逻辑层** (`lib/ai/`, `lib/docx/`, `lib/agent/`)：AI 调用、文档处理、Agent 编排
- **数据层** (`lib/store/`, `lib/idb.ts`)：状态管理、持久化
- **类型层** (`types/index.ts`)：共享类型定义

**规则**：上层可调用下层，下层不能调用上层。

## 代码规范

### TypeScript
- 严格 TypeScript，避免 any
- 函数式组件，具名导出（路由文件除外）
- async/await 替代链式 Promise
- 描述性变量名，避免缩写
- 不要遗留死代码和注释掉的代码
- 优先使用 for...of 而非 forEach，禁止使用 var

### 代码结构
- **禁止三元嵌套**：完全禁止三元运算符（`? :`），必须用 if/else 替代
- **嵌套控制**：超过 2 层必须提取为独立函数，优先使用卫语句
- **高内聚低耦合**：单一职责，模块间通过接口通信
- **设计模式**：复杂业务逻辑使用策略模式、工厂模式等

### 样式

所有样式必须符合 `DESIGN.md` 设计规范（Claude 风格：暖色调、衬线标题、parchment 背景）。

## Skills 强制触发规则

项目定义了 14 个 Skills，存放在 `.claude/skills/` 目录。**以下场景必须先读取对应 SKILL.md 再动手，不可跳过。**

| 场景 | 触发条件 | 必须读取 |
|------|---------|---------|
| 创建组件 | "创建组件"、"新建组件" | `.claude/skills/components/create-component/SKILL.md` |
| 重构组件 | "重构组件"、"拆分组件" | `.claude/skills/components/refactor-component/SKILL.md` |
| 状态选型 | "用 Zustand 还是 Context" | `.claude/skills/components/state-management/SKILL.md` |
| 排查报错 | 报告报错但不确定原因 | `.claude/skills/debugging/error-triage/SKILL.md` |
| 修 bug | "修 bug"、"这个有 bug" | `.claude/skills/debugging/reproduce-fix/SKILL.md` |
| SSE/流式问题 | AI API 异常、JSON 解析失败 | `.claude/skills/debugging/streaming-issues/SKILL.md` |
| 布局问题 | "布局乱了"、"对不齐" | `.claude/skills/styles/layout-debug/SKILL.md` |
| 响应式 | "移动端适配"、"响应式" | `.claude/skills/styles/responsive-design/SKILL.md` |
| 暗色模式 | "暗色模式"、"主题切换" | `.claude/skills/styles/theme-switch/SKILL.md` |
| 性能优化 | "加载慢"、"bundle 太大" | `.claude/skills/performance/bundle-analyze/SKILL.md` |
| 渲染优化 | "渲染卡"、"重渲染" | `.claude/skills/performance/render-optimization/SKILL.md` |
| 懒加载 | "首屏优化"、"懒加载" | `.claude/skills/performance/lazy-loading/SKILL.md` |
| 新功能 | "做个新功能"、"实现XX模块" | `.claude/skills/workflow/design-to-plan/SKILL.md` |
| AI 输出功能 | 新增 prompt、修改输出格式 | `.claude/skills/workflow/harness-first/SKILL.md` |

## Skill routing

When the user's request matches an available skill, invoke it via the Skill tool. When in doubt, invoke the skill.

Key routing rules:
- Product ideas/brainstorming → invoke /office-hours
- Strategy/scope → invoke /plan-ceo-review
- Architecture → invoke /plan-eng-review
- Design system/plan review → invoke /design-consultation or /plan-design-review
- Full review pipeline → invoke /autoplan
- Bugs/errors → invoke /investigate
- QA/testing site behavior → invoke /qa or /qa-only
- Code review/diff check → invoke /review
- Visual polish → invoke /design-review
- Ship/deploy/PR → invoke /ship or /land-and-deploy
- Save progress → invoke /context-save
- Resume context → invoke /context-restore
