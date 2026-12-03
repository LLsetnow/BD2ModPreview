<script
  setup
  lang="ts"
>
import {
  RotateCcw,
  Bug,
  CircleQuestionMark,
  ScrollText,
  Sparkles,
  X,
  SlidersHorizontal,
  Volume2,
  Heart,
  Image as ImageIcon,
} from "@lucide/vue"
import { Dialog, DialogPanel, DialogTitle, Menu, MenuButton, MenuItems, MenuItem, TransitionRoot, TransitionChild } from '@headlessui/vue'
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { openUrl } from '@tauri-apps/plugin-opener'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { getVersion } from "@tauri-apps/api/app"

import { useUIStore } from '../../stores/ui'
import { useGameBackgroundStore } from '../../stores/gameBackgrounds'
import { usePreviewerStore } from '../../stores/previewer'
import { useLogger } from '../../composables/useLogger'
import type { PlaybackVariant } from '../../utils/animationVariant'
import { isDesktopApp } from '../../utils/platform'

type SettingsTab = 'general' | 'audio' | 'dating' | 'backgrounds'

const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{ close: [] }>()
const uiStore = useUIStore()
const previewerStore = usePreviewerStore()
const gameBackgrounds = useGameBackgroundStore()
const { availableLocales, t } = useI18n()
const { logMessage } = useLogger()

const appVersion = ref('0.0.0')
const activeTab = ref<SettingsTab>('general')
const alwaysOnTop = ref(false)

const languages: Record<string, string> = {
  en_US: 'English', zh_CN: '简体中文', ja_JP: '日本語', ko_KR: '한국어',
}

const variantOptions: { value: PlaybackVariant; code: string; badge: string }[] = [
  { value: 'v1', code: 'V1', badge: '18-' },
  { value: 'v2', code: 'V2', badge: '18+' },
  { value: 'v3', code: 'V3', badge: '19+' },
]

const tabs: { id: SettingsTab; icon: typeof SlidersHorizontal; labelKey: string }[] = [
  { id: 'general', icon: SlidersHorizontal, labelKey: 'settingsTabs.general' },
  { id: 'audio', icon: Volume2, labelKey: 'settingsTabs.audio' },
  { id: 'dating', icon: Heart, labelKey: 'settingsTabs.dating' },
  { id: 'backgrounds', icon: ImageIcon, labelKey: 'settingsTabs.backgrounds' },
]

async function changeAlwaysOnTop(event: Event) {
  const checked = (event.target as HTMLInputElement).checked
  try {
    await getCurrentWindow().setAlwaysOnTop(checked)
    alwaysOnTop.value = checked
  } catch (error) {
    (event.target as HTMLInputElement).checked = alwaysOnTop.value
    logMessage(`Failed to set always on top: ${error}`, 'error')
  }
}

function openLogs() {
  emit('close')
  uiStore.openLogs()
}

async function openIssues() {
  try {
    if (isDesktopApp) await openUrl('https://github.com/bruhnn/BD2ModManager/issues')
    else window.open('https://github.com/bruhnn/BD2ModManager/issues', '_blank', 'noopener,noreferrer')
  } catch (error) {
    logMessage(`Failed to open GitHub issues: ${error}`, 'error')
  }
}

onMounted(async () => {
  appVersion.value = isDesktopApp ? await getVersion() : 'Online'
})

watch(() => props.show, async (show) => {
  if (show) {
    if (isDesktopApp) alwaysOnTop.value = await getCurrentWindow().isAlwaysOnTop()
  }
})
</script>

