import { NodeOperationError, type INode, type INodePropertyOptions } from 'n8n-workflow';

export type VideoEngine = 'seedance' | 'dashscope' | 'minimax';
export type SpeechProtocol = 'minimax-speech' | 'openai-speech';

export interface CatalogModel {
	id: string;
	canonical_id: string;
	name?: string;
	kind?: string;
	provider?: string;
	status?: string;
	protocols?: string[];
}

export const DEFAULT_BASE_URL = 'https://api.getapi.pro';
export const DEFAULT_CATALOG_URL = 'https://getapi.pro/api/public/catalog';

const FALLBACK_NODE: INode = {
	id: 'getapi',
	name: 'GetAPI',
	type: 'n8n-nodes-getapi-pro.getApi',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

const TERMINAL_SUCCESS_STATUSES = new Set(['succeeded', 'completed', 'success']);
const TERMINAL_FAILURE_STATUSES = new Set(['failed', 'canceled', 'cancelled', 'error', 'expired']);

const NANO_BANANA_WIRE_MODELS: Record<string, string> = {
	'google/nano-banana-2': 'gemini-3.1-flash-image',
	'google/nano-banana-2.1': 'gemini-nano-banana-2.1',
	'google/nano-banana-3': 'gemini-nano-banana-3',
	'google/nano-banana-pro': 'gemini-3-pro-image',
};

export const FALLBACK_CHAT_MODELS: INodePropertyOptions[] = [
	{ name: 'anthropic/claude-opus-5.5', value: 'anthropic/claude-opus-5.5' },
	{ name: 'anthropic/claude-sonnet-4-6', value: 'anthropic/claude-sonnet-4-6' },
	{ name: 'deepseek/deepseek-v4-pro-0813', value: 'deepseek/deepseek-v4-pro-0813' },
	{ name: 'openai/gpt-6.2-sol', value: 'openai/gpt-6.2-sol' },
	{ name: 'openai/gpt-6.3-astra', value: 'openai/gpt-6.3-astra' },
];

export const FALLBACK_ANTHROPIC_MODELS: INodePropertyOptions[] = [
	{ name: 'anthropic/claude-opus-5', value: 'anthropic/claude-opus-5' },
	{ name: 'anthropic/claude-opus-5.5', value: 'anthropic/claude-opus-5.5' },
	{ name: 'anthropic/claude-sonnet-4-6', value: 'anthropic/claude-sonnet-4-6' },
];

export const FALLBACK_NANO_BANANA_MODELS: INodePropertyOptions[] = [
	{ name: 'google/nano-banana-2', value: 'google/nano-banana-2' },
	{ name: 'google/nano-banana-2.1', value: 'google/nano-banana-2.1' },
	{ name: 'google/nano-banana-3', value: 'google/nano-banana-3' },
	{ name: 'google/nano-banana-pro', value: 'google/nano-banana-pro' },
];

export const FALLBACK_OPENAI_IMAGE_MODELS: INodePropertyOptions[] = [
	{ name: 'openai/gpt-image-2', value: 'openai/gpt-image-2' },
	{ name: 'openai/gpt-image-2.5-flare', value: 'openai/gpt-image-2.5-flare' },
	{ name: 'openai/gpt-image-2.5-sunburst', value: 'openai/gpt-image-2.5-sunburst' },
	{ name: 'openai/gpt-image-2.6-flare', value: 'openai/gpt-image-2.6-flare' },
	{ name: 'openai/gpt-image-2.6-sunburst', value: 'openai/gpt-image-2.6-sunburst' },
];

export const FALLBACK_MINIMAX_IMAGE_MODELS: INodePropertyOptions[] = [
	{ name: 'minimax/minimax-h3-image', value: 'minimax/minimax-h3-image' },
	{ name: 'minimax/minimax-h3-image-highspeed', value: 'minimax/minimax-h3-image-highspeed' },
];

export const FALLBACK_QWEN_IMAGE_MODELS: INodePropertyOptions[] = [
	{ name: 'qwen/qwen-image-3.0', value: 'qwen/qwen-image-3.0' },
	{ name: 'qwen/qwen-image-3.0-pro', value: 'qwen/qwen-image-3.0-pro' },
];

export const FALLBACK_SEEDANCE_MODELS: INodePropertyOptions[] = [
	{ name: 'bytedance/seedance-2.0', value: 'bytedance/seedance-2.0' },
	{ name: 'bytedance/seedance-2.0-fast', value: 'bytedance/seedance-2.0-fast' },
	{ name: 'bytedance/seedance-2.0-mini', value: 'bytedance/seedance-2.0-mini' },
	{ name: 'bytedance/seedance-2.5', value: 'bytedance/seedance-2.5' },
	{ name: 'bytedance/seedance-2.5-flash', value: 'bytedance/seedance-2.5-flash' },
];

export const FALLBACK_DASHSCOPE_VIDEO_MODELS: INodePropertyOptions[] = [
	{ name: 'Alibaba HappyWan', value: 'alibaba/happywan' },
	{ name: 'Alibaba HappyWan Prime', value: 'alibaba/happywan-prime' },
	{ name: 'Alibaba Wan 3.0', value: 'alibaba/wan-3.0' },
	{ name: 'Alibaba Wan 3.0 Prime', value: 'alibaba/wan-3.0-prime' },
	{ name: 'Kuaishou Kling 4.0', value: 'kuaishou/kling-4.0' },
	{ name: 'Kuaishou Kling 4.0 Omni', value: 'kuaishou/kling-4.0-omni' },
];

export const FALLBACK_MINIMAX_VIDEO_MODELS: INodePropertyOptions[] = [
	{ name: 'minimax/minimax-h3', value: 'minimax/minimax-h3' },
	{ name: 'minimax/minimax-h3-highspeed', value: 'minimax/minimax-h3-highspeed' },
	{ name: 'minimax/minimax-h3-lite', value: 'minimax/minimax-h3-lite' },
	{ name: 'minimax/minimax-h3-max', value: 'minimax/minimax-h3-max' },
];

export const FALLBACK_TTS_MODELS: INodePropertyOptions[] = [
	{ name: 'minimax/speech-2.8-hd', value: 'minimax/speech-2.8-hd' },
	{ name: 'minimax/speech-2.8-turbo', value: 'minimax/speech-2.8-turbo' },
	{ name: 'qwen/qwen-audio-3.1-tts-flash', value: 'qwen/qwen-audio-3.1-tts-flash' },
	{ name: 'qwen/qwen-audio-3.1-tts-next', value: 'qwen/qwen-audio-3.1-tts-next' },
	{ name: 'qwen/qwen-audio-3.1-tts-plus', value: 'qwen/qwen-audio-3.1-tts-plus' },
];

export const FALLBACK_ASR_MODELS: INodePropertyOptions[] = [
	{ name: 'qwen/qwen-audio-3.1-asr-flash', value: 'qwen/qwen-audio-3.1-asr-flash' },
];

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function normalizeBaseUrl(rawUrl?: string, node?: INode): string {
	const targetNode = node ?? FALLBACK_NODE;
	const trimmed = (rawUrl ?? '').trim();
	const candidate = trimmed === '' ? DEFAULT_BASE_URL : trimmed;

	if (candidate.includes('..') || /%2e%2e/i.test(candidate)) {
		throw new NodeOperationError(
			targetNode,
			'GetAPI base URL must not contain path traversal segments',
		);
	}

	let parsed: URL;
	try {
		parsed = new URL(candidate);
	} catch {
		throw new NodeOperationError(targetNode, `Invalid GetAPI base URL: ${candidate}`);
	}

	if (parsed.protocol !== 'https:') {
		throw new NodeOperationError(targetNode, 'GetAPI base URL must use https://');
	}
	if (parsed.username !== '' || parsed.password !== '') {
		throw new NodeOperationError(
			targetNode,
			'GetAPI base URL must not contain embedded credentials',
		);
	}
	if (parsed.search !== '' || parsed.hash !== '') {
		throw new NodeOperationError(
			targetNode,
			'GetAPI base URL must not contain query parameters or fragments',
		);
	}

	const normalizedPath = parsed.pathname.replace(/\/+$/, '');
	return `${parsed.origin}${normalizedPath}`;
}

function isBlockedIpv4(host: string): boolean {
	const parts = host.split('.');
	if (parts.length !== 4 || !parts.every((p) => /^\d{1,3}$/.test(p))) {
		return false;
	}
	const nums = parts.map((p) => Number(p));
	if (nums.some((n) => n < 0 || n > 255)) {
		return true;
	}
	const [a, b] = nums;
	if (a === 0 || a === 10 || a === 127) return true;
	if (a === 169 && b === 254) return true;
	if (a === 192 && b === 168) return true;
	if (a === 172 && b >= 16 && b <= 31) return true;
	if (a === 100 && b >= 64 && b <= 127) return true;
	return false;
}

function isBlockedIpv6(rawHost: string): boolean {
	const host = rawHost.replace(/^\[|\]$/g, '').toLowerCase();
	if (!host.includes(':')) {
		return false;
	}
	if (host === '::' || host === '::1') return true;
	if (host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80:')) return true;
	if (host.startsWith('::ffff:')) {
		return isBlockedIpv4(host.slice('::ffff:'.length));
	}
	return false;
}

export function validateSafeMediaUrl(rawUrl: string, node?: INode): string {
	const targetNode = node ?? FALLBACK_NODE;
	const trimmed = rawUrl.trim();
	let parsed: URL;
	try {
		parsed = new URL(trimmed);
	} catch {
		throw new NodeOperationError(targetNode, `Invalid media URL: ${trimmed}`);
	}

	if (parsed.protocol !== 'https:') {
		throw new NodeOperationError(targetNode, 'Media download URL must use https://');
	}
	if (parsed.username !== '' || parsed.password !== '') {
		throw new NodeOperationError(
			targetNode,
			'Media download URL must not contain embedded credentials',
		);
	}

	const host = parsed.hostname.toLowerCase().replace(/\.$/, '');
	if (
		host === '' ||
		host === 'localhost' ||
		host.endsWith('.local') ||
		host.endsWith('.internal') ||
		isBlockedIpv4(host) ||
		isBlockedIpv6(host)
	) {
		throw new NodeOperationError(
			targetNode,
			`Refusing to download media from private or local host "${host}"`,
		);
	}

	return parsed.toString();
}

export function extractCatalogModels(payload: unknown): CatalogModel[] {
	if (!isRecord(payload)) {
		return [];
	}
	const container = isRecord(payload.data) ? payload.data : payload;
	if (!Array.isArray(container.models)) {
		return [];
	}
	const result: CatalogModel[] = [];
	for (const entry of container.models) {
		if (!isRecord(entry)) continue;
		const status = typeof entry.status === 'string' ? entry.status.trim().toLowerCase() : '';
		if (status !== '' && status !== 'published') continue;
		const canonicalId =
			typeof entry.canonical_id === 'string' && entry.canonical_id.trim() !== ''
				? entry.canonical_id.trim()
				: typeof entry.id === 'string'
					? entry.id.trim()
					: '';
		const id = typeof entry.id === 'string' && entry.id.trim() !== '' ? entry.id.trim() : canonicalId;
		if (!canonicalId) continue;
		const protocols = Array.isArray(entry.protocols)
			? entry.protocols.filter((p): p is string => typeof p === 'string').map((p) => p.toLowerCase())
			: undefined;
		result.push({
			id,
			canonical_id: canonicalId,
			name: typeof entry.name === 'string' && entry.name.trim() !== '' ? entry.name.trim() : undefined,
			kind: typeof entry.kind === 'string' && entry.kind.trim() !== '' ? entry.kind.trim().toLowerCase() : undefined,
			provider: typeof entry.provider === 'string' ? entry.provider.trim() : undefined,
			status: status || undefined,
			protocols,
		});
	}
	return result;
}

export function toLoadOptions(
	models: CatalogModel[],
	fallback: INodePropertyOptions[],
): INodePropertyOptions[] {
	const seen = new Set<string>();
	const options: INodePropertyOptions[] = [];
	for (const m of models) {
		const value = (m.canonical_id || m.id || '').trim();
		if (!value || seen.has(value)) continue;
		seen.add(value);
		const name = m.name ? `${m.name} (${value})` : value;
		options.push({ name, value });
	}
	const source = options.length > 0 ? options : fallback.slice();
	return source.sort((a, b) => a.name.localeCompare(b.name));
}

function hasProtocol(model: CatalogModel, target: string): boolean {
	return Array.isArray(model.protocols) && model.protocols.includes(target.toLowerCase());
}

export function filterChatModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter((m) => m.kind === 'text');
}

export function filterAnthropicModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter(
		(m) =>
			m.kind === 'text' &&
			(hasProtocol(m, 'anthropic') || m.canonical_id.toLowerCase().startsWith('anthropic/')),
	);
}

