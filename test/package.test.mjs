import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const helpers = require(path.join(root, 'dist/nodes/GetApi/helpers.js'));
const { GetApi } = require(path.join(root, 'dist/nodes/GetApi/GetApi.node.js'));
const { GetApi: GetApiCredentials } = require(path.join(root, 'dist/credentials/GetApi.credentials.js'));

const SAMPLE_CATALOG = {
	data: {
		models: [
			{
				id: 'claude-sonnet-4-6',
				canonical_id: 'anthropic/claude-sonnet-4-6',
				name: 'Claude Sonnet 4.6',
				kind: 'text',
				status: 'published',
				protocols: ['anthropic'],
			},
			{
				id: 'gpt-6.3-astra',
				canonical_id: 'openai/gpt-6.3-astra',
				name: 'GPT-6.3 Astra',
				kind: 'text',
				status: 'published',
				protocols: ['openai-response', 'openai'],
			},
			{
				id: 'gemini-3-pro-image',
				canonical_id: 'google/nano-banana-pro',
				name: 'Nano Banana Pro',
				kind: 'image',
				status: 'published',
				protocols: ['gemini'],
			},
			{
				id: 'gemini-nano-banana-3',
				canonical_id: 'google/nano-banana-3',
				name: 'Nano Banana 3',
				kind: 'image',
				status: 'published',
				protocols: ['gemini'],
			},
			{
				id: 'gpt-image-2.6-sunburst',
				canonical_id: 'openai/gpt-image-2.6-sunburst',
				name: 'GPT Image 2.6 Sunburst',
				kind: 'image',
				status: 'published',
				protocols: ['image-generation'],
			},
			{
				id: 'MiniMax/MiniMax-H3-Image',
				canonical_id: 'minimax/minimax-h3-image',
				name: 'MiniMax H3 Image',
				kind: 'image',
				status: 'published',
				protocols: ['minimax-image'],
			},
			{
				id: 'qwen-image-3.0-pro',
				canonical_id: 'qwen/qwen-image-3.0-pro',
				name: 'Qwen Image 3.0 Pro',
				kind: 'image',
				status: 'published',
				protocols: ['dashscope'],
			},
			{
				id: 'seedance-2.0-fast',
				canonical_id: 'bytedance/seedance-2.0-fast',
				name: 'Seedance 2.0 Fast',
				kind: 'video',
				status: 'published',
				protocols: ['seedance'],
			},
			{
				id: 'happywan-prime',
				canonical_id: 'alibaba/happywan-prime',
				name: 'HappyWan Prime',
				kind: 'video',
				status: 'published',
				protocols: ['dashscope'],
			},
			{
				id: 'MiniMax/MiniMax-H3-Lite',
				canonical_id: 'minimax/minimax-h3-lite',
				name: 'MiniMax H3 Lite',
				kind: 'video',
				status: 'published',
				protocols: ['minimax-video'],
			},
			{
				id: 'MiniMax/MiniMax-H3',
				canonical_id: 'minimax/minimax-h3',
				name: 'MiniMax H3',
				kind: 'video',
				status: 'published',
				protocols: ['dashscope', 'minimax-video'],
			},
			{
				id: 'speech-2.8-hd',
				canonical_id: 'minimax/speech-2.8-hd',
				name: 'Speech 2.8 HD',
				kind: 'audio',
				status: 'published',
				protocols: ['minimax-speech'],
			},
			{
				id: 'qwen-audio-3.1-tts-flash',
				canonical_id: 'qwen/qwen-audio-3.1-tts-flash',
				name: 'Qwen Audio 3.1 TTS Flash',
				kind: 'audio',
				status: 'published',
				protocols: ['dashscope'],
			},
			{
				id: 'qwen-audio-3.1-asr-flash',
				canonical_id: 'qwen/qwen-audio-3.1-asr-flash',
				name: 'Qwen Audio 3.1 ASR Flash',
				kind: 'audio',
				status: 'published',
				protocols: ['dashscope'],
			},
			{
				id: 'hidden-draft',
				canonical_id: 'test/draft-model',
				kind: 'text',
				status: 'draft',
			},
		],
	},
};