<template>
  <TransitionRoot :show="show" as="template">
    <Dialog class="settings-modal" @close="$emit('close')">
      <TransitionChild as="template" enter="dialog-enter" enter-from="dialog-hidden" enter-to="dialog-visible"
        leave="dialog-leave" leave-from="dialog-visible" leave-to="dialog-hidden">
        <div class="settings-backdrop" />
      </TransitionChild>

      <div class="settings-container">
        <TransitionChild as="template" enter="dialog-enter" enter-from="panel-hidden" enter-to="panel-visible"
          leave="dialog-leave" leave-from="panel-visible" leave-to="panel-hidden">

          <DialogPanel class="settings-panel">
            <header class="settings-header">
              <DialogTitle>{{ t('preview.settings') }}</DialogTitle>
              <button type="button" class="close-button" :aria-label="t('preview.closeSettings')"
                @click="$emit('close')">
                <X :size="16" />
              </button>
            </header>

            <div class="settings-body">
              <nav class="settings-sidebar" :aria-label="t('preview.settings')">
                <button
                  v-for="tab in tabs"
                  :key="tab.id"
                  type="button"
                  class="nav-item"
                  :class="{ active: activeTab === tab.id }"
                  @click="activeTab = tab.id"
                >
                  <component :is="tab.icon" :size="16" />
                  <span>{{ t(tab.labelKey) }}</span>
                </button>
              </nav>

              <div class="settings-content">
                <!-- General & Playback Version -->
                <template v-if="activeTab === 'general'">
                  <section class="settings-card">
                    <div class="card-header">
                      <h3>{{ t('playbackVariantSettings.title') }}</h3>
                    </div>
                    <div class="variant-block">
                      <div class="variant-grid" role="radiogroup" :aria-label="t('playbackVariantSettings.label')">
                        <button
                          v-for="option in variantOptions"
                          :key="option.value"
                          type="button"
                          role="radio"
                          class="variant-option"
                          :class="{ active: uiStore.playbackVariant === option.value }"
                          :aria-checked="uiStore.playbackVariant === option.value"
                          @click="uiStore.playbackVariant = option.value"
                        >
                          <span class="variant-code">{{ option.code }}</span>
                          <span class="variant-badge">{{ option.badge }}</span>
                        </button>
                      </div>
                      <p class="card-note">{{ t('playbackVariantSettings.help') }}</p>
                    </div>
                  </section>

                  <section class="settings-card">
                    <div class="card-header">
                      <h3>{{ t('preview.application') }}</h3>
                    </div>
                    <div class="card-rows">
                      <label class="setting-row">
                        <span class="row-label">
                          <span class="row-title">{{ t('preview.theme') }}</span>
                        </span>
                        <select v-model="uiStore.theme" class="compact-select">
                          <option v-for="theme in ['dark-1', 'dark-2', 'dark-3', 'dark-4', 'light-1', 'light-2']"
                            :key="theme" :value="theme">
                            {{ t(theme.startsWith('dark') ? 'preview.darkTheme' : 'preview.lightTheme', {
                              number: theme.split('-')[1]
                            }) }}
                          </option>
                        </select>
                      </label>

                      <label class="setting-row">
                        <span class="row-label">
                          <span class="row-title">{{ t('controls.appSettings.language') }}</span>
                        </span>
                        <select v-model="uiStore.language" class="compact-select">
                          <option v-for="lang in availableLocales" :key="lang" :value="lang">
                            {{ languages[lang] || lang }}
                          </option>
                        </select>
                      </label>

                      <label v-if="isDesktopApp" class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('controls.appSettings.alwaysOnTop') }}</span>
                          <small>{{ t('preview.onTopHelp') }}</small>
                        </span>
                        <span class="toggle-switch">
                          <input type="checkbox" :checked="alwaysOnTop" @change="changeAlwaysOnTop" />
                          <span class="toggle-track" />
                        </span>
                      </label>
                    </div>
                  </section>

                  <section class="settings-card">
                    <div class="card-header">
                      <h3>{{ t('preview.rendering') }}</h3>
                    </div>
                    <div class="card-rows">
                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('controls.render.premultipliedAlpha') }}</span>
                          <small>{{ t('preview.alphaHelp') }}</small>
                        </span>
                        <span class="toggle-switch">
                          <input v-model="previewerStore.premultipliedAlpha"
                            @update:model-value="previewerStore.setPremultipliedAlpha" type="checkbox" />
                          <span class="toggle-track" />
                        </span>
                      </label>

                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('minigameAudio') }}</span>
                        </span>
                        <span class="toggle-switch">
                          <input v-model="uiStore.minigameAudio" type="checkbox" />
                          <span class="toggle-track" />
                        </span>
                      </label>
                    </div>
                  </section>
                </template>

                <!-- Voice & Audio -->
                <template v-else-if="activeTab === 'audio'">
                  <section class="settings-card">
                    <div class="card-header">
                      <h3>{{ t('standingInteraction.title') }}</h3>
                    </div>
                    <div class="card-rows">
                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('standingInteraction.enabled') }}</span>
                          <small>{{ t('standingInteraction.hint') }}</small>
                        </span>
                        <span class="toggle-switch">
                          <input v-model="uiStore.standingInteractions" type="checkbox" />
                          <span class="toggle-track" />
                        </span>
                      </label>

                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('standingInteraction.audio') }}</span>
                        </span>
                        <span class="toggle-switch">
                          <input v-model="uiStore.standingAudio" type="checkbox" />
                          <span class="toggle-track" />
                        </span>
                      </label>

                      <div class="setting-row">
                        <span class="row-label">
                          <span class="row-title">{{ t('standingInteraction.voiceLanguage') }}</span>
                        </span>
                        <div class="segmented-control" role="radiogroup" :aria-label="t('standingInteraction.voiceLanguage')">
                          <button
                            type="button"
                            role="radio"
                            :class="{ active: uiStore.standingVoiceLanguage === 'ja-JP' }"
                            :aria-checked="uiStore.standingVoiceLanguage === 'ja-JP'"
                            @click="uiStore.standingVoiceLanguage = 'ja-JP'"
                          >
                            {{ t('standingInteraction.japanese') }}
                          </button>
                          <button
                            type="button"
                            role="radio"
                            :class="{ active: uiStore.standingVoiceLanguage === 'ko-KR' }"
                            :aria-checked="uiStore.standingVoiceLanguage === 'ko-KR'"
                            @click="uiStore.standingVoiceLanguage = 'ko-KR'"
                          >
                            {{ t('standingInteraction.korean') }}
                          </button>
                        </div>
                      </div>

                      <label class="setting-row">
                        <span class="row-label">
                          <span class="row-title">{{ t('standingInteraction.volume') }}</span>
                        </span>
                        <span class="slider-control">
                          <input v-model.number="uiStore.standingVoiceVolume" type="range" min="0" max="100" step="5"
                            :style="{ '--slider-progress': uiStore.standingVoiceVolume + '%' }" />
                          <output>{{ uiStore.standingVoiceVolume }}%</output>
                        </span>
                      </label>
                    </div>
                  </section>

                  <section class="settings-card">
                    <div class="card-header">
                      <h3>{{ t('skillCutsceneAudio.title') }}</h3>
                    </div>
                    <p class="card-banner">{{ t('skillCutsceneAudio.sharedLanguage') }}</p>
                    <div class="card-rows">
                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('skillCutsceneAudio.voice') }}</span>
                        </span>
                        <span class="toggle-switch">
                          <input v-model="uiStore.skillVoiceAudio" type="checkbox" />
                          <span class="toggle-track" />
                        </span>
                      </label>

                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('skillCutsceneAudio.sfx') }}</span>
                        </span>
                        <span class="toggle-switch">
                          <input v-model="uiStore.skillSfxAudio" type="checkbox" />
                          <span class="toggle-track" />
                        </span>
                      </label>

                      <label class="setting-row">
                        <span class="row-label">
                          <span class="row-title">{{ t('skillCutsceneAudio.sfxVolume') }}</span>
                        </span>
                        <span class="slider-control">
                          <input v-model.number="uiStore.skillSfxVolume" type="range" min="0" max="100" step="5"
                            :style="{ '--slider-progress': uiStore.skillSfxVolume + '%' }" />
                          <output>{{ uiStore.skillSfxVolume }}%</output>
                        </span>
                      </label>
                    </div>
                  </section>
                </template>

                <!-- Dating Interactions -->
                <template v-else-if="activeTab === 'dating'">
                  <section class="settings-card">
                    <div class="card-header">
                      <h3>{{ t('preview.datingInteractions') }}</h3>
                      <button type="button" class="header-reset"
                        @click="uiStore.datingPointStyle = { clickColor: '#ffffff', dragColor: '#ffffff', size: 100 }">
                        <RotateCcw :size="13" />
                        <span>{{ t('datingPointSettings.reset') }}</span>
                      </button>
                    </div>
                    <div class="card-rows">
                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('datingAudio') }}</span>
                        </span>
                        <span class="toggle-switch">
                          <input v-model="uiStore.datingAudio" type="checkbox" />
                          <span class="toggle-track" />
                        </span>
                      </label>

                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('datingPointSettings.click') }}</span>
                          <small>{{ t('datingPointSettings.colorHelp') }}</small>
                        </span>
                        <span class="color-pill">
                          <span class="color-swatch" :style="{ background: uiStore.datingPointStyle.clickColor }">
                            <input v-model="uiStore.datingPointStyle.clickColor" type="color" />
                          </span>
                          <code>{{ uiStore.datingPointStyle.clickColor.toUpperCase() }}</code>
                        </span>
                      </label>

                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('datingPointSettings.drag') }}</span>
                          <small>{{ t('datingPointSettings.colorHelp') }}</small>
                        </span>
                        <span class="color-pill">
                          <span class="color-swatch" :style="{ background: uiStore.datingPointStyle.dragColor }">
                            <input v-model="uiStore.datingPointStyle.dragColor" type="color" />
                          </span>
                          <code>{{ uiStore.datingPointStyle.dragColor.toUpperCase() }}</code>
                        </span>
                      </label>

                      <label class="setting-row">
                        <span class="row-label">
                          <span class="row-title">{{ t('datingPointSettings.size') }}</span>
                          <small>{{ t('datingPointSettings.sizeHelp') }}</small>
                        </span>
                        <span class="slider-control">
                          <input v-model.number="uiStore.datingPointStyle.size" type="range" min="50" max="200" step="5"
                            :style="{ '--slider-progress': `${(uiStore.datingPointStyle.size - 50) / 150 * 100}%` }" />
                          <output>{{ uiStore.datingPointStyle.size }}%</output>
                        </span>
                      </label>
                    </div>
                  </section>
                </template>

                <!-- Preview Backgrounds -->
                <template v-else-if="activeTab === 'backgrounds'">
                  <section class="settings-card">
                    <div class="card-header">
                      <h3>{{ t('gameBackgroundSettings.title') }}</h3>
                    </div>
                    <div class="card-rows">
                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('gameBackgroundSettings.illustrationShow') }}</span>
                          <small>{{ t('gameBackgroundSettings.illustrationShowHelp') }}</small>
                        </span>
                        <span class="toggle-switch">
                          <input v-model="gameBackgrounds.showIllustrationByDefault" type="checkbox" />
                          <span class="toggle-track" />
                        </span>
                      </label>

                      <label class="setting-row interactive">
                        <span class="row-label">
                          <span class="row-title">{{ t('gameBackgroundSettings.show') }}</span>
                          <small>{{ t('gameBackgroundSettings.showHelp') }}</small>
                        </span>
                        <span class="toggle-switch">
                          <input v-model="gameBackgrounds.showByDefault" type="checkbox" />
                          <span class="toggle-track" />
                        </span>
                      </label>

                      <div class="setting-row">
                        <span class="row-label">
                          <span class="row-title">{{ t('gameBackgroundSettings.mode') }}</span>
                        </span>
                        <div class="segmented-control" role="radiogroup" :aria-label="t('gameBackgroundSettings.mode')">
                          <button
                            type="button"
                            role="radio"
                            :class="{ active: gameBackgrounds.mode === 'ask' }"
                            :aria-checked="gameBackgrounds.mode === 'ask'"
                            @click="gameBackgrounds.mode = 'ask'"
                          >
                            {{ t('gameBackgroundSettings.ask') }}
                          </button>
                          <button
                            type="button"
                            role="radio"
                            :class="{ active: gameBackgrounds.mode === 'always' }"
                            :aria-checked="gameBackgrounds.mode === 'always'"
                            @click="gameBackgrounds.mode = 'always'"
                          >
                            {{ t('gameBackgroundSettings.always') }}
                          </button>
                        </div>
                      </div>
                    </div>
                  </section>
                </template>
              </div>
            </div>

            <footer class="settings-footer">
              <span class="app-version">v{{ appVersion }}</span>
              <div class="footer-actions">
                <button type="button" @click="openLogs">
                  <ScrollText :size="15" />
                  <span>{{ t('controls.actions.openLogs') }}</span>
                </button>
                <Menu as="div" class="help-menu">
                  <MenuButton>
                    <CircleQuestionMark :size="15" />
                    <span>{{ t('preview.help') }}</span>
                  </MenuButton>
                  <MenuItems class="help-items">
                    <MenuItem v-slot="{ active }">
                      <button :class="{ active }" @click="openIssues">
                        <Sparkles :size="15" />
                        <span>{{ t('controls.links.suggestFeature') }}</span>
                      </button>
                    </MenuItem>
                    <MenuItem v-slot="{ active }">
                      <button :class="{ active }" @click="openIssues">
                        <Bug :size="15" />
                        <span>{{ t('controls.links.reportIssue') }}</span>
                      </button>
                    </MenuItem>
                  </MenuItems>
                </Menu>
              </div>
            </footer>
          </DialogPanel>
        </TransitionChild>
      </div>
    </Dialog>
  </TransitionRoot>
