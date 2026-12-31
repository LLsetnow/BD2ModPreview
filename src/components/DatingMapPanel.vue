<script setup lang="ts">
import { computed, nextTick, ref, watch } from "vue"
import { Pause, Play, Volume2, VolumeX, X } from "@lucide/vue"
import { useI18n } from "vue-i18n"
import type { DatingGroup, DatingPoint, DatingTool } from "../types/dating"
import { datingMapLocation, datingMapNode, datingMapRows, datingMapTag, type DatingMapTimeline } from "../utils/datingMap"
import { datingMapVisualLabel, datingMapSharedLocation, datingMapVisualDirectionPending } from "../utils/datingMapVisualLabels"
import { DATING24_ID } from "../utils/dating24Map"
import type { PlaybackVariant } from "../utils/animationVariant"

const props = defineProps<{
  sceneId: string
  variant: PlaybackVariant
  points: readonly DatingPoint[]
  groupPoints?: readonly DatingPoint[]
  groups: readonly DatingGroup[]
  activeGroupId: number | undefined
  tools: readonly DatingTool[]
  activeTool: number
  activeKey: string
  hoveredKey: string
  visibleKeys: ReadonlySet<string>
  timeline: DatingMapTimeline | null
  paused: boolean
  voiceLanguage: "ja-JP" | "ko-KR"
  audioEnabled: boolean
}>()

const emit = defineEmits<{
  locate: [key: string]
  hover: [key: string]
  selectGroup: [id: number]
  selectTool: [id: number]
  seek: [time: number]
  pause: []
  close: []
  audio: []
  language: [language: "ja-JP" | "ko-KR"]
}>()

const { t, te, locale } = useI18n()
const tree = ref<HTMLElement>()

const rows = computed(() => datingMapRows(props.sceneId, props.points, props.variant, props.groupPoints ?? props.points))
const sharedFollowers = computed(() => {
  const seen = new Set<string>()
  return new Set(rows.value.flatMap(({ point }) => {
    const place = datingMapSharedLocation(props.sceneId, point.key)
    if (!place) return []
    if (seen.has(place)) return [point.key]
    seen.add(place)
    return []
  }))
})
const timelineTitle = computed(() => {
  const trigger = props.timeline?.trigger
  if (!trigger) return ""
  if (props.sceneId === DATING24_ID) return nameOf(trigger)
  const point = (props.groupPoints ?? props.points).find(p => p.key === trigger)
  return point ? pointName(point) : ""
})
const selected = computed(() => rows.value.find(({ point }) => point.key === props.activeKey))
const selectedHasLocation = computed(() => {
  const point = selected.value?.point
  return !point || props.visibleKeys.has(point.key) ||
    !!datingMapLocation(props.sceneId, point, props.groupPoints ?? props.points, props.variant)
})
const inTimelineWindow = computed(() => {
  const tl = props.timeline
  return !!tl && tl.time >= tl.start && tl.time <= tl.end
})
const showPlayIcon = computed(() => {
  const tl = props.timeline
  return props.paused || (!!tl && tl.time >= tl.duration - 0.01)
})

function tagOf(point: DatingPoint) {
  return datingMapTag(props.sceneId, point, props.points)
}

function nodeOf(point: DatingPoint) {
  return datingMapNode(props.sceneId, point, props.points)
}

function nameOf(node: string) {
  const [group, tag] = node.split(":")
  const key = `datingMap.points.${group}.${tag}`
  if (props.sceneId === DATING24_ID && te(key)) return t(key)
  return t("datingMap.numberedPoint", { tag })
}

function pointName(point: DatingPoint) {
  const label = datingMapVisualLabel(props.sceneId, point.key, locale.value)
  if (!label) return nameOf(nodeOf(point))
  return label
}

function showSelected() {
  const list = tree.value
  const current = list?.querySelector('[aria-current="true"]')
  if (!list || !current) return
  const bounds = list.getBoundingClientRect()
  const row = current.getBoundingClientRect()
  if (row.top < bounds.top || row.bottom > bounds.bottom) {
    list.scrollTop += row.top - bounds.top - 12
  }
}

watch(() => props.activeKey, () => void nextTick(showSelected))

function changeLanguage(event: Event) {
  const language = (event.target as HTMLSelectElement).value
  if (language === "ja-JP" || language === "ko-KR") emit("language", language)
}
</script>

