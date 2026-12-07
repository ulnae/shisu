<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useData, useRoute } from 'vitepress'

// giscus 配置来自 config.mts 的 themeConfig.giscus
const { theme, isDark } = useData()
const route = useRoute()

const cfg = computed(() => theme.value.giscus || {})
// 仅诗词页面显示；repoId / categoryId 填好后才会渲染
const enabled = computed(
  () => !!cfg.value.repoId && !!cfg.value.categoryId && route.path.includes('/poetry')
)

const container = ref(null)

function mount() {
  if (!container.value) return
  container.value.innerHTML = ''
  const s = document.createElement('script')
  s.src = 'https://giscus.app/client.js'
  s.async = true
  s.crossOrigin = 'anonymous'
  s.setAttribute('data-repo', cfg.value.repo)
  s.setAttribute('data-repo-id', cfg.value.repoId)
  s.setAttribute('data-category', cfg.value.category)
  s.setAttribute('data-category-id', cfg.value.categoryId)
  s.setAttribute('data-mapping', cfg.value.mapping || 'pathname')
  s.setAttribute('data-strict', cfg.value.strict || '0')
  s.setAttribute('data-reactions-enabled', cfg.value.reactions ?? '1')
  s.setAttribute('data-emit-metadata', '0')
  s.setAttribute('data-input-position', cfg.value.inputPosition || 'top')
  // 跟随站点明暗主题
  s.setAttribute('data-theme', isDark.value ? 'dark' : 'light')
  s.setAttribute('data-lang', cfg.value.lang || 'zh-CN')
  s.setAttribute('data-loading', 'lazy')
  container.value.appendChild(s)
}

// 切换页面 / 明暗主题时重新挂载（保证主题配色同步）
watch(
  [enabled, () => route.path, isDark],
  ([on]) => {
    if (on) nextTick(mount)
    else if (container.value) container.value.innerHTML = ''
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  if (container.value) container.value.innerHTML = ''
})
</script>

<template>
  <div v-if="enabled" ref="container" class="giscus-wrap" />
</template>

<style>
.giscus-wrap {
  margin-top: 3rem;
  padding-top: 1rem;
  border-top: 1px solid var(--vp-c-divider);
}
</style>
