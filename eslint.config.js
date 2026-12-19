import js from '@eslint/js';

// Node globals this code uses, listed by hand to avoid an extra dependency.
const nodeGlobals = {
  process: 'readonly',
  console: 'readonly',
  Buffer: 'readonly',
  URL: 'readonly',
  fetch: 'readonly',
  Response: 'readonly',
  setTimeout: 'readonly',
  clearTimeout: 'readonly',
  setInterval: 'readonly',
  clearInterval: 'readonly',
  AbortController: 'readonly',
  TextDecoder: 'readonly',
};

export default [
  js.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      globals: nodeGlobals,
    },
  },
  {
    // The page scripts run in the browser (public/js, loaded as modules).
    files: ['public/js/**/*.js'],
    languageOptions: {
      globals: {
        document: 'readonly', location: 'readonly', fetch: 'readonly', URLSearchParams: 'readonly',
        EventSource: 'readonly', Notification: 'readonly', AudioContext: 'readonly', navigator: 'readonly',
      },
    },
  },
];