function createMockContext(params, responses, options = {}) {
	const calls = [];
	const httpCalls = [];
	const binaryInputs = options.binaryInputs ?? {};
	const httpResponses = options.httpResponses ?? [SAMPLE_CATALOG];
	let responseIndex = 0;
	let httpIndex = 0;

	return {
		calls,
		httpCalls,
		getInputData: () => [{ json: {}, binary: binaryInputs }],
		getCredentials: async () => ({
			baseUrl: 'https://api.getapi.pro',
		}),
		getNodeParameter: (name, _itemIndex, fallback) =>
			Object.prototype.hasOwnProperty.call(params, name) ? params[name] : fallback,
		getNode: () => ({ name: 'GetAPI', type: 'n8n-nodes-getapi-pro.getApi' }),
		continueOnFail: () => Boolean(options.continueOnFail),
		helpers: {
			httpRequest: async (reqOptions) => {
				httpCalls.push(reqOptions);
				const next = httpResponses[httpIndex++];
				if (next instanceof Error) throw next;
				return next ?? SAMPLE_CATALOG;
			},
			httpRequestWithAuthentication: async function (credentialType, reqOptions) {
				calls.push({ credentialType, ...reqOptions });
				const next = responses[responseIndex++];
				if (next instanceof Error) throw next;
				if (next === undefined) {
					throw new Error(`Unexpected httpRequestWithAuthentication call #${responseIndex}: ${reqOptions.url}`);
				}
				return next;
			},
			assertBinaryData: (_itemIndex, propertyName) => {
				const entry = binaryInputs[propertyName];
				if (!entry) {
					throw new Error(`Missing binary property "${propertyName}"`);
				}
				return { mimeType: entry.mimeType, fileName: entry.fileName };
			},
			getBinaryDataBuffer: async (_itemIndex, propertyName) => {
				const entry = binaryInputs[propertyName];
				if (!entry) {
					throw new Error(`Missing binary property "${propertyName}"`);
				}
				return entry.data;
			},
			prepareBinaryData: async (buffer, fileName, mimeType) => ({
				data: buffer.toString('base64'),
				fileName,
				mimeType,
			}),
		},
	};
}

test('package.json satisfies n8n community node verification rules', () => {
	assert.equal(pkg.name, 'n8n-nodes-getapi-pro');
	assert.equal(pkg.version, '0.2.0');
	assert.equal(pkg.license, 'MIT');
	assert.equal(pkg.main, undefined, 'no dangling main index.js');
	assert.ok(pkg.keywords.includes('n8n-community-node-package'));
	assert.equal(pkg.dependencies, undefined, 'verified n8n community nodes must have zero runtime dependencies');
	assert.ok(pkg.peerDependencies && pkg.peerDependencies['n8n-workflow'] === '*');
	for (const rel of [...pkg.n8n.credentials, ...pkg.n8n.nodes]) {
		assert.ok(fs.existsSync(path.join(root, rel)), `missing compiled entry: ${rel}`);
	}
	assert.ok(fs.existsSync(path.join(root, 'dist/nodes/GetApi/getapi.svg')));
	assert.ok(fs.existsSync(path.join(root, 'dist/credentials/getapi.svg')));
	assert.ok(fs.existsSync(path.join(root, 'dist/nodes/GetApi/GetApi.node.json')));
	assert.ok(fs.existsSync(path.join(root, 'assets/logo.svg')));
});

test('node and credential classes instantiate cleanly with 11 loadOptions methods', () => {
	const node = new GetApi();
	assert.equal(node.description.name, 'getApi');
	assert.equal(node.description.usableAsTool, true);
	assert.deepEqual(node.description.icon, { light: 'file:getapi.svg', dark: 'file:getapi.svg' });
	assert.equal(Object.keys(node.methods.loadOptions).length, 11);
	const cred = new GetApiCredentials();
	assert.equal(cred.name, 'getApi');
	assert.deepEqual(cred.icon, { light: 'file:getapi.svg', dark: 'file:getapi.svg' });
	assert.equal(cred.test.request.url, '/v1/models');
});

