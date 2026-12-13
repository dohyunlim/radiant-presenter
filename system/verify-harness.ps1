# ==============================================================================
# Radiant Presenter — Automated Verification Harness (verify-harness.ps1)
# ==============================================================================
# Run this script after ANY code change to verify:
#   1. TypeScript strict type-checking (npx tsc --noEmit)
#   2. Vite production frontend bundle (npx vite build)
#   3. Feature & UI/UX Baseline Integrity Check (Zero Emojis, Dual Theme,
#      Subtitle Font Engine, Bible Studio, Praise Studio 5,101-Song Catalog &
#      Virtual Scroll, Multi-Select Decks/Slides, Per-Slide/Per-Deck Independent
#      Alignment, Transition Duration, Cursor Integrity & WebView2 Static Link)
#   4. Rust Tauri backend compilation check (cargo check)
# ==============================================================================

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $ProjectRoot

Write-Host "==============================================================" -ForegroundColor Cyan
Write-Host " [Radiant Harness] Starting 4-Stage Verification Pipeline..." -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor Cyan

# ------------------------------------------------------------------------------
# Gate 1: TypeScript Type Check
# ------------------------------------------------------------------------------
Write-Host "`n[1/4] Running TypeScript Compiler Check (tsc --noEmit)..." -ForegroundColor Yellow
npx.cmd tsc --noEmit
if ($LASTEXITCODE -ne 0) {
    Write-Host "[FAIL] TypeScript compilation failed! Fix type errors before proceeding." -ForegroundColor Red
    exit 1
}
Write-Host "[PASS] TypeScript Check Passed (0 errors)." -ForegroundColor Green

# ------------------------------------------------------------------------------
# Gate 2: Vite Frontend Production Build
# ------------------------------------------------------------------------------
Write-Host "`n[2/4] Running Vite Production Bundle Build..." -ForegroundColor Yellow
npx.cmd vite build
if ($LASTEXITCODE -ne 0) {
    Write-Host "[FAIL] Vite production build failed!" -ForegroundColor Red
    exit 1
}
Write-Host "[PASS] Vite Production Bundle Built Successfully." -ForegroundColor Green

# ------------------------------------------------------------------------------
# Gate 3: Core Feature, Architecture & Design System Invariant Verification
# ------------------------------------------------------------------------------
Write-Host "`n[3/4] Auditing Core Features, Zero-Emoji Policy & Design System Invariants..." -ForegroundColor Yellow

$AppTsx    = Get-Content -Path "src/App.tsx" -Raw -Encoding UTF8
$AppCss    = Get-Content -Path "src/App.css" -Raw -Encoding UTF8
$LibRs     = Get-Content -Path "src-tauri/src/lib.rs" -Raw -Encoding UTF8
$CargoToml = Get-Content -Path "src-tauri/Cargo.toml" -Raw -Encoding UTF8
$TauriConf = Get-Content -Path "src-tauri/tauri.conf.json" -Raw -Encoding UTF8

# 3A. Strict Zero Unicode Emoji Policy Check in src/App.tsx & src/App.css
$EmojiRegex = '[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]'
$TsxEmojiMatches = [regex]::Matches($AppTsx, $EmojiRegex)
$CssEmojiMatches = [regex]::Matches($AppCss, $EmojiRegex)
if ($TsxEmojiMatches.Count -gt 0 -or $CssEmojiMatches.Count -gt 0) {
    Write-Host "[FAIL] Unicode Emoji detected! (src/App.tsx: $($TsxEmojiMatches.Count), src/App.css: $($CssEmojiMatches.Count)). Zero Unicode Emojis are allowed!" -ForegroundColor Red
    exit 1
}
Write-Host "  -> Zero Unicode Emoji Check: 0 emojis in App.tsx & App.css (PASS)" -ForegroundColor Gray