export function filterNanoBananaModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter(
		(m) =>
			m.kind === 'image' &&
			(hasProtocol(m, 'gemini') || m.canonical_id.toLowerCase().includes('nano-banana')),
	);
}

export function filterOpenAiImageModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter(
		(m) =>
			m.kind === 'image' &&
			(hasProtocol(m, 'image-generation') || m.canonical_id.toLowerCase().includes('gpt-image')),
	);
}

export function filterMiniMaxImageModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter(
		(m) =>
			m.kind === 'image' &&
			(hasProtocol(m, 'minimax-image') || m.canonical_id.toLowerCase().includes('minimax-h3-image')),
	);
}

export function filterQwenImageModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter(
		(m) =>
			m.kind === 'image' &&
			(hasProtocol(m, 'dashscope') || m.canonical_id.toLowerCase().startsWith('qwen/')),
	);
}

export function filterSeedanceModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter(
		(m) =>
			m.kind === 'video' &&
			(hasProtocol(m, 'seedance') || m.canonical_id.toLowerCase().includes('seedance')),
	);
}

export function filterDashScopeVideoModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter(
		(m) =>
			m.kind === 'video' &&
			hasProtocol(m, 'dashscope') &&
			!m.canonical_id.toLowerCase().startsWith('minimax/'),
	);
}

