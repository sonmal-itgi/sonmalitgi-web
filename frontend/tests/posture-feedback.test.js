import test from 'node:test';
import assert from 'node:assert/strict';
import {beginnerRecognitionFeedback,createPostureFeedback} from '../src/lib/posture-feedback.js';
const correction={status:'correction_needed',feedback:['검지 손가락을 더 펴세요.']};
const normal={status:'within_reference',feedback:['뚜렷한 손 모양 교정 사항이 없습니다.']};
test('does not show normal or unknown assessments and preserves corrections across transient recovery',()=>{
 const f=createPostureFeedback();
 assert.equal(f.update(normal,0),null);
 assert.equal(f.update(correction,250).message,correction.feedback[0]);
 assert.equal(f.update(normal,500).message,correction.feedback[0]);
 assert.equal(f.update(correction,750).message,correction.feedback[0]);
 for(const t of [1000,1250,1500,1750,2000]) assert.equal(f.update(normal,t).message,correction.feedback[0]);
 assert.equal(f.update(normal,2250),null);
});
test('clears immediately on loss of hand, unavailable feedback, stale responses and session reset',()=>{
 for(const status of ['insufficient_landmarks','not_evaluated']){
  const f=createPostureFeedback();f.update(correction,0);assert.equal(f.update({status},100),null);
 }
 const f=createPostureFeedback();f.update(correction,0);
 assert.equal(f.current(1501),null);
 f.update(correction,2000);assert.equal(f.clear(),null);assert.equal(f.current(2100),null);
});

test('positive guidance requires a matching, verified, non-final number prediction',()=>{
 const good={type:'prediction',result:'RETRY',predicted_id:'FS0807',stable_target:'FS0807',stable_count:1,posture:{status:'within_reference'}};
 assert.equal(beginnerRecognitionFeedback(good).message,'좋아요! 동작을 잠시 유지해 주세요.');
 for(const patch of [{type:'final'},{result:'PASS'},{result:'CAPTURE_ERROR'},{predicted_id:'FS0808'},{stable_count:0},{posture:{status:'correction_needed'}},{posture:{status:'insufficient_landmarks'}}])
  assert.equal(beginnerRecognitionFeedback({...good,...patch}),null);
});
