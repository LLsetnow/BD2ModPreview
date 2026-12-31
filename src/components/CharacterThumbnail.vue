<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { thumbnailFallback, thumbnailRetryUrl } from '../utils/thumbnailLoading'

const props = defineProps<{ src?: string; label: string; enabled: boolean }>()
const { t } = useI18n()
const state = ref<'loading' | 'ready' | 'error'>('loading')
const useFallback = ref(false)
const retryCount = ref(0)
const generation = ref(0)
const source = computed(() => {
  if (!props.src || !props.enabled) return undefined
  const url = useFallback.value ? thumbnailFallback(props.src) ?? props.src : props.src
  return thumbnailRetryUrl(url, retryCount.value)
})
watch(() => [props.src, props.enabled], () => {
  state.value = 'loading'
  useFallback.value = false
  retryCount.value = 0
  generation.value++
}, { flush: 'sync' })

function isCurrent(event: Event) {
  return (event.currentTarget as HTMLImageElement).dataset.request === String(generation.value)
}
function loaded(event: Event) {
  if (isCurrent(event)) state.value = 'ready'
}
function failed(event: Event) {
  if (!isCurrent(event)) return
  if (!useFallback.value && props.src && thumbnailFallback(props.src)) {
    useFallback.value = true
    generation.value++
  } else {
    state.value = 'error'
  }
}
function retry() {
  state.value = 'loading'
  useFallback.value = false
  retryCount.value++
  generation.value++
}
</script>

<template>
  <div class="thumbnail-frame" :data-thumbnail-state="!src ? 'missing' : state">
    <img v-if="source" :key="generation" :data-request="generation" :src="source" :alt="label"
      loading="lazy" decoding="async" draggable="false" class="character-image"
      :class="{ 'is-ready': state === 'ready' }" @load="loaded" @error="failed" />
    <span v-if="src && state === 'loading'" class="thumbnail-loader" aria-hidden="true" />
    <button v-if="src && state === 'error'" type="button" class="thumbnail-retry"
      :aria-label="`${t('common.retry')} ${label}`" @pointerdown.stop @pointerup.stop @click.stop="retry"
      @keydown.enter.stop @keydown.space.stop>{{ t('common.retry') }}</button>
  </div>
</template>

<style scoped>
.thumbnail-frame {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: var(--surface-panel);
}
.character-image {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  opacity: 0;
  transition: transform 300ms ease-in-out, opacity 150ms ease-out;
}
.character-image.is-ready { opacity: 1; }
.thumbnail-loader, .thumbnail-retry {
  position: absolute;
  top: 42%;
  left: 50%;
  transform: translate(-50%, -50%);
}
.thumbnail-loader {
  width: 22px;
  height: 22px;
  border: 2px solid color-mix(in srgb, var(--text-primary, #aaa) 18%, transparent);
  border-top-color: var(--accent, #aaa);
  border-radius: 50%;
  animation: thumbnail-spin .8s linear infinite;
  pointer-events: none;
}
@keyframes thumbnail-spin { to { transform: translate(-50%, -50%) rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .thumbnail-loader { animation: none; } }
.thumbnail-retry {
  z-index: 1;
  padding: 6px 12px;
  border: 1px solid var(--accent, #777);
  border-radius: 6px;
  background: var(--surface-app);
  color: var(--text-primary, white);
  cursor: pointer;
}
</style>
