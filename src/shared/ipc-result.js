// IPC 결과 봉투. 메인은 성공·실패를 이 모양으로 돌려주고, preload가 풀어서 화면에 넘긴다.
// Electron이 오류 객체를 그대로 넘기지 않아(메시지가 바뀜) 직접 봉투에 담는다.

/** 입력 검사 실패 오류. `fields`에 칸별 안내가 들어 있다. */
export class ValidationError extends Error {
  /**
   * @param {Record<string, string>} fields 칸 이름 → 안내 문구
   */
  constructor(fields) {
    super(Object.values(fields)[0] || '입력값을 확인해 주세요.');
    this.name = 'ValidationError';
    this.code = 'VALIDATION';
    this.fields = fields;
  }
}

/** 찾는 데이터가 없을 때의 오류. */
export class NotFoundError extends Error {
  /** @param {string} message */
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
    this.code = 'NOT_FOUND';
  }
}

/**
 * 처리 결과를 봉투에 담는다.
 * @param {() => unknown | Promise<unknown>} fn
 * @returns {Promise<{ ok: true, data: unknown } | { ok: false, error: { code: string, message: string, fields?: Record<string, string> } }>}
 */
export async function wrapResult(fn) {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    return {
      ok: false,
      error: {
        code: err?.code && typeof err.code === 'string' ? err.code : 'INTERNAL',
        message: err?.message || '알 수 없는 오류가 났습니다.',
        ...(err?.fields ? { fields: err.fields } : {}),
      },
    };
  }
}

/**
 * 봉투를 풀어 데이터를 돌려주거나 오류를 던진다.
 * @param {{ ok: boolean, data?: unknown, error?: { code: string, message: string, fields?: Record<string, string> } }} result
 * @returns {unknown}
 */
export function unwrapResult(result) {
  if (result?.ok) return result.data;
  const info = result?.error || { code: 'INTERNAL', message: '응답이 올바르지 않습니다.' };
  const err = new Error(info.message);
  err.code = info.code;
  if (info.fields) err.fields = info.fields;
  throw err;
}
