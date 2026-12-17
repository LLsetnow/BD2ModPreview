import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { datingMapVisualLabel } from "../src/utils/datingMapVisualLabels.ts";
import data from "../src/data/dating-map-visual-labels.json" with { type: "json" };
import { loadDatingScene } from "../src/utils/datingScenes.ts";
import review from "../scripts/dating-map-frame-review.json" with { type: "json" };

test("all assigned visual labels have four locales and retain scene/key isolation", () => {
	assert.equal(Object.keys(data).length, 23);
	const locales = ["zh-CN", "en-US", "ja-JP", "ko-KR"];
	for (const [scene, labels] of Object.entries(data)) {
		for (const [key, words] of Object.entries(labels)) {
			assert.deepEqual(Object.keys(words).filter(key => key !== "directionPending" && key !== "coincidentLocation").sort(), [...locales].sort());
			for (const locale of locales) {
				assert.ok(words[locale].trim(), scene + ":" + key + ":" + locale);
				assert.equal(datingMapVisualLabel(scene, key, locale.replace("-", "_")), words[locale]);
			}
			assert.equal(datingMapVisualLabel("illust_dating24", key, "zh-CN"), null);
		}
		assert.equal(datingMapVisualLabel(scene, "__proto__", "zh-CN"), null);
		for (const [key, entry] of Object.entries(review[scene] ?? {})) {
			if (!entry.term) assert.equal(datingMapVisualLabel(scene, key, "zh-CN"), null, scene + ":" + key);
		}
	}
});

const root = path.resolve(process.env.BD2_ASSET_ROOT ?? "../Brown-Dust-2-Asset");
const canCheck = fs.existsSync(path.join(root, "audio", "dating", "illust_dating1.json"));
test("named and manually reviewed keys exist in the matching source scene and stage/tool", {
	skip: !canCheck ? "asset checkout unavailable" : false,
}, async () => {
	for (const [scene, values] of Object.entries(data)) {
		const raw = fs.readFileSync(path.join(root, "audio", "dating", scene + ".json"));
		const source = await loadDatingScene("data:application/json;base64," + raw.toString("base64"), scene, new AbortController().signal);
		assert.ok(source);
		for (const key of Object.keys(values)) assert.ok(source.points.find(point => point.key === key), scene + ":" + key);
		for (const [key, entry] of Object.entries(review[scene] ?? {})) {
			const point = source.points.find(point => point.key === key);
			assert.ok(point && point.group === entry.stage && point.tool === entry.tool, scene + ":" + key);
		}
	}
});

test("verified sides use the character's anatomy, not the camera", () => {
	const zh = JSON.parse(fs.readFileSync(new URL("../src/locales/zh-CN.json", import.meta.url), "utf8"));
	assert.equal(zh.datingMap.points["4"]["3a"], "右臀");
	assert.equal(zh.datingMap.points["4"]["3b"], "左臀");
	assert.match(zh.datingMap.points["4"]["10"], /刘海分支/);
	assert.match(zh.datingMap.points["4"]["17"], /冰淇淋分支/);
	assert.doesNotMatch(JSON.stringify(zh.datingMap.points), /画面[左右]/);
	const one = data.illust_dating1;
	const directionAudit = JSON.parse(fs.readFileSync(new URL("../scripts/dating-map-direction-review.json", import.meta.url), "utf8")).illust_dating1;
	const verified = Object.keys(directionAudit).filter(key => directionAudit[key].stage === 1).map(key => one[key]["zh-CN"]);
	for (const name of ["右胸部", "左胸部", "左袖口", "右袖口", "右靴子上部", "右靴子下部"]) assert.ok(verified.includes(name), name);
});

test("named positions are unique per pose and tool in all four languages", {
	skip: !canCheck ? "asset checkout unavailable" : false,
}, async () => {
	const locales = ["zh-CN", "en-US", "ja-JP", "ko-KR"];
	for (const [id, values] of Object.entries(data)) {
		const raw = fs.readFileSync(path.join(root, "audio", "dating", id + ".json"));
		const scene = await loadDatingScene("data:application/json;base64," + raw.toString("base64"), id, new AbortController().signal);
		const spaces = new Map();
		for (const p of scene.points) {
			const label = values[p.key];
			if (!label) continue;
			assert.notEqual(label.directionPending, true, id + ":" + p.key);
			for (const locale of locales) {
				const scope = [p.group,p.tool,locale].join(":");
				const space = spaces.get(scope) ?? new Map();
				const current = space.get(label[locale]);
				if (current) {
					assert.ok(label.coincidentLocation, id + ":" + p.key + ":" + locale + ":" + label[locale]);
					assert.equal(label.coincidentLocation,current.coincidentLocation);
				} else space.set(label[locale],label);
				spaces.set(scope,space);
			}
		}
	}
	const morphia = data.illust_dating2;
	const raw = fs.readFileSync(path.join(root, "audio/dating/illust_dating2.json"),"utf8");
	const points = JSON.parse(raw).scene.points;
	for (const [id, name] of [[9,"右小腿"],[10,"右脚"],[13,"左小腿"],[14,"左脚"]]) {
		const point = points.find(p => p.group===1 && p.tool===0 && p.id===id);
		assert.equal(morphia[point.key]["zh-CN"],name);
	}
});
