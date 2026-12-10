import { afterEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SignEvaluation } from '../src/pages/practice/Practice.jsx';
vi.mock('../src/lib/landmark-session.js',()=>({prepareSessionLandmarker:vi.fn(async s=>{s.landmarker={close:vi.fn()};return s.landmarker;}),canSendLandmarks:vi.fn(()=>false)}));
vi.mock('../src/lib/live-landmarker',()=>({startVideoFrameLoop:vi.fn(()=>vi.fn()),clearStaleOverlay:vi.fn(),isFreshOverlay:vi.fn(()=>true)}));
afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it.each([0, 1, 2, 3])('shows server-confirmed consecutive progress %i/3', count => {
  render(<SignEvaluation evaluationKind="sentence" targetId="SEN0009" word="운전/천천히" initialResult={{ type: 'prediction', result: count === 3 ? 'PASS' : 'RETRY', stable_count: count, stable_required: 3, stable_target: '운전', confidence: .95 }} />);
  expect(screen.getByText(`${count}/3`)).toBeTruthy();
  const progress = screen.getByRole('progressbar', { name: '목표 수어 연속 인식' });
  expect(progress.value).toBe(count);
  expect(progress.max).toBe(3);
});
it('supports older results without progress metadata', () => {
  render(<SignEvaluation evaluationKind="sentence" targetId="SEN0009" initialResult={{ result: 'RETRY', confidence: .8 }} />);
  expect(screen.queryByRole('progressbar')).toBeNull();
});
it('shows cumulative middle progress and hides correction and prediction feedback', () => {
  render(<SignEvaluation evaluationKind="word" targetId="WORD1290" initialResult={{ result: 'RETRY', success_count: 2, success_required: 3, count_mode: 'cumulative', feedback: '손을 더 펴세요', predicted_id: 'WORD1191', confidence: .99 }} />);
  expect(screen.getByText('2/3')).toBeTruthy();
  expect(screen.getByRole('progressbar', {name:'목표 수어 누적 인식'}).value).toBe(2);
  expect(screen.queryByText('손을 더 펴세요')).toBeNull();
  expect(screen.queryByText(/모델 점수:/)).toBeNull();
});
it('asks middle learners to lower hands after a counted performance', () => {
  render(<SignEvaluation evaluationKind="word" targetId="WORD1191" initialResult={{ result:'RETRY', success_count:1, success_required:3, waiting_for_reset:true }} />);
  expect(screen.getByText('1/3')).toBeTruthy();
  expect(screen.getByText('양손을 잠시 내려 주세요. 준비 상태가 안 바뀌면 ‘다음 동작 시작’을 눌러 주세요.')).toBeTruthy();
});
it.each(['WORD1290','WORD1201','WORD1589','WORD1191','WORD1185','WORD1342','WORD1343','WORD1345','WORD1149','WORD1295','WORD1274'])('shows the same next-performance button for intermediate %s', targetId => {
  render(<SignEvaluation evaluationKind="word" targetId={targetId} initialResult={{result:'RETRY',success_count:1,success_required:3,waiting_for_reset:true}} />);
  const button=screen.getByRole('button',{name:'다음 동작 시작'});
  expect(button).toBeTruthy();
  // 평가를 시작하지 않았거나 이전 결과를 조회 중이면 활성화하지 않는다.
  expect(button.disabled).toBe(true);
  expect(screen.getByText('1/3')).toBeTruthy();
});
it.each(['PASS','FAIL'])('shows a final middle result and export for %s', result => {
 render(<SignEvaluation evaluationKind="word" targetId="WORD1191" word="좋다" initialResult={{type:'final',result,success_count:result==='PASS'?2:1,success_required:2,evaluation_seconds:result==='PASS'?8:20,termination_reason:result==='PASS'?'passed':'time_limit',finished_at:'2026-11-27T13:00:00Z'}} />);
 expect(screen.getByRole('heading',{name:`평가 결과 · ${result==='PASS'?'통과':'다시 도전'}`})).toBeTruthy();
 expect(screen.getByRole('button',{name:'평가 결과 저장'})).toBeTruthy();
 expect(screen.getByText(result==='PASS'?'종료 사유 · 2회 인정 완료':'종료 사유 · 제한 시간 내 2회 미달')).toBeTruthy();
});
it('shows beginner finger correction and consecutive progress separately from recognition',()=>{
 render(<SignEvaluation evaluationKind="beginner" targetId="NUM0011" word="11" initialResult={{type:'final',result:'RETRY',confidence:.7,stable_count:1,stable_required:3,posture:{feedback:['검지 손가락을 더 펴세요.']}}} />);
 expect(screen.queryByText('수형 안내 · 검지 손가락을 더 펴세요.')).toBeNull();
 expect(screen.getByText('1/3')).toBeTruthy();
 expect(screen.getByRole('button',{name:'평가 시작'}).disabled).toBe(false);
});
it('does not present unsupported person counts as number recognition',()=>{
 render(<SignEvaluation evaluationKind="beginner" targetId="FS0822" word="1명" />);
 expect(screen.getByRole('button',{name:'평가 시작'}).disabled).toBe(true);
 expect(screen.getByText(/인원 수 표현의 평가는 준비 중/)).toBeTruthy();
});

