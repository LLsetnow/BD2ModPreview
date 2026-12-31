import {
	describeLoadError,
	loadIssue,
	type LoadFailure,
	type LoadIssue,
} from "./previewErrors";
import { computed, ref, shallowRef, watch } from "vue";
import { useTimeoutFn } from "@vueuse/core";
import type { SpinePlayer } from "../types/spine";
import { DatingPoint, DatingScene, DatingGroup } from "../types/dating";
import { useAssetLibraryStore } from "../stores/assetLibrary";
import { useUIStore } from "../stores/ui";
import { loadDatingScene } from "../utils/datingScenes";
import { isDesktopApp } from "../utils/platform";
import { resolveDragRadius, resolvePointTrigger } from "../utils/datingDrag";
import { resolveVariantAnimation } from "../utils/animationVariant";
import {
	datingMapLocation,
	datingMapTiming,
	isDatingMapPoint,
	type DatingMapTimeline,
} from "../utils/datingMap";
import { DATING24_ID } from "../utils/dating24Map";
import { spineAssetCandidates } from "../utils/assetLibraryUrls";

import { useDatingAudio } from "./useDatingAudio";
import type { DatingAudioAction } from "../utils/datingAudio";

import { loadSpineSkeleton, updateSpinePose } from "../utils/spineRuntime";

const DATING24_HIDDEN_GROUP_END: Readonly<Record<string, string | undefined>> = {
	point4_8_touch: "mix4_8_end",
	point4_16_touch: "mix4_16_end",
	point4_22_touch: "mix4_22_end",
	point5_14_touch: "mix5_14_end",
};

export interface DatingSkeletonAssetResolution {
	skeletonUrl: string;
	atlasUrl: string;
	skeletonUrlFallback?: string;
	atlasUrlFallback?: string;
	rawData?: Record<string, string>;
	isFolder: boolean;
}

export type DatingSkeletonResolver = (
	skeletonStem: string,
) => DatingSkeletonAssetResolution | null;

