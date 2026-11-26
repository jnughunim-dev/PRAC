> 공통 설정 갱신(2026-11-12): 기본 화면은 Pigeon Attack이며 페이지 이동 UI는 제거했다. 개발 서버는 mkcert HTTPS/0.0.0.0를 사용한다. 최신 지시에 따라 에이전트가 개발 서버를 직접 실행하지 않는다. 실행·CA 신뢰·LAN 공유는 `docs/HTTPS.md`, 최신 기능과 검증은 `docs/HANDOFF_Pigeon_Attack.md`를 따른다. 아래 기존 HTTP 검증/PID는 당시 기록이다.

# Snow 추가 및 WaterTouch 최적화 인수인계

갱신: 2026-11-12 20:32 KST. 이번 인수인계 턴에서는 이 문서만 작성했다. 코드 수정, 빌드, Git 초기화·커밋은 하지 않았다.

## 현재 목표와 완료 조건

- 8번 **Snow**: 카메라 위의 구름을 검지로 찌르면 눈이 내리고, HumanSeg 경계에서 중력·마찰·눈 사이 접촉으로 쌓이거나 떨어져야 한다. 눈이 내리는 동안 입을 벌리면 입 주변에 김이 생기고, 검지로 지워 그림을 그릴 수 있으며 김은 서서히 사라져야 한다.
- 직전 작업 **WaterTouch 최적화**: 기존 영상·그래픽·기능을 유지하면서 중복 CPU 계산, GPU 전송, 렌더링과 DOM 갱신을 줄인다. 해상도나 추적 빈도를 낮춰 성능을 개선하는 방식은 사용자 요구에 맞지 않는다.
- 두 작업 모두 코드 구현·자동 검증은 완료했다. 남은 완료 조건은 실제 카메라에서 인식과 시각 효과를 확인하고, 대표 기기에서 프레임 시간·발열을 실측하는 것이다. 현재 결과를 “카메라 실물 검수 완료” 또는 “발열 없음”으로 보고하지 말 것.
- 기존 1–6번 예제와 페이지별 폰트 범위를 보존한다. 새로운 기능 요청 없이 이들을 다시 구현할 필요는 없다.

## 작업 위치·Git·실행 환경

- 작업 디렉터리: `/Users/junghun/Downloads/livecode_prac`
- macOS / zsh / Node.js `v24.22.2`. Vite vanilla TypeScript 앱.
- **Git 저장소가 아니다.** 2026-11-12 20:32 확인한 `git status --short --branch`, `git rev-parse HEAD` 모두 `fatal: not a git repository`였다. 브랜치와 기준 커밋은 없으며, 추적 파일 대비 미커밋 diff를 산출할 수 없다. 임의로 `git init`하지 말 것.
- 기존 `docs/` 및 HANDOFF 문서는 없어서 이 문서를 새로 만들었다. `AGENTS.md` 검색 결과도 없었다.
- 의존성: Three.js `^0.187.0`, MediaPipe Tasks Vision **1.2.3 고정**, ws `^8.22.1`, Vite `^8.3.5`, TypeScript `~7.0.2`.
- 현재 5173 포트는 기존 Node 프로세스 **PID 51532**, IPv4 `*:5173`에서 실행 중이다. 다음 세션에서 PID·서버 상태를 다시 확인하고 기존 서버를 우선 재사용한다.
- URL: `http://localhost:5173/?view=snow`, `http://localhost:5173/?view=water-touch`.
- 카메라는 localhost 또는 HTTPS가 필요하다. 일반 HTTP LAN IP에서는 카메라를 사용할 수 없다. 놀이터 LAN 멀티플레이와 카메라 접근 조건을 혼동하지 말 것.
- 로컬 개발 작업이며 Sites 등록·외부 배포는 진행하지 않았다.

## 페이지와 공통 UI 상태

