import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	sleep,
	type IDataObject,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodePropertyOptions,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';

import {
	buildMultipartFormData,
	DEFAULT_CATALOG_URL,
	extractAnthropicText,
	extractCatalogModels,
	extractChatCompletionText,
	extractGeminiInlineImage,
	extractMiniMaxAudio,
	extractOpenAiImageResult,
	extractQwenImageUrl,
	extractResponsesText,
	extractTaskId,
	extractTaskStatus,
	extractTranscriptionText,
	extractVideoUrl,
	FALLBACK_ANTHROPIC_MODELS,
	FALLBACK_ASR_MODELS,
	FALLBACK_CHAT_MODELS,
	FALLBACK_DASHSCOPE_VIDEO_MODELS,
	FALLBACK_MINIMAX_IMAGE_MODELS,
	FALLBACK_MINIMAX_VIDEO_MODELS,
	FALLBACK_NANO_BANANA_MODELS,
	FALLBACK_OPENAI_IMAGE_MODELS,
	FALLBACK_QWEN_IMAGE_MODELS,
	FALLBACK_SEEDANCE_MODELS,
	FALLBACK_TTS_MODELS,
	filterAnthropicModels,
	filterAsrModels,
	filterChatModels,
	filterDashScopeVideoModels,
	filterMiniMaxImageModels,
	filterMiniMaxVideoModels,
	filterNanoBananaModels,
	filterOpenAiImageModels,
	filterQwenImageModels,
	filterSeedanceModels,
	filterTtsModels,
	isRecord,
	isTerminalFailure,
	isTerminalSuccess,
	normalizeBaseUrl,
	parseCsvList,
	readHeaderValue,
	resolveNanoBananaWireModel,
	resolveSpeechProtocol,
	toBuffer,
	toLoadOptions,
	validateSafeMediaUrl,
	type CatalogModel,
	type VideoEngine,
} from './helpers';

const CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_IMAGE_INPUT_BYTES = 20 * 1024 * 1024;
const MAX_AUDIO_INPUT_BYTES = 25 * 1024 * 1024;
const MAX_AUDIO_DOWNLOAD_BYTES = 50 * 1024 * 1024;
const MAX_VIDEO_DOWNLOAD_BYTES = 250 * 1024 * 1024;

let catalogCache: { expiresAt: number; models: CatalogModel[] } | null = null;

interface FullHttpResponse {
	body: unknown;
	headers?: Record<string, unknown>;
}

interface BinaryInputPayload {
	data: Buffer;
	base64: string;
	mimeType: string;
	fileName: string;
}

function getFileExtension(mimeType: string, fallback = 'png'): string {
	const lower = mimeType.toLowerCase();
	if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
	if (lower.includes('webp')) return 'webp';
	if (lower.includes('png')) return 'png';
	if (lower.includes('wav')) return 'wav';
	if (lower.includes('mpeg') || lower.includes('mp3')) return 'mp3';
	if (lower.includes('mp4')) return 'mp4';
	return fallback;
}

function parseFullResponse(response: unknown): { body: unknown; headers: Record<string, unknown> } {
	if (isRecord(response) && Object.prototype.hasOwnProperty.call(response, 'body')) {
		const typed = response as unknown as FullHttpResponse;
		return {
			body: typed.body,
			headers: isRecord(typed.headers) ? typed.headers : {},
		};
	}
	return { body: response, headers: {} };
}

function parseJsonBody(rawBody: unknown): unknown {
	if (typeof rawBody === 'string') {
		try {
			return JSON.parse(rawBody);
		} catch {
			return { raw: rawBody };
		}
	}
	if (Buffer.isBuffer(rawBody) || rawBody instanceof ArrayBuffer || ArrayBuffer.isView(rawBody)) {
		const text = toBuffer(rawBody).toString('utf8');
		try {
			return JSON.parse(text);
		} catch {
			return { raw: text };
		}
	}
	return rawBody;
}

async function loadCatalogModels(
	ctx: IExecuteFunctions | ILoadOptionsFunctions,
): Promise<CatalogModel[]> {
	if (catalogCache && catalogCache.expiresAt > Date.now()) {
		return catalogCache.models;
	}
	try {
		const response = await ctx.helpers.httpRequest({
			method: 'GET',
			url: DEFAULT_CATALOG_URL,
			json: true,
			timeout: 15000,
		});
		const models = extractCatalogModels(response);
		if (models.length > 0) {
			catalogCache = {
				expiresAt: Date.now() + CATALOG_CACHE_TTL_MS,
				models,
			};
			return models;
		}
	} catch {
		return [];
	}
	return [];
}

async function readBinaryInput(
	ctx: IExecuteFunctions,
	itemIndex: number,
	propertyName: string,
	maxBytes: number,
	defaultMimeType: string,
	defaultFileName: string,
): Promise<BinaryInputPayload> {
	const meta = ctx.helpers.assertBinaryData(itemIndex, propertyName);
	const data = await ctx.helpers.getBinaryDataBuffer(itemIndex, propertyName);
	if (data.byteLength > maxBytes) {
		throw new NodeOperationError(
			ctx.getNode(),
			`Binary property "${propertyName}" exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`,
			{ itemIndex },
		);
	}
	const mimeType = (meta.mimeType || defaultMimeType).trim() || defaultMimeType;
	const fileName = (meta.fileName || defaultFileName).trim() || defaultFileName;
	return {
		data,
		base64: data.toString('base64'),
		mimeType,
		fileName,
	};
}

async function downloadExternalMedia(
	ctx: IExecuteFunctions,
	rawUrl: string,
	maxBytes: number,
	itemIndex: number,
): Promise<{ data: Buffer; mimeType: string }> {
	const safeUrl = validateSafeMediaUrl(rawUrl, ctx.getNode());
	const raw = await ctx.helpers.httpRequest({
		method: 'GET',
		url: safeUrl,
		encoding: 'arraybuffer',
		json: false,
		returnFullResponse: true,
		timeout: 300000,
	});
	const { body, headers } = parseFullResponse(raw);
	const data = toBuffer(body);
	if (data.byteLength > maxBytes) {
		throw new NodeOperationError(
			ctx.getNode(),
			`Downloaded media exceeds ${Math.round(maxBytes / (1024 * 1024))} MB limit`,
			{ itemIndex },
		);
	}
	const contentTypeHeader = readHeaderValue(headers, 'content-type').split(';')[0]?.trim() || '';
	return {
		data,
		mimeType: contentTypeHeader || 'application/octet-stream',
	};
}

async function pollTaskUntilComplete(
	ctx: IExecuteFunctions,
	engine: VideoEngine,
	baseUrl: string,
	headers: Record<string, string>,
	taskId: string,
	pollIntervalSeconds: number,
	timeoutSeconds: number,
	itemIndex: number,
): Promise<{ status: string; payload: unknown }> {
	const statusUrl =
		engine === 'seedance'
			? `${baseUrl}/api/v3/contents/generations/tasks/${encodeURIComponent(taskId)}`
			: engine === 'dashscope'
				? `${baseUrl}/api/v1/tasks/${encodeURIComponent(taskId)}`
				: `${baseUrl}/v2/query/video_generation/${encodeURIComponent(taskId)}`;

	const deadline = Date.now() + Math.max(5, timeoutSeconds) * 1000;
	const intervalMs = Math.max(1, pollIntervalSeconds) * 1000;
	let lastStatus = 'queued';
	let lastPayload: unknown = {};

	while (Date.now() < deadline) {
		const response = await ctx.helpers.httpRequestWithAuthentication.call(ctx, 'getApi', {
			method: 'GET',
			url: statusUrl,
			headers,
			json: true,
			timeout: 60000,
		});
		lastPayload = response;
		lastStatus = extractTaskStatus(engine, response);

		if (isTerminalSuccess(lastStatus)) {
			return { status: lastStatus, payload: lastPayload };
		}
		if (isTerminalFailure(lastStatus)) {
			throw new NodeOperationError(
				ctx.getNode(),
				`GetAPI ${engine} video task ${taskId} ended with status "${lastStatus}"`,
				{ itemIndex },
			);
		}

		await sleep(intervalMs);
	}

	throw new NodeOperationError(
		ctx.getNode(),
		`GetAPI ${engine} video task ${taskId} timed out after ${timeoutSeconds}s (last status: "${lastStatus}")`,
		{ itemIndex },
	);
}

