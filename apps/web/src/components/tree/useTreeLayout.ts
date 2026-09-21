import type { TreePayload } from '@family-tree/shared/pure';
import { type LayoutInput, type LayoutResult, layoutTree } from '@family-tree/tree-layout';
import { useEffect, useRef, useState } from 'react';
import type { LayoutRequest, LayoutResponse } from './layout.worker.js';

interface State {
  result: LayoutResult | null;
  calculating: boolean;
  error: string | null;
}

/**
 * 家系図の座標を計算する。重い計算はWorkerに投げ、
 * Workerが使えない環境（古いブラウザ・テスト）では同じ関数をその場で呼ぶ。
 */
export function useTreeLayout(payload: TreePayload | undefined, input: LayoutInput): State {
  const [state, setState] = useState<State>({ result: null, calculating: false, error: null });
  const workerRef = useRef<Worker | null>(null);
  const requestId = useRef(0);
  const inputKey = JSON.stringify(input);

  useEffect(() => {
    if (typeof Worker === 'undefined') return;
    const worker = new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<LayoutResponse>) => {
      if (event.data.id !== requestId.current) return; // 古い計算結果は捨てる
      setState({
        result: event.data.result ?? null,
        calculating: false,
        error: event.data.error ?? null,
      });
    };
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!payload) return;
    const parsedInput = JSON.parse(inputKey) as LayoutInput;
    const id = ++requestId.current;
    const worker = workerRef.current;
    if (!worker) {
      try {
        setState({ result: layoutTree(payload, parsedInput), calculating: false, error: null });
      } catch (error) {
        setState({ result: null, calculating: false, error: String(error) });
      }
      return;
    }
    setState((previous) => ({ ...previous, calculating: true }));
    worker.postMessage({ id, payload, input: parsedInput } satisfies LayoutRequest);
  }, [payload, inputKey]);

  return state;
}
