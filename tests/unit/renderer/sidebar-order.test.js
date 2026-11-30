// 사이드바 프로젝트 키보드 순서 바꾸기(Alt+↑·↓) 규칙 검사.
import { describe, expect, it } from 'vitest';
import { keyboardMoveTarget } from '../../../src/renderer/components/sidebar-order.js';

const sections = [
  { id: 's1', name: '총무' },
  { id: 's2', name: '교육' },
];
const projects = [
  { id: 'a', sectionId: 's1' },
  { id: 'b', sectionId: 's1' },
  { id: 'c', sectionId: null },
  { id: 'd', sectionId: null },
];

describe('keyboardMoveTarget', () => {
  it('같은 묶음 안에서 한 칸 위·아래', () => {
    expect(keyboardMoveTarget(projects, sections, 'b', -1)).toEqual({
      sectionId: 's1',
      beforeId: 'a',
      index: 0,
      containerName: '총무',
    });
    expect(keyboardMoveTarget(projects, sections, 'c', 1)).toEqual({
      sectionId: null,
      beforeId: null,
      index: 1,
      containerName: '섹션 없음',
    });
    expect(keyboardMoveTarget(projects, sections, 'a', 1)).toMatchObject({
      beforeId: null,
      index: 1,
    });
  });

  it('묶음 끝에서 더 가면 이웃 섹션으로 넘어간다(빈 섹션 포함)', () => {
    // 총무 맨 아래에서 아래로 → 빈 섹션 "교육"의 처음
    expect(keyboardMoveTarget(projects, sections, 'b', 1)).toEqual({
      sectionId: 's2',
      beforeId: null,
      index: 0,
      containerName: '교육',
    });
    // 섹션 없음 맨 위에서 위로 → 빈 섹션 "교육"의 끝
    expect(keyboardMoveTarget(projects, sections, 'c', -1)).toEqual({
      sectionId: 's2',
      beforeId: null,
      index: 0,
      containerName: '교육',
    });
    // 섹션에서 아래로 나가면 섹션 없음의 맨 앞
    const one = [{ id: 'x', sectionId: 's2' }, ...projects.slice(2)];
    expect(keyboardMoveTarget(one, sections, 'x', 1)).toEqual({
      sectionId: null,
      beforeId: 'c',
      index: 0,
      containerName: '섹션 없음',
    });
  });

  it('맨 위·맨 아래·없는 프로젝트는 null', () => {
    expect(keyboardMoveTarget(projects, sections, 'a', -1)).toBeNull();
    expect(keyboardMoveTarget(projects, sections, 'd', 1)).toBeNull();
    expect(keyboardMoveTarget(projects, sections, 'zz', 1)).toBeNull();
  });

  it('섹션이 없으면 한 목록 안에서만 옮긴다', () => {
    const loose = [{ id: 'p' }, { id: 'q' }];
    expect(keyboardMoveTarget(loose, [], 'q', -1)).toMatchObject({
      sectionId: null,
      beforeId: 'p',
    });
    expect(keyboardMoveTarget(loose, [], 'p', -1)).toBeNull();
  });
});
