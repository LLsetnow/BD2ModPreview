import catalog from "../data/dating-map-visual-labels.json" with { type: "json" };

type VisualLocale = "zh-CN" | "en-US" | "ja-JP" | "ko-KR";
type LabelCatalog = Record<string, Record<string, Record<VisualLocale, string> & { directionPending?: boolean; coincidentLocation?: string }>>;
const labels: LabelCatalog = catalog;

export function datingMapVisualLabel(sceneId: string, key: string, locale: string) {
	if (!/^illust_dating(?:[1-9]|1[0-9]|2[0-3])$/.test(sceneId) ||
		!Object.prototype.hasOwnProperty.call(labels[sceneId] ?? {}, key)) return null;
	const entry = labels[sceneId][key];
	switch (locale.replace(/[-_].*$/, "").toLowerCase()) {
		case "zh": return entry["zh-CN"];
		case "ja": return entry["ja-JP"];
		case "ko": return entry["ko-KR"];
		default: return entry["en-US"];
	}
}

export function datingMapSharedLocation(sceneId: string, key: string) {
	if (!Object.prototype.hasOwnProperty.call(labels[sceneId] ?? {}, key)) return null;
	return labels[sceneId][key].coincidentLocation ?? null;
}

export function datingMapVisualDirectionPending(sceneId: string, key: string) {
	return Object.prototype.hasOwnProperty.call(labels[sceneId] ?? {}, key) &&
		labels[sceneId][key].directionPending === true;
}
