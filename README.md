<div align="center">
  <img src="./assets/logo.svg" width="56" height="56" alt="GetAPI Logo" />
  <h1>GetAPI Node for n8n</h1>
  <p>Official n8n community node for unified LLM, image, video, audio, and receipt workflows on GetAPI.</p>
  <p>
    <strong>English</strong> · <a href="./README.zh-CN.md">简体中文</a>
  </p>
  <p>
    <a href="https://github.com/getapi-pro/n8n-nodes-getapi/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/getapi-pro/n8n-nodes-getapi/ci.yml?style=flat-square&label=CI" alt="CI" /></a>
    <a href="https://www.npmjs.com/package/n8n-nodes-getapi-pro"><img src="https://img.shields.io/npm/v/n8n-nodes-getapi-pro?style=flat-square&color=0d9488" alt="npm version" /></a>
    <a href="#security--compliance"><img src="https://img.shields.io/badge/Runtime_Deps-0-0f766e?style=flat-square" alt="Zero Runtime Dependencies" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-334155?style=flat-square" alt="MIT License" /></a>
  </p>
  <p>
    <a href="#quick-start">Quick Start</a> · <a href="#common-workflows">Workflows</a> · <a href="#resources--operations">Operations</a> · <a href="#security--compliance">Security</a>
  </p>
</div>

---

## Capabilities

