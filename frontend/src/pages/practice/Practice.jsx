import { Navigate } from 'react-router-dom';
import { evaluationCopy, recognitionError, signLabel } from '../../lib/recognition-copy.js';
import { beginnerRecognitionFeedback, createPostureFeedback } from '../../lib/posture-feedback.js';
import { evaluationTarget } from '../../lib/lessonEvaluation.js';
import { resultCsv, terminationLabels } from '../../lib/evaluation-result.js';
import { clearStaleOverlay, isFreshOverlay, startVideoFrameLoop } from '../../lib/live-landmarker';
import { prepareSessionLandmarker, canSendLandmarks } from '../../lib/landmark-session.js';
import { createCaptureFeedback } from '../../lib/capture-feedback';
import { landmarkFrame, drawLandmarks } from '../../lib/mediapipe';
import { useEffect, useRef, useState } from 'react';
import './Practice.css';
import { lessons } from '../../data/curriculum';

const WORD_WS_URL = import.meta.env.VITE_WORD_AI_WS_URL || 'ws://localhost:8000/ws/v1/word/evaluate';
const INTERMEDIATE_WS_URL = import.meta.env.VITE_INTERMEDIATE_AI_WS_URL || WORD_WS_URL;
const WS_URL = import.meta.env.VITE_AI_WS_URL || 'ws://localhost:8000/ws/v1/evaluate';

const BEGINNER_WS_URL = import.meta.env.VITE_BEGINNER_AI_WS_URL || WS_URL.replace(/\/ws\/v1\/evaluate\/?$/, '/ws/v1/beginner/evaluate');

const expressionById = new Map(Object.values(lessons).flatMap(({ expressions }) =>
  expressions.filter(evaluationTarget).map(expression => [evaluationTarget(expression), expression.word]),
));

