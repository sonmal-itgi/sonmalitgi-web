import { afterEach, expect, it, vi } from 'vitest';
import { createLiveLandmarker, clearStaleOverlay } from '../src/lib/live-landmarker.js';
afterEach(()=>{vi.unstubAllGlobals();vi.restoreAllMocks();});
it('keeps one frame in flight, drops queued frames, releases worker on close',async()=>{
 let worker; class FakeWorker {
  constructor(){worker=this;this.terminate=vi.fn();}
  postMessage(data){if(data.type==='init')queueMicrotask(()=>this.onmessage({data:{type:'ready'}}));}
 }
 vi.stubGlobal('Worker',FakeWorker);
 const bitmap={close:vi.fn()};vi.stubGlobal('createImageBitmap',vi.fn(async()=>bitmap));
 const model=await createLiveLandmarker();
 const first=model.detectForVideo({},1);
 await Promise.resolve();
 expect(await model.detectForVideo({},2)).toBeNull();
 worker.onmessage({data:{type:'result',result:{landmarks:[]}}});
 expect(await first).toEqual({landmarks:[]});
 const last=model.detectForVideo({},3);await Promise.resolve();model.close();
 expect(await last).toBeNull();expect(worker.terminate).toHaveBeenCalledOnce();
});
it('clears old overlay without changing fresh coordinates',()=>{
 const ctx={clearRect:vi.fn()}, canvas={width:640,height:480,getContext:()=>ctx};
 clearStaleOverlay(canvas,100,180);expect(ctx.clearRect).not.toHaveBeenCalled();
 clearStaleOverlay(canvas,100,191);expect(ctx.clearRect).toHaveBeenCalledOnce();
});

it('drops intermediate video frames during slow inference and never schedules a backlog',async()=>{
 const callbacks=new Map(),paints=new Map();let id=0,resolve,processCount=0;
 const video={readyState:4,currentTime:0,requestVideoFrameCallback:vi.fn(fn=>{callbacks.set(++id,fn);return id;}),cancelVideoFrameCallback:vi.fn(n=>callbacks.delete(n))};
 vi.stubGlobal('requestAnimationFrame',fn=>{paints.set(++id,fn);return id;});
 vi.stubGlobal('cancelAnimationFrame',n=>paints.delete(n));
 const {startVideoFrameLoop}=await import('../src/lib/live-landmarker.js');
 const stop=startVideoFrameLoop(video,()=>{processCount++;return new Promise(r=>{resolve=r;});});
 const frame=time=>{video.currentTime=time;const [n,fn]=callbacks.entries().next().value;callbacks.delete(n);fn();};
 frame(1);frame(2);frame(3);expect(processCount).toBe(1);
 resolve();await Promise.resolve();await Promise.resolve();frame(4);expect(processCount).toBe(2);
 stop();expect(callbacks.size).toBe(0);expect(paints.size).toBe(0);
 resolve();await Promise.resolve();
});
it('clears stale coordinates even while an inference is still pending',async()=>{
 const callbacks=new Map(),paints=new Map();let id=0,resolve,now=100;
 vi.spyOn(performance,'now').mockImplementation(()=>now);
 const ctx={clearRect:vi.fn()},canvas={width:640,height:480,getContext:()=>ctx};
 const video={readyState:4,currentTime:1,requestVideoFrameCallback:fn=>{callbacks.set(++id,fn);return id;},cancelVideoFrameCallback:n=>callbacks.delete(n)};
 vi.stubGlobal('requestAnimationFrame',fn=>{paints.set(++id,fn);return id;});vi.stubGlobal('cancelAnimationFrame',n=>paints.delete(n));
 const {startVideoFrameLoop,isFreshOverlay}=await import('../src/lib/live-landmarker.js');
 const draw=vi.fn();
 const stop=startVideoFrameLoop(video,async capturedAt=>{await new Promise(r=>{resolve=r;});if(isFreshOverlay(capturedAt,performance.now()))draw();},{onTick:time=>clearStaleOverlay(canvas,100,time)});
 const [n,fn]=callbacks.entries().next().value;callbacks.delete(n);fn();
 now=210;const [p,paint]=paints.entries().next().value;paints.delete(p);paint();
 expect(ctx.clearRect).toHaveBeenCalledOnce();resolve();await Promise.resolve();await Promise.resolve();expect(draw).not.toHaveBeenCalled();
 stop();
});
it('uses animation frames as a fallback and cancels both loops',async()=>{
 const rafs=new Map();let id=0;vi.stubGlobal('requestAnimationFrame',fn=>{rafs.set(++id,fn);return id;});vi.stubGlobal('cancelAnimationFrame',n=>rafs.delete(n));
 const {startVideoFrameLoop}=await import('../src/lib/live-landmarker.js');
 const stop=startVideoFrameLoop({readyState:4,currentTime:0},vi.fn());expect(rafs.size).toBe(2);stop();expect(rafs.size).toBe(0);
});
