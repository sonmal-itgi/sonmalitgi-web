export const dictionaryScopes = {
  beginner: { label: '초급 · 숫자 1~12', body: false, mirror: true,
    ids: Array.from({length:12},(_,i)=>i<10?`FS08${String(i+1).padStart(2,'0')}`:`NUM${String(i+1).padStart(4,'0')}`),
    guidance: '오른손 전체가 화면에 보이도록 숫자를 표현해 주세요.' },
  intermediate: { label: '중급 · 단어 11개', body: true, mirror: false,
    ids: ['WORD1290','WORD1201','WORD1589','WORD1191','WORD1185','WORD1342','WORD1343','WORD1345','WORD1149','WORD1295','WORD1274'],
    guidance: '어깨와 양손이 화면에 보이도록 표현해 주세요.' },
  advanced: { label: '고급 · 운전·천천히·빨리', body: false, mirror: false,
    ids: ['운전','천천히','빨리'], guidance: '양손이 화면에 보이도록 한 단어씩 표현해 주세요.' },
};

export function dictionaryEndpoint(scope, env = {}) {
  const base = scope === 'beginner'
    ? env.VITE_BEGINNER_AI_WS_URL || env.VITE_AI_WS_URL || env.VITE_WORD_AI_WS_URL
    : scope === 'intermediate' ? env.VITE_INTERMEDIATE_AI_WS_URL || env.VITE_WORD_AI_WS_URL : env.VITE_WORD_AI_WS_URL;
  const url = new URL(base || 'ws://localhost:8000');
  url.pathname = '/ws/v1/dictionary/recognize';
  url.search = ''; url.hash = '';
  return url.toString();
}