<template>
  <aside class="dating-map" :aria-label="t('datingMap.title')" data-dating-map>
    <header class="map-header">
      <strong>{{ t('datingMap.title') }}</strong>
      <button type="button" :aria-label="t('common.close')" :title="t('common.close')" @click="emit('close')">
        <X :size="16" aria-hidden="true" />
      </button>
    </header>
    <div class="audio-controls">
      <button
        type="button"
        :aria-pressed="audioEnabled"
        :aria-label="t('datingMap.audio')"
        :title="t('datingMap.audio')"
        @click="emit('audio')"
      >
        <Volume2 v-if="audioEnabled" :size="16" aria-hidden="true" />
        <VolumeX v-else :size="16" aria-hidden="true" />
      </button>
      <select :value="voiceLanguage" :aria-label="t('datingMap.voiceLanguage')" @change="changeLanguage">
        <option value="ja-JP">{{ t('standingInteraction.japanese') }}</option>
        <option value="ko-KR">{{ t('standingInteraction.korean') }}</option>
      </select>
    </div>
    <div v-if="groups.length" class="map-stages" role="group" :aria-label="t('preview.datingStageLabel')">
      <button
        v-for="(item, index) in groups"
        :key="item.id"
        type="button"
        :aria-current="activeGroupId === item.id ? 'step' : undefined"
        :title="t('preview.datingStage', { number: index + 1 })"
        @click="emit('selectGroup', item.id)"
      >
        {{ String(index + 1).padStart(2, '0') }}
      </button>
    </div>
    <div v-if="tools.length > 1" class="map-tools" role="group" :aria-label="t('preview.datingToolLabel')">
      <button
        v-for="item in tools"
        :key="item.id"
        type="button"
        :aria-pressed="activeTool === item.id"
        @click="emit('selectTool', item.id)"
      >
        {{ item.id === 0 ? t('preview.noTool') : t('preview.datingTool', { id: item.id }) }}
      </button>
    </div>
    <div v-if="timeline" class="map-timeline" data-dating-map-timeline>
      <div class="map-timeline-heading">
        <strong>{{ timelineTitle }}</strong>
        <span :class="{ 'in-window': inTimelineWindow }">
          {{ timeline.time.toFixed(2) }} / {{ timeline.duration.toFixed(2) }} s
        </span>
      </div>
      <div class="map-track">
        <button
          type="button"
          :aria-label="t(showPlayIcon ? 'preview.play' : 'preview.pause')"
          @click="emit('pause')"
        >
          <Play v-if="showPlayIcon" :size="15" aria-hidden="true" />
          <Pause v-else :size="15" aria-hidden="true" />
        </button>
        <div class="map-track-window">
          <div class="map-track-base" aria-hidden="true">
            <span
              :style="{
                left: `${(timeline.start / (timeline.duration || 1)) * 100}%`,
                width: `${((timeline.end - timeline.start) / (timeline.duration || 1)) * 100}%`,
              }"
            />
          </div>
          <input
            type="range"
            min="0"
            :max="timeline.duration"
            step="0.01"
            :value="timeline.time"
            :aria-label="t('datingMap.timeline')"
            @input="emit('seek', Number(($event.target as HTMLInputElement).value))"
          />
        </div>
      </div>
      <small>{{ t('datingMap.window', { start: timeline.start.toFixed(2), end: timeline.end.toFixed(2) }) }}</small>
    </div>
    <p v-if="!selectedHasLocation" class="map-hint">{{ t('datingMap.notVisibleHint') }}</p>
    <p v-else-if="selected?.kind === 'hold'" class="map-hint">{{ t('datingMap.holdHint') }}</p>
    <p v-else-if="selected?.kind === 'drag'" class="map-hint">{{ t('datingMap.dragHint') }}</p>
    <p v-else-if="!selected" class="map-hint">{{ t('datingMap.locateHint') }}</p>
    <div ref="tree" class="map-tree">
      <button
        v-for="{ point, depth, kind } in rows"
        :key="point.key"
        type="button"
        :aria-current="activeKey === point.key ? 'true' : undefined"
        :data-map-node="nodeOf(point)"
        :data-shared-location="datingMapSharedLocation(props.sceneId, point.key) ?? undefined"
        :aria-label="sharedFollowers.has(point.key) ? t('datingMap.sameLocationAria', { name: pointName(point), tag: tagOf(point) }) : undefined"
        :class="{
          visible: visibleKeys.has(point.key),
          linked: hoveredKey === point.key,
          transition: kind === 'transition',
        }"
        :style="{ '--depth': depth }"
        @click="emit('locate', point.key)"
        @pointerenter="emit('hover', point.key)"
        @pointerleave="emit('hover', '')"
      >
        <span class="map-point-number">{{ tagOf(point) }}</span>
        <span class="map-name" :title="sharedFollowers.has(point.key) ? pointName(point) : datingMapVisualDirectionPending(props.sceneId, point.key) ? t('datingMap.directionPendingHint') : undefined">
          {{ sharedFollowers.has(point.key) ? t('datingMap.sameLocation') : pointName(point) }}
        </span>
        <small>{{
          kind === 'repeat'
            ? t('datingMap.repeat', { count: point.clickMax })
            : t('datingMap.kinds.' + kind)
        }}</small>
      </button>
    </div>
  </aside>