| 번호 | view | 상태 |
| --- | --- | --- |
| 1 | fireworks | 폭죽 |
| 2 | bubbles | 뽁뽁이 |
| 3 | face | 얼굴표정 |
| 4 | type-dodge | 영어 타자 피하기, 파란 배경·원형 도트 비둘기 |
| 5 | claw | 러버덕 인형뽑기 |
| 6 | playground | 로컬 멀티플레이 놀이터 |
| 7 | water-touch | WaterTouch |
| 8 | snow | Snow |
| 9 | pigeon-attack | Pigeon Attack, **기본 화면** |

`src/main.ts`가 페이지를 선택하고 해당 예제만 동적으로 로드한다. 페이지 이동 UI는 제거했다. 기존 예제는 직접 `?view=...` 주소로 접근할 수 있다.

## 완료한 변경과 주요 파일

### Snow

- `src/snow-page.ts`, `src/snow-style.css`: 카메라 시작/중지/취소, 오류·권한 안내, 네 개의 떠다니는 구름, 손끝 표시, 눈·김 초기화, 상태 카운터. 카메라 없는 명시적 미리보기에는 실루엣 그림·포인터·입김 버튼이 있다.
- `src/snow-worker.ts`: MediaPipe HandLandmarker(양손), FaceLandmarker(얼굴 하나), ImageSegmenter(Selfie Segmenter Landscape). 검지 landmark **8**, 입 안쪽 **13/14**, 입꼬리 **61/291** 사용. 입 벌림은 영상 픽셀 비율을 고려한 입 높이/너비 **0.20 초과**로 판정한다.
- 메인 화면은 1280×720 ideal / 최대 30fps 카메라다. Snow 인식 입력만 640px 너비로 만들며 최대 24fps, 처리 중인 프레임 하나만 유지한다. 손은 각 입력에서, 사람 분할과 얼굴은 번갈아 실행한다. 화면 표시 영상은 이 입력 축소와 별개다.
- `src/snow-simulation.ts`: `PersonSurface`, `SnowWorld`, `FrostField`, `measureMouth`.
  - 사람 category mask(0 배경 / 1 사람)를 부호 있는 거리장으로 변환한다. 거울 영상의 cover 크롭·좌표를 맞추고, 법선으로 눈을 밖으로 투영한다. 팔 사이 빈 공간도 보존한다.
  - 물리는 120Hz 고정 단계. 중력·공기 저항·정지/운동 마찰, 공간 해시를 이용한 눈끼리의 접촉과 여러 겹 쌓임을 구현했다. 경사면에서는 미끄러지고 지지가 사라지면 떨어진다. 이는 **카메라 화면의 2D 실루엣 기반 물리**이며 3D 신체 복원은 아니다.
  - 구름 접촉 진입 시 **9초** 강설, 구름당 초당 25개 방출. 최대 **1,200개**, 90초 수명이며 마지막 5초 동안 표시를 흐리게 한다.
  - 분할 결과가 850ms 이상 오래되면 충돌 표면을 해제한다. 입 결과 유효 시간은 600ms, 검지는 350ms다.
  - 눈이 내리는 중 입을 벌리면 입 주변 Gaussian 김을 생성한다. 검지 경로로 부드러운 선을 지우며, 지운 영역 보호 마스크로 입김이 그림을 즉시 덮지 않게 했다. 김은 30Hz 확산·감쇠로 사라진다.
- `src/snow-renderer.ts`: Three.js 카메라 영상 + 김 마스크에 따른 국소 블러/백색 헤이즈. 구름은 캐시된 Canvas sprite, 눈은 별도 2D canvas에 표시한다. 김은 **카메라 영상**을 흐리게 하며 구름·눈 overlay는 별도로 그린다.
- `tests/snow.test.mjs`: 구름 진입·강설, 전체 실루엣·틈·미러 법선, 눈의 안착·낙하·4겹 이상 쌓임, 급경사 낙하, 입 벌림, 김 지우기·소멸, 입자 제한 검사.

### WaterTouch 최적화