export function SignEvaluation({ evaluationKind, targetId, word, embedded = false, initialResult = null, onAttemptStart, onFinal }) {
  const video = useRef(null);
  const overlay = useRef(null);
  const [captureFeedback, setCaptureFeedback] = useState(null);
  const [postureFeedback, setPostureFeedback] = useState(null);
  const [correctFeedback, setCorrectFeedback] = useState(null);
  const session = useRef(null);
  const [active, setActive] = useState(false);
  const [preparingNext, setPreparingNext] = useState(false);
  const target = targetId || '';
  const unsupportedBeginner = evaluationKind === 'beginner' && !/^(FS080[1-9]|FS0810|NUM001[12])$/.test(target);
  const [status, setStatus] = useState(initialResult ? '이 표현의 이전 평가 결과입니다. 다시 평가할 수 있어요.' : '평가 시작을 누르면 카메라가 켜져요.');
  const [result, setResult] = useState(initialResult);

  function cleanup(s) {
    if (!s || s.closed) return;
    s.closed = true;
    s.stopFrameLoop?.();
    s.landmarker?.close();
    overlay.current?.getContext('2d')?.clearRect(0, 0, overlay.current.width, overlay.current.height);
    clearTimeout(s.timer);
    clearTimeout(s.deadline);
    clearTimeout(s.watchdog);
    clearInterval(s.feedbackTimer);
    s.postureFeedback?.clear();
    s.stream?.getTracks().forEach(track => track.stop());
    s.ws?.close();
    if (session.current === s) {
      session.current = null;
      if (video.current) video.current.srcObject = null;
      setActive(false);
      setPreparingNext(false);
      setCaptureFeedback(null);
      setPostureFeedback(null);
      setCorrectFeedback(null);
    }
  }
  useEffect(() => () => cleanup(session.current), []);

  function stop(reason = 'user_end') {
    const s = session.current;
    if (!s || s.closed || s.stopping) return;
    if (s.ws?.readyState !== WebSocket.OPEN || !s.ready) {
      cleanup(s);
      setStatus('연결을 취소했습니다.');
      return;
    }
    s.stopping = true;
    s.stopFrameLoop?.();
    clearInterval(s.feedbackTimer);
    s.postureFeedback?.clear();
    setCaptureFeedback(null);
    setPostureFeedback(null);
    setCorrectFeedback(null);
    clearTimeout(s.timer);
    clearTimeout(s.watchdog);
    s.stream?.getTracks().forEach(track => track.stop());
    s.ws.send(JSON.stringify({ type: 'stop', reason }));
    setStatus('평가 결과를 확인하고 있어요…');
    s.watchdog = setTimeout(() => {
      cleanup(s);
      setStatus('평가 결과를 확인하지 못했어요. 다시 시작해 주세요.');
    }, 15000);
  }

  async function start() {
    if (session.current || unsupportedBeginner) return;
    const s = { closed: false, stopping: false, inFlight: 0, ready: false, lastSentAt: -Infinity };
    s.captureFeedback = createCaptureFeedback();
    s.postureFeedback = createPostureFeedback();
    setPostureFeedback(null);
    setCorrectFeedback(null);
    s.feedbackTimer = setInterval(() => {
      const now = performance.now();
      setPostureFeedback(s.postureFeedback.current(now));
      if (now - (s.lastBeginnerFeedbackAt ?? -Infinity) > 1500) setCorrectFeedback(null);
    }, 100);
    s.needsBothHands = evaluationKind === 'sentence' && ['SEN0009', 'SEN0011'].includes(target);
    session.current = s;
    setCaptureFeedback(null);
    onAttemptStart?.();
    setActive(true);
    setPreparingNext(false);
    setResult(null);
    setStatus('카메라를 준비하고 있어요…');
    try {
      // 카메라 권한·영상 준비와 Worker 준비는 서로 기다릴 필요가 없다.
      const landmarkerReady = prepareSessionLandmarker(s, {
        body: evaluationKind === 'word', mirror: evaluationKind === 'beginner',
      });
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' }, audio: false,
      });
      if (s.closed) { stream.getTracks().forEach(track => track.stop()); return; }
      s.stream = stream;
      video.current.srcObject = stream;
      await video.current.play();
      if (s.closed) return;
      const landmarker = await landmarkerReady;
      if (s.closed) return;
      if (!landmarker) throw s.landmarkerError;
      const ws = new WebSocket(evaluationKind === 'beginner' ? BEGINNER_WS_URL : evaluationKind === 'word' ? INTERMEDIATE_WS_URL : evaluationKind ? WORD_WS_URL : WS_URL);
      s.ws = ws;
      s.watchdog = setTimeout(() => {
        cleanup(s);
        setStatus('연결에 시간이 걸리고 있어요. 잠시 후 다시 시작해 주세요.');
      }, 10000);
      const capture = async timestamp => {
        if (s.closed || s.stopping || ws.readyState !== WebSocket.OPEN) return;
        clearStaleOverlay(overlay.current, s.lastDrawnAt ?? -Infinity, performance.now());
        const v = video.current;
        if (!v?.videoWidth || v.readyState < 2 || s.lastVideoTime === v.currentTime) return;
        try {
          s.lastVideoTime = v.currentTime;
          const detection = await s.landmarker.detectForVideo(v, timestamp);
          if (s.closed || s.stopping || !detection) return;
          const frame = landmarkFrame(detection, timestamp);
          frame.image_width = v.videoWidth;
          frame.image_height = v.videoHeight;
          if (isFreshOverlay(timestamp, performance.now())) {
            drawLandmarks(overlay.current, v, frame);
            s.lastDrawnAt = timestamp;
          }
          if (evaluationKind === 'beginner' && frame.right_hand.length !== 21) {
            s.postureFeedback.clear();
            setPostureFeedback(null);
            setCorrectFeedback(null);
          }
          const guidance = s.captureFeedback(frame, s.needsBothHands && !s.waitingForRepetition, timestamp);
          if ((guidance?.id || null) !== s.feedbackId) {
            s.feedbackId = guidance?.id || null;
            setCaptureFeedback(guidance);
          }
          if (!canSendLandmarks(s, ws, timestamp, evaluationKind === 'sentence' ? 3 : 2)) return;
          s.lastSentAt = timestamp;
          s.inFlight += 1;
          ws.send(JSON.stringify(frame));
        } catch {
          cleanup(s); setStatus('손의 움직임을 확인하지 못했어요. 다시 시작해 주세요.'); return;
        }
        clearTimeout(s.watchdog);
        s.watchdog = setTimeout(() => {
          cleanup(s); setStatus('동작 확인에 시간이 걸리고 있어요. 다시 시작해 주세요.');
        }, 15000);
      };
      ws.onopen = () => {
        if (s.closed) return;
        ws.send(JSON.stringify({ type: 'start', input_mode: 'landmarks', attempt_id: crypto.randomUUID(), target_id: target.trim() }));
      };
      ws.onmessage = event => {
        if (s.closed) return;
        let msg;
        try { msg = JSON.parse(event.data); }
        catch { cleanup(s); setStatus('결과를 확인하지 못했어요. 다시 시작해 주세요.'); return; }
        if (msg.type === 'ready') {
          if (msg.model_mode === 'demo') { cleanup(s); setStatus(recognitionError('MODEL_NOT_READY')); return; }
          clearTimeout(s.watchdog);
          s.ready = true;
          s.serverRevision = msg.server_revision;
          setStatus('준비됐어요. 화면을 보며 수어를 표현해 주세요.');
          s.deadline = setTimeout(() => stop('time_limit'), evaluationKind === 'sentence' && msg.repetition_required ? 89000 : evaluationKind === 'word' ? 20000 : 29000);
          s.stopFrameLoop = startVideoFrameLoop(video.current, capture, {
            onTick: now => clearStaleOverlay(overlay.current, s.lastDrawnAt ?? -Infinity, now),
            onError: () => { cleanup(s); setStatus('손의 움직임을 확인하지 못했어요. 다시 시작해 주세요.'); },
          });
        } else if (msg.type === 'ack') {
          s.inFlight = Math.max(0, s.inFlight - 1);
          if (!s.stopping && s.inFlight === 0) clearTimeout(s.watchdog);
        } else if (msg.type === 'repetition_ready') {
          setResult(msg);
          s.waitingForRepetition = Boolean(msg.waiting_for_reset);
          setPreparingNext(false);
        } else if (msg.type === 'prediction' || msg.type === 'final') {
          msg.server_revision ||= s.serverRevision;
          s.waitingForRepetition = Boolean(msg.waiting_for_reset);
          setResult(msg);
          if (evaluationKind === 'beginner') {
            setPostureFeedback(s.postureFeedback.update(msg.posture, performance.now()));
            s.lastBeginnerFeedbackAt = performance.now();
            setCorrectFeedback(beginnerRecognitionFeedback(msg));
          }
          if (msg.count_mode === 'sentences') s.needsBothHands = msg.stable_target === '운전';
          else if (msg.recognized_words?.includes('운전')) s.needsBothHands = false;
          if (msg.type === 'final') {
            setStatus('평가 완료');
            // Spring Boot integration: send only a server-verifiable evaluation receipt.
            // Never use this browser JSON alone to unlock lessons or award progress.
            cleanup(s);
            onFinal?.(msg);
          }
        } else if (msg.type === 'error') {
          cleanup(s); setStatus(recognitionError(msg.code));
        }
      };
      ws.onerror = () => { cleanup(s); setStatus('연결이 원활하지 않아요. 잠시 후 다시 시작해 주세요.'); };
      ws.onclose = () => {
        if (!s.closed) { cleanup(s); setStatus('연결이 종료됐습니다. 다시 시작해 주세요.'); }
      };
    } catch (error) {
      if (!s.closed) { cleanup(s); setStatus(error.name === 'NotAllowedError' ? '카메라 사용을 허용한 뒤 다시 시작해 주세요.' : '카메라를 준비하지 못했어요. 다른 앱에서 카메라를 사용 중인지 확인해 주세요.'); }
    }
  }

  function downloadResult() {
    if (result?.type !== 'final') return;
    const blob = new Blob([resultCsv(result, word || signLabel(target, expressionById, '수어'), { userFriendly: true })], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const lesson = Object.values(lessons).find(unit => unit.expressions.some(expression => evaluationTarget(expression) === target));
    const expressionName = (word || expressionById.get(target) || target).replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_');
    link.download = `${lesson ? `유닛${lesson.id}` : '손말잇기'}_${expressionName}_평가결과.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const predictedWord = signLabel(result?.predicted_id, expressionById);
  const copy = evaluationCopy(result);
  const passed = result?.type === 'final' && result.result === 'PASS';
  const completedExpression = word || predictedWord || signLabel(target, expressionById, '목표 표현');

  return <section className={`ai-practice${embedded ? " ai-practice-embedded" : ""}`} aria-label="수어 평가">
    {!['sentence', 'beginner'].includes(evaluationKind) && <h2>{word ? `‘${word}’ 수어 평가` : "수어 연습"}</h2>}
    {unsupportedBeginner && <p className="notice">숫자 1~12를 평가할 수 있어요. 인원 수 표현의 평가는 준비 중입니다.</p>}
    {evaluationKind === 'word' && <p className="notice">어깨와 양손이 화면에 보이도록 해 주세요.</p>}
    {!['word', 'beginner', 'sentence'].includes(evaluationKind) && <p>동작이 확인되면 자동으로 통과해요.</p>}
    {evaluationKind === 'word' && <p>2회 인정되면 통과해요. 한 번 인정되면 ‘다음 동작 시작’을 눌러 주세요. (최대 20초)</p>}
    {!target && <p className="notice">이 표현의 평가는 아직 준비 중이에요.</p>}
    <div className="evaluation-layout">
      <div className="landmark-preview">
        <video ref={video} autoPlay muted playsInline />
        <canvas ref={overlay} aria-hidden="true" />
        {active && evaluationKind !== 'word' && (captureFeedback || postureFeedback || correctFeedback) && (
          <div className={`camera-feedback${!captureFeedback && !postureFeedback && correctFeedback ? ' is-positive' : ''}`} role="status" aria-live="polite" aria-atomic="true">
            {captureFeedback?.message || postureFeedback?.message || correctFeedback?.message}
          </div>
        )}
      </div>
      <section className={`evaluation-result${passed ? " is-passed" : ""}`} aria-live="polite">
        {result ? <>
          <h2>{copy.title}</h2>
          {passed && <div className="evaluation-success">
            <span className="evaluation-success-mark" aria-hidden="true">✓</span>
            <p className={`evaluation-success-expression${/^\d+$/.test(completedExpression) ? " is-number" : ""}`}>{completedExpression}</p>
          </div>}
          {!['performances', 'sentences'].includes(result.count_mode) && ['sentence', 'beginner'].includes(evaluationKind) && Number.isInteger(result.stable_count) && result.stable_required > 0 && (
            <div className="recognition-progress">
              <p><span className={evaluationKind === 'sentence' ? 'recognition-target' : undefined}>{signLabel(result.stable_target, expressionById, word || '목표 표현')}</span> · {evaluationKind === 'sentence' ? '인식 확인' : '동작 확인'} <strong>{result.stable_count}/{result.stable_required}</strong></p>
              <progress aria-label="목표 수어 연속 인식" value={result.stable_count} max={result.stable_required} />
            </div>
          )}
          {evaluationKind === 'sentence' && result.count_mode === 'sentences' && <div className="recognition-progress">
            {!passed && <p><span className="recognition-target">{signLabel(result.stable_target, expressionById, '목표 단어')}</span></p>}
            <p>문장 완성 <strong>{result.sentence_count}/{result.sentence_required}</strong></p>
            <progress aria-label="문장 완성 횟수" value={result.sentence_count} max={result.sentence_required} />
          </div>}
          {evaluationKind === 'word' && <div className="recognition-progress">
            <p>성공한 횟수 <strong>{result.success_count ?? 0}/{result.success_required ?? 2}</strong></p>
            <progress aria-label="목표 수어 누적 인식" value={result.success_count ?? 0} max={result.success_required ?? 2} />
            <small>{result.waiting_for_reset ? '양손을 잠시 내려 주세요. 준비 상태가 안 바뀌면 ‘다음 동작 시작’을 눌러 주세요.' : result.type === 'final' ? (result.result === 'PASS' ? '2회 수행을 완료했어요.' : '평가가 종료됐어요. 다시 평가할 수 있어요.') : '다음 동작을 표현하세요. 누적 횟수는 유지돼요.'}</small>
          </div>}
          {evaluationKind === 'word' && result.type === 'final' && <div className="evaluation-summary">
            <p>표현 · {word || signLabel(target, expressionById, '현재 표현')}</p>
            <p>인정 횟수 · {result.success_count ?? 0}/{result.success_required ?? 2}</p>
            <p>소요 시간 · {result.evaluation_seconds ?? result.metrics?.elapsed_seconds ?? '—'}초</p>
            <p>종료 사유 · {terminationLabels[result.termination_reason] || '평가 종료'}</p>
            {result.finished_at && <p>완료 시각 · {new Date(result.finished_at).toLocaleString('ko-KR', {timeZone:'Asia/Seoul'})}</p>}
            <button onClick={downloadResult}>평가 결과 저장</button>
            <small>연습 결과를 파일로 보관할 수 있어요.</small>
          </div>}
          {evaluationKind !== 'word' && copy.message && <p className="evaluation-message">{copy.message}</p>}

          {evaluationKind !== 'word' && result.recognized_words?.length > 0 && (
            <p>인식한 순서 · {result.recognized_words.map(value => signLabel(value, expressionById)).filter(Boolean).join(' → ')}</p>
          )}
          {evaluationKind !== 'word' && !passed && predictedWord && <p className="evaluation-prediction">인식한 표현: <strong>{predictedWord}</strong></p>}
        </> : evaluationKind === 'word' ? <div className="recognition-progress">
          <p>성공한 횟수 <strong>0/2</strong></p>
          <progress aria-label="목표 수어 누적 인식" value={0} max={2} />
          <small>표현을 두 번 완성하면 통과해요. 평가 시작을 눌러 주세요.</small>
        </div> : <p>평가를 시작하면 이곳에 인식 결과가 표시됩니다.</p>}
      </section>
    </div>
    <div className="buttons">
      <button onClick={start} disabled={active || !target.trim() || unsupportedBeginner}>평가 시작</button>
      {evaluationKind === 'word' && <button
        disabled={!active || !result?.waiting_for_reset || preparingNext}
        onClick={() => {
          const s = session.current;
          if (!s || s.closed || !s.ready || s.ws?.readyState !== WebSocket.OPEN) return;
          setPreparingNext(true);
          s.ws.send(JSON.stringify({ type: 'next_repetition' }));
        }}>{preparingNext ? '준비 중…' : '다음 동작 시작'}</button>}
      {evaluationKind === 'sentence'
        ? <button onClick={() => {
          cleanup(session.current);
          setStatus('평가를 취소했습니다.');
        }} disabled={!active}>평가 취소</button>
        : <button onClick={() => stop()} disabled={!active}>{'평가 종료'}</button>}
    </div>
    <p role="status">{status}</p>
  </section>;
}

export default function Practice() {
  return <Navigate to="/learn" replace />;
}
