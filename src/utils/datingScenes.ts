import type { DatingPoint, DatingScene } from "../types/dating";
import { onlineMetadataCandidates } from "./onlineAssetRevision.ts";

function restoreDating23Tool14(scene: DatingScene) {
	if (scene.points.some(point => point.group === 3 && point.id === 27 && point.tool === 14)) return;

	const corners = [[-500, -2500], [-500, 2500], [500, 2500], [500, -2500]];
	const point: DatingPoint = {
		id: 27,
		key: "1918110050921433625",
		group: 3,
		tool: 14,
		bone: "point3_27_gyro_tool14",
		corners,
		drag: true,
		sourceActionType: 2,
		radius: 900,
		clickMax: 0,
		clickReset: 1,
		random: false,
		animations: ["mix3_27_1"],
		nextGroup: 4,
		motions: ["motion3_27", "motion3_27"],
		collider: corners.map(corner => [...corner]),
		destinations: [],
		zone: null,
		gauge: {
			IsOn: false,
			InteractableMinMaxRange: { x: 0, y: 100 },
			Scores: [],
			LongPressSuccessScore: 0,
			LongPressFailScore: 0,
		},
		hold: { mode: 0, time: 0, loop: [], success: [], fail: [] },
		hidden: { points: [], duration: 5, exclusive: false, reset: false, closeParent: false },
	};
	scene.points.push(point);
}

function restoreDating24Stage3Hold(scene: DatingScene) {
	const point = scene.points.find((entry) => entry.bone === "point3_2_touch");
	if (!point || point.hold?.mode) return;

	// Older exports omit the one-second hold from the original prefab.
	point.hold = { mode: 1, time: 1, loop: [], success: ["mix3_2_1_long"], fail: [] };
}

async function readDatingScene(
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
	if (sceneId === "illust_dating23") restoreDating23Tool14(data.scene);
	if (sceneId === "illust_dating24") restoreDating24Stage3Hold(data.scene);
	return data.scene;
}

export async function loadDatingScene(url: string, sceneId: string, signal: AbortSignal): Promise<DatingScene | null> {
  const candidates = onlineMetadataCandidates(url);
  if (candidates.length === 1) return readDatingScene(url, sceneId, signal);
  let lastError: unknown;
  for (const candidate of candidates) {
    if (signal.aborted) throw signal.reason;
    try {
      const scene = await readDatingScene(candidate, sceneId, AbortSignal.any([signal, AbortSignal.timeout(15000)]));
      if (scene) return scene;
    } catch (error) {
      if (signal.aborted) throw signal.reason;
      lastError = error;
    }
  }
  if (lastError) throw lastError;
  return null;
}
