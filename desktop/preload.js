'use strict';
// 트레이 창 preload. sandbox, contextIsolation 의 격리 world 에서 페이지 스크립트보다 먼저 돎
// - sandbox preload 는 require('electron') 만 됨. 채널은 글자로 적고 desktop/lib/channels.test.ts 가 channels.cjs 와 대조함
// - 노출은 얼린 window.dfDesktop 하나(src/tray/desktop.ts 의 DfDesktop). ipcRenderer 는 노출하지 않음
// - 값은 고치지 않고 보냄(검증은 main 에서 함). 구독 함수는 이벤트 객체를 넘기지 않고 해제 함수를 돌려줌
// - 로드 때는 아무것도 보내지 않음. 스모크(?smoke)일 때만 실효 상태 보고와 CSP 위반 전달

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld(
  'dfDesktop',
  Object.freeze({
    getAppInfo: () => ipcRenderer.invoke('df-app-info'),
    hide: () => ipcRenderer.send('df-hide'),
    onState: (cb) => {
      if (typeof cb !== 'function') return () => {};
      // 이벤트 객체는 버리고 값은 고치지 않고 넘김(정규화는 렌더러에서 함)
      const listener = (_event, state) => cb(state);
      ipcRenderer.on('df-state', listener);
      return () => {
        ipcRenderer.removeListener('df-state', listener);
      };
    },
    setInGame: (on) => ipcRenderer.send('df-set-in-game', on),
    setPinned: (on) => ipcRenderer.send('df-set-pinned', on),
  }),
);

if (location.search === '?smoke') {
  ipcRenderer.send('df-smoke-preload', { sandboxed: process.sandboxed, contextIsolated: process.contextIsolated });
  // 캡처 단계에서 받아 페이지 스크립트보다 먼저 봄. 판정에 쓰는 필드만 옮김
  document.addEventListener(
    'securitypolicyviolation',
    (event) => {
      ipcRenderer.send('df-smoke-csp', {
        violatedDirective: event.violatedDirective,
        blockedURI: event.blockedURI,
        disposition: event.disposition,
      });
    },
    true,
  );
}
