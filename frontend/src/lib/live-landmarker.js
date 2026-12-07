// 처리 중에는 새 프레임을 버린다. 추론 큐와 메인 스레드 동기 추론을 만들지 않는다.
export async function createLiveLandmarker({ body = false, mirror = false } = {}) {
  const worker = new Worker(new URL('./landmark.worker.js', import.meta.url));
  let closed = false, busy = false, pending = null;
  let resolveReady, rejectReady;
  const ready = new Promise((resolve, reject) => { resolveReady = resolve; rejectReady = reject; });
  const fail = error => {
    rejectReady(error);
    pending?.reject(error); pending = null;
    busy = false;
  };
  worker.onmessage = ({ data }) => {
    if (data.type === 'ready') resolveReady();
    else if (data.type === 'error') fail(new Error(data.message));
    else if (data.type === 'result') {
      busy = false;
      pending?.resolve(data.result); pending = null;
    }
  };
  worker.onerror = event => fail(new Error(event.message || '손 검출 Worker 오류'));
  const timeout = setTimeout(() => fail(new Error('손 검출 모델 준비 시간이 초과됐습니다.')), 30000);
  worker.postMessage({ type: 'init', body, mirror, modelUrl: import.meta.env?.VITE_MEDIAPIPE_MODEL_URL || 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task' });
  try { await ready; }
  catch (error) { worker.terminate(); throw error; }
  finally { clearTimeout(timeout); }
  return {
    async detectForVideo(video, timestamp) {
      if (closed || busy) return null;
      busy = true;
      let bitmap;
      try {
        bitmap = await createImageBitmap(video);
        if (closed) { bitmap.close(); busy = false; return null; }
        return await new Promise((resolve, reject) => {
          pending = { resolve, reject };
          worker.postMessage({ type: 'frame', bitmap, timestamp }, [bitmap]);
        });
      } catch (error) { bitmap?.close(); pending = null; busy = false; throw error; }
    },
    close() {
      closed = true; worker.terminate();
      pending?.resolve(null); pending = null;
    },
  };
}

export function clearStaleOverlay(canvas, lastDrawnAt, now) {
  if (canvas && now - lastDrawnAt > MAX_OVERLAY_AGE_MS) {
    canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height);
  }
}

// 수신 시점이 오래된 좌표를 현재 손 위치처럼 표시하지 않는다.
export const MAX_OVERLAY_AGE_MS = 90;
export function isFreshOverlay(capturedAt, now) {
  return Number.isFinite(capturedAt) && now >= capturedAt && now - capturedAt <= MAX_OVERLAY_AGE_MS;
}

// 영상 프레임 도착에 맞춰 처리한다. 느린 추론 중 들어온 프레임은 큐에 쌓지 않는다.
export function startVideoFrameLoop(video, processFrame, { onTick = () => {}, onError = () => {} } = {}) {
  let stopped = false, busy = false, frameHandle, paintHandle, lastVideoTime = -1;
  const nativeVideoFrames = typeof video.requestVideoFrameCallback === 'function';
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (nativeVideoFrames) video.cancelVideoFrameCallback(frameHandle);
    else cancelAnimationFrame(frameHandle);
    cancelAnimationFrame(paintHandle);
  };
  const schedule = () => {
    frameHandle = nativeVideoFrames ? video.requestVideoFrameCallback(tick) : requestAnimationFrame(tick);
  };
  const tick = () => {
    if (stopped) return;
    schedule();
    if (busy || video.readyState < 2 || video.currentTime === lastVideoTime) return;
    lastVideoTime = video.currentTime;
    busy = true;
    const capturedAt = performance.now();
    void (async () => {
      try { await processFrame(capturedAt); }
      catch (error) { stop(); onError(error); }
      finally { busy = false; }
    })();
  };
  const paint = () => {
    if (stopped) return;
    try { onTick(performance.now()); }
    catch (error) { stop(); onError(error); return; }
    paintHandle = requestAnimationFrame(paint);
  };
  schedule();
  paintHandle = requestAnimationFrame(paint);
  return stop;
}
