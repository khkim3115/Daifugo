import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Screens } from '../ui/Screens';
import '../index.css';

// 트레이 최소 진입(Task 5 에서 TrayApp 으로 대체)
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Screens hubLink={false} />
  </StrictMode>,
);
