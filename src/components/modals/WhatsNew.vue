<script
    setup
    lang="ts"
>
import { useI18n } from "vue-i18n"
import { isMac } from "../../utils/platform"
import { getVersion } from "@tauri-apps/api/app"
import { openReleaseLink, useReleaseNotes } from "../../composables/useReleaseNotes"
import { openUrl as desktopOpen } from "@tauri-apps/plugin-opener"
import { isDesktopApp } from "../../utils/platform"
import { X, Info } from "@lucide/vue"
import {
    Dialog,
    DialogPanel,
    DialogTitle,
    DialogDescription,
    TransitionRoot,
    TransitionChild
} from "@headlessui/vue"

const props = defineProps<{
    show: boolean
}>()

defineEmits<{
    close: []
}>()

const { t } = useI18n()

async function openUrl(url: string) { if (isDesktopApp) await desktopOpen(url); else window.open(url, "_blank", "noopener,noreferrer") }
const releaseNotes = useReleaseNotes(() => props.show, getVersion)

function openNoteLink(event: MouseEvent) {
    openReleaseLink(event, openUrl)
}

</script>

<template>
    <TransitionRoot :show="show" as="template">
        <Dialog as="div" class="updates-modal" @close="$emit('close')">
            <TransitionChild as="template" enter="dialog-enter" enter-from="dialog-hidden" enter-to="dialog-visible"
                leave="dialog-leave" leave-from="dialog-visible" leave-to="dialog-hidden">
                <div class="updates-backdrop" />
            </TransitionChild>

            <div class="updates-container">
                <TransitionChild as="template" enter="dialog-enter" enter-from="panel-hidden" enter-to="panel-visible"
                    leave="dialog-leave" leave-from="panel-visible" leave-to="panel-hidden">
                    <DialogPanel class="updates-panel">
                        <div class="updates-header">
                            <DialogTitle class="updates-title">
                                {{ t("whatsNew.title") }}
                            </DialogTitle>

                            <button type="button" :aria-label="t('common.close')"
                                class="preview-close-button updates-close" @click="$emit('close')">
                                <X :size="16" aria-hidden="true" />
                            </button>
                        </div>

                        <DialogDescription as="div" class="updates-content">
                            <section v-if="isMac" class="version latest">
                                <div class="release-body"><p>{{ t("macPreview.releaseNotes") }}</p></div>
                            </section>
                            <section v-for="(release, index) in releaseNotes" :key="release.version"
                                class="version" :class="{ latest: index === 0 }" @click="openNoteLink">
                                <div class="version-label">
                                    <span class="version-dot" aria-hidden="true" />
                                    <h3 class="version-number">
                                        <span class="version-caption">{{ t("whatsNew.versionLabel") }}</span>
                                        <a :href="release.url" class="release-version-link">{{ release.version }}</a>
                                    </h3>
                                </div>
                                <div class="release-body" v-html="release.html" />
                            </section>
                        </DialogDescription>

                        <div class="updates-footer">
                            <div class="footer-content">
                                <div class="footer-link">
                                    <Info class="github-icon" aria-hidden="true" />

                                    <button type="button" class="github-link"
                                        @click="openUrl('https://github.com/LLsetnow/BD2ModPreview/releases')">
                                        {{ t("whatsNew.releaseHistory") }}
                                    </button>
                                </div>

                                <button type="button" class="close-button" @click="$emit('close')">
                                    {{ t("whatsNew.done") }}
                                </button>
                            </div>
                        </div>
                    </DialogPanel>
                </TransitionChild>
            </div>
        </Dialog>
    </TransitionRoot>
</template>

<style scoped>
.release-version-link,
.release-body :deep(a) {
    color: var(--accent);
    text-decoration: underline;
}

.release-body :deep(img) {
    max-width: 100%;
    height: auto;
}

.release-body :deep(pre) {
    overflow-x: auto;
}

.release-body {
    min-width: 0;
    overflow-wrap: anywhere;
    line-height: 1.6;
}

.release-body :deep(> * + *) {
    margin-top: 8px;
}

.release-body :deep(h1),
.release-body :deep(h2),
.release-body :deep(h3) {
    font-size: 16px;
    font-weight: 600;
}

.release-body :deep(ul),
.release-body :deep(ol) {
    padding-inline-start: 1.4em;
}

.release-body :deep(ul) {
    list-style: disc;
}

.release-body :deep(ol) {
    list-style: decimal;
}