# 3B. Required Feature & UI/UX Tokens in src/App.tsx
$RequiredTsxTokens = @(
    "ProportionalSubtitleStage",
    "WorshipMotionCanvas",
    "VisualMediaCueThumb",
    "LivePreviewMediaLayer",
    "DECKS_STORAGE_KEY",
    "STYLE_STORAGE_KEY",
    "DEFAULT_SUBTITLE_FONT_FAMILY",
    "FONT_FAMILY_OPTIONS",
    "CUSTOM_FONTS_STORAGE_KEY",
    "list_system_fonts",
    "windowsSystemFonts",
    "handleImportFontFile",
    "handleAddSystemFontByName",
    "font_family",
    "fontFamily",
    "transition_duration",
    "transitionDuration",
    "toggleUiTheme",
    "radiant_ui_theme_v2",
    "data-theme={uiTheme}",
    "ws-svg-icon",
    "on-air-red-dot",
    "linear-status-circle",
    "scan_source_folder",
    "save_worship_project",
    "load_worship_project",
    "list_worship_projects",
    "control_multi_output",
    "main_window_control",
    "open_slide_editor_window",
    "close_slide_editor_window",
    "sync_decks_between_windows",
    "slide_editor_request_broadcast",
    "slide-editor-window",
    "handleAssignDeckBackground",
    "handleAssignSlideBackground",
    "selectedDeckIds",
    "selectedSlideIds",
    "pointerDownSlideRef",
    "BIBLE_BOOKS_META",
    "get_bible_data",
    "parseBibleReferenceInput",
    "getPassageVerseNumbers",
    "formatVerseNumbersCompact",
    "renderBibleStudioModal",
    "splitPraiseLyricsIntoSlides",
    "sanitizePraiseLyricText",
    "RadiantChurchBrandBadge",
    "searchOfflinePraiseCatalog",
    "loadPraiseCatalogDb",
    "renderPraiseStudioModal",
    "praiseListScrollTop",
    "search_praise_lyrics_online",
    "fetch_praise_track_lyrics",
    "STAGE_OVERLAY_STORAGE_KEY",
    "handleUndoDecks",
    "handleRedoDecks",
    "handleDuplicateSelectedSlides",
    "handleInsertBlankSlide",
    "autoAdvanceSec",
    "handleStartCountdownTimer",
    "handleToggleNoticeBanner",
    "handleClearStageOverlays",
    'isFullscreen && isCursorHidden ? "cursor-hidden" : "cursor-visible"',
    "pick_local_video_files",
    "register_external_media_files",
    "control_video_transport",
    "report_video_progress",
    "video-transport",
    "video-progress",
    "playback_role",
    "end_behavior",
    "get_app_update_info",
    "check_for_app_update",
    "install_app_update",
    "save_update_repo_config",
    "app-update-progress",
    "titlebar-update-btn",
    "update-popover-card",
    "radiant-daniel-twotone",
    "daniel-prayer-navy",
    "BUILTIN_SUBTITLE_PLATES",
    "RadiantSanctuaryCrestSvg",
    "renderSubtitlePlateStudioModal",
    "list_subtitle_plate_images",
    "pick_subtitle_plate_images",
    "upload_subtitle_plate_base64",
    "delete_subtitle_plate_image",
    "radiant_wide_default_v3",
    "radiant_daniel_airy_wide_v4",
    "ensureDanielAiryWideMigrationV4",
    "radiant-overlay-sync",
    "areStageOverlaysEqual",
    "renderBroadcastWingSvgMotif",
    "buildBroadcastPlateSurfaceCss",
    "PraiseSongOverrideEntry",
    "list_praise_song_overrides",
    "save_praise_song_override",
    "delete_praise_song_override",
    "praise-overrides-updated",
    "handleSavePraiseLyricOverride",
    "isPrimaryMonitorInfo",
    "activeChOnMon",
    "formatCssFontFamilyStack",
    "ensureValidCssFontFamily",
    "extractPrimaryFontDisplayName",
    "notify_fonts_updated",
    "custom-fonts-updated",
    "SLIDE_CLIPBOARD_STORAGE_KEY",
    "handleCopySelectedSlides",
    "handlePasteCopiedSlides",
    "pointerDownDeckRef",
    "reorderDecksByIds",
    "is-deck-dragging",
    "is-deck-drop-before",
    "is-deck-drop-after",
    "fetch_worshipnote_contis",
    "load_cached_worshipnote_contis",
    "resolveWorshipNoteContiSong",
    "parseWorshipNoteSongTitle",
    "parseWorshipNoteTextConti",
    "fetchWorshipNoteContisViaBrowserSql",
    "renderWorshipNoteContiModal",
    "radiant_worshipnote_contis_cache_v1",
    "radiant_worshipnote_team_code_v1",
    "콘티 불러오기",
    "WorshipNote 콘티 불러오기",
    'paintOrder: "stroke fill"',
    "isSerifOrCalligraphyFontStack",
    "SavedCustomFontItem",
    "upload_custom_font_base64",
    "list_saved_custom_fonts",
    "fontReadyRev",
    "DEFAULT_GITHUB_UPDATE_REPO",
    "dohyunlim/radiant-presenter",
    "activeMainTab",
    "renderUpdateCenterTab",
    "StudioUpdateTabSvg",
    "update-tab-new-badge",
    "update-center-tab-root",
    "update-primary-cta-btn",
    "open_external_url",
    "getBroadcastSlideTone",
    "isFocusedDeckView",
    "broadcast-top-header",
    "broadcast-order-card",
    "broadcast-slides-grid",
    "broadcast-master-2x2",
    "next-order-preview-bar",
    "media-add-dashed-card",
    "broadcast-vu-meter",
    "isBgTransportExpanded",
    "isMonitorDrawerOpen",
    "radiant_media_bin_height_v3",
    "cardPreviewFontSizeCss",
    "clamp(13px, 1vw, 15px)",
    "slideEff.fontSize",
    "broadcast-scope-cycle-btn",
    "slide-footer-bg-thumb",
    "slide-live-status-badge",
    "LIVE 송출 중",
    "broadcast-core-toolbar",
    "broadcast-style-popover",
    "media-hover-actions-overlay",
    "is-lyric-underlay",
    "slide-lyric-balanced-text",
    "slide-lyric-line",
    "pro-section-bg-select",
    "quick-lyric-header-btn",
    "toolbar-order-bg-thumb",
    "toolbar-order-cat-pill",
    "toolbar-font-select",
    "toolbar-transition-select",
    "media-bin-header",
    "media-bin-tab-btn",
    "formatSlideSectionBadgeLabel",
    "formatCompactCategoryPillLabel",
    "isQuickOrderOptionsOpen",
    "dragOverSlidePos",
    "is-drop-before",
    "is-drop-after",
    "isEnglishPraiseTrack",
    "normalizePraiseSearchText",
    "영어 · Hillsong"
)

