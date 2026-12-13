# Radiant Presenter — Architecture & Feature Baseline (Anti-Regression Specification)

이 문서는 **Radiant Presenter (예배 및 방송 자막·배경 프레젠테이션 워크스테이션)**의 구현된 모든 핵심 기능, UI/UX 디자인 시스템 규격, 독립 OS 윈도우 아키텍처, 그리고 향후 개발 시 **절대 훼손되거나 다른 방향으로 변질되어서는 안 되는 필수 보존 제약사항(Invariants)**을 정의합니다.

모든 코드 수정 후에는 반드시 [`verify-harness.ps1`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/verify-harness.ps1) 자동화 검증 스크립트를 실행하여 **TypeScript 컴파일, Vite 프론트엔드 번들링, 핵심 기능 및 디자인 토큰 정적 무결성(유니코드 이모지 0개 검증 포함), Rust Cargo 체크** 4단계 게이트가 모두 `PASS` 상태인지 확인해야 합니다.

---

## 1. 프로페셔널 데스크톱 워크스테이션 디자인 시스템 (ArtCraft Light / Linear Dark)

### 1.1 유니코드 이모지 전면 금지 (Zero Unicode Emojis Policy)
- **절대 금지 규칙**: [`src/App.tsx`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/src/App.tsx) 및 [`src/App.css`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/src/App.css) 내에 유니코드 그림 이모지(Unicode Emoji: `[\u2600-\u27BF]`, `[\uD83C-\uDBFF][\uDC00-\uDFFF]` 대역)를 **단 1개도 사용할 수 없습니다.**
- **아이콘 및 배지 규격**:
  - 모든 아이콘은 `1.75px` 선 두께의 정밀 인라인 SVG 벡터 아이콘(`.ws-svg-icon`)으로만 렌더링합니다.
  - 상태 표시 및 카테고리 구분은 정교한 1px 보더 텍스트 배지(`[개별]`, `[배경]`, `ON AIR`, `STANDBY`, `1. 경배와 찬양` 등)와 상태 도트(`.on-air-red-dot`, `.linear-status-circle`)로만 표현합니다.
- **피해야 할 AI 템플릿 패턴**:
  - 과도한 그라데이션, 글래스모피즘(`backdrop-filter`), 과장된 둥근 카드(`border-radius > 8px`), 모바일 앱이나 SaaS 랜딩페이지 같은 넓은 여백은 절대 사용하지 않습니다.
  - 데스크톱 유틸리티 규격의 `4px ~ 6px` 라운드 모서리와 `1px solid` 미세 보더(`var(--border-subtle)`, `var(--border-card)`)를 유지합니다.

### 1.2 듀얼 워크스테이션 테마 전환 (`[data-theme="dark" | "light"]`)
- **테마 상태 및 동기화**:
  - `uiTheme` 상태(`"dark" | "light"`)와 `toggleUiTheme` 함수를 통해 최상단 타이틀바 우측의 단일 **`라이트 모드 / 다크 모드`** 버튼에서 즉시 전환합니다 (중복된 하단 `라이트` 버튼 및 좌측 `R Radiant / LIGHT` 중복 브랜드 행은 제거된 단일 헤더 구조를 유지합니다).
  - 선택된 테마는 `localStorage.getItem("radiant_ui_theme_v2")`에 영구 저장되며, `storage` 이벤트를 통해 **메인 콘솔, 독립 슬라이드 편집 창, 실시간 송출 창(`Output #1~#4`)**에 실시간 동기화됩니다.
- **Linear Carbon Dark 테마 (`[data-theme="dark"]`)**:
  - 캔버스 `#16171B`, 사이드바 `#121316`, 패널 `#1C1D22`, 카드 `#202228`, 액센트 인디고 `#5E6AD2`.
- **ArtCraft Warm Ivory Light 테마 (`[data-theme="light"]`)**:
  - 웜 아이보리/웜그레이 배경 `#F5F4EF`, 사이드바 `#ECEAE3`, 순백 카드 표면 `#FFFFFF`, 미세 보더 `rgba(24, 24, 27, 0.11)`, 스카이/블루 포인트 컬러 `#2563EB`.

