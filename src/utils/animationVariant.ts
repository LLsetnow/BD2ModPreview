export type PlaybackVariant = "v1" | "v2" | "v3";

const VARIANT_SUFFIX = /_v[23]$/i;

/**
 * Resolve an animation name for the chosen playback variant (`v1` = base, `v2`/`v3` = suffixed),
 * falling back to the original animation if the skeleton does not provide that variant.
 */
export function resolveVariantAnimation(
	skeletonData: { findAnimation: (name: string) => unknown } | null | undefined,
	name: string,
	variant: PlaybackVariant,
): string {
	if (!name || !skeletonData) return name;
	const base = name.replace(VARIANT_SUFFIX, "");
	if (variant === "v1") return skeletonData.findAnimation(base) ? base : name;
	const candidate = `${base}_${variant}`;
	return skeletonData.findAnimation(candidate) ? candidate : name;
}

/**
 * Resolve an animation name against an animation name list for the chosen playback variant.
 */
export function resolveVariantFromList(
	animations: readonly string[],
	name: string,
	variant: PlaybackVariant,
): string {
	if (!name) return name;
	const base = name.replace(VARIANT_SUFFIX, "");
	if (variant === "v1") return animations.includes(base) ? base : name;
	const candidate = `${base}_${variant}`;
	return animations.includes(candidate) ? candidate : name;
}