test('normalizeBaseUrl and validateSafeMediaUrl enforce https and block SSRF hosts', () => {
	assert.equal(helpers.normalizeBaseUrl(''), 'https://api.getapi.pro');
	assert.equal(helpers.normalizeBaseUrl('https://api.getapi.pro/'), 'https://api.getapi.pro');
	assert.equal(helpers.normalizeBaseUrl('https://api.getapi.pro/custom///'), 'https://api.getapi.pro/custom');
	assert.throws(() => helpers.normalizeBaseUrl('http://api.getapi.pro'));
	assert.throws(() => helpers.normalizeBaseUrl('https://user:pass@api.getapi.pro'));
	assert.throws(() => helpers.normalizeBaseUrl('https://api.getapi.pro?foo=bar'));
	assert.throws(() => helpers.normalizeBaseUrl('https://api.getapi.pro/../evil'));

	assert.equal(helpers.validateSafeMediaUrl('https://media.getapi.pro/tasks/a.mp4'), 'https://media.getapi.pro/tasks/a.mp4');
	assert.throws(() => helpers.validateSafeMediaUrl('http://media.getapi.pro/a.mp4'));
	assert.throws(() => helpers.validateSafeMediaUrl('https://user:pass@media.getapi.pro/a.mp4'));
	assert.throws(() => helpers.validateSafeMediaUrl('https://localhost/a.mp4'));
	assert.throws(() => helpers.validateSafeMediaUrl('https://127.0.0.1/a.mp4'));
	assert.throws(() => helpers.validateSafeMediaUrl('https://10.0.0.1/a.mp4'));
	assert.throws(() => helpers.validateSafeMediaUrl('https://169.254.169.254/latest/meta-data'));
	assert.throws(() => helpers.validateSafeMediaUrl('https://192.168.1.5/a.mp4'));
	assert.throws(() => helpers.validateSafeMediaUrl('https://[::1]/a.mp4'));
	assert.throws(() => helpers.validateSafeMediaUrl('https://internal.service.local/a.mp4'));
});

test('catalog helpers filter models accurately and build sorted loadOptions', () => {
	const models = helpers.extractCatalogModels(SAMPLE_CATALOG);
	assert.equal(models.length, 14, 'draft models must be excluded');
	assert.equal(helpers.filterChatModels(models).length, 2);
	assert.equal(helpers.filterAnthropicModels(models).length, 1);
	assert.equal(helpers.filterNanoBananaModels(models).length, 2);
	assert.equal(helpers.filterOpenAiImageModels(models).length, 1);
	assert.equal(helpers.filterMiniMaxImageModels(models).length, 1);
	assert.equal(helpers.filterQwenImageModels(models).length, 1);
	assert.equal(helpers.filterSeedanceModels(models).length, 1);
	assert.deepEqual(
		helpers.filterDashScopeVideoModels(models).map((m) => m.canonical_id),
		['alibaba/happywan-prime'],
	);
	assert.equal(helpers.filterMiniMaxVideoModels(models).length, 2);
	assert.equal(helpers.filterTtsModels(models).length, 2);
	assert.equal(helpers.filterAsrModels(models).length, 1);

	assert.equal(helpers.resolveNanoBananaWireModel('google/nano-banana-pro', models), 'gemini-3-pro-image');
	assert.equal(helpers.resolveNanoBananaWireModel('google/nano-banana-pro'), 'gemini-3-pro-image');
	assert.equal(helpers.resolveNanoBananaWireModel('google/nano-banana-2.1'), 'gemini-nano-banana-2.1');
	assert.equal(helpers.resolveSpeechProtocol('minimax/speech-2.8-hd', models), 'minimax-speech');
	assert.equal(helpers.resolveSpeechProtocol('qwen/qwen-audio-3.1-tts-flash', models), 'openai-speech');

	const opts = helpers.toLoadOptions([], helpers.FALLBACK_SEEDANCE_MODELS);
	assert.ok(opts.some((o) => o.value === 'bytedance/seedance-2.0-fast'));
});