### 1.3 프로그램 전체 통일 폰트 규격 & 송출 자막 폰트 커스터마이징 분리
- **프로그램 UI 통일 폰트 (`--font-unified`)**:
  - 프로그램의 모든 메뉴, 버튼, 배지, 섹션 타이틀, 리스트, 상태 표시줄은 `"Malgun Gothic", "맑은 고딕", "Pretendard", "Apple SD Gothic Neo", "Segoe UI", sans-serif` 및 `font-weight: 600` 세미볼드 규격으로 통일하여 선명한 한국어 가독성을 유지합니다.
- **송출 자막 폰트 커스터마이징 및 사용자 폰트 추가 엔진 (`FONT_FAMILY_OPTIONS` / `customFonts` / `handleImportFontFile`)**:
  - 오퍼레이터가 자막을 수정할 때 **독립 슬라이드 편집 창(`slide-editor-window`)**, **인라인 슬라이드 편집 박스(`.slide-edit-box`)**, 그리고 **메인 상단 스타일 툴바(`.console-header`)**에서 송출 자막 폰트를 자유롭게 변경하거나 **새로운 폰트를 직접 추가**할 수 있습니다.
  - **새 자막 폰트 추가 및 Windows 설치 폰트 자동 연동 (`list_system_fonts`)**:
    - **Windows 설치 폰트 전체 자동 연동**: 프로그램 실행 시 `list_system_fonts` Tauri 백엔드 명령어가 Windows(`System.Drawing.Text.InstalledFontCollection`)에 설치된 모든 시스템/사용자 폰트를 자동으로 스캔(한글 폰트 우선 정렬)하여 자막 폰트 선택 드롭다운에 자동으로 표시합니다.
    - `+ 폰트 파일 추가` (`+ 폰트`): PC의 `.ttf`, `.otf`, `.woff`, `.woff2` 폰트 파일을 선택하면 `FontFace` API 및 `IndexedDB`(`FONT_STORE_NAME`)에 영구 등록되어 모든 창에서 즉시 사용 가능합니다.
    - `+ 폰트 이름 추가`: PC에 설치된 시스템 폰트 이름(예: `에스코어 드림`, `GmarketSans`, `나눔스퀘어`)을 입력하여 즉시 목록에 추가하고 적용할 수 있습니다.
  - 기본 내장 자막 폰트 목록(`FONT_FAMILY_OPTIONS`):
    1. `맑은 고딕 (기본 표준)`
    2. `프리텐다드 / 네오 고딕`
    3. `나눔고딕 (부드러운 고딕)`
    4. `바탕 / 명조체 (성경 말씀용)`
    5. `궁서체 (전통 예배용)`
    6. `돋움체 (선명한 클래식)`
    7. `임팩트 볼드 (찬양 강조용)`
  - 전체 기본 자막 폰트(`fontFamily` in `STYLE_STORAGE_KEY`)뿐만 아니라 슬라이드별 개별 폰트(`SlideItem.fontFamily`)도 지원하며, 선택 즉시 **슬라이드 편집 창 16:9 미리보기**, **우측 16:9 라이브 미리보기**, **실시간 송출 창(`ProportionalSubtitleStage`)**에 1:1 동일한 폰트로 렌더링됩니다.

### 1.4 송출 중(ON AIR) 빨간불 인디케이터 규격
- 현재 송출 중인 상태(`ON AIR`)를 나타내는 모든 원형 인디케이터는 반드시 **선명한 레드 도트(`#EF4444`)와 붉은 발광 효과(`box-shadow: 0 0 8px rgba(239, 68, 68, 0.85)`)**로 표시되어야 합니다:
  - `.on-air-red-dot.is-active`: 슬라이드 카드 상단 `ON AIR` 배지, 우측 인스펙터 `ON AIR` 배지, 송출 창 상단 타이틀바 `ON AIR` 배지.
  - `.linear-status-circle.is-active`: 중앙 통합 덱에서 현재 송출 중인 섹션 헤더 좌측 원형 인디케이터.