</template>

<style scoped>
.dating-map {
  display: flex;
  flex-direction: column;
  min-height: 0;
  width: clamp(200px, 34%, 315px);
  max-width: 44%;
  flex: none;
  overflow: hidden;
  border-left: 1px solid var(--border-default);
  background: var(--surface-panel);
  color: var(--text-primary);
  font-size: 12px;
}

.map-header,
.audio-controls,
.map-stages,
.map-tools,
.map-timeline {
  padding: 6px 10px;
  border-bottom: 1px solid var(--border-default);
}

.map-header,
.audio-controls,
.map-stages,
.map-tools,
.map-timeline-heading,
.map-track {
  display: flex;
  align-items: center;
  gap: 6px;
}

.map-header,
.map-timeline-heading {
  justify-content: space-between;
}

button,
select {
  font: inherit;
  color: inherit;
}

.map-header button,
.audio-controls button,
.map-track button {
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 5px;
  background: transparent;
  color: inherit;
  padding: 4px;
  cursor: pointer;
}

.audio-controls button[aria-pressed="true"] {
  color: var(--accent);
}

.audio-controls select {
  flex: 1;
  min-width: 0;
  background: var(--surface-input);
  border: 1px solid var(--border-default);
  border-radius: 5px;
  padding: 3px 6px;
}

button:focus-visible,
select:focus-visible,
input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -1px;
}

.map-header button:hover,
.audio-controls button:hover,
.map-track button:hover {
  background: var(--state-hover);
}

.map-stages {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(30px, 1fr));
  gap: 4px;
}

.map-stages button,
.map-tools button {
  border: 1px solid var(--border-default);
  border-radius: 5px;
  background: var(--surface-card);
  color: var(--text-secondary);
  padding: 3px 6px;
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
  text-align: center;
}

.map-tools button {
  flex: 1;
}

.map-stages button:hover,
.map-tools button:hover {
  background: var(--state-hover);
  color: var(--text-primary);
}

.map-stages button[aria-current="step"],
.map-tools button[aria-pressed="true"] {
  background: var(--state-selected);
  border-color: var(--accent);
  color: var(--accent);
  font-weight: 600;
}

.map-hint {
  margin: 0;
  padding: 6px 10px;
  color: var(--text-secondary);
  border-bottom: 1px solid var(--border-default);
}

.map-tree {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: 5px 5px 8px;
}

.map-tree button {
  width: 100%;
  border: 1px solid transparent;
  color: inherit;
  border-radius: 6px;
  text-align: left;
  background: transparent;
  min-height: 31px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 6px 5px calc(6px + var(--depth) * 11px);
  cursor: pointer;
}

.map-tree button:hover,
.map-tree button.linked {
  background: var(--state-hover);
}

.map-tree button[aria-current="true"] {
  background: var(--state-selected);
  border-color: var(--accent);
}

.map-point-number {
  color: var(--text-muted);
  flex: none;
  min-width: 20px;
  text-align: center;
  border: 1px solid var(--border-default);
  border-radius: 4px;
  font-variant-numeric: tabular-nums;
}

.map-tree button.visible .map-point-number,
.map-tree button[aria-current="true"] .map-point-number {
  color: var(--accent);
  border-color: var(--accent);
}

.map-tree button.transition small {
  color: var(--accent);
}

.map-name {
  flex: 1;
  min-width: 0;
  line-height: 1.3;
}

small {
  color: var(--text-secondary);
  font-size: 10px;
  white-space: nowrap;
}

.map-timeline {
  padding-bottom: 7px;
  background: var(--surface-card);
}

.map-timeline-heading {
  font-size: 11px;
}

.map-timeline-heading strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.map-timeline-heading span {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}

.map-timeline-heading span.in-window {
  color: var(--accent);
  font-weight: 600;
}

.map-track-window {
  position: relative;
  display: grid;
  align-items: center;
  min-width: 0;
  flex: 1;
}

.map-track-base {
  height: 4px;
  position: absolute;
  inset: calc(50% - 2px) 0 auto;
  background: var(--border-strong);
  border-radius: 4px;
  pointer-events: none;
}

.map-track-base span {
  height: 100%;
  position: absolute;
  display: block;
  border-radius: 4px;
  background: var(--accent);
}

.map-track input {
  position: relative;
  appearance: none;
  width: 100%;
  background: transparent;
  margin: 0;
  height: 20px;
  cursor: ew-resize;
}

.map-track input::-webkit-slider-thumb {
  appearance: none;
  width: 13px;
  height: 13px;
  border: 2px solid var(--surface-panel);
  border-radius: 50%;
  background: var(--accent);
}

.map-track input::-moz-range-thumb {
  width: 11px;
  height: 11px;
  border: 2px solid var(--surface-panel);
  border-radius: 50%;
  background: var(--accent);
}
</style>