test('multipart builder and multimodal extractors work cleanly', () => {
	const mp = helpers.buildMultipartFormData(
		[{ key: 'model', value: 'qwen/qwen-audio-3.1-asr-flash' }],
		[{ key: 'file', fileName: 'clip"1.mp3', mimeType: 'audio/mpeg', data: Buffer.from('ID3test') }],
	);
	assert.match(mp.contentType, /^multipart\/form-data; boundary=/);
	const bodyText = mp.body.toString('utf8');
	assert.match(bodyText, /name="model"/);
	assert.match(bodyText, /filename="clip_1\.mp3"/);
	assert.match(bodyText, /ID3test/);

	assert.deepEqual(
		helpers.extractOpenAiImageResult({ data: [{ b64_json: 'cG5n' }] }),
		{ inlineImage: { data: 'cG5n', mimeType: 'image/png' } },
	);
	assert.deepEqual(
		helpers.extractOpenAiImageResult({ data: [{ url: 'https://media.getapi.pro/i.png' }] }),
		{ imageUrl: 'https://media.getapi.pro/i.png' },
	);
	assert.deepEqual(
		helpers.extractOpenAiImageResult({ data: { image_urls: ['https://media.getapi.pro/m.png'] } }),
		{ imageUrl: 'https://media.getapi.pro/m.png' },
	);
	assert.deepEqual(
		helpers.extractMiniMaxAudio({ base_resp: { status_code: 0 }, data: { audio: 'https://media.getapi.pro/a.mp3' } }),
		{ audioUrl: 'https://media.getapi.pro/a.mp3' },
	);
	assert.equal(
		helpers.extractMiniMaxAudio({ base_resp: { status_code: 0 }, data: { audio: '494433' } }).bytes.toString('utf8'),
		'ID3',
	);
	assert.throws(() =>
		helpers.extractMiniMaxAudio({ base_resp: { status_code: 1004, status_msg: 'bad voice' } }),
	);
	assert.equal(helpers.extractTranscriptionText({ text: 'hello transcript' }), 'hello transcript');
	assert.equal(helpers.extractTranscriptionText({ output: { text: 'nested text' } }), 'nested text');
	assert.equal(helpers.extractTranscriptionText({ transcript: 'alt text' }), 'alt text');
	assert.equal(helpers.extractTranscriptionText('raw text'), 'raw text');
});

test('loadOptions populates live catalog models and falls back safely', async () => {
	const node = new GetApi();
	const liveCtx = createMockContext({}, [], { httpResponses: [SAMPLE_CATALOG] });
	const nanoOpts = await node.methods.loadOptions.getNanoBananaModels.call(liveCtx);
	assert.ok(nanoOpts.some((o) => o.value === 'google/nano-banana-pro'));
	const dashOpts = await node.methods.loadOptions.getDashScopeVideoModels.call(liveCtx);
	assert.ok(dashOpts.some((o) => o.value === 'alibaba/happywan-prime'));
	const ttsOpts = await node.methods.loadOptions.getTtsModels.call(liveCtx);
	assert.ok(ttsOpts.some((o) => o.value === 'qwen/qwen-audio-3.1-tts-flash'));
});

