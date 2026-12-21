// ESLint: the browser modules in public/js/, the Worker in src/ and the smoke test.
// Formatting is left to Prettier (eslint-config-prettier turns off the rules that would clash).
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['node_modules/', '.wrangler/', 'dist/'] },
  js.configs.recommended,
  {
    // Empty catch blocks are deliberate: storage, history and closing a dead socket may fail quietly.
    rules: {
      'no-empty': ['error', { allowEmptyCatch: true }],
      'no-unused-vars': ['error', { caughtErrors: 'none' }],
    },
  },
  {
    files: ['public/js/**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'module', globals: globals.browser },
  },
  {
    files: ['src/**/*.ts'],
    extends: [tseslint.configs.recommended],
    rules: { '@typescript-eslint/no-unused-vars': ['error', { caughtErrors: 'none' }] },
  },
  {
    files: ['test/**/*.mjs', '*.js'],
    languageOptions: { globals: globals.node },
  },
  prettier,
);
