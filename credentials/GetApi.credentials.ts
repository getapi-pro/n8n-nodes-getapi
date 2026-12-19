import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class GetApi implements ICredentialType {
	name = 'getApi';

	displayName = 'GetAPI API';

	icon: Icon = { light: 'file:getapi.svg', dark: 'file:getapi.svg' };

	documentationUrl = 'https://getapi.pro/docs/quickstart';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description: 'API key from https://getapi.pro/keys (starts with sk-getapi-...)',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.getapi.pro',
			required: true,
			description: 'GetAPI gateway base URL without trailing slash (default: https://api.getapi.pro)',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/v1/models',
			method: 'GET',
		},
	};
}
