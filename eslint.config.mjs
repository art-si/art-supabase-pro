import pluginJs from '@eslint/js'
import { defineConfig, globalIgnores } from 'eslint/config'
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended'
import pluginVue from 'eslint-plugin-vue'
import globals from 'globals'
import tseslint from 'typescript-eslint'
import autoImportConfig from './.auto-import.json' with { type: 'json' }

const sourceFiles = ['**/*.{js,mjs,cjs,ts,tsx,vue}']

export default defineConfig(
  {
    files: sourceFiles
  },
  {
    languageOptions: {
      parserOptions: { tsconfigRootDir: import.meta.dirname },
      globals: {
        ...globals.browser,
        ...globals.node
      }
    }
  },
  pluginJs.configs.recommended,
  tseslint.configs.recommended,
  pluginVue.configs['flat/essential'],
  {
    files: sourceFiles,

    languageOptions: {
      globals: {
        // 合并从 autoImportConfig 中读取的全局变量配置
        ...autoImportConfig.globals,
        // 生成文件只记录当前 Vite 会话扫描到的模块；常用服务 API 必须稳定可用。
        ElLoading: 'readonly',
        ElMessage: 'readonly',
        // TypeScript 全局命名空间
        Api: 'readonly'
      }
    },
    rules: {
      quotes: ['error', 'single'], // 使用单引号
      semi: ['error', 'never'], // 语句末尾不加分号
      'no-var': 'error', // 要求使用 let 或 const 而不是 var
      '@typescript-eslint/no-explicit-any': 'warn', // 存量代码逐步收紧
      'vue/multi-word-component-names': 'off', // 禁用对 Vue 组件名称的多词要求检查
      'no-multiple-empty-lines': ['warn', { max: 1 }], // 不允许多个空行
      'no-unexpected-multiline': 'error' // 禁止空余的多行
    }
  },
  {
    files: ['**/*.vue'],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
        ecmaFeatures: {
          jsx: true
        }
      }
    }
  },
  {
    files: ['tests/e2e/**/*.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'Literal[value=/^\\u002f#/]',
          message: '哈希路由请使用 #/路径，保留 Playwright baseURL 的部署目录前缀。'
        },
        {
          selector: 'TemplateLiteral > TemplateElement.quasis:first-child[value.raw=/^\\u002f#/]',
          message: '哈希路由模板请保留 Playwright baseURL 的部署目录前缀。'
        }
      ]
    }
  },
  // 业务视图和组件只能通过 src/api 的公开入口访问后端，禁止跨越 provider 边界。
  {
    files: [
      'src/views/**/*.{ts,tsx,vue}',
      'src/components/**/*.{ts,tsx,vue}',
      'modules/*/src/views/**/*.{ts,tsx,vue}',
      'modules/*/src/components/**/*.{ts,tsx,vue}'
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: '@/hooks',
              importNames: ['useSupabase'],
              message: '业务 UI 请通过 src/api 的公开函数访问后端。'
            },
            {
              name: '@/hooks/core/useSupabase',
              message: '业务 UI 请通过 src/api 的公开函数访问后端。'
            },
            {
              name: '@/plugins/supabase',
              message: 'Supabase client 只能在 API/provider 层使用。'
            }
          ],
          patterns: [
            {
              group: ['@/api/providers/**'],
              message: '业务 UI 请依赖 src/api 的公开入口，不要直接依赖具体 provider。'
            }
          ]
        }
      ]
    }
  },
  globalIgnores([
    'node_modules',
    'dist',
    'docs',
    '.artifacts',
    '.codex-build-*',
    '.bundle-stats.html',
    'public',
    'supabase/**',
    '.vscode/**',
    'src/assets/**',
    'src/vendor/**',
    'src/utils/console.ts'
  ]),
  eslintPluginPrettierRecommended
)
