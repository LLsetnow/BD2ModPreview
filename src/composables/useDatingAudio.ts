import { onScopeDispose, ref, watch } from "vue";
import { invoke } from "@tauri-apps/api/core";
import { useLogger } from "./useLogger";
import { useUIStore } from "../stores/ui";
import { useAssetLibraryStore } from '../stores/assetLibrary';
import { isDesktopApp } from '../utils/platform';
import type { DatingPoint, DatingAudio } from "../types/dating";
import {
	resolveDatingAudioCues,
	type DatingAudioAction,
} from "../utils/datingAudio";

const downloads = new Map<string, Promise<string>>();

function download(hash: string, libraryRoot: string) {
	const key = `${libraryRoot}|${hash}`;
	let request = downloads.get(key);
	if (!request) {
		request = (isDesktopApp
			? invoke<{ data: string; failures: string[] }>("get_dating_audio", { hash })
			: fetch(useAssetLibraryStore().localUrl(`audio/dating/${hash}.ogg`))
				.then(async response => {
					if (!response.ok) throw new Error(`HTTP ${response.status}`)
					const bytes = new Uint8Array(await response.arrayBuffer())
					let binary = ''
					for (let offset = 0; offset < bytes.length; offset += 0x8000) {
						binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000))
					}
					return { data: btoa(binary), failures: [] }
				})
		).then((result) => {
			for (const failure of result.failures)
				useLogger().logMessage(
					`Dating audio ${hash}.ogg: ${failure}. Loaded from GitHub fallback.`,
					"warning",
				);
			return result.data;
		});
		downloads.set(key, request);
		request.finally(() => downloads.delete(key)).catch(() => {});
	}
	return request;
}

