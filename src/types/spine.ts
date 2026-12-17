import type { SpineRuntime } from "../utils/spineRuntime";

export interface AnimationSequence {
  name: string;
  steps: { animation: string; delay: number; duration: number | null; loop?: boolean }[][];
}

export interface SpineUrlPart {
  id?: string;
  label?: string;
  skeletonFilename?: string;
  skeletonUrl: string;
  atlasUrl: string;
  skeletonUrlFallback?: string;
  atlasUrlFallback?: string;
}

export interface PreviewPartInfo {
  index: number;
  label: string;
  partNumber?: number | null;
  skeletonStem: string;
  sourcePath?: string;
}

export type SpineSource =
  | { type: "folder"; path: string; paths?: readonly string[] }
  | {
      type: "url";
      initialAnimation?: string;
      skeletonUrl: string;
      atlasUrl: string;
      skeletonUrlFallback?: string;
      atlasUrlFallback?: string;
      parts?: readonly SpineUrlPart[];
    };
export interface SpineAssetsData {
    modType?: string | null,
    modId?: string | null,
    skeletonFilename: string;
    atlasFilename: string;
    rawData?: Record<string, string>;
}

export interface SpinePlayer {
    spineRuntime: SpineRuntime;
    spineAssets: SpineAssetsData;
    dispose: () => void;
    play: () => void;
    pause: () => void;
    skeleton: any;
    sceneRenderer: any;
    config: any;
    bg: any;
    animationState: any;
    canvas: HTMLCanvasElement;
    setAnimation: (animation: string, loop: boolean) => void;
    addAnimation: () => void;
    draw: () => void;
}


export type LoadStepState = "pending" | "loading" | "done" | "error";

export interface LoadStep {
	key: string;
	name: string;
	state: LoadStepState;
	loaded?: number;
	total?: number;
}

export interface AudioAsset {
  relativePath: string;
  fileName: string;
}
