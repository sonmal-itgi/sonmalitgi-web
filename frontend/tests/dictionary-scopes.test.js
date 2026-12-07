import {test} from 'node:test';import assert from 'node:assert/strict';
import {dictionaryScopes,dictionaryEndpoint} from '../src/lib/dictionary-scopes.js';
test('all three levels use their own configured host and the target-free endpoint',()=>{
 const env={VITE_BEGINNER_AI_WS_URL:'wss://numbers.example/ws/v1/beginner/evaluate',VITE_INTERMEDIATE_AI_WS_URL:'wss://words.example/ws/v1/word/evaluate',VITE_WORD_AI_WS_URL:'wss://advanced.example/ws/v1/word/evaluate'};
 for(const [scope,host] of [['beginner','numbers.example'],['intermediate','words.example'],['advanced','advanced.example']]){
  const url=new URL(dictionaryEndpoint(scope,env));assert.equal(url.host,host);assert.equal(url.pathname,'/ws/v1/dictionary/recognize');
 }
 assert.equal(dictionaryScopes.beginner.ids.length,12);assert.equal(dictionaryScopes.beginner.mirror,true);assert.equal(dictionaryScopes.intermediate.body,true);assert.equal(dictionaryScopes.advanced.body,false);
 assert.deepEqual(dictionaryScopes.beginner.ids.slice(-2),['NUM0011','NUM0012']);
});