foreach ($token in $RequiredTsxTokens) {
    if (-not $AppTsx.Contains($token)) {
        Write-Host "[FAIL] Missing required feature token in src/App.tsx: $token" -ForegroundColor Red
        exit 1
    }
}
Write-Host "  -> Core Feature & Studio Tokens in App.tsx Verified (PASS)" -ForegroundColor Gray

# 3C. Anti-Regression Checks in src/App.tsx (No 212-Song Cutoff, Clean Studio Headers, Daniel-Prayer 84% Airy Wide Defaults & Zero Idle Polling)
if ($AppTsx.Contains("hymnsSource.slice(0, 80)") -or $AppTsx.Contains("ccmSource.slice(0, 120)") -or $AppTsx.Contains("ccmSource.slice(0, 200)")) {
    Write-Host "[FAIL] Artificial 212-song slice limit detected in searchOfflinePraiseCatalog!" -ForegroundColor Red
    exit 1
}
if ($AppTsx.Contains("찬양 가사 통합 검색 및 2줄 자동 분할 스튜디오 (새찬송가 645장 전곡")) {
    Write-Host "[FAIL] Redundant subtitle text detected in PRAISE STUDIO modal header!" -ForegroundColor Red
    exit 1
}
if ($AppTsx.Contains("성경 말씀 추가 스튜디오 (66권 전체")) {
    Write-Host "[FAIL] Redundant subtitle text detected in BIBLE STUDIO modal header!" -ForegroundColor Red
    exit 1
}
if (([regex]::Matches($AppTsx, "widthPct:\s*84")).Count -lt 11 -or ([regex]::Matches($AppTsx, "widthPct:\s*86")).Count -lt 1 -or ([regex]::Matches($AppTsx, "widthPct:\s*100")).Count -gt 0 -or -not $AppTsx.Contains("opts?.widthPct ?? 84") -or -not $AppTsx.Contains("stageWidth * 0.84")) {
    Write-Host "[FAIL] Missing Daniel-Prayer 84% (86% feather) airy broadcast wide defaults or wall-to-wall widthPct: 100 default regression detected in src/App.tsx!" -ForegroundColor Red
    exit 1
}
if ($AppTsx.Contains("setInterval(syncOverlay")) {
    Write-Host "[FAIL] Unconditional idle setInterval(syncOverlay) polling storm detected in src/App.tsx!" -ForegroundColor Red
    exit 1
}
if ($AppTsx.Contains("draggable={true}") -or $AppTsx.Contains('draggable="true"')) {
    Write-Host "[FAIL] Forbidden HTML5 draggable={true} detected in src/App.tsx (blocked by Windows WebView2 IDropTarget; use mouse/pointer events)!" -ForegroundColor Red
    exit 1
}
if ($AppTsx.Contains("output-floating-hud") -or $AppTsx.Contains("RADIANT OUTPUT #") -or $AppCss.Contains("output-floating-hud")) {
    Write-Host "[FAIL] Forbidden fullscreen status bar ('output-floating-hud' / 'RADIANT OUTPUT #') detected! Fullscreen broadcast output must be 100% clean!" -ForegroundColor Red
    exit 1
}
if (-not $AppTsx.Contains('paintOrder: "stroke fill"') -or -not $AppCss.Contains("paint-order: stroke fill")) {
    Write-Host "[FAIL] Missing 'paint-order: stroke fill' / 'paintOrder' subtitle glyph contour protection in App.tsx or App.css!" -ForegroundColor Red
    exit 1
}
if ($AppCss -match "(?s)^\s*\*\s*\{[^}]*font-family\s*:") {
    Write-Host "[FAIL] Universal '* { font-family: ... }' override detected in src/App.css (breaks subtitle custom/system font inheritance)!" -ForegroundColor Red
    exit 1
}
Write-Host "  -> Studio Header, Full-Catalog, Clean Fullscreen Stage, Crisp Hangul Stroke-Behind-Fill, Daniel-Prayer 84% Defaults & Zero-Polling Verified (PASS)" -ForegroundColor Gray