test('execute(): chat operations support completion, prompt caching, and responses instructions', async () => {
	const node = new GetApi();

	const ctxChat = createMockContext(
		{
			resource: 'chat',
			operation: 'createCompletion',
			chatModel: 'openai/gpt-6.3-astra',
			prompt: 'Say hi',
			chatOptions: { systemPrompt: 'Be concise.', maxTokens: 128, temperature: 0.2 },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_chat_1' },
				body: {
					model: 'openai/gpt-6.3-astra',
					choices: [{ message: { content: 'hi there' } }],
					usage: { prompt_tokens: 10, completion_tokens: 2 },
				},
			},
		],
	);
	const [chatOut] = await node.execute.call(ctxChat);
	assert.equal(chatOut[0].json.content, 'hi there');
	assert.equal(chatOut[0].json.generationId, 'gen_chat_1');

	const ctxAnt = createMockContext(
		{
			resource: 'chat',
			operation: 'createAnthropicMessage',
			anthropicModel: 'anthropic/claude-sonnet-4-6',
			prompt: 'Summarize',
			chatOptions: { systemPrompt: 'Large system context', enablePromptCache: true, maxTokens: 256 },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_ant_1' },
				body: {
					model: 'anthropic/claude-sonnet-4-6',
					content: [{ type: 'text', text: 'summary ok' }],
				},
			},
		],
	);
	const [antOut] = await node.execute.call(ctxAnt);
	assert.deepEqual(ctxAnt.calls[0].body.system, [
		{ type: 'text', text: 'Large system context', cache_control: { type: 'ephemeral' } },
	]);
	assert.equal(antOut[0].json.content, 'summary ok');

	const ctxResp = createMockContext(
		{
			resource: 'chat',
			operation: 'createResponse',
			chatModel: '',
			prompt: 'Ping',
			chatOptions: { systemPrompt: 'Answer in one word', maxTokens: 64 },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_resp_1' },
				body: { model: 'openai/gpt-6.3-astra', output_text: 'Pong' },
			},
		],
	);
	const [respOut] = await node.execute.call(ctxResp);
	assert.equal(ctxResp.calls[0].url, 'https://api.getapi.pro/v1/responses');
	assert.equal(ctxResp.calls[0].body.model, 'openai/gpt-6.3-astra');
	assert.equal(ctxResp.calls[0].body.instructions, 'Answer in one word');
	assert.equal(respOut[0].json.content, 'Pong');
});

