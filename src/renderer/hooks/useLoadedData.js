// 데이터를 불러오며 스켈레톤 표시 여부를 함께 관리하는 훅.
import { useCallback, useEffect, useState } from 'react';
import { fromIpcError } from '../../shared/ipc-result.js';
import { createLoadingController } from './loading-controller.js';

/**
 * @template T
 * @param {() => Promise<T>} fetcher 데이터를 가져오는 함수
 * @param {unknown[]} deps 다시 불러올 조건
 * @returns {{ data: T | undefined, error: Error | null, showSkeleton: boolean, loaded: boolean, reload: () => void }}
 */
export function useLoadedData(fetcher, deps) {
  const [data, setData] = useState(undefined);
  const [error, setError] = useState(null);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    // 불러오기마다 새 컨트롤러를 쓴다. 조건이 바뀌면 이전 것은 cancel된다.
    const controller = createLoadingController({ onChange: setShowSkeleton });
    controller.start();
    fetcher().then(
      (value) =>
        controller.finish(() => {
          if (!alive) return;
          setData(value);
          setError(null);
          setLoaded(true);
        }),
      (err) =>
        controller.finish(() => {
          if (!alive) return;
          setError(fromIpcError(err));
          setLoaded(true);
        }),
    );
    return () => {
      alive = false;
      controller.cancel();
      setShowSkeleton(false);
    };
    // fetcher는 deps로 바뀜을 알린다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  return { data, error, showSkeleton, loaded, reload };
}