---

## 2. 레이아웃 및 프레임 정합성 규격 (3-Pane Workstation Layout)

### 2.1 불필요한 중복 UI 제거 및 직관적 구성
- **좌측 사이드바 (`214px` 고정, `.linear-sidebar`)**:
  - 워크스페이스 브랜드(`Radiant`), 테마 전환 버튼, `+ New section` 버튼, 가사/말씀 검색창, `전체 예배 덱` 버튼, 그리고 **`Sections` 리스트**(한 줄 말줄임표 `text-overflow: ellipsis` 정렬)만 깔끔하게 배치합니다.
  - 하단의 `Sections` 리스트와 기능이 중복되던 상단 카테고리 필터(찬양/기도/말씀/광고 섹션 필터 탭)는 제거된 상태를 유지합니다.
  - 사이드바 최하단에는 원클릭 **`예배 저장`** / **`예배 불러오기`** 버튼만 심플하게 배치합니다.
- **중앙 메인 영역 (`1fr`, `.linear-main-area`)**:
  - 상단 액션 바(`.linear-view-bar`, `38px`): 현재 예배 섹션/슬라이드 요약 및 `+ 찬양`, `+ 기도`, `+ 말씀`, `+ 광고` 섹션 추가 버튼, `섹션 설정`, `자막 숨김 (ESC)`, `초기화`.
  - 자막 스타일 & 전환 툴바(`.console-header`, `34px`): **자막 폰트 선택**, 전환 효과(`Fade`, `Slide Up` 등), 글자 크기(`30~90pt`), 배경 불투명도(`0~90%`), 세로 위치(`하단/중앙/상단`), 박스 형태(`박스/와이드/투명`), 가로 정렬, 테두리 두께, 글자 색상 스와치.
  - 통합 예배 섹션 & 슬라이드 그리드(`.pro-unified-scroll`): 각 섹션 그룹(`.pro-section-group`)과 슬라이드 카드 그리드(`.pro-section-grid`, `minmax(240px, 1fr)`, 카드 높이 `114px`).
  - 하단 배경 미디어 소스 빈(`.media-bin-container`): 상단 드래그 핸들로 높이(`130px ~ 480px`) 조절 가능, 5열 썸네일 그리드.
- **우측 보조 인스펙터 패널 (`348px` 고정, `.right-column`)**:
  - `16:9` 실시간 송출 미리보기 모니터(`.preview-16-9`), 현재 송출 자막/배경 상태 요약, 가사/말씀 빠른 대량 등록(빈 줄 기준 슬라이드 자동 분할), 다중 디스플레이 송출 제어(`Output #1 ~ #4`).

### 2.2 슬라이드 카드 헤더/푸터 충돌 방지 규격
- 각 슬라이드 카드(`.slide-card`)는 상단 헤더(`.slide-card-header`), 중앙 가사 본문(`.slide-lyric-preview`, 최대 2줄 클램프), 하단 배경 배지 푸터(`.slide-card-footer`)의 3단 구조로 분리되어 배지끼리 절대 겹치지 않아야 합니다.

---

## 3. 멀티 윈도우 & 실시간 송출 분리 아키텍처 (Critical Behavioral Rules)

### 3.1 네이티브 프레임리스 OS 윈도우 (`decorations: false`)
- [`src-tauri/tauri.conf.json`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/src-tauri/tauri.conf.json) 및 [`src-tauri/src/lib.rs`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/src-tauri/src/lib.rs)에서 생성되는 모든 창(**메인 콘솔 `main`, 실시간 송출 창 `output`~`output-4`, 독립 슬라이드 편집 창 `slide-editor`**)은 반드시 `decorations: false`를 사용하여 하얀색 OS 기본 타이틀바가 나타나지 않도록 합니다.
- 모든 창은 커스텀 타이틀바(`.custom-titlebar` 또는 `.slide-editor-window-header`)를 통해 드래그 이동(`start_dragging`), 최소화, 최대화/전체화면 전환, 닫기/숨기기를 지원합니다.
- 메인 창을 닫을 때(`CloseRequested`) `app_handle.exit(0)`을 호출하여 백그라운드 프로세스가 남지 않고 즉시 완전 종료되도록 보장합니다.