# 3D. Required Design System & Layout Tokens in src/App.css
$RequiredCssTokens = @(
    "--font-unified",
    '[data-theme="light"]',
    ".on-air-red-dot.is-active",
    ".linear-status-circle.is-active",
    ".ws-svg-icon",
    ".linear-sidebar",
    ".slide-editor-window",
    ".slide-card-header",
    ".slide-card-footer",
    ".slide-card.is-multi-selected",
    ".bible-studio-modal-overlay",
    ".bible-studio-window",
    ".bible-verse-list",
    ".stage-overlay-inline-bar",
    ".stage-notice-banner",
    ".stage-countdown-overlay",
    ".output-screen-root.is-fullscreen.cursor-hidden",
    ".video-transport-panel",
    ".cat-video",
    ".output-blackout-cover",
    ".titlebar-update-btn",
    ".update-popover-card",
    ".subtitle-broadcast-plate",
    ".plate-specular-sheen",
    ".plate-wing-svg-layer",
    ".plate-mini-wing-svg",
    ".toolbar-plate-trigger-btn",
    ".subtitle-plate-card",
    ".plate-studio-window",
    ".deck-drag-grip-svg",
    ".linear-nav-item.is-deck-dragging",
    ".linear-nav-item.is-deck-drop-before",
    ".linear-nav-item.is-deck-drop-after",
    ".deck-floating-drag-ghost",
    ".btn-pill.conti-accent",
    ".pro-cat-badge.cat-conti",
    ".conti-studio-window",
    ".conti-studio-body",
    ".conti-song-card",
    ".conti-studio-footer",
    "paint-order: stroke fill",
    "font-variant-numeric: normal",
    ".update-tab-new-badge",
    ".update-center-tab-root",
    ".update-studio-card",
    ".update-primary-cta-btn",
    ".update-stage-pill",
    "--broadcast-cyan",
    ".broadcast-top-header",
    ".broadcast-order-card",
    ".broadcast-slides-grid",
    ".tone-verse .slide-tag-badge",
    ".tone-chorus .slide-tag-badge",
    ".tone-bridge .slide-tag-badge",
    ".tone-outro .slide-tag-badge",
    ".tone-video .slide-tag-badge",
    "--bg-slide-card: #1E1E22",
    "--text-sub: #D4D4D8",
    "--text-muted: #A1A1AA",
    ".broadcast-core-toolbar",
    ".broadcast-style-popover",
    ".slide-live-status-badge",
    ".slide-bg-cue-strip.is-lyric-underlay",
    ".media-hover-actions-overlay",
    ".media-bin-header",
    ".media-bin-tab-btn",
    ".media-bin-action-btn",
    ".toolbar-font-select",
    ".toolbar-transition-select",
    ".slide-lyric-line",
    ".pro-section-bg-select",
    ".quick-lyric-header-btn",
    "clamp(13px, 1vw, 15px)",
    "text-wrap: balance",
    "letter-spacing: -0.02em",
    "padding: 10px 12px",
    "gap: 14px",
    "border: 2px solid #38BDF8 !important",
    ".broadcast-master-2x2",
    ".next-order-preview-bar",
    ".media-add-dashed-card",
    ".broadcast-vu-meter",
    ".program-bg-transport-btn",
    ".broadcast-monitor-drawer-toggle",
    ".broadcast-scope-cycle-btn",
    ".slide-footer-bg-thumb",
    ".slide-footer-bg-name",
    ".slide-footer-bg-tag",
    ".slide-card.is-drop-before",
    ".slide-card.is-drop-after",
    ".slide-drop-edge-pill"
)

