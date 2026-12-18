import { useLocalStorage } from '@vueuse/core';
import { defineStore } from 'pinia'
import { ref, readonly, watch } from 'vue'

import { getVersion } from '@tauri-apps/api/app';
import { useI18n } from 'vue-i18n';
import { invoke } from '@tauri-apps/api/core';
import { isDesktopApp } from '../utils/platform'
import type { PlaybackVariant } from '../utils/animationVariant';

export const useUIStore = defineStore('ui', () => {
  const { locale } = useI18n()

  const minigameAudio = useLocalStorage('MINIGAME_AUDIO', true)
  const datingAudio = useLocalStorage('DATING_AUDIO', true)
  const standingInteractions = useLocalStorage('STANDING_INTERACTIONS', true)
  const standingAudio = useLocalStorage('STANDING_AUDIO', true)
  const standingVoiceLanguage = useLocalStorage<'ja-JP' | 'ko-KR'>('STANDING_VOICE_LANGUAGE', 'ja-JP')
  const standingVoiceVolume = useLocalStorage('STANDING_VOICE_VOLUME', 80)
  const skillVoiceAudio = useLocalStorage('SKILL_VOICE_AUDIO', true)
  const skillSfxAudio = useLocalStorage('SKILL_SFX_AUDIO', true)
  const skillSfxVolume = useLocalStorage('SKILL_SFX_VOLUME', 80)
  const datingPointStyle = useLocalStorage('DATING_POINT_STYLE', { clickColor: '#ffffff', dragColor: '#ffffff', size: 100 }, { mergeDefaults: true })
  const playbackVariant = useLocalStorage<PlaybackVariant>('PLAYBACK_VARIANT', 'v3')

  const theme = useLocalStorage('APP_THEME', 'dark-3')
  const language = useLocalStorage<string>('APP_LANGUAGE', 'en_US', { writeDefaults: false })

  async function loadLanguage() {
    if (localStorage.getItem('APP_LANGUAGE')) return
    if (!isDesktopApp) return
    try {
      const systemLocale = await invoke<string>('get_user_locale')
      const languages: Record<string, string> = { en: 'en_US', zh: 'zh_CN', ja: 'ja_JP', ko: 'ko_KR' }
      language.value = languages[systemLocale.toLowerCase().split(/[-_]/)[0]] ?? 'en_US'
    } catch (error) {
      console.error('Failed to load system language:', error)
    }
  }

  const isSettingsVisible = ref(false)
  const isLogsVisible = ref(false)
  const isHistoryVisible = ref(false)
  const isWhatsNewVisible = ref(false)
  const isBackgroundsVisible = ref(false)
  const backgroundsTarget = ref<string | null>(null)

  async function shouldShowWhatsNew() {
    const dontShowWhatsNewForVersion = localStorage.getItem('DONT_SHOW_WHATS_NEW_FOR_VERSION')
    const currentVersion = isDesktopApp ? await getVersion() : 'online'

    isWhatsNewVisible.value = !(dontShowWhatsNewForVersion && dontShowWhatsNewForVersion === currentVersion)
  }

  function openSettings() {
    isSettingsVisible.value = true
  }

  function closeSettings() {
    isSettingsVisible.value = false
  }

  function openLogs() {
    isLogsVisible.value = true
  }

  function closeLogs() {
    isLogsVisible.value = false
  }

  function openHistory() {
    isHistoryVisible.value = true
  }

  function closeHistory() {
    isHistoryVisible.value = false
  }

  function openBackgrounds(previewId: string | null = null) {
    backgroundsTarget.value = previewId
    isBackgroundsVisible.value = true
  }

  function closeBackgrounds() {
    isBackgroundsVisible.value = false
  }

  function openWhatsNew() {
    isWhatsNewVisible.value = true
  }

  async function closeWhatsNew() {
    isWhatsNewVisible.value = false;

    localStorage.setItem('DONT_SHOW_WHATS_NEW_FOR_VERSION', isDesktopApp ? await getVersion() : 'online');
  }

  watch(theme, value => { document.documentElement.dataset.theme = value; }, { immediate: true });
  watch(language, value => {
    const previousCodes: Record<string, string> = { en: 'en_US', zh: 'zh_CN', ja: 'ja_JP', ko: 'ko_KR' }
    const code = previousCodes[value] ?? value.replace('-', '_')
    if (value !== code) language.value = code
    locale.value = code
  }, { immediate: true });

  return {
    datingPointStyle,
    playbackVariant,
    datingAudio,
    standingInteractions,
    standingAudio,
    standingVoiceLanguage,
    standingVoiceVolume,
    skillVoiceAudio,
    skillSfxAudio,
    skillSfxVolume,
    minigameAudio,

    theme,
    language,
    loadLanguage,

    isSettingsVisible: readonly(isSettingsVisible),
    isLogsVisible: readonly(isLogsVisible),
    isHistoryVisible: readonly(isHistoryVisible),
    isWhatsNewVisible: readonly(isWhatsNewVisible),
    isBackgroundsVisible: readonly(isBackgroundsVisible),
    backgroundsTarget: readonly(backgroundsTarget),

    shouldShowWhatsNew,
    openWhatsNew,
    openSettings,
    closeSettings,
    openLogs,
    openHistory,
    openBackgrounds,
    closeBackgrounds,
    closeLogs,
    closeWhatsNew,
    closeHistory,

  }
})
