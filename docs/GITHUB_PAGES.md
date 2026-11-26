# GitHub Pages 배포

현재 원격 저장소는 `jnughunim-dev/PRAC`이며, 기본 배포 주소는 <https://jnughunim-dev.github.io/PRAC/>입니다.

## GitHub에서 최초 한 번 할 일

1. 저장소의 **Settings → Pages → Build and deployment → Source**를 **GitHub Actions**로 선택합니다.
2. 아래 변경 파일을 커밋하고 `main` 브랜치에 push합니다.

   ```sh
   git add .github/workflows/deploy-pages.yml vite.config.ts src/pigeon-page.ts src/snow-page.ts src/water-touch-page.ts src/playground-page.ts README.md docs/GITHUB_PAGES.md
   git commit -m "Configure GitHub Pages deployment"
   git push origin main
   ```

3. **Actions → Deploy to GitHub Pages**에서 `build`와 `deploy`가 성공하는지 확인합니다. 이후 `main`에 push할 때마다 자동으로 배포합니다. 수동 재배포는 같은 화면의 **Run workflow**로 실행합니다.
4. 배포 주소를 열고 카메라 사용을 허용합니다. 다른 화면은 `https://jnughunim-dev.github.io/PRAC/?view=snow`처럼 같은 경로에 쿼리를 붙여 접근합니다.

Actions가 비활성화된 저장소라면 먼저 **Settings → Actions → General**에서 이 워크플로의 GitHub 공식 `actions/*` 사용을 허용해야 합니다. `github-pages` 환경에 배포 브랜치 제한이나 필수 승인자가 설정되어 있다면 `main` 배포를 허용하고 필요한 승인을 진행합니다. 무료 개인 계정에서는 저장소를 Public으로 두어야 하며, Private 저장소의 Pages는 지원 요금제가 필요합니다.

별도 PAT나 배포용 Secret은 필요하지 않습니다. 워크플로가 제공되는 `GITHUB_TOKEN`과 OIDC 권한을 사용합니다. `gh-pages` 브랜치 생성이나 `dist` 커밋도 필요하지 않습니다.

## 경로와 자동 배포

- `.github/workflows/deploy-pages.yml`: Node.js 24에서 `npm ci` → `npm test` → `npm run build` → `dist` 업로드 → Pages 배포 순서로 실행합니다. 테스트나 빌드가 실패하면 배포하지 않습니다.
- `vite.config.ts`: 기본 경로는 `/`이며, 배포할 때만 `PAGES_BASE_PATH`를 적용합니다. 워크플로는 GitHub Pages 메타데이터에서 경로를 가져오므로 저장소 이름을 바꾸거나 사용자 사이트·커스텀 도메인을 사용하면 재배포 시 해당 경로를 반영합니다.
- Vite가 JS·CSS·이미지·웹폰트·worker 경로를 변환합니다. 카메라용 MediaPipe 모델과 WASM의 런타임 URL에도 `import.meta.env.BASE_URL`을 적용했습니다. `public/` 안의 파일은 `dist/`로 복사됩니다.
- 화면 이동은 `?view=...` 쿼리를 사용하므로 SPA용 `404.html` 리다이렉트가 필요하지 않습니다.

## 로컬 확인

Node.js 24에서 실행합니다.

```sh
npm ci
npm test
npm run build
```

Pages의 하위 경로를 재현하려면 다음 명령을 사용합니다. 환경 변수는 명령 실행 시 지정하며 `.env.local`에서는 읽지 않습니다.

```sh
PAGES_BASE_PATH=/PRAC/ npm run build
PAGES_BASE_PATH=/PRAC/ npm run preview -- --host 127.0.0.1
```

`http://127.0.0.1:4173/PRAC/`에서 확인합니다. 일반 루트 경로로 돌아가려면 `npm run build`로 다시 빌드합니다. 로컬 개발은 기존처럼 `npm run dev`를 사용합니다.

## 기능 범위

GitHub Pages는 정적 파일만 호스팅하므로 `server/serve.mjs`와 WebSocket 서버는 실행하지 않습니다. **놀이터(`?view=playground`)의 입장·멀티플레이·서버 기반 초대 정보는 Pages에서 동작하지 않습니다.** 이 기능은 기존처럼 로컬에서 `npm run dev` 또는 `npm run build && npm start`로 실행하거나 별도 Node.js 서버에 배포해야 합니다. 현재 클라이언트는 같은 호스트의 `/playground/socket`과 `/playground/info`를 사용하므로 외부 서버를 연동하려면 추가 설정과 코드 변경이 필요합니다.

Pigeon Attack·WaterTouch·Snow의 카메라 분석은 브라우저에서 처리하므로 별도 서버가 필요하지 않습니다. Pages의 HTTPS 주소에서 카메라 권한을 허용해 사용합니다. 실제 카메라 인식 품질은 배포 후 사용하는 기기에서 확인하세요.

Adobe Fonts를 연결하려면 **Settings → Secrets and variables → Actions → Variables**에 `VITE_ADOBE_FONTS_CSS_URL`을 추가하고 Adobe 웹 프로젝트의 CSS URL을 입력한 뒤 재배포합니다. Adobe 웹 프로젝트에도 게시 도메인을 등록하세요. 변수를 생략하면 기존 내장 폴백 폰트를 사용합니다.

## 공식 문서

- [Vite의 GitHub Pages 배포 안내](https://vite.dev/guide/static-deploy.html#github-pages)
- [GitHub Pages의 사용자 지정 워크플로](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages)