</template>

<style scoped>
:global(.settings-modal) {
  position: relative;
  z-index: 10000;
  color: var(--text-primary);
  font-size: 13.5px;
}

.settings-backdrop {
  position: fixed;
  inset: 0;
  background: rgb(0 0 0 / 0.6);
  backdrop-filter: blur(4px);
}

.settings-container {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  overflow: hidden;
}

.settings-panel {
  display: flex;
  flex-direction: column;
  width: 740px;
  max-width: 100%;
  height: min(82vh, 580px);
  max-height: calc(100vh - 40px);
  overflow: hidden;
  background: var(--surface-app);
  border: 1px solid var(--border-default);
  border-radius: 12px;
  box-shadow: 0 20px 50px rgb(0 0 0 / 0.45);
}

.settings-header {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  background: var(--surface-panel);
  border-bottom: 1px solid var(--border-default);
}

.settings-header h2 {
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.01em;
  margin: 0;
}

.close-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.close-button:hover {
  background: var(--state-hover);
  color: var(--text-primary);
}

.settings-body {
  flex: 1;
  min-height: 0;
  display: grid;
  grid-template-columns: 176px minmax(0, 1fr);
  grid-template-rows: minmax(0, 1fr);
}

.settings-sidebar {
  min-height: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 12px 10px;
  background: var(--surface-panel);
  border-right: 1px solid var(--border-default);
  overflow-y: auto;
}