Connect any n8n workflow or AI Agent (`usableAsTool: true`) to [GetAPI](https://getapi.pro) using a single USD prepaid credential. Model dropdowns load dynamically from the live [GetAPI catalog](https://getapi.pro/api/public/catalog) (5-minute cache with static fallbacks), so newly released models are selectable without upgrading this package.

| Area | Summary |
| :--- | :--- |
| **Live Catalog-Driven Models** | 11 dynamic `loadOptions` lists resolve published models and Gemini wire IDs automatically with expression overrides. |
| **Multi-Protocol Text & Reasoning** | Unified access to OpenAI `/v1/chat/completions`, OpenAI `/v1/responses` (with `instructions`), and Anthropic `/v1/messages` with ephemeral prompt caching. |
| **Binary Image & Video Chaining** | Generate or edit images across Nano Banana, GPT-Image, MiniMax H3 Image, and Qwen Image; pass upstream binary images straight into Seedance, Kling, Wan, HappyWan, or MiniMax H3 image-to-video nodes. |
| **Audio (TTS & ASR) & Receipts** | Synthesize `.mp3`/`.wav` voiceovers via MiniMax or Qwen/OpenAI Speech, transcribe incoming binary audio files, and audit exact USD charges via `/v1/generation`. |

> [!TIP]
> **Using n8n Cloud or prefer zero custom nodes?** Import ready-to-run built-in HTTP Request templates from [getapi-pro/n8n-workflows](https://github.com/getapi-pro/n8n-workflows).

---

## Quick Start

### 1. Install the Community Node

In your self-hosted n8n instance, open **Settings / Community Nodes / Install** and enter:

```text
n8n-nodes-getapi-pro
```

### 2. Configure Credentials

1. Create an API key at [getapi.pro/keys](https://getapi.pro/keys).
2. Add a **GetAPI API** credential in n8n:
   - **API Key**: `sk-getapi-...`
   - **Base URL**: `https://api.getapi.pro` (default, HTTPS only, no trailing slash)
3. Click **Save** — n8n verifies connectivity against `GET /v1/models`.
4. Add the **GetAPI** node to any workflow or attach it directly to an AI Agent node (`usableAsTool: true`).

---

## Common Workflows

| Scenario | Recommended Node Setup | Output |
| :--- | :--- | :--- |
| **Banner to Video Pipeline** | `Image / Nano Banana` (binary `data`) connected to `Video / Seedance` (`First-Frame Binary Field: data`, `Download Binary Output: true`) | Completed `videoUrl`, `taskId`, `generationId`, and MP4 binary |
| **Reference Image Editing** | Upstream image binary into `Image / GPT` or `Image / Nano Banana` (`Reference Binary Fields: data`) | Edited image binary and `generationId` |
| **Voiceover Generation** | `Audio / Text to Speech` (`minimax/speech-2.8-hd` or `qwen/qwen-audio-3.1-tts-flash`) | Ready-to-use `.mp3` / `.wav` binary output |
| **Audio Transcription** | Audio trigger/file node into `Audio / Transcribe` (`Input Binary Field: data`) | Transcribed `text` and `generationId` |
| **Cost Receipt Auditing** | Pass `{{ $json.generationId }}` into `Generation / Get Usage Receipt` | Exact settled USD billing breakdown from `/v1/generation` |

---

## Resources & Operations

| Resource | Operation | Endpoint | Highlights |
| :--- | :--- | :--- | :--- |
| **Audio** | Text to Speech | `POST /v1/t2a_v2`, `POST /v1/audio/speech` | MiniMax URL/hex decoding or Qwen/OpenAI direct binary `.mp3`/`.wav` |
| **Audio** | Transcribe | `POST /v1/audio/transcriptions` | Multipart upload for incoming binary audio (up to 25 MB) |
| **Chat** | Chat Completion | `POST /v1/chat/completions` | Dynamic catalog dropdown, system prompt, temperature, `generationId` |
| **Chat** | Anthropic Message | `POST /v1/messages` | Optional `cache_control: ephemeral` prompt caching |
| **Chat** | OpenAI Response | `POST /v1/responses` | Forwards `System Prompt` as `instructions` |
| **Image** | GPT | `POST /v1/images/generations`, `/v1/images/edits` | Binary reference edits via multipart and optional binary download |
| **Image** | MiniMax H3 | `POST /v1/images/generations`, `/v1/images/edits` | Binary/HTTPS reference images, `1K`/`2K`/`4K`, aspect ratios |
| **Image** | Nano Banana | `POST /v1beta/models/{wire}:generateContent` | Dynamic Gemini wire ID resolution, binary reference edits, binary output |
| **Image** | Qwen | `POST /api/v1/services/aigc/multimodal-generation/generation` | Optional reference images and URL-to-binary download |
| **Video** | Seedance | `POST /api/v3/contents/generations/tasks` | Binary/URL first-frame I2V, auto-poll, optional MP4 binary download |
| **Video** | Kling, Wan, or HappyWan | `POST /api/v1/services/aigc/*/video-synthesis` | Binary/URL first-frame I2V, auto-poll, optional MP4 binary download |
| **Video** | MiniMax H3 | `POST /v2/video_generation` | Selectable H3 variants, binary/URL first-frame I2V, optional MP4 download |
| **Video** | Get Task Status | Engine-specific status URL | Check async jobs and optionally download completed MP4 |
| **Generation** | Get Usage Receipt | `GET /v1/generation?id=...` | Verify settled USD cost and token usage |
| **Generation** | List Models | `GET /v1/models` | List models enabled for your API key |

> [!NOTE]
> **Binary Download Defaults**
> - `Audio / Text to Speech`, `Image / GPT Image`, and `Image / MiniMax H3 Image` return binary output automatically when the provider returns inline data or when `Download Binary Output` is enabled (default `true` unless explicitly set to `false`).
> - `Image / Qwen Image` and all `Video` operations return media URLs by default; enable `Download Binary Output` in **Additional Options** when a downstream node requires binary data.

---

## Security & Compliance

- **Zero runtime dependencies**: `n8n-workflow` is a peer dependency only; no third-party runtime packages are bundled.
- **No restricted Node built-ins**: ESLint enforces bans on `fs`, `child_process`, `os`, `net`, `http`, and `https`.
- **Verifiable supply chain**: published via GitHub Actions **npm OIDC Trusted Publishing** with SLSA provenance attestation.
- **SSRF-safe media downloads**: enforces HTTPS, rejects embedded credentials, and blocks private, loopback, link-local, and `.local`/`.internal` hosts without forwarding `Authorization` headers to external CDNs.
- **Enforced binary limits**: `20 MB` image input, `25 MB` audio input, `50 MB` audio download, and `250 MB` video download.
- **Zero telemetry**: no analytics, tracking, or external reporting.

---

## Local Development

```bash
npm ci
npm run build
npm test
npm run lint
npm pack --dry-run
```

---

## Links

- [Quickstart & Documentation](https://getapi.pro/docs/quickstart)
- [Live Model Directory](https://getapi.pro/models)
- [USD Pricing](https://getapi.pro/pricing)
- [API Key Management](https://getapi.pro/keys)
- [Ready-to-Import n8n Workflows](https://github.com/getapi-pro/n8n-workflows)
- [Official GetAPI MCP Server](https://github.com/getapi-pro/getapi-mcp-server)
- [Changelog](./CHANGELOG.md)
- [Issue Tracker](https://github.com/getapi-pro/n8n-nodes-getapi/issues)

## License

MIT