- `src/water-touch.ts`: 원래 파동 방정식·90Hz·Float32 계산 순서를 유지한다. 파동이 도달하지 않아 세 버퍼가 정확히 0인 영역만 계산에서 제외한다. 활동 영역은 단계마다 한 셀 확장한다. `revision`, `isPristine`으로 변경을 추적한다. 작은 잔물결을 임계값으로 잘라내지는 않는다.
- `src/water-renderer.ts`: 변경된 파동만 GPU 업로드. 잔물결이 없는 live 영상에서 VideoTexture 버전이 같으면 동일 프레임을 재렌더링하지 않는다. 불필요한 depth/stencil·화면 clear를 제거하고 GPU preference를 `high-performance`에서 `default`로 바꿨다. 중복 resize를 방지한다.
- `src/water-touch-page.ts`: 변화 없는 카운터는 DOM 갱신하지 않고 텍스트 노드를 재사용한다. 손끝 표시가 없으면 canvas를 반복 지우지 않고, 표시할 때도 이전 표시 영역만 지운다. 강도 값도 이벤트에서 캐시한다.
- **WaterTouch CSS와 굴절 fragment shader는 최적화 전과 동일**하다. 카메라 해상도, 최대 30회/초 손 인식, 파동 격자 크기(긴 축 256), 표시 DPR 상한 1.75와 표시 프레임률을 낮추지 않았다.
- `tests/water-touch.test.mjs`: 기존 파동 데이터 SHA-256 golden 값과 혼합 프레임률·10개 손가락 입력을 비교하는 회귀 테스트, 무변경 시 revision 유지 검사 추가.

### 공통 MediaPipe·서버·문서

- `src/vision-runtime.ts`: module WASM 로더를 한 번 import한 뒤 **각 task 생성 및 GPU→CPU 재시도 직전에 `globalThis.ModuleFactory`를 복원**한다. SDK 1.2.3이 생성 후 이 전역을 비우므로, 캐시된 ES module을 단순 재import하는 것만으로는 다중 task 초기화가 안전하지 않다.
- `src/water-hand-worker.ts`도 같은 런타임 헬퍼를 사용한다. 모델 인식은 모두 browser worker 안에서 수행하며 프레임은 서버에 업로드하지 않는다.
- `public/vendor/mediapipe/`: SDK 1.2.3에 맞춘 `wasm/vision_wasm_module_internal.js` 및 `.wasm`, HandLandmarker float16 v1, FaceLandmarker float16 v1, Selfie Segmenter Landscape float16 v1. 출처·라이선스는 해당 README와 LICENSE에 기록했다. 외부 CDN 없이 실행한다.
- `server/serve.mjs`: `.wasm`의 `application/wasm`, `.task`의 binary MIME을 추가했다. `.tflite`는 기본 octet-stream으로 제공한다.
- `package.json` / lockfile에 MediaPipe가 추가되어 있다. `README.md`에 8개 예제·카메라 사용·최적화 결과를 기록했다. `dist/`는 마지막 성공한 빌드 결과다.

## 커밋되지 않은 변경사항

Git 기준점이 없어 “수정/추가/미추적”을 확정할 수 없다. 위의 Snow·WaterTouch·런타임·모델 파일, `src/main.ts`, `server/serve.mjs`, `package.json`, `package-lock.json`, `README.md`, `dist/`가 최근 구현에서 작성/갱신된 주요 범위다. 기존 다른 예제도 Git 이력 없이 작업 디렉터리에 존재한다. 파일을 복원·삭제하거나 이전 상태라고 단정하지 말 것.

## 중요한 결정과 제약

- 시각 효과를 유지하기 위해 WaterTouch에 해상도/FPS 저하·추적 개수 축소·미세 잔물결의 임계값 절삭을 적용하지 않았다. 최적화는 중복 작업과 정확히 0인 영역에 한정했다.
- Snow는 단순 사람 bounding box가 아닌 전체 segmentation 경계를 사용한다. 눈끼리의 접촉도 처리해야 여러 겹 쌓임이 가능하다.
- GPU 모델 초기화 실패 시 CPU delegate를 재시도한다. 카메라/worker에는 세션 번호를 두어 취소·재시작 뒤 늦게 도착한 결과를 버린다. 페이지 이탈 시 track·worker·GPU 자원을 정리한다.
- 기존 타자 피하기의 영문 Adobe **Sayer Interview MN 활성화는 아직 미완료**다. `VITE_ADOBE_FONTS_CSS_URL`에 사용자 Adobe Web Project CSS URL이 필요하다. 없으면 로컬 Trench Slab 대체. 한글 Pretendard 및 이 폰트 로딩 범위는 **type-dodge 페이지만**이다. 다른 예제에 전역 적용하지 말 것.
- 놀이터는 F 탑승/하차, Space 점프, Shift 버티기다. 서버에 권위 있는 위치·좌석·점프 상태를 둔다. 이 키 배치를 이전 E/Space 버티기로 되돌리지 말 것.

