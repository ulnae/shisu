<script setup>
import { computed } from 'vue'
import Giscus from '@giscus/vue'
import { useData, useRoute } from 'vitepress'

// 配置来自项目根目录 .env（VITE_GISCUS_* 前缀，构建时静态内联）
const env = import.meta.env
const { isDark } = useData()
const route = useRoute()

// 仅诗词页面显示；ID 缺失时评论区域不渲染
const enabled = computed(
  () => !!env.VITE_GISCUS_REPO_ID && !!env.VITE_GISCUS_CATEGORY_ID && route.path.includes('/poetry')
)
</script>

<template>
  <div v-if="enabled" class="giscus-wrap">
    <Giscus
      :repo="env.VITE_GISCUS_REPO"
      :repo-id="env.VITE_GISCUS_REPO_ID"
      :category="env.VITE_GISCUS_CATEGORY"
      :category-id="env.VITE_GISCUS_CATEGORY_ID"
      mapping="pathname"
      :strict="false"
      reactions-enabled
      input-position="top"
      :theme="isDark ? 'dark' : 'light'"
      :lang="env.VITE_GISCUS_LANG || 'zh-CN'"
      loading="lazy"
    />
  </div>
</template>

<style>
.giscus-wrap {
  margin-top: 3rem;
  padding-top: 1rem;
  border-top: 1px solid var(--vp-c-divider);
}
</style>
