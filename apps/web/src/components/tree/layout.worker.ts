/// <reference lib="webworker" />
import type { TreePayload } from '@family-tree/shared/pure';
import { type LayoutInput, type LayoutResult, layoutTree } from '@family-tree/tree-layout';

export interface LayoutRequest {
  id: number;
  payload: TreePayload;
  input: LayoutInput;
}

export interface LayoutResponse {
  id: number;
  result?: LayoutResult;
  error?: string;
}

/** 配置の計算はWeb Workerで行い、画面を固めない（要件 8章）。 */
self.onmessage = (event: MessageEvent<LayoutRequest>) => {
  const { id, payload, input } = event.data;
  try {
    const result = layoutTree(payload, input);
    (self as unknown as Worker).postMessage({ id, result } satisfies LayoutResponse);
  } catch (error) {
    (self as unknown as Worker).postMessage({
      id,
      error: error instanceof Error ? error.message : String(error),
    } satisfies LayoutResponse);
  }
};
