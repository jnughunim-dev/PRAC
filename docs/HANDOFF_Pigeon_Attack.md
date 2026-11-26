# Pigeon Attack 인수인계

갱신: 2026-11-12 KST. 최소 UI·번개/치킨·오른쪽 FEED·카메라 시작 비행·무손실 최적화·LAN HTTPS 구현 및 자동 검증 완료. 실제 카메라·브라우저·다른 PC 검수는 미완료.

## 현재 화면과 조작

- 기본 URL: `https://localhost:5173/`, LAN은 현재 `https://172.30.1.63:5173/`. 기본 페이지는 Pigeon Attack이다. 공통 페이지 이동 UI를 제거했다. 기존 예제 코드·직접 `?view=...` 주소는 유지한다. 포트가 사용 중이면 Vite가 다른 포트를 선택하므로 실제 터미널 Network URL을 따른다.
- 흰 화면, Helvetica Neue의 검정 두 줄 PIGEON / ATTACK 제목. 제목은 스크롤 영역 밖의 `position: fixed`로 고정하며 위쪽 여백은 4svh다. 아래 카메라 버튼도 4svh 여백(모바일 safe area 고려)으로 고정해 첨부 레퍼런스처럼 상하 여백을 맞춘다.
- 정상 화면의 UI는 왼쪽의 세로 중앙에 맞춘 `0/10` 카운터와 얇은 3초 대기 바, 오른쪽 FEED, 아래 중앙 카메라 버튼이다. 카운터/바를 합친 높이의 중심을 화면 50%에 맞추고, 번개 아이콘도 같은 세로 중앙에 표시한다. 안내·푸터·미리보기·초기화·상태 텍스트는 제거했다. 오류가 있을 때만 영문 오류 문구를 표시한다.
- 대기 바는 숫자보다 약간 넓게 가운데 정렬한다. 첨부 레퍼런스처럼 지난 시간은 회색, 남은 시간은 오른쪽 검정 구간으로 표시한다. 실제 `flock.progress`와 연결되어 움직임/인식 손실 시 초기화되고, 카메라가 꺼져 있거나 비행/변환 중에는 회색으로 멈춘다. 10마리 완성 시에는 바를 숨긴다. 접근성 progressbar 값은 0–3초로 표시한다.
- CAMERA ON 또는 시작 화면의 비둘기를 클릭하면 카메라를 시작하고, 준비가 시작되는 즉시 CAMERA OFF로 바뀐다. 버튼을 다시 누르면 카메라를 중지하거나 준비를 취소하며 즉시 CAMERA ON으로 바뀐다. 로딩 중 투명도 애니메이션과 버튼 transition을 제거해 디졸브 없이 전환한다. 준비 중 비둘기 버튼은 비활성화해 중복 시작을 막는다. 접근성 이름·aria-pressed/aria-busy도 상태와 동작을 반영한다.
- 카메라 버튼은 화면 아래 중앙(bottom 4svh, safe area 고려)에 `position: fixed`로 고정한다. 켜기 전후·탑 스크롤 중 위치를 바꾸지 않는다. 첨부 레퍼런스처럼 검정 사각형 배경/흰색 글자/각진 모서리로 표시한다. ON/OFF 모두 폭 8.8em을 유지해 라벨 변경 시 크기가 달라지지 않는다.
- 시작 전 비둘기에 마우스를 올리거나 키보드로 포커스하면 날개를 퍼덕인다. 터치/클릭·Enter/Space로 비둘기를 활성화하면 날개를 퍼덕이며 화면 밖으로 날아가는 약 1.1초의 비행과 함께 카메라를 시작한다. 로딩이 길어도 시작 비둘기를 다시 표시하지 않는다. 제목과 비둘기가 겹치지 않도록 시작 화면의 비둘기 위치와 히트 영역을 같은 `pigeonIntroPose()`로 계산한다.
- 오른쪽 FEED는 왼쪽 카운터와 같은 크기·세로 중앙 정렬이다. FEED 클릭 또는 버튼 외 배경 더블클릭/터치 더블탭 시 금색 알갱이 22개를 흩뿌려 0.72–0.97초 내 소멸시킨다. 반복 입력도 최대 66개로 제한한다. 사람이 인식되면 움직임 중에도 0.3초마다 최대 10마리까지 날아온다. 프레임 잔여 시간을 보존해 30/60/144Hz에서 같은 간격을 유지한다. 손 흔들기는 여전히 무리를 날리고 FEED 상태를 취소한다. 치킨이 남아 있을 때 FEED를 눌러도 완전히 퇴장하기 전에는 비둘기를 생성하지 않는다.
- 얼굴·상반신이 보이는 상태로 정지하면 **3초**마다 한 마리씩 최대 10마리까지 쌓인다. 크기·방향·미세한 기울기가 다르고, 위 비둘기의 발이 아래 비둘기의 머리 위에 닿도록 연쇄 배치한다.
- 들어 올린 손을 움직이면 전체 무리가 날아간다. 높은 탑 위를 보고 있다면 약 **0.42초** 동안 인물 위치로 스크롤 복귀하며 비행을 이어간다.
- **10마리가 모두 착지한 뒤** 카운터 자리에 번개 아이콘 버튼이 나타난다. 마지막 비둘기가 날아오는 1.3초 동안은 아직 카운터를 표시한다.
- 번개 버튼을 누르면 짧은 번개·플래시와 함께 10마리가 순차적으로 치킨으로 바뀐다. 인물이 보이는 위치로 빠르게 복귀하면서 치킨이 양옆으로 굴러 떨어져 바닥과 서로 충돌하고 여러 겹 쌓인다. **번개 시점부터 3초**가 지나면 바닥을 통과해 화면 아래로 떨어진다. 회전된 이미지까지 완전히 화면 밖으로 나간 뒤에만 치킨 상태를 정리하고 다음 비둘기를 위한 3초 대기를 새로 시작한다. 치킨이 남아 있는 동안에는 비둘기 생성·대기 바가 진행되지 않는다. 다음 라운드에 치킨 더미를 누적하지 않는다.

