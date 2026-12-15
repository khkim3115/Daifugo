import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import './tray.css';
import './stealth.css';
import { TrayApp } from './TrayApp';

// 스모크 확인 때만 AI 확인 훅을 붙임
if (location.search === '?smoke') {
  void import('./smoke').then((m) => m.installSmokeHooks());
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <TrayApp />
  </StrictMode>,
);