test('execute(): image operations handle Nano Banana ref edit, GPT-Image, MiniMax H3 Image, and Qwen download', async () => {
	const node = new GetApi();
	const sampleImg = { data: Buffer.from('FAKEPNG'), mimeType: 'image/png', fileName: 'draft.png' };

	const ctxNano = createMockContext(
		{
			resource: 'image',
			operation: 'generateNanoBanana',
			nanoBananaModel: 'google/nano-banana-pro',
			imagePrompt: 'Turn into studio banner',
			imageSize: '2K',
			aspectRatio: '16:9',
			imageOptions: { binaryPropertyName: 'imageFile', referenceBinaryProperties: 'ref' },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_img_1' },
				body: {
					candidates: [{ content: { parts: [{ inlineData: { data: 'aW1hZ2U=', mimeType: 'image/png' } }] } }],
				},
			},
		],
		{ binaryInputs: { ref: sampleImg } },
	);
	const [nanoOut] = await node.execute.call(ctxNano);
	assert.equal(ctxNano.calls[0].url, 'https://api.getapi.pro/v1beta/models/gemini-3-pro-image:generateContent');
	assert.equal(ctxNano.calls[0].body.contents[0].parts.length, 2);
	assert.equal(nanoOut[0].binary.imageFile.data, 'aW1hZ2U=');

	const ctxGptGen = createMockContext(
		{
			resource: 'image',
			operation: 'generateOpenAiImage',
			openAiImageModel: 'openai/gpt-image-2.6-sunburst',
			imagePrompt: 'Product packshot',
			imageOptions: { openaiSize: '1024x1024' },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_gpt_img_1' },
				body: { data: [{ b64_json: 'Z3B0' }] },
			},
		],
	);
	const [gptGenOut] = await node.execute.call(ctxGptGen);
	assert.equal(ctxGptGen.calls[0].url, 'https://api.getapi.pro/v1/images/generations');
	assert.equal(gptGenOut[0].binary.data.data, 'Z3B0');

	const ctxGptEdit = createMockContext(
		{
			resource: 'image',
			operation: 'generateOpenAiImage',
			openAiImageModel: 'openai/gpt-image-2.6-flare',
			imagePrompt: 'Brighten background',
			imageOptions: { referenceBinaryProperties: 'ref' },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_gpt_edit_1' },
				body: JSON.stringify({ data: [{ url: 'https://media.getapi.pro/edited.png' }] }),
			},
		],
		{
			binaryInputs: { ref: sampleImg },
			httpResponses: [{ headers: { 'content-type': 'image/png' }, body: Buffer.from('EDITED') }],
		},
	);
	const [gptEditOut] = await node.execute.call(ctxGptEdit);
	assert.equal(ctxGptEdit.calls[0].url, 'https://api.getapi.pro/v1/images/edits');
	assert.match(ctxGptEdit.calls[0].headers['Content-Type'], /^multipart\/form-data; boundary=/);
	assert.equal(gptEditOut[0].binary.data.data, Buffer.from('EDITED').toString('base64'));

	const ctxMmImg = createMockContext(
		{
			resource: 'image',
			operation: 'generateMiniMaxImage',
			miniMaxImageModel: 'minimax/minimax-h3-image',
			imagePrompt: 'Warm ceramic cup',
			imageSize: '2K',
			aspectRatio: '1:1',
			imageOptions: { referenceBinaryProperties: 'ref' },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_mm_img_1' },
				body: { data: { image_urls: ['https://media.getapi.pro/mm.png'] } },
			},
		],
		{
			binaryInputs: { ref: sampleImg },
			httpResponses: [{ headers: { 'content-type': 'image/png' }, body: Buffer.from('MMIMG') }],
		},
	);
	const [mmImgOut] = await node.execute.call(ctxMmImg);
	assert.equal(ctxMmImg.calls[0].url, 'https://api.getapi.pro/v1/images/edits');
	assert.equal(mmImgOut[0].json.imageUrl, 'https://media.getapi.pro/mm.png');
	assert.equal(mmImgOut[0].binary.data.data, Buffer.from('MMIMG').toString('base64'));

	const ctxQwen = createMockContext(
		{
			resource: 'image',
			operation: 'generateQwenImage',
			qwenImageModel: 'qwen/qwen-image-3.0-pro',
			imagePrompt: 'Minimalist lamp',
			qwenSize: '1024*1024',
			imageOptions: { downloadBinary: true },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_qwen_1' },
				body: { output: { results: [{ url: 'https://media.getapi.pro/qwen.png' }] } },
			},
		],
		{
			httpResponses: [{ headers: { 'content-type': 'image/png' }, body: Buffer.from('QWENIMG') }],
		},
	);
	const [qwenOut] = await node.execute.call(ctxQwen);
	assert.equal(qwenOut[0].binary.data.data, Buffer.from('QWENIMG').toString('base64'));
});