## 실패한 시도와 관찰

- 실제 UI 검수: `cua.getState()`의 browser 목록은 `The browser access host is unavailable`. 이어서 Safari 앱 접근은 `Computer Use permissions are not granted`였다. 실제 카메라나 WebGL 화면 검수는 수행하지 못했다. 권한/보호 장치를 우회하지 않았으며, 카메라 인식 성공을 관찰했다고 보고하면 안 된다.
- 초기 Snow 쌓임 구현은 21개 중 접촉 상태가 1개만 남고 입자가 같은 높이로 겹쳤다. 계산 중 바뀌는 `contact`를 지지 판정에 바로 사용한 것이 문제였다. 별도의 지지 Set, 근접 접촉 허용, 눈 접촉 후 몸 경계 재투영으로 수정했다. 이후 20개가 모두 안착하고 4겹 이상 쌓이는 테스트를 통과했다.
- `/tmp/type-dodge-dot-preview`의 과거 Canvas 의존성은 없어져 오프라인 이미지 생성이 처음 실패했다. 임시 `/tmp/snow-render-review`에만 `@napi-rs/canvas`를 설치해 해결했다. 프로젝트 의존성에는 추가하지 않았다.
- 오프라인 시뮬레이션 그림은 확인했지만 카메라/실제 segmentation이나 GPU shader 검증을 대신하지 않는다.

## 검증 기록

### 이번 문서 작성 시 재확인: 2026-11-12 20:32:25 KST

- `npm test`: **95 passed / 0 failed**, 약 1.30초. 로그 `/tmp/livecode-handoff-tests-20261112.log`.
- `node --version`: `v24.22.2`.
- `curl -s -o /dev/null -w '%{http_code}\n' 'http://127.0.0.1:5173/?view=snow'`: **200**.
- `git status --short --branch`, `git rev-parse HEAD`: Git 저장소 없음. 이는 작업 환경 사실이며 코드 검사 실패가 아니다.
- 인수인계 요청이 문서 수정만 허용하므로 이번 턴에는 빌드를 다시 실행하지 않았다.

### 직전 구현 턴: 2026-11-12, 명령별 정확한 실행 시각은 미기록

- `npm run build`: TypeScript 및 Vite 빌드 성공. Three.js 공유 chunk 약 587.5kB의 500kB 경고는 남아 있지만 실패가 아니다.
- `npm test`: 95개 통과. 위 재실행으로 동일 결과를 확인했다.
- 최적화 전/후 WaterField를 128×96, 256×144, 48×256에서 각각 1,000프레임, 10개 손가락·다른 dt·초기화·가장자리 입력으로 비교: 모든 Float32 값 동일. 기존/현재 refraction shader 문자열도 동일.
- 256×144 / 1,200프레임 / 7회 중앙값의 Node CPU 벤치마크: 연속 10손가락 입력 **148.13 → 130.79ms (11.7% 감소)**, 입력 없는 수면 **127.23 → 0.01ms**. 이는 파동 계산만의 수치이며 전체 카메라 FPS·GPU 성능·기기 온도는 아니다.
- 실제 `FilesetResolver.forVisionTasks(..., true)`로 module JS/WASM 경로를 확인하고 HTTP 200 및 `application/wasm`, `WebAssembly.compile` 성공을 확인했다. Hand task zip의 두 TFLite 파일과 무결성도 확인했다.
- Snow 페이지·worker·face task·segmentation 모델 HTTP 요청 모두 200.
- 모델 SHA-256: Face `64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff`, Selfie Landscape `490e9ea734313e0de10fa0cd9e3c6133e36ea4db2b7a49bde9ef019f72796b8e`.
- `/tmp/snow-visual-review.mjs`로 실제 Snow의 paint 함수와 합성 실루엣을 오프라인 렌더링: 22초 시뮬레이션에서 1,200개 중 462개 접촉, 최대 27층. `/tmp/snow-simulation-review.png`를 확인했다. **실제 카메라 영상 아님**.

