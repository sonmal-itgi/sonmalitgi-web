import {test} from 'node:test';import assert from 'node:assert/strict';
import {dictionaryModel,dictionaryEndpoint} from '../src/lib/dictionary-scopes.js';
test('dictionary always connects to the advanced word model',()=>{
 const env={VITE_BEGINNER_AI_WS_URL:'wss://numbers.example/ws/v1/beginner/evaluate',VITE_INTERMEDIATE_AI_WS_URL:'wss://words.example/ws/v1/word/evaluate',VITE_WORD_AI_WS_URL:'wss://advanced.example/ws/v1/word/evaluate'};
 const url=new URL(dictionaryEndpoint(env));assert.equal(url.host,'advanced.example');assert.equal(url.pathname,'/ws/v1/dictionary/recognize');
 assert.equal(dictionaryModel.scope,'advanced');assert.equal(dictionaryModel.body,false);assert.equal(dictionaryModel.mirror,false);
 assert.deepEqual(dictionaryModel.ids,['운전','천천히','빨리']);
});
