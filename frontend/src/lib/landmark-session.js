import { createLiveLandmarker } from './live-landmarker.js';

// 카메라 권한 대기 중에도 준비하고, 취소 후 준비된 Worker도 해제한다.
export function prepareSessionLandmarker(session, options, create = createLiveLandmarker) {
  return create(options).then(model => {
    if (session.closed) { model.close(); return null; }
    session.landmarker = model;
    return model;
  }, error => {
    // 카메라 요청이 먼저 실패해도 처리되지 않은 Promise 거부를 만들지 않는다.
    session.landmarkerError = error;
    return null;
  });
}

export function canSendLandmarks(session, socket, timestamp, maxInFlight = 2) {
  // 8fps와 최신 프레임만 보내는 방식은 유지한다. 고급은 실측 응답 P95 약353ms를 3칸으로 수용한다.
  return session.inFlight < maxInFlight && socket.bufferedAmount <= 150000 &&
    timestamp - session.lastSentAt >= 125;
}