## 작업 위치와 실행

- `/Users/junghun/Downloads/livecode_prac`, macOS / Node.js v24.22.2.
- 적용할 AGENTS.md를 발견하지 못했다. Git 저장소가 아니므로 브랜치·기준 커밋·Git diff가 없다. Git 초기화 및 외부 배포는 하지 않았다.
- 최신 사용자 지시: **개발 서버를 직접 실행하지 않는다.** 이번 HTTPS 작업에서는 기존 서버의 존재만 읽었으며 새 서버 실행 명령을 호출하지 않았다. 기존 Vite는 설정 파일 변경으로 자체 재시작될 수 있다. PID는 세션 사이 달라지므로 고정하지 않는다.
- `scripts/setup-https.mjs`, `vite.config.ts`, `.gitignore`, `docs/HTTPS.md`: mkcert v1.4.4 공식 macOS arm64 실행 파일은 `.local-tools/mkcert`에 설치했다. `.certs/dev-cert.pem`, 비밀키(mode 600), 공개 `rootCA.pem`을 public 밖에 생성했고 .certs/.local-tools/PEM/KEY를 Git과 Vite 파일 접근에서 제외한다. `predev`가 현재 IPv4 SAN·유효기간·키를 검증해 필요 시 재발급한다. host는 0.0.0.0이며 HTTPS Network URL은 Vite가 출력한다. CA 비밀키는 프로젝트로 복사하지 않는다. `npm run cert:trust`는 사용자가 최초 한 번 실행해 CA를 신뢰한다. 접속 PC도 공개 CA를 신뢰하고 카메라 권한을 허용해야 한다. 기존 preview/start 방식은 유지한다.
- 카메라는 localhost 또는 HTTPS가 필요하다. 일반 HTTP LAN IP와 혼동하지 않는다.

## 주요 구현