.nav-item {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-shrink: 0;
  width: 100%;
  padding: 9px 11px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 13px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.nav-item:hover {
  background: var(--state-hover);
  color: var(--text-primary);
}

.nav-item.active {
  background: var(--state-selected);
  color: var(--accent);
}

.nav-item svg {
  flex-shrink: 0;
}

.settings-content {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 16px 20px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.settings-card {
  flex-shrink: 0;
  background: var(--surface-panel);
  border: 1px solid var(--border-default);
  border-radius: 10px;
  overflow: hidden;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 11px 16px;
  border-bottom: 1px solid var(--border-default);
}

.card-header h3 {
  margin: 0;
  font-size: 12.5px;
  font-weight: 600;
  color: var(--text-secondary);
  letter-spacing: 0.03em;
  text-transform: uppercase;
}

.header-reset {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 4px 8px;
  border: 1px solid var(--border-default);
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease, border-color 140ms ease;
}

.header-reset:hover {
  background: var(--state-hover);
  border-color: var(--border-strong);
  color: var(--text-primary);
}

.card-banner {
  margin: 0;
  padding: 9px 16px;
  font-size: 12px;
  line-height: 1.45;
  color: var(--text-secondary);
  background: var(--surface-app);
  border-bottom: 1px solid var(--border-default);
}

.variant-block {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.variant-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}

.variant-option {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 12px 10px;
  border: 1px solid var(--border-default);
  border-radius: 9px;
  background: var(--surface-input);
  color: var(--text-primary);
  font: inherit;
  cursor: pointer;
  transition: border-color 150ms ease, background-color 150ms ease, transform 120ms ease;
}

.variant-option:hover {
  border-color: var(--border-strong);
  background: var(--state-hover);
}

.variant-option.active {
  border-color: var(--accent);
  background: var(--state-selected);
  box-shadow: inset 0 0 0 1px var(--accent);
}

.variant-code {
  font-size: 15px;
  font-weight: 600;
  line-height: 1.1;
}

.variant-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 600;
  background: var(--surface-panel);
  color: var(--text-secondary);
  border: 1px solid var(--border-default);
}

.variant-option.active .variant-code {
  color: var(--accent);
}

.variant-option.active .variant-badge {
  background: var(--accent);
  border-color: var(--accent);
  color: var(--text-on-accent);
}

.card-note {
  margin: 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-secondary);
}

