<div align="center">
  <img src="./assets/logo.svg" width="56" height="56" alt="GetAPI Logo" />
  <h1>GetAPI n8n 官方节点</h1>
  <p>面向 GetAPI 统一网关的 n8n 官方社区节点，支持文本、图像、视频、语音与账单回执全链路自动化。</p>
  <p>
    <a href="./README.md">English</a> · <strong>简体中文</strong>
  </p>
  <p>
    <a href="https://github.com/getapi-pro/n8n-nodes-getapi/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/getapi-pro/n8n-nodes-getapi/ci.yml?style=flat-square&label=CI" alt="CI" /></a>
    <a href="https://www.npmjs.com/package/n8n-nodes-getapi-pro"><img src="https://img.shields.io/npm/v/n8n-nodes-getapi-pro?style=flat-square&color=0d9488" alt="npm version" /></a>
    <a href="#安全与合规"><img src="https://img.shields.io/badge/Runtime_Deps-0-0f766e?style=flat-square" alt="零运行时依赖" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-334155?style=flat-square" alt="MIT 许可" /></a>
  </p>
  <p>
    <a href="#快速开始">快速开始</a> · <a href="#典型工作流">典型工作流</a> · <a href="#资源与操作">资源与操作</a> · <a href="#安全与合规">安全与合规</a>
  </p>
</div>

---

## 核心能力

