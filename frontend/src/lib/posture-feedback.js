// 단일 정상 판정으로 교정 문구를 지우지 않는다. 실제 판정이 연속으로 회복됐을 때만 숨긴다.
export function createPostureFeedback() {
  let visible = null, clearSince = null, lastReceived = -Infinity;
  const clear = () => { visible = null; clearSince = null; lastReceived = -Infinity; return null; };
  const current = now => now - lastReceived > 1500 ? clear() : visible;
  return {
    clear, current,
    update(posture, now) {
      current(now);
      if (!posture || ['insufficient_landmarks', 'not_evaluated'].includes(posture.status)) return clear();
      lastReceived = now;
      if (posture.status === 'correction_needed' && posture.feedback?.[0]) {
        visible = { message: posture.feedback[0] };
        clearSince = null;
      } else if (posture.status === 'within_reference') {
        clearSince ??= now;
        if (now - clearSince >= 1200) visible = null;
      } else return clear();
      return visible;
    },
  };
}
