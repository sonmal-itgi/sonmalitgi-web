// 서버의 상태/표현 ID는 판정과 기록에만 사용하고 화면에는 학습자용 문구를 표시한다.
export function signLabel(value, names, fallback = '') {
  return names.get(value) || (typeof value === 'string' && /^[가-힣0-9\s/·]+$/u.test(value) ? value : fallback);
}
export function evaluationCopy(result) {
  const final = result?.type === 'final';
  if (result?.result === 'PASS') return { title: '평가 결과 · 통과', message: '잘했어요! 목표 표현을 완성했어요.' };
  if (result?.result === 'CAPTURE_ERROR') return { title: final ? '동작을 확인하지 못했어요' : '동작을 확인하고 있어요', message: '' };
  if (final) return { title: '평가 결과 · 다시 도전', message: '아직 표현을 충분히 확인하지 못했어요. 기준 영상을 보고 다시 도전해 보세요.' };
  if (result?.count_mode === 'sentences') return { title: '동작을 확인하고 있어요', message: '' };
  if (result?.count_mode === 'performances') return { title: result.waiting_for_reset ? '한 번 더 표현해 볼까요?' : '동작을 확인하고 있어요', message: '' };
  if (result?.result === 'FAIL') return { title: '다시 표현해 볼까요?', message: '다른 표현으로 인식됐어요. 기준 영상을 확인하고 다시 표현해 주세요.' };
  return { title: '동작을 확인하고 있어요', message: '같은 표현을 잠시 유지해 주세요.' };
}
export function recognitionError(code) {
  if (code === 'UNSUPPORTED_TARGET' || code === 'MODEL_NOT_READY') return '이 표현의 평가는 아직 준비 중이에요. 다른 표현을 연습해 주세요.';
  return '동작을 분석하지 못했어요. 잠시 후 다시 시작해 주세요.';
}