it.each(['PASS','FAIL','RETRY','CAPTURE_ERROR','EXPERIMENTAL'])('uses learner-friendly results and never shows diagnostics for %s',result=>{
 const {container}=render(<SignEvaluation evaluationKind="beginner" targetId="FS0801" word="1" initialResult={{type:'final',result,predicted_id:'FS0802',stable_target:'FS9999',stable_count:0,stable_required:3,confidence:.87,feedback:'DEBUG FS0801 CAPTURE_ERROR adapter'}} />);
 expect(container.textContent).not.toMatch(/FS0801|FS0802|FS9999|CAPTURE_ERROR|EXPERIMENTAL|RETRY|PASS|FAIL|DEBUG|JSON|모델 점수|랜드마크/);
 if (result === 'PASS') expect(container.querySelector('.evaluation-success')).toBeTruthy();
 else expect(screen.getByText(/인식한 표현:/)).toBeTruthy();
 expect(screen.queryByText('웹캠 평가 측정 기록')).toBeNull();
});
it('does not fall back to an unknown internal expression ID',()=>{
 const {container}=render(<SignEvaluation evaluationKind="sentence" targetId="SEN0009" word="운전/천천히" initialResult={{type:'prediction',result:'RETRY',predicted_id:'WORD9999',stable_target:'WORD9999',stable_count:0,stable_required:3}} />);
 expect(container.textContent).not.toContain('WORD9999');
 expect(screen.queryByText(/인식한 표현:/)).toBeNull();
});

it('emphasizes the completed expression and removes instructions to keep holding after a pass',()=>{
 const {container}=render(<SignEvaluation evaluationKind="beginner" targetId="FS0807" word="7" initialResult={{type:'final',result:'PASS',predicted_id:'FS0807',stable_target:'FS0807',stable_count:3,stable_required:3}} />);
 expect(container.querySelector('.evaluation-result.is-passed')).toBeTruthy();
 expect(container.querySelector('.evaluation-success-expression').textContent).toBe('7');
 expect(screen.getByText('3/3')).toBeTruthy();
 expect(screen.queryByText(/같은 표현을 잠시 유지/)).toBeNull();
 expect(screen.queryByText(/인식한 표현:/)).toBeNull();
});