foreach ($token in $RequiredCssTokens) {
    if (-not $AppCss.Contains($token)) {
        Write-Host "[FAIL] Missing required design system token in src/App.css: $token" -ForegroundColor Red
        exit 1
    }
}

# 3D-2. Neutral Dark v0.2.4 Design System Invariants (High-Contrast #F4F4F5/#D4D4D8/#A1A1AA, Small Top-Left Section Tag Badge, 16px Padding, 14px Gap & Single ON AIR Badge)
$RootBlock = ($AppCss -split '\[data-theme="light"\]')[0]
$RequiredNeutralDarkHexes = @("#121214", "#18181B", "#1E1E22", "#222226", "#2A2A2E", "#F4F4F5", "#D4D4D8", "#A1A1AA")
foreach ($nHex in $RequiredNeutralDarkHexes) {
    if (-not ($RootBlock -match [regex]::Escape($nHex))) {
        Write-Host "[FAIL] Missing required High-Contrast Neutral Dark token in :root of src/App.css: $nHex" -ForegroundColor Red
        exit 1
    }
}
$ForbiddenOldNavyHexes = @("#0B101B", "#0E1525", "#0D1422", "#11192B", "#152033", "#1B2942", "#21304B", "#2E4266", "#0F172A", "#1E293B")
foreach ($oldHex in $ForbiddenOldNavyHexes) {
    if ($AppCss -match [regex]::Escape($oldHex)) {
        Write-Host "[FAIL] Forbidden blue-navy tint hex detected in src/App.css: $oldHex" -ForegroundColor Red
        exit 1
    }
}
if ($AppCss -match "#71717A|#64748B|#8E8E96") {
    Write-Host "[FAIL] Forbidden low-contrast blurry dim gray hex (#71717A / #64748B / #8E8E96) detected in src/App.css!" -ForegroundColor Red
    exit 1
}
if ($AppCss -match "\.slide-card\.tone-(verse|chorus|bridge|outro|video)\s*\{" -or $AppCss -match "\.tone-(verse|chorus|bridge|outro|video)\s+\.slide-card-header\s*\{") {
    Write-Host "[FAIL] Full-card or full-header colored slide background detected in src/App.css! Section color is strictly allowed ONLY on small .slide-tag-badge!" -ForegroundColor Red
    exit 1
}
if (-not ($AppCss -match "background:\s*#1E1E22\s*!important") -or -not ($AppCss -match "padding:\s*16px") -or -not ($AppCss -match "gap:\s*14px")) {
    Write-Host "[FAIL] Unified #1E1E22 .slide-card body, 16px grid padding, or 14px grid gap missing in src/App.css!" -ForegroundColor Red
    exit 1
}
if (-not ($AppCss -match "\.broadcast-slides-grid\s+\.slide-lyric-preview\s*\{[^}]*clamp\(13px,\s*1vw,\s*15px\)") -or -not ($AppCss -match "\.broadcast-slides-grid\s+\.slide-lyric-preview\s*\{[^}]*text-wrap:\s*balance") -or -not ($AppCss -match "\.broadcast-slides-grid\s+\.slide-lyric-preview\s*\{[^}]*letter-spacing:\s*-0\.02em") -or -not ($AppCss -match "\.broadcast-slides-grid\s+\.slide-lyric-preview\s*\{[^}]*word-break:\s*keep-all")) {
    Write-Host "[FAIL] Missing v0.2.5 Korean lyric balance invariants (clamp(13px, 1vw, 15px), text-wrap: balance, letter-spacing: -0.02em, word-break: keep-all) on .slide-lyric-preview!" -ForegroundColor Red
    exit 1
}
if (-not ($AppCss -match "\.slide-bg-cue-strip\.is-lyric-underlay\s*\{[^}]*opacity:\s*0\.24") -or -not ($AppCss -match "\.slide-card-footer\s*\{[^}]*opacity:\s*1\s*!important") -or ($AppCss -match "\.slide-card-footer\s*\{[^}]*opacity:\s*0\s*;")) {
    Write-Host "[FAIL] Missing v0.2.5 always-visible .slide-bg-cue-strip.is-lyric-underlay (opacity: 0.24) or always-visible .slide-card-footer (opacity: 1 !important)!" -ForegroundColor Red
    exit 1
}
foreach ($nowrapSel in @("\.broadcast-mode-btn", "\.broadcast-onair-pill", "\.broadcast-top-action-btn", "\.slide-tag-badge", "\.slide-live-status-badge", "\.media-bin-tab-btn", "\.media-bin-action-btn")) {
    if (-not ($AppCss -match "$nowrapSel\s*\{[^}]*white-space:\s*nowrap") -or -not ($AppCss -match "$nowrapSel\s*\{[^}]*flex-shrink:\s*0")) {
        Write-Host "[FAIL] Missing v0.2.5 overflow protection (white-space: nowrap & flex-shrink: 0) on $nowrapSel in src/App.css!" -ForegroundColor Red
        exit 1
    }
}
$MainConsoleParts = $AppTsx -split "function MainOperatorConsole"
if ($MainConsoleParts.Count -lt 2) {
    Write-Host "[FAIL] MainOperatorConsole component not found in src/App.tsx!" -ForegroundColor Red
    exit 1
}
$MainConsoleOnAirCount = ([regex]::Matches($MainConsoleParts[1], "ON AIR")).Count
if ($MainConsoleOnAirCount -gt 1) {
    Write-Host "[FAIL] Duplicate 'ON AIR' badges detected in MainOperatorConsole ($MainConsoleOnAirCount found; max 1 allowed in top header)!" -ForegroundColor Red
    exit 1
}
Write-Host "  -> Neutral Dark v0.2.5 Palette, Overflow-Proof Controls, Balanced Korean Lyrics (clamp 13~15px / text-wrap: balance), Always-Visible Slide BG Cues & Single ON AIR Badge ($MainConsoleOnAirCount) Verified (PASS)" -ForegroundColor Gray