export function useDatingAudio() {
	const ui = useUIStore();
	const library = useAssetLibraryStore();
	let scene: DatingAudio | undefined;
	let context: AudioContext | null = null;
	let generation = 0;
	let request = 0;
	let warned = false;
	let activePlay = false;
	const audioProgress = ref({
		status: "idle",
		loaded: 0,
		total: 0,
		failed: 0,
	});
	let preloadId = 0;
	let completedTimer: ReturnType<typeof setTimeout> | undefined;
	const buffers = new Map<string, AudioBuffer>();
	const pendingBuffers = new Map<string, Promise<AudioBuffer>>();
	const playing = new Set<AudioBufferSourceNode>();

	function stop() {
		request++;
		activePlay = false;
		for (const source of playing) {
			try {
				source.stop();
			} catch {
				// Source may already be stopped.
			}
			source.disconnect();
		}
		playing.clear();
	}

	function isActive() {
		return activePlay || playing.size > 0;
	}

	function ensureBuffer(hash: string): Promise<AudioBuffer> {
		const cached = buffers.get(hash);
		if (cached) return Promise.resolve(cached);
		const inFlight = pendingBuffers.get(hash);
		if (inFlight) return inFlight;

		const loadedGeneration = generation;
		const root = library.activeRoot;
		const promise = (async () => {
			await library.ready();
			const encoded = await download(hash, root);
			if (loadedGeneration !== generation || library.activeRoot !== root) {
				throw new Error("Dating audio context reset");
			}
			context ??= new AudioContext();
			const bytes = Uint8Array.from(atob(encoded), (char) =>
				char.charCodeAt(0),
			);
			const buffer = await context.decodeAudioData(bytes.buffer);
			if (loadedGeneration === generation && library.activeRoot === root) {
				buffers.set(hash, buffer);
			}
			return buffer;
		})();

		pendingBuffers.set(hash, promise);
		promise.finally(() => {
			if (pendingBuffers.get(hash) === promise) pendingBuffers.delete(hash);
		}).catch(() => {});
		return promise;
	}

	function load(data: DatingAudio | undefined) {
		stop();
		generation++;
		preloadId++;
		clearTimeout(completedTimer);
		audioProgress.value = {
			status: "idle",
			loaded: 0,
			total: 0,
			failed: 0,
		};
		scene = data;
		buffers.clear();
		pendingBuffers.clear();
		warned = false;
		if (scene && ui.datingAudio) void preload();
	}

	async function preload() {
		const current = ++preloadId;
		clearTimeout(completedTimer);
		const hashes = [
			...new Set(
				Object.values(scene?.events ?? {}).map(
					(clip) => clip.languages?.[ui.standingVoiceLanguage] ?? clip.file,
				),
			),
		];
		audioProgress.value = {
			status: hashes.length ? "loading" : "idle",
			loaded: 0,
			total: hashes.length,
			failed: 0,
		};
		if (!hashes.length) return;
		let next = 0;
		async function worker() {
			while (next < hashes.length) {
				if (current !== preloadId || !ui.datingAudio) return;
				const hash = hashes[next++];
				try {
					await ensureBuffer(hash);
					if (current !== preloadId || !ui.datingAudio) return;
					audioProgress.value.loaded++;
				} catch (error) {
					if (current !== preloadId || !ui.datingAudio) return;
					audioProgress.value.failed++;
					useLogger().logMessage(
						`Could not load dating audio ${hash}.ogg: ${String(error)}`,
						"error",
					);
				}
			}
		}
		await Promise.all(
			Array.from({ length: Math.min(4, hashes.length) }, worker),
		);
		if (current !== preloadId || !ui.datingAudio) return;
		audioProgress.value.status = audioProgress.value.failed
			? "failed"
			: "complete";
		if (!audioProgress.value.failed) {
			completedTimer = setTimeout(() => {
				if (current === preloadId) audioProgress.value.status = "idle";
			}, 2500);
		}
	}

	function dismissAudioError() {
		if (audioProgress.value.status === "failed")
			audioProgress.value.status = "idle";
	}

	async function playEvents(
		events: (string | undefined)[],
		loops: boolean[] = [],
		offset?: number | (() => number | null),
	) {
		if (!ui.datingAudio || !scene) return;
		const entries = events.flatMap((event, index) => {
			const clip = event ? scene?.events[event] : undefined;
			const file = clip?.languages?.[ui.standingVoiceLanguage] ?? clip?.file;
			return file ? [{ file, loop: loops[index] ?? false }] : [];
		});
		if (!entries.length) return;

		stop();
		activePlay = true;
		const current = request;
		const loaded = generation;
		try {
			const decoded = await Promise.all(
				entries.map(async (entry) => {
					try {
						return { ...entry, buffer: await ensureBuffer(entry.file) };
					} catch {
						return null;
					}
				}),
			);
			if (current !== request || loaded !== generation || !ui.datingAudio)
				return;

			const clips = decoded.filter(
				(item): item is { file: string; loop: boolean; buffer: AudioBuffer } =>
					item !== null,
			);
			if (!clips.length || !context) {
				activePlay = false;
				return;
			}
			const audioContext = context;
			if (audioContext.state !== "running") await audioContext.resume();
			if (current !== request || loaded !== generation || !ui.datingAudio)
				return;

			const rawOffset = typeof offset === "function" ? offset() : offset;
			if (typeof offset === "function" && rawOffset == null) {
				activePlay = false;
				return;
			}
			const pos = Math.max(0, rawOffset ?? 0);
			const startTime = audioContext.currentTime;
			for (const { buffer, loop } of clips) {
				if (!loop && pos >= buffer.duration) continue;
				const source = audioContext.createBufferSource();
				source.buffer = buffer;
				source.loop = loop;
				source.connect(audioContext.destination);
				source.onended = () => {
					playing.delete(source);
					source.disconnect();
					if (!playing.size) activePlay = false;
				};
				playing.add(source);
				source.start(startTime, loop ? pos % buffer.duration : pos);
			}
			if (!playing.size) activePlay = false;
		} catch (error) {
			if (current === request) activePlay = false;
			if (!warned) console.warn("Could not play dating audio:", error);
			warned = true;
		}
	}

	function play(
		point: Pick<DatingPoint, "group" | "id">,
		action: DatingAudioAction,
		index = 0,
		animation = "",
		offset?: number | (() => number | null),
	) {
		const cues = resolveDatingAudioCues(
			scene,
			point,
			action,
			index,
			animation,
			ui.standingVoiceLanguage,
		);
		if (!cues.length) return;
		void playEvents(
			cues.map((cue) => cue.event),
			cues.map((cue) => cue.loop),
			offset,
		);
	}

	watch(
		() => [ui.datingAudio, ui.standingVoiceLanguage] as const,
		([value], [prevValue, prevLang]) => {
			if (value && prevValue && ui.standingVoiceLanguage !== prevLang) {
				stop();
			}
			if (value) void preload();
			else {
				stop();
				preloadId++;
				clearTimeout(completedTimer);
				audioProgress.value.status = "idle";
			}
		},
	);
	watch(
		() => library.activeRoot,
		() => {
			if (!scene || !ui.datingAudio) return;
			stop();
			buffers.clear();
			pendingBuffers.clear();
			void preload();
		},
	);
	onScopeDispose(() => {
		stop();
		generation++;
		preloadId++;
		clearTimeout(completedTimer);
		void context?.close();
		buffers.clear();
		pendingBuffers.clear();
	});
	return {
		load,
		play,
		stop,
		isActive,
		playEvents,
		audioProgress,
		retryAudio: preload,
		dismissAudioError,
	};
}
