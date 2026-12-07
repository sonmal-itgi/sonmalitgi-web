import {afterEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {SignEvaluation} from '../src/pages/practice/Practice.jsx';
import {createLiveLandmarker} from '../src/lib/live-landmarker.js';
vi.mock('../src/lib/live-landmarker.js',()=>({createLiveLandmarker:vi.fn(),clearStaleOverlay:vi.fn(),isFreshOverlay:vi.fn(()=>true),startVideoFrameLoop:vi.fn(()=>vi.fn())}));
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it('prepares the model while camera permission is pending and releases both on unmount',async()=>{
 let cameraReady,modelReady;
 const stop=vi.fn(),close=vi.fn();
 Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia:vi.fn(()=>new Promise(r=>{cameraReady=r;}))}});
 createLiveLandmarker.mockImplementation(()=>new Promise(r=>{modelReady=r;}));
 const {unmount}=render(<SignEvaluation evaluationKind="sentence" targetId="SEN0009" />);
 fireEvent.click(screen.getByRole('button',{name:'평가 시작'}));
 expect(navigator.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
 expect(createLiveLandmarker).toHaveBeenCalledWith({body:false,mirror:false});
 unmount();
 await act(async()=>{modelReady({close});cameraReady({getTracks:()=>[{stop}]});});
 expect(close).toHaveBeenCalledOnce();expect(stop).toHaveBeenCalledOnce();
});
