# TechDoc AI

基于 AI 大模型的 Web 端技术文档自动分析生成工具。用户提供合同配置信息，系统通过 AI 分析提取项目信息，最终生成标准技术文档。面向内部团队的生产级业务工具。

## 技术栈

| 层级 | 技术选型 |
|------|---------|
| 框架 | Next.js 14 (App Router) + TypeScript |
| UI | Tailwind CSS + shadcn/ui（Radix UI） |
| 状态管理 | Zustand + persist 中间件（localStorage） |
| AI 集成 | OpenAI / Anthropic 双协议，SSE 流式响应 |
| 文档处理 | mammoth.js（解析）+ docx.js（生成）+ JSZip（ZIP 打包） |
| 持久化 | localStorage（配置）+ IndexedDB（Blob） |

## 快速开始

### 环境要求

- Node.js 18+
- npm

### 安装与启动

```bash
npm install
npm run dev
```

访问 [http://localhost:3000](http://localhost:3000)

### 生产构建

```bash
npm run build
npm start
```

## 功能特性

### 三步工作流

1. **合同配置** - 配置上下游合同信息，自动推断供应链关系
2. **AI 分析** - 调用 AI 提取项目信息、技术栈、功能模块
3. **文档生成** - AI 生成技术协议、需求规格、研发进度等文档

### Agent 模式（核心能力）

一键完成分析 + 文档生成，带三级自愈和经验积累：

- **Level 1** - 指数退避重试（网络错误、API 超时）
- **Level 2** - 校验反馈自愈（缺失章节自动补全）
- **Level 3** - 经验积累（历史 prompt 效果记录）

任务看板实时显示每个任务的生成进度，支持批量下载 ZIP。

### AI 双协议支持

- OpenAI 协议
- Anthropic 协议

支持 SSE 流式响应，实时展示 AI 生成内容。

## 项目结构

```
app/
  page.tsx                     # 主页面（单页应用）
  api/ai/route.ts              # AI API 代理路由（SSE 流式响应）
  api/agent/                   # Agent API
    start/route.ts             #   启动 Agent 会话
    tasks/[id]/route.ts        #   查询任务状态
    download/route.ts          #   下载单个文档
    download/zip/route.ts      #   批量下载 ZIP
components/
  ui/                          # shadcn/ui 基础组件
  shared/                      # StepNav、BottomBar
  contracts/                   # 合同管理
  analysis/                    # AI 分析（非 Agent 模式）
  generation/                  # 文档生成
  ai-config/                   # AI 配置面板
  task-board/                  # Agent 任务看板（含实时进度条）
hooks/
  use-analysis.ts              # 分析逻辑 hook
  use-agent-flow.ts            # Agent 模式状态管理（持久化）
lib/
  ai/                          # client.ts、prompts.ts、json-parser.ts
  agent/                       # orchestrator.ts、loop.ts、tools.ts
  docx/                        # parser.ts、template.ts、builder.ts
  store/                       # project.ts、ai-config.ts
  harness/                     # AI 输出校验（Zod schemas）
  contract-utils.ts            # 合同关系推断
  idb.ts                       # IndexedDB 持久化
types/index.ts                 # 核心类型定义
```

## 开发命令

```bash
npm run dev          # 启动开发服务器
npm run build        # 构建生产版本
npm run lint         # 代码检查
npm run graph:build  # 生成代码审查知识图谱
```

## 架构说明

### 数据流

```
Step 1: ContractList → 用户配置上下游合同
        ↓
Step 2: Agent 模式 → 一键分析+生成（useAgentFlow → /api/agent/start → TaskBoard）
        非 Agent 模式 → AnalysisView → AI 分析 → ProjectCard 编辑
        ↓
Step 3: DocGenerator → AI 生成文档 → docx.js 打包下载
```

### AI API 三层结构

1. **提示词构建** (`lib/ai/prompts.ts`) - builder 函数返回 `{ system, user }`
2. **服务端代理** (`app/api/ai/route.ts`) - 适配 OpenAI/Anthropic 协议，返回 SSE 流
3. **客户端消费** (`lib/ai/client.ts`) - `callAIStream()` AsyncGenerator 逐 chunk yield

### 状态持久化

- Zustand + persist 中间件存 localStorage（Blob 通过 `partialize` 剥离）
- IndexedDB 独立存储 Blob，启动时 `hydrateBlobs()` 恢复
- `useAgentFlow` 中 `agentMode`/`agentSessionId` 持久化，刷新可恢复 Agent 会话

### Agent 任务进度

`AgentTask.progress` 字段（0-100）由 orchestrator 在 `task_progress` 事件中实时更新，TaskBoard 每 2 秒轮询展示。

## 打赏

如果这个项目对你有帮助，欢迎请作者喝杯咖啡 ☕

<img src="hsw.jpg" alt="打赏二维码" width="300" />

> 您的每一份支持都是我持续维护的动力，感谢！

## License

MIT