- `src/main.ts`: 모든 예제를 동적 import하며 기본은 9번, 9번에서만 HTML lang=en. 다른 예제의 기능·폰트 범위는 보존한다.
- `src/pigeon-page.ts`, `src/pigeon-style.css`: 최소 UI, 호버/포커스/터치 날갯짓, 카메라 수명·오류·취소, 번개 버튼, 스크롤과 렌더 루프.
- `src/pigeon-worker.ts`: FaceLandmarker·양손 HandLandmarker·ImageSegmenter를 worker에서 실행한다. 카메라 1280×720 ideal / 최대 30fps, 인식 입력 너비 640px / 최대 24fps, 처리 중 프레임은 하나만 유지한다. 기존 로컬 모델 및 visionRuntime 헬퍼를 재사용한다. 각 task 생성 및 GPU→CPU 재시도 직전에 ModuleFactory를 복원한다.
- 번들 Selfie Segmenter의 labels.txt는 `selfie` 한 항목이다. 단일 confidence mask는 `[0]`을 foreground로 쓰며 다중 채널일 때만 `[1]`을 선택한다. 같은 ImageBitmap과 confidence mask를 함께 메인 스레드에 반환해 영상/마스크 시차를 피하고 합성 후 bitmap을 닫는다. 서버로 영상·마스크·랜드마크를 전송하지 않는다.
- `src/pigeon-attack.ts`: 얼굴·전경/실루엣 변화에 따른 정지, RaisedHandMotion, PigeonFlock, 3초 간격, PigeonReturnScroll, pigeonStack, ChickenWorld.
- 얼굴 랜드마크 10/152/234/454로 머리를 잡고 마스크 경계로 머리카락/모자 윗부분을 보정한다. 정지 속도는 보정 전 얼굴 좌표끼리 비교한다. 전경 비교에서는 배경 변화와 전역 노출 변화를 제외한다.
- 650ms 이상 오래된 추적은 대기를 중단한다. 사람이 1.5초 이상 사라지면 무리가 날아간다. 탭이 숨겨지면 애니메이션·대기를 멈추며 숨겨진 시간만큼 비둘기를 생성하지 않는다.
- 자연스러운 쌓임은 일정 간격의 복제 이미지 배열이 아니다. `pigeonStack()`의 각 포즈는 바로 아래 비둘기의 회전된 머리 위치에서 시작한다. pigeonLayout·비행 시작점·치킨 변환 시작점이 이 포즈를 공유한다.
- 스크롤 복귀 목적지는 `scrollTop = lift`다. `scrollTop = 0`은 높은 탑 위쪽이다. 비행/번개 중에는 기존 탑 높이를 유지하고 뒤에 공간을 줄여 순간 이동을 피한다. 제목은 고정된다.
- ChickenWorld는 120Hz 고정 단계의 2D 원형 충돌 근사다. 중력·각속도·튕김·마찰·벽·바닥·치킨끼리 접촉을 처리한다. 사람 영역은 마스크에서 얻은 상반신 좌우 범위를 화면에 투영해 사용한다. 정밀한 드럼스틱 메시나 인체 3D 물리는 아니다.
- 치킨 개별 이미지는 기존 크기의 1.15배로 표시한다. 충돌 원과 물리 경로는 보존한다.
- 치킨은 양옆으로 분산해 약간의 시간차로 떨어진다. 창 크기 변경 시 위치·속도·크기를 비례 조정한다. 카메라를 끄면 치킨 더미와 번개 상태도 초기화한다.
- ChickenWorld는 생성 시각 + 3초를 `dropAt`으로 기록한다. 이 시각부터 바닥·사람·조각 간 접촉을 해제하고 아래쪽 속도와 회전을 주어 낙하시킨다. 조각의 회전된 정사각형 전체가 화면 아래로 나간 뒤에만 제거한다. `finished`가 되면 PigeonFlock이 치킨 상태를 비우며, 치킨이 있던 프레임에는 stillFor를 계속 0으로 유지해 낙하 시간에 다음 비둘기 대기를 미리 누적하지 않는다. 화면 크기 변경·인식 손실 중에도 정리 순서를 유지한다.
- `src/pigeon-renderer.ts`: confidence alpha로 사람 누끼 합성, 자연스러운 포즈/미세한 호흡, 1.3초 날갯짓 접근/감속 착지, 비행, 치킨 이미지 회전, 번개·플래시. 날개 변형 16프레임은 이미지 로드 후 한 번 캐시하고 몸통/머리/발을 변형하지 않는다.

## 이미지 파일

내장 imagegen으로 사용자 레퍼런스를 참고해 생성한 투명 PNG다. 원본 첨부 사진 자체가 아니다. 생성 원본을 Codex generated_images에 남기고 다음 프로젝트 경로에 복사했다.

- `src/assets/pigeon-perched.png`
- `src/assets/pigeon-flying.png`
- `src/assets/pigeon-chicken.png` — 1254×1254, alpha 확인.
- 최종 프롬프트 전문: `src/assets/pigeon-assets.prompt.md`.

새 의존성은 추가하지 않았다.

## 최적화

- 카메라·추론 해상도/빈도와 화면 표시 주기는 낮추지 않았다. 마스크 alpha 256단계 lookup, ImageData 재사용, 레이아웃/포즈 캐시, 변경된 DOM 값만 갱신하여 반복 계산·할당을 줄였다.
- `scripts/optimize-png.mjs`: PNG의 IDAT만 무손실 재압축하고 모든 다른 청크를 보존한다. 총 9개 PNG의 디코딩된 RGBA가 이전 스냅샷과 정확히 동일하다. 원본 합계 16,874,238 → 15,049,080 bytes (1,825,158 bytes 감소), 8개 파일 변경이다.
- `scripts/precompress.mjs`, `server/static-files.mjs`: 빌드 후 HTML/JS/CSS/모델/WASM을 사전 Brotli/gzip 압축하며 `npm start`가 Accept-Encoding 협상, 적절한 MIME, ETag/Last-Modified/HEAD/304, 해시 자산 immutable 캐시를 처리한다. 원본과 fallback도 유지한다. 32개 대상 파일 28,150,722 → Brotli 13,071,404 bytes, gzip 13,971,543 bytes. 64개 압축 사본을 해제해 원본과 정확히 일치함을 검증했다. Vite 개발 서버나 preview에서 이 사전 압축 사용을 보장하는 설정은 아니다.

