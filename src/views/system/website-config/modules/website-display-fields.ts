import type { FormItem } from '@/components/core/forms/art-form/index.vue'

interface WebsiteDisplayOptions {
  languages?: FormItem['options']
  watermarkTypes?: FormItem['options']
}

/** Display fields for ArtForm. The application owns form data, option lists and publishing. */
export function createWebsiteDisplayFields({
  languages,
  watermarkTypes
}: WebsiteDisplayOptions = {}): Record<'identity' | 'login' | 'seo', FormItem[]> {
  const identity: FormItem[] = [
    {
      key: 'siteName',
      label: '系统名称',
      type: 'input',
      description: '用于登录页、顶部栏、侧边栏、页面标题和系统品牌展示。',
      props: { maxlength: '60', showWordLimit: true, modelModifiers: { trim: true } }
    },
    {
      key: 'siteShortName',
      label: '系统简称',
      type: 'input',
      description: '用于空间受限的紧凑场景。',
      props: { maxlength: '40', modelModifiers: { trim: true } }
    }
  ]
  if (watermarkTypes) {
    identity.push(
      {
        key: 'watermarkContentType',
        label: '水印内容',
        type: 'select',
        description: '默认使用当前登录用户名，也可切换为站点名称或自定义文本。',
        options: watermarkTypes
      },
      {
        key: 'watermarkCustomText',
        label: '自定义水印',
        type: 'input',
        hidden: (model) => model.watermarkContentType !== 'custom',
        props: { maxlength: '80', modelModifiers: { trim: true } }
      }
    )
  }
  identity.push({
    key: 'siteDescription',
    label: '站点简介',
    type: 'textarea',
    span: 24,
    props: { resize: 'none', maxlength: '255', showWordLimit: true, rows: 3 }
  })

  const login: FormItem[] = [
    {
      key: 'loginTitle',
      label: '登录欢迎标题',
      type: 'input',
      props: { maxlength: '80', modelModifiers: { trim: true } }
    }
  ]
  if (languages) {
    login.push({
      key: 'defaultLanguage',
      label: '备用默认语言',
      type: 'select',
      options: languages
    })
  }
  login.push({
    key: 'loginDescription',
    label: '登录欢迎描述',
    type: 'textarea',
    span: 24,
    props: { resize: 'vertical', maxlength: '255', showWordLimit: true, rows: 4 }
  })

  return {
    identity,
    login,
    seo: [
      {
        key: 'seoTitle',
        label: 'SEO 标题',
        type: 'input',
        props: { maxlength: '80', modelModifiers: { trim: true } }
      },
      {
        key: 'seoKeywords',
        label: 'SEO 关键字',
        type: 'input',
        props: { maxlength: '160', modelModifiers: { trim: true } }
      },
      {
        key: 'seoDescription',
        label: 'SEO 描述',
        type: 'textarea',
        span: 24,
        props: { resize: 'vertical', maxlength: '500', showWordLimit: true, rows: 4 }
      }
    ]
  }
}
