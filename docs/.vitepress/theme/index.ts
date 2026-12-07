import { h } from 'vue'
import DefaultTheme from 'vitepress/theme'
import Giscus from './components/Giscus.vue'

// 扩展默认主题：在文档页挂载 giscus 评论组件。
// 注意：VitePress 1.6.4 无 doc-content-after 插槽（渲染会被静默丢弃），
// 可用位置为 doc-after（翻页导航之后、正文容器内，宽度与正文一致）或
// doc-footer-before（VPDocFooter 内、上一篇/下一篇之前，但无 footer 的页面不渲染）。
export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'doc-after': () => h(Giscus)
    })
}
