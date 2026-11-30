// 일정 상세 양식: 오류(화면·메인)를 칸별로 나누는 검사.
import { describe, expect, it } from 'vitest';
import { formErrors } from '../../../src/renderer/components/TaskDetail.jsx';

describe('formErrors', () => {
  it('메인의 칸별 오류를 해당 칸으로', () => {
    expect(
      formErrors({ message: 'm', fields: { projectId: '프로젝트를 찾을 수 없습니다.' } }),
    ).toEqual({
      projectId: '프로젝트를 찾을 수 없습니다.',
    });
    expect(formErrors({ fields: { title: 't', tagIds: 'g', status: 's' } })).toEqual({
      title: 't',
      tagIds: 'g',
      status: 's',
    });
  });

  it('칸이 없는 오류는 양식 아래 일반 오류로 모은다', () => {
    expect(formErrors({ fields: { title: 't', id: '휴지통에 있는 일정이 아닙니다.' } })).toEqual({
      title: 't',
      _: '휴지통에 있는 일정이 아닙니다.',
    });
  });

  it('칸 정보가 없으면 메시지를 일반 오류로', () => {
    expect(formErrors({ message: '일정을 찾을 수 없습니다.' })).toEqual({
      _: '일정을 찾을 수 없습니다.',
    });
    expect(formErrors({ message: 'x', fields: {} })).toEqual({ _: 'x' });
    expect(formErrors(undefined)).toEqual({ _: '저장하지 못했습니다.' });
  });
});
