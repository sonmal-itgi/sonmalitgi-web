// Classic Worker: MediaPipe WASM 로더의 importScripts 호환성을 유지한다.
// 설치한 JS/WASM 버전과 동일한 공식 배포 파일만 사용한다.
importScripts('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2/vision_bundle.js');
async function createLandmarker(delegate, modelUrl) {
  const files = await Vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2/wasm');
  return Vision.HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: modelUrl, delegate }, runningMode: 'VIDEO', numHands: 2,
    minHandDetectionConfidence: .5, minHandPresenceConfidence: .5, minTrackingConfidence: .5,
  });
}
let mirror = false, mirrorCanvas, model, poseModel, lastPoseAt = -Infinity, poseLandmarks = [];
async function createPose(delegate) {
  const files = await Vision.FilesetResolver.forVisionTasks('https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2/wasm');
  return Vision.PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task', delegate },
    runningMode: 'VIDEO', numPoses: 1,
  });
}
self.onmessage = async ({ data }) => {
  if (data.type === 'init') {
    mirror = Boolean(data.mirror);
    try {
      try { model = await createLandmarker('GPU', data.modelUrl); }
      catch { model = await createLandmarker('CPU', data.modelUrl); }
      if (data.body) {
        try { poseModel = await createPose('GPU'); }
        catch { poseModel = await createPose('CPU'); }
      }
      self.postMessage({ type: 'ready' });
    } catch (error) { self.postMessage({ type: 'error', message: error.message }); }
    return;
  }
  if (data.type === 'frame') {
    try {
      let input = data.bitmap;
      if (mirror) {
        if (!mirrorCanvas || mirrorCanvas.width !== data.bitmap.width || mirrorCanvas.height !== data.bitmap.height)
          mirrorCanvas = new OffscreenCanvas(data.bitmap.width, data.bitmap.height);
        const ctx = mirrorCanvas.getContext('2d');
        ctx.setTransform(-1, 0, 0, 1, mirrorCanvas.width, 0);
        ctx.drawImage(data.bitmap, 0, 0);
        input = mirrorCanvas;
      }
      const result = model.detectForVideo(input, data.timestamp);
      if (mirror) result.mirrored = true;
      if (poseModel) {
        if (data.timestamp - lastPoseAt >= 125) {
          poseLandmarks = poseModel.detectForVideo(data.bitmap, data.timestamp).landmarks;
          lastPoseAt = data.timestamp;
        }
        result.poseLandmarks = poseLandmarks;
        result.imageWidth = data.bitmap.width;
        result.imageHeight = data.bitmap.height;
      }
      self.postMessage({ type: 'result', result });
    } catch (error) { self.postMessage({ type: 'error', message: error.message }); }
    finally { data.bitmap.close(); }
  }
};
