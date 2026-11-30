// 스켈레톤 표시 시점 계산(React와 무관한 순수 로직). useLoading 훅이 쓴다.

/** 불러오기가 이 시간 안에 끝나면 스켈레톤을 띄우지 않는다(깜빡임 방지). 프로토타입 A 승인 값. */
export const SKELETON_SHOW_DELAY_MS = 150;
/** 스켈레톤을 한번 띄우면 최소 이 시간 동안 유지한다. 프로토타입 A 승인 값. */
export const SKELETON_MIN_VISIBLE_MS = 300;

/**
 * 불러오기 한 번의 스켈레톤 표시를 관리한다.
 * - start(): 불러오기 시작. showDelay 뒤에도 안 끝났으면 onChange(true)
 * - finish(callback): 불러오기 끝. 스켈레톤이 떠 있었다면 최소 시간을 채운 뒤 onChange(false)와 callback을 부른다
 * - cancel(): 진행 중인 타이머를 모두 멈추고 처음 상태로 돌린다(화면을 떠나거나 조건이 바뀔 때)
 * @param {{ onChange: (visible: boolean) => void, showDelay?: number, minVisible?: number, now?: () => number, setTimer?: typeof setTimeout, clearTimer?: typeof clearTimeout }} options
 */
export function createLoadingController({
  onChange,
  showDelay = SKELETON_SHOW_DELAY_MS,
  minVisible = SKELETON_MIN_VISIBLE_MS,
  now = () => Date.now(),
  setTimer = setTimeout,
  clearTimer = clearTimeout,
}) {
  let showTimer = null;
  let hideTimer = null;
  let shownAt = 0;
  let visible = false;

  const clearAll = () => {
    if (showTimer) clearTimer(showTimer);
    if (hideTimer) clearTimer(hideTimer);
    showTimer = null;
    hideTimer = null;
  };

  return {
    start() {
      clearAll();
      if (visible) return; // 이미 떠 있으면 그대로 둔다
      showTimer = setTimer(() => {
        showTimer = null;
        visible = true;
        shownAt = now();
        onChange(true);
      }, showDelay);
    },
    finish(callback = () => {}) {
      if (showTimer) {
        clearTimer(showTimer);
        showTimer = null;
      }
      if (!visible) {
        callback();
        return;
      }
      const wait = Math.max(0, minVisible - (now() - shownAt));
      hideTimer = setTimer(() => {
        hideTimer = null;
        visible = false;
        onChange(false);
        callback();
      }, wait);
    },
    cancel() {
      clearAll();
      visible = false;
    },
  };
}
