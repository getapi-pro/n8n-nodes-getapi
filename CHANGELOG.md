# Changelog

All notable changes to `n8n-nodes-getapi-pro` are documented in this file.

## [0.2.0] - 2026-12-20

### Added
- **Live catalog-driven model selection**: implemented 11 `loadOptions` methods (`getChatModels`, `getAnthropicModels`, `getNanoBananaModels`, `getOpenAiImageModels`, `getMiniMaxImageModels`, `getQwenImageModels`, `getSeedanceModels`, `getDashScopeVideoModels`, `getMiniMaxVideoModels`, `getTtsModels`, `getAsrModels`) backed by `GET https://getapi.pro/api/public/catalog` with a 5-minute cache and static fallbacks. Newly launched models (such as `google/nano-banana-pro`, `bytedance/seedance-2.0-fast`, `bytedance/seedance-2.0-mini`, `alibaba/happywan`, and `minimax/minimax-h3-lite`) appear without upgrading the package.
- **Dynamic Nano Banana wire resolution**: resolves Gemini wire model IDs directly from catalog metadata (`google/nano-banana-pro` resolves to `gemini-3-pro-image`).
- **Audio resource (`Text to Speech` & `Transcribe Audio`)**:
  - `textToSpeech`: supports MiniMax Speech (`/v1/t2a_v2`, URL and hex audio decoding with optional binary download) and Qwen/OpenAI Speech (`/v1/audio/speech` returning binary `.mp3`/`.wav`).
  - `transcribeAudio`: uploads incoming n8n binary audio files (up to 25 MB) via zero-dependency multipart/form-data to `/v1/audio/transcriptions`.
- **Expanded Image operations (`GPT Image` & `MiniMax H3 Image`)**:
  - `generateOpenAiImage`: supports `/v1/images/generations` and multipart `/v1/images/edits` with incoming binary reference images.
  - `generateMiniMaxImage`: supports `/v1/images/generations` and `/v1/images/edits` with binary and/or HTTPS reference images.
  - `generateNanoBanana` and `generateQwenImage`: added optional binary reference image editing and URL-to-binary downloading (`downloadBinary` on URL-based image operations).
- **Binary image-to-video chaining & MP4 downloads**:
  - `generateSeedance`, `generateKlingWan`, and `generateMiniMax` now accept `firstFrameBinaryProperty` directly from upstream n8n image nodes (taking precedence over `firstFrameImageUrl`).
  - `generateMiniMax` now supports selectable MiniMax H3 variants via `minimaxVideoModel`.
  - All video generation operations and `getTaskStatus` support optional `downloadBinary` (up to 250 MB MP4) via SSRF-safe unauthenticated HTTPS downloads.
- **OpenAI Responses `instructions` support**: `chat/createResponse` now forwards `chatOptions.systemPrompt` as `instructions`.
- **Security & reliability utilities**: added `validateSafeMediaUrl` (HTTPS-only SSRF guard blocking private, loopback, link-local, and embedded-credential URLs), pure-TypeScript `buildMultipartFormData`, and enforced binary size limits (20 MB image input, 25 MB audio input, 50 MB audio download, 250 MB video download).
- **Documentation & packaging**: added `assets/logo.svg`, refreshed bilingual `README.md` and `README.zh-CN.md`, and added `CHANGELOG.md`.

### Changed
- CI/publish workflow switched to pure npm OIDC Trusted Publishing (`publish.yml` with `node-version: "24"` and `npm install -g npm@latest`, no static `NPM_TOKEN`).
- Expanded `GetApi.node.json` aliases with `Audio`, `TTS`, `Speech`, `Transcribe`, `GPT Image`, and `HappyWan`.

## [0.1.1] - 2026-12-19

### Fixed
- Resolved all n8n community package scanner checks (zero errors, zero warnings).
- Published to npm with SLSA provenance attestation.

## [0.1.0] - 2026-12-19

### Added
- Initial release supporting Chat (`createCompletion`, `createAnthropicMessage`, `createResponse`), Image (`generateNanoBanana`, `generateQwenImage`), Video (`generateSeedance`, `generateKlingWan`, `generateMiniMax`, `getTaskStatus`), and Generation (`getReceipt`, `listModels`).
- Zero runtime dependencies, MIT license, and `usableAsTool: true` AI Agent compatibility.
