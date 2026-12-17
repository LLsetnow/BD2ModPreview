import type { DatingPoint } from "../types/dating";

export const DATING24_ID = "illust_dating24";

const timed = {
	mix3_2_1_long: { trigger: "3:2", start: 0.34, end: 1.53 },
	mix5_2_1: { trigger: "5:2", start: 0.28, end: 1.87 },
	mix5_11_1: { trigger: "5:11", start: 0.34, end: 2.27 },
	mix5_23_1: { trigger: "5:23", start: 12.78, end: 16.8 },
} as const;

export interface DatingMapTimeline {
	trigger: string;
	start: number;
	end: number;
	time: number;
	duration: number;
}

const checkpoints: Record<
	string,
	{ parent: string; animation: string; time: number; timed?: boolean }
> = {
	"1:2": { parent: "1:1", animation: "mix1_1_4", time: 0.69 },
	"3:3": { parent: "3:2", animation: "mix3_2_1_long", time: 0.76, timed: true },
	"4:22": { parent: "4:21", animation: "mix4_21_3", time: 0.75 },
	"5:3": { parent: "5:2", animation: "mix5_2_1", time: 0.72, timed: true },
	"5:12": { parent: "5:11", animation: "mix5_11_1", time: 0.88, timed: true },
	"5:24": { parent: "5:23", animation: "mix5_23_1", time: 14, timed: true },
};

export function datingMapTag(point: DatingPoint) {
	const duplicate = point.bone.match(/_(?:touch|drag)([12])$/);
	return String(point.id ?? 0) + (duplicate ? (duplicate[1] === "1" ? "a" : "b") : "");
}

export function datingMapNode(point: DatingPoint) {
	return point.group + ":" + datingMapTag(point);
}

export function datingMapTiming(animation: string) {
	const base = animation.replace(/_v[23]$/i, "") as keyof typeof timed;
	return timed[base];
}

export function datingMapLocation(
	point: DatingPoint,
	points: readonly DatingPoint[],
) {
	const checkpoint = checkpoints[datingMapNode(point)];
	if (checkpoint) {
		const parent = points.find(
			(entry) => datingMapNode(entry) === checkpoint.parent,
		);
		return parent ? { ...checkpoint, parent } : null;
	}

	const parent = points.find((entry) => entry.hidden.points.includes(point.key));
	return parent?.animations[0]
		? { animation: parent.animations[0], time: 1.07, parent }
		: null;
}

export function datingMapRows(points: readonly DatingPoint[]) {
	const ordered = points
		.filter((point) => point.sourceActionType !== 2)
		.sort(
			(a, b) =>
				a.group - b.group ||
				a.tool - b.tool ||
				(a.id ?? 0) - (b.id ?? 0) ||
				datingMapTag(a).localeCompare(datingMapTag(b)),
		);
	const children = new Map<string | undefined, DatingPoint[]>();
	for (const point of ordered) {
		const parent = datingMapLocation(point, ordered)?.parent.key;
		const siblings = children.get(parent) ?? [];
		siblings.push(point);
		children.set(parent, siblings);
	}
	const roots = (children.get(undefined) ?? []).sort((a, b) => {
		const priority = (point: DatingPoint) =>
			datingMapNode(point) === "4:21"
				? 0
				: point.motions.some(Boolean) || children.has(point.key)
					? 1
					: 2;
		return priority(a) - priority(b);
	});

	const result: { point: DatingPoint; depth: number; kind: string }[] = [];
	function append(point: DatingPoint, depth: number) {
		const kind = point.motions.some(Boolean)
			? "transition"
			: point.drag
				? "drag"
				: point.hold.mode
					? "hold"
					: checkpoints[datingMapNode(point)]?.timed
						? "timed"
						: point.clickMax > 1
							? "repeat"
							: "tap";
		result.push({ point, depth, kind });
		for (const child of children.get(point.key) ?? []) append(child, depth + 1);
	}
	for (const root of roots) append(root, 0);
	return result;
}