.card-rows {
  display: flex;
  flex-direction: column;
}

.setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 16px;
}

.setting-row + .setting-row {
  border-top: 1px solid var(--border-default);
}

.setting-row.interactive {
  cursor: pointer;
  transition: background-color 120ms ease;
}

.setting-row.interactive:hover {
  background: var(--state-hover);
}

.row-label {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.row-title {
  font-size: 13.5px;
  font-weight: 500;
  color: var(--text-primary);
  line-height: 1.35;
}

.row-label small {
  font-size: 12px;
  line-height: 1.45;
  color: var(--text-secondary);
}

.compact-select {
  min-width: 148px;
  max-width: 190px;
  height: 32px;
  padding: 0 10px;
  border: 1px solid var(--border-default);
  border-radius: 7px;
  background: var(--surface-input);
  color: var(--text-primary);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: border-color 140ms ease;
}

.compact-select:hover,
.compact-select:focus-visible {
  border-color: var(--accent);
  outline: none;
}

/* Modern toggle switch */
.toggle-switch {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  width: 38px;
  height: 22px;
}

.toggle-switch input {
  position: absolute;
  inset: 0;
  opacity: 0;
  margin: 0;
  cursor: pointer;
}

.toggle-track {
  width: 100%;
  height: 100%;
  border-radius: 999px;
  background: var(--border-strong);
  transition: background-color 160ms ease;
  position: relative;
}

.toggle-track::after {
  content: '';
  position: absolute;
  top: 3px;
  left: 3px;
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: var(--text-on-accent);
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
  transition: transform 160ms ease;
}

.toggle-switch input:checked + .toggle-track {
  background: var(--accent);
}

.toggle-switch input:checked + .toggle-track::after {
  transform: translateX(16px);
}

.toggle-switch input:focus-visible + .toggle-track {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

/* Segmented control */
.segmented-control {
  display: inline-flex;
  flex-shrink: 0;
  padding: 3px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: var(--surface-input);
  gap: 2px;
}

.segmented-control button {
  padding: 5px 12px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.segmented-control button:hover {
  color: var(--text-primary);
}

.segmented-control button.active {
  background: var(--accent);
  color: var(--text-on-accent);
}

/* Slider control */
.slider-control {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 180px;
  flex-shrink: 0;
}

.slider-control input {
  flex: 1;
  width: 0;
  min-width: 0;
  height: 18px;
  margin: 0;
  appearance: none;
  background: transparent;
  cursor: pointer;
}

.slider-control input::-webkit-slider-runnable-track {
  height: 5px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--accent) var(--slider-progress),
    var(--border-strong) var(--slider-progress)
  );
}

.slider-control input::-moz-range-track {
  height: 5px;
  border-radius: 999px;
  background: linear-gradient(
    to right,
    var(--accent) var(--slider-progress),
    var(--border-strong) var(--slider-progress)
  );
}

.slider-control input::-webkit-slider-thumb {
  appearance: none;
  width: 15px;
  height: 15px;
  margin-top: -5px;
  border: 2px solid var(--surface-panel);
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 1px 4px rgb(0 0 0 / 0.35);
}

.slider-control input::-moz-range-thumb {
  width: 15px;
  height: 15px;
  border: 2px solid var(--surface-panel);
  border-radius: 50%;
  background: var(--accent);
  box-shadow: 0 1px 4px rgb(0 0 0 / 0.35);
}

.slider-control output {
  min-width: 40px;
  text-align: right;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: var(--text-secondary);
}

/* Color picker pill */
.color-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 4px 10px 4px 5px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: var(--surface-input);
  flex-shrink: 0;
}