### 3.2 독립 슬라이드 편집 창 (`slide-editor`) 및 실시간 송출 완벽 분리
- **독립 OS 윈도우 동작**:
  - 슬라이드 카드를 **우클릭 → `슬라이드 수정 창 열기 (독립 창)`** 또는 **더블클릭**하면 `open_slide_editor_window` Tauri 커맨드를 통해 독립 네이티브 윈도우(`/?editor=1`)가 열립니다.
  - 이 창은 메인 프로그램 프레임 밖이나 보조 모니터 어디로든 자유롭게 이동할 수 있으며, 사용자가 명시적으로 `닫기`, `수정 완료`, `저장 및 즉시 송출`, 또는 `ESC`를 누르기 전까지 스스로 닫히지 않습니다.
- **실시간 송출 화면(ON AIR) 무결성 보장**:
  - 슬라이드 편집 창을 열거나, 가사/태그/폰트를 수정하거나, 슬라이드/섹션 배경을 변경(`handleAssignSlideBackground`, `handleAssignDeckBackground`)할 때 **현재 실시간으로 송출 중인 배경 영상이나 송출 자막이 절대로 영향을 받아 바뀌어서는 안 됩니다.**
  - 편집 창 내부의 우측 `16:9 미리보기`(`editorPreviewStageRef`)에서만 변경된 배경(`VisualMediaCueThumb` + `LivePreviewMediaLayer`)과 변경된 자막 폰트/스타일(`ProportionalSubtitleStage`)을 즉시 확인합니다.
  - 실제 실시간 송출(`trigger_video`, `trigger_slide`)은 오직 사용자가 **슬라이드 카드를 좌클릭**하거나 편집 창에서 **`저장 및 즉시 송출`** 버튼을 클릭했을 때만 실행됩니다.

### 3.3 원클릭 예배 저장 및 파일 불러오기
- 좌측 사이드바 하단의 **`예배 저장`** 버튼을 누르면 복잡한 팝업 없이 즉시 현재 날짜/제목 기준 `.radiant.json` 파일로 다운로드 저장되고 동시에 로컬 `projects/` 폴더에도 자동 보관됩니다.
- **`예배 불러오기`** 버튼을 누르면 즉시 파일 선택 창이 열려 `.radiant.json` 파일을 불러오며, 예배 섹션/슬라이드/배경/자막 폰트 및 스타일 설정이 한 번에 복원됩니다.

---

## 4. 성능 및 WebView2 안정성 절대 규칙 (Zero-Lag Rules)

1. **`contain: strict` / `contain: size` 절대 금지**:
   - [`src/App.css`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/src/App.css)에서 `contain: strict` 또는 `contain: size`를 사용하면 Flex/Grid 높이가 `0px`로 붕괴하므로 절대 사용하지 않습니다.
2. **`backdrop-filter: blur(...)` 및 `filter: blur(...)` 절대 금지**:
   - 고해상도 4K 비디오 재생 중 GPU 합성 지연을 유발하므로 CSS 블러 필터를 절대 사용하지 않습니다.
3. **릴리즈 바이너리 최신화 및 `WebView2Loader.dll` 번들링 무결성 원칙**:
   - 타 PC(Windows 10/11)에 설치 파일(`Radiant Presenter_0.1.0_x64-setup.exe`)만 가져가도 `WebView2Loader.dll` 누락 오류가 절대 발생하지 않도록 [`src-tauri/tauri.conf.json`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/src-tauri/tauri.conf.json)의 `"resources": ["WebView2Loader.dll"]` 및 `webviewInstallMode` 설정과 `src-tauri/WebView2Loader.dll`, 루트 `WebView2Loader.dll` 파일을 반드시 유지합니다.
   - 코드 수정 및 [`verify-harness.ps1`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/verify-harness.ps1) 통과 후에는 반드시 최신 빌드 실행 파일을 프로젝트 루트의 `Radiant Presenter.exe` 및 `Radiant Presenter_0.1.0_x64-setup.exe`에 복사하여 어떤 실행 파일로 실행하든 동일한 최신 버전이 구동되도록 유지합니다.
