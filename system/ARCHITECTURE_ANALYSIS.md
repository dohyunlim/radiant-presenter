# ProPresenter (v21.4.2.0) 역분석 및 차세대 프레젠테이션/자막 송출 시스템 아키텍처 설계서

> **분석 대상 환경 및 메타데이터 기준**
> - **설치 경로**: [`C:\Program Files\Renewed Vision\ProPresenter`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter)
> - **메인 실행 파일**: [`ProPresenter.exe`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.exe) (버전 `21.4.2.0`, x86_64)
> - **분석 도구**: REA (Reverse Engineer Anything) 정적 분석 파이프라인 (`inspect_desktop_application`, `inspect_managed_artifact`, `inspect_managed_members`, `inspect_pe_imports`, `inspect_managed_native_boundaries`, `inspect_analysis_view`)
> - **증거(Evidence) 무결성 원칙**: 본 문서의 모든 메타데이터 토큰(`0x02......` TypeDef, `0x04......` Field, `0x06......` MethodDef, `0x1c......` ModuleRef)은 각 바이너리의 **SHA-256 다이제스트** 및 **.NET Module MVID**에 귀속된 빌드-로컬(Build-Local) 좌표입니다.

---

## 1. 설치 경로 탐색 및 데스크톱 설치 구조 스캔 (Stage 1)

### 1.1 설치 경로 및 데스크톱 패키지 전체 스캔 요약
PowerShell 탐색 및 REA의 `inspect_desktop_application` 도구를 통해 확인한 ProPresenter의 실제 설치 구조는 다음과 같습니다.

- **설치 루트 디렉터리**: [`C:\Program Files\Renewed Vision\ProPresenter`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter)
- **데스크톱 설치 스캔 Evidence ID**:
  - 원본(Parent): `ev_06718928f1e64f50a0e9fcec758562e62324059fc98e0d46f3193caf4ad6a07f`
  - 요약 뷰(Summary View): `ev_5a2a1c5dde62da90d05f7708aceb8446ad8ef6e4061a764d1e4111c017d52ecf`
  - 디렉터리 스냅샷 SHA-256: `d2b2297053593052e0085effc905015c688602b7bdd8e0a3d2e4c4f3b592423b`
- **패키지 구성 통계**:
  - 전체 탐색 항목: **889개** 파일 (`total_bytes`: `629,762,756` bytes, 약 600.6 MB)
  - 바이너리 프로빙(Probed): **210개** (PE32+ 실행 파일 및 DLL)
  - **.NET 관리형 어셈블리 후보(Managed Assembly Candidates)**: **123개** (`.NETCoreApp,Version=v9.0` 및 `.NETStandard,Version=v2.0` 기반)
  - **네이티브 C/C++ 및 Rust FFI 바이너리**: **87개** (`ProCore.dll`, `ssAPI.dll`, `PTW.dll`, FFmpeg 7.x `av*-61.dll`, `Processing.NDI.Lib.x64.dll`, `loro_cs.dll` 등)
  - **런타임 특성**: 자체 포함된(Self-contained) .NET 9.0 + WPF 데스크톱 런타임과 고성능 C/C++ 네이티브 미디어/렌더링 코어(`ProCore.dll` + `ssAPI.dll`), 그리고 Chromium 기반 `WebView2Loader.dll` 및 CEF/네트워크 헬퍼 프로세스([`ProPresenter Helper - Network.exe`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter%20Helper%20-%20Network.exe))가 결합된 **하이브리드 멀티레이어 아키텍처**입니다.

---

### 1.2 4대 핵심 도메인별 주요 바이너리 선별 및 분류표

889개 설치 파일 중 ① 메인 UI/앱 제어, ② 데이터 모델 및 파일 파서(Protobuf/CRDT), ③ 비디오/그래픽/텍스트 렌더링 엔진, ④ 네트워크 제어(API/WebSocket/IPC)를 담당하는 **핵심 바이너리 15종**을 선별하여 REA `inspect_managed_artifact` 및 `inspect_pe_imports`로 정밀 검증한 분류표입니다.

