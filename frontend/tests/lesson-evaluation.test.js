import test from 'node:test';
import assert from 'node:assert/strict';
import { canAdvanceExpression, referenceVideoUrl } from '../src/lib/lessonEvaluation.js';
import { lessons } from '../src/data/curriculum.js';

test('custom video URLs resolve and missing videos remain unmapped', () => {
  assert.equal(lessons[1].expressions.length, 12);
  assert.equal(referenceVideoUrl({ videoUrl: '/videos/FS0801.mp4' }), '/videos/FS0801.mp4');
  for (const expression of lessons[1].expressions) assert.equal(referenceVideoUrl(expression), null);
  assert.equal(lessons[1].expressions[10].contentId, null);
  assert.equal(lessons[1].expressions[11].contentId, null);
  assert.equal(referenceVideoUrl({ contentId: 'A' }, 'https://media.example/signs/'), 'https://media.example/signs/A.mp4');
});

test('another expression result cannot unlock current expression', () => {
  const result = { type: 'final', result: 'PASS', model_mode: 'model', target_id: 'FS0802', predicted_id: 'FS0802' };
  assert.equal(canAdvanceExpression(lessons[1].expressions[0], true, result), false);
});

test('11 and 12 use independent AI IDs while original dictionary IDs stay unmapped', () => {
 for (const index of [10,11]) {
  const e=lessons[1].expressions[index];
  assert.equal(e.contentId,null);
  const r={type:'final',result:'PASS',target_id:e.aiTargetId,predicted_id:e.aiTargetId,model_mode:'beginner-v9-feedback-v4'};
  assert.equal(canAdvanceExpression(e,true,r),true);
  assert.equal(canAdvanceExpression(e,false,r),false);
 }
});
