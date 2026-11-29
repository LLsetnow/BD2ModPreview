import type { DatingScene } from "../types/dating";

export async function loadDatingScene(
	url: string,
	sceneId: string,
	signal: AbortSignal,
): Promise<DatingScene | null> {
	const response = await fetch(url, { signal });
	if (response.status === 404) return null;
	if (!response.ok) throw new Error("Dating scene request failed: " + response.status);

	const data = await response.json();
	if (data?.schemaVersion !== 1 || data.sceneId !== sceneId ||
		!Array.isArray(data.scene?.groups) || !data.scene.groups.length ||
		!Array.isArray(data.scene.points)) {
		throw new Error("Invalid dating scene configuration: " + sceneId);
	}
	return data.scene;
}