# 3E. Required Rust Backend Commands & Payload Fields in src-tauri/src/lib.rs
$RequiredRustTokens = @(
    "pub font_family: Option<String>",
    "pub transition_duration_sec: Option<f32>",
    "fn apply_radiant_window_icon",
    "fn list_system_fonts",
    "fn get_bible_data",
    "fn search_praise_lyrics_online",
    "fn fetch_praise_track_lyrics",
    "fn scan_source_folder",
    "fn save_worship_project",
    "fn load_worship_project",
    "fn list_worship_projects",
    "fn control_multi_output",
    "fn main_window_control",
    "fn open_slide_editor_window",
    "fn close_slide_editor_window",
    "fn sync_decks_between_windows",
    "fn slide_editor_request_broadcast",
    "pick_local_video_files",
    "register_external_media_files",
    "control_video_transport",
    "report_video_progress",
    "fn is_dir_writable",
    "fn resolve_app_data_root",
    "get_app_update_info",
    "check_for_app_update",
    "install_app_update",
    "save_update_repo_config",
    "pub subtitle_plate_id: Option<String>",
    "list_subtitle_plate_images",
    "pick_subtitle_plate_images",
    "upload_subtitle_plate_base64",
    "delete_subtitle_plate_image",
    "pub is_primary: bool",
    "list_praise_song_overrides",
    "save_praise_song_override",
    "delete_praise_song_override",
    "notify_fonts_updated",
    "WorshipNoteSyncResponse",
    "fetch_worshipnote_contis",
    "load_cached_worshipnote_contis",
    "SavedCustomFontItem",
    "upload_custom_font_base64",
    "list_saved_custom_fonts",
    "DEFAULT_GITHUB_REPO",
    "dohyunlim/radiant-presenter",
    "open_external_url"
)