it('uses automatic advanced confirmation without a next-performance button',()=>{
 render(<SignEvaluation evaluationKind="sentence" targetId="SEN0012" initialResult={{type:'prediction',result:'RETRY',stable_target:'가다',stable_count:2,stable_required:3}} />);
 expect(screen.queryByRole('button',{name:'다음 동작 시작'})).toBeNull();
 expect(screen.getByText('2/3')).toBeTruthy();
 expect(screen.getByText(/인식 확인/)).toBeTruthy();
 expect(screen.queryByText(/수행 횟수/)).toBeNull();
 expect(screen.queryByText('각 단어를 한 번씩 이어서 표현해 주세요. 인식되면 자동으로 넘어가요.')).toBeNull();
 expect(screen.queryByText(/학습 데이터 출처/)).toBeNull();
});

it.each([0,1,2,3])('shows complete sentence repetitions %i/3 without word-confirmation counters',count=>{
 render(<SignEvaluation evaluationKind="sentence" targetId="SEN0009" word="운전/천천히" initialResult={{type:count===3?'final':'prediction',result:count===3?'PASS':'RETRY',count_mode:'sentences',sentence_count:count,sentence_required:3,stable_target:'운전',stable_count:2,stable_required:3}} />);
 expect(screen.getByText(`${count}/3`)).toBeTruthy();
 expect(screen.getByRole('progressbar',{name:'문장 완성 횟수'}).value).toBe(count);
 expect(screen.queryByRole('progressbar',{name:'목표 수어 연속 인식'})).toBeNull();
 expect(screen.queryByRole('button',{name:'다음 동작 시작'})).toBeNull();
 if(count<3)expect(screen.getByText('운전')).toBeTruthy();
});

it('does not retain correction feedback after the camera closes',()=>{
 render(<SignEvaluation evaluationKind="beginner" targetId="FS0807" word="7" initialResult={{type:'final',result:'PASS',posture:{status:'correction_needed',feedback:['약지 손가락을 더 펴세요.']}}} />);
 expect(screen.queryByRole('note')).toBeNull();
 expect(screen.queryByText('수형 피드백')).toBeNull();
});
it('does not show a final feedback panel for a normal handshape',()=>{
 render(<SignEvaluation evaluationKind="beginner" targetId="FS0807" initialResult={{type:'final',result:'PASS',posture:{status:'within_reference',feedback:['교정 사항이 없습니다.']}}} />);
 expect(screen.queryByText('수형 피드백')).toBeNull();
 expect(screen.queryByText('교정 사항이 없습니다.')).toBeNull();
});

it('shows live correction over the camera and clears it when evaluation ends',async()=>{
 Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:vi.fn(async()=>({getTracks:()=>[{stop:vi.fn()}]}))}});
 vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue();
 vi.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({clearRect:vi.fn()});
 let socket;class Socket{static OPEN=1;constructor(){socket=this;this.readyState=1;this.send=vi.fn();this.close=vi.fn();}}
 vi.stubGlobal('WebSocket',Socket);
 const {container}=render(<SignEvaluation evaluationKind="beginner" targetId="FS0807" word="7" />);
 fireEvent.click(screen.getByRole('button',{name:'평가 시작'}));
 await waitFor(()=>expect(socket).toBeTruthy());
 act(()=>socket.onopen());act(()=>socket.onmessage({data:JSON.stringify({type:'ready',model_mode:'test'})}));
 const good={type:'prediction',result:'RETRY',predicted_id:'FS0807',stable_target:'FS0807',stable_count:1,posture:{status:'within_reference'}};
 act(()=>socket.onmessage({data:JSON.stringify(good)}));
 expect(container.querySelector('.camera-feedback.is-positive').textContent).toBe('좋아요! 동작을 잠시 유지해 주세요.');
 const result={result:'RETRY',posture:{status:'correction_needed',feedback:['약지 손가락을 더 펴세요.']}};
 act(()=>socket.onmessage({data:JSON.stringify({...result,type:'prediction'})}));
 expect(container.querySelector('.camera-feedback').textContent).toBe('약지 손가락을 더 펴세요.');
 act(()=>socket.onmessage({data:JSON.stringify({...result,type:'final',result:'PASS'})}));
 expect(container.querySelector('.camera-feedback')).toBeNull();
 expect(screen.queryByRole('note')).toBeNull();
});
