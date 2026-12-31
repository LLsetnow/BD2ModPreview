import type { DatingPoint } from "../types/dating";
import type { PlaybackVariant } from "./animationVariant.ts";
import {
	DATING24_ID,
	datingMapLocation as dating24Location,
	datingMapRows as dating24Rows,
	datingMapTag as dating24Tag,
	datingMapTiming as dating24Timing,
	type DatingMapTimeline,
} from "./dating24Map.ts";
import generated from "../data/dating-map-checkpoints.json" with { type: "json" };
import crossToolGenerated from "../data/dating-map-cross-tool-checkpoints.json" with { type: "json" };

export { type DatingMapTimeline };

type Checkpoint = {
	visualOnly?: true;
	sourceTool?: number;
	parent: string;
	name: string;
	animation: string;
	index: number;
	action: "click" | "success";
	start: number;
	end: number;
	time: number;
};
type SceneCheckpoints = Record<string, Record<string, Partial<Record<PlaybackVariant, Checkpoint>>>>;
const checkpoints = generated as SceneCheckpoints;
const crossToolCheckpoints = crossToolGenerated as SceneCheckpoints;

export function isDatingMapPoint(point: DatingPoint) {
	return point.corners.length >= 3 &&
		!((point.sourceActionType === 2 || /_gyro(?:_|$)/i.test(point.bone)) && !point.drag);
}

export function datingMapTag(scene: string, point: DatingPoint, points: readonly DatingPoint[]) {
	if (scene === DATING24_ID) return dating24Tag(point);
	const label = String(point.id ?? 0);
	const siblings = points.filter((p) => p.group === point.group && p.tool === point.tool && p.id === point.id)
		.sort((a, b) => a.bone.localeCompare(b.bone, "en", { numeric: true }) || a.key.localeCompare(b.key));
	return siblings.length > 1 ? label + "-" + (siblings.findIndex((p) => p.key === point.key) + 1) : label;
}

export function datingMapNode(scene: string, point: DatingPoint, points: readonly DatingPoint[]) {
	return point.group + ":" + datingMapTag(scene, point, points);
}

function getCheckpoint(scene: string, points: readonly DatingPoint[], point: DatingPoint, variant: PlaybackVariant) {
	const source = crossToolCheckpoints[scene]?.[point.key]?.[variant] ?? checkpoints[scene]?.[point.key]?.[variant];
	if (!source) return null;
	const parent = points.find(p => p.key === source.parent && p.group === point.group && p.tool === (source.sourceTool ?? point.tool));
	if (!parent) return null;
	const names = source.action === "success" ? parent.hold.success : parent.animations;
	return names[source.index] === source.name ? { ...source, parent } : null;
}

export function datingMapLocation(scene: string, point: DatingPoint, points: readonly DatingPoint[], variant: PlaybackVariant) {
	if (scene === DATING24_ID) {
		const legacy = dating24Location(point, points);
		if (!legacy) return null;
		const action = legacy.parent.hold.success.includes(legacy.animation) ? "success" : "click";
		const names = action === "success" ? legacy.parent.hold.success : legacy.parent.animations;
		return { ...legacy, name: legacy.animation, action, index: Math.max(0, names.indexOf(legacy.animation)) } as const;
	}
	return getCheckpoint(scene, points, point, variant);
}

export function datingMapTiming(scene: string, points: readonly DatingPoint[], variant: PlaybackVariant, animation: string, selectedKey?: string) {
	if (scene === DATING24_ID) return dating24Timing(animation);
	const windows = points.map(p => getCheckpoint(scene, points, p, variant))
		.filter(window => window?.animation === animation);
	const selected = points.find(p => p.key === selectedKey);
	const preferred = selected ? getCheckpoint(scene, points, selected, variant) : null;
	const first = preferred?.animation === animation ? preferred : windows[0];
	if (!first) return undefined;
	// Highlight a real sampled interval rather than filling gaps between distinct windows.
	return { trigger: first.parent.key, start: first.start, end: first.end };
}

export function datingMapRows(scene: string, points: readonly DatingPoint[], variant: PlaybackVariant, groupPoints: readonly DatingPoint[] = points) {
	const eligible = points.filter(isDatingMapPoint);
	if (scene === DATING24_ID) return dating24Rows(eligible);
	const ordered = eligible.sort((a, b) =>
		a.group - b.group || a.tool - b.tool || (a.id ?? 0) - (b.id ?? 0) ||
		a.bone.localeCompare(b.bone, "en", { numeric: true }) || a.key.localeCompare(b.key));
	const parents = new Map<string, string>();
	const sampled = new Map<string, ReturnType<typeof getCheckpoint>>();
	for (const point of ordered) {
		const checkpoint = getCheckpoint(scene, groupPoints, point, variant);
		sampled.set(point.key, checkpoint);
		const owner = (!checkpoint?.visualOnly ? checkpoint?.parent : null) ?? ordered.find(p => p.key !== point.key &&
			p.group === point.group && p.tool === point.tool && p.hidden.points.includes(point.key));
		if (owner && ordered.some(p => p.key === owner.key)) parents.set(point.key, owner.key);
	}
	const hasChildren = new Set(parents.values());
	const priority = (p: DatingPoint) => p.motions.some(Boolean) || hasChildren.has(p.key) ? 0 : 1;
	const seen = new Set<string>();
	const result: { point: DatingPoint; depth: number; kind: string }[] = [];
	const append = (p: DatingPoint, depth: number) => {
		if (seen.has(p.key)) return;
		seen.add(p.key);
		const kind = p.motions.some(Boolean) ? "transition" :
			p.drag ? "drag" : p.hold.mode ? "hold" : sampled.get(p.key) ? "timed" :
			p.clickMax > 1 ? "repeat" : "tap";
		result.push({ point: p, depth, kind });
		for (const child of ordered) if (parents.get(child.key) === p.key) append(child, depth + 1);
	};
	for (const root of ordered.filter(p => !parents.has(p.key)).sort((a, b) => priority(a) - priority(b))) append(root, 0);
	// Contradictory/cyclic metadata must not make points disappear from the map.
	for (const point of ordered) append(point, 0);
	return result;
}