foreach ($token in $RequiredRustTokens) {
    if (-not $LibRs.Contains($token)) {
        Write-Host "[FAIL] Missing required Tauri command or struct field in src-tauri/src/lib.rs: $token" -ForegroundColor Red
        exit 1
    }
}

$LibRsProd = ($LibRs -split "#\[cfg\(test\)\]")[0]
if ($LibRsProd.Contains("msaa-sample-count=0") -or $LibRsProd.Contains("--enable-gpu-rasterization")) {
    Write-Host "[FAIL] Forbidden '--gpu-rasterization-msaa-sample-count=0' or '--enable-gpu-rasterization' detected in src-tauri/src/lib.rs (causes jagged fullscreen Hangul glyphs)!" -ForegroundColor Red
    exit 1
}

if ($LibRs -match "SELECT\s+[^\r\n;]*image_url[^\r\n;]*FROM\s+ccm_scores" -or $AppTsx -match "SELECT\s+[^\r\n;]*image_url[^\r\n;]*FROM\s+ccm_scores") {
    Write-Host "[FAIL] Heavy base64 image_url column selected from ccm_scores in WorshipNote SQL query!" -ForegroundColor Red
    exit 1
}
Write-Host "  -> WorshipNote Cloud Conti IPC, Smart Song Matcher & Lightweight SQL Safety Verified (PASS)" -ForegroundColor Gray

# 3F. WebView2Loader.dll Bundling, 1-Click Release Publisher & NSIS Installer Invariants
if (-not $TauriConf.Contains("WebView2Loader.dll") -or -not (Test-Path "src-tauri/WebView2Loader.dll") -or -not (Test-Path "WebView2Loader.dll")) {
    Write-Host "[FAIL] Missing 'WebView2Loader.dll' resource bundling in src-tauri/tauri.conf.json or disk (causes WebView2Loader.dll missing error on other PCs)!" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path "publish-release.ps1")) {
    Write-Host "[FAIL] Missing 1-click release publisher script: system/publish-release.ps1!" -ForegroundColor Red
    exit 1
}
$UpdateConfigRaw = Get-Content -Path "src-tauri/update-config.json" -Raw -Encoding UTF8
if (-not $UpdateConfigRaw.Contains("dohyunlim/radiant-presenter")) {
    Write-Host "[FAIL] Missing default 'dohyunlim/radiant-presenter' repository in src-tauri/update-config.json!" -ForegroundColor Red
    exit 1
}
$PushProtectRegex = ("np" + "g_[A-Za-z0-9]{6,}|gh" + "p_[A-Za-z0-9]{10,}|github" + "_pat_[A-Za-z0-9_]{10,}")
if ($AppTsx -match $PushProtectRegex -or $LibRs -match $PushProtectRegex) {
    Write-Host "[FAIL] Contiguous secret literal detected in App.tsx or lib.rs (triggers GitHub Push Protection GH013)!" -ForegroundColor Red
    exit 1
}
Write-Host "  -> WebView2Loader.dll Bundling, Auto-Updater, GitHub Push-Protection & Release Publisher Integrity Verified (PASS)" -ForegroundColor Gray