test('execute(): video operations support binary first-frame I2V, MiniMax variants, and MP4 download', async () => {
	const node = new GetApi();
	const frame = { data: Buffer.from('FRAME'), mimeType: 'image/png', fileName: 'frame.png' };

	const ctxSeed = createMockContext(
		{
			resource: 'video',
			operation: 'generateSeedance',
			seedanceModel: 'bytedance/seedance-2.0-fast',
			videoPrompt: 'Slow dolly forward',
			seedanceResolution: '1080p',
			duration: 5,
			videoOptions: {
				firstFrameBinaryProperty: 'img',
				downloadBinary: true,
				waitForCompletion: true,
				pollIntervalSeconds: 1,
				timeoutSeconds: 30,
			},
		},
		[
			{ headers: { 'x-getapi-generation-id': 'gen_vid_1' }, body: { id: 'task_sd_1', status: 'queued' } },
			{ id: 'task_sd_1', status: 'succeeded', content: { video_url: 'https://media.getapi.pro/tasks/sd.mp4' } },
		],
		{
			binaryInputs: { img: frame },
			httpResponses: [{ headers: { 'content-type': 'video/mp4' }, body: Buffer.from('MP4SD') }],
		},
	);
	const [seedOut] = await node.execute.call(ctxSeed);
	assert.match(ctxSeed.calls[0].body.content[1].image_url.url, /^data:image\/png;base64,/);
	assert.equal(seedOut[0].json.model, 'bytedance/seedance-2.0-fast');
	assert.equal(seedOut[0].binary.data.mimeType, 'video/mp4');

	const ctxKw = createMockContext(
		{
			resource: 'video',
			operation: 'generateKlingWan',
			klingWanModel: 'alibaba/happywan-prime',
			videoPrompt: 'Product turn',
			klingWanResolution: '1080P',
			duration: 5,
			videoOptions: { firstFrameBinaryProperty: 'img', waitForCompletion: false },
		},
		[
			{ headers: { 'x-getapi-generation-id': 'gen_kw_1' }, body: { output: { task_id: 'task_kw_1', task_status: 'PENDING' } } },
		],
		{ binaryInputs: { img: frame } },
	);
	const [kwOut] = await node.execute.call(ctxKw);
	assert.equal(ctxKw.calls[0].url, 'https://api.getapi.pro/api/v1/services/aigc/image2video/video-synthesis');
	assert.equal(kwOut[0].json.taskId, 'task_kw_1');

	const ctxMm = createMockContext(
		{
			resource: 'video',
			operation: 'generateMiniMax',
			minimaxVideoModel: 'minimax/minimax-h3-lite',
			videoPrompt: 'Warm morning atrium',
			minimaxResolution: '768P',
			minimaxRatio: '16:9',
			duration: 5,
			videoOptions: { firstFrameBinaryProperty: 'img', waitForCompletion: false },
		},
		[
			{ headers: { 'x-getapi-generation-id': 'gen_mm_1' }, body: { task_id: 'task_mm_1', status: 'queued' } },
		],
		{ binaryInputs: { img: frame } },
	);
	const [mmOut] = await node.execute.call(ctxMm);
	assert.equal(ctxMm.calls[0].body.model, 'minimax/minimax-h3-lite');
	assert.match(ctxMm.calls[0].body.content[1].image_url.url, /^data:image\/png;base64,/);
	assert.equal(mmOut[0].json.model, 'minimax/minimax-h3-lite');

	const ctxStatus = createMockContext(
		{
			resource: 'video',
			operation: 'getTaskStatus',
			videoEngine: 'seedance',
			taskId: 'task_sd_1',
			videoOptions: { downloadBinary: true },
		},
		[{ id: 'task_sd_1', status: 'succeeded', content: { video_url: 'https://media.getapi.pro/tasks/sd.mp4' } }],
		{ httpResponses: [{ headers: { 'content-type': 'video/mp4' }, body: Buffer.from('MP4DONE') }] },
	);
	const [statusOut] = await node.execute.call(ctxStatus);
	assert.equal(statusOut[0].binary.data.data, Buffer.from('MP4DONE').toString('base64'));
});

