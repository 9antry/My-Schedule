// electron-vite 설정: main·preload·renderer 세 대상을 각각 Vite로 빌드한다.
import { defineConfig } from 'electron-vite';
import react from '@vitejs/plugin-react';

/**
 * 정식 빌드의 화면(index.html)에 CSP를 넣는 Vite 플러그인.
 * 개발 실행에서는 React 자동 새로고침이 인라인 스크립트를 쓰므로 넣지 않는다.
 * @returns {import('vite').Plugin}
 */
function contentSecurityPolicy() {
  const policy = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data:",
    "font-src 'self'",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
  ].join('; ');
  return {
    name: 'my-schedule:csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        '<head>',
        `<head>\n    <meta http-equiv="Content-Security-Policy" content="${policy}" />`,
      );
    },
  };
}

export default defineConfig({
  main: {},
  preload: {
    build: {
      // sandbox를 켠 preload는 ES 모듈을 쓸 수 없어 CommonJS로 빌드한다.
      rolldownOptions: {
        output: { format: 'cjs', entryFileNames: '[name].cjs' },
      },
    },
  },
  renderer: {
    plugins: [react(), contentSecurityPolicy()],
  },
});