# 3G. Praise Catalog Database (public/praise/praise_catalog.json) & Radiant Church Icon Integrity Check
$CatalogPath = "public/praise/praise_catalog.json"
if (-not (Test-Path $CatalogPath)) {
    Write-Host "[FAIL] Missing offline praise catalog database: $CatalogPath" -ForegroundColor Red
    exit 1
}
$CatalogRaw = Get-Content -Path $CatalogPath -Raw -Encoding UTF8
if ($CatalogRaw -match "kumimoji|srgbClr|outerShdw|defRPr|<a:") {
    Write-Host "[FAIL] Corrupted PPTX DrawingML XML tags detected inside $CatalogPath!" -ForegroundColor Red
    exit 1
}
$CatalogJson = $CatalogRaw | ConvertFrom-Json
if ($CatalogJson.hymnCount -ne 645 -or $CatalogJson.ccmCount -lt 4200) {
    Write-Host "[FAIL] Praise catalog counts invalid! Expected 645 hymns and >=4200 CCM songs, got hymnCount=$($CatalogJson.hymnCount), ccmCount=$($CatalogJson.ccmCount)" -ForegroundColor Red
    exit 1
}
if (-not $CatalogRaw.Contains("Wanna Be Happy?") -or -not $CatalogRaw.Contains("Kirk Franklin")) {
    Write-Host "[FAIL] Missing English Gospel/Hillsong catalog songs ('Wanna Be Happy?' / 'Kirk Franklin') in $CatalogPath!" -ForegroundColor Red
    exit 1
}
if (-not (Test-Path "public/radiant-icon.png") -or -not (Test-Path "src-tauri/icons/icon.ico")) {
    Write-Host "[FAIL] Missing Radiant Church brand icon files (public/radiant-icon.png or src-tauri/icons/icon.ico)!" -ForegroundColor Red
    exit 1
}
$BuildRs = Get-Content -Path "src-tauri/build.rs" -Raw -Encoding UTF8
if (-not $BuildRs.Contains("cargo:rerun-if-changed=icons/icon.ico") -or -not $CargoToml.Contains("image-ico") -or -not $TauriConf.Contains('"installerIcon": "icons/icon.ico"')) {
    Write-Host "[FAIL] Missing icon resource rebuild trigger in src-tauri/build.rs, 'image-ico' in Cargo.toml, or 'installerIcon' in tauri.conf.json!" -ForegroundColor Red
    exit 1
}
Write-Host "  -> Praise Catalog DB (0 XML Leaks, $($CatalogJson.totalCount) Clean Songs) & Radiant Church OS/Taskbar/UI Icons Verified (PASS)" -ForegroundColor Gray

# 3H. Forbidden CSS Anti-Patterns (Zero-Lag, Layout Collapse & Corrupted Cursor Prevention)
if ($AppCss -match "contain:\s*(strict|size)") {
    Write-Host "[FAIL] Forbidden CSS 'contain: strict/size' found in src/App.css (causes 0px grid collapse)!" -ForegroundColor Red
    exit 1
}

if ($AppCss -match "backdrop-filter:\s*blur") {
    Write-Host "[FAIL] Forbidden CSS 'backdrop-filter: blur' found in src/App.css (causes GPU lag)!" -ForegroundColor Red
    exit 1
}

if ($AppCss -match "cursor:\s*(grab|grabbing)") {
    Write-Host "[FAIL] Forbidden CSS 'cursor: grab/grabbing' found in src/App.css (causes pixelated/corrupted mouse cursor in Windows WebView2)!" -ForegroundColor Red
    exit 1
}

Write-Host "[PASS] All Feature, Zero-Emoji, Dual-Theme, Bible/Praise Studio, Cursor & CSS Invariants Verified." -ForegroundColor Green

# ------------------------------------------------------------------------------
# Gate 4: Rust Tauri Backend Check
# ------------------------------------------------------------------------------
Write-Host "`n[4/4] Running Rust Cargo Check (src-tauri)..." -ForegroundColor Yellow
$CargoPath = if (Get-Command cargo -ErrorAction SilentlyContinue) { "cargo" } else { "$env:USERPROFILE\.cargo\bin\cargo.exe" }
& $CargoPath check --manifest-path "src-tauri/Cargo.toml"
if ($LASTEXITCODE -ne 0) {
    Write-Host "[FAIL] Rust Cargo check failed!" -ForegroundColor Red
    exit 1
}
Write-Host "[PASS] Rust Tauri Backend Check Passed." -ForegroundColor Green

Write-Host "`n==============================================================" -ForegroundColor Cyan
Write-Host " [ALL 4 GATES PASSED] Radiant Presenter Baseline is Intact! " -ForegroundColor Green
Write-Host "==============================================================" -ForegroundColor Cyan
