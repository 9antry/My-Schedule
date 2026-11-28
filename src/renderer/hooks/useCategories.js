// 프로젝트·태그 목록. 데이터가 바뀔 때마다 다시 불러온다.
import { useMemo } from 'react';
import { useAppState } from '../state/AppState.jsx';
import { useLoadedData } from './useLoadedData.js';

/**
 * @returns {{ projects: any[], tags: any[], sections: any[], tagNames: Record<string, string>, loaded: boolean, showSkeleton: boolean, error: Error | null }}
 */
export function useCategories() {
  const { dataVersion } = useAppState();
  const { data, loaded, showSkeleton, error } = useLoadedData(
    () =>
      Promise.all([window.api.projects.list(), window.api.tags.list(), window.api.sections.list()]),
    [dataVersion],
  );
  return useMemo(() => {
    const [projects = [], tags = [], sections = []] = data || [];
    return {
      projects,
      tags,
      sections,
      tagNames: Object.fromEntries(tags.map((t) => [t.id, t.name])),
      loaded,
      showSkeleton,
      error,
    };
  }, [data, loaded, showSkeleton, error]);
}
