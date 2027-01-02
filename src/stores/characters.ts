import { readonly, shallowRef } from "vue";
import { defineStore } from "pinia";
import { Character, LocalizedName } from "../types/character";
import { useI18n } from "vue-i18n"
import { useLogger } from "../composables/useLogger";
import { useAssetLibraryStore } from "./assetLibrary";
import { compareCatalogVersions, loadLatestCharacterCatalog } from "../utils/characterCatalog";

type DatingMap = Record<string, string>;

export const useCharactersStore = defineStore("characters", () => {
	const { logMessage } = useLogger();
	const { locale } = useI18n()
	const library = useAssetLibraryStore()

	const characters = shallowRef<Character[]>([]);
	const datingMap = shallowRef<DatingMap>({});
	let loadGeneration = 0;
	let displayDirectory: string | null | undefined
	let displayVersion: string | undefined

	function getLocalizedName(names: LocalizedName) {
		const language: Record<string, keyof LocalizedName> = {
			en_US: "en", zh_CN: "cn", ja_JP: "jp", ko_KR: "kr", zh_TW: "tw",
		}
		return names[language[locale.value] ?? "en"] || names.en
	}

	function getCharacterById(id: string) {
		return characters.value.find((char) => char.id === id);
	}

	function getCharacterByDatingId(id: string) {
		return characters.value.find((char) => char.dating_id === id);
	}

	function getCharacterIdByDatingId(id: string) {
		return datingMap.value[id];
	}

	async function loadCharacters() {
		const generation = ++loadGeneration;
		const directory = library.rootDirectory
		if (directory !== displayDirectory) {
			displayDirectory = directory
			displayVersion = undefined
		}
		await library.ready()
		if (generation !== loadGeneration) return
		await loadLatestCharacterCatalog<Character>(
			[library.localUrl("characters.json"), `${import.meta.env.BASE_URL}data/characters.json`],
			async url => {
				const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15000) })
				if (!response.ok) throw new Error(`HTTP ${response.status}`)
				return response.json()
			},
			data => {
				if (generation !== loadGeneration) return
				if (displayVersion && compareCatalogVersions(data.version, displayVersion) < 0) return
				displayVersion = data.version
				characters.value = data.characters
				datingMap.value = data.dating
			},
			(url, error) => {
				if (generation !== loadGeneration) return
				logMessage(`Could not read character catalog from ${url}: ${error}`, "warning")
			},
		)
	}

	return {
		characters: readonly(characters),
		loadCharacters,
		getCharacterById,
		getLocalizedName,
		getCharacterIdByDatingId,
		getCharacterByDatingId,
	};
});
