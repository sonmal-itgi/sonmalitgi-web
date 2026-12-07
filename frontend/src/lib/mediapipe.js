import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

// Keep the WASM version identical to the installed JS package.
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.2/wasm';
const MODEL_URL = import.meta.env?.VITE_MEDIAPIPE_MODEL_URL ||
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export async function createLandmarker() {
  const files = await FilesetResolver.forVisionTasks(WASM_URL);
  return HandLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: MODEL_URL },
    runningMode: 'VIDEO',
    numHands: 2,
    minHandDetectionConfidence: 0.5,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

export function landmarkFrame(result, timestamp) {
  const frame = {
    type: 'landmarks', schema: result.mirrored ? 'mediapipe-hands-mirror-v1' : 'mediapipe-hands-v1', timestamp_ms: timestamp,
    left_hand: [], right_hand: [],
  };
  const scores = { left_hand: -1, right_hand: -1 };
  let bodySides;
  if (Array.isArray(result.poseLandmarks)) {
    frame.schema = 'mediapipe-body-hands-v1';
    frame.pose = (result.poseLandmarks[0] || []).map(({x,y,z,visibility})=>({x,y,z,visibility:visibility ?? 0}));
    if (frame.pose.length === 33 && result.landmarks?.length) {
      const aspect = (result.imageWidth || 1)/(result.imageHeight || 1);
      const distance = (hand,index) => Math.hypot((hand[0].x-frame.pose[index].x)*aspect, hand[0].y-frame.pose[index].y);
      const hands=result.landmarks.slice(0,2);
      if(hands.length===1) bodySides=[distance(hands[0],15)<=distance(hands[0],16)?'left_hand':'right_hand'];
      else bodySides=distance(hands[0],15)+distance(hands[1],16)<=distance(hands[0],16)+distance(hands[1],15)
        ? ['left_hand','right_hand']:['right_hand','left_hand'];
    }
  }
  for (let i = 0; i < (result.landmarks?.length || 0); i++) {
    const label = result.handedness[i]?.[0];
    if (!label && !bodySides?.[i]) continue;
    // Tasks의 입력 영상을 실제 반전하면 handedness도 반대로 나온다.
    // 초급은 mirror 좌표를 유지하고 슬롯만 해부학적 좌우(학습용 Solutions 기준)로 복원한다.
    // 중급은 pose 손목 매핑, 고급은 기존 Tasks 레이블을 그대로 사용한다.
    const side = result.mirrored
      ? ({ Left: 'Right', Right: 'Left' }[label?.categoryName]) : label?.categoryName;
    const key = bodySides?.[i] || (side === 'Left' ? 'left_hand'
      : side === 'Right' ? 'right_hand' : null);
    const score = label?.score ?? 1;
    if (!key || score <= scores[key]) continue;
    scores[key] = score;
    frame[key] = result.landmarks[i].map(({ x, y, z }) => ({ x, y, z }));
  }
  return frame;
}

export function drawLandmarks(canvas, video, frame) {
  if (!canvas) return;
  if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
  if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const displayX = x => (frame.schema === 'mediapipe-hands-mirror-v1' ? 1 - x : x) * canvas.width;
  const groups = [
    [frame.left_hand, HandLandmarker.HAND_CONNECTIONS, '#ffcb61'],
    [frame.right_hand, HandLandmarker.HAND_CONNECTIONS, '#79baff'],
  ];
  for (const [points, connections, color] of groups) {
    ctx.strokeStyle = ctx.fillStyle = color;
    ctx.lineWidth = 2;
    for (const { start, end } of connections) {
      const a = points[start], b = points[end];
      if (!a || !b || a.visibility < .5 || b.visibility < .5) continue;
      ctx.beginPath(); ctx.moveTo(displayX(a.x), a.y * canvas.height);
      ctx.lineTo(displayX(b.x), b.y * canvas.height); ctx.stroke();
    }
    for (const p of points) {
      if (p.visibility < .5) continue;
      ctx.beginPath(); ctx.arc(displayX(p.x), p.y * canvas.height, 3, 0, Math.PI * 2); ctx.fill();
    }
  }
}
