// 사이드바 프로젝트를 키보드로 한 칸 옮길 곳을 정한다(마우스 끌기의 키보드 대안).
// 순서: 섹션들(사이드바 순서) → 섹션 없음. 목록 끝에서 더 가면 이웃 섹션(또는 섹션 없음)으로 넘어간다.
// 돌려주는 sectionId·beforeId는 끌어 놓기와 같은 window.api.projects.move 인자다(beforeId null = 그 묶음 끝).

/**
 * @typedef {{ sectionId: string | null, beforeId: string | null, index: number, containerName: string }} MoveTarget
 */

/**
 * @param {Array<{ id: string, sectionId?: string | null }>} projects 사이드바 순서대로
 * @param {Array<{ id: string, name: string }>} sections 사이드바 순서대로
 * @param {string} id 옮길 프로젝트
 * @param {-1 | 1} dir -1이면 위로, 1이면 아래로
 * @returns {MoveTarget | null} 더 갈 곳이 없으면 null
 * - index: 옮긴 뒤 그 묶음 안에서의 순번(0부터)
 * - containerName: 옮긴 뒤 묶음 이름(섹션 이름 또는 "섹션 없음")
 */
export function keyboardMoveTarget(projects, sections, id, dir) {
  const containers = [
    ...sections.map((s) => ({ sectionId: s.id, name: s.name })),
    { sectionId: null, name: '섹션 없음' },
  ].map((c) => ({ ...c, items: projects.filter((p) => (p.sectionId ?? null) === c.sectionId) }));
  const ci = containers.findIndex((c) => c.items.some((p) => p.id === id));
  if (ci < 0) return null;
  const { items } = containers[ci];
  const i = items.findIndex((p) => p.id === id);
  const at = (c, beforeId, index) => ({
    sectionId: c.sectionId,
    beforeId,
    index,
    containerName: c.name,
  });

  if (dir < 0) {
    if (i > 0) return at(containers[ci], items[i - 1].id, i - 1);
    if (ci > 0) {
      const prev = containers[ci - 1];
      return at(prev, null, prev.items.length);
    }
    return null;
  }
  if (i < items.length - 1) return at(containers[ci], items[i + 2]?.id ?? null, i + 1);
  if (ci < containers.length - 1) {
    const next = containers[ci + 1];
    return at(next, next.items[0]?.id ?? null, 0);
  }
  return null;
}
