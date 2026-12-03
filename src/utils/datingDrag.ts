import type { DatingGroup, DatingPoint, DatingScene } from "../types/dating";

const UNITY_TO_SPINE_RADIUS_SCALE = 90;
const MIN_SPINE_SCALED_RADIUS = 90;

export type DatingPointTrigger =
	| { type: "group"; group: DatingGroup; motion: string }
	| { type: "motion"; motion: string };

/**
 * Normalizes a dating point's drag radius into Spine world units.
 * Scenes 1-22 store radii scaled by 90 (90, 450, 900, 1350...), while newer
 * exports (e.g. illust_dating23) may store unscaled Unity values (1, 15).
 */
export function resolveDragRadius(
	point: Pick<DatingPoint, "radius" | "sourceActionType">,
	scene?: Pick<DatingScene, "points"> | null,
): number {
	if (point.radius <= 0) return 0;

	const maxSceneRadius = (scene?.points ?? []).reduce(
		(max, entry) => Math.max(max, entry.radius),
		0,
	);
	const usesUnscaledRadii = scene
		? (maxSceneRadius > 0 && maxSceneRadius < MIN_SPINE_SCALED_RADIUS) ||
			(point.sourceActionType !== undefined &&
				point.radius < MIN_SPINE_SCALED_RADIUS)
		: point.radius < MIN_SPINE_SCALED_RADIUS;

	return usesUnscaledRadii
		? point.radius * UNITY_TO_SPINE_RADIUS_SCALE
		: point.radius;
}

/**
 * Resolves what happens when a dating point triggers a transition/motion.
 * When `nextGroup` is 0 in scenes that omit explicit target IDs (such as
 * illust_dating23), a transition motion advances to the next sequential group
 * when available, or plays on the current group otherwise.
 */
export function resolvePointTrigger(
	point: Pick<DatingPoint, "group" | "nextGroup" | "motions">,
	destination: number,
	groups: readonly DatingGroup[],
): DatingPointTrigger | null {
	const motion = point.motions[destination] ?? "";
	const nextGroup = groups.find((entry) => entry.id === point.nextGroup);
	if (nextGroup) {
		return { type: "group", group: nextGroup, motion };
	}
	if (motion) {
		const currentIndex = groups.findIndex((entry) => entry.id === point.group);
		const sequentialNext =
			currentIndex >= 0 ? groups[currentIndex + 1] : undefined;
		if (sequentialNext) {
			return { type: "group", group: sequentialNext, motion };
		}
		return { type: "motion", motion };
	}
	return null;
}
