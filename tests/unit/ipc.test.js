// 단계 2 검사: IPC 결과 봉투와 검사용 설정.
import { describe, expect, it } from 'vitest';
import { readTestOptions } from '../../src/main/ipc/register.js';
import {
  NotFoundError,
  unwrapResult,
  ValidationError,
  wrapResult,
} from '../../src/shared/ipc-result.js';

describe('wrapResult / unwrapResult', () => {
  it('성공 값을 그대로 돌려준다', async () => {
    const r = await wrapResult(() => ({ a: 1 }));
    expect(r).toEqual({ ok: true, data: { a: 1 } });
    expect(unwrapResult(r)).toEqual({ a: 1 });
  });

  it('입력 검사 오류는 코드와 칸별 안내를 유지한다', async () => {
    const r = await wrapResult(() => {
      throw new ValidationError({ title: '제목을 적어 주세요.' });
    });
    expect(r).toEqual({
      ok: false,
      error: {
        code: 'VALIDATION',
        message: '제목을 적어 주세요.',
        fields: { title: '제목을 적어 주세요.' },
      },
    });
    const err = (() => {
      try {
        unwrapResult(r);
      } catch (e) {
        return e;
      }
    })();
    expect(err.code).toBe('VALIDATION');
    expect(err.fields).toEqual({ title: '제목을 적어 주세요.' });
  });

  it('비동기 오류와 일반 오류도 봉투에 담는다', async () => {
    const r1 = await wrapResult(async () => {
      throw new NotFoundError('업무를 찾을 수 없습니다.');
    });
    expect(r1.error.code).toBe('NOT_FOUND');
    const r2 = await wrapResult(() => {
      throw new Error('x');
    });
    expect(r2.error).toEqual({ code: 'INTERNAL', message: 'x' });
  });
});

describe('readTestOptions', () => {
  const env = { MY_SCHEDULE_TEST_IPC_DELAY_MS: '800', MY_SCHEDULE_TEST_IPC_FAIL: 'a:b, c:d' };

  it('개발·검사 실행에서는 값을 읽는다', () => {
    const o = readTestOptions(env, false);
    expect(o.delayMs).toBe(800);
    expect([...o.failChannels]).toEqual(['a:b', 'c:d']);
  });

  it('설치본에서는 항상 끈다', () => {
    const o = readTestOptions(env, true);
    expect(o.delayMs).toBe(0);
    expect(o.failChannels.size).toBe(0);
  });

  it('잘못된 값은 무시한다', () => {
    expect(readTestOptions({ MY_SCHEDULE_TEST_IPC_DELAY_MS: 'abc' }, false).delayMs).toBe(0);
  });
});
