import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['node_modules/**', 'dist/**', 'coverage/**', 'scripts/**'] },
  ...tseslint.configs.recommended,
  {
    rules: {
      // No data leaves Atlassian: flag direct network calls in app code.
      'no-restricted-globals': ['error', { name: 'fetch', message: 'No egress. Use @forge/api requestJira/requestConfluence only.' }],
      'no-restricted-imports': ['error', {
        paths: [
          { name: '@forge/api', importNames: ['fetch'], message: 'No egress. Use requestJira/requestConfluence only.' },
          // Forge LLMs are not allowed (they bill the developer). Both likely package names are listed.
          { name: '@forge/llm', message: 'Forge LLMs are not allowed. Use the Rovo agent.' },
          { name: '@forge/ai', message: 'Forge LLMs are not allowed. Use the Rovo agent.' },
          { name: 'axios', message: 'No egress.' },
          { name: 'node-fetch', message: 'No egress.' },
        ],
        patterns: [
          { group: ['@sentry/*', 'posthog*', '@segment/*', 'mixpanel*'], message: 'No telemetry or analytics SDKs.' },
        ],
      }],
    },
  },
);
