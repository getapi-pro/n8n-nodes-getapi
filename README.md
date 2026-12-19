# n8n-nodes-getapi

[简体中文](./README.zh-CN.md) | **English**

Official **n8n** community node for [**GetAPI (`https://getapi.pro`)**](https://getapi.pro). Run native LLM endpoints, image generation, and multi-engine async video workflows under one USD prepaid balance with zero top-up fees and zero prompt data retention.

Designed to meet n8n Creator Portal verification standards:
- **Zero runtime dependencies** (`n8n-workflow` is a peer dependency only)
- **No restricted Node built-in imports** (`fs`, `child_process`, `os`, `net`, `http`/`https`)
- **MIT license**
- **GitHub Actions npm provenance workflow** (`.github/workflows/publish.yml`)

## Supported Resources & Operations

| Resource | Operation | Endpoint | Default / Supported Models |
| --- | --- | --- | --- |
| **Chat / LLM** | Chat Completion | `POST /v1/chat/completions` | `openai/gpt-6.3-astra` (or any catalog ID) |
| **Chat / LLM** | Anthropic Message | `POST /v1/messages` | `anthropic/claude-sonnet-4-6` (optional ephemeral prompt caching) |
| **Chat / LLM** | OpenAI Response | `POST /v1/responses` | `openai/gpt-6.3-astra` (or any catalog ID) |
| **Image** | Nano Banana | `POST /v1beta/models/{wire}:generateContent` | `google/nano-banana-3`, `google/nano-banana-2` (outputs binary image) |
| **Image** | Qwen Image | `POST /api/v1/services/aigc/multimodal-generation/generation` | `qwen/qwen-image-3.0-pro`, `qwen/qwen-image-3.0` |
| **Video** | Seedance (Ark v3) | `POST /api/v3/contents/generations/tasks` (+ optional poll) | `bytedance/seedance-2.5`, `2.5-flash`, `2.0` |
| **Video** | Kling / Wan (DashScope) | `POST /api/v1/services/aigc/*/video-synthesis` (+ optional poll) | `kuaishou/kling-4.0`, `4.0-omni`, `alibaba/wan-3.0`, `3.0-prime` |
| **Video** | MiniMax H3 | `POST /v2/video_generation` (+ optional poll) | `minimax/minimax-h3` |
| **Video** | Get Task Status | Engine-specific status URL | `seedance`, `dashscope`, `minimax` |
| **Generation** | Get Usage Receipt | `GET /v1/generation?id=...` | Verify exact USD charge from `x-getapi-generation-id` |
| **Generation** | List Models | `GET /v1/models` | List models available on your endpoint |

## Setup

1. Create an API key at [getapi.pro/keys](https://getapi.pro/keys).
2. In n8n, go to **Settings -> Community Nodes -> Install** and enter `n8n-nodes-getapi-pro` (once published to npm).
3. Add a **GetAPI API** credential with your `API Key` and `Base URL` (`https://api.getapi.pro`).
4. Add the **GetAPI** node to any workflow (also enabled as an AI Agent tool via `usableAsTool: true`).

## Local Development

```bash
npm ci
npm run build
npm test
npm run lint
```

## Links

- [GetAPI Quickstart Documentation](https://getapi.pro/docs/quickstart)
- [Model Catalog & Pricing](https://getapi.pro/models)
- [AI Video API Solutions](https://getapi.pro/solutions/ai-video-api)
- [GetAPI Ready-to-Import n8n JSON Workflows](https://github.com/getapi-pro/n8n-workflows)