.color-swatch {
  position: relative;
  width: 22px;
  height: 22px;
  border-radius: 5px;
  border: 1px solid rgb(255 255 255 / 0.2);
  overflow: hidden;
}

.color-swatch input[type="color"] {
  position: absolute;
  inset: -4px;
  width: calc(100% + 8px);
  height: calc(100% + 8px);
  opacity: 0;
  cursor: pointer;
}

.color-pill code {
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  color: var(--text-secondary);
}

.settings-footer {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 16px;
  background: var(--surface-panel);
  border-top: 1px solid var(--border-default);
}

.app-version {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--surface-input);
  border: 1px solid var(--border-default);
  font-size: 11.5px;
  color: var(--text-secondary);
  font-variant-numeric: tabular-nums;
}

.footer-actions {
  margin-left: auto;
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.settings-footer button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 30px;
  padding: 0 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-secondary);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  transition: background-color 140ms ease, color 140ms ease;
}

.settings-footer button:hover,
.settings-footer button.active {
  background: var(--state-hover);
  color: var(--text-primary);
}

.settings-footer svg {
  flex-shrink: 0;
}

.help-menu {
  position: relative;
  flex-shrink: 0;
}

.help-items {
  position: absolute;
  bottom: calc(100% + 6px);
  right: 0;
  width: max-content;
  min-width: 190px;
  max-width: calc(100vw - 64px);
  padding: 4px;
  border: 1px solid var(--border-default);
  border-radius: 8px;
  background: var(--surface-popover);
  box-shadow: 0 8px 24px rgb(0 0 0 / 0.35);
  z-index: 1;
}