| 역할 영역 | 파일명 | 바이너리 분류 (런타임/언어) | 크기 (Bytes) | SHA-256 / MVID (Managed) | 핵심 역할 및 REA Evidence ID |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **① 메인 UI / 앱 제어** | [`ProPresenter.exe`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.exe) | **Native C++** (`pe32-plus` x64, `.NET AppHost`) | 1,033,064 | SHA-256: `c9f6e96272b61fb06a856a069e9b017c433f801f86e80f1f7a975d74a0387b2d` | .NET 9.0 런타임 부트스트래퍼(AppHost), [`ProPresenter.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.dll) 로드 및 실행 (`ev_c0e5ad783514a82dffdc855365d9a7a0cba3c0415652b9845ded667e0df8f36d`) |
| **① 메인 UI / 앱 제어** | [`ProPresenter.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.dll) | **Managed .NET 9.0** (`il-only` C#, v21.4.2.0) | 4,985,712 | SHA-256: `7934bfb25f45369ff91b0fa2452350df1b7092c526cadbb3a98c70f324f8e094`<br>MVID: `30dd954c-142f-4861-be44-6ac6c4ced349` | 애플리케이션 엔트리포인트(`0x0600006b`), 라이프사이클 및 최상위 워크플로 제어 (`TypeDef`: 1,639, `MethodDef`: 14,491 / `ev_aa00a2fcead24cc498b81fca1d23d2bd604d766483110ebbdc5418d21177beb4`) |
| **① 메인 UI / 앱 제어** | [`ProPresenter.UI.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.UI.dll) | **Managed .NET 9.0** (`il-only` C# / WPF) | 9,076,072 | SHA-256: `f02bd8ab5c12b6c4b5555b1cf6dc675daca4b2876d9cb7c47698ccc93d842742`<br>MVID: `568a0c90-cf31-480a-82f7-652d88464618` | WPF 뷰, 커스텀 컨트롤, 에디터/캔버스 UI, 63개 임베디드 리소스 (`TypeDef`: 1,873, `MethodDef`: 15,300 / `ev_d339bfa4bedc8c49e553d1beb7223b05a318f1f1c06fd4f9f3ea06bfcc6bb532`) |
| **① 메인 UI / 앱 제어** | [`ProPresenter.Controller.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.Controller.dll) | **Managed .NET 9.0** (`il-only` C#) | 912,232 | SHA-256: `a633be2204cb89735d41f3a9b56cb1c411b189be2c89bbb889211a40d71d374f`<br>MVID: `62322dea-d82d-4223-8d05-ff856e8b5a87` | 프레젠테이션/플레이리스트/미디어/스테이지 제어 컨트롤러 계층 (`TypeDef`: 921, `MethodDef`: 5,370 / `ev_c34eba66090adee1be2e9054385dd82a8b2bf8815e34e5f0261ffb0e2f63abe0`) |
| **② 데이터 모델 & 파서** | [`Pro.SerializationInterop.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.SerializationInterop.dll) | **Managed .NET** (`il-only` C# / Protobuf) | 5,798,760 | SHA-256: `ee488eec3c98ec0e2fe6379279dc1a0909ea859d71760fc7911fa970c4d9a9d3`<br>MVID: `df4fe2f2-b8d9-4d78-b643-8ce320c77a21` | `.pro` 파일 및 설정 직렬화를 위한 **Google.Protobuf** 생성 클래스 (`RVProtoData.*`, `TypeDef`: 4,724, `Field`: 18,748, `MethodDef`: 41,620 / `ev_5a294fb395c19062747eca458031bfedfa8833977b50f65690c8c0282d31018b`) |
| **② 데이터 모델 & 파서** | [`Pro.Entity.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Entity.dll) | **Managed .NET 9.0** (`il-only` C#) | 1,129,832 | SHA-256: `349d17d17c25bf3c129c0df01765316af24e480e6843e4ec9558f31f0339f807`<br>MVID: `baa3a4ba-db84-4a34-b282-50f91954de7f` | Protobuf와 Loro CRDT(`Pro.Loro.dll` / `loro_cs.dll`) 기반 상태 동기화 엔티티 계층 (`TypeDef`: 1,773, `MethodDef`: 10,439 / `ev_4e0567f9f07730f2044c4c9d36b0b349e0b16de6801897720ee740b7a1ac3fcc`) |
| **② 데이터 모델 & 파서** | [`ProPresenter.DO.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.DO.dll) | **Managed .NET 9.0** (`il-only` C#) | 4,157,800 | SHA-256: `b762e30226b9cab6f8e64c6b47f864b6c3516cdcc571eaf6abb149cb0760741e`<br>MVID: `6ce03126-ecd7-4e01-8add-034b7198291c` | UI 및 컨트롤러에서 바인딩하는 **반응형 도메인 객체(Domain Objects, DO)** 계층 (`TypeDef`: 3,853, `Field`: 14,368, `MethodDef`: 29,451 / `ev_75302e8e165984eea4d9c3679fe710dcb0c6c53111814c8581418a3dc912415c`) |
| **③ 비디오/그래픽 렌더링** | [`ProCore.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProCore.dll) | **Native C/C++** (`pe32-plus` x64) | 84,262,248 | SHA-256: `48080e333db64d377468e8f384ea34467c8b714dd6717cb9c5a0103b4e5d7cc1` | **핵심 네이티브 렌더링/합성/출력 엔진** (~80.4 MB). `d3d11.dll`, `d3d12.dll`, `dxgi.dll`, `D3DCOMPILER_47.dll`, `ssAPI.dll`, `heif.dll`, `icuuc77.dll` 임포트 (`ev_d0262571ef450ab792a8da1cddead2f3e32e9488aaaba654473a56a5ea91fe99`) |
| **③ 비디오/그래픽 렌더링** | [`ssAPI.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ssAPI.dll) | **Native C/C++** (`pe32-plus` x64) | 4,547,480 | SHA-256: `af12237888ce815ff4fc78a55c3e615863cdc6feaa1ff4759fac33e0f7fc4245` | **저수준 미디어 디코딩 및 비디오 I/O 엔진**. FFmpeg(`avcodec-61`, `avformat-61`, `swscale-8`), `Processing.NDI.Lib.x64.dll`, `d3d11.dll`, `OPENGL32.dll` 직접 호출 (`ev_be397c73f0006d739eaee651e5ad1bf568d59dc6645be728d9fa595a3c1f26d2`) |
| **③ 비디오/그래픽 렌더링** | [`ProCore.Interop.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProCore.Interop.dll) | **Managed .NET 9.0** (`il-only` C# P/Invoke) | 246,640 | SHA-256: `2092c717809b40bffb22418e76ca475a43d429309a7e9f8d55da84cc2fb3c0c1`<br>MVID: `eccd175a-43be-4ba6-bce6-50aae14d3086` | `ProCore.dll`의 C API **104개 함수를 P/Invoke(`cdecl`)로 브리징**하는 핵심 인터롭 어셈블리 (`ev_58220889f4444680c3dd5f1072d4998067015aa849a264db3b118072e61767cd`) |
| **③ 비디오/그래픽 렌더링** | [`RenewedVision.Wpf.Interop.DirectX.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/RenewedVision.Wpf.Interop.DirectX.dll) | **Mixed-Mode C++/CLI** (`cpp-cli-mixed`, x64) | 182,120 | SHA-256: `068beafcd77a768a0370bf36291e9d07322a44aed504f11e4ebb85675c70ebd7`<br>MVID: `df3beedb-4456-484d-99d0-66cd49146dad` | `COMIMAGE_FLAGS_ILONLY=false`, 네이티브 엔트리 `0x5c04`. `d3d9.dll`(`Direct3DCreate9Ex`) 및 `d3d10_1.dll` 공유 텍스처를 WPF `D3DImage`에 연결 (`ev_5c3e8ffc51770ba2865ccb7c3be224d603b66dae0b218b2f673899b584e21afd`) |
| **③ 비디오/그래픽 렌더링** | [`Pro.Text.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Text.dll) & [`PTW.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/PTW.dll) | **Managed .NET 9.0** (`Pro.Text.dll`) + **Native C/C++** (`PTW.dll`) | 362,344 / 1,265,560 | `Pro.Text.dll`: `10c52bea...` (MVID `4bbc431d...`)<br>`PTW.dll`: `19fb8481...` | 고성능 자막/텍스트 조판 및 외곽선(Glyph Outline) 추출 엔진. `Pro.Text.dll`이 `PTW.dll`의 **25개 함수**를 P/Invoke 호출하며 `PTW.dll`은 `fribidi-0.dll`(양방향 유니코드)을 사용 (`ev_b84a6d6b2ca17cca9403a9c0cf12c60ecc452081bb6cbc30ee041f5e72d69192`) |
| **③ 비디오/그래픽 렌더링** | [`avcodec-61.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/avcodec-61.dll) & [`Processing.NDI.Lib.x64.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Processing.NDI.Lib.x64.dll) | **Native C/C++** (`pe32-plus` x64) | 16,690,544 / 28,761,984 | `avcodec-61`: `835619ac...`<br>`NDI`: `2ce05e2c...` | FFmpeg 7.x 코덱 엔진(`libvpl.dll` Intel OneVPL 하드웨어 가속 연동) 및 NewTek/Vizrt NDI IP 비디오 송수신 라이브러리 (`ev_291b01159d9049595c9e124c65433c2073259631693d1e439a7d0e8fa4d91e19`, `ev_ac4806bcdbc0e67a1231019ef53cec1031577042b6ae18fbad6cfbef19798a03`) |
| **④ 네트워크 제어** | [`ProPresenter Helper - Network.exe`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter%20Helper%20-%20Network.exe) | **Native C++** (`pe32-plus` x64) | 34,244,968 | SHA-256: `463366aa9fee00f7cb4dc6bff5c1ad22c1574fc3e1aae6e3223bb4fb38a99ff0` | 외부 네트워크 제어, mDNS(`dnsapi.dll!DnsServiceRegister`), TLS(`LIBEAY32.dll`), 프로세스 간 통신(`RVIPCCore.dll`) 전담 독립 데몬 (`ev_59e6cd2203e0b0d1230c76b96a57c0d36029d5310af1768300ca59aa3d08b6ee`) |
| **④ 네트워크 제어** | [`Pro.Network.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Network.dll), [`Pro.Web.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Web.dll), [`Pro.Interprocess.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Interprocess.dll) | **Managed .NET 9.0** (`il-only` C#) | 25,960 / 50,024 / 73,576 | `Pro.Network`: `ed5c1a8d...`<br>`Pro.Web`: `0bc231ee...`<br>`Pro.Interprocess`: `6401540c...` | REST/WebSocket API 라우팅, Stage App/Remote 앱 연동, `RVIPCCore.dll` 공유메모리/파이프 IPC 관리 (`ev_cde2f1e44b52f6561fe2e10819fe272ece09891baec741602ca139207e73e71b`) |

---

## 2. .NET 어셈블리 정적 분석: 핵심 도메인 및 슬라이드 데이터 구조 추출 (Stage 2)

REA의 내장 .NET 메타데이터/CIL 정적 분석기(`inspect_managed_members` 및 `inspect_analysis_view`)를 사용하여 타깃 코드를 실행하거나 무거운 디컴파일러를 띄우지 않고 추출한 **ProPresenter의 3계층 데이터 아키텍처**입니다.

### 2.1 3계층 도메인 모델 아키텍처 (3-Tier Domain Architecture)

정적 분석 결과, ProPresenter는 동일한 도메인 개념(`Presentation`, `Playlist`, `Slide`, `Cue`, `Action`, `Layer`, `Media`, `Transition`)을 목적에 따라 **3개의 분리된 어셈블리 계층**으로 매핑하여 운용합니다.

```mermaid
flowchart LR
    subgraph Disk["1. 직렬화/파일 포맷 계층 (Pro.SerializationInterop.dll)"]
        PB["Pro.SerializationInterop.RVProtoData.*<br/>(Google.Protobuf IMessage`1 구현체)<br/>.pro 파일 / 설정 파일 파싱"]
    end

    subgraph Sync["2. 영속성/CRDT 동기화 계층 (Pro.Entity.dll + Pro.Loro.dll)"]
        EN["Pro.Entity.*<br/>(_map, WhenChangeHappens)<br/>Loro CRDT(loro_cs.dll) 기반 상태 트리"]
    end

    subgraph Runtime["3. 런타임/반응형 도메인 계층 (ProPresenter.DO.dll + Pro.DO.dll)"]
        DO["ProPresenter.DO.* / Pro.DO.*<br/>(UndoStack, DataModified, VisualInvalidated)<br/>WPF MVVM 및 렌더링 엔진 트리거"]
    end

    PB <-->|"직렬화 / 역직렬화"| EN
    EN <-->|"실시간 변경 전파 (Rx)"| DO
```

---

### 2.2 계층 1: `.pro` 파일 직렬화 스키마 (`Pro.SerializationInterop.dll`)
- **어셈블리 식별자**: SHA-256 `ee488eec3c98ec0e2fe6379279dc1a0909ea859d71760fc7911fa970c4d9a9d3` / MVID `df4fe2f2-b8d9-4d78-b643-8ce320c77a21`
- **REA Evidence IDs**:
  - 전체 TypeDef 목록(4,724개): `ev_4bd762285469ce724fa3c5eb37e01bd76fbdd817873f1db3ef1be3c40d5c8566` (`steps/70`, `80`, `81`, `82`)
  - 상위 도메인 타입 멤버 분석: `ev_d8c7b178824183743100d97ffb081304471b5810f7bc529f444d04fbf49105df` (필드 뷰: `ev_c110ba854eac3b2a94782616d4ae0ed1dbf4eec9cf33943b57cea0b57603709e`)
  - 중첩(Nested) 그래픽/텍스트/미디어 타입 멤버 분석: `ev_2cd09ba12e189fa0ba5dfd7b1d82d335a479156d2536e1c86203ef26b45549f3` (필드 뷰: `ev_e399a5d092f4beab7895782d8589904444054e9176db147e9931118b28c93a93`)

> [!IMPORTANT]
> **핵심 발견: `.pro` 파일은 Google Protocol Buffers (`RVProtoData`) 바이너리 포맷입니다.**
> 모든 직렬화 클래스는 `Pro.SerializationInterop.RVProtoData` 네임스페이스 하위에 선언되어 있으며, `Google.Protobuf.IMessage<T>`(`0x0100000f` 확장)를 구현합니다. 또한 ProPresenter의 슬라이드는 단순한 배열이 아니라 **`Presentation` -> `Cue` (`actions_`) -> `Action` (`SlideType.presentation_`) -> `PresentationSlide` (`baseSlide_`) -> `Slide` (`elements_`) -> `Slide+Types+Element` (`element_`) -> `Graphics+Types+Element`** 구조의 **큐-액션(Cue-Action) 기반 트리**로 저장됩니다.

#### (1) 프레젠테이션 (`Pro.SerializationInterop.RVProtoData.Presentation`)
- **TypeDef Token**: `0x0200007e` (파일 오프셋 `0x1e8374`, 필드 50개, 메서드 60개)
- **주요 필드 코드 근거 (Field Tokens)**:
  - `applicationInfo_` (`0x04000402`), `uuid_` (`0x04000404`), `name_` (`0x04000406`)
  - `lastDateUsed_` (`0x04000408`), `lastModifiedDate_` (`0x0400040a`), `category_` (`0x0400040c`)
  - `notes_` (`0x0400040e`), `background_` (`0x04000410`, 타입: `RVProtoData.Background`)
  - `chordChart_` (`0x04000412`), `selectedArrangement_` (`0x04000414`), `arrangements_` (`0x04000417`, `RepeatedField<Arrangement>` `0x0200089a`)
  - `cueGroups_` (`CueGroup` `0x0200089b`), `cues_` (`RepeatedField<Cue>` `0x0200003b`), `ccli_` (`CCLI` `0x02000897`), `bibleReference_` (`BibleReference` `0x02000898`), `timeline_` (`Timeline` `0x02000899`), `transition_` (`Transition` `0x02000042`), `contentDestination_`, `music_`, `slideShow_` (`SlideShowOneofCase` `0x0200044a`)

#### (2) 플레이리스트 (`PlaylistDocument`, `Playlist`, `PlaylistItem`)
- **`PlaylistDocument`** (`0x0200013e` @ `0x1e90f4`, 필드 15개):
  - `applicationInfo_` (`0x04000ac0`), `type_` (`0x04000ac2`), `rootNode_` (`0x04000ac4`, 타입: `Playlist`), `tags_` (`0x04000ac7`), `liveVideoPlaylist_` (`0x04000ac9`), `downloadsPlaylist_` (`0x04000acb`)
- **`Playlist`** (`0x02000077` @ `0x1e82f6`, 필드 36개):
  - `uuid_` (`0x040003b2`), `name_` (`0x040003b4`), `type_` (`0x040003b6`, `Playlist+Types+Type` `0x02000883`), `expanded_` (`0x040003b8`), `targetedLayerUuid_` (`0x040003ba`), `smartDirectoryPath_` (`0x040003bc`), `hotKey_` (`0x040003be`), `cues_` (`0x040003c1`), `children_` (`0x040003c4`), `timecodeEnabled_` (`0x040003c6`), `timing_` (`0x040003c7`)
  - Oneof 구조: `ChildrenTypeOneofCase` (`0x0200043f`: 하위 폴더 `PlaylistArray` `0x02000885` vs 아이템 목록 `PlaylistItems` `0x02000886`)
- **`PlaylistItem`** (`0x02000078` @ `0x1e8308`, 필드 18개):
  - `uuid_` (`0x040003d6`), `name_` (`0x040003d8`), `tags_` (`0x040003e0`), `isHidden_` (`0x040003e2`), `itemType_` (`0x040003e3`), `itemTypeCase_` (`0x040003e4`, `ItemTypeOneofCase` `0x02000443`: `Header`, `Presentation`, `Cue`, `PlanningCenter`, `Placeholder`)

#### (3) 큐(Cue) 및 액션(Action) — 슬라이드와 미디어를 동시에 트리거하는 핵심 메커니즘
- **`Cue`** (`0x0200003b` @ `0x1e7ebe`, 필드 28개):
  - `uuid_` (`0x04000195`), `name_` (`0x04000197`), `completionTargetType_` (`0x04000199`), `completionTargetUuid_` (`0x0400019b`), `completionActionType_` (`0x0400019d`), `completionActionUuid_` (`0x0400019f`), `triggerTime_` (`0x040001a1`), `hotKey_` (`0x040001a3`), `actions_` (`0x040001a6`, `RepeatedField<Action>`), `pendingImports_` (`0x040001a9`), `isEnabled_` (`0x040001aa`)
- **`Action`** (`0x02000016` @ `0x1e7c24`, 필드 48개):
  - `uuid_` (`0x04000080`), `name_` (`0x04000082`), `label_` (`0x04000084`), `delayTime_` (`0x04000086`), `isEnabled_` (`0x0400008a`), `layerIdentification_` (`0x0400008c`), `duration_` (`0x0400008e`), `type_` (`0x04000090`, `Action+Types+ActionType` `0x0200080e` — 27개 액션 유형)
  - **`Action+ActionTypeDataOneofCase`** (`0x020003da`, 28개 분기): 하나의 Cue 안에 여러 Action이 들어갈 수 있으며, 대표적으로:
    - `SlideType` (`0x02000818` @ `0x1f0c48`): `PresentationSlide` (`0x02000080`)를 포함하여 자막/슬라이드 레이어를 갱신
    - `MediaType` (`0x02000817` @ `0x1f0c36`): `Media` (`0x02000049`) 및 `PlaybackMarker` (`0x02000f2e`)를 포함하여 배경 영상/오디오/라이브 비디오 레이어를 트리거
    - `BackgroundType` (`0x02000819`), `TimerType` (`0x0200081a`), `ClearType` (`0x0200081b`), `StageLayoutType` (`0x0200081e`), `PropType` (`0x02000820`), `MaskType` (`0x02000821`), `AudienceLookType` (`0x02000827`), `AudioInputType` (`0x02000828`), `MacroType` (`0x02000829`)

#### (4) 슬라이드(`PresentationSlide`, `Slide`) 및 레이어 요소(`Slide+Types+Element`, `Graphics+Types+Element`, `Graphics+Types+Text`)
- **`PresentationSlide`** (`0x02000080` @ `0x1e8398`, 필드 13개):
  - `baseSlide_` (`0x04000435`, 타입: `RVProtoData.Slide`), `notes_` (`0x04000437`, 타입: `PresentationSlide+Types+Notes` `0x0200089e`), `templateGuidelines_` (`0x0400043a`), `chordChart_` (`0x0400043c`), `transition_` (`0x0400043e`, 타입: `RVProtoData.Transition`)
- **`Slide`** (`0x0200015c` @ `0x1e9310`, 필드 19개):
  - `elements_` (`0x04000c15`, `RepeatedField<Slide+Types+Element>`), `elementBuildOrder_` (`0x04000c18`), `guidelines_` (`0x04000c1b`), `drawsBackgroundColor_` (`0x04000c1d`), `backgroundColor_` (`0x04000c1f`), `size_` (`0x04000c21`, 타입: `Graphics+Types+Size` `0x02000850`), `uuid_` (`0x04000c23`)
- **`Slide+Types+Element`** (`0x02000a95` @ `0x1f3912`, 필드 22개) & **`SlideElement`** (`0x02000150` @ `0x1e9238`, 필드 15개):
  - `element_` (`0x040031f5`, 타입: `Graphics+Types+Element` `0x0200084d`)
  - 애니메이션 빌드: `buildIn_` (`0x040031f7`, 타입: `Build` `0x02000fe8`), `buildOut_` (`0x040031f9`), `childBuilds_` (`0x04003203`, 타입: `ChildBuild` `0x02000fe9`)
  - 자막 노출 방식 및 동적 바인딩: `info_` (`0x040031fb`), `revealType_` (`0x040031fd`, `TextRevealType` `0x02000fe6`: 전체/불릿/단락별 순차 노출), `revealFromIndex_` (`0x04003205`), `dataLinks_` (`0x04003200`, `DataLink` `0x02000fea` — 타이머, 시계, CCLI, RSS, 현재/다음 슬라이드 텍스트 등 39종 동적 데이터 바인딩), `textScroller_` (`0x04003207`, `TextScroller` `0x02000feb` — 자막 티커/스크롤링)
- **`Graphics+Types+Element`** (`0x0200084d` @ `0x1f1002`, 필드 35개 — 실제 2D 그래픽/텍스트/미디어 셰이프 정의):
  - 식별 및 변환(Transform): `uuid_` (`0x04002523`), `name_` (`0x04002525`), `bounds_` (`0x04002527`, `Graphics+Types+Rect` `0x0200084e`), `rotation_` (`0x04002529`), `opacity_` (`0x0400252b`), `locked_` (`0x0400252d`), `aspectRatioLocked_` (`0x0400252f`), `flipMode_` (`0x0400253e`), `hidden_` (`0x04002540`)
  - 스타일링: `path_` (`0x04002531`, `Graphics+Types+Path` `0x02000852` — 베지어 곡선 및 도형), `fill_` (`0x04002533`, `Graphics+Types+Fill` `0x02000853` — 단색, 그라디언트, 미디어 채우기, 배경 블러/반전 효과), `stroke_` (`0x04002535`, `Stroke` `0x02000857`), `shadow_` (`0x04002537`, `Shadow` `0x02000856`), `feather_` (`0x04002539`, `Feather` `0x02000858`)
  - 텍스트 페이로드: `text_` (`0x0400253b`, `Graphics+Types+Text` `0x02000859`), ` mask_` (`0x04002541`, `MaskOneofCase` `0x02000bf2`: `TextLineMask` 등)
- **`Graphics+Types+Text`** (`0x02000859` @ `0x1f10da`, 필드 25개) 및 **`Graphics+Types+Text+Types+Attributes`** (`0x02000f6e` @ `0x1f9054`, 필드 38개):
  - `Text`: `attributes_` (`0x040025ab`), `shadow_` (`0x040025ad`), `rtfData_` (`0x040025af` — 서식 있는 원본 텍스트 데이터), `verticalAlignment_` (`0x040025b1`), `scaleBehavior_` (`0x040025b3` — 텍스트 자동 크기 조절/축소/확대), `margins_` (`0x040025b5`, `EdgeInsets` `0x02000851`), `isSuperscriptStandardized_` (`0x040025b7`), `transform_` (`0x040025b9`), `transformDelimiter_` (`0x040025bb` — 줄바꿈 제거/구분자 치환), `chordPro_` (`0x040025bd`), `alternateTexts_` (`0x040025c0`)
  - `Attributes`: `font_` (`0x04003ebb`), `capitalization_` (`0x04003ebd`), `underlineStyle_` (`0x04003ec4`), `underlineColor_` (`0x04003ec6`), `paragraphStyle_` (`0x04003ec8`, `Paragraph` `0x02001150`), `kerning_` (`0x04003eca`), `superscript_` (`0x04003ecc`), `strikethroughStyle_` (`0x04003ece`), `strokeWidth_` (`0x04003ed2` — 자막 글자 테두리 두께), `strokeColor_` (`0x04003ed4` — 자막 글자 테두리 색상), `backgroundColor_` (`0x04003ed9`), `ligatureStyle_` (`0x04003edb`), `fill_` (`0x04003edc`, `FillOneofCase` `0x02001074`: `TextSolidFill`, `TextGradientFill`, `CutOutFill`, `MediaFill`, `BackgroundEffect`)

#### (5) 레이어(`Layer`), 배경 영상/미디어(`Media`), 트랜지션(`Transition`, `Effect`)
- **`Layer`** (`0x0200005d` @ `0x1e8122`, 필드 33개):
  - `uuid_` (`0x040002ea`), `name_` (`0x040002ec`), `color_` (`0x040002ee`), `muted_` (`0x040002f0`), `hidden_` (`0x040002f2`), `blendMode_` (`0x040002f4`, `Layer+Types+BlendMode` `0x02000870` — 28가지 블렌딩 모드), `opacity_` (`0x040002f6`), `selectedTargetSetUuid_` (`0x040002f8`), `effectsPresetUuid_` (`0x040002fa`), `effectsBuildDuration_` (`0x040002fc`), `layerPresetUuid_` (`0x040002fe`), `hotKey_` (`0x040002ff`), `transition_` (`RVProtoData.Transition`), `effects_` (`RepeatedField<Effect>`), `blending_` (`Layer+Types+Blending` `0x02000872` — `Standard` `0x02000f7f` 또는 `Matte` `0x02000f80` [Alpha/Luma/White 매트 합성])
- **`Media`** (`0x02000049` @ `0x1e7fba`, 필드 15개) 및 하위 속성:
  - `uuid_` (`0x040001ef`), `url_` (`0x040001f1`), `metadata_` (`0x040001f3`), `typeProperties_` (`0x040001f9`), `typePropertiesCase_` (`0x040001fa`, `TypePropertiesOneofCase` `0x02000410`: `Audio`, `Image`, `Video`, `LiveVideo`, `WebContent`)
  - **`Media+Types+TransportProperties`** (`0x02000862`, 필드 26개): `playRate_` (`0x0400260e`), `inPoint_` (`0x04002610`), `outPoint_` (`0x04002612`), `fadeInDuration_` (`0x04002614`), `fadeOutDuration_` (`0x04002616`), `shouldFadeIn_` (`0x04002618`), `shouldFadeOut_` (`0x0400261a`), `endPoint_` (`0x0400261c`), `playbackBehavior_` (`0x0400261e` — Loop/Stop/SoftLoop 등), `loopTime_` (`0x04002620`), `timesToLoop_` (`0x04002622`), `retrigger_` (`0x04002624`)
  - **`Media+Types+DrawingProperties`** (`0x02000863`, 필드 35개): `scaleBehavior_` (`0x04002628` — Fit/Fill/Stretch/Custom), `isBlurred_` (`0x0400262a`), `scaleAlignment_` (`0x0400262c`), `flippedHorizontally_` (`0x0400262e`), `flippedVertically_` (`0x04002630`), `naturalSize_` (`0x04002632`), `customImageRotation_` (`0x04002634`), `customImageBounds_` (`0x04002636`), `alphaInverted_` (`0x0400263a`), `nativeRotation_` (`0x0400263c`), `effects_` (`0x04002641`), `cropEnable_` (`0x04002643`), `cropInsets_` (`0x04002645`), `alphaType_` (`0x04002647`)
  - **`Media+Types+VideoProperties`** (`0x02000864`, 필드 16개): `frameRate_` (`0x0400264b`), `fieldType_` (`0x0400264d` — Progressive/Interlaced), `thumbnailPosition_` (`0x0400264f`), `endBehavior_` (`0x04002651`), `softLoop_` (`0x04002653`), `softLoopDuration_` (`0x04002655`), `hardwareDecoding_` (`0x04002657`, `HardwareDecodingType` `0x02000f79`)
- **`Transition`** (`0x02000042` @ `0x1e7f3c`, 필드 8개) & **`Effect`** (`0x02000041` @ `0x1e7f2a`, 필드 17개):
  - `Transition`: `duration_` (`0x040001ce`), `favoriteUuid_` (`0x040001d0`), `effect_` (`0x040001d2`, 타입: `RVProtoData.Effect`)
  - `Effect`: `uuid_` (`0x040001bd`), `enabled_` (`0x040001bf`), `name_` (`0x040001c1`), `renderId_` (`0x040001c3` — GPU 셰이더/렌더러 식별자), `behaviorDescription_` (`0x040001c5`), `category_` (`0x040001c7`), `variables_` (`0x040001ca`, `RepeatedField<EffectVariable>` `0x02000849`: `EffectInt`, `EffectFloat`, `EffectDouble`, `EffectColor`, `EffectDirection`)

---

### 2.3 계층 2 & 3: CRDT 엔티티 계층(`Pro.Entity.dll`) 및 반응형 도메인 객체 계층(`ProPresenter.DO.dll`, `Pro.DO.dll`)

| 도메인 개념 | `Pro.Entity.dll` (Loro CRDT 영속 계층)<br>EvID: `ev_721031366a14587b47315908dff8db1dadacd1224542f6cea5180a9a7292a81f` | `ProPresenter.DO.dll` / `Pro.DO.dll` (런타임 DO 계층)<br>EvID: `ev_6037e26ca8166e58b7226df0b5676be882abfc3b79de37220c22c8fa90ea5cf3` | 핵심 런타임 설계 특징 (코드 근거) |
| :--- | :--- | :--- | :--- |
| **프레젠테이션** | [`Pro.Entity.Presentation`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Entity.dll) (`0x02000059`, 필드 21개)<br>`_map` (`0x040001df`), `WhenChangeHappens` (`0x040001e1`), `Arrangements_` (`0x040001e8`), `CueGroups_` (`0x040001e9`), `Cues_` (`0x040001ea`), `Timeline_` (`0x040001ed`), `Transition_` (`0x040001ee`) | [`ProPresenter.DO.Presentation.PresentationBase`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.DO.dll) (`0x02000245`, 필드 43개, 메서드 129개)<br>& `CustomPresentation` (`0x02000242`) / `IPresentation` (`0x0200025a`) | 모든 Entity 클래스는 내부에 Loro CRDT 맵(`_map`)과 Rx 스트림(`WhenChangeHappens`)을 보유. DO 계층은 `_arrangementGroups`(`0x04000b53`), `_clickedCues`(`0x04000b55`), `_selectedTransition`(`0x04000b5a`), `_timeline`(`0x04000b61`), `DataModifiedNotificationDelay`(`0x04000b52`)를 관리. |
| **플레이리스트** | [`Pro.Entity.PlaylistDocument`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Entity.dll) (`0x02000055`), `Pro.Entity.Playlist` (`0x02000054`, 필드 8개), `Pro.Entity.PlaylistItem` (`0x02000057`, 필드 8개) | [`ProPresenter.DO.Playlists.Playlist<T>`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.DO.dll) (`0x02000279`, 필드 8개, 메서드 42개), `VisualPlaylist` (`0x02000283`), `PresentationPlaylist` (`0x02000285`) | 제네릭 트리 구조(`Playlist<T>`)로 설계되어 미디어 빈(`VisualPlaylist`), 오디오(`AudioPlaylist`), 프레젠테이션 목차(`PresentationPlaylist`)에 공통 Undo 스택(`<UndoStack>k__BackingField` `0x04000c05`) 및 이벤트 버스 제공. |
| **슬라이드** | [`Pro.Entity.PresentationSlide`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Entity.dll) (`0x0200005a`, 필드 8개: `BaseSlide_` `0x040001f8`, `Transition_` `0x040001fc`)<br>[`Pro.Entity.Slide`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Entity.dll) (`0x0200006e`, 필드 10개: `Elements_` `0x04000267`, `Size_` `0x0400026c`) | [`ProPresenter.DO.Slide.SlideBase`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.DO.dll) (`0x0200014d`, 필드 13개, 메서드 54개)<br>[`ProPresenter.DO.Slide.Custom.CustomSlide`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.DO.dll) (`0x0200018a`, 필드 11개, 메서드 84개) | `SlideBase`는 `VisualInvalidated`(`0x0400060f`)와 `DataModified`(`0x04000610`) 이벤트를 통해 변경 즉시 렌더러에 더티(Dirty) 상태를 알리며, `CustomSlide`는 `<Elements>k__BackingField`(`0x04000734`), `<Builds>k__BackingField`(`0x04000736`), `<BackgroundMedia>k__BackingField`(`0x04000737`)를 캡슐화. |
| **슬라이드 요소 (Element)** | `Pro.Entity.Slide+Types+Element` (엔티티 리스트 내 요소) | [`ProPresenter.DO.Slide.Custom.Elements.SlideElementBase`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.DO.dll) (`0x020001a2`, 필드 19개, 메서드 86개) & `ISlideElement` (`0x020001bd`) | `_opacity`(`0x040007a1`), `_zOrder`(`0x040007a5`), `_flipMode`(`0x040007a6`), `_buildIn`(`0x040007a7`), `_buildOut`(`0x040007a8`), `_revealType`(`0x040007a9`), `_visibilityLink`(`0x040007ab`) 등 개별 레이어 요소의 Z-순서와 조건부 가시성 제어. |
| **큐 & 액션 (Cue / Action)** | [`Pro.Entity.Cue`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Entity.dll) (`0x02000034`, 필드 13개: `Actions_` `0x0400011b`)<br>[`Pro.Entity.Action`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Entity.dll) (`0x0200001d`, 필드 11개: `ActionTypeData_` `0x040000a2`) | [`Pro.DO.Triggering.Cue`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.DO.dll) (`0x02000046`, 필드 17개, 메서드 64개)<br>[`ProPresenter.DO.Actions.SlideAction`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.DO.dll) (`0x020005dc`, 필드 4개)<br>[`ProPresenter.DO.Actions.MediaAction`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.DO.dll) (`0x020005d5`, 필드 7개) | `MediaAction`은 `_triggerLayer`(`0x04001ac9`), `<Media>`(`0x04001aca`), `<PlaybackMarkers>`(`0x04001acb`), `_selectedTransition`(`0x04001ac8`)를 보유하여 슬라이드 클릭 시 배경 비디오 레이어와 자막 슬라이드 액션(`SlideAction`)이 동시에 독립 트랜지션으로 발화됨. |
| **미디어 (Video / Visual)** | [`Pro.Entity.Media`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Entity.dll) (`0x0200004a`, 필드 6개: `Metadata_` `0x04000189`, `TypeProperties_` `0x0400018a`) | `MediaBase` (`0x02000370`) -> `FileMediaBase` (`0x0200036b`) -> `VisualMedia` (`0x0200037c`, `<Drawing>` `0x040010ba`) -> [`VideoMedia`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProPresenter.DO.dll) (`0x0200037b`, `<Audio>` `0x040010b5`, `<Transport>` `0x040010b6`, `<Video>` `0x040010b7`) | 상속 계층을 통해 파일 감시(`_watcher` `0x04001043`), 스케일/블러/크롭(`<Drawing>`), 재생 구간/페이드/루프(`<Transport>`), 디코딩/프레임레이트(`<Video>`)를 모듈화. |

---

## 3. 네이티브/렌더링 및 출력 경계(PE Imports & P/Invoke) 파악 (Stage 3)

REA의 `inspect_pe_imports` 및 `inspect_managed_native_boundaries`를 통해 확인한 **배경 영상 디코딩 -> 자막 텍스트 조판/래스터화 -> 레이어 합성 -> Audience/Stage/NDI/WPF 프리뷰 송출**의 전체 네이티브 파이프라인과 IAT(Import Address Table) 연결 구조입니다.

### 3.1 전체 미디어 디코딩·자막 합성·출력 파이프라인 연결 구조도

```mermaid
flowchart TD
    subgraph Managed[".NET 9.0 Managed Layer (C# / WPF)"]
        UI["ProPresenter.UI.dll / ProPresenter.Controller.dll"]
        REND["ProPresenter.Rendering.dll<br/>(RenderViewControl, NativeOutputScreenWindow)"]
        INTEROP["ProCore.Interop.dll<br/>(ProCoreInterop: 104 cdecl P/Invoke)"]
        TEXT_M["Pro.Text.dll<br/>(NativeMethods: 25 cdecl P/Invoke)"]
        SSAPI_M["Pro.ssAPI.dll<br/>(Interop: 43 cdecl P/Invoke)"]
    end

    subgraph Mixed["Mixed-Mode C++/CLI Layer"]
        WPF_DX["RenewedVision.Wpf.Interop.DirectX.dll<br/>(D3D10ImageSource / Direct3D9Ex Shared Surface)"]
    end

    subgraph Native["Native C/C++ Rendering & Media Engine (x64)"]
        PROCORE["ProCore.dll (~80.4 MB)<br/>멀티레이어 씬 컴포지터 / 이펙트 / 트랜지션 / 출력 제어"]
        SSAPI["ssAPI.dll (~4.5 MB)<br/>저수준 비디오/오디오 디코딩 & 프레임 파이프라인"]
        PTW["PTW.dll (~1.2 MB)<br/>고속 글리프 아웃라인(Glyph Outline) & 텍스트 레이아웃 엔진"]
    end

    subgraph External["외부 그래픽스 API 및 미디어 라이브러리 (PE Imports / IAT)"]
        FFMPEG["FFmpeg 7.x<br/>avformat-61.dll / avcodec-61.dll<br/>avutil-59.dll / swscale-8.dll / swresample-5.dll"]
        VPL["Intel OneVPL<br/>libvpl.dll (MFXVideoDECODE_DecodeFrameAsync)"]
        DX["Windows DirectX & Display<br/>d3d11.dll / d3d12.dll / dxgi.dll<br/>D3DCOMPILER_47.dll / OPENGL32.dll / dwmapi.dll"]
        NDI["NewTek / Vizrt NDI<br/>Processing.NDI.Lib.x64.dll"]
        TEXT_LIB["Text / Unicode / Web<br/>fribidi-0.dll / icuuc77.dll / WebView2Loader.dll / heif.dll"]
    end

    UI --> REND
    REND --> INTEROP
    REND --> WPF_DX
    UI --> TEXT_M
    REND --> SSAPI_M

    INTEROP ==>|"104 P/Invoke (proTrigger*, proCreateOutputWindow 등)"| PROCORE
    TEXT_M ==>|"25 P/Invoke (PTW_Layout_*, PTW_Glyph_ExtractOutline 등)"| PTW
    SSAPI_M ==>|"43 P/Invoke (ssCreateGraph, ssQuickRenderFrame 등)"| SSAPI
    WPF_DX ==>|"D3D10CreateDevice1 + Direct3DCreate9Ex"| DX

    PROCORE ==>|"319 Imports (ssCreateGraph, ssQuickBuildFrame 등)"| SSAPI
    PROCORE ==>|"D3D11CreateDevice, D3D11On12CreateDevice, CreateDXGIFactory1"| DX
    PROCORE ==>|"icuuc77, heif, WebView2Loader"| TEXT_LIB

    SSAPI ==>|"avcodec_send_packet, avcodec_receive_frame, sws_scale"| FFMPEG
    FFMPEG ==>|"하드웨어 가속 비디오 디코딩/인코딩"| VPL
    SSAPI ==>|"D3D11 / DXGI / OpenGL / DWM"| DX
    SSAPI ==>|"NDIlib_send_send_video_v2"| NDI
    PTW ==>|"fribidi_get_par_embedding_levels_ex"| TEXT_LIB
```

---

### 3.2 Managed-to-Native P/Invoke 경계 정밀 분석 (`inspect_managed_native_boundaries`)

1. **[`ProCore.Interop.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProCore.Interop.dll) -> [`ProCore.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProCore.dll) (Evidence: `ev_58220889f4444680c3dd5f1072d4998067015aa849a264db3b118072e61767cd`)**
   - `ModuleRef`: `0x1c000001` (`ProCore.dll`), 총 **104개 `cdecl` P/Invoke 메서드** (`ProCore.Interop.ProCoreInterop`, TypeDef `0x0200001b`):
   - **GPU 및 렌더러 초기화**: `proInitialize` (`0x06000037`), `proInitializeGPU` (`0x06000038`), `proRenderInitialize` (`0x06000051`), `proSetRenderTargetParams` (`0x06000043`)
   - **Audience / Stage 출력 윈도우 및 프리뷰 뷰 제어**:
     - `proCreateOutputWindow` (`0x0600004d`) / `proDestroyOutputWindow` (`0x0600004e`) / `proUpdateOutputWindow` (`0x0600004f`) / `proIdentifyOutput` (`0x06000050`)
     - `proCreateRenderView` (`0x06000053`) / `proDestroyRenderView` (`0x06000054`) / `proSetRenderViewTarget` (`0x06000055`) / `proPositionRenderView` (`0x06000056`) / `proRenderPreview` (`0x06000068`)
   - **레이어별 액션 트리거 및 실시간 자막 슬라이드 합성**:
     - `proTriggerCreateHandle` (`0x06000073`), `proTriggerInitializeActionWithHandle` (`0x06000075`), `proTriggerActivateWithHandle` (`0x06000076`)
     - `proTriggerSlideElementUpdate` (`0x06000079`) — **슬라이드 내 개별 텍스트/그래픽 요소만 부분 업데이트**
     - `proTriggerClearLayerAction` (`0x0600007a`) — **특정 레이어(배경 영상, 슬라이드 자막, 프롭, 오디오 등)만 선택적 클리어**
     - `proTriggerPlayPauseLayerTransport` (`0x0600007b`), `proTriggerSkipToTimeLayerTransport` (`0x0600007c`), `proSetMediaTransportCallback` (`0x0600007e`)

2. **[`Pro.Text.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.Text.dll) -> [`PTW.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/PTW.dll) (Evidence: `ev_b84a6d6b2ca17cca9403a9c0cf12c60ecc452081bb6cbc30ee041f5e72d69192`)**
   - `ModuleRef`: `0x1c000001` (`PTW.dll`), 총 **25개 `cdecl` P/Invoke 메서드** (`Pro.Text.Interop.NativeMethods`, TypeDef `0x0200005e`):
   - **폰트 컬렉션 및 텍스트 레이아웃 계산**: `PTW_FontCollection_Create` (`0x060002d0`), `PTW_Layout_Create` (`0x060002dc`), `PTW_Layout_AddSubrange` (`0x060002dd`), `PTW_Layout_BreakLines` (`0x060002df`), `PTW_Layout_GetGlyphRuns` (`0x060002e0`)
   - **벡터 글리프 외곽선(Outline) 추출**: `PTW_Glyph_ExtractOutline` (`0x060002e4`) — WPF 기본 텍스트 렌더러 대신 네이티브 `PTW.dll`에서 글리프 베지어 외곽선을 직접 추출하여 자막 테두리(Stroke), 그림자(Shadow), 커스텀 채우기(CutOutFill, MediaFill, GradientFill)를 GPU 셰이더에서 깨짐 없이 렌더링합니다.

3. **[`Pro.ssAPI.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Pro.ssAPI.dll) -> [`ssAPI.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ssAPI.dll) (Evidence: `ev_aec91717c1da506ed4b535eb26d5506826c5eb3752ecbca980463561bcb59c13`)**
   - `ModuleRef`: `0x1c000001` (`ssAPI.dll`), 총 **43개 `cdecl` P/Invoke 메서드** (`Pro.ssAPI.Interop`, TypeDef `0x02000019`):
   - `ssInitialize` (`0x0600005a`), `ssCreateGraph` (`0x0600005d`), `ssLoadGraph` (`0x0600005f`), `ssGraphPlay` (`0x06000060`), `ssQuickOpenFile` (`0x0600006d`), `ssQuickRenderFrame` (`0x0600006e`), `ssQuickBuildFrame` (`0x06000073`), `ssGetDirect3DDevice` (`0x0600006c`), `ssEnumVideoDevices` (`0x06000062`), `ssEnumAudioDevices` (`0x06000063`).

4. **[`RenewedVision.Wpf.Interop.DirectX.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/RenewedVision.Wpf.Interop.DirectX.dll) (Mixed-Mode C++/CLI, Evidence: `ev_e9bcfe04d480943c514310772b7e0a6bbebb497aa44cd36e02ed02e9dee3ac8d`)**
   - `RenewedVision.Wpf.Interop.DirectX.D3D10ImageSource` (`0x02000003`) 및 `Direct3D9Ex` (`0x02000002`) 클래스를 통해 네이티브 `ID3D11Texture2D` / `ID3D10Texture2D` 렌더 타깃을 DXGI 공유 핸들(`IDXGIResource`)로 래핑한 뒤, WPF의 `D3DImage`(`SetRenderTargetDX10` `0x06000009`)에 제로카피(Zero-copy)로 바인딩하여 운영자 화면(Operator Preview)의 60fps 프리뷰를 구현합니다.

---

### 3.3 핵심 네이티브 DLL의 PE Import 테이블(IAT) 상세 명세 (`inspect_pe_imports`)

| 대상 바이너리 (Evidence ID) | 임포트하는 주요 외부/시스템 DLL | 핵심 임포트 심볼 (IAT Functions) 및 아키텍처적 역할 |
| :--- | :--- | :--- |
| **[`ProCore.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProCore.dll)**<br>(`ev_d0262571ef450ab792a8da1cddead2f3e32e9488aaaba654473a56a5ea91fe99`)<br>총 31개 DLL 임포트 | `d3d11.dll`, `d3d12.dll`, `dxgi.dll`, `D3DCOMPILER_47.dll` | • `D3D11CreateDevice`, `D3D11On12CreateDevice`, `D3D12CreateDevice`: DirectX 11/12 디바이스 생성 및 D3D11On12 브리지 구성<br>• `CreateDXGIFactory1`, `CreateDXGIFactory2`: 멀티 모니터(Audience/Stage) 스왑체인 및 GPU 어댑터 열거<br>• `D3DCompile`, `D3DReflect`: 런타임 HLSL 픽셀/버텍스/컴퓨트 셰이더 컴파일 및 리플렉션 (트랜지션·블렌드모드·이펙트 처리) |
| (계속) [`ProCore.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ProCore.dll) | `ssAPI.dll` (319개 함수), `WebView2Loader.dll`, `heif.dll`, `icuuc77.dll`, `icuin77.dll`, `RVIPCCore.dll` | • `ssAPI.dll`: 미디어 그래프 제어, 비디오 프레임 디코딩 텍스처 수급, 오디오 믹싱, NDI/SDI 입출력 연동<br>• `WebView2Loader.dll` (`CreateCoreWebView2EnvironmentWithOptions`): 웹 레이어(`WebContent`) 오프스크린 렌더링 및 텍스처 캡처<br>• `heif.dll`: HEIC/HEIF 고효율 이미지 디코딩<br>• `icuuc77.dll` / `icuin77.dll`: 유니코드 정규화, 자소 분리/결합, 다국어 로케일 텍스트 처리 |
| **[`ssAPI.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ssAPI.dll)**<br>(`ev_be397c73f0006d739eaee651e5ad1bf568d59dc6645be728d9fa595a3c1f26d2`)<br>총 33개 DLL 임포트 | `avformat-61.dll` (35개), `avcodec-61.dll` (47개), `avutil-59.dll` (87개), `swscale-8.dll` (5개), `swresample-5.dll` (9개) | • **배경 영상/오디오 디코딩 & 인코딩 (FFmpeg 7.x)**:<br>  - 컨테이너 역다중화: `avformat_open_input`, `avformat_find_stream_info`, `av_read_frame`, `av_seek_frame`<br>  - 하드웨어/소프트웨어 코덱 디코딩: `avcodec_find_decoder`, `avcodec_open2`, `avcodec_send_packet`, `avcodec_receive_frame`, `av_hwdevice_ctx_create`, `av_hwframe_transfer_data`<br>  - 색공간 변환 및 리샘플링: `sws_getContext`, `sws_scale`, `swr_convert` |
| (계속) [`ssAPI.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/ssAPI.dll) | `Processing.NDI.Lib.x64.dll` (29개), `d3d11.dll`, `dxgi.dll`, `D3DCOMPILER_47.dll`, `OPENGL32.dll`, `dwmapi.dll`, `gdiplus.dll`, `IccProfLib_DLL.dll` | • **NDI 네트워크 영상 송출 및 수신**: `NDIlib_initialize`, `NDIlib_send_create`, `NDIlib_send_send_video_v2`, `NDIlib_send_send_audio_v2`, `NDIlib_recv_create_v3`, `NDIlib_recv_capture_v2`<br>• **멀티 그래픽스 백엔드 & 색관리**: Direct3D 11(`D3D11CreateDevice`), OpenGL(`wglCreateContext`, `glTexSubImage2D`), DWM(`DwmFlush` — 수직동기화 타이밍 정렬), ICC 컬러 프로파일(`IccProfLib_DLL.dll`) |
| **[`avcodec-61.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/avcodec-61.dll)**<br>(`ev_291b01159d9049595c9e124c65433c2073259631693d1e439a7d0e8fa4d91e19`) | `libvpl.dll` (Intel OneVPL 23개 함수), `avutil-59.dll`, `swresample-5.dll`, `USER32.dll`, `bcrypt.dll` | • `MFXLoad`, `MFXCreateSession`, `MFXVideoDECODE_Init`, `MFXVideoDECODE_DecodeFrameAsync`, `MFXVideoENCODE_EncodeFrameAsync`: 고해상도(4K/8K, H.264/HEVC/ProRes/HAP) 배경 영상 재생 시 CPU 부하를 낮추기 위한 GPU 하드웨어 디코딩 가속 |
| **[`Processing.NDI.Lib.x64.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/Processing.NDI.Lib.x64.dll)**<br>(`ev_ac4806bcdbc0e67a1231019ef53cec1031577042b6ae18fbad6cfbef19798a03`) | `d3d11.dll`, `dxgi.dll`, `WS2_32.dll`, `MSWSOCK.dll`, `IPHLPAPI.dll` | • `D3D11CreateDevice`, `CreateDXGIFactory1`: GPU 텍스처에서 직접 NDI 비디오 프레임 캡처/변환<br>• `WSASendMsg`, `TransmitFile`, `CreateIoCompletionPort`: IOCP 기반 초저지연 IP 비디오 스트리밍 (알파 채널 포함 자막 키잉 송출 지원) |
| **[`PTW.dll`](file:///C:/Program%20Files/Renewed%20Vision/ProPresenter/PTW.dll)**<br>(`ev_21400f7b559288e5d1e2af1d28157266eca60e939ac7f62c693879571d34af04`) | `fribidi-0.dll` | • `fribidi_get_bidi_types`, `fribidi_get_par_embedding_levels_ex`, `fribidi_get_joining_types`, `fribidi_join_arabic`, `fribidi_shape`: 다국어(한국어/영어/히브리어/아랍어 혼용) 양방향 텍스트 레이아웃 및 글리프 셰이핑 |

---

## 4. 재해석 프로그램용 아키텍처 및 데이터 스키마 도출 (Stage 4)

위 1~3단계에서 추출한 실제 코드 근거(`RVProtoData`, `Pro.Entity`, `ProPresenter.DO`, `ProCore`/`ssAPI` 파이프라인)를 바탕으로, **새로 개발할 프레젠테이션/자막 송출 프로그램**에서 즉시 채택할 수 있도록 재해석한 **클린룸(Clean-Room) 시스템 아키텍처** 및 **핵심 데이터 스키마(TypeScript 인터페이스 & JSON Schema)**입니다.

### 4.1 재해석 프로그램의 핵심 아키텍처 설계 원칙

1. **고정 6계층 합성 파이프라인 (Multi-Layer Compositor Stack)**:
   - ProPresenter의 `Layer`(`0x0200005d`) 및 `proTriggerClearLayerAction`(`0x0600007a`) 구조를 계승하여, 렌더러가 매 프레임 아래 순서대로 독립 레이어를 알파 블렌딩 합성합니다:
     1. `backgroundColor` (최하단 단색/그라디언트 배경)
     2. `liveVideo` (카메라/캡처카드/NDI 라이브 입력 레이어)
     3. `backgroundMedia` (FFmpeg/WebCodecs 하드웨어 디코딩 배경 루프 영상 및 이미지 레이어)
     4. `slide` (자막 텍스트 오버레이 및 2D 그래픽 셰이프 레이어 — **배경 영상을 끊지 않고 독립 트랜지션으로 자막만 교체 가능**)
     5. `props` / `messages` (방송 로고, 워터마크, 카운트다운 타이머, 긴급 공지 자막 스크롤러 레이어)
     6. `audio` (독립 오디오 트랙 및 페이드 인/아웃 트랜스포트 레이어)
2. **큐-액션(Cue-Action) 분리 패턴 채택**:
   - 슬라이드 1장(`Slide`)과 배경 영상(`Media`)을 강결합하지 않고, 슬라이드 클릭 시 발화되는 **`Cue`** 안에 `SlideOverlayAction`(자막 송출)과 `BackgroundVideoAction`(배경 영상 변경, 선택 사항)을 함께 담는 구조를 사용하여 **"1절 첫 슬라이드에서 배경 영상을 틀고, 2~4절 슬라이드에서는 배경 영상이 끊김 없이 계속 흐르는 가운데 자막만 디졸브(Dissolve)로 전환"**되는 예배/방송 특화 워크플로를 완벽히 구현합니다.
3. **자막 가독성을 위한 멀티패스 텍스트 오버레이 스키마**:
   - `Graphics+Types+Text`(`0x02000859`)와 `Attributes`(`0x02000f6e`)에서 확인된 것처럼, 밝거나 복잡한 배경 영상 위에서도 자막이 선명하게 보이도록 **글자 외곽선(`strokeWidth`, `strokeColor`)**, **드롭 섀도(`shadow`)**, **배경 블러 박스(`backgroundEffect: blur`)**, **텍스트 자동 크기 조절(`scaleBehavior: shrinkToFit | scaleFontSize`)**, **줄 단위 마스크(`lineFillMask`)** 속성을 스키마 1급 시민(First-class citizen)으로 정의합니다.

---

### 4.2 핵심 데이터 모델 — TypeScript 인터페이스 정의 (`Presentation -> Slide(Cue) -> Layer [Background Video / Text Overlay] -> Transition`)

```typescript
/**
 * ProPresenter 역분석 기반 차세대 프레젠테이션/자막 송출 시스템 핵심 데이터 모델
 * Grounded in:
 * - Pro.SerializationInterop.RVProtoData.{Presentation, Cue, Action, Slide, Graphics, Media, Layer, Transition, Effect}
 * - Pro.Entity.* & ProPresenter.DO.*
 */

export type UUID = string; // RFC 4122 UUID v4

/** RGBA 부동소수점 컬러 (0.0 ~ 1.0, HDR/sRGB 호환) */
export interface ColorRGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

export interface Rect2D {
  /** 정규화 좌표(0.0~1.0) 또는 픽셀 좌표 (Slide.size 기준) */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface EdgeInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

// ============================================================================
// 1. Transition & Effect (Grounded in RVProtoData.Transition 0x02000042 & Effect 0x02000041)
// ============================================================================

export type TransitionType =
  | "cut"
  | "dissolve"
  | "fadeBlack"
  | "push"
  | "wipe"
  | "iris"
  | "zoom"
  | "blurDissolve"
  | "customShader";

export type TransitionDirection = "none" | "left" | "right" | "up" | "down" | "topLeft" | "bottomRight";

export interface EffectVariable {
  name: string;
  type: "int" | "float" | "double" | "color" | "direction";
  value: number | ColorRGBA | TransitionDirection;
}

export interface ShaderEffect {
  uuid: UUID;
  enabled: boolean;
  name: string;
  /** GPU 셰이더/렌더 패스 식별자 (RVProtoData.Effect.renderId_ 0x040001c3) */
  renderId: string;
  category?: string;
  variables: EffectVariable[];
}

export interface Transition {
  /** 전환 지속 시간(초) (RVProtoData.Transition.duration_ 0x040001ce) */
  durationSeconds: number;
  type: TransitionType;
  direction?: TransitionDirection;
  easing?: "linear" | "easeIn" | "easeOut" | "easeInOut";
  /** 커스텀 GPU 셰이더 효과 연결 (RVProtoData.Transition.effect_ 0x040001d2) */
  effect?: ShaderEffect;
}

// ============================================================================
// 2. Layer — Background Video Layer (Grounded in RVProtoData.Media 0x02000049 & Types 0x02000862~0x02000864)
// ============================================================================

export type MediaScaleBehavior = "fit" | "fill" | "stretch" | "custom";
export type PlaybackBehavior = "stop" | "loop" | "softLoop" | "holdLastFrame";
export type HardwareDecodingMode = "auto" | "d3d11va" | "qsv_onevpl" | "nvdec" | "software";

export interface VideoTransportProperties {
  /** 재생 배속 (기본 1.0, RVProtoData.Media+Types+TransportProperties.playRate_ 0x0400260e) */
  playRate: number;
  /** 구간 시작/종료 시점(초) (inPoint_ 0x04002610, outPoint_ 0x04002612) */
  inPointSeconds: number;
  outPointSeconds?: number;
  fadeInDurationSeconds: number;
  fadeOutDurationSeconds: number;
  shouldFadeIn: boolean;
  shouldFadeOut: boolean;
  playbackBehavior: PlaybackBehavior;
  /** 루프 횟수 (0 = 무한 반복, timesToLoop_ 0x04002622) */
  timesToLoop?: number;
  /** 동일 영상 재클릭 시 동작 (retrigger_ 0x04002624) */
  retriggerSetting: "restart" | "ignore" | "pause";
}

export interface VideoDrawingProperties {
  /** 화면 맞춤 방식 (scaleBehavior_ 0x04002628) */
  scaleBehavior: MediaScaleBehavior;
  /** 배경 블러 처리 여부 (isBlurred_ 0x0400262a) */
  isBlurred: boolean;
  blurRadius?: number;
  flippedHorizontally: boolean;
  flippedVertically: boolean;
  cropEnabled: boolean;
  cropInsets?: EdgeInsets;
  opacity: number;
  blendMode?: "normal" | "multiply" | "screen" | "overlay" | "add" | "alphaMatte" | "lumaMatte";
  effects: ShaderEffect[];
}

export interface VideoDecodeProperties {
  frameRate?: number;
  fieldType: "progressive" | "upperFieldFirst" | "lowerFieldFirst";
  /** 소프트 루프(디졸브 루프) 활성화 및 시간 (softLoop_ 0x04002653, softLoopDuration_ 0x04002655) */
  softLoopEnabled: boolean;
  softLoopDurationSeconds: number;
  /** 하드웨어 가속 디코딩 설정 (hardwareDecoding_ 0x04002657) */
  hardwareDecoding: HardwareDecodingMode;
}

export interface BackgroundVideoLayer {
  kind: "backgroundVideo";
  uuid: UUID;
  name: string;
  /** 로컬 파일 경로, 미디어 에셋 URI 또는 NDI/캡처 디바이스 URL (url_ 0x040001f1) */
  sourceUrl: string;
  sourceType: "videoFile" | "imageFile" | "liveVideoInput" | "ndiStream" | "webUrl";
  muted: boolean;
  volume: number;
  transport: VideoTransportProperties;
  drawing: VideoDrawingProperties;
  video: VideoDecodeProperties;
  /** 배경 영상 레이어 전용 전환 효과 (자막 전환과 독립 동작) */
  transition?: Transition;
}

// ============================================================================
// 3. Layer — Text Subtitle Overlay & Graphics Element (Grounded in RVProtoData.Graphics+Types+Element 0x0200084d & Text 0x02000859)
// ============================================================================

export type TextScaleBehavior = "none" | "adjustContainerHeight" | "scaleFontUp" | "scaleFontDown" | "scaleFontUpAndDown";
export type TextRevealType = "allAtOnce" | "byBullet" | "byParagraph" | "byLine";

export interface DropShadowStyle {
  enabled: boolean;
  color: ColorRGBA;
  angleDegrees: number;
  offset: number;
  blurRadius: number;
  opacity: number;
}

export interface StrokeStyle {
  enabled: boolean;
  color: ColorRGBA;
  width: number;
  style: "solid" | "dashed" | "dotted";
}

export interface BackgroundBoxEffect {
  /** 배경 영상 위 자막 가독성을 위한 반투명/블러 박스 (Graphics+Types+BackgroundEffect 0x02000854) */
  mode: "none" | "solidColor" | "gradient" | "gaussianBlur" | "invert";
  fillColor?: ColorRGBA;
  blurRadius?: number;
  lineFillMaskEnabled?: boolean;
  lineMaskPadding?: EdgeInsets;
}

export interface TextTypographyAttributes {
  fontFamily: string;
  fontSize: number;
  fontWeight: "regular" | "medium" | "semiBold" | "bold" | "black";
  italic: boolean;
  capitalization: "none" | "allCaps" | "smallCaps" | "titleCase" | "lowerCase";
  horizontalAlignment: "left" | "center" | "right" | "justify";
  verticalAlignment: "top" | "middle" | "bottom";
  kerning: number;
  lineSpacing: number;
  paragraphSpacing: number;
  /** 글자 채우기 (Attributes+FillOneofCase 0x02001074: 단색, 그라디언트, 배경 컷아웃 마스크) */
  fillType: "solid" | "gradient" | "cutOutMask";
  textColor: ColorRGBA;
  /** 자막 외곽선 (strokeWidth_ 0x04003ed2, strokeColor_ 0x04003ed4) */
  textStroke: StrokeStyle;
  underline?: boolean;
  strikethrough?: boolean;
}

export interface DynamicDataLink {
  /** 실시간 데이터 바인딩 (Slide+Types+Element+Types+DataLink 0x02000fea) */
  linkType: "none" | "clockTime" | "countdownTimer" | "currentSlideNotes" | "nextSlideText" | "ccliCopyright" | "rssTicker";
  sourceId?: string;
  formatString?: string;
}

export interface TextOverlayLayer {
  kind: "textOverlay";
  /** 요소 고유 ID (Graphics+Types+Element.uuid_ 0x04002523) */
  uuid: UUID;
  name: string;
  /** Z-순서 (SlideElementBase._zOrder 0x040007a5) */
  zIndex: number;
  /** 캔버스 내 위치 및 크기 (bounds_ 0x04002527) */
  bounds: Rect2D;
  rotationDegrees: number;
  opacity: number;
  hidden: boolean;
  locked: boolean;
  /** 스테이지 모니터 전용 레이아웃 여부 (SlideElement.forStageLayout_ 0x04000b88) */
  forStageDisplayOnly: boolean;

  /** 자막 텍스트 본문 (Plain Text 및 서식 범위 또는 RTF/Markdown) */
  text: string;
  /** 스테이지 모니터나 다국어 동시 송출용 대체 자막 (alternateTexts_ 0x040025c0) */
  alternateTexts?: Record<string, string>;

  typography: TextTypographyAttributes;
  /** 텍스트 자동 크기 조절 (scaleBehavior_ 0x040025b3) */
  scaleBehavior: TextScaleBehavior;
  margins: EdgeInsets;
  /** 줄바꿈 변환 (한 줄 자막 강제 변환 시 구분자 삽입, transformDelimiter_ 0x040025bb) */
  singleLineTransform?: {
    enabled: boolean;
    delimiter: string;
  };

  /** 텍스트 박스 외곽선, 그림자, 배경 블러 효과 */
  containerStroke?: StrokeStyle;
  shadow?: DropShadowStyle;
  backgroundEffect?: BackgroundBoxEffect;

  /** 순차 등장 방식 및 개별 요소 빌드 인/아웃 애니메이션 (buildIn_ 0x040031f7, buildOut_ 0x040031f9) */
  revealType: TextRevealType;
  buildIn?: Transition;
  buildOut?: Transition;
  dataLink?: DynamicDataLink;
}

export type SlideLayer = BackgroundVideoLayer | TextOverlayLayer;

// ============================================================================
// 4. Slide (Grounded in RVProtoData.Cue 0x0200003b + PresentationSlide 0x02000080 + Slide 0x0200015c)
// ============================================================================

export interface Slide {
  /** 슬라이드/큐 고유 ID (Cue.uuid_ 0x04000195 / Slide.uuid_ 0x04000c23) */
  uuid: UUID;
  /** 슬라이드 이름 및 예배/방송 섹션 라벨 (예: "Verse 1", "Chorus", Action+Types+Label 0x02000810) */
  name: string;
  groupLabel?: {
    text: string;
    color: ColorRGBA;
  };
  isEnabled: boolean;
  notes?: string;
  chordChart?: string;
  hotKey?: string;

  /** 슬라이드 단색 배경 덮어쓰기 여부 (drawsBackgroundColor_ 0x04000c1d) */
  drawsBackgroundColor: boolean;
  backgroundColor?: ColorRGBA;

  /**
   * 슬라이드 트리거 시 실행되는 레이어 스택:
   * - backgroundVideo 레이어가 존재하면 배경 영상 레이어를 새로 트리거/교체
   * - backgroundVideo 레이어가 생략(undefined)되면 이전 슬라이드에서 재생 중인 배경 영상을 끊김 없이 유지!
   * - textOverlay 레이어 배열은 Z-index 순으로 자막 레이어에 렌더링
   */
  backgroundVideoAction?: BackgroundVideoLayer | "keepPlaying" | "clearBackground";
  textOverlayLayers: TextOverlayLayer[];

  /** 슬라이드 전환 효과 (PresentationSlide.transition_ 0x0400043e) */
  transition?: Transition;

  /** 자동 다음 슬라이드 전환 타이머 (Cue.completionTargetType_ 0x04000199, triggerTime_ 0x040001a1) */
  autoAdvance?: {
    enabled: boolean;
    delaySeconds: number;
    target: "nextSlide" | "firstSlide" | "specificSlide";
    targetSlideUuid?: UUID;
  };
}

// ============================================================================
// 5. Presentation & Arrangement (Grounded in RVProtoData.Presentation 0x0200007e)
// ============================================================================

export interface CueGroup {
  uuid: UUID;
  name: string;
  color: ColorRGBA;
  slideUuids: UUID[];
}

export interface Arrangement {
  uuid: UUID;
  name: string;
  /** CueGroup UUID의 순서 배열을 통해 슬라이드 복제 없이 절/후렴 순서를 재배치 (Arrangement 0x0200089a) */
  groupOrder: UUID[];
}

export interface Presentation {
  schemaVersion: "1.0.0";
  uuid: UUID;
  name: string;
  category?: string;
  createdAt: string;
  lastModifiedAt: string;
  notes?: string;

  /** 기준 캔버스 해상도 (Slide.size_ 0x04000c21, 예: 1920x1080) */
  canvasSize: {
    width: number;
    height: number;
  };

  /** 프레젠테이션 기본 배경색 및 기본 슬라이드 전환 효과 (Presentation.background_ 0x04000410, transition_) */
  defaultBackgroundColor?: ColorRGBA;
  defaultTransition: Transition;

  /** 저작권/메타데이터 (CCLI 0x02000897 / BibleReference 0x02000898) */
  metadata?: {
    author?: string;
    artist?: string;
    copyrightYear?: number;
    ccliSongNumber?: string;
    bibleTranslation?: string;
    musicKey?: {
      originalKey: string;
      targetKey: string;
    };
  };

  /** 슬라이드 목록 및 그룹 편곡(Arrangement) 구조 */
  slides: Slide[];
  cueGroups: CueGroup[];
  selectedArrangementUuid?: UUID;
  arrangements: Arrangement[];
}
```

---

### 4.3 핵심 데이터 모델 — JSON Schema (Draft 2020-12)

직렬화/역직렬화 검증 및 파일 포맷(`.pres.json`) 표준으로 바로 사용할 수 있는 JSON Schema 정의입니다.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://schema.presenter.local/v1/presentation.schema.json",
  "title": "CleanRoomPresentationDocument",
  "description": "ProPresenter v21.4.2.0 (RVProtoData / Pro.Entity / ProPresenter.DO) 역분석 코드 근거에 기반한 프레젠테이션 및 자막 송출 데이터 스키마",
  "type": "object",
  "required": [
    "schemaVersion",
    "uuid",
    "name",
    "canvasSize",
    "defaultTransition",
    "slides"
  ],
  "properties": {
    "schemaVersion": {
      "type": "string",
      "const": "1.0.0"
    },
    "uuid": {
      "type": "string",
      "format": "uuid"
    },
    "name": {
      "type": "string",
      "minLength": 1
    },
    "category": {
      "type": "string"
    },
    "createdAt": {
      "type": "string",
      "format": "date-time"
    },
    "lastModifiedAt": {
      "type": "string",
      "format": "date-time"
    },
    "notes": {
      "type": "string"
    },
    "canvasSize": {
      "type": "object",
      "required": ["width", "height"],
      "properties": {
        "width": { "type": "integer", "minimum": 1, "default": 1920 },
        "height": { "type": "integer", "minimum": 1, "default": 1080 }
      },
      "additionalProperties": false
    },
    "defaultBackgroundColor": {
      "$ref": "#/$defs/ColorRGBA"
    },
    "defaultTransition": {
      "$ref": "#/$defs/Transition"
    },
    "metadata": {
      "type": "object",
      "properties": {
        "author": { "type": "string" },
        "artist": { "type": "string" },
        "copyrightYear": { "type": "integer" },
        "ccliSongNumber": { "type": "string" },
        "bibleTranslation": { "type": "string" },
        "musicKey": {
          "type": "object",
          "properties": {
            "originalKey": { "type": "string" },
            "targetKey": { "type": "string" }
          }
        }
      },
      "additionalProperties": false
    },
    "slides": {
      "type": "array",
      "items": {
        "$ref": "#/$defs/Slide"
      }
    },
    "cueGroups": {
      "type": "array",
      "items": {
        "$ref": "#/$defs/CueGroup"
      }
    },
    "selectedArrangementUuid": {
      "type": "string",
      "format": "uuid"
    },
    "arrangements": {
      "type": "array",
      "items": {
        "$ref": "#/$defs/Arrangement"
      }
    }
  },
  "$defs": {
    "ColorRGBA": {
      "type": "object",
      "required": ["r", "g", "b", "a"],
      "properties": {
        "r": { "type": "number", "minimum": 0, "maximum": 1 },
        "g": { "type": "number", "minimum": 0, "maximum": 1 },
        "b": { "type": "number", "minimum": 0, "maximum": 1 },
        "a": { "type": "number", "minimum": 0, "maximum": 1 }
      },
      "additionalProperties": false
    },
    "Rect2D": {
      "type": "object",
      "required": ["x", "y", "width", "height"],
      "properties": {
        "x": { "type": "number" },
        "y": { "type": "number" },
        "width": { "type": "number", "minimum": 0 },
        "height": { "type": "number", "minimum": 0 }
      },
      "additionalProperties": false
    },
    "EdgeInsets": {
      "type": "object",
      "required": ["top", "right", "bottom", "left"],
      "properties": {
        "top": { "type": "number", "default": 0 },
        "right": { "type": "number", "default": 0 },
        "bottom": { "type": "number", "default": 0 },
        "left": { "type": "number", "default": 0 }
      },
      "additionalProperties": false
    },
    "Transition": {
      "type": "object",
      "required": ["durationSeconds", "type"],
      "properties": {
        "durationSeconds": {
          "type": "number",
          "minimum": 0,
          "default": 0.4
        },
        "type": {
          "type": "string",
          "enum": [
            "cut",
            "dissolve",
            "fadeBlack",
            "push",
            "wipe",
            "iris",
            "zoom",
            "blurDissolve",
            "customShader"
          ]
        },
        "direction": {
          "type": "string",
          "enum": ["none", "left", "right", "up", "down", "topLeft", "bottomRight"]
        },
        "easing": {
          "type": "string",
          "enum": ["linear", "easeIn", "easeOut", "easeInOut"],
          "default": "easeInOut"
        },
        "effect": {
          "$ref": "#/$defs/ShaderEffect"
        }
      },
      "additionalProperties": false
    },
    "ShaderEffect": {
      "type": "object",
      "required": ["uuid", "enabled", "name", "renderId"],
      "properties": {
        "uuid": { "type": "string", "format": "uuid" },
        "enabled": { "type": "boolean" },
        "name": { "type": "string" },
        "renderId": { "type": "string" },
        "category": { "type": "string" },
        "variables": {
          "type": "array",
          "items": {
            "type": "object",
            "required": ["name", "type", "value"],
            "properties": {
              "name": { "type": "string" },
              "type": { "type": "string", "enum": ["int", "float", "double", "color", "direction"] },
              "value": {}
            }
          }
        }
      },
      "additionalProperties": false
    },
    "BackgroundVideoLayer": {
      "type": "object",
      "required": ["kind", "uuid", "name", "sourceUrl", "sourceType", "transport", "drawing", "video"],
      "properties": {
        "kind": { "const": "backgroundVideo" },
        "uuid": { "type": "string", "format": "uuid" },
        "name": { "type": "string" },
        "sourceUrl": { "type": "string", "minLength": 1 },
        "sourceType": {
          "type": "string",
          "enum": ["videoFile", "imageFile", "liveVideoInput", "ndiStream", "webUrl"]
        },
        "muted": { "type": "boolean", "default": true },
        "volume": { "type": "number", "minimum": 0, "maximum": 1, "default": 1.0 },
        "transport": {
          "type": "object",
          "required": ["playRate", "inPointSeconds", "playbackBehavior", "retriggerSetting"],
          "properties": {
            "playRate": { "type": "number", "default": 1.0 },
            "inPointSeconds": { "type": "number", "minimum": 0, "default": 0 },
            "outPointSeconds": { "type": "number", "minimum": 0 },
            "fadeInDurationSeconds": { "type": "number", "minimum": 0, "default": 0 },
            "fadeOutDurationSeconds": { "type": "number", "minimum": 0, "default": 0 },
            "shouldFadeIn": { "type": "boolean", "default": false },
            "shouldFadeOut": { "type": "boolean", "default": false },
            "playbackBehavior": {
              "type": "string",
              "enum": ["stop", "loop", "softLoop", "holdLastFrame"],
              "default": "loop"
            },
            "timesToLoop": { "type": "integer", "minimum": 0 },
            "retriggerSetting": {
              "type": "string",
              "enum": ["restart", "ignore", "pause"],
              "default": "ignore"
            }
          },
          "additionalProperties": false
        },
        "drawing": {
          "type": "object",
          "required": ["scaleBehavior", "isBlurred", "opacity"],
          "properties": {
            "scaleBehavior": {
              "type": "string",
              "enum": ["fit", "fill", "stretch", "custom"],
              "default": "fill"
            },
            "isBlurred": { "type": "boolean", "default": false },
            "blurRadius": { "type": "number", "minimum": 0 },
            "flippedHorizontally": { "type": "boolean", "default": false },
            "flippedVertically": { "type": "boolean", "default": false },
            "cropEnabled": { "type": "boolean", "default": false },
            "cropInsets": { "$ref": "#/$defs/EdgeInsets" },
            "opacity": { "type": "number", "minimum": 0, "maximum": 1, "default": 1.0 },
            "blendMode": {
              "type": "string",
              "enum": ["normal", "multiply", "screen", "overlay", "add", "alphaMatte", "lumaMatte"],
              "default": "normal"
            },
            "effects": {
              "type": "array",
              "items": { "$ref": "#/$defs/ShaderEffect" }
            }
          },
          "additionalProperties": false
        },
        "video": {
          "type": "object",
          "required": ["fieldType", "softLoopEnabled", "softLoopDurationSeconds", "hardwareDecoding"],
          "properties": {
            "frameRate": { "type": "number", "minimum": 0 },
            "fieldType": {
              "type": "string",
              "enum": ["progressive", "upperFieldFirst", "lowerFieldFirst"],
              "default": "progressive"
            },
            "softLoopEnabled": { "type": "boolean", "default": false },
            "softLoopDurationSeconds": { "type": "number", "minimum": 0, "default": 1.0 },
            "hardwareDecoding": {
              "type": "string",
              "enum": ["auto", "d3d11va", "qsv_onevpl", "nvdec", "software"],
              "default": "auto"
            }
          },
          "additionalProperties": false
        },
        "transition": { "$ref": "#/$defs/Transition" }
      },
      "additionalProperties": false
    },
    "TextOverlayLayer": {
      "type": "object",
      "required": [
        "kind",
        "uuid",
        "name",
        "zIndex",
        "bounds",
        "opacity",
        "text",
        "typography",
        "scaleBehavior",
        "margins",
        "revealType"
      ],
      "properties": {
        "kind": { "const": "textOverlay" },
        "uuid": { "type": "string", "format": "uuid" },
        "name": { "type": "string" },
        "zIndex": { "type": "integer", "default": 0 },
        "bounds": { "$ref": "#/$defs/Rect2D" },
        "rotationDegrees": { "type": "number", "default": 0 },
        "opacity": { "type": "number", "minimum": 0, "maximum": 1, "default": 1.0 },
        "hidden": { "type": "boolean", "default": false },
        "locked": { "type": "boolean", "default": false },
        "forStageDisplayOnly": { "type": "boolean", "default": false },
        "text": { "type": "string" },
        "alternateTexts": {
          "type": "object",
          "additionalProperties": { "type": "string" }
        },
        "typography": {
          "type": "object",
          "required": [
            "fontFamily",
            "fontSize",
            "fontWeight",
            "italic",
            "capitalization",
            "horizontalAlignment",
            "verticalAlignment",
            "fillType",
            "textColor",
            "textStroke"
          ],
          "properties": {
            "fontFamily": { "type": "string", "default": "Pretendard" },
            "fontSize": { "type": "number", "minimum": 1, "default": 72 },
            "fontWeight": {
              "type": "string",
              "enum": ["regular", "medium", "semiBold", "bold", "black"],
              "default": "bold"
            },
            "italic": { "type": "boolean", "default": false },
            "capitalization": {
              "type": "string",
              "enum": ["none", "allCaps", "smallCaps", "titleCase", "lowerCase"],
              "default": "none"
            },
            "horizontalAlignment": {
              "type": "string",
              "enum": ["left", "center", "right", "justify"],
              "default": "center"
            },
            "verticalAlignment": {
              "type": "string",
              "enum": ["top", "middle", "bottom"],
              "default": "middle"
            },
            "kerning": { "type": "number", "default": 0 },
            "lineSpacing": { "type": "number", "default": 1.2 },
            "paragraphSpacing": { "type": "number", "default": 0 },
            "fillType": {
              "type": "string",
              "enum": ["solid", "gradient", "cutOutMask"],
              "default": "solid"
            },
            "textColor": { "$ref": "#/$defs/ColorRGBA" },
            "textStroke": {
              "type": "object",
              "required": ["enabled", "color", "width", "style"],
              "properties": {
                "enabled": { "type": "boolean", "default": true },
                "color": { "$ref": "#/$defs/ColorRGBA" },
                "width": { "type": "number", "minimum": 0, "default": 2.0 },
                "style": { "type": "string", "enum": ["solid", "dashed", "dotted"], "default": "solid" }
              },
              "additionalProperties": false
            },
            "underline": { "type": "boolean", "default": false },
            "strikethrough": { "type": "boolean", "default": false }
          },
          "additionalProperties": false
        },
        "scaleBehavior": {
          "type": "string",
          "enum": ["none", "adjustContainerHeight", "scaleFontUp", "scaleFontDown", "scaleFontUpAndDown"],
          "default": "scaleFontDown"
        },
        "margins": { "$ref": "#/$defs/EdgeInsets" },
        "singleLineTransform": {
          "type": "object",
          "required": ["enabled", "delimiter"],
          "properties": {
            "enabled": { "type": "boolean" },
            "delimiter": { "type": "string", "default": " / " }
          },
          "additionalProperties": false
        },
        "shadow": {
          "type": "object",
          "required": ["enabled", "color", "angleDegrees", "offset", "blurRadius", "opacity"],
          "properties": {
            "enabled": { "type": "boolean" },
            "color": { "$ref": "#/$defs/ColorRGBA" },
            "angleDegrees": { "type": "number", "default": 135 },
            "offset": { "type": "number", "default": 4 },
            "blurRadius": { "type": "number", "default": 8 },
            "opacity": { "type": "number", "minimum": 0, "maximum": 1, "default": 0.75 }
          },
          "additionalProperties": false
        },
        "backgroundEffect": {
          "type": "object",
          "required": ["mode"],
          "properties": {
            "mode": {
              "type": "string",
              "enum": ["none", "solidColor", "gradient", "gaussianBlur", "invert"],
              "default": "none"
            },
            "fillColor": { "$ref": "#/$defs/ColorRGBA" },
            "blurRadius": { "type": "number", "minimum": 0 },
            "lineFillMaskEnabled": { "type": "boolean", "default": false },
            "lineMaskPadding": { "$ref": "#/$defs/EdgeInsets" }
          },
          "additionalProperties": false
        },
        "revealType": {
          "type": "string",
          "enum": ["allAtOnce", "byBullet", "byParagraph", "byLine"],
          "default": "allAtOnce"
        },
        "buildIn": { "$ref": "#/$defs/Transition" },
        "buildOut": { "$ref": "#/$defs/Transition" }
      },
      "additionalProperties": false
    },
    "Slide": {
      "type": "object",
      "required": ["uuid", "name", "isEnabled", "drawsBackgroundColor", "textOverlayLayers"],
      "properties": {
        "uuid": { "type": "string", "format": "uuid" },
        "name": { "type": "string" },
        "groupLabel": {
          "type": "object",
          "required": ["text", "color"],
          "properties": {
            "text": { "type": "string" },
            "color": { "$ref": "#/$defs/ColorRGBA" }
          },
          "additionalProperties": false
        },
        "isEnabled": { "type": "boolean", "default": true },
        "notes": { "type": "string" },
        "chordChart": { "type": "string" },
        "hotKey": { "type": "string" },
        "drawsBackgroundColor": { "type": "boolean", "default": false },
        "backgroundColor": { "$ref": "#/$defs/ColorRGBA" },
        "backgroundVideoAction": {
          "oneOf": [
            { "$ref": "#/$defs/BackgroundVideoLayer" },
            { "type": "string", "enum": ["keepPlaying", "clearBackground"] }
          ]
        },
        "textOverlayLayers": {
          "type": "array",
          "items": { "$ref": "#/$defs/TextOverlayLayer" }
        },
        "transition": { "$ref": "#/$defs/Transition" },
        "autoAdvance": {
          "type": "object",
          "required": ["enabled", "delaySeconds", "target"],
          "properties": {
            "enabled": { "type": "boolean" },
            "delaySeconds": { "type": "number", "minimum": 0 },
            "target": { "type": "string", "enum": ["nextSlide", "firstSlide", "specificSlide"] },
            "targetSlideUuid": { "type": "string", "format": "uuid" }
          },
          "additionalProperties": false
        }
      },
      "additionalProperties": false
    },
    "CueGroup": {
      "type": "object",
      "required": ["uuid", "name", "color", "slideUuids"],
      "properties": {
        "uuid": { "type": "string", "format": "uuid" },
        "name": { "type": "string" },
        "color": { "$ref": "#/$defs/ColorRGBA" },
        "slideUuids": {
          "type": "array",
          "items": { "type": "string", "format": "uuid" }
        }
      },
      "additionalProperties": false
    },
    "Arrangement": {
      "type": "object",
      "required": ["uuid", "name", "groupOrder"],
      "properties": {
        "uuid": { "type": "string", "format": "uuid" },
        "name": { "type": "string" },
        "groupOrder": {
          "type": "array",
          "items": { "type": "string", "format": "uuid" }
        }
      },
      "additionalProperties": false
    }
  },
  "additionalProperties": false
}
```
