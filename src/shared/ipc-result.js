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
 * 봉투의 오류 정보를 화면으로 넘길 모양으로 만든다.
 * contextBridge는 Error 객체를 건널 때 message만 남기고 code·fields 같은 추가 속성을 버린다.
 * 그래서 preload는 Error 대신 이 보통 객체를 던진다(보통 객체는 속성째 복사된다).
 * 화면은 catch에서 err.message·err.code·err.fields를 그대로 쓰면 되고, Error가 꼭 필요하면 fromIpcError로 바꾼다.
 * @param {{ code?: string, message?: string, fields?: Record<string, string> } | undefined} info
 * @returns {{ name: 'IpcError', code: string, message: string, fields?: Record<string, string> }}
 */
export function toIpcError(info) {
  return {
    name: 'IpcError',
    code: typeof info?.code === 'string' ? info.code : 'INTERNAL',
    message: typeof info?.message === 'string' ? info.message : '응답이 올바르지 않습니다.',
    ...(info?.fields && typeof info.fields === 'object' ? { fields: { ...info.fields } } : {}),
  };
}

/**
 * 화면 쪽: 넘어온 오류(toIpcError 모양·Error·그 밖)를 code가 붙은 Error로 바꾼다.
 * @param {unknown} err
 * @returns {Error & { code: string, fields?: Record<string, string> }}
 */
export function fromIpcError(err) {
  const e = /** @type {any} */ (err);
  if (err instanceof Error && typeof e.code === 'string') return /** @type {any} */ (err);
  const out = /** @type {any} */ (
    new Error(typeof e?.message === 'string' ? e.message : String(err))
  );
  out.name = typeof e?.name === 'string' ? e.name : 'Error';
  out.code = typeof e?.code === 'string' ? e.code : 'INTERNAL';
  if (e?.fields && typeof e.fields === 'object') out.fields = { ...e.fields };
  return out;
}

/**
 * 봉투를 풀어 데이터를 돌려주거나 오류(toIpcError 모양)를 던진다. preload가 쓴다.
 * @param {{ ok: boolean, data?: unknown, error?: { code: string, message: string, fields?: Record<string, string> } }} result
 * @returns {unknown}
 */
export function unwrapResult(result) {
  if (result?.ok) return result.data;
  throw toIpcError(result?.error);
}