test('execute(): audio TTS (MiniMax & Qwen/OpenAI) and ASR transcription work end-to-end', async () => {
	const node = new GetApi();

	const ctxMmTts = createMockContext(
		{
			resource: 'audio',
			operation: 'textToSpeech',
			ttsModel: 'minimax/speech-2.8-hd',
			ttsText: 'Hello from GetAPI',
			ttsOptions: { format: 'mp3', voice: 'male-qn-qingse' },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_tts_1' },
				body: { base_resp: { status_code: 0 }, data: { audio: 'https://media.getapi.pro/voice.mp3' } },
			},
		],
		{ httpResponses: [{ headers: { 'content-type': 'audio/mpeg' }, body: Buffer.from('MP3DATA') }] },
	);
	const [mmTtsOut] = await node.execute.call(ctxMmTts);
	assert.equal(ctxMmTts.calls[0].url, 'https://api.getapi.pro/v1/t2a_v2');
	assert.equal(mmTtsOut[0].json.protocol, 'minimax-speech');
	assert.equal(mmTtsOut[0].binary.data.data, Buffer.from('MP3DATA').toString('base64'));

	const ctxQwenTts = createMockContext(
		{
			resource: 'audio',
			operation: 'textToSpeech',
			ttsModel: 'qwen/qwen-audio-3.1-tts-flash',
			ttsText: 'Welcome back',
			ttsOptions: { format: 'wav', voice: 'Cherry', speed: 1.1 },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_tts_2' },
				body: Buffer.from('WAVDATA'),
			},
		],
	);
	const [qwenTtsOut] = await node.execute.call(ctxQwenTts);
	assert.equal(ctxQwenTts.calls[0].url, 'https://api.getapi.pro/v1/audio/speech');
	assert.equal(qwenTtsOut[0].json.protocol, 'openai-speech');
	assert.equal(qwenTtsOut[0].binary.data.mimeType, 'audio/wav');
	assert.equal(qwenTtsOut[0].binary.data.data, Buffer.from('WAVDATA').toString('base64'));

	const ctxAsr = createMockContext(
		{
			resource: 'audio',
			operation: 'transcribeAudio',
			asrModel: 'qwen/qwen-audio-3.1-asr-flash',
			audioBinaryProperty: 'audio',
			asrOptions: { language: 'en', prompt: 'GetAPI' },
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_asr_1' },
				body: JSON.stringify({ text: 'Hello GetAPI world' }),
			},
		],
		{ binaryInputs: { audio: { data: Buffer.from('FAKEAUDIO'), mimeType: 'audio/mpeg', fileName: 'test.mp3' } } },
	);
	const [asrOut] = await node.execute.call(ctxAsr);
	assert.equal(ctxAsr.calls[0].url, 'https://api.getapi.pro/v1/audio/transcriptions');
	assert.match(ctxAsr.calls[0].headers['Content-Type'], /^multipart\/form-data; boundary=/);
	assert.equal(asrOut[0].json.text, 'Hello GetAPI world');
});

test('execute(): generation operations and continueOnFail behave cleanly', async () => {
	const node = new GetApi();
	const ctxReceipt = createMockContext(
		{ resource: 'generation', operation: 'getReceipt', generationId: 'gen_123' },
		[{ id: 'gen_123', total_cost_usd: '0.0042', model: 'openai/gpt-6.3-astra' }],
	);
	const [receiptOut] = await node.execute.call(ctxReceipt);
	assert.equal(receiptOut[0].json.total_cost_usd, '0.0042');

	const ctxModels = createMockContext(
		{ resource: 'generation', operation: 'listModels' },
		[{ data: [{ id: 'openai/gpt-6.3-astra' }] }],
	);
	const [modelsOut] = await node.execute.call(ctxModels);
	assert.equal(modelsOut[0].json.data[0].id, 'openai/gpt-6.3-astra');

	const ctxFail = createMockContext(
		{ resource: 'generation', operation: 'getReceipt', generationId: '' },
		[],
		{ continueOnFail: true },
	);
	const [failOut] = await node.execute.call(ctxFail);
	assert.match(failOut[0].json.error, /Generation ID is required/);
	assert.deepEqual(failOut[0].pairedItem, { item: 0 });
});

test('no restricted Node built-ins or globals exist in source files', () => {
	const bannedImports = /\bfrom\s+['"](?:node:)?(?:fs|child_process|os|net|http|https)['"]/;
	const bannedGlobals = /\b(?:fetch|console\.log|setTimeout|process\.env)\b/;
	for (const rel of ['credentials/GetApi.credentials.ts', 'nodes/GetApi/helpers.ts', 'nodes/GetApi/GetApi.node.ts']) {
		const src = fs.readFileSync(path.join(root, rel), 'utf8');
		assert.equal(bannedImports.test(src), false, `restricted import found in ${rel}`);
		assert.equal(bannedGlobals.test(src), false, `restricted global found in ${rel}`);
	}
});
