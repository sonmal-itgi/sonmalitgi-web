import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareSessionLandmarker,canSendLandmarks} from '../src/lib/landmark-session.js';

test('cancelled camera startup releases a worker that finishes preparing later',async()=>{
 let ready,closed=0;const session={closed:false};
 const preparation=prepareSessionLandmarker(session,{},()=>new Promise(r=>{ready=r;}));
 session.closed=true;ready({close(){closed++;}});
 assert.equal(await preparation,null);assert.equal(closed,1);assert.equal(session.landmarker,undefined);
});
test('startup owns ready workers and captures initialization errors',async()=>{
 const session={closed:false},model={close(){}};
 assert.equal(await prepareSessionLandmarker(session,{},async()=>model),model);
 assert.equal(session.landmarker,model);
 const error=new Error('worker failed'),failed={closed:false};
 assert.equal(await prepareSessionLandmarker(failed,{},async()=>{throw error;}),null);
 assert.equal(failed.landmarkerError,error);
});
function replay(roundTrip,maxInFlight){
 const session={inFlight:0,lastSentAt:-Infinity},socket={bufferedAmount:0},acks=[],sent=[];
 for(let now=0;now<5000;now+=33){
  while(acks.length&&acks[0]<=now){acks.shift();session.inFlight--;}
  if(canSendLandmarks(session,socket,now,maxInFlight)){
   session.lastSentAt=now;session.inFlight++;acks.push(now+roundTrip);sent.push(now);
  }
  assert.ok(session.inFlight<=maxInFlight);
 }
 return sent;
}
test('slower network responses no longer stall the requested 8fps cadence',()=>{
 const previous=replay(353,2),next=replay(353,3);
 assert.ok(next.length>previous.length);
 assert.ok(next.every((t,i)=>i===0||t-next[i-1]>=125));
 assert.equal(replay(100,2).length,replay(100,3).length);
});
test('slow or backed-up connections remain bounded',()=>{
 replay(1000,3);
 assert.equal(canSendLandmarks({inFlight:0,lastSentAt:-Infinity},{bufferedAmount:150001},1000,3),false);
});
