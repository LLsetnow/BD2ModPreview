import type { DatingAudio, DatingPoint } from "../types/dating";

export type DatingAudioAction =
	| "click"
	| "motion"
	| "loop"
	| "success"
	| "fail"
	| "end";

function normalizeEventName(name: string) {
	return name
		.replace(/_v[23]$/i, "")
		.replace(/^((?:mix|motion)\d+)_0+(?=\d)/i, "$1_")
		.toLowerCase();
}

export function resolveDatingAudioCues(
	scene: DatingAudio | undefined,
	point: Pick<DatingPoint, "group" | "id">,
	action: DatingAudioAction,
	index = 0,
	animation = "",
	language: "ja-JP" | "ko-KR" = "ja-JP",
): { event: string; loop: boolean }[] {
	if (!scene || index < 0) return [];
	const row = scene.points[`${point.group}:${point.id ?? 0}`];
	if (!row) return [];

	const prefix =
		action === "click" || action === "end"
			? "sound"
			: action === "motion"
				? "soundMotion"
				: `longPress${action[0].toUpperCase()}${action.slice(1)}`;

	let field = prefix;
	let soundIndex = index;

	if ((action === "end" || action === "motion") && animation) {
		const target = normalizeEventName(animation);
		const matches = (event: string) =>
			normalizeEventName(event.split("/").pop() ?? "") === target;
		const preferred =
			(row[`${prefix}FXName`] as string[] | undefined)?.findIndex(matches) ?? -1;
		const fallback =
			(row.soundFXName as string[] | undefined)?.findIndex(matches) ?? -1;
		if (preferred >= 0) soundIndex = preferred;
		else if (fallback >= 0) {
			field = "sound";
			soundIndex = fallback;
		} else if (action === "end") {
			return [];
		}
	}

	const longPress = action === "loop" || action === "success" || action === "fail";
	const sound = (kind: "Voice" | "FX") => {
		const names = row[`${field}${kind}Name`] as string[] | undefined;
		if (longPress && row[`isLongPress${kind}AutoIndex`]) {
			return names?.[0]
				? `${names[0]}_${String(soundIndex + 1).padStart(2, "0")}`
				: undefined;
		}
		return names?.[soundIndex];
	};

	const voice = sound("Voice");
	const voiceEvent = voice
		? [
				voice,
				`event:/Voices/${voice}_${language === "ko-KR" ? "KR" : "JP"}`,
				`event:/Voices/${voice}_KR`,
				`event:/Voices/${voice}_JP`,
			].find((event) => scene.events[event])
		: undefined;

	const pairs: [string | undefined, "Voice" | "FX"][] = [
		[voiceEvent, "Voice"],
		[sound("FX"), "FX"],
	];

	return pairs.flatMap(([event, kind]) => {
		if (!event || !scene.events[event]) return [];
		const flags = row[
			`isLoopLongPressLoop${kind === "FX" ? "Fx" : kind}`
		] as number[] | undefined;
		const loop =
			action === "loop" &&
			flags?.[row[`isLongPress${kind}AutoIndex`] ? 0 : soundIndex] === 1;
		return [{ event, loop }];
	});
}
