const tsParser = require('@typescript-eslint/parser');
const tsPlugin = require('@typescript-eslint/eslint-plugin');

const restrictedModules = [
	'fs',
	'node:fs',
	'child_process',
	'node:child_process',
	'os',
	'node:os',
	'net',
	'node:net',
	'http',
	'https',
	'node:http',
	'node:https',
];

module.exports = [
	{
		files: ['credentials/**/*.ts', 'nodes/**/*.ts'],
		languageOptions: {
			parser: tsParser,
			parserOptions: {
				ecmaVersion: 2022,
				sourceType: 'module',
			},
		},
		plugins: {
			'@typescript-eslint': tsPlugin,
		},
		rules: {
			...tsPlugin.configs.recommended.rules,
			'no-restricted-imports': [
				'error',
				{
					paths: restrictedModules.map((name) => ({
						name,
						message: 'n8n verified community nodes must not import restricted Node built-ins.',
					})),
				},
			],
		},
	},
];
