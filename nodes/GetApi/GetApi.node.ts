import {
	NodeApiError,
	NodeConnectionTypes,
	NodeOperationError,
	sleep,
	type IDataObject,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	type JsonObject,
} from 'n8n-workflow';

import {
	extractAnthropicText,
	extractChatCompletionText,
	extractGeminiInlineImage,
	extractQwenImageUrl,
	extractResponsesText,
	extractTaskId,
	extractTaskStatus,
	extractVideoUrl,
	isRecord,
	isTerminalFailure,
	isTerminalSuccess,
	normalizeBaseUrl,
	readHeaderValue,
	resolveNanoBananaWireModel,
	type VideoEngine,
} from './helpers';

interface FullHttpResponse {
	body: unknown;
	headers?: Record<string, unknown>;
}

function getFileExtension(mimeType: string): string {
	const lower = mimeType.toLowerCase();
	if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
	if (lower.includes('webp')) return 'webp';
	return 'png';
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
			'Call GetAPI unified gateway for Chat/Messages/Responses, Nano Banana & Qwen images, and Seedance/Kling/Wan/MiniMax async video workflows',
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
					{ name: 'Chat', value: 'chat' },
					{ name: 'Generation', value: 'generation' },
					{ name: 'Image', value: 'image' },
					{ name: 'Video', value: 'video' },
				],
				default: 'chat',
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
				displayName: 'Model',
				name: 'chatModel',
				type: 'string',
				default: 'openai/gpt-6.3-astra',
				required: true,
				displayOptions: {
					show: { resource: ['chat'], operation: ['createCompletion', 'createResponse'] },
				},
				description: 'Model ID from https://getapi.pro/models (e.g. openai/gpt-6.3-astra)',
			},
			{
				displayName: 'Model',
				name: 'anthropicModel',
				type: 'string',
				default: 'anthropic/claude-sonnet-4-6',
				required: true,
				displayOptions: {
					show: { resource: ['chat'], operation: ['createAnthropicMessage'] },
				},
				description: 'Model ID from https://getapi.pro/models (e.g. anthropic/claude-sonnet-4-6)',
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
						displayOptions: {
							show: { '/operation': ['createCompletion', 'createAnthropicMessage'] },
						},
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
						name: 'Nano Banana',
						value: 'generateNanoBanana',
						description: 'Generate an image via Gemini native generateContent endpoint',
						action: 'Generate with nano banana',
					},
					{
						name: 'Qwen',
						value: 'generateQwenImage',
						description: 'Generate an image via DashScope multimodal-generation endpoint',
						action: 'Generate with qwen',
					},
				],
				default: 'generateNanoBanana',
			},
			{
				displayName: 'Model',
				name: 'nanoBananaModel',
				type: 'options',
				required: true,
				options: [
					{ name: 'google/nano-banana-2', value: 'google/nano-banana-2' },
					{ name: 'google/nano-banana-3', value: 'google/nano-banana-3' },
				],
				default: 'google/nano-banana-3',
				displayOptions: {
					show: { resource: ['image'], operation: ['generateNanoBanana'] },
				},
			},
			{
				displayName: 'Model',
				name: 'qwenImageModel',
				type: 'options',
				required: true,
				options: [
					{ name: 'qwen/qwen-image-3.0', value: 'qwen/qwen-image-3.0' },
					{ name: 'qwen/qwen-image-3.0-pro', value: 'qwen/qwen-image-3.0-pro' },
				],
				default: 'qwen/qwen-image-3.0-pro',
				displayOptions: {
					show: { resource: ['image'], operation: ['generateQwenImage'] },
				},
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
					show: { resource: ['image'], operation: ['generateNanoBanana'] },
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
					show: { resource: ['image'], operation: ['generateNanoBanana'] },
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
					show: { resource: ['image'], operation: ['generateNanoBanana'] },
				},
				options: [
					{
						displayName: 'Binary Output Property',
						name: 'binaryPropertyName',
						type: 'string',
						default: 'data',
						description: 'Name of the binary property holding the generated image file',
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
						name: 'Kling or Wan',
						value: 'generateKlingWan',
						description: 'Generate video with Kling or Wan models',
						action: 'Generate with kling or wan',
					},
					{
						name: 'MiniMax H3',
						value: 'generateMiniMax',
						description: 'Generate video with minimax/minimax-h3',
						action: 'Generate with minimax',
					},
					{
						name: 'Seedance',
						value: 'generateSeedance',
						description: 'Generate video with Seedance 2.5 / 2.5 Flash / 2.0',
						action: 'Generate with seedance',
					},
				],
				default: 'generateSeedance',
			},
			{
				displayName: 'Model',
				name: 'seedanceModel',
				type: 'options',
				required: true,
				options: [
					{ name: 'bytedance/seedance-2.0', value: 'bytedance/seedance-2.0' },
					{ name: 'bytedance/seedance-2.5', value: 'bytedance/seedance-2.5' },
					{ name: 'bytedance/seedance-2.5-flash', value: 'bytedance/seedance-2.5-flash' },
				],
				default: 'bytedance/seedance-2.5',
				displayOptions: {
					show: { resource: ['video'], operation: ['generateSeedance'] },
				},
			},
			{
				displayName: 'Model',
				name: 'klingWanModel',
				type: 'options',
				required: true,
				options: [
					{ name: 'alibaba/wan-3.0', value: 'alibaba/wan-3.0' },
					{ name: 'alibaba/wan-3.0-prime', value: 'alibaba/wan-3.0-prime' },
					{ name: 'kuaishou/kling-4.0', value: 'kuaishou/kling-4.0' },
					{ name: 'kuaishou/kling-4.0-omni', value: 'kuaishou/kling-4.0-omni' },
				],
				default: 'kuaishou/kling-4.0',
				displayOptions: {
					show: { resource: ['video'], operation: ['generateKlingWan'] },
				},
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
				displayName: 'Additional Options',
				name: 'videoOptions',
				type: 'collection',
				placeholder: 'Add Option',
				default: {},
				displayOptions: {
					show: {
						resource: ['video'],
						operation: ['generateSeedance', 'generateKlingWan', 'generateMiniMax'],
					},
				},
				options: [
					{
						displayName: 'First-Frame Image URL',
						name: 'firstFrameImageUrl',
						type: 'string',
						default: '',
						displayOptions: {
							show: { '/operation': ['generateSeedance', 'generateKlingWan'] },
						},
						description: 'Optional public HTTPS image URL or data URI for image-to-video generation',
					},
					{
						displayName: 'Poll Interval (Seconds)',
						name: 'pollIntervalSeconds',
						type: 'number',
						typeOptions: { minValue: 1, maxValue: 60 },
						default: 5,
					},
					{
						displayName: 'Timeout (Seconds)',
						name: 'timeoutSeconds',
						type: 'number',
						typeOptions: { minValue: 10, maxValue: 14400 },
						default: 600,
					},
					{
						displayName: 'Wait for Completion',
						name: 'waitForCompletion',
						type: 'boolean',
						default: true,
						description: 'Whether to poll the async task until succeeded or failed',
					},
				],
			},
			{
				displayName: 'Engine',
				name: 'videoEngine',
				type: 'options',
				required: true,
				options: [
					{ name: 'Kling or Wan (DashScope)', value: 'dashscope' },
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

				if (resource === 'chat' && operation === 'createCompletion') {
					const model = this.getNodeParameter('chatModel', i) as string;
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
					const model = this.getNodeParameter('anthropicModel', i) as string;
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
					const model = this.getNodeParameter('chatModel', i) as string;
					const prompt = this.getNodeParameter('prompt', i) as string;
					const chatOptions = this.getNodeParameter('chatOptions', i, {}) as IDataObject;
					const maxTokens = Number(chatOptions.maxTokens ?? 1024);

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/v1/responses`,
							headers: jsonHeaders,
							body: {
								model,
								input: prompt,
								max_output_tokens: maxTokens,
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
							content: extractResponsesText(body),
							model: bodyObj.model ?? model,
							usage: bodyObj.usage ?? null,
							generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							raw: body,
						} as IDataObject,
						pairedItem: { item: i },
					});
				} else if (resource === 'image' && operation === 'generateNanoBanana') {
					const model = this.getNodeParameter('nanoBananaModel', i) as string;
					const prompt = this.getNodeParameter('imagePrompt', i) as string;
					const imageSize = this.getNodeParameter('imageSize', i) as string;
					const aspectRatio = this.getNodeParameter('aspectRatio', i) as string;
					const imageOptions = this.getNodeParameter('imageOptions', i, {}) as IDataObject;
					const binaryPropertyName = String(imageOptions.binaryPropertyName ?? 'data');
					const wireModel = resolveNanoBananaWireModel(model);

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/v1beta/models/${encodeURIComponent(wireModel)}:generateContent`,
							headers: jsonHeaders,
							body: {
								contents: [{ parts: [{ text: prompt }] }],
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
							[binaryPropertyName || 'data']: binaryData,
						},
						pairedItem: { item: i },
					});
				} else if (resource === 'image' && operation === 'generateQwenImage') {
					const model = this.getNodeParameter('qwenImageModel', i) as string;
					const prompt = this.getNodeParameter('imagePrompt', i) as string;
					const size = this.getNodeParameter('qwenSize', i) as string;

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/api/v1/services/aigc/multimodal-generation/generation`,
							headers: jsonHeaders,
							body: {
								model,
								input: { messages: [{ role: 'user', content: [{ text: prompt }] }] },
								parameters: { size, n: 1 },
							},
							json: true,
							returnFullResponse: true,
							timeout: 300000,
						},
					);
					const { body, headers } = parseFullResponse(rawResponse);
					returnData.push({
						json: {
							model,
							imageUrl: extractQwenImageUrl(body),
							generationId: readHeaderValue(headers, 'x-getapi-generation-id'),
							raw: body,
						} as IDataObject,
						pairedItem: { item: i },
					});
				} else if (resource === 'video' && operation === 'generateSeedance') {
					const model = this.getNodeParameter('seedanceModel', i) as string;
					const prompt = this.getNodeParameter('videoPrompt', i) as string;
					const resolution = this.getNodeParameter('seedanceResolution', i) as string;
					const duration = this.getNodeParameter('duration', i) as number;
					const videoOptions = this.getNodeParameter('videoOptions', i, {}) as IDataObject;
					const firstFrameImageUrl = String(videoOptions.firstFrameImageUrl ?? '');
					const waitForCompletion =
						videoOptions.waitForCompletion === undefined
							? true
							: Boolean(videoOptions.waitForCompletion);

					const content: IDataObject[] = [{ type: 'text', text: prompt }];
					if (firstFrameImageUrl.trim() !== '') {
						content.push({
							type: 'image_url',
							image_url: { url: firstFrameImageUrl.trim() },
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

					returnData.push({
						json: {
							engine: 'seedance',
							model,
							taskId,
							generationId,
							status,
							videoUrl: extractVideoUrl(finalPayload),
							raw: finalPayload,
						} as IDataObject,
						pairedItem: { item: i },
					});
				} else if (resource === 'video' && operation === 'generateKlingWan') {
					const model = this.getNodeParameter('klingWanModel', i) as string;
					const prompt = this.getNodeParameter('videoPrompt', i) as string;
					const resolution = this.getNodeParameter('klingWanResolution', i) as string;
					const duration = this.getNodeParameter('duration', i) as number;
					const videoOptions = this.getNodeParameter('videoOptions', i, {}) as IDataObject;
					const firstFrameImageUrl = String(videoOptions.firstFrameImageUrl ?? '');
					const waitForCompletion =
						videoOptions.waitForCompletion === undefined
							? true
							: Boolean(videoOptions.waitForCompletion);

					const hasImage = firstFrameImageUrl.trim() !== '';
					const endpoint = hasImage
						? '/api/v1/services/aigc/image2video/video-synthesis'
						: '/api/v1/services/aigc/video-generation/video-synthesis';
					const input: IDataObject = hasImage
						? { prompt, img_url: firstFrameImageUrl.trim() }
						: { prompt };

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

					returnData.push({
						json: {
							engine: 'dashscope',
							model,
							taskId,
							generationId,
							status,
							videoUrl: extractVideoUrl(finalPayload),
							raw: finalPayload,
						} as IDataObject,
						pairedItem: { item: i },
					});
				} else if (resource === 'video' && operation === 'generateMiniMax') {
					const prompt = this.getNodeParameter('videoPrompt', i) as string;
					const resolution = this.getNodeParameter('minimaxResolution', i) as string;
					const ratio = this.getNodeParameter('minimaxRatio', i) as string;
					const duration = this.getNodeParameter('duration', i) as number;
					const videoOptions = this.getNodeParameter('videoOptions', i, {}) as IDataObject;
					const waitForCompletion =
						videoOptions.waitForCompletion === undefined
							? true
							: Boolean(videoOptions.waitForCompletion);

					const rawResponse = await this.helpers.httpRequestWithAuthentication.call(
						this,
						'getApi',
						{
							method: 'POST',
							url: `${baseUrl}/v2/video_generation`,
							headers: jsonHeaders,
							body: {
								model: 'minimax/minimax-h3',
								content: [{ type: 'text', text: prompt }],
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

					returnData.push({
						json: {
							engine: 'minimax',
							model: 'minimax/minimax-h3',
							taskId,
							generationId,
							status,
							videoUrl: extractVideoUrl(finalPayload),
							raw: finalPayload,
						} as IDataObject,
						pairedItem: { item: i },
					});
				} else if (resource === 'video' && operation === 'getTaskStatus') {
					const engine = this.getNodeParameter('videoEngine', i) as VideoEngine;
					const taskId = (this.getNodeParameter('taskId', i) as string).trim();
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
					returnData.push({
						json: {
							engine,
							taskId,
							status: extractTaskStatus(engine, payload),
							videoUrl: extractVideoUrl(payload),
							raw: payload,
						} as IDataObject,
						pairedItem: { item: i },
					});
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