export class GetApi implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'GetAPI',
		name: 'getApi',
		icon: { light: 'file:getapi.svg', dark: 'file:getapi.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Call GetAPI unified gateway for LLMs, image generation/editing, async video workflows, TTS, ASR, and billing receipts',
		defaults: {
			name: 'GetAPI',
		},
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [
			{
				name: 'getApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Audio', value: 'audio' },
					{ name: 'Chat', value: 'chat' },
					{ name: 'Generation', value: 'generation' },
					{ name: 'Image', value: 'image' },
					{ name: 'Video', value: 'video' },
				],
				default: 'chat',
			},

			// ==================== Audio Operations ====================
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['audio'] } },
				options: [
					{
						name: 'Text to Speech',
						value: 'textToSpeech',
						description: 'Synthesize speech audio via MiniMax /v1/t2a_v2 or Qwen/OpenAI /v1/audio/speech',
						action: 'Synthesize speech from text',
					},
					{
						name: 'Transcribe',
						value: 'transcribeAudio',
						description: 'Transcribe an input binary audio file via /v1/audio/transcriptions',
						action: 'Transcribe an audio file',
					},
				],
				default: 'textToSpeech',
			},
			{
				displayName: 'Model Name or ID',
				name: 'ttsModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getTtsModels' },
				default: '',
				displayOptions: {
					show: { resource: ['audio'], operation: ['textToSpeech'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Text',
				name: 'ttsText',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				required: true,
				displayOptions: {
					show: { resource: ['audio'], operation: ['textToSpeech'] },
				},
				description: 'Text content to synthesize into spoken audio',
			},
			{
				displayName: 'Additional Options',
				name: 'ttsOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: { resource: ['audio'], operation: ['textToSpeech'] },
				},
				options: [
					{
						displayName: 'Binary Output Property',
						name: 'binaryPropertyName',
						type: 'string',
						default: 'data',
						description: 'Name of the binary property holding the generated audio file',
					},
					{
						displayName: 'Download Binary Output',
						name: 'downloadBinary',
						type: 'boolean',
						default: true,
						description: 'Whether to download URL-based speech responses into binary output',
					},
					{
						displayName: 'Format',
						name: 'format',
						type: 'options',
						options: [
							{ name: 'MP3', value: 'mp3' },
							{ name: 'WAV', value: 'wav' },
						],
						default: 'mp3',
					},
					{
						displayName: 'Speed',
						name: 'speed',
						type: 'number',
						typeOptions: { minValue: 0.5, maxValue: 2, numberPrecision: 2 },
						default: 1,
						description: 'Playback speed multiplier for synthesized speech',
					},
					{
						displayName: 'Voice',
						name: 'voice',
						type: 'string',
						default: '',
						description: 'Voice ID (defaults to male-qn-qingse for MiniMax or Cherry for Qwen)',
					},
				],
			},
			{
				displayName: 'Model Name or ID',
				name: 'asrModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getAsrModels' },
				default: '',
				displayOptions: {
					show: { resource: ['audio'], operation: ['transcribeAudio'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Input Binary Field',
				name: 'audioBinaryProperty',
				type: 'string',
				default: 'data',
				required: true,
				displayOptions: {
					show: { resource: ['audio'], operation: ['transcribeAudio'] },
				},
				description: 'Name of the incoming binary field containing the audio file (up to 25 MB)',
			},
			{
				displayName: 'Additional Options',
				name: 'asrOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: { resource: ['audio'], operation: ['transcribeAudio'] },
				},
				options: [
					{
						displayName: 'Language',
						name: 'language',
						type: 'string',
						default: '',
						description: 'Optional ISO language code (for example en, zh, ja)',
					},
					{
						displayName: 'Prompt',
						name: 'prompt',
						type: 'string',
						typeOptions: { rows: 2 },
						default: '',
						description: 'Optional vocabulary hint or context for transcription',
					},
				],
			},

			// ==================== Chat Operations ====================
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['chat'] } },
				options: [
					{
						name: 'Anthropic Message',
						value: 'createAnthropicMessage',
						description: 'Call Anthropic Messages API with optional prompt caching',
						action: 'Create an anthropic message',
					},
					{
						name: 'Chat Completion',
						value: 'createCompletion',
						description: 'Call OpenAI-compatible Chat Completions API',
						action: 'Create a chat completion',
					},
					{
						name: 'OpenAI Response',
						value: 'createResponse',
						description: 'Call OpenAI Responses API',
						action: 'Create a response',
					},
				],
				default: 'createCompletion',
			},
			{
				displayName: 'Model Name or ID',
				name: 'chatModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getChatModels' },
				default: '',
				displayOptions: {
					show: { resource: ['chat'], operation: ['createCompletion', 'createResponse'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Model Name or ID',
				name: 'anthropicModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getAnthropicModels' },
				default: '',
				displayOptions: {
					show: { resource: ['chat'], operation: ['createAnthropicMessage'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Prompt',
				name: 'prompt',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				required: true,
				displayOptions: {
					show: { resource: ['chat'] },
				},
			},
			{
				displayName: 'Additional Options',
				name: 'chatOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: { resource: ['chat'] },
				},
				options: [
					{
						displayName: 'Enable Prompt Cache (Ephemeral)',
						name: 'enablePromptCache',
						type: 'boolean',
						default: false,
						displayOptions: {
							show: { '/operation': ['createAnthropicMessage'] },
						},
						description: 'Whether to attach cache_control ephemeral to the system prompt',
					},
					{
						displayName: 'Max Tokens',
						name: 'maxTokens',
						type: 'number',
						typeOptions: { minValue: 1 },
						default: 1024,
					},
					{
						displayName: 'System Prompt',
						name: 'systemPrompt',
						type: 'string',
						typeOptions: { rows: 3 },
						default: '',
					},
					{
						displayName: 'Temperature',
						name: 'temperature',
						type: 'number',
						typeOptions: { minValue: 0, maxValue: 2, numberPrecision: 2 },
						default: 0.7,
						displayOptions: {
							show: { '/operation': ['createCompletion'] },
						},
					},
				],
			},

			// ==================== Image Operations ====================
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['image'] } },
				options: [
					{
						name: 'GPT',
						value: 'generateOpenAiImage',
						description: 'Generate or edit images via OpenAI /v1/images/* endpoints',
						action: 'Generate with gpt image',
					},
					{
						name: 'MiniMax H3',
						value: 'generateMiniMaxImage',
						description: 'Generate or edit images via MiniMax H3 Image endpoints',
						action: 'Generate with minimax h3 image',
					},
					{
						name: 'Nano Banana',
						value: 'generateNanoBanana',
						description: 'Generate or edit images via Gemini native generateContent endpoint',
						action: 'Generate with nano banana',
					},
					{
						name: 'Qwen',
						value: 'generateQwenImage',
						description: 'Generate or edit images via DashScope multimodal-generation endpoint',
						action: 'Generate with qwen image',
					},
				],
				default: 'generateNanoBanana',
			},
			{
				displayName: 'Model Name or ID',
				name: 'nanoBananaModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getNanoBananaModels' },
				default: '',
				displayOptions: {
					show: { resource: ['image'], operation: ['generateNanoBanana'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Model Name or ID',
				name: 'openAiImageModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getOpenAiImageModels' },
				default: '',
				displayOptions: {
					show: { resource: ['image'], operation: ['generateOpenAiImage'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Model Name or ID',
				name: 'miniMaxImageModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getMiniMaxImageModels' },
				default: '',
				displayOptions: {
					show: { resource: ['image'], operation: ['generateMiniMaxImage'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Model Name or ID',
				name: 'qwenImageModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getQwenImageModels' },
				default: '',
				displayOptions: {
					show: { resource: ['image'], operation: ['generateQwenImage'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Prompt',
				name: 'imagePrompt',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				required: true,
				displayOptions: { show: { resource: ['image'] } },
			},
			{
				displayName: 'Image Size',
				name: 'imageSize',
				type: 'options',
				required: true,
				options: [
					{ name: '1K', value: '1K' },
					{ name: '2K', value: '2K' },
					{ name: '4K', value: '4K' },
				],
				default: '2K',
				displayOptions: {
					show: {
						resource: ['image'],
						operation: ['generateNanoBanana', 'generateMiniMaxImage'],
					},
				},
			},
			{
				displayName: 'Aspect Ratio',
				name: 'aspectRatio',
				type: 'options',
				required: true,
				options: [
					{ name: '1:1', value: '1:1' },
					{ name: '16:9', value: '16:9' },
					{ name: '3:4', value: '3:4' },
					{ name: '4:3', value: '4:3' },
					{ name: '9:16', value: '9:16' },
				],
				default: '1:1',
				displayOptions: {
					show: {
						resource: ['image'],
						operation: ['generateNanoBanana', 'generateMiniMaxImage'],
					},
				},
			},
			{
				displayName: 'Size',
				name: 'qwenSize',
				type: 'options',
				required: true,
				options: [
					{ name: '1024×1024', value: '1024*1024' },
					{ name: '1328×1328', value: '1328*1328' },
					{ name: '1664×928', value: '1664*928' },
					{ name: '928×1664', value: '928*1664' },
				],
				default: '1024*1024',
				displayOptions: {
					show: { resource: ['image'], operation: ['generateQwenImage'] },
				},
			},
			{
				displayName: 'Additional Options',
				name: 'imageOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: { resource: ['image'] },
				},
				options: [
					{
						displayName: 'Binary Output Property',
						name: 'binaryPropertyName',
						type: 'string',
						default: 'data',
						description: 'Name of the binary property holding the generated image file',
					},
					{
						displayName: 'Download Binary Output',
						name: 'downloadBinary',
						type: 'boolean',
						default: false,
						displayOptions: {
							show: {
								'/operation': [
									'generateOpenAiImage',
									'generateMiniMaxImage',
									'generateQwenImage',
								],
							},
						},
						description: 'Whether to download URL-based image responses into binary output',
					},
					{
						displayName: 'OpenAI Image Size',
						name: 'openaiSize',
						type: 'options',
						options: [
							{ name: '1024×1024', value: '1024x1024' },
							{ name: '1024×1536', value: '1024x1536' },
							{ name: '1536×1024', value: '1536x1024' },
							{ name: 'Auto', value: 'auto' },
						],
						default: '1024x1024',
						displayOptions: {
							show: { '/operation': ['generateOpenAiImage'] },
						},
					},
					{
						displayName: 'Reference Binary Fields',
						name: 'referenceBinaryProperties',
						type: 'string',
						default: '',
						description: 'Comma-separated incoming binary field names to use as reference images',
					},
					{
						displayName: 'Reference Image URLs',
						name: 'referenceImageUrls',
						type: 'string',
						typeOptions: { rows: 2 },
						default: '',
						displayOptions: {
							show: { '/operation': ['generateMiniMaxImage', 'generateQwenImage'] },
						},
						description: 'Comma- or newline-separated public HTTPS URLs for reference images',
					},
				],
			},

			// ==================== Video Operations ====================
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['video'] } },
				options: [
					{
						name: 'Get Task Status',
						value: 'getTaskStatus',
						description: 'Check status of an existing async video task',
						action: 'Get task status',
					},
					{
						name: 'Kling, Wan, or HappyWan',
						value: 'generateKlingWan',
						description: 'Generate video with Kling, Wan, or HappyWan DashScope models',
						action: 'Generate with kling wan or happywan',
					},
					{
						name: 'MiniMax H3',
						value: 'generateMiniMax',
						description: 'Generate video with MiniMax H3 series models',
						action: 'Generate with minimax h3',
					},
					{
						name: 'Seedance',
						value: 'generateSeedance',
						description: 'Generate video with Seedance series models',
						action: 'Generate with seedance',
					},
				],
				default: 'generateSeedance',
			},
			{
				displayName: 'Model Name or ID',
				name: 'seedanceModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getSeedanceModels' },
				default: '',
				displayOptions: {
					show: { resource: ['video'], operation: ['generateSeedance'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Model Name or ID',
				name: 'klingWanModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getDashScopeVideoModels' },
				default: '',
				displayOptions: {
					show: { resource: ['video'], operation: ['generateKlingWan'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Model Name or ID',
				name: 'minimaxVideoModel',
				type: 'options',
				required: true,
				typeOptions: { loadOptionsMethod: 'getMiniMaxVideoModels' },
				default: '',
				displayOptions: {
					show: { resource: ['video'], operation: ['generateMiniMax'] },
				},
				description:
					'Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>',
			},
			{
				displayName: 'Prompt',
				name: 'videoPrompt',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				required: true,
				displayOptions: {
					show: {
						resource: ['video'],
						operation: ['generateSeedance', 'generateKlingWan', 'generateMiniMax'],
					},
				},
			},
			{
				displayName: 'Resolution',
				name: 'seedanceResolution',
				type: 'options',
				required: true,
				options: [
					{ name: '1080p', value: '1080p' },
					{ name: '480p', value: '480p' },
					{ name: '720p', value: '720p' },
				],
				default: '1080p',
				displayOptions: {
					show: { resource: ['video'], operation: ['generateSeedance'] },
				},
			},
			{
				displayName: 'Resolution',
				name: 'klingWanResolution',
				type: 'options',
				required: true,
				options: [
					{ name: '1080P', value: '1080P' },
					{ name: '480P', value: '480P' },
					{ name: '720P', value: '720P' },
				],
				default: '1080P',
				displayOptions: {
					show: { resource: ['video'], operation: ['generateKlingWan'] },
				},
			},
			{
				displayName: 'Resolution',
				name: 'minimaxResolution',
				type: 'options',
				required: true,
				options: [
					{ name: '2K', value: '2K' },
					{ name: '768P', value: '768P' },
				],
				default: '768P',
				displayOptions: {
					show: { resource: ['video'], operation: ['generateMiniMax'] },
				},
			},
			{
				displayName: 'Aspect Ratio',
				name: 'minimaxRatio',
				type: 'options',
				required: true,
				options: [
					{ name: '1:1', value: '1:1' },
					{ name: '16:9', value: '16:9' },
					{ name: '21:9', value: '21:9' },
					{ name: '3:4', value: '3:4' },
					{ name: '4:3', value: '4:3' },
					{ name: '9:16', value: '9:16' },
				],
				default: '16:9',
				displayOptions: {
					show: { resource: ['video'], operation: ['generateMiniMax'] },
				},
			},
			{
				displayName: 'Duration (Seconds)',
				name: 'duration',
				type: 'number',
				required: true,
				typeOptions: { minValue: 4, maxValue: 12 },
				default: 5,
				displayOptions: {
					show: {
						resource: ['video'],
						operation: ['generateSeedance', 'generateKlingWan', 'generateMiniMax'],
					},
				},
			},
			{
				displayName: 'Engine',
				name: 'videoEngine',
				type: 'options',
				required: true,
				options: [
					{ name: 'Kling, Wan, or HappyWan (DashScope)', value: 'dashscope' },
					{ name: 'MiniMax H3', value: 'minimax' },
					{ name: 'Seedance (Ark V3)', value: 'seedance' },
				],
				default: 'seedance',
				displayOptions: {
					show: { resource: ['video'], operation: ['getTaskStatus'] },
				},
			},
			{
				displayName: 'Task ID',
				name: 'taskId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: {
					show: { resource: ['video'], operation: ['getTaskStatus'] },
				},
			},
			{
				displayName: 'Additional Options',
				name: 'videoOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: { resource: ['video'] },
				},
				options: [
					{
						displayName: 'Binary Output Property',
						name: 'binaryPropertyName',
						type: 'string',
						default: 'data',
						description: 'Name of the binary property when downloading the completed MP4',
					},
					{
						displayName: 'Download Binary Output',
						name: 'downloadBinary',
						type: 'boolean',
						default: false,
						description: 'Whether to download the completed MP4 video into binary output',
					},
					{
						displayName: 'First-Frame Binary Field',
						name: 'firstFrameBinaryProperty',
						type: 'string',
						default: '',
						displayOptions: {
							show: {
								'/operation': ['generateSeedance', 'generateKlingWan', 'generateMiniMax'],
							},
						},
						description: 'Incoming binary image field for image-to-video (takes precedence over URL)',
					},
					{
						displayName: 'First-Frame Image URL',
						name: 'firstFrameImageUrl',
						type: 'string',
						default: '',
						displayOptions: {
							show: {
								'/operation': ['generateSeedance', 'generateKlingWan', 'generateMiniMax'],
							},
						},
						description: 'Optional public HTTPS image URL or data URI for image-to-video generation',
					},
					{
						displayName: 'Poll Interval (Seconds)',
						name: 'pollIntervalSeconds',
						type: 'number',
						typeOptions: { minValue: 1, maxValue: 60 },
						default: 5,
						displayOptions: {
							show: {
								'/operation': ['generateSeedance', 'generateKlingWan', 'generateMiniMax'],
							},
						},
					},
					{
						displayName: 'Timeout (Seconds)',
						name: 'timeoutSeconds',
						type: 'number',
						typeOptions: { minValue: 10, maxValue: 14400 },
						default: 600,
						displayOptions: {
							show: {
								'/operation': ['generateSeedance', 'generateKlingWan', 'generateMiniMax'],
							},
						},
					},
					{
						displayName: 'Wait for Completion',
						name: 'waitForCompletion',
						type: 'boolean',
						default: true,
						displayOptions: {
							show: {
								'/operation': ['generateSeedance', 'generateKlingWan', 'generateMiniMax'],
							},
						},
						description: 'Whether to poll the async task until succeeded or failed',
					},
				],
			},

			// ==================== Generation Operations ====================
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				displayOptions: { show: { resource: ['generation'] } },
				options: [
					{
						name: 'Get Usage Receipt',
						value: 'getReceipt',
						description: 'Verify exact USD charge and token usage for a generation ID',
						action: 'Get usage receipt',
					},
					{
						name: 'List Models',
						value: 'listModels',
						description: 'List models available on your GetAPI endpoint',
						action: 'List models',
					},
				],
				default: 'getReceipt',
			},
			{
				displayName: 'Generation ID',
				name: 'generationId',
				type: 'string',
				default: '',
				required: true,
				displayOptions: {
					show: { resource: ['generation'], operation: ['getReceipt'] },
				},
				description: 'Unique generation ID returned in the GetAPI response header',
			},
		],
	};

	methods = {
		loadOptions: {
			async getChatModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(filterChatModels(await loadCatalogModels(this)), FALLBACK_CHAT_MODELS);
			},
			async getAnthropicModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(
					filterAnthropicModels(await loadCatalogModels(this)),
					FALLBACK_ANTHROPIC_MODELS,
				);
			},
			async getNanoBananaModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(
					filterNanoBananaModels(await loadCatalogModels(this)),
					FALLBACK_NANO_BANANA_MODELS,
				);
			},
			async getOpenAiImageModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(
					filterOpenAiImageModels(await loadCatalogModels(this)),
					FALLBACK_OPENAI_IMAGE_MODELS,
				);
			},
			async getMiniMaxImageModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(
					filterMiniMaxImageModels(await loadCatalogModels(this)),
					FALLBACK_MINIMAX_IMAGE_MODELS,
				);
			},
			async getQwenImageModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(
					filterQwenImageModels(await loadCatalogModels(this)),
					FALLBACK_QWEN_IMAGE_MODELS,
				);
			},
			async getSeedanceModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(
					filterSeedanceModels(await loadCatalogModels(this)),
					FALLBACK_SEEDANCE_MODELS,
				);
			},
			async getDashScopeVideoModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(
					filterDashScopeVideoModels(await loadCatalogModels(this)),
					FALLBACK_DASHSCOPE_VIDEO_MODELS,
				);
			},
			async getMiniMaxVideoModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(
					filterMiniMaxVideoModels(await loadCatalogModels(this)),
					FALLBACK_MINIMAX_VIDEO_MODELS,
				);
			},
			async getTtsModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(filterTtsModels(await loadCatalogModels(this)), FALLBACK_TTS_MODELS);
			},
			async getAsrModels(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				return toLoadOptions(filterAsrModels(await loadCatalogModels(this)), FALLBACK_ASR_MODELS);
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		const credentials = await this.getCredentials('getApi');
		const baseUrl = normalizeBaseUrl(String(credentials.baseUrl ?? ''), this.getNode());

		const jsonHeaders: Record<string, string> = {
			'Content-Type': 'application/json',
		};

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;

				if (resource === 'audio' && operation === 'textToSpeech') {
					const model =
						String(this.getNodeParameter('ttsModel', i, '') ?? '').trim() ||
						'minimax/speech-2.8-hd';
					const text = this.getNodeParameter('ttsText', i) as string;
					const ttsOptions = this.getNodeParameter('ttsOptions', i, {}) as IDataObject;
					const format = (String(ttsOptions.format ?? 'mp3') === 'wav' ? 'wav' : 'mp3') as
						| 'mp3'
						| 'wav';
					const voice = String(ttsOptions.voice ?? '').trim();
					const speed = ttsOptions.speed !== undefined ? Number(ttsOptions.speed) : undefined;
					const downloadBinary =
						ttsOptions.downloadBinary === undefined ? true : Boolean(ttsOptions.downloadBinary);
					const binaryPropertyName = String(ttsOptions.binaryPropertyName ?? 'data').trim() || 'data';

					const catalog = await loadCatalogModels(this);
					const protocol = resolveSpeechProtocol(model, catalog);
					const mimeType = format === 'wav' ? 'audio/wav' : 'audio/mpeg';

					if (protocol === 'minimax-speech') {
						const voiceSetting: IDataObject = {
							voice_id: voice || 'male-qn-qingse',
						};
						if (speed !== undefined && Number.isFinite(speed)) {
							voiceSetting.speed = speed;
						}
						const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
							this,
							'getApi',
							{
								method: 'POST',
								url: `${baseUrl}/v1/t2a_v2`,
								headers: jsonHeaders,
								body: {
									model,
									text,
									stream: false,
									voice_setting: voiceSetting,
									audio_setting: { format, sample_rate: 32000 },
									output_format: 'url',
								},
								json: true,
								returnFullResponse: true,
								timeout: 180000,
							},
						);
						const { body, headers } = parseFullResponse(rawResponse);
						const extracted = extractMiniMaxAudio(body);
						if (!extracted.audioUrl && !extracted.bytes) {
							throw new NodeOperationError(
								this.getNode(),
								'MiniMax speech response did not contain audio URL or data',
								{ itemIndex: i },
							);
						}

						const output: INodeExecutionData = {
							json: {
								model,
								protocol,
								format,
								audioUrl: extracted.audioUrl ?? '',
								generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							},
							pairedItem: { item: i },
						};

						let audioBuffer = extracted.bytes;
						let resolvedMime = mimeType;
						if (!audioBuffer && extracted.audioUrl && downloadBinary) {
							const downloaded = await downloadExternalMedia(
								this,
								extracted.audioUrl,
								MAX_AUDIO_DOWNLOAD_BYTES,
								i,
							);
							audioBuffer = downloaded.data;
							resolvedMime =
								downloaded.mimeType !== 'application/octet-stream'
									? downloaded.mimeType
									: mimeType;
						}

						if (audioBuffer) {
							const binaryData = await this.helpers.prepareBinaryData(
								audioBuffer,
								`getapi-tts-${Date.now()}.${format}`,
								resolvedMime,
							);
							output.binary = { [binaryPropertyName]: binaryData };
						}

						returnData.push(output);
					} else {
						const payload: IDataObject = {
							model,
							input: text,
							voice: voice || 'Cherry',
							response_format: format,
						};
						if (speed !== undefined && Number.isFinite(speed)) {
							payload.speed = speed;
						}
						const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
							this,
							'getApi',
							{
								method: 'POST',
								url: `${baseUrl}/v1/audio/speech`,
								headers: jsonHeaders,
								body: payload,
								encoding: 'arraybuffer',
								json: false,
								returnFullResponse: true,
								timeout: 180000,
							},
						);
						const { body, headers } = parseFullResponse(rawResponse);
						const audioBuffer = toBuffer(body);
						if (audioBuffer.byteLength > MAX_AUDIO_DOWNLOAD_BYTES) {
							throw new NodeOperationError(
								this.getNode(),
								`Speech audio response exceeds ${Math.round(MAX_AUDIO_DOWNLOAD_BYTES / (1024 * 1024))} MB limit`,
								{ itemIndex: i },
							);
						}
						const binaryData = await this.helpers.prepareBinaryData(
							audioBuffer,
							`getapi-tts-${Date.now()}.${format}`,
							mimeType,
						);
						returnData.push({
							json: {
								model,
								protocol,
								format,
								generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							},
							binary: { [binaryPropertyName]: binaryData },
							pairedItem: { item: i },
						});
					}
				} else if (resource === 'audio' && operation === 'transcribeAudio') {
					const model =
						String(this.getNodeParameter('asrModel', i, '') ?? '').trim() ||
						'qwen/qwen-audio-3.1-asr-flash';
					const audioBinaryProperty =
						String(this.getNodeParameter('audioBinaryProperty', i, 'data') ?? '').trim() || 'data';
					const asrOptions = this.getNodeParameter('asrOptions', i, {}) as IDataObject;
					const language = String(asrOptions.language ?? '').trim();
					const prompt = String(asrOptions.prompt ?? '').trim();

					const audioFile = await readBinaryInput(
						this,
						i,
						audioBinaryProperty,
						MAX_AUDIO_INPUT_BYTES,
						'audio/mpeg',
						'audio.mp3',
					);
					const fields: Array<{ key: string; value: string }> = [{ key: 'model', value: model }];
					if (language !== '') fields.push({ key: 'language', value: language });
					if (prompt !== '') fields.push({ key: 'prompt', value: prompt });

					const multipart = buildMultipartFormData(fields, [
						{
							key: 'file',
							fileName: audioFile.fileName,
							mimeType: audioFile.mimeType,
							data: audioFile.data,
						},
					]);

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/v1/audio/transcriptions`,
							headers: {
								'Content-Type': multipart.contentType,
							},
							body: multipart.body,
							json: false,
							returnFullResponse: true,
							timeout: 180000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					const parsed = parseJsonBody(body);
					returnData.push({
						json: {
							model,
							text: extractTranscriptionText(parsed),
							generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							raw: parsed,
						} as IDataObject,
						pairedItem: { item: i },
					});
				} else if (resource === 'chat' && operation === 'createCompletion') {
					const model =
						String(this.getNodeParameter('chatModel', i, '') ?? '').trim() ||
						'openai/gpt-6.3-astra';
					const prompt = this.getNodeParameter('prompt', i) as string;
					const chatOptions = this.getNodeParameter('chatOptions', i, {}) as IDataObject;
					const systemPrompt = String(chatOptions.systemPrompt ?? '');
					const maxTokens = Number(chatOptions.maxTokens ?? 1024);
					const temperature = Number(chatOptions.temperature ?? 0.7);

					const messages: Array<{ role: string; content: string }> = [];
					if (systemPrompt.trim() !== '') {
						messages.push({ role: 'system', content: systemPrompt });
					}
					messages.push({ role: 'user', content: prompt });

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/v1/chat/completions`,
							headers: jsonHeaders,
							body: {
								model,
								messages,
								max_tokens: maxTokens,
								temperature,
							},
							json: true,
							returnFullResponse: true,
							timeout: 300000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					const bodyObj = isRecord(body) ? body : {};
					returnData.push({
						json: {
							content: extractChatCompletionText(body),
							model: bodyObj.model ?? model,
							usage: bodyObj.usage ?? null,
							generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							raw: body,
						} as IDataObject,
						pairedItem: { item: i },
					});
				} else if (resource === 'chat' && operation === 'createAnthropicMessage') {
					const model =
						String(this.getNodeParameter('anthropicModel', i, '') ?? '').trim() ||
						'anthropic/claude-sonnet-4-6';
					const prompt = this.getNodeParameter('prompt', i) as string;
					const chatOptions = this.getNodeParameter('chatOptions', i, {}) as IDataObject;
					const systemPrompt = String(chatOptions.systemPrompt ?? '');
					const enablePromptCache = Boolean(chatOptions.enablePromptCache ?? false);
					const maxTokens = Number(chatOptions.maxTokens ?? 1024);

					const bodyPayload: IDataObject = {
						model,
						max_tokens: maxTokens,
						messages: [{ role: 'user', content: prompt }],
					};

					if (systemPrompt.trim() !== '') {
						bodyPayload.system = enablePromptCache
							? [{ type: 'text', text: systemPrompt, cache_control: { type: 'ephemeral' } }]
							: systemPrompt;
					}

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/v1/messages`,
							headers: {
								...jsonHeaders,
								'anthropic-version': '2023-06-01',
							},
							body: bodyPayload,
							json: true,
							returnFullResponse: true,
							timeout: 300000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					const bodyObj = isRecord(body) ? body : {};
					returnData.push({
						json: {
							content: extractAnthropicText(body),
							model: bodyObj.model ?? model,
							usage: bodyObj.usage ?? null,
							generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							raw: body,
						} as IDataObject,
						pairedItem: { item: i },
					});
				} else if (resource === 'chat' && operation === 'createResponse') {
					const model =
						String(this.getNodeParameter('chatModel', i, '') ?? '').trim() ||
						'openai/gpt-6.3-astra';
					const prompt = this.getNodeParameter('prompt', i) as string;
					const chatOptions = this.getNodeParameter('chatOptions', i, {}) as IDataObject;
					const systemPrompt = String(chatOptions.systemPrompt ?? '');
					const maxTokens = Number(chatOptions.maxTokens ?? 1024);

					const payload: IDataObject = {
						model,
						input: prompt,
						max_output_tokens: maxTokens,
					};
					if (systemPrompt.trim() !== '') {
						payload.instructions = systemPrompt;
					}

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/v1/responses`,
							headers: jsonHeaders,
							body: payload,
							json: true,
							returnFullResponse: true,
							timeout: 300000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					const bodyObj = isRecord(body) ? body : {};
					returnData.push({
						json: {
							content: extractResponsesText(body),
							model: bodyObj.model ?? model,
							usage: bodyObj.usage ?? null,
							generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							raw: body,
						} as IDataObject,
						pairedItem: { item: i },
					});
				} else if (resource === 'image' && operation === 'generateNanoBanana') {
					const model =
						String(this.getNodeParameter('nanoBananaModel', i, '') ?? '').trim() ||
						'google/nano-banana-3';
					const prompt = this.getNodeParameter('imagePrompt', i) as string;
					const imageSize = this.getNodeParameter('imageSize', i) as string;
					const aspectRatio = this.getNodeParameter('aspectRatio', i) as string;
					const imageOptions = this.getNodeParameter('imageOptions', i, {}) as IDataObject;
					const binaryPropertyName = String(imageOptions.binaryPropertyName ?? 'data').trim() || 'data';
					const refProps = parseCsvList(String(imageOptions.referenceBinaryProperties ?? ''));

					const catalog = await loadCatalogModels(this);
					const wireModel = resolveNanoBananaWireModel(model, catalog);
					const parts: IDataObject[] = [{ text: prompt }];
					for (let r = 0; r < refProps.length; r++) {
						const ref = await readBinaryInput(
							this,
							i,
							refProps[r],
							MAX_IMAGE_INPUT_BYTES,
							'image/png',
							`ref-${r + 1}.png`,
						);
						parts.push({ inlineData: { mimeType: ref.mimeType, data: ref.base64 } });
					}

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/v1beta/models/${encodeURIComponent(wireModel)}:generateContent`,
							headers: jsonHeaders,
							body: {
								contents: [{ parts }],
								generationConfig: {
									responseModalities: ['TEXT', 'IMAGE'],
									imageConfig: { imageSize, aspectRatio },
								},
							},
							json: true,
							returnFullResponse: true,
							timeout: 300000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					const image = extractGeminiInlineImage(body);
					if (!image) {
						throw new NodeOperationError(
							this.getNode(),
							'GetAPI Nano Banana response did not contain inline image data',
							{ itemIndex: i },
						);
					}

					const ext = getFileExtension(image.mimeType);
					const binaryData = await this.helpers.prepareBinaryData(
						Buffer.from(image.data, 'base64'),
						`getapi-nano-banana-${Date.now()}.${ext}`,
						image.mimeType,
					);

					returnData.push({
						json: {
							model,
							wireModel,
							mimeType: image.mimeType,
							generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
						},
						binary: {
							[binaryPropertyName]: binaryData,
						},
						pairedItem: { item: i },
					});
				} else if (resource === 'image' && operation === 'generateOpenAiImage') {
					const model =
						String(this.getNodeParameter('openAiImageModel', i, '') ?? '').trim() ||
						'openai/gpt-image-2.6-sunburst';
					const prompt = this.getNodeParameter('imagePrompt', i) as string;
					const imageOptions = this.getNodeParameter('imageOptions', i, {}) as IDataObject;
					const binaryPropertyName = String(imageOptions.binaryPropertyName ?? 'data').trim() || 'data';
					const downloadBinary =
						imageOptions.downloadBinary === undefined ? true : Boolean(imageOptions.downloadBinary);
					const openaiSize = String(imageOptions.openaiSize ?? '1024x1024').trim();
					const refProps = parseCsvList(String(imageOptions.referenceBinaryProperties ?? ''));

					let rawResponse: unknown;
					if (refProps.length > 0) {
						const fields: Array<{ key: string; value: string }> = [
							{ key: 'model', value: model },
							{ key: 'prompt', value: prompt },
						];
						if (openaiSize !== '') {
							fields.push({ key: 'size', value: openaiSize });
						}
						const files: Array<{ key: string; fileName: string; mimeType: string; data: Buffer }> = [];
						for (let r = 0; r < refProps.length; r++) {
							const ref = await readBinaryInput(
								this,
								i,
								refProps[r],
								MAX_IMAGE_INPUT_BYTES,
								'image/png',
								`ref-${r + 1}.png`,
							);
							files.push({
								key: refProps.length === 1 ? 'image' : 'image[]',
								fileName: ref.fileName,
								mimeType: ref.mimeType,
								data: ref.data,
							});
						}
						const multipart = buildMultipartFormData(fields, files);
						rawResponse = await this.helpers.httpRequestWithAuthentication.call(this, 'getApi', {
							method: 'POST',
							url: `${baseUrl}/v1/images/edits`,
							headers: {
								'Content-Type': multipart.contentType,
							},
							body: multipart.body,
							json: false,
							returnFullResponse: true,
							timeout: 300000,
						});
					} else {
						const bodyPayload: IDataObject = {
							model,
							prompt,
							n: 1,
						};
						if (openaiSize !== '') {
							bodyPayload.size = openaiSize;
						}
						rawResponse = await this.helpers.httpRequestWithAuthentication.call(this, 'getApi', {
							method: 'POST',
							url: `${baseUrl}/v1/images/generations`,
							headers: jsonHeaders,
							body: bodyPayload,
							json: true,
							returnFullResponse: true,
							timeout: 300000,
						});
					}

					const { body, headers } = parseFullResponse(rawResponse);
					const parsedBody = parseJsonBody(body);
					const extracted = extractOpenAiImageResult(parsedBody);
					const output: INodeExecutionData = {
						json: {
							model,
							imageUrl: extracted.imageUrl ?? '',
							generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							raw: parsedBody,
						} as IDataObject,
						pairedItem: { item: i },
					};

					if (extracted.inlineImage) {
						const ext = getFileExtension(extracted.inlineImage.mimeType);
						const binaryData = await this.helpers.prepareBinaryData(
							Buffer.from(extracted.inlineImage.data, 'base64'),
							`getapi-gpt-image-${Date.now()}.${ext}`,
							extracted.inlineImage.mimeType,
						);
						output.binary = { [binaryPropertyName]: binaryData };
					} else if (extracted.imageUrl && downloadBinary) {
						const downloaded = await downloadExternalMedia(
							this,
							extracted.imageUrl,
							MAX_IMAGE_INPUT_BYTES,
							i,
						);
						const mimeType =
							downloaded.mimeType !== 'application/octet-stream'
								? downloaded.mimeType
								: 'image/png';
						const ext = getFileExtension(mimeType);
						const binaryData = await this.helpers.prepareBinaryData(
							downloaded.data,
							`getapi-gpt-image-${Date.now()}.${ext}`,
							mimeType,
						);
						output.binary = { [binaryPropertyName]: binaryData };
					}

					returnData.push(output);
				} else if (resource === 'image' && operation === 'generateMiniMaxImage') {
					const model =
						String(this.getNodeParameter('miniMaxImageModel', i, '') ?? '').trim() ||
						'minimax/minimax-h3-image';
					const prompt = this.getNodeParameter('imagePrompt', i) as string;
					const imageSize = this.getNodeParameter('imageSize', i) as string;
					const aspectRatio = this.getNodeParameter('aspectRatio', i) as string;
					const imageOptions = this.getNodeParameter('imageOptions', i, {}) as IDataObject;
					const binaryPropertyName = String(imageOptions.binaryPropertyName ?? 'data').trim() || 'data';
					const downloadBinary =
						imageOptions.downloadBinary === undefined ? true : Boolean(imageOptions.downloadBinary);
					const refProps = parseCsvList(String(imageOptions.referenceBinaryProperties ?? ''));
					const refUrls = parseCsvList(String(imageOptions.referenceImageUrls ?? ''));

					const images: IDataObject[] = refUrls.map((url) => ({ image_url: url }));
					for (let r = 0; r < refProps.length; r++) {
						const ref = await readBinaryInput(
							this,
							i,
							refProps[r],
							MAX_IMAGE_INPUT_BYTES,
							'image/png',
							`ref-${r + 1}.png`,
						);
						images.push({ image_url: `data:${ref.mimeType};base64,${ref.base64}` });
					}

					const hasRefs = images.length > 0;
					const endpoint = hasRefs ? '/v1/images/edits' : '/v1/images/generations';
					const payload: IDataObject = {
						model,
						prompt,
						area: imageSize,
						aspect_ratio: aspectRatio,
						n: 1,
						response_format: 'url',
					};
					if (hasRefs) {
						payload.images = images;
					}

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}${endpoint}`,
							headers: jsonHeaders,
							body: payload,
							json: true,
							returnFullResponse: true,
							timeout: 300000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					const extracted = extractOpenAiImageResult(body);
					const output: INodeExecutionData = {
						json: {
							model,
							imageUrl: extracted.imageUrl ?? '',
							generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							raw: body,
						} as IDataObject,
						pairedItem: { item: i },
					};

					if (extracted.inlineImage) {
						const ext = getFileExtension(extracted.inlineImage.mimeType);
						const binaryData = await this.helpers.prepareBinaryData(
							Buffer.from(extracted.inlineImage.data, 'base64'),
							`getapi-minimax-image-${Date.now()}.${ext}`,
							extracted.inlineImage.mimeType,
						);
						output.binary = { [binaryPropertyName]: binaryData };
					} else if (extracted.imageUrl && downloadBinary) {
						const downloaded = await downloadExternalMedia(
							this,
							extracted.imageUrl,
							MAX_IMAGE_INPUT_BYTES,
							i,
						);
						const mimeType =
							downloaded.mimeType !== 'application/octet-stream'
								? downloaded.mimeType
								: 'image/png';
						const ext = getFileExtension(mimeType);
						const binaryData = await this.helpers.prepareBinaryData(
							downloaded.data,
							`getapi-minimax-image-${Date.now()}.${ext}`,
							mimeType,
						);
						output.binary = { [binaryPropertyName]: binaryData };
					}

					returnData.push(output);
				} else if (resource === 'image' && operation === 'generateQwenImage') {
					const model =
						String(this.getNodeParameter('qwenImageModel', i, '') ?? '').trim() ||
						'qwen/qwen-image-3.0-pro';
					const prompt = this.getNodeParameter('imagePrompt', i) as string;
					const size = this.getNodeParameter('qwenSize', i) as string;
					const imageOptions = this.getNodeParameter('imageOptions', i, {}) as IDataObject;
					const binaryPropertyName = String(imageOptions.binaryPropertyName ?? 'data').trim() || 'data';
					const downloadBinary = Boolean(imageOptions.downloadBinary ?? false);
					const refProps = parseCsvList(String(imageOptions.referenceBinaryProperties ?? ''));
					const refUrls = parseCsvList(String(imageOptions.referenceImageUrls ?? ''));

					const content: IDataObject[] = refUrls.map((url) => ({ image: url }));
					for (let r = 0; r < refProps.length; r++) {
						const ref = await readBinaryInput(
							this,
							i,
							refProps[r],
							MAX_IMAGE_INPUT_BYTES,
							'image/png',
							`ref-${r + 1}.png`,
						);
						content.push({ image: `data:${ref.mimeType};base64,${ref.base64}` });
					}
					content.push({ text: prompt });

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/api/v1/services/aigc/multimodal-generation/generation`,
							headers: jsonHeaders,
							body: {
								model,
								input: { messages: [{ role: 'user', content }] },
								parameters: { size, n: 1 },
							},
							json: true,
							returnFullResponse: true,
							timeout: 300000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					const imageUrl = extractQwenImageUrl(body);
					const output: INodeExecutionData = {
						json: {
							model,
							imageUrl,
							generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							raw: body,
						} as IDataObject,
						pairedItem: { item: i },
					};

					if (imageUrl && downloadBinary) {
						const downloaded = await downloadExternalMedia(
							this,
							imageUrl,
							MAX_IMAGE_INPUT_BYTES,
							i,
						);
						const mimeType =
							downloaded.mimeType !== 'application/octet-stream'
								? downloaded.mimeType
								: 'image/png';
						const ext = getFileExtension(mimeType);
						const binaryData = await this.helpers.prepareBinaryData(
							downloaded.data,
							`getapi-qwen-image-${Date.now()}.${ext}`,
							mimeType,
						);
						output.binary = { [binaryPropertyName]: binaryData };
					}

					returnData.push(output);
				} else if (resource === 'video' && operation === 'generateSeedance') {
					const model =
						String(this.getNodeParameter('seedanceModel', i, '') ?? '').trim() ||
						'bytedance/seedance-2.5';
					const prompt = this.getNodeParameter('videoPrompt', i) as string;
					const resolution = this.getNodeParameter('seedanceResolution', i) as string;
					const duration = this.getNodeParameter('duration', i) as number;
					const videoOptions = this.getNodeParameter('videoOptions', i, {}) as IDataObject;
					const firstFrameBinaryProperty = String(videoOptions.firstFrameBinaryProperty ?? '').trim();
					const firstFrameImageUrl = String(videoOptions.firstFrameImageUrl ?? '').trim();
					const downloadBinary = Boolean(videoOptions.downloadBinary ?? false);
					const binaryPropertyName = String(videoOptions.binaryPropertyName ?? 'data').trim() || 'data';
					const waitForCompletion =
						videoOptions.waitForCompletion === undefined
							? true
							: Boolean(videoOptions.waitForCompletion);

					let firstFrame = firstFrameImageUrl;
					if (firstFrameBinaryProperty !== '') {
						const img = await readBinaryInput(
							this,
							i,
							firstFrameBinaryProperty,
							MAX_IMAGE_INPUT_BYTES,
							'image/png',
							'first-frame.png',
						);
						firstFrame = `data:${img.mimeType};base64,${img.base64}`;
					}

					const content: IDataObject[] = [{ type: 'text', text: prompt }];
					if (firstFrame !== '') {
						content.push({
							type: 'image_url',
							image_url: { url: firstFrame },
							role: 'first_frame',
						});
					}

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/api/v3/contents/generations/tasks`,
							headers: jsonHeaders,
							body: { model, content, resolution, duration },
							json: true,
							returnFullResponse: true,
							timeout: 120000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					const taskId = extractTaskId('seedance', body);
					const generationId = readHeaderValue(headers, 'x-getapi-generation-id') || taskId;
					if (!taskId) {
						throw new NodeOperationError(
							this.getNode(),
							'Seedance task submission did not return a task ID',
							{ itemIndex: i },
						);
					}

					let finalPayload: unknown = body;
					let status = extractTaskStatus('seedance', body) || 'queued';
					if (waitForCompletion) {
						const pollInterval = Number(videoOptions.pollIntervalSeconds ?? 5);
						const timeoutSeconds = Number(videoOptions.timeoutSeconds ?? 600);
						const done = await pollTaskUntilComplete(
							this,
							'seedance',
							baseUrl,
							jsonHeaders,
							taskId,
							pollInterval,
							timeoutSeconds,
							i,
						);
						status = done.status;
						finalPayload = done.payload;
					}

					const videoUrl = extractVideoUrl(finalPayload);
					const output: INodeExecutionData = {
						json: {
							engine: 'seedance',
							model,
							taskId,
							generationId,
							status,
							videoUrl,
							raw: finalPayload,
						} as IDataObject,
						pairedItem: { item: i },
					};

					if (downloadBinary && videoUrl && isTerminalSuccess(status)) {
						const downloaded = await downloadExternalMedia(
							this,
							videoUrl,
							MAX_VIDEO_DOWNLOAD_BYTES,
							i,
						);
						const binaryData = await this.helpers.prepareBinaryData(
							downloaded.data,
							`getapi-seedance-${taskId}.mp4`,
							'video/mp4',
						);
						output.binary = { [binaryPropertyName]: binaryData };
					}

					returnData.push(output);
				} else if (resource === 'video' && operation === 'generateKlingWan') {
					const model =
						String(this.getNodeParameter('klingWanModel', i, '') ?? '').trim() ||
						'kuaishou/kling-4.0';
					const prompt = this.getNodeParameter('videoPrompt', i) as string;
					const resolution = this.getNodeParameter('klingWanResolution', i) as string;
					const duration = this.getNodeParameter('duration', i) as number;
					const videoOptions = this.getNodeParameter('videoOptions', i, {}) as IDataObject;
					const firstFrameBinaryProperty = String(videoOptions.firstFrameBinaryProperty ?? '').trim();
					const firstFrameImageUrl = String(videoOptions.firstFrameImageUrl ?? '').trim();
					const downloadBinary = Boolean(videoOptions.downloadBinary ?? false);
					const binaryPropertyName = String(videoOptions.binaryPropertyName ?? 'data').trim() || 'data';
					const waitForCompletion =
						videoOptions.waitForCompletion === undefined
							? true
							: Boolean(videoOptions.waitForCompletion);

					let firstFrame = firstFrameImageUrl;
					if (firstFrameBinaryProperty !== '') {
						const img = await readBinaryInput(
							this,
							i,
							firstFrameBinaryProperty,
							MAX_IMAGE_INPUT_BYTES,
							'image/png',
							'first-frame.png',
						);
						firstFrame = `data:${img.mimeType};base64,${img.base64}`;
					}

					const hasImage = firstFrame !== '';
					const endpoint = hasImage
						? '/api/v1/services/aigc/image2video/video-synthesis'
						: '/api/v1/services/aigc/video-generation/video-synthesis';
					const input: IDataObject = hasImage ? { prompt, img_url: firstFrame } : { prompt };

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}${endpoint}`,
							headers: { ...jsonHeaders, 'X-DashScope-Async': 'enable' },
							body: { model, input, parameters: { duration, resolution } },
							json: true,
							returnFullResponse: true,
							timeout: 120000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					const taskId = extractTaskId('dashscope', body);
					const generationId = readHeaderValue(headers, 'x-getapi-generation-id') || taskId;
					if (!taskId) {
						throw new NodeOperationError(
							this.getNode(),
							'Kling/Wan task submission did not return a task_id',
							{ itemIndex: i },
						);
					}

					let finalPayload: unknown = body;
					let status = extractTaskStatus('dashscope', body) || 'queued';
					if (waitForCompletion) {
						const pollInterval = Number(videoOptions.pollIntervalSeconds ?? 5);
						const timeoutSeconds = Number(videoOptions.timeoutSeconds ?? 600);
						const done = await pollTaskUntilComplete(
							this,
							'dashscope',
							baseUrl,
							jsonHeaders,
							taskId,
							pollInterval,
							timeoutSeconds,
							i,
						);
						status = done.status;
						finalPayload = done.payload;
					}

					const videoUrl = extractVideoUrl(finalPayload);
					const output: INodeExecutionData = {
						json: {
							engine: 'dashscope',
							model,
							taskId,
							generationId,
							status,
							videoUrl,
							raw: finalPayload,
						} as IDataObject,
						pairedItem: { item: i },
					};

					if (downloadBinary && videoUrl && isTerminalSuccess(status)) {
						const downloaded = await downloadExternalMedia(
							this,
							videoUrl,
							MAX_VIDEO_DOWNLOAD_BYTES,
							i,
						);
						const binaryData = await this.helpers.prepareBinaryData(
							downloaded.data,
							`getapi-dashscope-${taskId}.mp4`,
							'video/mp4',
						);
						output.binary = { [binaryPropertyName]: binaryData };
					}

					returnData.push(output);
				} else if (resource === 'video' && operation === 'generateMiniMax') {
					const model =
						String(this.getNodeParameter('minimaxVideoModel', i, '') ?? '').trim() ||
						'minimax/minimax-h3';
					const prompt = this.getNodeParameter('videoPrompt', i) as string;
					const resolution = this.getNodeParameter('minimaxResolution', i) as string;
					const ratio = this.getNodeParameter('minimaxRatio', i) as string;
					const duration = this.getNodeParameter('duration', i) as number;
					const videoOptions = this.getNodeParameter('videoOptions', i, {}) as IDataObject;
					const firstFrameBinaryProperty = String(videoOptions.firstFrameBinaryProperty ?? '').trim();
					const firstFrameImageUrl = String(videoOptions.firstFrameImageUrl ?? '').trim();
					const downloadBinary = Boolean(videoOptions.downloadBinary ?? false);
					const binaryPropertyName = String(videoOptions.binaryPropertyName ?? 'data').trim() || 'data';
					const waitForCompletion =
						videoOptions.waitForCompletion === undefined
							? true
							: Boolean(videoOptions.waitForCompletion);

					let firstFrame = firstFrameImageUrl;
					if (firstFrameBinaryProperty !== '') {
						const img = await readBinaryInput(
							this,
							i,
							firstFrameBinaryProperty,
							MAX_IMAGE_INPUT_BYTES,
							'image/png',
							'first-frame.png',
						);
						firstFrame = `data:${img.mimeType};base64,${img.base64}`;
					}

					const content: IDataObject[] = [{ type: 'text', text: prompt }];
					if (firstFrame !== '') {
						content.push({
							type: 'image_url',
							image_url: { url: firstFrame },
							role: 'first_frame',
						});
					}

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/v2/video_generation`,
							headers: jsonHeaders,
							body: {
								model,
								content,
								resolution,
								ratio,
								duration,
							},
							json: true,
							returnFullResponse: true,
							timeout: 120000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					const taskId = extractTaskId('minimax', body);
					const generationId = readHeaderValue(headers, 'x-getapi-generation-id') || taskId;
					if (!taskId) {
						throw new NodeOperationError(
							this.getNode(),
							'MiniMax H3 task submission did not return a task_id',
							{ itemIndex: i },
						);
					}

					let finalPayload: unknown = body;
					let status = extractTaskStatus('minimax', body) || 'queued';
					if (waitForCompletion) {
						const pollInterval = Number(videoOptions.pollIntervalSeconds ?? 5);
						const timeoutSeconds = Number(videoOptions.timeoutSeconds ?? 600);
						const done = await pollTaskUntilComplete(
							this,
							'minimax',
							baseUrl,
							jsonHeaders,
							taskId,
							pollInterval,
							timeoutSeconds,
							i,
						);
						status = done.status;
						finalPayload = done.payload;
					}

					const videoUrl = extractVideoUrl(finalPayload);
					const output: INodeExecutionData = {
						json: {
							engine: 'minimax',
							model,
							taskId,
							generationId,
							status,
							videoUrl,
							raw: finalPayload,
						} as IDataObject,
						pairedItem: { item: i },
					};

					if (downloadBinary && videoUrl && isTerminalSuccess(status)) {
						const downloaded = await downloadExternalMedia(
							this,
							videoUrl,
							MAX_VIDEO_DOWNLOAD_BYTES,
							i,
						);
						const binaryData = await this.helpers.prepareBinaryData(
							downloaded.data,
							`getapi-minimax-${taskId}.mp4`,
							'video/mp4',
						);
						output.binary = { [binaryPropertyName]: binaryData };
					}

					returnData.push(output);
				} else if (resource === 'video' && operation === 'getTaskStatus') {
					const engine = this.getNodeParameter('videoEngine', i) as VideoEngine;
					const taskId = (this.getNodeParameter('taskId', i) as string).trim();
					const videoOptions = this.getNodeParameter('videoOptions', i, {}) as IDataObject;
					const downloadBinary = Boolean(videoOptions.downloadBinary ?? false);
					const binaryPropertyName = String(videoOptions.binaryPropertyName ?? 'data').trim() || 'data';

					if (taskId === '') {
						throw new NodeOperationError(this.getNode(), 'Task ID is required', { itemIndex: i });
					}
					const url =
						engine === 'seedance'
							? `${baseUrl}/api/v3/contents/generations/tasks/${encodeURIComponent(taskId)}`
							: engine === 'dashscope'
								? `${baseUrl}/api/v1/tasks/${encodeURIComponent(taskId)}`
								: `${baseUrl}/v2/query/video_generation/${encodeURIComponent(taskId)}`;
					const payload = await this.helpers.httpRequestWithAuthentication.call(this, 'getApi', {
						method: 'GET',
						url,
						headers: jsonHeaders,
						json: true,
						timeout: 60000,
					});
					const status = extractTaskStatus(engine, payload);
					const videoUrl = extractVideoUrl(payload);
					const output: INodeExecutionData = {
						json: {
							engine,
							taskId,
							status,
							videoUrl,
							raw: payload,
						} as IDataObject,
						pairedItem: { item: i },
					};

					if (downloadBinary && videoUrl && isTerminalSuccess(status)) {
						const downloaded = await downloadExternalMedia(
							this,
							videoUrl,
							MAX_VIDEO_DOWNLOAD_BYTES,
							i,
						);
						const binaryData = await this.helpers.prepareBinaryData(
							downloaded.data,
							`getapi-${engine}-${taskId}.mp4`,
							'video/mp4',
						);
						output.binary = { [binaryPropertyName]: binaryData };
					}

					returnData.push(output);
				} else if (resource === 'generation' && operation === 'getReceipt') {
					const generationId = (this.getNodeParameter('generationId', i) as string).trim();
					if (generationId === '') {
						throw new NodeOperationError(this.getNode(), 'Generation ID is required', {
							itemIndex: i,
						});
					}
					const payload = await this.helpers.httpRequestWithAuthentication.call(this, 'getApi', {
						method: 'GET',
						url: `${baseUrl}/v1/generation?id=${encodeURIComponent(generationId)}`,
						headers: jsonHeaders,
						json: true,
						timeout: 60000,
					});
					returnData.push({
						json: (isRecord(payload) ? payload : { raw: payload }) as IDataObject,
						pairedItem: { item: i },
					});
				} else if (resource === 'generation' && operation === 'listModels') {
					const payload = await this.helpers.httpRequestWithAuthentication.call(this, 'getApi', {
						method: 'GET',
						url: `${baseUrl}/v1/models`,
						headers: jsonHeaders,
						json: true,
						timeout: 60000,
					});
					returnData.push({
						json: (isRecord(payload) ? payload : { raw: payload }) as IDataObject,
						pairedItem: { item: i },
					});
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`Unsupported resource/operation: ${resource}/${operation}`,
						{ itemIndex: i },
					);
				}
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { error: error instanceof Error ? error.message : String(error) },
						pairedItem: { item: i },
					});
					continue;
				}
				if (error instanceof NodeOperationError || error instanceof NodeApiError) {
					throw new NodeOperationError(this.getNode(), error, { itemIndex: i });
				}
				throw new NodeApiError(this.getNode(), error as JsonObject, { itemIndex: i });
			}
		}

		return [returnData];
	}
}