export function filterMiniMaxVideoModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter(
		(m) =>
			m.kind === 'video' &&
			(hasProtocol(m, 'minimax-video') || m.canonical_id.toLowerCase().includes('minimax-h3')),
	);
}

export function filterTtsModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter(
		(m) =>
			m.kind === 'audio' &&
			(hasProtocol(m, 'minimax-speech') || /tts|speech/i.test(m.canonical_id)),
	);
}

export function filterAsrModels(models: CatalogModel[]): CatalogModel[] {
	return models.filter(
		(m) => m.kind === 'audio' && /asr|whisper|transcribe/i.test(m.canonical_id),
	);
}

export function findCatalogModel(models: CatalogModel[], query: string): CatalogModel | undefined {
	const needle = query.trim().toLowerCase();
	if (!needle) return undefined;
	return models.find(
		(m) => m.canonical_id.toLowerCase() === needle || m.id.toLowerCase() === needle,
	);
}

export function resolveNanoBananaWireModel(model: string, catalog?: CatalogModel[]): string {
	const trimmed = model.trim();
	if (catalog && catalog.length > 0) {
		const hit = findCatalogModel(catalog, trimmed);
		if (hit && hit.id && hit.id.trim() !== '') {
			return hit.id.trim();
		}
	}
	if (Object.prototype.hasOwnProperty.call(NANO_BANANA_WIRE_MODELS, trimmed)) {
		return NANO_BANANA_WIRE_MODELS[trimmed];
	}
	return trimmed.replace(/^google\//, '');
}

export function resolveSpeechProtocol(model: string, catalog?: CatalogModel[]): SpeechProtocol {
	if (catalog && catalog.length > 0) {
		const hit = findCatalogModel(catalog, model);
		if (hit) {
			if (hasProtocol(hit, 'minimax-speech')) {
				return 'minimax-speech';
			}
			return 'openai-speech';
		}
	}
	return /minimax\/speech|speech-2\./i.test(model) ? 'minimax-speech' : 'openai-speech';
}

export function parseCsvList(raw: string): string[] {
	return raw
		.split(/[\r\n,]+/)
		.map((s) => s.trim())
		.filter((s) => s.length > 0);
}

export function toBuffer(raw: unknown): Buffer {
	if (Buffer.isBuffer(raw)) {
		return raw;
	}
	if (raw instanceof ArrayBuffer) {
		return Buffer.from(new Uint8Array(raw));
	}
	if (ArrayBuffer.isView(raw)) {
		return Buffer.from(raw.buffer, raw.byteOffset, raw.byteLength);
	}
	if (typeof raw === 'string') {
		return Buffer.from(raw, 'binary');
	}
	return Buffer.alloc(0);
}

function sanitizeHeaderValue(value: string): string {
	return value.replace(/[\r\n"]/g, '_');
}

export function buildMultipartFormData(
	fields: Array<{ key: string; value: string }>,
	files: Array<{ key: string; fileName: string; mimeType: string; data: Buffer }>,
): { body: Buffer; contentType: string } {
	const boundary = `----GetApiFormBoundary${Date.now().toString(16)}${Math.random().toString(16).slice(2, 10)}`;
	const chunks: Buffer[] = [];

	for (const field of fields) {
		chunks.push(
			Buffer.from(
				`--${boundary}\r\n` +
					`Content-Disposition: form-data; name="${sanitizeHeaderValue(field.key)}"\r\n\r\n` +
					`${field.value}\r\n`,
				'utf8',
			),
		);
	}

	for (const file of files) {
		chunks.push(
			Buffer.from(
				`--${boundary}\r\n` +
					`Content-Disposition: form-data; name="${sanitizeHeaderValue(file.key)}"; filename="${sanitizeHeaderValue(file.fileName)}"\r\n` +
					`Content-Type: ${sanitizeHeaderValue(file.mimeType || 'application/octet-stream')}\r\n\r\n`,
				'utf8',
			),
		);
		chunks.push(file.data);
		chunks.push(Buffer.from('\r\n', 'utf8'));
	}

	chunks.push(Buffer.from(`--${boundary}--\r\n`, 'utf8'));
	return {
		body: Buffer.concat(chunks),
		contentType: `multipart/form-data; boundary=${boundary}`,
	};
}

export function readHeaderValue(headers: unknown, headerName: string): string {
	if (!isRecord(headers)) {
		return '';
	}
	const target = headerName.toLowerCase();
	for (const [key, value] of Object.entries(headers)) {
		if (key.toLowerCase() === target && value !== undefined && value !== null) {
			return Array.isArray(value) ? String(value[0] ?? '') : String(value);
		}
	}
	return '';
}

export function extractVideoUrl(payload: unknown): string {
	if (!isRecord(payload)) {
		return '';
	}

	const content = payload.content;
	if (isRecord(content)) {
		if (typeof content.video_url === 'string' && content.video_url.trim() !== '') {
			return content.video_url.trim();
		}
		if (typeof content.url === 'string' && content.url.trim() !== '') {
			return content.url.trim();
		}
	}

	const output = payload.output;
	if (isRecord(output)) {
		if (typeof output.video_url === 'string' && output.video_url.trim() !== '') {
			return output.video_url.trim();
		}
		if (typeof output.url === 'string' && output.url.trim() !== '') {
			return output.url.trim();
		}
	}

	const task = payload.task;
	if (isRecord(task)) {
		const taskContent = task.content;
		if (isRecord(taskContent)) {
			if (typeof taskContent.url === 'string' && taskContent.url.trim() !== '') {
				return taskContent.url.trim();
			}
			if (typeof taskContent.video_url === 'string' && taskContent.video_url.trim() !== '') {
				return taskContent.video_url.trim();
			}
		}
		if (typeof task.video_url === 'string' && task.video_url.trim() !== '') {
			return task.video_url.trim();
		}
	}

	if (typeof payload.video_url === 'string' && payload.video_url.trim() !== '') {
		return payload.video_url.trim();
	}

	return '';
}

export function extractGeminiInlineImage(
	payload: unknown,
): { data: string; mimeType: string } | null {
	if (!isRecord(payload) || !Array.isArray(payload.candidates)) {
		return null;
	}
	for (const candidate of payload.candidates) {
		if (!isRecord(candidate) || !isRecord(candidate.content) || !Array.isArray(candidate.content.parts)) {
			continue;
		}
		for (const part of candidate.content.parts) {
			if (!isRecord(part) || !isRecord(part.inlineData)) {
				continue;
			}
			const data = part.inlineData.data;
			if (typeof data === 'string' && data.length > 0) {
				const mimeType =
					typeof part.inlineData.mimeType === 'string' && part.inlineData.mimeType.trim() !== ''
						? part.inlineData.mimeType.trim()
						: 'image/png';
				return { data, mimeType };
			}
		}
	}
	return null;
}

export function extractOpenAiImageResult(payload: unknown): {
	inlineImage?: { data: string; mimeType: string };
	imageUrl?: string;
} {
	if (!isRecord(payload)) {
		return {};
	}
	const data = payload.data;
	if (Array.isArray(data) && data.length > 0 && isRecord(data[0])) {
		const first = data[0];
		if (typeof first.b64_json === 'string' && first.b64_json.length > 0) {
			return { inlineImage: { data: first.b64_json, mimeType: 'image/png' } };
		}
		if (typeof first.url === 'string' && first.url.trim() !== '') {
			return { imageUrl: first.url.trim() };
		}
	}
	if (isRecord(data) && Array.isArray(data.image_urls) && typeof data.image_urls[0] === 'string') {
		const url = data.image_urls[0].trim();
		if (url !== '') {
			return { imageUrl: url };
		}
	}
	return {};
}

export function extractQwenImageUrl(payload: unknown): string {
	if (!isRecord(payload) || !isRecord(payload.output)) {
		return '';
	}
	const output = payload.output;
	if (Array.isArray(output.choices)) {
		for (const choice of output.choices) {
			if (!isRecord(choice) || !isRecord(choice.message) || !Array.isArray(choice.message.content)) {
				continue;
			}
			for (const item of choice.message.content) {
				if (isRecord(item) && typeof item.image === 'string' && item.image.trim() !== '') {
					return item.image.trim();
				}
			}
		}
	}
	if (Array.isArray(output.results)) {
		for (const result of output.results) {
			if (isRecord(result) && typeof result.url === 'string' && result.url.trim() !== '') {
				return result.url.trim();
			}
		}
	}
	return '';
}

export function extractMiniMaxAudio(payload: unknown): { audioUrl?: string; bytes?: Buffer } {
	if (!isRecord(payload)) {
		return {};
	}
	const baseResp = payload.base_resp;
	if (isRecord(baseResp) && typeof baseResp.status_code === 'number' && baseResp.status_code !== 0) {
		throw new NodeOperationError(
			FALLBACK_NODE,
			`MiniMax speech error (${baseResp.status_code}): ${String(baseResp.status_msg ?? 'Unknown error')}`,
		);
	}
	const data = isRecord(payload.data) ? payload.data : undefined;
	const audio = data && typeof data.audio === 'string' ? data.audio.trim() : '';
	if (!audio) {
		return {};
	}
	if (/^https?:\/\//i.test(audio)) {
		return { audioUrl: audio };
	}
	if (/^[0-9a-fA-F]+$/.test(audio) && audio.length % 2 === 0) {
		return { bytes: Buffer.from(audio, 'hex') };
	}
	return {};
}

export function extractTranscriptionText(payload: unknown): string {
	if (typeof payload === 'string') {
		return payload;
	}
	if (!isRecord(payload)) {
		return '';
	}
	if (typeof payload.text === 'string') {
		return payload.text;
	}
	if (typeof payload.transcript === 'string') {
		return payload.transcript;
	}
	if (isRecord(payload.output) && typeof payload.output.text === 'string') {
		return payload.output.text;
	}
	return '';
}

export function extractTaskId(engine: VideoEngine, payload: unknown): string {
	if (!isRecord(payload)) {
		return '';
	}
	if (engine === 'dashscope' && isRecord(payload.output) && typeof payload.output.task_id === 'string') {
		return payload.output.task_id.trim();
	}
	if (typeof payload.task_id === 'string' && payload.task_id.trim() !== '') {
		return payload.task_id.trim();
	}
	if (typeof payload.id === 'string' && payload.id.trim() !== '') {
		return payload.id.trim();
	}
	return '';
}

export function extractTaskStatus(engine: VideoEngine, payload: unknown): string {
	if (!isRecord(payload)) {
		return '';
	}
	if (engine === 'dashscope') {
		const out = isRecord(payload.output) ? payload.output : payload;
		return String(out.task_status ?? out.status ?? '').trim().toLowerCase();
	}
	if (engine === 'minimax') {
		const task = isRecord(payload.task) ? payload.task : payload;
		return String(task.status ?? '').trim().toLowerCase();
	}
	return String(payload.status ?? '').trim().toLowerCase();
}

export function isTerminalSuccess(status: string): boolean {
	return TERMINAL_SUCCESS_STATUSES.has(status.trim().toLowerCase());
}

export function isTerminalFailure(status: string): boolean {
	return TERMINAL_FAILURE_STATUSES.has(status.trim().toLowerCase());
}

export function extractAnthropicText(payload: unknown): string {
	if (!isRecord(payload) || !Array.isArray(payload.content)) {
		return '';
	}
	const chunks: string[] = [];
	for (const block of payload.content) {
		if (isRecord(block) && block.type === 'text' && typeof block.text === 'string') {
			chunks.push(block.text);
		}
	}
	return chunks.join('');
}

export function extractChatCompletionText(payload: unknown): string {
	if (!isRecord(payload) || !Array.isArray(payload.choices)) {
		return '';
	}
	const first = payload.choices[0];
	if (isRecord(first) && isRecord(first.message) && typeof first.message.content === 'string') {
		return first.message.content;
	}
	return '';
}

export function extractResponsesText(payload: unknown): string {
	if (!isRecord(payload)) {
		return '';
	}
	if (typeof payload.output_text === 'string') {
		return payload.output_text;
	}
	if (!Array.isArray(payload.output)) {
		return '';
	}
	const chunks: string[] = [];
	for (const item of payload.output) {
		if (!isRecord(item) || !Array.isArray(item.content)) {
			continue;
		}
		for (const part of item.content) {
			if (isRecord(part) && typeof part.text === 'string') {
				chunks.push(part.text);
			}
		}
	}
	return chunks.join('');
}
