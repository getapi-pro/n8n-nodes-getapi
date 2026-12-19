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

function createMockContext(params, responses) {
	const calls = [];
	let responseIndex = 0;
	return {
		calls,
		getInputData: () => [{ json: {} }],
		getCredentials: async () => ({
			baseUrl: 'https://api.getapi.pro',
		}),
		getNodeParameter: (name, _itemIndex, fallback) =>
			Object.prototype.hasOwnProperty.call(params, name) ? params[name] : fallback,
		getNode: () => ({ name: 'GetAPI', type: 'n8n-nodes-getapi-pro.getApi' }),
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: async function (credentialType, options) {
				calls.push({ credentialType, ...options });
				const next = responses[responseIndex++];
				if (next === undefined) {
					throw new Error(`Unexpected httpRequestWithAuthentication call #${responseIndex}: ${options.url}`);
				}
				return next;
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
	assert.equal(pkg.version, '0.1.1');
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
});

test('node and credential classes instantiate cleanly', () => {
	const node = new GetApi();
	assert.equal(node.description.name, 'getApi');
	assert.equal(node.description.usableAsTool, true);
	assert.deepEqual(node.description.icon, { light: 'file:getapi.svg', dark: 'file:getapi.svg' });
	const cred = new GetApiCredentials();
	assert.equal(cred.name, 'getApi');
	assert.deepEqual(cred.icon, { light: 'file:getapi.svg', dark: 'file:getapi.svg' });
	assert.equal(cred.test.request.url, '/v1/models');
});

test('normalizeBaseUrl enforces https and rejects unsafe URLs', () => {
	assert.equal(helpers.normalizeBaseUrl(''), 'https://api.getapi.pro');
	assert.equal(helpers.normalizeBaseUrl('https://api.getapi.pro/'), 'https://api.getapi.pro');
	assert.equal(helpers.normalizeBaseUrl('https://api.getapi.pro/custom///'), 'https://api.getapi.pro/custom');
	assert.throws(() => helpers.normalizeBaseUrl('http://api.getapi.pro'));
	assert.throws(() => helpers.normalizeBaseUrl('https://user:pass@api.getapi.pro'));
	assert.throws(() => helpers.normalizeBaseUrl('https://api.getapi.pro?foo=bar'));
	assert.throws(() => helpers.normalizeBaseUrl('https://api.getapi.pro/../evil'));
});

test('model and media response extractors work across engines', () => {
	assert.equal(helpers.resolveNanoBananaWireModel('google/nano-banana-3'), 'gemini-nano-banana-3');
	assert.equal(helpers.resolveNanoBananaWireModel('google/nano-banana-2'), 'gemini-3.1-flash-image');
	assert.equal(helpers.extractVideoUrl({ content: { video_url: 'https://media.getapi.pro/v1.mp4' } }), 'https://media.getapi.pro/v1.mp4');
	assert.equal(helpers.extractVideoUrl({ output: { video_url: 'https://media.getapi.pro/v2.mp4' } }), 'https://media.getapi.pro/v2.mp4');
	assert.equal(helpers.extractVideoUrl({ task: { content: { url: 'https://media.getapi.pro/v3.mp4' } } }), 'https://media.getapi.pro/v3.mp4');
	assert.deepEqual(
		helpers.extractGeminiInlineImage({
			candidates: [{ content: { parts: [{ inlineData: { data: 'YWJj', mimeType: 'image/webp' } }] } }],
		}),
		{ data: 'YWJj', mimeType: 'image/webp' },
	);
	assert.equal(helpers.extractTaskId('dashscope', { output: { task_id: 't-123' } }), 't-123');
	assert.equal(helpers.extractTaskStatus('dashscope', { output: { task_status: 'SUCCEEDED' } }), 'succeeded');
	assert.equal(helpers.isTerminalSuccess('succeeded'), true);
	assert.equal(helpers.isTerminalFailure('failed'), true);
	assert.equal(helpers.extractAnthropicText({ content: [{ type: 'text', text: 'hello ' }, { type: 'text', text: 'world' }] }), 'hello world');
	assert.equal(helpers.readHeaderValue({ 'X-GetAPI-Generation-ID': 'gen_1' }, 'x-getapi-generation-id'), 'gen_1');
});

test('execute(): chat/createCompletion returns content and generationId', async () => {
	const node = new GetApi();
	const ctx = createMockContext(
		{
			resource: 'chat',
			operation: 'createCompletion',
			chatModel: 'openai/gpt-6.3-astra',
			prompt: 'Say hi',
			chatOptions: {
				systemPrompt: 'Be concise.',
				maxTokens: 128,
				temperature: 0.2,
			},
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
	const [out] = await node.execute.call(ctx);
	assert.equal(ctx.calls[0].credentialType, 'getApi');
	assert.equal(ctx.calls[0].url, 'https://api.getapi.pro/v1/chat/completions');
	assert.equal(out[0].json.content, 'hi there');
	assert.equal(out[0].json.generationId, 'gen_chat_1');
});

test('execute(): chat/createAnthropicMessage attaches ephemeral cache_control', async () => {
	const node = new GetApi();
	const ctx = createMockContext(
		{
			resource: 'chat',
			operation: 'createAnthropicMessage',
			anthropicModel: 'anthropic/claude-sonnet-4-6',
			prompt: 'Summarize',
			chatOptions: {
				systemPrompt: 'Large system context',
				enablePromptCache: true,
				maxTokens: 256,
			},
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_ant_1' },
				body: {
					model: 'anthropic/claude-sonnet-4-6',
					content: [{ type: 'text', text: 'summary ok' }],
					usage: { input_tokens: 100, cache_read_input_tokens: 90, output_tokens: 4 },
				},
			},
		],
	);
	const [out] = await node.execute.call(ctx);
	assert.equal(ctx.calls[0].credentialType, 'getApi');
	assert.equal(ctx.calls[0].url, 'https://api.getapi.pro/v1/messages');
	assert.equal(ctx.calls[0].headers['anthropic-version'], '2023-06-01');
	assert.deepEqual(ctx.calls[0].body.system, [
		{ type: 'text', text: 'Large system context', cache_control: { type: 'ephemeral' } },
	]);
	assert.equal(out[0].json.content, 'summary ok');
	assert.equal(out[0].json.generationId, 'gen_ant_1');
});

test('execute(): image/generateNanoBanana returns binary image output', async () => {
	const node = new GetApi();
	const ctx = createMockContext(
		{
			resource: 'image',
			operation: 'generateNanoBanana',
			nanoBananaModel: 'google/nano-banana-3',
			imagePrompt: 'Minimalist ceramic mug',
			imageSize: '2K',
			aspectRatio: '4:3',
			imageOptions: {
				binaryPropertyName: 'imageFile',
			},
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_img_1' },
				body: {
					candidates: [{ content: { parts: [{ inlineData: { data: 'aW1hZ2U=', mimeType: 'image/png' } }] } }],
				},
			},
		],
	);
	const [out] = await node.execute.call(ctx);
	assert.equal(ctx.calls[0].credentialType, 'getApi');
	assert.equal(ctx.calls[0].url, 'https://api.getapi.pro/v1beta/models/gemini-nano-banana-3:generateContent');
	assert.equal(out[0].json.wireModel, 'gemini-nano-banana-3');
	assert.equal(out[0].json.generationId, 'gen_img_1');
	assert.equal(out[0].binary.imageFile.data, 'aW1hZ2U=');
	assert.equal(out[0].binary.imageFile.mimeType, 'image/png');
});

test('execute(): video/generateSeedance polls until succeeded', async () => {
	const node = new GetApi();
	const ctx = createMockContext(
		{
			resource: 'video',
			operation: 'generateSeedance',
			seedanceModel: 'bytedance/seedance-2.5',
			videoPrompt: 'Travertine courtyard at sunrise',
			seedanceResolution: '1080p',
			duration: 5,
			videoOptions: {
				firstFrameImageUrl: '',
				waitForCompletion: true,
				pollIntervalSeconds: 1,
				timeoutSeconds: 30,
			},
		},
		[
			{
				headers: { 'x-getapi-generation-id': 'gen_vid_1' },
				body: { id: 'task_sd_1', status: 'queued' },
			},
			{
				id: 'task_sd_1',
				status: 'succeeded',
				content: { video_url: 'https://media.getapi.pro/tasks/task_sd_1.mp4' },
			},
		],
	);
	const [out] = await node.execute.call(ctx);
	assert.equal(ctx.calls[0].credentialType, 'getApi');
	assert.equal(ctx.calls[0].url, 'https://api.getapi.pro/api/v3/contents/generations/tasks');
	assert.equal(ctx.calls[1].credentialType, 'getApi');
	assert.equal(ctx.calls[1].url, 'https://api.getapi.pro/api/v3/contents/generations/tasks/task_sd_1');
	assert.equal(out[0].json.status, 'succeeded');
	assert.equal(out[0].json.videoUrl, 'https://media.getapi.pro/tasks/task_sd_1.mp4');
	assert.equal(out[0].json.generationId, 'gen_vid_1');
});

test('execute(): generation/getReceipt queries /v1/generation', async () => {
	const node = new GetApi();
	const ctx = createMockContext(
		{
			resource: 'generation',
			operation: 'getReceipt',
			generationId: 'gen_123',
		},
		[
			{ id: 'gen_123', total_cost_usd: '0.0042', model: 'openai/gpt-6.3-astra' },
		],
	);
	const [out] = await node.execute.call(ctx);
	assert.equal(ctx.calls[0].credentialType, 'getApi');
	assert.equal(ctx.calls[0].url, 'https://api.getapi.pro/v1/generation?id=gen_123');
	assert.equal(out[0].json.total_cost_usd, '0.0042');
});

test('no restricted Node built-in imports exist in source files', () => {
	const banned = /\bfrom\s+['"](?:node:)?(?:fs|child_process|os|net|http|https)['"]/;
	for (const rel of ['credentials/GetApi.credentials.ts', 'nodes/GetApi/helpers.ts', 'nodes/GetApi/GetApi.node.ts']) {
		const src = fs.readFileSync(path.join(root, rel), 'utf8');
		assert.equal(banned.test(src), false, `restricted import found in ${rel}`);
	}
});
