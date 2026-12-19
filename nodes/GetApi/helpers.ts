import { NodeOperationError, type INode } from 'n8n-workflow';

export type VideoEngine = 'seedance' | 'dashscope' | 'minimax';

export const DEFAULT_BASE_URL = 'https://api.getapi.pro';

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
	'google/nano-banana-3': 'gemini-nano-banana-3',
	'google/nano-banana-2': 'gemini-3.1-flash-image',
};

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

export function resolveNanoBananaWireModel(model: string): string {
	const trimmed = model.trim();
	if (Object.prototype.hasOwnProperty.call(NANO_BANANA_WIRE_MODELS, trimmed)) {
		return NANO_BANANA_WIRE_MODELS[trimmed];
	}
	return trimmed.replace(/^google\//, '');
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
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