## 미완료 작업·미확인 가정

- 실제 카메라에서 모델 3개가 함께 초기화되는지, GPU/CPU fallback, 양손 검지·입 벌림·사람 마스크의 정합을 아직 확인하지 못했다.
- WaterTouch/Snow의 GPU shader 실제 컴파일·출력, 카메라 색상/거울 방향, 모바일 portrait/landscape 크롭, 권한 거절→재시도·취소·백그라운드 복귀는 브라우저에서 미검증이다.
- 장시간 Snow 쌓임과 사람이 빠르게 움직일 때의 마스크 지연·눈 떨림, 김에 그린 선의 유지 시간을 실제 영상에서 조정해야 할 수 있다. 파라미터를 변경하기 전에 관찰 근거를 확보한다.
- 실제 기기의 발열·배터리·전체 프레임 시간을 측정하지 않았다. CPU 미세 벤치마크로 발열 감소를 단정하지 말 것.
- 임시 파일은 다음 세션에서 사라질 수 있다. `/tmp/water-touch-before-20261112.ts`, `/tmp/water-renderer-before-20261112.ts`, `/tmp/water-touch-page-before-20261112.ts`는 비교용 원본이며 영구 기준점이 아니다. 영구 회귀 근거는 `tests/water-touch.test.mjs`의 golden hash다.

## 다음에 실행할 구체적인 단계

1. 이 문서와 `README.md`, 해당 `src/snow-*`, `src/water-*`, `src/vision-runtime.ts`를 읽고 현재 파일을 기준으로 삼는다. 새 사용자 지시가 없으면 코드부터 바꾸지 않는다.
2. `cd /Users/junghun/Downloads/livecode_prac`, `lsof -nP -iTCP:5173 -sTCP:LISTEN`으로 기존 서버 확인. 최신 사용자 지시에 따라 개발 서버는 직접 실행하지 않는다. 사용자가 `npm run cert:trust`와 `npm run dev`로 실행하며, 신뢰한 HTTPS Network 주소를 공유한다.
3. 브라우저/컴퓨터 제어 권한이 실제로 복구되면 Snow를 열어 카메라를 시작한다. 두 검지로 각각 구름 진입/이탈, 머리·어깨·경사진 팔의 쌓임, 사람이 사라질 때 낙하를 확인한다.
4. 강설 중 입을 벌려 입 주변 김이 생성되는지, 입을 닫으면 멈추는지 확인한다. 검지로 연속선을 그린 뒤 선이 즉시 덮이지 않고 김 전체가 서서히 사라지는지 확인한다. 초기화·카메라 끄기·재시작·권한 거절도 확인한다.
5. WaterTouch의 양손 10손끝, 물살·잔물결·손끝 표시·강도 조절·초기화를 확인한다. 데스크톱/터치 기기의 크롭과 방향 전환, 고주사율 표시도 확인한다. 최적화 때문에 해상도나 추적 횟수를 임의로 낮추지 않는다.
6. 실제 기기에서 같은 입력·해상도·실행 시간으로 CPU/GPU 프레임 시간과 온도를 비교한다. 기존 화면을 유지할 수 있는 최적화만 적용한다.
7. 이후 코드를 변경했다면 `npm test`와 `npm run build`를 실행한다. 관찰한 결함만 수정하고 검수 결과와 한계를 이 문서에 갱신한다. Git 도입·외부 배포·Adobe 계정 변경은 별도 사용자 요청 없이 진행하지 않는다.