## 검증

- HTTPS·FEED·비행·치킨 크기·압축 변경 후 전체 테스트 및 빌드를 재실행했다. 새 테스트의 HTTP 서버는 임시 fixture이며 개발 서버를 시작한 것이 아니다. TLS는 createSecureContext와 Vite resolveConfig로 검사해 포트를 열지 않았다. 실제 브라우저 검수 제한은 동일하다.
- `npm test`: **122 passed / 0 failed**, 약 1.42초. 기존 114개 + FEED/시작 비행/마스크 5개 + HTTPS 2개 + HTTP 압축 협상 1개.
- `npm run build`: TypeScript·Vite 성공, dist 갱신. 기존 Three.js 약 587.5kB chunk의 500kB 경고만 남는다.
- 이전 세션에서 페이지·page/renderer/model 모듈·치킨 PNG HTTP 200을 확인했다. 최신 HTTPS 설정으로 실제 LAN 브라우저 연결은 수행하지 않았다.
- 테스트: 3초 간격, 10마리 제한, 동작/인식 손실, 날아가기, 30/60/144Hz, 스크롤 복귀, 발/머리 접촉·포즈 변화, 마지막 착지 후 번개 활성, 중복 변환 방지, 양옆 낙하·다층 쌓임·비관통·멈춤·크기 변경, 번개 후 3초 유지와 실제 아래쪽 낙하, 완전 퇴장 이후에만 새 대기를 시작하는 순서, 반복 라운드/크기 변경/인식 손실 중 치킨 정리.
- `/tmp/pigeon-render-review.mjs`에서 실제 PigeonRenderer와 합성 인물을 사용했다. 배경 alpha=0, 사람 alpha=255, bitmap close 1회를 확인했다.
- 확인한 오프라인 PNG: `/tmp/pigeon-minimal-idle.png`, `pigeon-minimal-hover.png`, `pigeon-review-three.png`, `pigeon-storm-0.06.png`, `pigeon-storm-2.png`, `pigeon-storm-8.png`. 시작/호버·포즈 변화·번개·치킨 낙하/쌓임을 확인했다. **실제 브라우저 스크린샷이나 카메라 영상은 아니다.**
- 3초 퇴장 수정 후 `/tmp/pigeon-storm-3.2.png`와 `pigeon-storm-3.85.png`를 재렌더해 아래로 떨어지는 장면과 퇴장 후 빈 장면을 확인했다. 해당 합성 장면에서는 2.9초에 10조각 유지, 3.5초에 1조각, 3.85초에 0조각이었다.
- 임시 Node Canvas는 기존 `/tmp/snow-render-review/node_modules/@napi-rs/canvas`를 재사용했다. 프로젝트 의존성에는 넣지 않았다. 임시 파일은 사라질 수 있다.

- `/tmp/pigeon-opt-qa.mjs`: 실제 렌더러의 사람 누끼·시작·호버·3마리 탑·손 흔든 뒤 비행을 기존 코드/이미지와 비교해 RGBA 정확히 일치함을 확인했다. 10개 치킨은 이전 크기 대비 정확히 1.15배다. `/tmp/pigeon-feed-takeoff-qa.png`의 0–1.1초 오프라인 렌더로 날갯짓/퇴장·모이 분산/소멸을 확인했다. 웹 레이아웃 스크린샷은 아니다.
- HTTPS 인증서 SAN의 localhost·127.0.0.1·::1·172.30.1.63, CA 서명·키 일치·만료 임박 갱신 판정, Vite HTTPS/host/파일 접근 제외, preview HTTP 유지 검사 통과. public/dist에는 PEM/KEY가 없다.

## 남은 실물 검수

- 이전 컴퓨터 제어 시 browser host unavailable / Computer Use permissions are not granted였다. 권한을 우회하지 않았다. 실제 브라우저·카메라 검수는 미완료다.
- 실제 조명/배경에서 세 모델 초기화·CPU fallback·마스크 경계·머리/모자 정합·손 흔들기·몸 정지 감도·치킨과 움직이는 사람의 좌우 경계 관계를 확인한다.
- 브라우저의 고정 제목·sticky canvas·스크롤·호버·번개 버튼 전환·권한 거절/재시도·준비 중 취소·모바일 방향 전환·백그라운드 복귀를 확인한다.
- 프레임 시간·기기 발열은 측정하지 않았다. 자동 테스트나 오프라인 렌더를 실물 검수로 보고하지 않는다.
- 기존 Snow/WaterTouch 기록은 docs/HANDOFF_Snow_WaterTouch.md에 별도로 보존한다.
