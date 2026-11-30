// 설정 "업데이트 확인" 상태 전환 검사.
import { describe, expect, it } from 'vitest';
import { UPDATE_INITIAL, updateReducer } from '../../../src/renderer/state/update-state.js';

const run = (actions, from = UPDATE_INITIAL) => actions.reduce(updateReducer, from);
const available = { status: 'available', current: 'v0.1.0', latest: 'v0.1.1', canInstall: true };

describe('updateReducer', () => {
  it('확인 → 최신 / 개발 실행', () => {
    expect(run([{ type: 'check' }])).toEqual({ phase: 'checking' });
    expect(
      run([
        { type: 'check' },
        { type: 'checked', result: { status: 'latest', current: 'v0.1.0' } },
      ]),
    ).toMatchObject({ phase: 'latest', current: 'v0.1.0' });
    expect(
      run([{ type: 'check' }, { type: 'checked', result: { status: 'dev', current: 'v0.1.0' } }]),
    ).toMatchObject({ phase: 'dev' });
  });

  it('새 버전 → 예 → 받기 진행률(뒤로 가지 않음) → 다 받음 → 설치 중', () => {
    const s = run([
      { type: 'check' },
      { type: 'checked', result: available },
      { type: 'confirm' },
      { type: 'progress', percent: 40, transferred: 400, total: 1000 },
      { type: 'progress', percent: 30 },
    ]);
    expect(s).toMatchObject({ phase: 'downloading', percent: 40, transferred: 400, total: 1000 });
    expect(run([{ type: 'downloaded' }], s)).toMatchObject({ phase: 'installing', percent: 100 });
  });

  it('아니요는 처음으로, 실패·취소도 처음으로(설치 중에는 그대로)', () => {
    const shown = run([{ type: 'check' }, { type: 'checked', result: available }]);
    expect(run([{ type: 'dismiss' }], shown)).toEqual(UPDATE_INITIAL);
    expect(run([{ type: 'confirm' }, { type: 'failed' }], shown)).toEqual(UPDATE_INITIAL);
    expect(run([{ type: 'check' }, { type: 'failed' }])).toEqual(UPDATE_INITIAL);
    const installing = { phase: 'installing' };
    expect(run([{ type: 'failed' }], installing)).toBe(installing);
  });

  it('앱 안 설치가 안 되면(Mac) 예로 받지 않는다', () => {
    const mac = run([
      { type: 'check' },
      { type: 'checked', result: { ...available, canInstall: false } },
    ]);
    expect(run([{ type: 'confirm' }], mac)).toBe(mac);
  });

  it('받는 중에는 다시 확인하지 않고, 엉뚱한 때 온 결과·진행률은 무시한다', () => {
    const downloading = { phase: 'downloading', percent: 10 };
    expect(run([{ type: 'check' }], downloading)).toBe(downloading);
    expect(run([{ type: 'checked', result: available }])).toEqual(UPDATE_INITIAL);
    expect(run([{ type: 'progress', percent: 50 }])).toEqual(UPDATE_INITIAL);
  });
});
