// 화면 시작점.
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
// 공용 화면 부품 스타일은 styles.css 다음에 읽는다(같은 무게면 ui.css가 이긴다)
import './components/ui/ui.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