使用单个美元预付凭证，即可在任意 n8n 工作流或 AI Agent（`usableAsTool: true`）中调用 [GetAPI](https://getapi.pro)。全部模型下拉列表直接读取实时 [GetAPI 模型目录](https://getapi.pro/api/public/catalog)（5 分钟内存缓存 + 静态兜底），后续平台上线新模型时无需升级节点包。

| 能力 | 说明 |
| :--- | :--- |
| **实时目录动态选型** | 内置 11 个动态 `loadOptions` 方法，自动拉取已发布模型并解析 Gemini 底层模型 ID，同时支持表达式自定义传入 |
| **多协议文本与推理** | 统一接入 OpenAI `/v1/chat/completions`、OpenAI `/v1/responses`（透传 `instructions`）与 Anthropic `/v1/messages`（支持临时 Prompt Caching） |
| **二进制图生视频直连** | 支持 Nano Banana、GPT-Image、MiniMax H3 Image 与 Qwen Image 生图及改图；上游二进制图片可直接连线驱动 Seedance、Kling、Wan、HappyWan 与 MiniMax H3 图生视频 |
| **语音合成、转写与对账** | 支持 MiniMax 与 Qwen/OpenAI 语音合成（输出 `.mp3`/`.wav` 二进制）、输入音频转写，以及 `/v1/generation` 美元结算账单核验 |

> [!TIP]
> **使用 n8n Cloud 或不想安装社区节点？** 可直接导入 [getapi-pro/n8n-workflows](https://github.com/getapi-pro/n8n-workflows) 提供的内置 HTTP Request 工作流模板。

---

## 快速开始

### 1. 安装社区节点

在自托管 n8n 管理界面进入 **Settings / Community Nodes / Install**，输入包名：

```text
n8n-nodes-getapi-pro
```

### 2. 配置凭证

1. 前往 [getapi.pro/keys](https://getapi.pro/keys) 创建 API Key。
2. 在 n8n 中新建 **GetAPI API** 凭证：
   - **API Key**：`sk-getapi-...`
   - **Base URL**：`https://api.getapi.pro`（默认，仅允许 HTTPS，不带末尾斜杠）
3. 点击 **Save**，n8n 会自动请求 `GET /v1/models` 完成连通性测试。
4. 在工作流中添加 **GetAPI** 节点，或直接挂载至 AI Agent 作为工具（`usableAsTool: true`）。

---

## 典型工作流

| 场景 | 节点连接方式 | 输出结果 |
| :--- | :--- | :--- |
| **生图直连图生视频** | `Image / Nano Banana`（二进制 `data`）连接 `Video / Seedance`（`First-Frame Binary Field: data`，勾选下载二进制） | `videoUrl`、`taskId`、`generationId` 与 MP4 二进制文件 |
| **参考图编辑** | 上游图片二进制输入 `Image / GPT` 或 `Image / Nano Banana`（`Reference Binary Fields: data`） | 编辑后图片二进制与 `generationId` |
| **旁白语音合成** | `Audio / Text to Speech`（`minimax/speech-2.8-hd` 或 `qwen/qwen-audio-3.1-tts-flash`） | 可直接推送至下游节点的 `.mp3` / `.wav` 二进制音频 |
| **音频转文字** | 音频节点输入 `Audio / Transcribe`（`Input Binary Field: data`） | 转写文本 `text` 与 `generationId` |
| **单次账单核验** | 将 `{{ $json.generationId }}` 传入 `Generation / Get Usage Receipt` | `/v1/generation` 返回的精确美元扣费与 Token 明细 |

---

## 资源与操作

| 资源 | 操作 | 接口端点 | 要点 |
| :--- | :--- | :--- | :--- |
| **Audio** | Text to Speech | `POST /v1/t2a_v2`, `POST /v1/audio/speech` | MiniMax 支持 URL/Hex 解码，Qwen/OpenAI 直接返回 `.mp3`/`.wav` 二进制 |
| **Audio** | Transcribe | `POST /v1/audio/transcriptions` | Multipart 上传输入二进制音频（上限 25 MB） |
| **Chat** | Chat Completion | `POST /v1/chat/completions` | 动态模型列表、系统提示词、温度与 `generationId` |
| **Chat** | Anthropic Message | `POST /v1/messages` | 可选 `cache_control: ephemeral` 临时提示词缓存 |
| **Chat** | OpenAI Response | `POST /v1/responses` | 自动将 `System Prompt` 作为 `instructions` 透传 |
| **Image** | GPT | `POST /v1/images/generations`, `/v1/images/edits` | 支持二进制参考图 Multipart 编辑与可选二进制下载 |
| **Image** | MiniMax H3 | `POST /v1/images/generations`, `/v1/images/edits` | 支持二进制/HTTPS 参考图、`1K`/`2K`/`4K` 与宽高比 |
| **Image** | Nano Banana | `POST /v1beta/models/{wire}:generateContent` | 目录驱动解析 Gemini 模型 ID、参考图编辑与二进制输出 |
| **Image** | Qwen | `POST /api/v1/services/aigc/multimodal-generation/generation` | 支持参考图输入与可选 URL 转二进制下载 |
| **Video** | Seedance | `POST /api/v3/contents/generations/tasks` | 二进制/URL 首帧图生视频、自动轮询与可选 MP4 下载 |
| **Video** | Kling, Wan, or HappyWan | `POST /api/v1/services/aigc/*/video-synthesis` | 二进制/URL 首帧图生视频、自动轮询与可选 MP4 下载 |
| **Video** | MiniMax H3 | `POST /v2/video_generation` | 可选全系 H3 变体、二进制/URL 首帧与可选 MP4 下载 |
| **Video** | Get Task Status | 各引擎异步查询接口 | 查询任务状态并可选下载已完成的 MP4 |
| **Generation** | Get Usage Receipt | `GET /v1/generation?id=...` | 核验单笔请求的精确美元扣费与缓存命中 |
| **Generation** | List Models | `GET /v1/models` | 获取当前 API Key 可用模型列表 |

> [!NOTE]
> **二进制输出默认策略**
> - `Audio / Text to Speech`、`Image / GPT Image` 与 `Image / MiniMax H3 Image` 在返回内联数据或未显式关闭 `Download Binary Output` 时自动输出二进制文件。
> - `Image / Qwen Image` 与所有 `Video` 操作默认返回媒体 URL；如需传递给下游二进制节点，请在 **Additional Options** 中开启 `Download Binary Output`。

---

## 安全与合规

- **零运行时依赖**：仅声明 `n8n-workflow` 为 `peerDependencies`，不打包任何第三方运行时依赖。
- **零受限内置模块**：ESLint 强制禁止导入 `fs`、`child_process`、`os`、`net`、`http` 与 `https`。
- **可验证供应链**：通过 GitHub Actions **npm OIDC Trusted Publishing** 发布，附带 SLSA provenance 溯源证明。
- **SSRF 防护下载**：外链媒体下载强制 HTTPS，拒绝内嵌凭证，拦截私网/回环/链路本地与 `.local`/`.internal` 地址，且下载时绝不携带 `Authorization` 头。
- **媒体大小限制**：图片输入 `20 MB`、音频输入 `25 MB`、音频下载 `50 MB`、视频下载 `250 MB`。
- **零遥测**：不包含任何统计埋点、追踪或异常上报。

---

## 本地开发

```bash
npm ci
npm run build
npm test
npm run lint
npm pack --dry-run
```

---

## 相关链接

- [快速入门与文档](https://getapi.pro/docs/quickstart)
- [实时模型目录](https://getapi.pro/models)
- [美元透明定价](https://getapi.pro/pricing)
- [API Key 管理](https://getapi.pro/keys)
- [即导即用 n8n 工作流模板](https://github.com/getapi-pro/n8n-workflows)
- [GetAPI 官方 MCP Server](https://github.com/getapi-pro/getapi-mcp-server)
- [更新日志](./CHANGELOG.md)
- [问题反馈](https://github.com/getapi-pro/n8n-nodes-getapi/issues)

## 许可协议

MIT
