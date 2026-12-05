import type { DatingPoint, DatingScene } from "../types/dating";

function restoreDating23Tool14(scene: DatingScene) {
	if (scene.points.some(point => point.group === 3 && point.id === 27 && point.tool === 14)) return;

	const corners = [[-500, -2500], [-500, 2500], [500, 2500], [500, -2500]];
	const targetLeft = [[-2760, -2304], [-2760, 2696], [-1260, 2696], [-1260, -2304]];
	const targetRight = [[1253, -2294], [1253, 2706], [2753, 2706], [2753, -2294]];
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
		destinations: [
			{ bone: "idle3", corners: targetLeft },
			{ bone: "idle3", corners: targetRight },
		],
		zone: {
			bone: "idle3",
			corners: [[-2465, -2301], [-2465, 2699], [2535, 2699], [2535, -2301]],
		},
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
	if (sceneId === "illust_dating23") restoreDating23Tool14(data.scene);
	return data.scene;
}
