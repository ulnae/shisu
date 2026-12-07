import { h } from 'vue'
import DefaultTheme from 'vitepress/theme'
import Giscus from './components/Giscus.vue'

// 扩展默认主题：在文档正文之后挂载 giscus 评论组件
export default {
  extends: DefaultTheme,
  Layout: () =>
    h(DefaultTheme.Layout, null, {
      'doc-content-after': () => h(Giscus)
    })
}
