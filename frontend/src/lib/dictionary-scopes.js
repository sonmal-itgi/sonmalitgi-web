// 사전은 목표 단어를 지정하지 않고 고급 단어 모델만 사용한다.
export const dictionaryModel = {
  scope: 'advanced', body: false, mirror: false,
  ids: ['운전', '천천히', '빨리'],
  guidance: '양손이 화면에 보이도록 한 단어씩 표현해 주세요.',
};

export function dictionaryEndpoint(env = {}) {
  const url = new URL(env.VITE_WORD_AI_WS_URL || 'ws://localhost:8000');
  url.pathname = '/ws/v1/dictionary/recognize';
  url.search = ''; url.hash = '';
  return url.toString();
}
