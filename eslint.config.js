import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';

export default [
  { ignores: ['dist'] },
  {
    files: ['**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
      parserOptions: {
        ecmaVersion: 'latest',
        ecmaFeatures: { jsx: true },
        sourceType: 'module'
      }
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh
    },
    rules: {
      ...js.configs.recommended.rules,
      ...reactHooks.configs.recommended.rules,
      // Biar HMR (hot reload) Vite tetap konsisten — file komponen
      // sebaiknya cuma export komponen React, bukan campur util/konstanta.
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true }
      ],
      // Variabel/parameter tidak terpakai jadi warning, bukan error keras,
      // supaya tidak mengganggu waktu masih coding/eksperimen.
      'no-unused-vars': ['warn', { varsIgnorePattern: '^[A-Z_]' }]
    }
  }
];