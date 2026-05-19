# TechDoc AI

基于 AI 大模型的 Web 端技术文档自动分析生成工具。用户提供合同配置信息，系统通过 AI 分析提取项目信息，最终生成标准技术文档。面向内部团队的生产级业务工具。

## 技术栈

- **框架**: Next.js 14 (App Router) + TypeScript
- **UI**: Tailwind CSS + shadcn/ui
- **状态管理**: Zustand (persist 中间件)
- **文档处理**:
  - [docx.js](https://docx.js.org/) - Word 文档生成
  - [mammoth.js](https://github.com/mwilliamson/mammoth.js) - Word 文档解析
  - [FileSaver.js](https://github.com/nickersoft/FileSaver.js) - 文件下载

## 快速开始

### 环境要求

- Node.js 18+
- npm 或 yarn

### 安装依赖

```bash
npm install
```

### 启动开发服务器

```bash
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

1. **合同上传** - 上传并管理上下游合同 Word 文档
2. **AI 分析** - 调用 AI 提取项目信息、生成关系树
3. **文档生成** - 基于模板生成技术文档并下载

### AI 双协议支持

- OpenAI 协议
- Anthropic 协议

支持 SSE 流式响应，实时展示 AI 生成内容。

## 项目结构

```
techdoc-ai-nextjs/
├── app/
│   ├── page.tsx                 # 主页面（单页应用）
│   ├── layout.tsx               # 根布局
│   └── api/ai/route.ts          # AI API 代理路由
├── components/
│   ├── ui/                      # shadcn/ui 基础组件
│   ├── shared/                  # 共享业务组件
│   ├── contracts/               # 合同管理模块
│   ├── analysis/                # 项目分析模块
│   ├── generation/              # 文档生成模块
│   └── ai-config/               # AI 配置面板
├── lib/
│   ├── ai/                      # AI 相关（client、prompts、types）
│   ├── docx/                    # Word 文档处理
│   ├── store/                   # Zustand stores
│   ├── idb.ts                   # IndexedDB 持久化
│   └── utils.ts                 # 工具函数
├── types/
│   └── index.ts                 # 核心类型定义
└── public/                      # 静态资源
```

## 开发命令

```bash
# 启动开发服务器
npm run dev

# 构建生产版本
npm run build

# 代码检查
npm run lint

# 生成代码审查知识图谱
npm run graph:build
```

## 架构说明

### 状态管理

使用 Zustand + persist 中间件，数据持久化到 localStorage。大文件（如 Blob 数据）通过 IndexedDB 持久化，启动时通过 `hydrateBlobs()` 恢复。

### 文档处理流程

1. **解析阶段** - 使用 mammoth.js 解析 .docx 提取标题和章节结构
2. **分析阶段** - 构建提示词调用 AI 提取项目信息
3. **生成阶段** - 使用 docx.js 生成新 .docx 文件
4. **下载** - FileSaver.js 触发浏览器下载

### AI API 架构

```typescript
// 客户端调用入口
lib/ai/client.ts → callAIStream(messages) → AsyncGenerator<string>

// 服务端代理
app/api/ai/route.ts → POST body → SSE stream
```

## License

MIT