:global(.updates-modal) {
    position: relative;
    z-index: 10000;
}

.updates-backdrop {
    position: fixed;
    z-index: 10000;
    inset: 0;
    background: color-mix(in srgb, var(--surface-app) 80%, transparent);
    backdrop-filter: blur(8px);
}

.updates-container {
    position: fixed;
    z-index: 10000;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
}

.updates-panel {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 896px;
    max-height: 90dvh;
    overflow: hidden;
    background: var(--surface-dialog);
    border: 1px solid var(--border-default);
    border-radius: 12px;
    box-shadow: 0 25px 50px -12px rgb(0 0 0 / 25%);
}


.updates-header {
    position: relative;
    flex-shrink: 0;
    padding: 16px 24px;
    border-bottom: 1px solid var(--border-default);
}

.updates-title {
    font-size: 20px;
    line-height: 28px;
    font-weight: 500;
    color: var(--text-primary);
    text-align: center;
}

.updates-close {
    position: absolute;
    top: 50%;
    right: 16px;
    transform: translateY(-50%);
}


.updates-content {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 24px;
    color: var(--text-secondary);
}

.version {
    position: relative;
    display: grid;
    grid-template-columns: 92px 1fr;
    gap: 12px;
    padding-bottom: 22px;
}

.version::before {
    content: "";
    position: absolute;
    left: 5px;
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--border-default);
}

.version:last-child {
    padding-bottom: 0;
}

.version:last-child::before {
    bottom: auto;
    height: 12px;
}

.version-label {
    position: sticky;
    top: 0;
    align-self: start;
    display: flex;
    gap: 12px;
    align-items: flex-start;
}

.version-dot {
    position: relative;
    z-index: 1;
    flex: none;
    width: 12px;
    height: 12px;
    margin-top: 6px;
    border-radius: 50%;
    background: var(--border-strong);
}

.version.latest .version-dot {
    background: var(--accent);
}

.version-number {
    font-size: 16px;
    line-height: 24px;
    font-weight: 600;
    color: var(--text-primary);
}

.version-caption {
    display: block;
    font-size: 10px;
    line-height: 16px;
    font-weight: 500;
    text-transform: uppercase;
    color: var(--text-secondary);
}


.updates-footer {
    flex-shrink: 0;
    padding: 16px 24px;
    background: color-mix(in srgb, var(--surface-panel) 50%, transparent);
    border-top: 1px solid var(--border-default);
}

.footer-content {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
}

.footer-link {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
}

.github-icon {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    color: var(--text-secondary);
}

.github-link {
    cursor: pointer;
    font-size: 14px;
    color: var(--accent);
    text-decoration: underline;
    text-decoration-color: color-mix(in srgb, var(--accent) 50%, transparent);
    text-underline-offset: 2px;
    transition: text-decoration-color 150ms;
}

.github-link:hover {
    text-decoration-color: var(--accent);
}

.close-button {
    flex-shrink: 0;
    padding: 8px 16px;
    cursor: pointer;
    background: var(--surface-card);
    color: var(--text-primary);
    border-radius: 8px;
    font-size: 14px;
    line-height: 20px;
    font-weight: 500;
    transition: background-color 200ms;
}

.close-button:hover {
    background: var(--state-hover);
}


.dialog-enter {
    transition:
        opacity 300ms ease-out,
        transform 300ms ease-out;
}

.dialog-leave {
    transition:
        opacity 200ms ease-in,
        transform 200ms ease-in;
}

.dialog-hidden {
    opacity: 0;
}

.dialog-visible {
    opacity: 1;
}

.panel-hidden {
    opacity: 0;
    transform: scale(0.95);
}

.panel-visible {
    opacity: 1;
    transform: scale(1);
}


@media (max-width: 640px) {
    .updates-container {
        padding: 12px;
    }

    .updates-panel {
        max-height: 95dvh;
    }

    .updates-header,
    .updates-footer {
        padding: 14px 16px;
    }

    .updates-content {
        padding: 16px;
    }

    .updates-title {
        padding: 0 24px;
        font-size: 18px;
    }


    .footer-content {
        gap: 12px;
    }

    .github-link {
        font-size: 12px;
    }
}

@media (max-width: 520px) {
    .version {
        grid-template-columns: 76px 1fr;
    }
}

@media (prefers-reduced-motion: reduce) {

    .dialog-enter,
    .dialog-leave {
        transition: none;
    }
}
</style>