4. **Windows WebView2 마우스 커서 무결성 (`cursor: grab/grabbing` 금지 및 창모드 포인터 유지)**:
   - Windows WebView2에서 저해상도 비트맵 손바닥 커서로 깨져 보이는 `cursor: grab` 및 `cursor: grabbing`은 [`src/App.css`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/src/App.css) 전체에서 절대 사용하지 않으며, `.output-stage-container`는 `cursor: default`를 유지합니다.
   - 통합 창모드 송출(`!isFullscreen`)에서는 마우스 커서 숨김(`cursor-hidden`)이 작동하지 않고, 전체화면 송출(`isFullscreen && !showHud`) 시에만 자동 숨김이 적용됩니다.
5. **RADIANT CHURCH 커스텀 아이콘 전체 적용 (Windows `.exe` / 작업표시줄 / 설치 파일 / 내부 UI)**:
   - [`src-tauri/build.rs`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/src-tauri/build.rs)의 `cargo:rerun-if-changed=icons/icon.ico` 설정을 통해 Windows PE `.rsrc` 리소스 테이블에 [`src-tauri/icons/icon.ico`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/src-tauri/icons/icon.ico)(6단계 다중 해상도 ICO)가 항상 최신 상태로 임베딩되도록 보장합니다.
   - [`src-tauri/src/lib.rs`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/src-tauri/src/lib.rs)의 `apply_radiant_window_icon` 함수를 통해 `main`, `output`(`output`~`output-4`), `slide-editor` 모든 네이티브 윈도우 생성 및 초기화 시 런타임 아이콘(`set_icon`)을 명시적으로 지정하여 작업표시줄(Taskbar) 및 `Alt+Tab`에 RADIANT CHURCH 아이콘이 즉시 표시되도록 보장합니다.
   - 프로그램 내부 UI에서는 `RadiantChurchBrandBadge` 컴포넌트를 통해 상단 타이틀바와 좌측 사이드바 브랜드 카드(`.radiant-sidebar-brand-card`)에 동일한 아이콘을 렌더링합니다.

---

## 5. 성경 말씀 추가 스튜디오 (`BIBLE STUDIO` · 66권 전체 · 31,102절 내장)

- **모달 헤더 규격**:
  - 상단 헤더에는 불필요한 부연 설명 문구 없이 `<span className="pro-cat-badge cat-sermon">BIBLE STUDIO</span>` 배지만 깔끔하게 표시합니다.
- **비연속 독립 절 선택 (`1, 3, 7` 형식) 및 구간 선택 (`1~6` 형식) 동시 지원**:
  - 절 입력란에 `1, 3, 7` 또는 `1-3, 5, 7-9`처럼 콤마(`,`)와 하이픈(`-`)을 조합하여 입력하거나(`parseVerseSpecList`), 절 리스트에서 개별 체크박스를 클릭해 비연속 구절을 독립적으로 담고 송출할 수 있습니다.
- **실시간 송출 즉시 반영 보장**:
  - `decksRef.current` 동기 갱신을 통해 성경 말씀을 새 섹션으로 추가하거나 추가 후 즉시 송출할 때 미리보기와 실제 송출 창(`Output #1~#4`)에 100% 동시에 반영됩니다.

---

## 6. 찬양 가사 통합 검색 및 2줄 자동 분할 스튜디오 (`PRAISE STUDIO` · 5,101곡 내장 + 온라인 검색)

