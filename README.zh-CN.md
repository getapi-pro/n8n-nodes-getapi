# n8n-nodes-getapi

**简体中文** | [English](./README.md)

[**GetAPI (`https://getapi.pro`)**](https://getapi.pro) 官方 **n8n** 社区节点包。在同一美元预付费余额（0% 充值手续费、零提示词数据留存）下，直接在 n8n 工作流中调用原生大模型接口、图像生成和多引擎异步视频生成任务。

严格按 n8n Creator Portal 官方认证规范构建：
- **零运行时依赖**（仅声明 `peerDependencies: n8n-workflow`）
- **无受限 Node 内置模块导入**（不使用 `fs`、`child_process`、`os`、`net`、`http`/`https`）
- **MIT 开源协议**
- **内置 GitHub Actions `--provenance` 发布工作流**（`.github/workflows/publish.yml`）

## 支持的资源与操作

| 资源 | 操作 | 接口 | 默认 / 支持模型 |
| --- | --- | --- | --- |
| **Chat / LLM** | Chat Completion | `POST /v1/chat/completions` | `openai/gpt-6.3-astra`（支持自定义目录模型 ID） |
| **Chat / LLM** | Anthropic Message | `POST /v1/messages` | `anthropic/claude-sonnet-4-6`（支持可选 `cache_control: ephemeral`） |
| **Chat / LLM** | OpenAI Response | `POST /v1/responses` | `openai/gpt-6.3-astra`（支持自定义目录模型 ID） |
| **Image** | Nano Banana | `POST /v1beta/models/{wire}:generateContent` | `google/nano-banana-3`、`google/nano-banana-2`（直接输出二进制图片） |
| **Image** | Qwen Image | `POST /api/v1/services/aigc/multimodal-generation/generation` | `qwen/qwen-image-3.0-pro`、`qwen/qwen-image-3.0` |
| **Video** | Seedance (Ark v3) | `POST /api/v3/contents/generations/tasks`（可选自动轮询） | `bytedance/seedance-2.5`、`2.5-flash`、`2.0` |
| **Video** | Kling / Wan (DashScope) | `POST /api/v1/services/aigc/*/video-synthesis`（可选自动轮询） | `kuaishou/kling-4.0`、`4.0-omni`、`alibaba/wan-3.0`、`3.0-prime` |
| **Video** | MiniMax H3 | `POST /v2/video_generation`（可选自动轮询） | `minimax/minimax-h3` |
| **Video** | Get Task Status | 对应引擎查询接口 | `seedance`、`dashscope`、`minimax` |
| **Generation** | Get Usage Receipt | `GET /v1/generation?id=...` | 凭 `x-getapi-generation-id` 核验逐笔美元账单 |
| **Generation** | List Models | `GET /v1/models` | 获取当前端点可用模型列表 |

## 快速接入

1. 在 [getapi.pro/keys](https://getapi.pro/keys) 创建 API Key。
2. 在 n8n 打开 **Settings -> Community Nodes -> Install**，输入 `n8n-nodes-getapi-pro`（待 npm 发布上线后可直接安装）。
3. 新建 **GetAPI API** 凭证，填入 `API Key` 与 `Base URL`（默认 `https://api.getapi.pro`）。
4. 将 **GetAPI** 节点拖入工作流即可使用（已启用 `usableAsTool: true`，可直接作为 AI Agent Tool）。

## 本地开发与校验

```bash
npm ci
npm run build
npm test
npm run lint
```

## 相关链接

- [GetAPI 快速接入文档](https://getapi.pro/docs/quickstart)
- [模型目录与按规格定价](https://getapi.pro/models)
- [AI 视频 API 工作流方案](https://getapi.pro/solutions/ai-video-api)
- [GetAPI 免插件 n8n JSON 模板仓库](https://github.com/getapi-pro/n8n-workflows)