.help-items button {
  width: 100%;
  min-height: 32px;
  height: auto;
  padding: 7px 10px;
  text-align: left;
  color: var(--text-primary);
}

@media (max-width: 620px) {
  .settings-container {
    padding: 10px;
  }

  .settings-panel {
    height: min(88dvh, 620px);
    max-height: calc(100dvh - 20px);
  }

  .settings-body {
    grid-template-columns: 1fr;
    grid-template-rows: auto minmax(0, 1fr);
  }

  .settings-sidebar {
    flex-direction: row;
    border-right: 0;
    border-bottom: 1px solid var(--border-default);
    padding: 8px 10px;
    overflow-x: auto;
  }

  .nav-item {
    width: auto;
    white-space: nowrap;
    padding: 7px 10px;
  }

  .settings-content {
    padding: 12px;
  }

  .setting-row {
    flex-wrap: wrap;
    padding: 12px;
  }

  .compact-select,
  .segmented-control {
    max-width: 100%;
  }

  .slider-control {
    width: 100%;
  }

  .settings-footer {
    padding: 10px 12px;
  }
}

.dialog-enter {
  transition: opacity 220ms ease-out, transform 220ms ease-out;
}

.dialog-leave {
  transition: opacity 160ms ease-in, transform 160ms ease-in;
}

.dialog-hidden {
  opacity: 0;
}

.dialog-visible {
  opacity: 1;
}

.panel-hidden {
  opacity: 0;
  transform: scale(0.96);
}

.panel-visible {
  opacity: 1;
  transform: scale(1);
}
</style>