- **모달 헤더 규격**:
  - `BIBLE STUDIO`와 동일하게 상단 헤더에는 부연 설명 텍스트 없이 `<span className="pro-cat-badge cat-praise">PRAISE STUDIO</span>` 배지만 깔끔하게 표시합니다.
- **오프라인 대용량 찬양 DB ([`public/praise/praise_catalog.json`](file:///c:/Users/C/Desktop/Google/%ED%94%84%EB%A0%88%EC%A0%A0%ED%84%B0/public/praise/praise_catalog.json)) 및 전곡 가상 스크롤 표시**:
  - **새찬송가 1장 ~ 645장 전곡(645곡)** + **한국 교회에서 가장 많이 부르는 CCM·워십(4,456곡)** = **총 5,101곡**의 정제된 가사가 오프라인 내장되어 있습니다.
  - `searchOfflinePraiseCatalog`는 인위적인 212곡 제한(`.slice(0, 80)` 등) 없이 **전체(5,101곡)**, **새찬송가(645곡)**, **CCM·워십(4,456곡)** 목록 전체를 반환하며, `.bible-verse-list`의 **가상 스크롤(Virtualized Windowing, `praiseListScrollTop`)**을 통해 GTX 1060 3GB 환경에서도 `#1`번부터 `#5,101`번까지 60FPS로 끊김 없이 탐색할 수 있습니다.
  - 내장 DB에 없는 최신 곡은 `search_praise_lyrics_online` 및 `fetch_praise_track_lyrics` Tauri 백엔드 명령어로 실시간 검색하여 가져올 수 있습니다.
- **2줄 자동 분할 엔진 (`splitPraiseLyricsIntoSlides`)**:
  - 찬양 가사를 선택하거나 직접 붙여넣으면 기본적으로 **슬라이드당 2줄씩(`1줄 / 2줄 / 3줄 / 4줄 / 단락 기준` 선택 가능)** 자동으로 분할하며, `[1절]`, `[2절]`, `[후렴]`, `[Bridge]` 태그를 자동 인식해 섹션 태그로 부여합니다.
  - 우측 빠른 대량 등록 패널에서도 `1줄씩 / 2줄씩 / 3줄씩 / 4줄씩 / 빈줄기준` 버튼으로 즉시 분할 등록이 가능합니다.

---

## 7. 덱/슬라이드별 독립 정렬, 다중 선택(Shift/Ctrl) 및 전환 애니메이션 초(s) 설정

1. **덱별 & 슬라이드별 독립 정렬 및 스타일 (`textAlign`, `verticalAlign`, `boxStyle`)**:
   - 상단 툴바에서 정렬(좌측/가운데/우측 등)을 변경할 때 모든 덱이 일괄 변경되지 않고, **선택된 슬라이드(또는 현재 활성 덱)**에만 독립적으로 적용됩니다.
2. **좌측 `Sections`(덱) 및 중앙 슬라이드 카드 다중 선택 (`Shift+클릭`, `Ctrl+클릭`) & 우클릭 일괄 삭제**:
   - 좌측 사이드바 `Sections` 목록과 중앙 슬라이드 그리드 모두 `Shift+클릭`(연속 범위 선택) 및 `Ctrl+클릭`(개별 추가/해제) 다중 선택과 마우스 우클릭 컨텍스트 메뉴를 통한 일괄 삭제를 지원합니다.
3. **자막 전환 애니메이션 시간(초) 설정 (`transitionDuration`)**:
   - 전환 애니메이션 옆 드롭다운에서 `0.15초(초고속) ~ 1.50초`까지 전환 속도를 직접 설정할 수 있으며 실시간 송출 창에 즉시 동기화됩니다.
4. **16:9 송출 자막 여백 최적화 (`maxWidth: 94%`)**:
   - `ProportionalSubtitleStage`의 좌우 여백을 줄여(`maxWidth: 94%`, `padding: 1.5% 2.8%`) 글자 크기를 키워도 2줄 가사가 3줄로 넘어가지 않고 여유 있게 2줄로 유지됩니다.