export function useDatingInteractions(
	onAnimation: (animation: string) => void = () => {},
	onSkeleton: (player: SpinePlayer, skeletonStem?: string) => void = () => {},
	onError: (message: string) => void = () => {},
	onPauseRequest: (paused: boolean) => void = () => {},
) {
	const library = useAssetLibraryStore();
	const ui = useUIStore();
	const audio = useDatingAudio();
	const resolveAnim = (
		name: string,
		skeletonData = player?.skeleton.data,
	) => resolveVariantAnimation(skeletonData, name, ui.playbackVariant);
	const poseLoadFailed = ref(false);
	const poseError = shallowRef<{
		issue: LoadIssue;
		pose: number;
		attempt: number;
	} | null>(null);
	let poseResults: LoadFailure[] = [];
	let poseAttempt = 0;
	const { start: dismissPoseError } = useTimeoutFn(
		() => {
			poseLoadFailed.value = false;
		},
		6000,
		{ immediate: false },
	);

	let currentDating: DatingScene | null = null;

	const group = shallowRef<DatingScene["groups"][number] | null>(null);

	const groups = computed(() =>
		group.value ? (currentDating?.groups ?? []) : [],
	);
	const tools = computed(() => group.value?.tools ?? []);
	const tool = ref(0);

	const gauge = ref(0);
	const gaugeRange = computed(() =>
		group.value?.gauge.IsOn ? group.value.gauge.MinMaxScore : null,
	);

	let elapsed = 0;
	let hold: {
		point: DatingPoint;
		id: number;
		start: number;
		loopStarted: boolean;
		destination: number;
	} | null = null;
	const hidden = new Map<string, number>();
	const lastClick = new Map<string, number>();
	const dragPositions = new Map<string, { x: number; y: number }>();
	const available = ref(false);
	const isDating = ref(false);
	const sceneId = ref<string | null>(null);
	const scenePoints = shallowRef<DatingPoint[]>([]);
	const activeMapKey = ref("");
	const hoveredMapKey = ref("");
	const sceneHoveredKey = ref("");
	const visibleMapKeys = shallowRef<ReadonlySet<string>>(new Set());
	const mapTimeline = shallowRef<DatingMapTimeline | null>(null);
	let skeletonFilename = "";
	let loadedScene: { id: string; root: string; scene: DatingScene } | null = null;
	const enabled = ref(false);
	const showPoints = ref(false);
	const showAreas = ref(false);
	let isPaused = false;
	let activeCue: {
		track: 0 | 1;
		point: DatingPoint;
		action: DatingAudioAction;
		index: number;
		animation: string;
	} | null = null;
	const markers = shallowRef<
		{
			key: string;
			x: number;
			y: number;
			screenX: number;
			screenY: number;
			drag: boolean;
			pressed: boolean;
			dragging: boolean;
			hovered: boolean;
			dx: number;
			dy: number;
			pop: number;
			ripples: number[];
			box: { width: string; height: string; transform: string };
			zoneBox: { width: string; height: string; transform: string } | null;
			destinations: {
				box: { width: string; height: string; transform: string };
				active: boolean;
				ready: boolean;
			}[];
		}[]
	>([]);
	let markerPress: {
		key: string;
		id: number;
		drag: boolean;
		down: boolean;
		releasedAt: number;
		startX: number;
		startY: number;
		x: number;
		y: number;
	} | null = null;
	const ripples = new Map<string, number[]>();
	let player: SpinePlayer | null = null;
	let reaction: any = null;
	let drag: {
		point: DatingPoint;
		id: number;
		startX: number;
		startY: number;
		x: number;
		y: number;
		started: boolean;
		destination: number;
	} | null = null;
	let transition: any = null;
	let generation = 0;
	let switching = false;
	let resolveSkeletonAsset: DatingSkeletonResolver | null = null;
	const activeSkeletonAssets = shallowRef<{
		skeletonFilename: string;
		atlasFilename: string;
		isFolder: boolean;
	} | null>(null);
	const skeletons = new Map<
		string,
		{
			skeleton: any;
			state: any;
			skeletonFilename: string;
			atlasFilename: string;
			isFolder: boolean;
		}
	>();
	const assetManagers: any[] = [];
	let pointer: PointerEvent | null = null;
	let previousPoint = "";
	const clicks = new Map<string, number>();

	function clearMapTransient() {
		activeMapKey.value = "";
		sceneHoveredKey.value = "";
		mapTimeline.value = null;
		activeCue = null;
	}

	const activeMapPoints = computed(() =>
		scenePoints.value.filter(p => p.group === group.value?.id && p.tool === tool.value),
	);
	const mapGroupPoints = computed(() => scenePoints.value.filter(p => p.group === group.value?.id));

	function mapTiming(animation: string) {
		return datingMapTiming(sceneId.value ?? "", sceneId.value === DATING24_ID ? activeMapPoints.value : mapGroupPoints.value, ui.playbackVariant, animation, activeMapKey.value);
	}

	function syncMapTimeline() {
		if (!player || !enabled.value || !reaction) {
			if (mapTimeline.value) mapTimeline.value = null;
			return;
		}
		if (player.animationState.getCurrent(1) !== reaction) {
			if (mapTimeline.value) mapTimeline.value = null;
			return;
		}
		const timing = mapTiming(reaction.animation.name);
		if (!timing) {
			if (mapTimeline.value) mapTimeline.value = null;
			return;
		}
		const duration = reaction.animation.duration;
		const time = Math.max(0, Math.min(duration, reaction.getAnimationTime()));
		const prev = mapTimeline.value;
		if (
			!prev ||
			prev.trigger !== timing.trigger ||
			prev.start !== timing.start ||
			prev.end !== timing.end ||
			prev.duration !== duration ||
			Math.abs(prev.time - time) >= 0.005
		) {
			mapTimeline.value = { ...timing, time, duration };
		}
	}

	function syncAudio() {
		if (isPaused || !enabled.value || !player || !activeCue) return;
		const cue = activeCue;
		const entry = cue.track === 0 ? transition : reaction;
		if (!entry || player.animationState.getCurrent(cue.track) !== entry) return;
		const duration = entry.animation?.duration ?? 0;
		if (entry.getAnimationTime() >= duration - 0.01) return;
		audio.play(
			cue.point,
			cue.action,
			cue.index,
			cue.animation,
			() =>
				isPaused ||
				!enabled.value ||
				!player ||
				player.animationState.getCurrent(cue.track) !== entry
					? null
					: entry.getAnimationTime(),
		);
	}

	function triggerAudio(
		track: 0 | 1,
		point: DatingPoint,
		action: DatingAudioAction,
		index = 0,
		animation = "",
	) {
		activeCue = { track, point, action, index, animation };
		audio.play(point, action, index, animation);
	}

	function setPaused(paused: boolean) {
		isPaused = paused;
		if (paused) {
			audio.stop();
		} else if (enabled.value && player && !audio.isActive()) {
			syncAudio();
		}
	}

	function reset() {
		audio.stop();
		clearMapTransient();
		if (dragPositions.size && player) {
			dragPositions.clear();
			player.skeleton.setToSetupPose();
			player.animationState.apply(player.skeleton);
			updateSpinePose(player.skeleton);
		}
		markers.value = [];
		if (visibleMapKeys.value.size) visibleMapKeys.value = new Set();
		pointer = null;
		markerPress = null;
		ripples.clear();
		if (player) player.canvas.style.cursor = "";
		generation++;
		switching = false;
		cancelHold();
		hidden.clear();
		lastClick.clear();
		cancelDrag();
		if (transition && player) {
			transition.listener = null;
			const next = transition.next?.animation.name;
			transition = null;
			if (next) {
				player.animationState.setAnimation(0, next, true);
				onAnimation(next);
			}
		}
		previousPoint = "";
		clicks.clear();
		if (
			player &&
			reaction &&
			player.animationState.getCurrent(1) === reaction
		) {
			player.animationState.clearTrack(1);
			player.skeleton.setToSetupPose();
			player.animationState.apply(player.skeleton);
			updateSpinePose(player.skeleton);
		}
		reaction = null;
	}

	function selectGroup(id: number) {
		const next = currentDating?.groups.find((entry) => entry.id === id);
		if (!enabled.value || !next || next === group.value) return;
		reset();
		elapsed = 0;
		return startGroup(next, "", true);
	}

	function restart() {
		reset();
		if (!enabled.value || !player || !currentDating?.groups.length) return;
		elapsed = 0;
		return startGroup(currentDating.groups[0], "", true);
	}

	watch(
		enabled,
		(value) => {
			reset();
			if (!value || !player || !currentDating?.groups.length) return;
			elapsed = 0;
			startGroup(currentDating.groups[0], "", true);
		},
		{ flush: "sync" },
	);

	watch([sceneId, () => library.activeRoot], async ([id, root], _, onCleanup) => {
		if (loadedScene) {
			loadedScene = null;
			if (currentDating) load(player, skeletonFilename);
		}
		if (!id || (isDesktopApp && !root)) return;

		const request = new AbortController();
		onCleanup(() => request.abort());
		try {
			const url = library.localUrl("audio/dating/" + id + ".json");
			const scene = await loadDatingScene(url, id, request.signal);
			if (request.signal.aborted || sceneId.value !== id || library.activeRoot !== root || !scene) return;
			loadedScene = { id, root, scene };
			load(player, skeletonFilename);
		} catch (error) {
			if (!request.signal.aborted) onError("Failed to load dating interactions: " + error);
		}
	});

	function load(
		value: SpinePlayer | null,
		filename = "",
		resolver?: DatingSkeletonResolver | null,
	) {
		enabled.value = false;
		reset();

		if (player !== value) {
			for (const manager of assetManagers) manager.dispose();
			assetManagers.length = 0;
			skeletons.clear();
		}
		player = value;
		if (!player) {
			resolveSkeletonAsset = null;
			activeSkeletonAssets.value = null;
		} else if (resolver !== undefined) {
			resolveSkeletonAsset = resolver;
		}
		if (player && !skeletons.size) {
			const stem = filename
				.split(/[\\/]/)
				.pop()!
				.replace(/\.(skel|json).*$/i, "");
			const initialAssets = {
				skeletonFilename: player.spineAssets.skeletonFilename,
				atlasFilename: player.spineAssets.atlasFilename,
				isFolder: !!player.spineAssets.rawData,
			};
			skeletons.set(stem, {
				skeleton: player.skeleton,
				state: player.animationState,
				...initialAssets,
			});
			activeSkeletonAssets.value = initialAssets;
		}
		skeletonFilename = filename;
		showPoints.value = false;
		showAreas.value = false;

		const name = filename
			.match(
				/(?:^|[/\\])(illust_dating\d+)(?:_\d+)?\.(?:skel|json)(?:[?#]|$)/i,
			)?.[1]
			.toLowerCase();

		const id = player ? name ?? null : null;
		const scene = loadedScene && loadedScene.id === id && loadedScene.root === library.activeRoot
			? loadedScene.scene
			: null;
		sceneId.value = id;
		currentDating = scene;
		scenePoints.value =
			scene?.points.filter(isDatingMapPoint) ?? [];
		hoveredMapKey.value = "";

		audio.load(scene?.audio);
		isDating.value = id !== null;

		group.value = null;
		tool.value = 0;
		elapsed = 0;

		available.value = !!scene;
	}

	function points() {
		if (!enabled.value || !player) return [];

		refreshGroup();

		if (!group.value) return [];

		const exclusive = currentDating?.points.find(
			(p) =>
				p.hidden.exclusive &&
				p.hidden.points.some((key) => hidden.has(key)),
		);

		return currentDating?.points.filter(
			(point) =>
				point.group === group.value!.id &&
				point.tool === tool.value &&
				!(point.sourceActionType === 2 && !point.drag) &&
				(!exclusive || exclusive.hidden.points.includes(point.key)) &&
				(!currentDating?.points.some((p) =>
					p.hidden.points.includes(point.key),
				) ||
					hidden.has(point.key)) &&
				(!point.gauge.IsOn ||
					(Math.round(gauge.value) >=
						point.gauge.InteractableMinMaxRange.x &&
						Math.round(gauge.value) <=
							point.gauge.InteractableMinMaxRange.y)) &&
				player!.skeleton.findBone(point.bone)?.active,
		);
	}

	function refreshGroup() {
		if (!player) return;

		const animation = player.animationState.getCurrent(0)?.animation.name;
		const next = currentDating?.groups.find(
			(g) => g.animation === animation || resolveAnim(g.animation) === animation,
		);

		if (!next || group.value === next) return;

		if (dragPositions.size) {
			dragPositions.clear();
			player.skeleton.setToSetupPose();
			player.animationState.apply(player.skeleton);
			updateSpinePose(player.skeleton);
		}

		hidden.clear();
		clicks.clear();
		clearMapTransient();

		group.value = next;
		gauge.value = next.gauge.StartScore;
		if (!next.keepTool || !next.tools.some((t) => t.id === tool.value)) {
			tool.value = next.tools[0]?.id ?? 0;
		}

		applyTool();
	}

	function applyTool() {
		const skin = tools.value.find((t) => t.id === tool.value)?.skin;

		if (skin && player?.skeleton.data.findSkin(skin)) {
			player.skeleton.setSkinByName(skin);
			player.skeleton.setSlotsToSetupPose();
		}
	}

	function selectTool(value: number) {
		// A tool is input mode, not a scene restart. Never interrupt a pose
		// transition or clear a completed action's track, reveal state or progress.
		if (value === tool.value || switching || transition || !tools.value.some((t) => t.id === value)) return;

		cancelHold(true, !!hold?.loopStarted);
		cancelDrag();
		markerPress = null;
		pointer = null;
		markers.value = [];
		visibleMapKeys.value = new Set();
		ripples.clear();
		activeMapKey.value = "";
		sceneHoveredKey.value = "";
		hoveredMapKey.value = "";
		mapTimeline.value = null;
		if (player) player.canvas.style.cursor = "";
		tool.value = value;
		applyTool();
		// Applying a tool skin resets slots; restore the live animation pose
		// immediately without restarting the animation or changing its track time.
		if (player) {
			player.animationState.apply(player.skeleton);
			updateSpinePose(player.skeleton);
		}
		update();
	}

	function addScore(value: number) {
		const config = group.value?.gauge;

		if (!config?.IsOn) return;

		const previous = Math.round(gauge.value);

		gauge.value = Math.max(
			config.MinMaxScore.x,
			Math.min(config.MinMaxScore.y, gauge.value + value),
		);

		const current = Math.round(gauge.value);

		const motions =
			current > previous
				? [...config.MotionNameByScoreList].reverse()
				: config.MotionNameByScoreList;

		const motion = motions.find((m) =>
			current > previous
				? m.IsCanPlayWhenIncreaseScore &&
					previous < m.Score &&
					m.Score <= current
				: m.IsCanPlayWhenDecreaseScore &&
					current <= m.Score &&
					m.Score < previous,
		);

		if (motion?.MixAnimationName) {
			playReaction(motion.MixAnimationName);
			void audio.playEvents([
				motion.VoiceSoundEventName
					? `event:/Voices/${motion.VoiceSoundEventName}_KR`
					: undefined,
				motion.SFXSoundEventName,
			]);
		}
	}

	function reveal(point: DatingPoint) {
		const duration = reaction?.animation.duration ?? 0;

		for (const key of point.hidden.points)
			hidden.set(key, elapsed + duration + point.hidden.duration);

		const parent = currentDating?.points.find((p) =>
			p.hidden.points.includes(point.key),
		);

		if (parent) {
			for (const key of parent.hidden.points) {
				hidden.set(
					key,
					elapsed +
						duration +
						(point.hidden.closeParent ? 0 : parent.hidden.duration),
				);
			}
		}
	}

	function closeDating24HiddenGroup(parent: DatingPoint) {
		const end = DATING24_HIDDEN_GROUP_END[parent.bone];
		if (
			sceneId.value !== "illust_dating24" ||
			!end ||
			group.value?.id !== parent.group ||
			parent.hidden.points.some((key) => hidden.has(key))
		)
			return;

		const animation = player?.animationState.getCurrent(1)?.animation.name;
		const isGroupReaction =
			animation &&
			currentDating?.points.some(
				(point) =>
					(point === parent || parent.hidden.points.includes(point.key)) &&
					point.animations.some((name) => resolveAnim(name) === animation),
			);
		// The opening and child animations leave the regular hit regions offscreen.
		if (isGroupReaction) {
			playReaction(end);
			triggerAudio(1, parent, "end", 0, end);
		}
	}

	function cancelHold(release = true, stopAudio = true) {
		const current = hold;
		hold = null;
		if (current && stopAudio) {
			audio.stop();
			if (activeCue?.track === 1) activeCue = null;
		}

		if (current && player) {
			const parent = currentDating?.points.find((p) =>
				p.hidden.points.includes(current.point.key),
			);

			if (parent) {
				for (const key of parent.hidden.points) {
					if (hidden.get(key) === Infinity)
						hidden.set(key, elapsed + parent.hidden.duration);
				}
			}

			player.animationState.clearTrack(2);

			if (release && player.canvas.hasPointerCapture(current.id)) {
				player.canvas.releasePointerCapture(current.id);
			}
		}
	}

	function finishHold(success: boolean) {
		if (!hold || !player) return;

		const point = hold.point;
		const destination = hold.destination;
		const animation = (success ? point.hold.success : point.hold.fail)[
			destination
		];

		// An early release with no hold reaction can finish playing the original tap.
		cancelHold(true, success || point.drag || hold.loopStarted || !!animation);
		cancelDrag();

		if (
			success &&
			resolvePointTrigger(point, destination, currentDating?.groups ?? [])
		) {
			changeGroup(point, destination, !point.drag);
		} else {
			if (animation) {
				playReaction(animation);
				triggerAudio(1, point, success ? "success" : "fail", destination, animation);
			}

			if (point.gauge.IsOn)
				addScore(
					success
						? point.gauge.LongPressSuccessScore
						: point.gauge.LongPressFailScore,
				);

			reveal(point);
		}
	}

	function position(event: PointerEvent) {
		const rect = player!.canvas.getBoundingClientRect();

		return player!.sceneRenderer.camera.screenToWorld(
			new player!.spineRuntime.Vector3(
				((event.clientX - rect.left) * player!.canvas.width) /
					rect.width,
				((event.clientY - rect.top) * player!.canvas.height) /
					rect.height,
				0,
			),
			player!.canvas.width,
			player!.canvas.height,
		);
	}

	function contains(corners: number[][], x: number, y: number) {
		let positive = false;
		let negative = false;

		for (let i = 0; i < corners.length; i++) {
			const a = corners[i],
				b = corners[(i + 1) % corners.length];
			const cross =
				(b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);

			positive ||= cross > 0;
			negative ||= cross < 0;
		}

		return !(positive && negative);
	}

	function playReaction(animation: string) {
		const resolved = resolveAnim(animation);
		if (!resolved || !player?.skeleton.data.findAnimation(resolved)) return;

		const state = player!.animationState;

		state.clearTrack(1);
		if (activeCue?.track === 1) activeCue = null;
		player!.skeleton.setToSetupPose();
		reaction = state.setAnimation(1, resolved, false);
		reaction.mixDuration = 0;
		state.apply(player!.skeleton);
		updateSpinePose(player!.skeleton);
		syncMapTimeline();
	}

	function pointerDown(event: PointerEvent) {
		if (!player || !enabled.value || event.button !== 0) return false;
		if (drag || hold || transition || switching) return true;

		const world = position(event);
		const selectedMarker = showPoints.value
			? markers.value.find(
					(marker) =>
						Math.hypot(
							event.clientX - marker.screenX,
							event.clientY - marker.screenY,
						) <= (marker.drag ? 22 : 14),
				)
			: null;

		for (const point of points() ?? []) {
			const bone = player.skeleton.findBone(point.bone);
			const local = bone.worldToLocal({ x: world.x, y: world.y });

			if (
				selectedMarker
					? point.key !== selectedMarker.key
					: !contains(point.corners, local.x, local.y)
			)
				continue;

			pointer = event;
			activeMapKey.value = point.key;
			const marker = markers.value.find(
				(entry) => entry.key === point.key,
			);
			markerPress = {
				key: point.key,
				id: event.pointerId,
				drag: point.drag,
				down: true,
				releasedAt: 0,
				startX: event.clientX,
				startY: event.clientY,
				x: marker?.x ?? 0,
				y: marker?.y ?? 0,
			};
			if (!point.drag)
				ripples.set(point.key, [
					...(ripples.get(point.key) ?? []),
					performance.now(),
				]);
			player.canvas.setPointerCapture(event.pointerId);
			const key = point.key;

			// changing areas reset the previous areas click count

			if (previousPoint !== key) {
				clicks.delete(previousPoint);
			}

			previousPoint = key;

			if (point.drag) {
				drag = {
					point,
					id: event.pointerId,
					startX: event.clientX,
					startY: event.clientY,
					x: bone.x,
					y: bone.y,
					started: false,
					destination: -1,
				};

				player.canvas.setPointerCapture(event.pointerId);
			} else {
				if (
					point.clickMax > 1 &&
					elapsed - (lastClick.get(key) ?? 0) > point.clickReset
				) {
					clicks.delete(key);
				}

				const count = clicks.get(key) ?? 0;

				lastClick.set(key, elapsed);

				const index = point.random
					? Math.floor(Math.random() * point.animations.length)
					: Math.min(count, point.animations.length - 1);

				clicks.set(key, count + 1);

				const trigger = resolvePointTrigger(
					point,
					0,
					currentDating?.groups ?? [],
				);
				if (
					trigger &&
					(trigger.type === "group" || !point.animations.length) &&
					!point.hold.mode &&
					count + 1 >= point.clickMax
				) {
					changeGroup(point);
				} else {
					const anim = point.animations[index] ?? "";
					playReaction(anim);
					triggerAudio(1, point, "click", index, anim);
				}

				if (point.gauge.IsOn && point.gauge.Scores.length) {
					addScore(
						point.gauge.Scores[
							Math.min(count, point.gauge.Scores.length - 1)
						],
					);
				}

				reveal(point);

				if (point.hold.mode) {
					hold = {
						point,
						id: event.pointerId,
						start: elapsed,
						loopStarted: false,
						destination: 0,
					};

					const parent = currentDating?.points.find((p) =>
						p.hidden.points.includes(point.key),
					);

					if (parent) {
						for (const key of parent.hidden.points) {
							hidden.set(key, Infinity);
						}
					}

					player.canvas.setPointerCapture(event.pointerId);
				}
			}

			event.preventDefault();
			return true;
		}
		return false;
	}

	function pointerLeave() {
		if (!markerPress?.down) pointer = null;
	}

	function pointerMove(event: PointerEvent) {
		pointer = event;
		if (!player || !drag || drag.id !== event.pointerId) return false;
		if (!drag.started) {
			if (
				Math.hypot(
					event.clientX - drag.startX,
					event.clientY - drag.startY,
				) < 5
			)
				return true;
			drag.started = true;
			const anim = drag.point.animations[0] ?? "";
			playReaction(anim);
			triggerAudio(1, drag.point, "click", 0, anim);
			// The published dating23 prefab includes this tool14 drag point but
			// its destination RectTransforms are not present in the exported scene
			// data. Treat the deliberate drag gesture itself as the transition so
			// the interaction remains usable without guessed destination geometry.
			if (
				sceneId.value === "illust_dating23" &&
				drag.point.group === 3 &&
				drag.point.id === 27 &&
				drag.point.tool === 14
			) {
				changeGroup(drag.point);
				event.preventDefault();
				return true;
			}
		}
		const bone = player.skeleton.findBone(drag.point.bone);
		const world = position(event);
		if (drag.point.zone) {
			const zone = drag.point.zone;
			const parent = player.skeleton.findBone(zone.bone);
			const local = parent.worldToLocal({ x: world.x, y: world.y });
			const a = zone.corners[0],
				b = zone.corners[3],
				c = zone.corners[1];
			const ux = b[0] - a[0],
				uy = b[1] - a[1],
				vx = c[0] - a[0],
				vy = c[1] - a[1];
			const det = ux * vy - uy * vx;
			const u = Math.max(
				0,
				Math.min(
					1,
					((local.x - a[0]) * vy - (local.y - a[1]) * vx) / det,
				),
			);
			const v = Math.max(
				0,
				Math.min(
					1,
					((local.y - a[1]) * ux - (local.x - a[0]) * uy) / det,
				),
			);
			Object.assign(
				world,
				parent.localToWorld({
					x: a[0] + u * ux + v * vx,
					y: a[1] + u * uy + v * vy,
				}),
			);
		} else {
			const parent = bone.parent ?? player.skeleton.rootBone;
			const center = parent.localToWorld({
				x: bone.data.x,
				y: bone.data.y,
			});
			const dx = world.x - center.x,
				dy = world.y - center.y;
			const distance = Math.hypot(dx, dy);
			const radius = resolveDragRadius(drag.point, currentDating);
			if (radius > 0 && distance > radius) {
				world.x = center.x + (dx * radius) / distance;
				world.y = center.y + (dy * radius) / distance;
			}
		}
		const local = bone.parent.worldToLocal({ x: world.x, y: world.y });
		drag.x = local.x;
		drag.y = local.y;
		update();
		event.preventDefault();
		return true;
	}

	function cancelDrag() {
		const current = drag;
		drag = null;
		if (current && player?.canvas.hasPointerCapture(current.id))
			player.canvas.releasePointerCapture(current.id);
		if (current?.started && player) {
			player.skeleton.setToSetupPose();
			player.animationState.apply(player.skeleton);
			updateSpinePose(player.skeleton);
		}
	}

	function releaseMarker(event: PointerEvent) {
		if (markerPress?.id === event.pointerId && markerPress.down) {
			markerPress.down = false;
			markerPress.releasedAt = performance.now();
		}
	}

	function pointerUp(event: PointerEvent) {
		releaseMarker(event);
		if (
			drag?.id === event.pointerId &&
			drag.started &&
			drag.point.resetOnRelease === false
		) {
			dragPositions.set(drag.point.bone, { x: drag.x, y: drag.y });
		}
		if (hold?.id === event.pointerId) {
			finishHold(elapsed - hold.start >= hold.point.hold.time);
			cancelDrag();
			return true;
		}
		if (!drag || drag.id !== event.pointerId) {
			if (player?.canvas.hasPointerCapture(event.pointerId))
				player.canvas.releasePointerCapture(event.pointerId);
			return false;
		}
		const current = drag;
		cancelDrag();
		if (current.started && !switching) {
			const anim = current.point.animations[1] ?? "";
			playReaction(anim);
			triggerAudio(1, current.point, "click", 1, anim);
		}
		return true;
	}

	function update(delta = 0) {
		if (!player || !enabled.value) return;
		elapsed += delta;
		refreshGroup();
		syncMapTimeline();
		for (const [key, until] of hidden)
			if (until <= elapsed) {
				hidden.delete(key);
				clicks.delete(key);
				const parent = currentDating?.points.find((p) =>
					p.hidden.points.includes(key),
				);
				if (parent?.hidden.reset) {
					dragPositions.clear();
					player.skeleton.setToSetupPose();
					player.animationState.apply(player.skeleton);
					updateSpinePose(player.skeleton);
					cancelDrag();
					clicks.clear();
				}
				if (hold?.point.key === key) cancelHold();
				if (drag?.point.key === key) cancelDrag();
				if (parent) closeDating24HiddenGroup(parent);
			}
		const config = group.value?.gauge;
		if (
			config?.IsOn &&
			gauge.value >= config.AutoDecreaseScoreMinMaxLimit.x &&
			gauge.value <= config.AutoDecreaseScoreMinMaxLimit.y
		) {
			const value = Math.max(
				config.AutoDecreaseScoreMinMaxLimit.x,
				Math.min(
					config.AutoDecreaseScoreMinMaxLimit.y,
					gauge.value + config.AutoDecreaseScorePerSecond * delta,
				),
			);
			addScore(value - gauge.value);
		}
		if (hold) {
			if (!hold.loopStarted && (!reaction || reaction.isComplete())) {
				const animation = resolveAnim(hold.point.hold.loop[hold.destination]);
				if (animation && player.skeleton.data.findAnimation(animation))
					player.animationState.setAnimation(2, animation, true);
				audio.play(hold.point, "loop", hold.destination);
				hold.loopStarted = true;
			}
			if (
				hold.point.hold.mode === 1 &&
				elapsed - hold.start >= hold.point.hold.time
			)
				finishHold(true);
		}
		for (const [name, position] of dragPositions) {
			const bone = player.skeleton.findBone(name);
			bone.x = position.x;
			bone.y = position.y;
		}
		if (dragPositions.size) updateSpinePose(player.skeleton);
		if (!drag?.started) return;
		const bone = player.skeleton.findBone(drag.point.bone);
		bone.x = drag.x;
		bone.y = drag.y;
		updateSpinePose(player.skeleton);
		const destinations = drag.point.destinations;
		if (!destinations.length) return;
		const collider = drag.point.collider.map(([x, y]) =>
			bone.localToWorld({ x, y }),
		);
		// The game checks collider overlap, not the mouse position.
		const destination = destinations.findIndex((region) => {
			if (!region) return false;
			const parent = player!.skeleton.findBone(region.bone);
			if (!parent) return false;
			const target = region.corners.map(([x, y]) =>
				parent.localToWorld({ x, y }),
			);
			for (const polygon of [target, collider]) {
				for (let i = 0; i < polygon.length; i++) {
					const a = polygon[i],
						b = polygon[(i + 1) % polygon.length];
					const x = a.y - b.y,
						y = b.x - a.x;
					const first = target.map((p) => p.x * x + p.y * y);
					const second = collider.map((p) => p.x * x + p.y * y);
					if (
						Math.max(...first) < Math.min(...second) ||
						Math.max(...second) < Math.min(...first)
					)
						return false;
				}
			}
			return true;
		});
		if (destination !== drag.destination) {
			drag.destination = destination;
			if (destination >= 0) audio.play(drag.point, "motion", destination);
		}
		if (destination < 0) {
			if (hold?.point === drag.point) cancelHold(false);
			return;
		}
		const point = drag.point;
		if (point.hold.mode) {
			if (hold && hold.destination !== destination) cancelHold(false);
			if (!hold)
				hold = {
					point,
					id: drag.id,
					start: elapsed,
					loopStarted: false,
					destination,
				};
		} else changeGroup(point, destination, false);
	}

	async function loadGroupSkeleton(next: DatingGroup) {
		if (!player || !next.skeleton) return null;
		const cached = skeletons.get(next.skeleton);
		if (cached) return cached;
		const currentPlayer = player;
		const request = generation;
		const filename = player.spineAssets.skeletonFilename;
		const resolved = resolveSkeletonAsset?.(next.skeleton) ?? null;
		const initialRaw = player.spineAssets.rawData;
		let raw: Record<string, string> | undefined;
		let candidates: { skeletonUrl: string; atlasUrl: string }[];

		const buildOfficialCandidates = (
			skeletonUrl: string,
			atlasUrl: string,
			skeletonUrlFallback?: string,
			atlasUrlFallback?: string,
		) => {
			const expanded = spineAssetCandidates({
				type: "url",
				skeletonUrl,
				atlasUrl,
				skeletonUrlFallback,
				atlasUrlFallback,
			}).map((pair) => ({
				skeletonUrl: library.url(pair.skeletonUrl),
				atlasUrl: library.url(pair.atlasUrl),
			}));
			return [
				...new Map(
					expanded.map((pair) => [`${pair.skeletonUrl}\0${pair.atlasUrl}`, pair]),
				).values(),
			];
		};

		if (resolved?.isFolder) {
			raw = resolved.rawData;
			candidates = [{ skeletonUrl: resolved.skeletonUrl, atlasUrl: resolved.atlasUrl }];
		} else if (resolved) {
			candidates = buildOfficialCandidates(
				resolved.skeletonUrl,
				resolved.atlasUrl,
				resolved.skeletonUrlFallback,
				resolved.atlasUrlFallback,
			);
		} else if (initialRaw) {
			const matchedSkeleton = [next.skeleton + ".skel", next.skeleton + ".json"].find(
				(name) => initialRaw[name],
			);
			const matchedAtlas = next.skeleton + ".atlas";
			if (matchedSkeleton && initialRaw[matchedAtlas]) {
				raw = initialRaw;
				candidates = [{ skeletonUrl: matchedSkeleton, atlasUrl: matchedAtlas }];
			} else {
				// Half-mod dating folders (only Part A present locally): fall back to official dating assets.
				const cdnBase =
					"https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@master/spine/illust/illust_dating";
				const githubBase =
					"https://raw.githubusercontent.com/LLsetnow/Brown-Dust-2-Asset/refs/heads/master/spine/illust/illust_dating";
				candidates = buildOfficialCandidates(
					`${cdnBase}/${next.skeleton}/${next.skeleton}.skel`,
					`${cdnBase}/${next.skeleton}/${next.skeleton}.atlas`,
					`${githubBase}/${next.skeleton}/${next.skeleton}.skel`,
					`${githubBase}/${next.skeleton}/${next.skeleton}.atlas`,
				);
			}
		} else {
			// Each official part has its own folder.
			const url = new URL(filename);
			const parts = url.pathname.split("/");
			parts[parts.length - 2] = next.skeleton;
			parts[parts.length - 1] = next.skeleton + ".skel";
			url.pathname = parts.join("/");
			const skeletonUrl = url.href;
			url.pathname = url.pathname.replace(/\.skel$/, ".atlas");
			const atlasUrl = url.href;
			const githubCdnPairs = buildOfficialCandidates(skeletonUrl, atlasUrl);
			candidates = githubCdnPairs;
			const cdn =
				"https://cdn.jsdelivr.net/gh/LLsetnow/Brown-Dust-2-Asset@master/";
			const github =
				"https://raw.githubusercontent.com/LLsetnow/Brown-Dust-2-Asset/refs/heads/master/";
			if (skeletonUrl.startsWith(cdn) && atlasUrl.startsWith(cdn)) {
				candidates.push({
					skeletonUrl: github + skeletonUrl.slice(cdn.length),
					atlasUrl: github + atlasUrl.slice(cdn.length),
				});
			}
		}

		for (let index = 0; index < candidates.length; index++) {
			const { skeletonUrl, atlasUrl } = candidates[index]!;
			try {
				const { runtime: spine, manager, data } = await loadSpineSkeleton(
					skeletonUrl, atlasUrl, currentPlayer.sceneRenderer.context, raw, 1, currentPlayer.spineRuntime,
				);
				if (request !== generation || player !== currentPlayer) {
					manager.dispose();
					return null;
				}

				const skeleton = new spine.Skeleton(data);
				const stateData = new spine.AnimationStateData(data);
				stateData.defaultMix = player.config.defaultMix;
				const loaded = {
					skeleton,
					state: new spine.AnimationState(stateData),
					skeletonFilename: skeletonUrl,
					atlasFilename: atlasUrl,
					isFolder: !!raw,
				};
				skeletons.set(next.skeleton, loaded);
				assetManagers.push(manager);
				poseResults = [];
				return loaded;
			} catch (error) {
				if (request !== generation || player !== currentPlayer)
					return null;
				const results = describeLoadError(
					error,
					raw ? "folder" : "online",
					skeletonUrl,
				);
				poseResults.push(...results);
				onError(
					JSON.stringify({ results, skeletonUrl, atlasUrl, error }),
				);
				if (raw || index + 1 >= candidates.length) throw error;
			}
		}
		return null;
	}

	function changeGroup(
		point: DatingPoint,
		destination = 0,
		playSound = true,
	) {
		const trigger = resolvePointTrigger(
			point,
			destination,
			currentDating?.groups ?? [],
		);
		if (!trigger) return;
		const onMotion = playSound
			? () =>
					triggerAudio(0, point, "motion", destination, trigger.motion)
			: undefined;
		if (trigger.type === "group") {
			return startGroup(trigger.group, trigger.motion, false, onMotion);
		}
		if (group.value) {
			return startGroup(group.value, trigger.motion, false, onMotion, false);
		}
	}

	async function startGroup(
		next: DatingGroup,
		motion = "",
		initial = false,
		onMotion?: () => void,
		playSwitch = !initial,
	) {
		if (!player || switching) return;
		const request = generation;
		const currentPlayer = player;
		poseLoadFailed.value = false;
		poseResults = [];
		switching = true;
		try {
			const loaded = await loadGroupSkeleton(next);
			if (request !== generation || player !== currentPlayer) return;
			const skeleton = loaded?.skeleton ?? player.skeleton;
			const resolvedIdle = resolveAnim(next.animation, skeleton.data);
			if (!skeleton.data.findAnimation(resolvedIdle))
				throw new Error(`Missing dating animation: ${next.animation}`);
			const resolvedSwitch = next.switchAnimation
				? resolveAnim(next.switchAnimation, skeleton.data)
				: "";
			if (
				playSwitch &&
				resolvedSwitch &&
				!skeleton.data.findAnimation(resolvedSwitch)
			)
				throw new Error(
					`Missing dating animation: ${next.switchAnimation}`,
				);
			dragPositions.clear();
			cancelDrag();
			cancelHold();
			clearMapTransient();
			clicks.clear();
			hidden.clear();
			player.animationState.clearTrack(1);
			reaction = null;
			const enterGroup = () => {
				if (request !== generation || player !== currentPlayer) return;
				if (loaded) {
					activeSkeletonAssets.value = {
						skeletonFilename: loaded.skeletonFilename,
						atlasFilename: loaded.atlasFilename,
						isFolder: loaded.isFolder,
					};
				}
				if (loaded && player.skeleton !== loaded.skeleton) {
					loaded.skeleton.x = player.skeleton.x;
					loaded.skeleton.y = player.skeleton.y;
					loaded.skeleton.scaleX = player.skeleton.scaleX;
					loaded.skeleton.scaleY = player.skeleton.scaleY;
					player.skeleton = loaded.skeleton;
					player.animationState = loaded.state;
					onSkeleton(player, next.skeleton ?? undefined);
				}
				player.animationState.clearTracks();
				player.skeleton.setToSetupPose();
				group.value = next;
				gauge.value = next.gauge.StartScore;
				if (
					initial ||
					!next.keepTool ||
					!next.tools.some((t) => t.id === tool.value)
				)
					tool.value = next.tools[0]?.id ?? 0;
				applyTool();
				if (playSwitch && resolvedSwitch) {
					transition = player.animationState.setAnimation(
						0,
						resolvedSwitch,
						false,
					);
					transition.mixDuration = 0;
					const introPoint = currentDating?.points.find(
						(entry) => entry.group === next.id && entry.id === 0,
					);
					if (introPoint) {
						triggerAudio(0, introPoint, "motion", 0, resolvedSwitch);
					}
					const idle = player.animationState.addAnimation(
						0,
						resolvedIdle,
						true,
						0,
					);
					idle.mixDuration = 0;
					idle.listener = {
						start: () => {
							transition = null;
							if (activeCue?.track === 0) activeCue = null;
							onAnimation(resolvedIdle);
						},
					};
					onAnimation(resolvedSwitch);
				} else {
					transition = null;
					player.animationState.setAnimation(0, resolvedIdle, true);
					onAnimation(resolvedIdle);
				}
				player.animationState.apply(player.skeleton);
				updateSpinePose(player.skeleton);
				switching = false;
			};
			onMotion?.();
			const resolvedMotion = motion
				? resolveAnim(motion, player.skeleton.data)
				: "";
			if (resolvedMotion && player.skeleton.data.findAnimation(resolvedMotion)) {
				transition = player.animationState.setAnimation(
					0,
					resolvedMotion,
					false,
				);
				transition.mixDuration = 0;
				transition.listener = {
					complete: () => {
						queueMicrotask(enterGroup);
					},
				};
			} else enterGroup();
		} catch (error) {
			if (request !== generation) return;
			switching = false;
			const origin = player?.spineAssets.rawData ? "folder" : "online";
			if (!poseResults.length)
				poseResults.push(...describeLoadError(error, origin));
			poseError.value = {
				issue: loadIssue(origin, poseResults),
				pose: (currentDating?.groups.indexOf(next) ?? -1) + 1,
				attempt: ++poseAttempt,
			};
			poseLoadFailed.value = true;
			dismissPoseError();
			onError(
				JSON.stringify({
					...poseError.value,
					error: error instanceof Error ? error.message : error,
				}),
			);
		}
	}

	function projectRegion(
		bone: any,
		regionCorners: number[][],
		canvas: DOMRect,
		origin: DOMRect,
	) {
		const corners = regionCorners.map(([x, y]) => {
			const worldPos = bone.localToWorld({ x, y });
			const screen = player!.sceneRenderer.camera.worldToScreen(
				new player!.spineRuntime.Vector3(worldPos.x, worldPos.y, 0),
				canvas.width,
				canvas.height,
			);
			return {
				x: screen.x + canvas.left - origin.left,
				y: canvas.height - screen.y + canvas.top - origin.top,
			};
		});
		const width = Math.hypot(
			corners[3].x - corners[0].x,
			corners[3].y - corners[0].y,
		);
		const height = Math.hypot(
			corners[1].x - corners[0].x,
			corners[1].y - corners[0].y,
		);
		return {
			corners,
			box: {
				width: `${width}px`,
				height: `${height}px`,
				transform: `matrix(${(corners[3].x - corners[0].x) / (width || 1)}, ${(corners[3].y - corners[0].y) / (width || 1)}, ${(corners[1].x - corners[0].x) / (height || 1)}, ${(corners[1].y - corners[0].y) / (height || 1)}, ${corners[0].x}, ${corners[0].y})`,
			},
		};
	}

	function updateMarkers(origin: DOMRect) {
		if (!player || !enabled.value) {
			if (markers.value.length) markers.value = [];
			if (visibleMapKeys.value.size) visibleMapKeys.value = new Set();
			if (sceneHoveredKey.value) sceneHoveredKey.value = "";
			return;
		}
		const canvas = player.canvas.getBoundingClientRect();
		const world = pointer ? position(pointer) : null;
		const now = performance.now();
		let cursor = "";
		const activePoint = drag?.point ?? hold?.point;
		const visiblePoints = activePoint
			? [activePoint]
			: transition || switching
				? []
				: (points() ?? []);
		const nextMarkers: typeof markers.value = [];
		const nextVisible = new Set<string>();
		let nextHovered = "";
		for (const point of visiblePoints) {
			const bone = player!.skeleton.findBone(point.bone);
			if (!bone) continue;
			const centerLocal = point.corners.reduce(
				(acc, corner) => ({
					x: acc.x + corner[0] / point.corners.length,
					y: acc.y + corner[1] / point.corners.length,
				}),
				{ x: 0, y: 0 },
			);
			const worldCenter = bone.localToWorld(centerLocal);
			if (
				Math.abs(worldCenter.x) >= 4000 ||
				Math.abs(worldCenter.y) >= 4000
			) {
				continue;
			}
			nextVisible.add(point.key);
			const local = world
				? bone.worldToLocal({ x: world.x, y: world.y })
				: null;
			const { corners, box } = projectRegion(
				bone,
				point.corners,
				canvas,
				origin,
			);
			const center = {
				x:
					corners.reduce((sum, corner) => sum + corner.x, 0) /
					corners.length,
				y:
					corners.reduce((sum, corner) => sum + corner.y, 0) /
					corners.length,
			};
			const screenX = center.x + origin.left;
			const screenY = center.y + origin.top;
			const hovered =
				!!local &&
				(contains(point.corners, local.x, local.y) ||
					(showPoints.value &&
						!!pointer &&
						Math.hypot(
							pointer.clientX - screenX,
							pointer.clientY - screenY,
						) <= (point.drag ? 22 : 14)));
			if (hovered) {
				if (!nextHovered) nextHovered = point.key;
				if (!cursor) cursor = point.drag ? "grab" : "pointer";
			}
			const press = markerPress?.key === point.key ? markerPress : null;
			const dragging = !!press?.drag && press.down;
			const pulses = (ripples.get(point.key) ?? []).filter(
				(time) => now - time < 800,
			);
			if (pulses.length) ripples.set(point.key, pulses);
			else ripples.delete(point.key);
			const zoneBone = point.zone
				? player!.skeleton.findBone(point.zone.bone)
				: null;
			const zoneBox =
				point.zone && zoneBone
					? projectRegion(zoneBone, point.zone.corners, canvas, origin)
							.box
					: null;
			const destinations = point.destinations.flatMap((region, index) => {
				if (!region) return [];
				const targetBone = player!.skeleton.findBone(region.bone);
				if (!targetBone) return [];
				const active =
					(drag?.point.key === point.key &&
						drag.destination === index) ||
					(hold?.point.key === point.key &&
						hold.destination === index);
				const ready =
					hold?.point.key === point.key &&
					hold.destination === index &&
					elapsed - hold.start >= point.hold.time;
				return [
					{
						box: projectRegion(
							targetBone,
							region.corners,
							canvas,
							origin,
						).box,
						active,
						ready,
					},
				];
			});
			nextMarkers.push({
				key: point.key,
				x: dragging ? press.x : center.x,
				y: dragging ? press.y : center.y,
				screenX,
				screenY,
				drag: point.drag,
				dragging,
				hovered,
				pressed:
					!point.drag &&
					!!press &&
					(press.down || now - press.releasedAt < 200),
				dx: dragging && pointer ? pointer.clientX - press.startX : 0,
				dy: dragging && pointer ? pointer.clientY - press.startY : 0,
				pop:
					pulses.length && now - pulses[pulses.length - 1] < 400
						? pulses[pulses.length - 1]
						: 0,
				ripples: pulses,
				box,
				zoneBox,
				destinations,
			});
		}
		markers.value = nextMarkers;
		if (
			nextVisible.size !== visibleMapKeys.value.size ||
			[...nextVisible].some((key) => !visibleMapKeys.value.has(key))
		) {
			visibleMapKeys.value = nextVisible;
		}
		if (sceneHoveredKey.value !== nextHovered) {
			sceneHoveredKey.value = nextHovered;
		}
		player.canvas.style.cursor =
			markerPress?.drag && markerPress.down ? "grabbing" : cursor;
	}

	async function locateMapPoint(key: string) {
		if (!player || !enabled.value || switching || transition) return;
		const point = currentDating?.points.find(
			(entry) => entry.key === key && isDatingMapPoint(entry),
		);
		if (!point) return;

		if (group.value?.id !== point.group) {
			await selectGroup(point.group);
			if (!enabled.value || !player || group.value?.id !== point.group) return;
		}
		if (tool.value !== point.tool) {
			selectTool(point.tool);
			if (tool.value !== point.tool) return;
		}

		activeMapKey.value = point.key;

		const scene = sceneId.value ?? "";
		const location = datingMapLocation(scene, point, scene === DATING24_ID ? activeMapPoints.value : mapGroupPoints.value, ui.playbackVariant);
		const crossTool = location && location.parent.tool !== point.tool;
		const inCrossWindow = crossTool && "start" in location && "end" in location && reaction?.animation.name === location.animation && reaction.trackTime >= location.start && reaction.trackTime <= location.end;
		if (visibleMapKeys.value.has(point.key) && (!crossTool || inCrossWindow)) {
			ripples.set(point.key, [
				...(ripples.get(point.key) ?? []),
				performance.now(),
			]);
			return;
		}

		if (!location) return;

		const resolved = resolveAnim(location.name);
		const definition = player.skeleton.data.findAnimation(resolved);
		if (!definition || (scene !== DATING24_ID && (resolved !== location.animation || location.time > definition.duration))) return;

		audio.stop();
		cancelHold();
		cancelDrag();
		dragPositions.clear();
		hidden.clear();
		clicks.clear();
		clearMapTransient();
		activeMapKey.value = point.key;
		onPauseRequest(true);

		const state = player.animationState;
		state.clearTrack(1);
		const idle = state.getCurrent(0);
		if (idle && scene !== DATING24_ID) idle.trackTime = 0;
		player.skeleton.setToSetupPose();
		reaction = state.setAnimation(1, resolved, false);
		reaction.mixDuration = 0;

		const targetTime = Math.max(
			0,
			Math.min(location.time, reaction.animation.duration),
		);
		reaction.trackTime = targetTime;
		reaction.trackLast = targetTime;
		reaction.nextTrackLast = targetTime;
		reaction.animationLast = targetTime;
		state.apply(player.skeleton);
		updateSpinePose(player.skeleton);

		const owner = location.parent;
		const { action, index } = location;
		activeCue = {
			track: 1,
			point: owner,
			action,
			index,
			animation: resolved,
		};

		if (owner.hidden.points.length) {
			const remaining = Math.max(0, reaction.animation.duration - targetTime);
			for (const hiddenKey of owner.hidden.points) {
				hidden.set(hiddenKey, elapsed + remaining + owner.hidden.duration);
			}
		}

		syncMapTimeline();
		ripples.set(point.key, [
			...(ripples.get(point.key) ?? []),
			performance.now(),
		]);
	}

	function seekMapTimeline(time: number) {
		if (
			!player ||
			!enabled.value ||
			!reaction ||
			!mapTiming(reaction.animation.name)
		) {
			return;
		}
		onPauseRequest(true);
		audio.stop();
		const targetTime = Math.max(0, Math.min(reaction.animation.duration, time));
		reaction.trackTime = targetTime;
		reaction.trackLast = targetTime;
		reaction.nextTrackLast = targetTime;
		reaction.animationLast = targetTime;
		reaction.mixingFrom = null;
		player.skeleton.setToSetupPose();
		player.animationState.apply(player.skeleton);
		updateSpinePose(player.skeleton);
		syncMapTimeline();
	}

	function toggleMapTimelinePause() {
		if (
			!player ||
			!enabled.value ||
			!reaction ||
			!mapTiming(reaction.animation.name)
		) {
			return;
		}
		if (
			isPaused &&
			reaction.getAnimationTime() >= reaction.animation.duration - 0.01
		) {
			seekMapTimeline(0);
			onPauseRequest(false);
		} else {
			onPauseRequest(!isPaused);
		}
	}

	watch(
		() => [ui.datingAudio, ui.standingVoiceLanguage] as const,
		([enabledAudio]) => {
			if (enabledAudio && !isPaused) syncAudio();
		},
	);

	watch(
		() => ui.playbackVariant,
		() => {
			if (enabled.value && group.value && player && !switching) {
				void startGroup(group.value, "", true);
			}
		},
	);

	return {
		poseLoadFailed,
		poseError,
		audioProgress: audio.audioProgress,
		retryAudio: audio.retryAudio,
		dismissAudioError: audio.dismissAudioError,
		groups,
		group,
		selectGroup,
		isDating,
		sceneId,
		scenePoints,
		activeMapKey,
		hoveredMapKey,
		sceneHoveredKey,
		visibleMapKeys,
		mapTimeline,
		locateMapPoint,
		seekMapTimeline,
		toggleMapTimelinePause,
		setPaused,
		available,
		enabled,
		activeSkeletonAssets,
		showPoints,
		showAreas,
		tools,
		tool,
		gauge,
		gaugeRange,
		selectTool,
		cancelHold,
		load,
		reset,
		restart,
		pointerDown,
		pointerMove,
		pointerLeave,
		pointerUp,
		releaseMarker,
		cancelDrag,
		update,
		markers,
		updateMarkers,
	};
}
