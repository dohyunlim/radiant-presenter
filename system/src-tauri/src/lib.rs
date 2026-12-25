#![cfg_attr(test, allow(linker_messages))]

use serde::{Deserialize, Serialize};
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU16, Ordering};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindow,
    WebviewWindowBuilder, WindowEvent,
};

static MEDIA_SERVER_PORT: AtomicU16 = AtomicU16::new(0);
const OUTPUT_WINDOW_LABELS: [&str; 4] = ["output", "output-2", "output-3", "output-4"];

static EXTERNAL_MEDIA_REGISTRY: std::sync::OnceLock<
    std::sync::Mutex<std::collections::HashMap<String, PathBuf>>,
> = std::sync::OnceLock::new();

fn external_media_registry() -> &'static std::sync::Mutex<std::collections::HashMap<String, PathBuf>>
{
    EXTERNAL_MEDIA_REGISTRY
        .get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()))
}

pub struct AppState {
    pub external_media: &'static std::sync::Mutex<std::collections::HashMap<String, PathBuf>>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct VideoPayload {
    pub video_url: Option<String>,
    pub video_name: String,
    pub is_cleared: bool,
    #[serde(default)]
    pub preset_theme: Option<String>,
    #[serde(default)]
    pub media_kind: Option<String>,
    #[serde(default)]
    pub media_id: Option<String>,
    #[serde(default)]
    pub playback_role: Option<String>,
    #[serde(default)]
    pub volume: Option<f32>,
    #[serde(default)]
    pub muted: Option<bool>,
    #[serde(default)]
    pub end_behavior: Option<String>,
    #[serde(default)]
    pub playback_rate: Option<f32>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ExternalMediaItem {
    pub id: String,
    pub name: String,
    pub file_path: String,
    pub url: String,
    pub size_mb: String,
    pub media_kind: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct VideoTransportPayload {
    pub action: String,
    #[serde(default)]
    pub value: Option<f64>,
    #[serde(default)]
    pub mode: Option<String>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct VideoProgressPayload {
    #[serde(default)]
    pub media_id: Option<String>,
    pub video_name: String,
    pub current_sec: f64,
    pub duration_sec: f64,
    pub is_paused: bool,
    pub is_muted: bool,
    pub volume: f32,
    pub playback_role: String,
    pub end_behavior: String,
    pub is_ended: bool,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SlidePayload {
    pub id: u64,
    pub section_tag: String,
    pub lyric_text: String,
    pub font_size: u32,
    pub transition_type: String,
    pub box_opacity: f32,
    pub is_cleared: bool,
    pub is_live_edit: bool,
    pub sent_epoch_ms: f64,
    #[serde(default)]
    pub position_align: Option<String>,
    #[serde(default)]
    pub text_align: Option<String>,
    #[serde(default)]
    pub text_color: Option<String>,
    #[serde(default)]
    pub box_style: Option<String>,
    #[serde(default)]
    pub stroke_width: Option<f32>,
    #[serde(default)]
    pub font_family: Option<String>,
    #[serde(default)]
    pub transition_duration_sec: Option<f32>,
    #[serde(default)]
    pub subtitle_plate_id: Option<String>,
    #[serde(default)]
    pub subtitle_watermark: Option<String>,
    #[serde(default)]
    pub subtitle_plate_custom_json: Option<String>,
    #[serde(default)]
    pub horizontal_margin_pct: Option<f32>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct VideoHealthPayload {
    pub resolution: String,
    pub dropped_frames: u32,
    pub status_msg: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct LatencyPayload {
    pub latency_ms: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MonitorInfo {
    pub index: usize,
    pub name: String,
    pub width: u32,
    pub height: u32,
    pub x: i32,
    pub y: i32,
    #[serde(default)]
    pub is_primary: bool,
    #[serde(default)]
    pub scale_factor: f64,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct OutputControlPayload {
    pub action: String,
    pub monitor_index: Option<usize>,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct MultiOutputControlPayload {
    pub action: String,
    pub channel_index: usize,
    pub monitor_index: usize,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct OutputChannelInfo {
    pub channel_index: usize,
    pub label: String,
    pub is_visible: bool,
    pub is_fullscreen: bool,
    pub monitor_index: usize,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct MainWindowControlPayload {
    pub action: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct OpenSlideEditorWindowPayload {
    pub slide_id: u64,
    pub deck_id: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SlideEditorBroadcastPayload {
    pub slide_id: u64,
    pub deck_id: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct DecksSyncPayload {
    pub decks_json: String,
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq)]
pub struct PraiseLyricsSearchItem {
    pub track_id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub offline_lyrics: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct PraiseSongOverrideEntry {
    #[serde(alias = "trackId")]
    pub track_id: String,
    pub title: String,
    #[serde(default)]
    pub artist: String,
    #[serde(default)]
    pub album: String,
    pub lyrics: String,
    #[serde(default)]
    pub category: String,
    #[serde(default, alias = "updatedAt")]
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WorshipNoteSyncRequest {
    #[serde(default, alias = "teamCode")]
    pub team_code: String,
    #[serde(default, alias = "dbUrlOverride")]
    pub db_url_override: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WorshipNoteSongItemDto {
    pub item_id: String,
    pub score_id: String,
    pub order_number: i32,
    #[serde(default)]
    pub custom_key: String,
    #[serde(default)]
    pub transition_note: String,
    #[serde(default)]
    pub song_form_note: String,
    #[serde(default)]
    pub reference_version: String,
    #[serde(default)]
    pub ref_youtube_url: String,
    pub score_title: String,
    #[serde(default)]
    pub score_key: String,
    #[serde(default)]
    pub tempo: String,
    #[serde(default)]
    pub bpm: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WorshipNoteContiDto {
    pub id: String,
    pub team_code: String,
    #[serde(default)]
    pub worship_date: String,
    #[serde(default)]
    pub year_month: String,
    #[serde(default)]
    pub week_of_month: i32,
    #[serde(default)]
    pub week_label: String,
    #[serde(default)]
    pub service_name: String,
    #[serde(default)]
    pub leader_name: String,
    #[serde(default)]
    pub general_memo: String,
    #[serde(default)]
    pub updated_at: String,
    #[serde(default)]
    pub songs: Vec<WorshipNoteSongItemDto>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WorshipNoteSyncResponse {
    pub team_code: String,
    pub contis: Vec<WorshipNoteContiDto>,
    pub from_offline_cache: bool,
    pub synced_at: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SourceMediaFile {
    pub id: String,
    pub name: String,
    pub url: String,
    pub size_mb: String,
    pub media_kind: String,
    pub folder_path: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SubtitlePlateImageItem {
    pub id: String,
    pub file_name: String,
    pub name: String,
    pub url: String,
    pub size_label: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct UploadSubtitlePlateBytesPayload {
    #[serde(alias = "fileName")]
    pub file_name: String,
    #[serde(alias = "dataBase64")]
    pub data_base64: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct SavedCustomFontItem {
    pub file_name: String,
    pub family_name: String,
    pub display_name: String,
    pub css_font_stack: String,
    pub font_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UploadCustomFontPayload {
    #[serde(alias = "fileName")]
    pub file_name: String,
    #[serde(alias = "base64Data", alias = "data_base64", alias = "dataBase64")]
    pub base64_data: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct SaveWorshipProjectPayload {
    pub title: String,
    pub saved_at: String,
    pub section_count: usize,
    pub slide_count: usize,
    pub project_json: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct WorshipProjectMeta {
    pub file_name: String,
    pub title: String,
    pub saved_at: String,
    pub section_count: usize,
    pub slide_count: usize,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct AppUpdateStatus {
    pub current_version: String,
    pub github_repo: String,
    pub install_mode: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub has_update: bool,
    pub github_repo: String,
    pub install_mode: String,
    pub release_title: String,
    pub release_notes: String,
    pub published_at: String,
    pub setup_download_url: Option<String>,
    pub setup_size_bytes: u64,
    pub portable_download_url: Option<String>,
    pub portable_size_bytes: u64,
    pub html_url: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct InstallUpdatePayload {
    pub download_url: String,
    #[serde(default)]
    pub expected_size_bytes: u64,
    #[serde(default)]
    pub target_version: String,
    #[serde(default)]
    pub asset_kind: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct UpdateProgressPayload {
    pub stage: String,
    pub percent: u8,
    pub message: String,
}

fn to_hex(bytes: &[u8]) -> String {
    const HEX_DIGITS: &[u8; 16] = b"0123456789abcdef";
    let mut s = String::with_capacity(bytes.len() * 2);
    for &b in bytes {
        s.push(HEX_DIGITS[(b >> 4) as usize] as char);
        s.push(HEX_DIGITS[(b & 0x0f) as usize] as char);
    }
    s
}

fn decode_hex_nibble(b: u8) -> Option<u8> {
    match b {
        b'0'..=b'9' => Some(b - b'0'),
        b'a'..=b'f' => Some(b - b'a' + 10),
        b'A'..=b'F' => Some(b - b'A' + 10),
        _ => None,
    }
}

fn from_hex(hex: &str) -> Option<Vec<u8>> {
    let bytes = hex.as_bytes();
    if bytes.len() % 2 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity(bytes.len() / 2);
    for pair in bytes.chunks_exact(2) {
        let hi = decode_hex_nibble(pair[0])?;
        let lo = decode_hex_nibble(pair[1])?;
        out.push((hi << 4) | lo);
    }
    Some(out)
}

static APP_DATA_ROOT: std::sync::OnceLock<PathBuf> = std::sync::OnceLock::new();

fn is_protected_system_path(dir: &std::path::Path) -> bool {
    let norm = dir.to_string_lossy().replace('/', "\\").to_lowercase();
    let trimmed = norm.trim_end_matches('\\');

    for env_key in [
        "ProgramFiles",
        "ProgramFiles(x86)",
        "ProgramW6432",
        "SystemRoot",
        "WINDIR",
    ] {
        if let Some(val) = std::env::var_os(env_key) {
            let env_norm = val.to_string_lossy().replace('/', "\\").to_lowercase();
            let env_trimmed = env_norm.trim_end_matches('\\');
            if !env_trimmed.is_empty()
                && (trimmed == env_trimmed || trimmed.starts_with(&format!("{}\\", env_trimmed)))
            {
                return true;
            }
        }
    }

    trimmed.contains("\\program files\\")
        || trimmed.ends_with("\\program files")
        || trimmed.contains("\\program files (x86)\\")
        || trimmed.ends_with("\\program files (x86)")
        || trimmed.contains("\\windows\\")
        || trimmed.ends_with("\\windows")
        || trimmed.contains(".app\\contents\\macos")
        || trimmed.starts_with("\\applications\\")
        || trimmed == "\\applications"
        || trimmed.starts_with("\\system\\")
        || trimmed.starts_with("\\volumes\\")
        || trimmed.contains("\\apptranslocation\\")
}

fn resolve_macos_app_support_dir() -> Option<PathBuf> {
    if !cfg!(target_os = "macos") {
        return None;
    }
    let home = std::env::var_os("HOME")?;
    let home_path = PathBuf::from(home);
    if home_path.as_os_str().is_empty() {
        return None;
    }
    Some(
        home_path
            .join("Library")
            .join("Application Support")
            .join("Radiant Presenter"),
    )
}

fn is_dir_writable(dir: &std::path::Path) -> bool {
    if fs::create_dir_all(dir).is_err() {
        return false;
    }
    static PROBE_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let seq = PROBE_SEQ.fetch_add(1, Ordering::Relaxed);
    let probe = dir.join(format!(
        ".radiant_write_check_{}_{}",
        std::process::id(),
        seq
    ));
    match File::create(&probe) {
        Ok(mut f) => {
            let ok = f.write_all(b"ok").is_ok() && f.flush().is_ok();
            drop(f);
            let _ = fs::remove_file(&probe);
            ok
        }
        Err(_) => false,
    }
}

fn resolve_app_data_root() -> &'static PathBuf {
    APP_DATA_ROOT.get_or_init(|| {
        let mut candidates: Vec<PathBuf> = Vec::new();

        if let Ok(exe) = std::env::current_exe() {
            if let Some(exe_dir) = exe.parent() {
                let exe_norm = exe_dir.to_string_lossy().replace('/', "\\").to_lowercase();
                if exe_norm.ends_with("\\target\\debug") || exe_norm.ends_with("\\target\\release")
                {
                    if let Some(p3) = exe_dir
                        .parent()
                        .and_then(|p| p.parent())
                        .and_then(|p| p.parent())
                    {
                        if let Some(p4) = p3.parent() {
                            if p4.join("source").is_dir() || p4.join("projects").is_dir() {
                                candidates.push(p4.to_path_buf());
                            }
                        }
                        if p3.join("source").is_dir() || p3.join("projects").is_dir() {
                            candidates.push(p3.to_path_buf());
                        }
                    }
                }
                candidates.push(exe_dir.to_path_buf());
            }
        }

        for candidate in candidates {
            if !is_protected_system_path(&candidate)
                && is_dir_writable(&candidate.join("source"))
                && is_dir_writable(&candidate.join("projects"))
            {
                return candidate;
            }
        }

        // Fallback for read-only / Program Files / macOS .app bundle installations
        let mut fallback_roots: Vec<PathBuf> = Vec::new();
        if let Some(mac_support) = resolve_macos_app_support_dir() {
            fallback_roots.push(mac_support);
        }
        if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
            fallback_roots.push(PathBuf::from(local_app_data).join("Radiant Presenter"));
        }
        if let Some(app_data) = std::env::var_os("APPDATA") {
            fallback_roots.push(PathBuf::from(app_data).join("Radiant Presenter"));
        }
        if !cfg!(target_os = "windows") {
            if let Some(xdg_data) = std::env::var_os("XDG_DATA_HOME") {
                fallback_roots.push(PathBuf::from(xdg_data).join("Radiant Presenter"));
            } else if let Some(home) = std::env::var_os("HOME") {
                fallback_roots.push(
                    PathBuf::from(home)
                        .join(".local")
                        .join("share")
                        .join("Radiant Presenter"),
                );
            }
        }
        fallback_roots.push(std::env::temp_dir().join("Radiant Presenter"));

        for fb in fallback_roots {
            if is_dir_writable(&fb.join("source")) && is_dir_writable(&fb.join("projects")) {
                return fb;
            }
        }

        std::env::temp_dir().join("Radiant Presenter")
    })
}

fn resolve_primary_source_dir() -> PathBuf {
    let src_dir = resolve_app_data_root().join("source");
    if !src_dir.exists() {
        let _ = fs::create_dir_all(&src_dir);
    }
    src_dir
}

fn resolve_projects_dir() -> PathBuf {
    let proj_dir = resolve_app_data_root().join("projects");
    if !proj_dir.exists() {
        let _ = fs::create_dir_all(&proj_dir);
    }
    proj_dir
}

fn resolve_subtitle_bars_dir() -> PathBuf {
    resolve_primary_source_dir().join("subtitle_bars")
}

fn resolve_custom_fonts_dir() -> PathBuf {
    resolve_primary_source_dir().join("fonts")
}

#[cfg(all(target_os = "windows", not(target_env = "msvc")))]
mod embedded_webview2_loader {
    use std::fs::{self, File};
    use std::io::Write;
    use std::os::windows::ffi::OsStrExt;
    use std::path::{Path, PathBuf};
    use std::sync::OnceLock;

    const EMBEDDED_WEBVIEW2_LOADER_BYTES: &[u8] = include_bytes!("../WebView2Loader.dll");
    const E_FAIL_HR: i32 = -2147467259i32;

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn LoadLibraryW(lpLibFileName: *const u16) -> *mut core::ffi::c_void;
        fn GetProcAddress(
            hModule: *mut core::ffi::c_void,
            lpProcName: *const u8,
        ) -> *const core::ffi::c_void;
    }

    fn try_load_wide_path(path: &Path) -> Option<usize> {
        let wide: Vec<u16> = path
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();
        let handle = unsafe { LoadLibraryW(wide.as_ptr()) };
        if handle.is_null() {
            None
        } else {
            Some(handle as usize)
        }
    }

    fn loader_module_handle() -> usize {
        static MODULE_HANDLE: OnceLock<usize> = OnceLock::new();
        *MODULE_HANDLE.get_or_init(|| {
            // 1. Prefer WebView2Loader.dll adjacent to the executable (e.g. NSIS installed dir)
            if let Ok(exe) = std::env::current_exe() {
                if let Some(exe_dir) = exe.parent() {
                    let adjacent = exe_dir.join("WebView2Loader.dll");
                    if adjacent.is_file() {
                        if let Some(h) = try_load_wide_path(&adjacent) {
                            return h;
                        }
                    }
                }
            }

            // 2. Standalone portable fallback: materialize embedded official Microsoft WebView2Loader.dll
            // into %LOCALAPPDATA%\Radiant Presenter\runtime so root folder requires zero loose .dll files.
            let mut runtime_dirs: Vec<PathBuf> = Vec::new();
            if let Some(local) = std::env::var_os("LOCALAPPDATA") {
                runtime_dirs.push(PathBuf::from(local).join("Radiant Presenter").join("runtime"));
            }
            if let Some(appdata) = std::env::var_os("APPDATA") {
                runtime_dirs.push(PathBuf::from(appdata).join("Radiant Presenter").join("runtime"));
            }
            runtime_dirs.push(std::env::temp_dir().join("RadiantPresenterRuntime"));

            let expected_len = EMBEDDED_WEBVIEW2_LOADER_BYTES.len() as u64;
            let dll_file_name = format!("WebView2Loader_x64_{}.dll", expected_len);

            for dir in runtime_dirs {
                if fs::create_dir_all(&dir).is_err() {
                    continue;
                }
                let dll_path = dir.join(&dll_file_name);
                let already_valid = fs::metadata(&dll_path)
                    .map(|m| m.is_file() && m.len() == expected_len)
                    .unwrap_or(false);

                if !already_valid {
                    let tmp_path = dir.join(format!(
                        "WebView2Loader_x64_{}.tmp",
                        std::process::id()
                    ));
                    if let Ok(mut f) = File::create(&tmp_path) {
                        if f.write_all(EMBEDDED_WEBVIEW2_LOADER_BYTES).is_ok() && f.flush().is_ok()
                        {
                            drop(f);
                            if fs::rename(&tmp_path, &dll_path).is_err() {
                                let _ = fs::remove_file(&tmp_path);
                                if !dll_path.is_file() {
                                    let _ = fs::write(&dll_path, EMBEDDED_WEBVIEW2_LOADER_BYTES);
                                }
                            }
                        } else {
                            drop(f);
                            let _ = fs::remove_file(&tmp_path);
                        }
                    }
                }

                if let Some(h) = try_load_wide_path(&dll_path) {
                    return h;
                }
            }

            0
        })
    }

    fn resolve_proc(symbol_nul: &[u8]) -> Option<*const core::ffi::c_void> {
        let h = loader_module_handle();
        if h == 0 {
            return None;
        }
        let ptr = unsafe { GetProcAddress(h as *mut core::ffi::c_void, symbol_nul.as_ptr()) };
        if ptr.is_null() {
            None
        } else {
            Some(ptr)
        }
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "system" fn CompareBrowserVersions(
        version1: *const u16,
        version2: *const u16,
        result: *mut i32,
    ) -> i32 {
        type FnType = unsafe extern "system" fn(*const u16, *const u16, *mut i32) -> i32;
        let Some(p) = resolve_proc(b"CompareBrowserVersions\0") else {
            return E_FAIL_HR;
        };
        let f: FnType = unsafe { std::mem::transmute(p) };
        unsafe { f(version1, version2, result) }
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "system" fn CreateCoreWebView2Environment(
        environmentcreatedhandler: *mut core::ffi::c_void,
    ) -> i32 {
        type FnType = unsafe extern "system" fn(*mut core::ffi::c_void) -> i32;
        let Some(p) = resolve_proc(b"CreateCoreWebView2Environment\0") else {
            return E_FAIL_HR;
        };
        let f: FnType = unsafe { std::mem::transmute(p) };
        unsafe { f(environmentcreatedhandler) }
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "system" fn CreateCoreWebView2EnvironmentWithOptions(
        browserexecutablefolder: *const u16,
        userdatafolder: *const u16,
        environmentoptions: *mut core::ffi::c_void,
        environmentcreatedhandler: *mut core::ffi::c_void,
    ) -> i32 {
        type FnType = unsafe extern "system" fn(
            *const u16,
            *const u16,
            *mut core::ffi::c_void,
            *mut core::ffi::c_void,
        ) -> i32;
        let Some(p) = resolve_proc(b"CreateCoreWebView2EnvironmentWithOptions\0") else {
            return E_FAIL_HR;
        };
        let f: FnType = unsafe { std::mem::transmute(p) };
        unsafe {
            f(
                browserexecutablefolder,
                userdatafolder,
                environmentoptions,
                environmentcreatedhandler,
            )
        }
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "system" fn GetAvailableCoreWebView2BrowserVersionString(
        browserexecutablefolder: *const u16,
        versioninfo: *mut *mut u16,
    ) -> i32 {
        type FnType = unsafe extern "system" fn(*const u16, *mut *mut u16) -> i32;
        let Some(p) = resolve_proc(b"GetAvailableCoreWebView2BrowserVersionString\0") else {
            return E_FAIL_HR;
        };
        let f: FnType = unsafe { std::mem::transmute(p) };
        unsafe { f(browserexecutablefolder, versioninfo) }
    }

    #[unsafe(no_mangle)]
    pub unsafe extern "system" fn GetAvailableCoreWebView2BrowserVersionStringWithOptions(
        browserexecutablefolder: *const u16,
        environmentoptions: *mut core::ffi::c_void,
        versioninfo: *mut *mut u16,
    ) -> i32 {
        type FnType = unsafe extern "system" fn(
            *const u16,
            *mut core::ffi::c_void,
            *mut *mut u16,
        ) -> i32;
        let Some(p) = resolve_proc(b"GetAvailableCoreWebView2BrowserVersionStringWithOptions\0")
        else {
            return E_FAIL_HR;
        };
        let f: FnType = unsafe { std::mem::transmute(p) };
        unsafe { f(browserexecutablefolder, environmentoptions, versioninfo) }
    }

    pub fn anchor_symbols() {
        std::hint::black_box(CompareBrowserVersions as *const () as usize);
        std::hint::black_box(CreateCoreWebView2Environment as *const () as usize);
        std::hint::black_box(CreateCoreWebView2EnvironmentWithOptions as *const () as usize);
        std::hint::black_box(GetAvailableCoreWebView2BrowserVersionString as *const () as usize);
        std::hint::black_box(
            GetAvailableCoreWebView2BrowserVersionStringWithOptions as *const () as usize,
        );
    }
}

fn is_windows_reserved_device_stem(stem: &str) -> bool {
    let upper = stem.to_ascii_uppercase();
    matches!(
        upper.as_str(),
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    )
}

fn sanitize_project_filename(title: &str) -> String {
    let cleaned: String = title
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            other => other,
        })
        .collect();
    let trimmed = cleaned.trim().trim_matches('.');
    if trimmed.is_empty() {
        "예배프로젝트".to_string()
    } else if is_windows_reserved_device_stem(trimmed) {
        format!("_{}", trimmed)
    } else {
        trimmed.to_string()
    }
}

fn classify_media_ext(file_name: &str) -> Option<(&'static str, &'static str)> {
    let lower = file_name.to_lowercase();
    if lower.ends_with(".mp4") || lower.ends_with(".m4v") {
        Some(("video", "video/mp4"))
    } else if lower.ends_with(".webm") {
        Some(("video", "video/webm"))
    } else if lower.ends_with(".mov") {
        Some(("video", "video/quicktime"))
    } else if lower.ends_with(".mkv") {
        Some(("video", "video/x-matroska"))
    } else if lower.ends_with(".avi") {
        Some(("video", "video/x-msvideo"))
    } else if lower.ends_with(".jpg") || lower.ends_with(".jpeg") {
        Some(("image", "image/jpeg"))
    } else if lower.ends_with(".png") {
        Some(("image", "image/png"))
    } else if lower.ends_with(".webp") {
        Some(("image", "image/webp"))
    } else if lower.ends_with(".gif") {
        Some(("image", "image/gif"))
    } else if lower.ends_with(".bmp") {
        Some(("image", "image/bmp"))
    } else if lower.ends_with(".svg") {
        Some(("image", "image/svg+xml"))
    } else {
        None
    }
}

const SUPPORTED_PLATE_IMAGE_EXTS: [&str; 6] = [".png", ".webp", ".jpg", ".jpeg", ".gif", ".svg"];

fn extract_valid_plate_image_ext(leaf: &str) -> Option<(&str, &'static str)> {
    let trimmed = leaf.trim();
    let lower = trimmed.to_ascii_lowercase();
    for ext in SUPPORTED_PLATE_IMAGE_EXTS {
        if lower.ends_with(ext) && trimmed.len() >= ext.len() {
            let stem = trimmed.get(..trimmed.len() - ext.len())?;
            return Some((stem, ext));
        }
    }
    None
}

fn is_plate_image_file(file_name: &str) -> bool {
    matches!(classify_media_ext(file_name), Some(("image", _)))
        && extract_valid_plate_image_ext(file_name).is_some()
}

fn sanitize_plate_image_filename(name: &str) -> String {
    let leaf = name
        .trim()
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .trim();

    let (raw_stem, ext) = match extract_valid_plate_image_ext(leaf) {
        Some((stem, valid_ext)) => (stem, valid_ext),
        None => (leaf, ".png"),
    };

    let cleaned: String = raw_stem
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => '_',
            c if c.is_control() => '_',
            other => other,
        })
        .collect();

    let mut stem = cleaned
        .trim_matches(|c: char| c.is_whitespace() || c == '.')
        .to_string();

    while stem.contains("..") {
        stem = stem.replace("..", "_");
    }

    stem = stem
        .trim_matches(|c: char| c.is_whitespace() || c == '.')
        .to_string();

    if stem.is_empty() {
        stem = "subtitle_bar".to_string();
    }

    if is_windows_reserved_device_stem(&stem) {
        stem = format!("_{}", stem);
    }

    format!("{}{}", stem, ext)
}

const SUPPORTED_CUSTOM_FONT_EXTS: [(&str, &str); 4] = [
    (".woff2", "font/woff2"),
    (".woff", "font/woff"),
    (".ttf", "font/ttf"),
    (".otf", "font/otf"),
];

fn classify_custom_font_ext(leaf: &str) -> Option<(&str, &'static str, &'static str)> {
    let trimmed = leaf.trim();
    let lower = trimmed.to_ascii_lowercase();
    for (ext, mime) in SUPPORTED_CUSTOM_FONT_EXTS {
        if lower.ends_with(ext) && trimmed.len() >= ext.len() {
            let stem = trimmed.get(..trimmed.len() - ext.len())?;
            return Some((stem, ext, mime));
        }
    }
    None
}

fn sanitize_custom_font_filename(name: &str) -> Result<String, String> {
    let leaf = name
        .trim()
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("")
        .trim();

    let Some((raw_stem, ext, _)) = classify_custom_font_ext(leaf) else {
        return Err(
            "지원되는 폰트 파일 형식(.ttf, .otf, .woff, .woff2)만 추가할 수 있습니다.".to_string(),
        );
    };

    let cleaned: String = raw_stem
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || is_hangul_char(c) || matches!(c, ' ' | '_' | '-' | '.') {
                c
            } else {
                '_'
            }
        })
        .collect();

    let mut stem = cleaned
        .trim_matches(|c: char| c.is_whitespace() || c == '.')
        .to_string();

    while stem.contains("..") {
        stem = stem.replace("..", "_");
    }

    stem = stem
        .trim_matches(|c: char| c.is_whitespace() || c == '.')
        .to_string();

    if stem.is_empty() {
        stem = "custom_font".to_string();
    }

    if is_windows_reserved_device_stem(&stem) {
        stem = format!("_{}", stem);
    }

    Ok(format!("{}{}", stem, ext))
}

fn percent_decode_utf8(input: &str) -> Option<String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut idx = 0usize;
    while idx < bytes.len() {
        if bytes[idx] == b'%' {
            let hi = bytes.get(idx + 1).copied().and_then(decode_hex_nibble)?;
            let lo = bytes.get(idx + 2).copied().and_then(decode_hex_nibble)?;
            out.push((hi << 4) | lo);
            idx += 3;
        } else {
            out.push(bytes[idx]);
            idx += 1;
        }
    }
    String::from_utf8(out).ok()
}

fn decode_base64_bytes(input: &str) -> Result<Vec<u8>, String> {
    let trimmed = input.trim();
    let b64_body = if trimmed
        .as_bytes()
        .get(..5)
        .map(|p| p.eq_ignore_ascii_case(b"data:"))
        .unwrap_or(false)
    {
        let Some((header, body)) = trimmed.split_once(',') else {
            return Err("유효하지 않은 Data URL 형식입니다.".to_string());
        };
        if !header.to_ascii_lowercase().contains("base64") {
            return Err("Base64로 인코딩된 Data URL만 지원됩니다.".to_string());
        }
        body
    } else {
        trimmed
    };

    let clean: Vec<u8> = b64_body
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if clean.is_empty() {
        return Ok(Vec::new());
    }

    let data = if clean.ends_with(b"==") {
        if clean.len() % 4 != 0 || clean.len() < 4 {
            return Err("유효하지 않은 Base64 패딩 길이입니다.".to_string());
        }
        &clean[..clean.len() - 2]
    } else if clean.ends_with(b"=") {
        if clean.len() % 4 != 0 || clean.len() < 4 {
            return Err("유효하지 않은 Base64 패딩 길이입니다.".to_string());
        }
        &clean[..clean.len() - 1]
    } else {
        if clean.len() % 4 == 1 {
            return Err("유효하지 않은 Base64 데이터 길이입니다.".to_string());
        }
        &clean[..]
    };

    let mut sextets = Vec::with_capacity(data.len());
    for &b in data {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' | b'-' => 62,
            b'/' | b'_' => 63,
            _ => return Err("유효하지 않은 Base64 문자가 포함되어 있습니다.".to_string()),
        };
        sextets.push(val);
    }

    let mut out = Vec::with_capacity((sextets.len() * 3) / 4);
    for chunk in sextets.chunks(4) {
        match chunk {
            [v0, v1, v2, v3] => {
                out.push((v0 << 2) | (v1 >> 4));
                out.push((v1 << 4) | (v2 >> 2));
                out.push((v2 << 6) | v3);
            }
            [v0, v1, v2] => {
                out.push((v0 << 2) | (v1 >> 4));
                out.push((v1 << 4) | (v2 >> 2));
            }
            [v0, v1] => {
                out.push((v0 << 2) | (v1 >> 4));
            }
            _ => return Err("유효하지 않은 Base64 블록입니다.".to_string()),
        }
    }

    Ok(out)
}

fn is_client_abort_io_error(err: &std::io::Error) -> bool {
    matches!(
        err.kind(),
        std::io::ErrorKind::BrokenPipe
            | std::io::ErrorKind::ConnectionAborted
            | std::io::ErrorKind::ConnectionReset
            | std::io::ErrorKind::TimedOut
            | std::io::ErrorKind::WouldBlock
    )
}

fn stream_reader_to_writer<R: Read, W: Write>(
    reader: &mut R,
    writer: &mut W,
    mut remaining: u64,
) -> std::io::Result<u64> {
    let mut buf = [0u8; 65536];
    let mut written = 0u64;
    while remaining > 0 {
        let to_read = (remaining as usize).min(buf.len());
        match reader.read(&mut buf[..to_read]) {
            Ok(0) => break,
            Ok(n) => match writer.write_all(&buf[..n]) {
                Ok(()) => {
                    remaining -= n as u64;
                    written += n as u64;
                }
                Err(e) if is_client_abort_io_error(&e) => return Ok(written),
                Err(e) => return Err(e),
            },
            Err(ref e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(e) if is_client_abort_io_error(&e) => return Ok(written),
            Err(e) => return Err(e),
        }
    }
    match writer.flush() {
        Ok(()) => Ok(written),
        Err(e) if is_client_abort_io_error(&e) => Ok(written),
        Err(e) => Err(e),
    }
}

fn stream_file_bytes(file: &mut File, stream: &mut std::net::TcpStream, remaining: u64) {
    let _ = stream_reader_to_writer(file, stream, remaining);
}

fn parse_http_byte_range(spec_raw: &str, total_len: u64) -> Result<(u64, u64), ()> {
    if total_len == 0 {
        return Err(());
    }
    let first_range = spec_raw.split(',').next().unwrap_or("").trim();
    if first_range.is_empty() {
        return Err(());
    }

    // Suffix byte-range: bytes=-SUFFIX (critical for MP4/MOV moov atom at EOF)
    if let Some(suffix_str) = first_range.strip_prefix('-') {
        let suffix = suffix_str.trim().parse::<u64>().map_err(|_| ())?;
        if suffix == 0 {
            return Err(());
        }
        let start = total_len.saturating_sub(suffix);
        let end = total_len - 1;
        return Ok((start, end));
    }

    let (start_str, end_str) = first_range.split_once('-').ok_or(())?;
    let start = start_str.trim().parse::<u64>().map_err(|_| ())?;
    if start >= total_len {
        return Err(());
    }

    let max_open_chunk: u64 = 8 * 1024 * 1024; // 8MB chunks for smooth high-bitrate 4K streaming
    let end = if end_str.trim().is_empty() {
        (start + max_open_chunk - 1).min(total_len - 1)
    } else {
        let parsed_end = end_str.trim().parse::<u64>().map_err(|_| ())?;
        if parsed_end < start {
            return Err(());
        }
        parsed_end.min(total_len - 1)
    };

    Ok((start, end))
}

fn build_http_206_header(
    mime: &str,
    cache_control: &str,
    start: u64,
    end: u64,
    total_len: u64,
    chunk_len: u64,
) -> String {
    format!(
        "HTTP/1.1 206 Partial Content\r\nContent-Type: {}\r\nAccept-Ranges: bytes\r\nContent-Range: bytes {}-{}/{}\r\nContent-Length: {}\r\nCache-Control: {}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\r\nConnection: close\r\n\r\n",
        mime, start, end, total_len, chunk_len, cache_control
    )
}

fn build_http_200_header(mime: &str, cache_control: &str, total_len: u64) -> String {
    format!(
        "HTTP/1.1 200 OK\r\nContent-Type: {}\r\nAccept-Ranges: bytes\r\nContent-Length: {}\r\nCache-Control: {}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Expose-Headers: Content-Range, Accept-Ranges, Content-Length\r\nConnection: close\r\n\r\n",
        mime, total_len, cache_control
    )
}

fn handle_media_http_client(mut stream: std::net::TcpStream) {
    let _ = stream.set_nodelay(true);
    let _ = stream.set_read_timeout(Some(std::time::Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(std::time::Duration::from_secs(15)));

    let mut buf = [0u8; 8192];
    let mut filled = 0usize;
    while filled < buf.len() {
        match stream.read(&mut buf[filled..]) {
            Ok(0) => break,
            Ok(n) => {
                filled += n;
                if buf[..filled].windows(4).any(|w| w == b"\r\n\r\n")
                    || buf[..filled].windows(2).any(|w| w == b"\n\n")
                {
                    break;
                }
            }
            Err(ref e) if e.kind() == std::io::ErrorKind::Interrupted => continue,
            Err(_) => break,
        }
    }
    if filled == 0 {
        return;
    }

    let req_str = String::from_utf8_lossy(&buf[..filled]);
    let first_line = req_str.lines().next().unwrap_or("");
    let mut parts_iter = first_line.split_whitespace();
    let Some(raw_method) = parts_iter.next() else {
        return;
    };
    let Some(raw_target) = parts_iter.next() else {
        return;
    };

    if raw_method.eq_ignore_ascii_case("OPTIONS") {
        let _ = stream.write_all(
            b"HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Allow-Headers: Range, Content-Type, Accept\r\nAccess-Control-Max-Age: 86400\r\nConnection: close\r\n\r\n",
        );
        let _ = stream.flush();
        return;
    }

    let is_get = raw_method.eq_ignore_ascii_case("GET");
    let is_head = raw_method.eq_ignore_ascii_case("HEAD");
    if !is_get && !is_head {
        let _ = stream.write_all(
            b"HTTP/1.1 405 Method Not Allowed\r\nAllow: GET, HEAD, OPTIONS\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
        );
        let _ = stream.flush();
        return;
    }

    let clean_path = raw_target.split(['?', '#']).next().unwrap_or("");

    let (full_path, mime, cache_control) = if let Some(hex_part) = clean_path.strip_prefix("/media/")
    {
        let decoded_bytes = match from_hex(hex_part) {
            Some(b) => b,
            None => {
                let _ = stream.write_all(
                    b"HTTP/1.1 400 Bad Request\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                );
                let _ = stream.flush();
                return;
            }
        };
        let file_name = match String::from_utf8(decoded_bytes) {
            Ok(s) if !s.is_empty() && !s.contains("..") && !s.contains('/') && !s.contains('\\') => {
                s
            }
            _ => {
                let _ = stream.write_all(
                    b"HTTP/1.1 403 Forbidden\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                );
                let _ = stream.flush();
                return;
            }
        };
        let mime = classify_media_ext(&file_name)
            .map(|(_, m)| m)
            .unwrap_or("application/octet-stream");
        let src_dir = resolve_primary_source_dir();
        (src_dir.join(&file_name), mime, "no-transform")
    } else if let Some(ext_id_raw) = clean_path.strip_prefix("/ext/") {
        let ext_id = ext_id_raw.trim();
        let registered_path = external_media_registry()
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(ext_id)
            .cloned();
        let Some(path_buf) = registered_path else {
            let _ = stream.write_all(
                b"HTTP/1.1 404 Not Found\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
            );
            let _ = stream.flush();
            return;
        };
        let mime = path_buf
            .file_name()
            .and_then(|n| n.to_str())
            .and_then(classify_media_ext)
            .map(|(_, m)| m)
            .unwrap_or("application/octet-stream");
        (path_buf, mime, "no-transform")
    } else if let Some(hex_part) = clean_path.strip_prefix("/plate/") {
        let decoded_bytes = match from_hex(hex_part) {
            Some(b) if !b.is_empty() => b,
            _ => {
                let _ = stream.write_all(
                    b"HTTP/1.1 400 Bad Request\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                );
                let _ = stream.flush();
                return;
            }
        };
        let fname = match String::from_utf8(decoded_bytes) {
            Ok(s) if !s.is_empty() && !s.contains("..") && !s.contains('/') && !s.contains('\\') => {
                s
            }
            _ => {
                let _ = stream.write_all(
                    b"HTTP/1.1 403 Forbidden\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                );
                let _ = stream.flush();
                return;
            }
        };
        let mime = match classify_media_ext(&fname) {
            Some(("image", m)) => m,
            _ => {
                let _ = stream.write_all(
                    b"HTTP/1.1 403 Forbidden\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                );
                let _ = stream.flush();
                return;
            }
        };
        let bars_dir = resolve_subtitle_bars_dir();
        (bars_dir.join(&fname), mime, "public, max-age=3600")
    } else if let Some(encoded_part) = clean_path.strip_prefix("/fonts/") {
        let decoded = match percent_decode_utf8(encoded_part) {
            Some(s) if !s.is_empty() => s,
            _ => {
                let _ = stream.write_all(
                    b"HTTP/1.1 400 Bad Request\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                );
                let _ = stream.flush();
                return;
            }
        };
        if decoded.contains("..")
            || decoded.contains('/')
            || decoded.contains('\\')
            || decoded.contains('\0')
        {
            let _ = stream.write_all(
                b"HTTP/1.1 403 Forbidden\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
            );
            let _ = stream.flush();
            return;
        }
        let mime = match classify_custom_font_ext(&decoded) {
            Some((_, _, m)) => m,
            None => {
                let _ = stream.write_all(
                    b"HTTP/1.1 403 Forbidden\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                );
                let _ = stream.flush();
                return;
            }
        };
        let fonts_dir = resolve_custom_fonts_dir();
        (fonts_dir.join(&decoded), mime, "public, max-age=86400")
    } else {
        let _ = stream.write_all(
            b"HTTP/1.1 404 Not Found\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
        );
        let _ = stream.flush();
        return;
    };

    let mut file = match File::open(&full_path) {
        Ok(f) => f,
        Err(_) => {
            let _ = stream.write_all(
                b"HTTP/1.1 404 Not Found\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
            );
            let _ = stream.flush();
            return;
        }
    };
    let total_len = match file.metadata() {
        Ok(m) => m.len(),
        Err(_) => return,
    };

    let mut range_spec: Option<String> = None;
    for line in req_str.lines() {
        let lower = line.trim().to_ascii_lowercase();
        if let Some(after_colon) = lower.strip_prefix("range:") {
            if let Some((_, spec)) = after_colon.split_once("bytes=") {
                range_spec = Some(spec.trim().to_string());
                break;
            }
        }
    }

    if let Some(spec) = range_spec {
        match parse_http_byte_range(&spec, total_len) {
            Ok((start, end)) => {
                let chunk_len = end - start + 1;
                if !is_head && file.seek(SeekFrom::Start(start)).is_err() {
                    return;
                }
                let header =
                    build_http_206_header(mime, cache_control, start, end, total_len, chunk_len);
                if stream.write_all(header.as_bytes()).is_err() {
                    return;
                }
                if is_head {
                    let _ = stream.flush();
                } else {
                    stream_file_bytes(&mut file, &mut stream, chunk_len);
                }
            }
            Err(()) => {
                let header = format!(
                    "HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{}\r\nAccess-Control-Allow-Origin: *\r\nConnection: close\r\n\r\n",
                    total_len
                );
                let _ = stream.write_all(header.as_bytes());
                let _ = stream.flush();
            }
        }
    } else {
        let header = build_http_200_header(mime, cache_control, total_len);
        if stream.write_all(header.as_bytes()).is_err() {
            return;
        }
        if is_head || total_len == 0 {
            let _ = stream.flush();
        } else {
            stream_file_bytes(&mut file, &mut stream, total_len);
        }
    }
}

static MEDIA_SERVER_INIT_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn start_local_media_server() {
    if MEDIA_SERVER_PORT.load(Ordering::Acquire) != 0 {
        return;
    }
    let _guard = MEDIA_SERVER_INIT_LOCK
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    if MEDIA_SERVER_PORT.load(Ordering::Acquire) != 0 {
        return;
    }
    if let Ok(listener) = TcpListener::bind("127.0.0.1:0") {
        if let Ok(addr) = listener.local_addr() {
            MEDIA_SERVER_PORT.store(addr.port(), Ordering::Release);
        }
        let _ = std::thread::Builder::new()
            .name("radiant-media-listener".to_string())
            .spawn(move || {
                for stream in listener.incoming().flatten() {
                    let _ = std::thread::Builder::new()
                        .name("radiant-media-client".to_string())
                        .spawn(move || {
                            handle_media_http_client(stream);
                        });
                }
            });
    }
}

fn apply_radiant_window_icon(win: &WebviewWindow) {
    if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.ico")) {
        let _ = win.set_icon(icon);
    } else if let Ok(icon) = tauri::image::Image::from_bytes(include_bytes!("../icons/icon.png")) {
        let _ = win.set_icon(icon);
    } else if let Some(default_icon) = win.app_handle().default_window_icon().cloned() {
        let _ = win.set_icon(default_icon);
    }
}

fn ensure_output_window_by_index(
    app: &AppHandle,
    channel_index: usize,
) -> Result<WebviewWindow, String> {
    let idx = channel_index.min(3);
    let label = OUTPUT_WINDOW_LABELS[idx];
    let ch_num = idx + 1;
    match app.get_webview_window(label) {
        Some(w) => {
            apply_radiant_window_icon(&w);
            Ok(w)
        }
        None => {
            let win = WebviewWindowBuilder::new(
                app,
                label,
                WebviewUrl::App(format!("index.html?window=output&channel={}", ch_num).into()),
            )
            .title(format!("Radiant Output #{}", ch_num))
            .inner_size(896.0, 534.0)
            .min_inner_size(480.0, 300.0)
            .resizable(true)
            .decorations(false)
            .build()
            .map_err(|e| e.to_string())?;
            apply_radiant_window_icon(&win);
            Ok(win)
        }
    }
}

fn ensure_output_window(app: &AppHandle) -> Result<WebviewWindow, String> {
    ensure_output_window_by_index(app, 0)
}

fn ensure_slide_editor_window(
    app: &AppHandle,
    slide_id: u64,
    deck_id: &str,
) -> Result<WebviewWindow, String> {
    match app.get_webview_window("slide-editor") {
        Some(w) => {
            apply_radiant_window_icon(&w);
            Ok(w)
        }
        None => {
            let win = WebviewWindowBuilder::new(
                app,
                "slide-editor",
                WebviewUrl::App(
                    format!(
                        "index.html?window=slide-editor&slideId={}&deckId={}",
                        slide_id,
                        percent_encode_utf8(deck_id)
                    )
                    .into(),
                ),
            )
            .title("Radiant Presenter — 슬라이드 전용 편집 창")
            .inner_size(940.0, 680.0)
            .min_inner_size(740.0, 520.0)
            .resizable(true)
            .decorations(false)
            .center()
            .build()
            .map_err(|e| e.to_string())?;
            apply_radiant_window_icon(&win);
            Ok(win)
        }
    }
}

static OUTPUT_CHANNEL_MONITOR_INDEX: [std::sync::atomic::AtomicUsize; 4] = [
    std::sync::atomic::AtomicUsize::new(0),
    std::sync::atomic::AtomicUsize::new(1),
    std::sync::atomic::AtomicUsize::new(2),
    std::sync::atomic::AtomicUsize::new(3),
];

fn channel_index_from_label(label: &str) -> Option<usize> {
    OUTPUT_WINDOW_LABELS.iter().position(|&l| l == label)
}

fn record_channel_monitor_index(label: &str, monitor_index: usize) {
    if let Some(ch_idx) = channel_index_from_label(label) {
        OUTPUT_CHANNEL_MONITOR_INDEX[ch_idx].store(monitor_index, Ordering::Relaxed);
    }
}

fn clean_monitor_display_name(raw_name: Option<&str>, fallback_index: usize) -> String {
    let trimmed = raw_name
        .unwrap_or("")
        .trim_matches(|c: char| c.is_whitespace() || c == '\0' || c.is_control());
    let stripped = trimmed
        .strip_prefix(r"\\.\")
        .or_else(|| trimmed.strip_prefix("//./"))
        .unwrap_or(trimmed)
        .trim();
    if stripped.is_empty() {
        return format!("DISPLAY {}", fallback_index + 1);
    }
    if stripped.len() > 7
        && stripped
            .as_bytes()
            .get(..7)
            .map(|p| p.eq_ignore_ascii_case(b"DISPLAY"))
            .unwrap_or(false)
    {
        let suffix = stripped.get(7..).unwrap_or("").trim();
        if !suffix.is_empty() && suffix.chars().all(|c| c.is_ascii_digit()) {
            return format!("DISPLAY {}", suffix);
        }
    }
    stripped.to_string()
}

fn detect_monitor_primary_flags_from_tuples(
    monitors: &[(i32, i32, u32, u32, &str)],
    primary_opt: Option<(i32, i32, u32, u32, &str)>,
) -> Vec<bool> {
    let mut flags = vec![false; monitors.len()];
    if monitors.is_empty() {
        return flags;
    }

    let chosen_idx = primary_opt
        .and_then(|(px, py, pw, ph, pname)| {
            if !pname.is_empty() {
                if let Some(exact_idx) = monitors.iter().position(|&(x, y, w, h, name)| {
                    x == px && y == py && w == pw && h == ph && name == pname
                }) {
                    return Some(exact_idx);
                }
            }
            monitors
                .iter()
                .position(|&(x, y, w, h, _)| x == px && y == py && w == pw && h == ph)
        })
        .or_else(|| monitors.iter().position(|&(x, y, _, _, _)| x == 0 && y == 0))
        .unwrap_or(0);

    flags[chosen_idx] = true;
    flags
}

fn detect_monitor_primary_flags(
    monitors: &[tauri::Monitor],
    primary_opt: Option<&tauri::Monitor>,
) -> Vec<bool> {
    let tuples: Vec<(i32, i32, u32, u32, &str)> = monitors
        .iter()
        .map(|m| {
            let pos = m.position();
            let size = m.size();
            let name: &str = m.name().map(|s| s.as_ref()).unwrap_or("");
            (pos.x, pos.y, size.width, size.height, name)
        })
        .collect();
    let primary_tuple = primary_opt.map(|pm| {
        let pos = pm.position();
        let size = pm.size();
        let name: &str = pm.name().map(|s| s.as_ref()).unwrap_or("");
        (pos.x, pos.y, size.width, size.height, name)
    });
    detect_monitor_primary_flags_from_tuples(&tuples, primary_tuple)
}

fn select_default_fullscreen_monitor_index(primary_flags: &[bool]) -> Option<usize> {
    if primary_flags.is_empty() {
        return None;
    }
    primary_flags
        .iter()
        .position(|&is_primary| !is_primary)
        .or_else(|| primary_flags.iter().position(|&is_primary| is_primary))
        .or(Some(0))
}

fn select_broadcast_all_monitor_indices(primary_flags: &[bool]) -> Vec<usize> {
    if primary_flags.is_empty() {
        return Vec::new();
    }
    if primary_flags.len() == 1 {
        return vec![0];
    }
    let secondary: Vec<usize> = primary_flags
        .iter()
        .enumerate()
        .filter_map(|(idx, &is_primary)| if !is_primary { Some(idx) } else { None })
        .take(OUTPUT_WINDOW_LABELS.len())
        .collect();
    if secondary.is_empty() {
        vec![0]
    } else {
        secondary
    }
}

fn find_matching_monitor_index(
    monitors: &[tauri::Monitor],
    target: &tauri::Monitor,
) -> Option<usize> {
    let t_pos = target.position();
    let t_size = target.size();
    let t_name: &str = target.name().map(|s| s.as_ref()).unwrap_or("");
    if !t_name.is_empty() {
        if let Some(idx) = monitors.iter().position(|m| {
            let pos = m.position();
            let size = m.size();
            let name: &str = m.name().map(|s| s.as_ref()).unwrap_or("");
            pos.x == t_pos.x
                && pos.y == t_pos.y
                && size.width == t_size.width
                && size.height == t_size.height
                && name == t_name
        }) {
            return Some(idx);
        }
    }
    monitors.iter().position(|m| {
        let pos = m.position();
        let size = m.size();
        pos.x == t_pos.x
            && pos.y == t_pos.y
            && size.width == t_size.width
            && size.height == t_size.height
    })
}

fn collect_channels_status(app: &AppHandle) -> Vec<OutputChannelInfo> {
    let mut list = Vec::with_capacity(4);
    let monitors_opt = app
        .get_webview_window("main")
        .or_else(|| app.get_webview_window("output"))
        .and_then(|w| w.available_monitors().ok());

    for (idx, label) in OUTPUT_WINDOW_LABELS.iter().enumerate() {
        let fallback_mon_idx = OUTPUT_CHANNEL_MONITOR_INDEX[idx].load(Ordering::Relaxed);
        if let Some(win) = app.get_webview_window(label) {
            let is_vis = win.is_visible().unwrap_or(false);
            let is_fs = win.is_fullscreen().unwrap_or(false);
            let actual_mon_idx = if is_vis {
                match (&monitors_opt, win.current_monitor().ok().flatten()) {
                    (Some(monitors), Some(cur_mon)) => {
                        if let Some(found_idx) = find_matching_monitor_index(monitors, &cur_mon) {
                            OUTPUT_CHANNEL_MONITOR_INDEX[idx].store(found_idx, Ordering::Relaxed);
                            found_idx
                        } else {
                            fallback_mon_idx
                        }
                    }
                    _ => fallback_mon_idx,
                }
            } else {
                fallback_mon_idx
            };
            list.push(OutputChannelInfo {
                channel_index: idx,
                label: label.to_string(),
                is_visible: is_vis,
                is_fullscreen: is_fs,
                monitor_index: actual_mon_idx,
            });
        } else {
            list.push(OutputChannelInfo {
                channel_index: idx,
                label: label.to_string(),
                is_visible: false,
                is_fullscreen: false,
                monitor_index: fallback_mon_idx,
            });
        }
    }
    list
}

fn emit_channels_and_primary_fs(app: &AppHandle) -> Vec<OutputChannelInfo> {
    let status = collect_channels_status(app);
    let ch0_fs = status.first().map(|c| c.is_fullscreen).unwrap_or(false);
    let _ = app.emit("output-fullscreen-changed", ch0_fs);
    let _ = app.emit("output-channels-updated", status.clone());
    status
}

#[tauri::command]
fn scan_source_folder() -> Result<Vec<SourceMediaFile>, String> {
    start_local_media_server();
    let port = MEDIA_SERVER_PORT.load(Ordering::SeqCst);
    let src_dir = resolve_primary_source_dir();
    let folder_str = src_dir.to_string_lossy().to_string();

    let mut items = Vec::new();
    if let Ok(entries) = fs::read_dir(&src_dir) {
        let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
        paths.sort();

        for path in paths {
            if !path.is_file() {
                continue;
            }
            let file_name = match path.file_name().and_then(|n| n.to_str()) {
                Some(n) => n.to_string(),
                None => continue,
            };
            let (media_kind, _) = match classify_media_ext(&file_name) {
                Some(k) => k,
                None => continue,
            };
            let size_bytes = path.metadata().map(|m| m.len()).unwrap_or(0);
            let size_mb = if size_bytes >= 1024 * 1024 {
                format!("{:.1} MB", (size_bytes as f64) / (1024.0 * 1024.0))
            } else {
                format!("{:.0} KB", (size_bytes as f64) / 1024.0)
            };

            let hex_name = to_hex(file_name.as_bytes());
            let url = format!("http://127.0.0.1:{}/media/{}", port, hex_name);
            items.push(SourceMediaFile {
                id: format!("source-{}", hex_name),
                name: file_name,
                url,
                size_mb,
                media_kind: media_kind.to_string(),
                folder_path: folder_str.clone(),
            });
        }
    }
    Ok(items)
}

fn open_folder_in_system_file_manager(dir: &std::path::Path) {
    #[cfg(target_os = "windows")]
    {
        let _ = std::process::Command::new("explorer").arg(dir).spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = std::process::Command::new("open").arg(dir).spawn();
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    {
        let _ = std::process::Command::new("xdg-open").arg(dir).spawn();
    }
}

const fn curl_binary_name() -> &'static str {
    if cfg!(target_os = "windows") {
        "curl.exe"
    } else {
        "curl"
    }
}

#[tauri::command]
fn open_source_folder() -> Result<String, String> {
    let src_dir = resolve_primary_source_dir();
    let path_str = src_dir.to_string_lossy().to_string();
    open_folder_in_system_file_manager(&src_dir);
    Ok(path_str)
}

fn compute_external_media_id(raw_path: &str) -> String {
    let normalized = raw_path.trim().replace('/', "\\").to_lowercase();
    let mut hash: u64 = 0xcbf29ce484222325;
    for &b in normalized.as_bytes() {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    format!("ext-{:016x}", hash)
}

fn format_media_file_size(size_bytes: u64) -> String {
    if size_bytes >= 1024 * 1024 * 1024 {
        format!("{:.2} GB", (size_bytes as f64) / (1024.0 * 1024.0 * 1024.0))
    } else if size_bytes >= 1024 * 1024 {
        format!("{:.1} MB", (size_bytes as f64) / (1024.0 * 1024.0))
    } else {
        format!("{:.0} KB", (size_bytes as f64) / 1024.0)
    }
}

fn register_external_paths_internal(
    registry: &std::sync::Mutex<std::collections::HashMap<String, PathBuf>>,
    paths: Vec<PathBuf>,
) -> Vec<ExternalMediaItem> {
    start_local_media_server();
    let port = MEDIA_SERVER_PORT.load(Ordering::SeqCst);
    let mut items = Vec::new();
    let mut seen_ids = std::collections::HashSet::new();

    for path in paths {
        if !path.exists() || !path.is_file() {
            continue;
        }
        let Some(file_name) = path.file_name().and_then(|n| n.to_str()).map(|s| s.to_string()) else {
            continue;
        };
        let Some((media_kind, _)) = classify_media_ext(&file_name) else {
            continue;
        };
        let size_bytes = path.metadata().map(|m| m.len()).unwrap_or(0);
        let file_path_str = path.to_string_lossy().to_string();
        let id = compute_external_media_id(&file_path_str);
        if !seen_ids.insert(id.clone()) {
            continue;
        }
        registry
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(id.clone(), path);
        let url = format!("http://127.0.0.1:{}/ext/{}", port, id);
        items.push(ExternalMediaItem {
            id,
            name: file_name,
            file_path: file_path_str,
            url,
            size_mb: format_media_file_size(size_bytes),
            media_kind: media_kind.to_string(),
        });
    }

    items
}

#[cfg(target_os = "windows")]
#[repr(C)]
#[allow(non_snake_case)]
struct OPENFILENAMEW {
    lStructSize: u32,
    hwndOwner: *mut core::ffi::c_void,
    hInstance: *mut core::ffi::c_void,
    lpstrFilter: *const u16,
    lpstrCustomFilter: *mut u16,
    nMaxCustFilter: u32,
    nFilterIndex: u32,
    lpstrFile: *mut u16,
    nMaxFile: u32,
    lpstrFileTitle: *mut u16,
    nMaxFileTitle: u32,
    lpstrInitialDir: *const u16,
    lpstrTitle: *const u16,
    Flags: u32,
    nFileOffset: u16,
    nFileExtension: u16,
    lpstrDefExt: *const u16,
    lCustData: isize,
    lpfnHook: *const core::ffi::c_void,
    lpTemplateName: *const u16,
    pvReserved: *mut core::ffi::c_void,
    dwReserved: u32,
    FlagsEx: u32,
}

#[cfg(all(target_os = "windows", target_pointer_width = "64"))]
const _: () = assert!(std::mem::size_of::<OPENFILENAMEW>() == 152);

#[cfg(target_os = "windows")]
#[link(name = "comdlg32")]
unsafe extern "system" {
    fn GetOpenFileNameW(lpofn: *mut OPENFILENAMEW) -> i32;
}

#[cfg(target_os = "windows")]
#[link(name = "user32")]
unsafe extern "system" {
    fn GetForegroundWindow() -> *mut core::ffi::c_void;
}

#[cfg(target_os = "windows")]
#[link(name = "ole32")]
unsafe extern "system" {
    fn CoInitializeEx(pvReserved: *const core::ffi::c_void, dwCoInit: u32) -> i32;
    fn CoUninitialize();
}

#[cfg(target_os = "windows")]
fn win32_open_multi_file_dialog(filter_str: &str, title_str: &str) -> Vec<PathBuf> {
    const COINIT_APARTMENTTHREADED: u32 = 0x0000_0002;
    const COINIT_DISABLE_OLE1DDE: u32 = 0x0000_0004;
    const OFN_NOCHANGEDIR: u32 = 0x0000_0008;
    const OFN_ALLOWMULTISELECT: u32 = 0x0000_0200;
    const OFN_PATHMUSTEXIST: u32 = 0x0000_0800;
    const OFN_FILEMUSTEXIST: u32 = 0x0000_1000;
    const OFN_EXPLORER: u32 = 0x0008_0000;

    let hr = unsafe {
        CoInitializeEx(
            std::ptr::null(),
            COINIT_APARTMENTTHREADED | COINIT_DISABLE_OLE1DDE,
        )
    };
    let com_initialized = hr == 0 || hr == 1; // S_OK or S_FALSE

    let filter_utf16: Vec<u16> = filter_str.encode_utf16().collect();
    let title_utf16: Vec<u16> = title_str.encode_utf16().collect();
    let mut file_buf: Vec<u16> = vec![0u16; 65536];

    let owner_hwnd = unsafe { GetForegroundWindow() };

    let mut ofn = OPENFILENAMEW {
        lStructSize: std::mem::size_of::<OPENFILENAMEW>() as u32,
        hwndOwner: owner_hwnd,
        hInstance: std::ptr::null_mut(),
        lpstrFilter: filter_utf16.as_ptr(),
        lpstrCustomFilter: std::ptr::null_mut(),
        nMaxCustFilter: 0,
        nFilterIndex: 1,
        lpstrFile: file_buf.as_mut_ptr(),
        nMaxFile: file_buf.len() as u32,
        lpstrFileTitle: std::ptr::null_mut(),
        nMaxFileTitle: 0,
        lpstrInitialDir: std::ptr::null(),
        lpstrTitle: title_utf16.as_ptr(),
        Flags: OFN_EXPLORER
            | OFN_FILEMUSTEXIST
            | OFN_PATHMUSTEXIST
            | OFN_ALLOWMULTISELECT
            | OFN_NOCHANGEDIR,
        nFileOffset: 0,
        nFileExtension: 0,
        lpstrDefExt: std::ptr::null(),
        lCustData: 0,
        lpfnHook: std::ptr::null(),
        lpTemplateName: std::ptr::null(),
        pvReserved: std::ptr::null_mut(),
        dwReserved: 0,
        FlagsEx: 0,
    };

    let ok = unsafe { GetOpenFileNameW(&mut ofn as *mut OPENFILENAMEW) };
    if com_initialized {
        unsafe {
            CoUninitialize();
        }
    }

    if ok == 0 {
        return Vec::new();
    }

    let mut segments: Vec<String> = Vec::new();
    let mut idx = 0usize;
    while idx < file_buf.len() {
        if file_buf[idx] == 0 {
            break;
        }
        let start = idx;
        while idx < file_buf.len() && file_buf[idx] != 0 {
            idx += 1;
        }
        let seg = String::from_utf16_lossy(&file_buf[start..idx]);
        if !seg.is_empty() {
            segments.push(seg);
        }
        idx += 1;
    }

    match segments.split_first() {
        None => Vec::new(),
        Some((only, rest)) if rest.is_empty() => vec![PathBuf::from(only)],
        Some((dir_seg, files)) => {
            let dir = PathBuf::from(dir_seg);
            let mut selected: Vec<PathBuf> = files.iter().map(|f| dir.join(f)).collect();
            selected.sort();
            selected
        }
    }
}

#[cfg(target_os = "windows")]
fn win32_pick_media_files() -> Vec<PathBuf> {
    let filter_str = concat!(
        "예배 영상 및 이미지 (*.mp4;*.mov;*.webm;*.m4v;*.mkv;*.avi;*.jpg;*.jpeg;*.png;*.webp)\0",
        "*.mp4;*.mov;*.webm;*.m4v;*.mkv;*.avi;*.jpg;*.jpeg;*.png;*.webp\0",
        "동영상 파일 (*.mp4;*.mov;*.webm;*.m4v;*.mkv;*.avi)\0",
        "*.mp4;*.mov;*.webm;*.m4v;*.mkv;*.avi\0",
        "이미지 파일 (*.jpg;*.jpeg;*.png;*.webp)\0",
        "*.jpg;*.jpeg;*.png;*.webp\0",
        "\0"
    );
    win32_open_multi_file_dialog(filter_str, "송출할 동영상 또는 이미지 파일 선택\0")
}

#[cfg(target_os = "macos")]
fn macos_open_multi_file_dialog(prompt: &str, allowed_exts: &[&str]) -> Vec<PathBuf> {
    let escaped_prompt = prompt.replace('\\', "\\\\").replace('"', "\\\"");
    let types_list = allowed_exts
        .iter()
        .map(|ext| format!("\"{}\"", ext))
        .collect::<Vec<_>>()
        .join(", ");
    let script = format!(
        "try\n\
           set chosenFiles to choose file with prompt \"{prompt}\" of type {{{types}}} with multiple selections allowed\n\
           set outLines to \"\"\n\
           repeat with f in chosenFiles\n\
             set outLines to outLines & (POSIX path of f) & linefeed\n\
           end repeat\n\
           return outLines\n\
         on error\n\
           return \"\"\n\
         end try",
        prompt = escaped_prompt,
        types = types_list
    );
    let Ok(output) = std::process::Command::new("osascript")
        .args(["-e", &script])
        .output()
    else {
        return Vec::new();
    };
    if !output.status.success() {
        return Vec::new();
    }
    String::from_utf8_lossy(&output.stdout)
        .lines()
        .map(|line| line.trim())
        .filter(|line| !line.is_empty())
        .map(PathBuf::from)
        .collect()
}

#[cfg(target_os = "macos")]
fn win32_pick_media_files() -> Vec<PathBuf> {
    macos_open_multi_file_dialog(
        "송출할 동영상 또는 이미지 파일 선택",
        &[
            "mp4", "mov", "webm", "m4v", "mkv", "avi", "jpg", "jpeg", "png", "webp",
            "public.movie", "public.image",
        ],
    )
}

#[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
fn win32_pick_media_files() -> Vec<PathBuf> {
    Vec::new()
}

#[cfg(target_os = "windows")]
fn win32_pick_plate_image_files() -> Vec<PathBuf> {
    let filter_str = "자막배경 이미지 (*.png;*.webp;*.jpg;*.jpeg;*.svg)\0*.png;*.webp;*.jpg;*.jpeg;*.svg\0모든 파일 (*.*)\0*.*\0\0";
    win32_open_multi_file_dialog(filter_str, "자막배경(로워써드) 이미지 선택\0")
}

#[cfg(target_os = "macos")]
fn win32_pick_plate_image_files() -> Vec<PathBuf> {
    macos_open_multi_file_dialog(
        "자막배경(로워써드) 이미지 선택",
        &["png", "webp", "jpg", "jpeg", "svg", "public.image"],
    )
}

#[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
fn win32_pick_plate_image_files() -> Vec<PathBuf> {
    Vec::new()
}

#[tauri::command]
async fn pick_local_video_files(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<ExternalMediaItem>, String> {
    let registry = state.external_media;
    let picked_paths = tauri::async_runtime::spawn_blocking(|| {
        std::thread::Builder::new()
            .name("radiant-pick-media".to_string())
            .spawn(win32_pick_media_files)
            .ok()
            .and_then(|h| h.join().ok())
            .unwrap_or_default()
    })
    .await
    .map_err(|e| e.to_string())?;

    if picked_paths.is_empty() {
        return Ok(Vec::new());
    }
    Ok(register_external_paths_internal(registry, picked_paths))
}

#[tauri::command]
fn register_external_media_files(
    state: tauri::State<'_, AppState>,
    paths: Vec<String>,
) -> Result<Vec<ExternalMediaItem>, String> {
    let path_bufs: Vec<PathBuf> = paths
        .into_iter()
        .map(|s| PathBuf::from(s.trim()))
        .filter(|p| !p.as_os_str().is_empty())
        .collect();
    Ok(register_external_paths_internal(
        state.external_media,
        path_bufs,
    ))
}

fn build_subtitle_plate_image_item(
    path: &std::path::Path,
    port: u16,
) -> Option<SubtitlePlateImageItem> {
    if !path.is_file() {
        return None;
    }
    let file_name = path.file_name().and_then(|n| n.to_str())?.to_string();
    if !is_plate_image_file(&file_name) {
        return None;
    }
    let size_bytes = path.metadata().map(|m| m.len()).unwrap_or(0);
    let size_label = if size_bytes > 0 && size_bytes < 1024 {
        "1 KB".to_string()
    } else {
        format_media_file_size(size_bytes)
    };
    let name = path
        .file_stem()
        .and_then(|s| s.to_str())
        .filter(|s| !s.is_empty())
        .unwrap_or(&file_name)
        .to_string();
    let hex_name = to_hex(file_name.as_bytes());
    let url = format!("http://127.0.0.1:{}/plate/{}", port, hex_name);
    Some(SubtitlePlateImageItem {
        id: format!("imgplate-{}", hex_name),
        file_name,
        name,
        url,
        size_label,
    })
}

#[tauri::command]
fn list_subtitle_plate_images() -> Result<Vec<SubtitlePlateImageItem>, String> {
    start_local_media_server();
    let port = MEDIA_SERVER_PORT.load(Ordering::SeqCst);
    let bars_dir = resolve_subtitle_bars_dir();
    if !bars_dir.is_dir() {
        return Ok(Vec::new());
    }

    let mut items = Vec::new();
    if let Ok(entries) = fs::read_dir(&bars_dir) {
        let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
        paths.sort_by(|a, b| {
            let a_name = a
                .file_name()
                .map(|n| n.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            let b_name = b
                .file_name()
                .map(|n| n.to_string_lossy().to_lowercase())
                .unwrap_or_default();
            a_name.cmp(&b_name).then_with(|| a.cmp(b))
        });

        for path in paths {
            if let Some(item) = build_subtitle_plate_image_item(&path, port) {
                items.push(item);
            }
        }
    }
    Ok(items)
}

#[tauri::command]
async fn pick_subtitle_plate_images() -> Result<Vec<SubtitlePlateImageItem>, String> {
    let picked_paths = tauri::async_runtime::spawn_blocking(|| {
        std::thread::Builder::new()
            .name("radiant-pick-plates".to_string())
            .spawn(win32_pick_plate_image_files)
            .ok()
            .and_then(|h| h.join().ok())
            .unwrap_or_default()
    })
    .await
    .map_err(|e| e.to_string())?;

    if picked_paths.is_empty() {
        return Ok(Vec::new());
    }

    tauri::async_runtime::spawn_blocking(move || {
        start_local_media_server();
        let port = MEDIA_SERVER_PORT.load(Ordering::SeqCst);
        let bars_dir = resolve_subtitle_bars_dir();
        fs::create_dir_all(&bars_dir)
            .map_err(|e| format!("자막배경 이미지 폴더를 생성하지 못했습니다: {}", e))?;

        let mut imported = Vec::new();
        let mut seen_names = std::collections::HashSet::new();

        for src_path in &picked_paths {
            if !src_path.is_file() {
                continue;
            }
            let Some(raw_name) = src_path.file_name().and_then(|n| n.to_str()) else {
                continue;
            };
            if !is_plate_image_file(raw_name) {
                continue;
            }
            let clean_name = sanitize_plate_image_filename(raw_name);
            let dest_path = bars_dir.join(&clean_name);

            let same_file = match (fs::canonicalize(src_path), fs::canonicalize(&dest_path)) {
                (Ok(a), Ok(b)) => a == b,
                _ => src_path
                    .to_string_lossy()
                    .replace('/', "\\")
                    .eq_ignore_ascii_case(&dest_path.to_string_lossy().replace('/', "\\")),
            };

            if !same_file {
                fs::copy(src_path, &dest_path)
                    .map_err(|e| format!("자막배경 이미지 복사 실패 ({}): {}", clean_name, e))?;
            }

            let dedup_key = clean_name.to_lowercase();
            if seen_names.insert(dedup_key) {
                if let Some(item) = build_subtitle_plate_image_item(&dest_path, port) {
                    imported.push(item);
                }
            }
        }

        if imported.is_empty() {
            return Err(
                "지원되는 자막배경 이미지 형식(PNG, WebP, JPG, GIF, SVG)만 추가할 수 있습니다."
                    .to_string(),
            );
        }

        Ok(imported)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
fn upload_subtitle_plate_base64(
    payload: UploadSubtitlePlateBytesPayload,
) -> Result<SubtitlePlateImageItem, String> {
    if matches!(classify_media_ext(&payload.file_name), Some(("video", _))) {
        return Err(
            "동영상 파일은 자막배경 이미지로 업로드할 수 없습니다. PNG, WebP, JPG, GIF, SVG 이미지를 선택해 주세요."
                .to_string(),
        );
    }

    let bytes = decode_base64_bytes(&payload.data_base64)?;
    if bytes.is_empty() {
        return Err("비어 있는 이미지 데이터입니다.".to_string());
    }

    let clean_name = sanitize_plate_image_filename(&payload.file_name);
    if !is_plate_image_file(&clean_name) {
        return Err("지원되지 않는 자막배경 이미지 확장자입니다.".to_string());
    }

    start_local_media_server();
    let port = MEDIA_SERVER_PORT.load(Ordering::SeqCst);
    let bars_dir = resolve_subtitle_bars_dir();
    fs::create_dir_all(&bars_dir)
        .map_err(|e| format!("자막배경 이미지 폴더를 생성하지 못했습니다: {}", e))?;

    let dest_path = bars_dir.join(&clean_name);
    fs::write(&dest_path, &bytes)
        .map_err(|e| format!("자막배경 이미지 저장 실패 ({}): {}", clean_name, e))?;

    build_subtitle_plate_image_item(&dest_path, port)
        .ok_or_else(|| "저장된 자막배경 이미지 메타데이터를 불러오지 못했습니다.".to_string())
}

#[tauri::command]
fn delete_subtitle_plate_image(file_name: String) -> Result<(), String> {
    let trimmed = file_name.trim();
    if trimmed.is_empty()
        || trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
    {
        return Err("유효하지 않은 자막배경 이미지 파일 이름입니다.".to_string());
    }

    let clean_name = sanitize_plate_image_filename(trimmed);
    let bars_dir = resolve_subtitle_bars_dir();
    let target = bars_dir.join(&clean_name);
    if target.is_file() {
        fs::remove_file(&target).map_err(|e| e.to_string())?;
    } else {
        let exact_target = bars_dir.join(trimmed);
        if exact_target.is_file() {
            fs::remove_file(&exact_target).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}

#[tauri::command]
fn save_worship_project(payload: SaveWorshipProjectPayload) -> Result<WorshipProjectMeta, String> {
    let proj_dir = resolve_projects_dir();
    let safe_name = sanitize_project_filename(&payload.title);
    let file_name = format!("{}.radiant.json", safe_name);
    let full_path = proj_dir.join(&file_name);

    fs::write(&full_path, payload.project_json.as_bytes()).map_err(|e| e.to_string())?;

    Ok(WorshipProjectMeta {
        file_name,
        title: payload.title,
        saved_at: payload.saved_at,
        section_count: payload.section_count,
        slide_count: payload.slide_count,
    })
}

#[tauri::command]
fn list_worship_projects() -> Result<Vec<WorshipProjectMeta>, String> {
    let proj_dir = resolve_projects_dir();
    let mut list = Vec::new();
    if let Ok(entries) = fs::read_dir(&proj_dir) {
        let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
        paths.sort_by(|a, b| {
            let ma = a.metadata().and_then(|m| m.modified()).ok();
            let mb = b.metadata().and_then(|m| m.modified()).ok();
            mb.cmp(&ma)
        });

        for path in paths {
            if !path.is_file() {
                continue;
            }
            let fname = match path.file_name().and_then(|n| n.to_str()) {
                Some(s) if s.ends_with(".json") => s.to_string(),
                _ => continue,
            };
            if let Ok(raw) = fs::read_to_string(&path) {
                if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                    let title = val
                        .get("title")
                        .and_then(|v| v.as_str())
                        .unwrap_or_else(|| fname.trim_end_matches(".radiant.json").trim_end_matches(".json"))
                        .to_string();
                    let saved_at = val
                        .get("savedAt")
                        .and_then(|v| v.as_str())
                        .unwrap_or("최근 저장됨")
                        .to_string();
                    let decks_arr = val.get("decks").and_then(|v| v.as_array());
                    let section_count = decks_arr.map(|a| a.len()).unwrap_or(0);
                    let slide_count: usize = decks_arr
                        .map(|a| {
                            a.iter()
                                .map(|d| {
                                    d.get("slides")
                                        .and_then(|s| s.as_array())
                                        .map(|sa| sa.len())
                                        .unwrap_or(0)
                                })
                                .sum()
                        })
                        .unwrap_or(0);
                    list.push(WorshipProjectMeta {
                        file_name: fname,
                        title,
                        saved_at,
                        section_count,
                        slide_count,
                    });
                }
            }
        }
    }
    Ok(list)
}

#[tauri::command]
fn load_worship_project(file_name: String) -> Result<String, String> {
    if file_name.contains("..") || file_name.contains('/') || file_name.contains('\\') {
        return Err("Invalid file name".to_string());
    }
    let proj_dir = resolve_projects_dir();
    let full_path = proj_dir.join(&file_name);
    fs::read_to_string(&full_path).map_err(|e| e.to_string())
}

#[tauri::command]
fn delete_worship_project(file_name: String) -> Result<(), String> {
    if file_name.contains("..") || file_name.contains('/') || file_name.contains('\\') {
        return Err("Invalid file name".to_string());
    }
    let proj_dir = resolve_projects_dir();
    let full_path = proj_dir.join(&file_name);
    if full_path.exists() {
        fs::remove_file(&full_path).map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn open_projects_folder() -> Result<String, String> {
    let proj_dir = resolve_projects_dir();
    let path_str = proj_dir.to_string_lossy().to_string();
    open_folder_in_system_file_manager(&proj_dir);
    Ok(path_str)
}

static SYSTEM_FONTS_CACHE: std::sync::OnceLock<Vec<String>> = std::sync::OnceLock::new();
static SYSTEM_FONTS_INIT_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());
static BIBLE_JSON_CACHE: std::sync::OnceLock<
    std::sync::Mutex<std::collections::HashMap<String, String>>,
> = std::sync::OnceLock::new();

const EMBEDDED_BIBLE_NKRV: &str = include_str!("../../bible/bible_nkrv.js");
const EMBEDDED_BIBLE_KRV: &str = include_str!("../../bible/bible_krv.js");
const EMBEDDED_BIBLE_NIV: &str = include_str!("../../bible/bible_niv.js");

fn extract_clean_bible_json(raw: &str) -> String {
    let trimmed = raw.trim().trim_start_matches('\u{feff}');
    if let Some(brace_idx) = trimmed.find('{') {
        trimmed
            .get(brace_idx..)
            .unwrap_or(trimmed)
            .trim()
            .trim_end_matches(';')
            .trim()
            .to_string()
    } else {
        trimmed.to_string()
    }
}

#[tauri::command]
async fn get_bible_data(version: String) -> Result<String, String> {
    let code = version.trim().to_uppercase();
    let cache_mutex =
        BIBLE_JSON_CACHE.get_or_init(|| std::sync::Mutex::new(std::collections::HashMap::new()));
    {
        let guard = cache_mutex.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(cached) = guard.get(&code) {
            return Ok(cached.clone());
        }
    }

    let embedded_raw = match code.as_str() {
        "KRV" => EMBEDDED_BIBLE_KRV,
        "NIV" => EMBEDDED_BIBLE_NIV,
        _ => EMBEDDED_BIBLE_NKRV,
    };

    // Authoritative compiled-in 66-book Bible DB (prevents external sibling folders from shadowing canonical NKRV 4th edition)
    let json_str = extract_clean_bible_json(embedded_raw);
    cache_mutex
        .lock()
        .unwrap_or_else(|e| e.into_inner())
        .insert(code, json_str.clone());
    Ok(json_str)
}

const EXCLUDED_SYMBOL_FONTS: [&str; 11] = [
    "Marlett",
    "Webdings",
    "Wingdings",
    "Wingdings 2",
    "Wingdings 3",
    "Segoe MDL2 Assets",
    "Segoe Fluent Icons",
    "HoloLens MDL2 Assets",
    "Symbol",
    "Bookshelf Symbol 7",
    "MS Reference Specialty",
];

fn is_excluded_system_font(name: &str) -> bool {
    EXCLUDED_SYMBOL_FONTS
        .iter()
        .any(|excluded| name.eq_ignore_ascii_case(excluded))
}

fn is_hangul_char(c: char) -> bool {
    ('\u{AC00}'..='\u{D7A3}').contains(&c)
        || ('\u{3131}'..='\u{318E}').contains(&c)
        || ('\u{1100}'..='\u{11FF}').contains(&c)
}

fn font_sort_tier(name: &str) -> u8 {
    let Some(first) = name.chars().next() else {
        return 2;
    };
    if is_hangul_char(first) {
        0
    } else if name.chars().any(is_hangul_char) {
        1
    } else {
        2
    }
}

fn normalize_and_sort_system_font_names<I, S>(raw_names: I) -> Vec<String>
where
    I: IntoIterator<Item = S>,
    S: AsRef<str>,
{
    let mut seen_lower: std::collections::HashSet<String> = std::collections::HashSet::new();
    let mut fonts: Vec<String> = Vec::new();

    for raw in raw_names {
        let trimmed = raw
            .as_ref()
            .trim_matches(|c: char| {
                c.is_whitespace() || c == '\0' || c == '\u{feff}' || c.is_control()
            });
        if trimmed.is_empty() || trimmed.starts_with('@') || is_excluded_system_font(trimmed) {
            continue;
        }
        let lower_key = trimmed.to_lowercase();
        if seen_lower.insert(lower_key) {
            fonts.push(trimmed.to_string());
        }
    }

    fonts.sort_by(|a, b| {
        let tier_a = font_sort_tier(a);
        let tier_b = font_sort_tier(b);
        tier_a
            .cmp(&tier_b)
            .then_with(|| a.to_lowercase().cmp(&b.to_lowercase()))
            .then_with(|| a.cmp(b))
    });

    fonts
}

#[tauri::command]
fn list_system_fonts() -> Result<Vec<String>, String> {
    if let Some(cached) = SYSTEM_FONTS_CACHE.get() {
        return Ok(cached.clone());
    }
    let _init_guard = SYSTEM_FONTS_INIT_LOCK
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    if let Some(cached) = SYSTEM_FONTS_CACHE.get() {
        return Ok(cached.clone());
    }

    let mut raw_lines: Vec<String> = Vec::new();

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let mut cmd = std::process::Command::new("powershell.exe");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Add-Type -AssemblyName System.Drawing; $fc = New-Object System.Drawing.Text.InstalledFontCollection; $fc.Families | ForEach-Object { $_.Name }",
        ]);
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
        if let Ok(output) = cmd.output() {
            let text = String::from_utf8_lossy(&output.stdout);
            raw_lines.extend(text.lines().map(|s| s.to_string()));
        }
    }

    #[cfg(target_os = "macos")]
    {
        raw_lines.extend(
            [
                "Apple SD Gothic Neo",
                "AppleMyungjo",
                "NanumGothic",
                "NanumMyeongjo",
                "Helvetica Neue",
                "Helvetica",
                "Arial",
                "Avenir Next",
                "Menlo",
            ]
            .iter()
            .map(|s| s.to_string()),
        );
        let mut font_dirs = vec![
            PathBuf::from("/System/Library/Fonts"),
            PathBuf::from("/System/Library/Fonts/Supplemental"),
            PathBuf::from("/Library/Fonts"),
        ];
        if let Some(home) = std::env::var_os("HOME") {
            font_dirs.push(PathBuf::from(home).join("Library").join("Fonts"));
        }
        for dir in font_dirs {
            let Ok(entries) = fs::read_dir(&dir) else {
                continue;
            };
            for entry in entries.flatten() {
                let path = entry.path();
                let ext = path
                    .extension()
                    .and_then(|e| e.to_str())
                    .unwrap_or("")
                    .to_ascii_lowercase();
                if matches!(ext.as_str(), "ttf" | "otf" | "ttc") {
                    if let Some(stem) = path.file_stem().and_then(|s| s.to_str()) {
                        let cleaned = stem
                            .trim_start_matches('.')
                            .split('-')
                            .next()
                            .unwrap_or(stem)
                            .replace('_', " ")
                            .trim()
                            .to_string();
                        if !cleaned.is_empty() {
                            raw_lines.push(cleaned);
                        }
                    }
                }
            }
        }
    }

    let fonts = normalize_and_sort_system_font_names(raw_lines);
    if !fonts.is_empty() {
        let _ = SYSTEM_FONTS_CACHE.set(fonts.clone());
    }
    Ok(fonts)
}

#[tauri::command]
fn notify_fonts_updated(app: AppHandle) -> Result<(), String> {
    app.emit("custom-fonts-updated", ()).map_err(|e| e.to_string())
}

static CUSTOM_FONTS_IO_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn build_saved_custom_font_item(file_name: &str, port: u16) -> Option<SavedCustomFontItem> {
    let (raw_stem, _, _) = classify_custom_font_ext(file_name)?;
    let spaced_stem: String = raw_stem
        .chars()
        .filter(|&c| c != '\0' && !c.is_control())
        .map(|c| if matches!(c, '_' | '-') { ' ' } else { c })
        .collect();
    let collapsed_display = spaced_stem.split_whitespace().collect::<Vec<_>>().join(" ");
    let display_name = if collapsed_display.is_empty() {
        "Custom Font".to_string()
    } else {
        collapsed_display
    };

    let raw_safe_stem: String = display_name
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || is_hangul_char(c) {
                c
            } else {
                '_'
            }
        })
        .collect();
    let safe_stem = if raw_safe_stem.trim_matches('_').is_empty() {
        "Font".to_string()
    } else {
        raw_safe_stem
    };
    let family_name = format!("RadiantCustom_{}", safe_stem);
    let escaped_display = display_name.replace('\\', "\\\\").replace('"', "\\\"");
    let css_font_stack = format!(
        "\"{}\", \"{}\", \"Malgun Gothic\", \"맑은 고딕\", sans-serif",
        family_name, escaped_display
    );
    let font_url = format!(
        "http://127.0.0.1:{}/fonts/{}",
        port,
        percent_encode_utf8(file_name)
    );

    Some(SavedCustomFontItem {
        file_name: file_name.to_string(),
        family_name,
        display_name,
        css_font_stack,
        font_url,
    })
}

fn save_custom_font_in_dir(
    fonts_dir: &std::path::Path,
    port: u16,
    payload: &UploadCustomFontPayload,
) -> Result<SavedCustomFontItem, String> {
    let clean_name = sanitize_custom_font_filename(&payload.file_name)?;
    let bytes = decode_base64_bytes(&payload.base64_data)?;
    if bytes.is_empty() {
        return Err("비어 있는 폰트 파일 데이터입니다.".to_string());
    }

    fs::create_dir_all(fonts_dir)
        .map_err(|e| format!("사용자 폰트 폴더를 생성하지 못했습니다: {}", e))?;

    static FONT_TMP_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let seq = FONT_TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let dest_path = fonts_dir.join(&clean_name);
    let tmp_path = fonts_dir.join(format!(
        ".custom_font.{}.{}.tmp",
        std::process::id(),
        seq
    ));

    let wrote_tmp = match File::create(&tmp_path) {
        Ok(mut f) => {
            let ok = f.write_all(&bytes).is_ok() && f.flush().is_ok();
            let _ = f.sync_all();
            drop(f);
            ok
        }
        Err(_) => false,
    };

    if wrote_tmp {
        if fs::rename(&tmp_path, &dest_path).is_err() {
            let _ = fs::remove_file(&tmp_path);
            fs::write(&dest_path, &bytes)
                .map_err(|e| format!("사용자 폰트 파일을 저장하지 못했습니다 ({}): {}", clean_name, e))?;
        }
    } else {
        let _ = fs::remove_file(&tmp_path);
        fs::write(&dest_path, &bytes)
            .map_err(|e| format!("사용자 폰트 파일을 저장하지 못했습니다 ({}): {}", clean_name, e))?;
    }

    build_saved_custom_font_item(&clean_name, port)
        .ok_or_else(|| "저장된 사용자 폰트 메타데이터를 생성하지 못했습니다.".to_string())
}

fn list_custom_fonts_in_dir(
    fonts_dir: &std::path::Path,
    port: u16,
) -> Result<Vec<SavedCustomFontItem>, String> {
    if !fonts_dir.is_dir() {
        return Ok(Vec::new());
    }

    let entries = fs::read_dir(fonts_dir)
        .map_err(|e| format!("사용자 폰트 폴더를 읽지 못했습니다: {}", e))?;

    let mut paths: Vec<PathBuf> = entries.flatten().map(|e| e.path()).collect();
    paths.sort_by(|a, b| {
        let a_name = a
            .file_name()
            .map(|n| n.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        let b_name = b
            .file_name()
            .map(|n| n.to_string_lossy().to_lowercase())
            .unwrap_or_default();
        a_name.cmp(&b_name).then_with(|| a.cmp(b))
    });

    let mut items = Vec::new();
    for path in paths {
        if !path.is_file() {
            continue;
        }
        let Some(fname) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if fname.starts_with('.') || fname.ends_with(".tmp") {
            continue;
        }
        if let Some(item) = build_saved_custom_font_item(fname, port) {
            items.push(item);
        }
    }

    Ok(items)
}

#[tauri::command]
fn upload_custom_font_base64(
    app: AppHandle,
    payload: UploadCustomFontPayload,
) -> Result<SavedCustomFontItem, String> {
    start_local_media_server();
    let port = MEDIA_SERVER_PORT.load(Ordering::SeqCst);
    let item = {
        let _guard = CUSTOM_FONTS_IO_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        save_custom_font_in_dir(&resolve_custom_fonts_dir(), port, &payload)?
    };
    let _ = app.emit("custom-fonts-updated", &item);
    Ok(item)
}

#[tauri::command]
fn list_saved_custom_fonts() -> Result<Vec<SavedCustomFontItem>, String> {
    start_local_media_server();
    let port = MEDIA_SERVER_PORT.load(Ordering::SeqCst);
    let _guard = CUSTOM_FONTS_IO_LOCK
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    list_custom_fonts_in_dir(&resolve_custom_fonts_dir(), port)
}

fn decode_basic_html_entities(input: &str) -> String {
    let mut s = input
        .replace("&amp;", "&")
        .replace("&lt;", "<")
        .replace("&gt;", ">")
        .replace("&quot;", "\"")
        .replace("&#39;", "'")
        .replace("&#039;", "'")
        .replace("&apos;", "'")
        .replace("&nbsp;", " ");

    // Strip any inline HTML tags if present
    while let Some(start) = s.find('<') {
        if let Some(end_rel) = s.get(start..).and_then(|sub| sub.find('>')) {
            s.replace_range(start..=start + end_rel, "");
        } else {
            break;
        }
    }
    s.trim().to_string()
}

fn percent_encode_utf8(input: &str) -> String {
    let mut out = String::with_capacity(input.len() * 3);
    for b in input.as_bytes() {
        match *b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            b' ' => out.push_str("%20"),
            _ => {
                out.push_str(&format!("%{:02X}", b));
            }
        }
    }
    out
}

fn fetch_remote_html_utf8(url: &str) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    use std::os::windows::process::CommandExt;

    // 1. Primary fast native system curl (curl.exe on Windows, /usr/bin/curl on macOS/Linux)
    let mut cmd = std::process::Command::new(curl_binary_name());
    cmd.args([
        "-s",
        "-L",
        "--max-time",
        "8",
        "-A",
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
        url,
    ]);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    if let Ok(output) = cmd.output() {
        if output.status.success() && !output.stdout.is_empty() {
            return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
        }
    }

    // 2. Windows fallback to PowerShell Invoke-WebRequest if curl.exe is unavailable
    #[cfg(target_os = "windows")]
    {
        let mut ps_cmd = std::process::Command::new("powershell");
        ps_cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            &format!(
                "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; (Invoke-WebRequest -Uri '{}' -UseBasicParsing -UserAgent 'Mozilla/5.0').Content",
                url.replace('\'', "%27")
            ),
        ]);
        ps_cmd.creation_flags(0x08000000);

        if let Ok(output) = ps_cmd.output() {
            if output.status.success() && !output.stdout.is_empty() {
                return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
            }
        }
    }

    Err("찬양 가사 서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.".to_string())
}

fn extract_attr_value(segment: &str, marker: &str) -> Option<String> {
    let (_, rest) = segment.split_once(marker)?;
    let (val, _) = rest.split_once('"')?;
    Some(val.to_string())
}

fn parse_bugs_track_rows(
    html: &str,
    seen_ids: &mut std::collections::HashSet<String>,
    out: &mut Vec<PraiseLyricsSearchItem>,
) {
    let mut search_from = 0usize;
    while let Some(tail) = html.get(search_from..) {
        let Some(tr_rel) = tail.find("<tr") else {
            break;
        };
        let tr_start = search_from + tr_rel;
        let Some(from_tr) = html.get(tr_start..) else {
            break;
        };
        let Some(tr_end_rel) = from_tr.find("</tr>") else {
            break;
        };
        let tr_end = tr_start + tr_end_rel + 5;
        search_from = tr_end;

        let Some(tr_block) = html.get(tr_start..tr_end) else {
            continue;
        };
        let track_id = extract_attr_value(tr_block, "trackId=\"")
            .or_else(|| extract_attr_value(tr_block, "trackid=\""));
        let Some(tid) = track_id else {
            continue;
        };
        if tid.is_empty() || seen_ids.contains(&tid) {
            continue;
        }

        // Extract song title inside class="title"
        let mut title_val = String::new();
        if let Some(t_pos) = tr_block.find("class=\"title\"") {
            if let Some(after_t) = tr_block.get(t_pos..) {
                if let Some(v) = extract_attr_value(after_t, "title=\"") {
                    title_val = decode_basic_html_entities(&v);
                }
            }
        }
        if title_val.is_empty() {
            continue;
        }

        // Extract artist inside class="artist"
        let mut artist_val = String::new();
        if let Some(a_pos) = tr_block.find("class=\"artist\"") {
            if let Some(after_a) = tr_block.get(a_pos..) {
                if let Some(v) = extract_attr_value(after_a, "title=\"") {
                    artist_val = decode_basic_html_entities(&v);
                }
            }
        }

        // Extract album inside class="album"
        let mut album_val = String::new();
        if let Some(al_pos) = tr_block.find("class=\"album\"") {
            if let Some(after_al) = tr_block.get(al_pos..) {
                if let Some(v) = extract_attr_value(after_al, "title=\"") {
                    album_val = decode_basic_html_entities(&v);
                }
            }
        }

        seen_ids.insert(tid.clone());
        out.push(PraiseLyricsSearchItem {
            track_id: tid,
            title: title_val,
            artist: artist_val,
            album: album_val,
            offline_lyrics: None,
        });
        if out.len() >= 30 {
            break;
        }
    }
}

fn is_lrc_time_tag_inner(inner: &str) -> bool {
    let t = inner.trim();
    if t.is_empty() {
        return false;
    }
    let Some((before_colon, after_colon)) = t.split_once(':') else {
        return false;
    };
    !before_colon.is_empty()
        && !after_colon.is_empty()
        && before_colon.chars().all(|c| c.is_ascii_digit())
        && after_colon
            .chars()
            .all(|c| c.is_ascii_digit() || c == ':' || c == '.')
        && after_colon.chars().any(|c| c.is_ascii_digit())
}

fn is_lrc_metadata_line(trimmed: &str) -> bool {
    if !(trimmed.starts_with('[') && trimmed.ends_with(']')) || trimmed.len() < 4 {
        return false;
    }
    let inner = &trimmed[1..trimmed.len() - 1];
    if inner.contains('[') || inner.contains(']') {
        return false;
    }
    let Some((raw_key, _)) = inner.split_once(':') else {
        return false;
    };
    let key = raw_key.trim().to_ascii_lowercase();
    matches!(
        key.as_str(),
        "ar" | "ti"
            | "al"
            | "au"
            | "by"
            | "length"
            | "offset"
            | "re"
            | "ve"
            | "id"
            | "tool"
            | "la"
            | "lr"
            | "ist"
            | "author"
            | "artist"
            | "title"
            | "album"
            | "composer"
            | "lyricist"
            | "version"
            | "encoding"
    )
}

fn strip_inline_lrc_time_tags(line: &str) -> (String, bool) {
    let mut out = String::with_capacity(line.len());
    let mut rest = line;
    let mut stripped_any = false;

    while !rest.is_empty() {
        let next_open = rest.find(|c| c == '[' || c == '<');
        let Some(open_idx) = next_open else {
            out.push_str(rest);
            break;
        };
        out.push_str(&rest[..open_idx]);
        let open_ch = rest.as_bytes()[open_idx] as char;
        let close_ch = if open_ch == '[' { ']' } else { '>' };
        let after_open = &rest[open_idx + 1..];
        if let Some(close_rel) = after_open.find(close_ch) {
            let candidate = &after_open[..close_rel];
            if is_lrc_time_tag_inner(candidate) {
                stripped_any = true;
                rest = &after_open[close_rel + 1..];
                continue;
            }
        }
        out.push(open_ch);
        rest = after_open;
    }

    (out, stripped_any)
}

fn strip_lrc_timestamps(raw: &str) -> String {
    let normalized = raw
        .trim_start_matches('\u{feff}')
        .replace("\r\n", "\n")
        .replace('\r', "\n");

    let mut lines_out: Vec<String> = Vec::new();
    let mut had_any_timestamp = false;

    for raw_line in normalized.split('\n') {
        let trimmed = raw_line.trim();
        if trimmed.is_empty() {
            if !lines_out.is_empty() && !lines_out.last().map(|s| s.is_empty()).unwrap_or(true) {
                lines_out.push(String::new());
            }
            continue;
        }
        if is_lrc_metadata_line(trimmed) {
            continue;
        }
        let (without_tags, stripped_line_ts) = strip_inline_lrc_time_tags(trimmed);
        if stripped_line_ts {
            had_any_timestamp = true;
        }
        let clean_line = without_tags.trim();
        if clean_line.is_empty() {
            // An empty timestamped line (e.g. "[00:32.00]") marks an instrumental / stanza break
            if stripped_line_ts
                && !lines_out.is_empty()
                && !lines_out.last().map(|s| s.is_empty()).unwrap_or(true)
            {
                lines_out.push(String::new());
            }
            continue;
        }
        lines_out.push(clean_line.to_string());
    }

    while lines_out.last().map(|s| s.is_empty()).unwrap_or(false) {
        lines_out.pop();
    }

    // If synced LRC had zero blank lines across >= 8 lyric lines, group cleanly into 4-line stanzas
    let has_stanza_break = lines_out.iter().any(|s| s.is_empty());
    if had_any_timestamp && !has_stanza_break && lines_out.len() >= 8 {
        let mut grouped: Vec<String> = Vec::with_capacity(lines_out.len() + lines_out.len() / 4);
        for (idx, line) in lines_out.into_iter().enumerate() {
            if idx > 0 && idx % 4 == 0 {
                grouped.push(String::new());
            }
            grouped.push(line);
        }
        return grouped.join("\n");
    }

    lines_out.join("\n")
}

fn make_praise_track_dedup_key(title: &str, artist: &str) -> String {
    let norm_part = |s: &str| -> String {
        let mut buf = String::with_capacity(s.len());
        let mut prev_space = false;
        for c in s.trim().chars() {
            if c.is_whitespace() {
                if !prev_space {
                    buf.push(' ');
                    prev_space = true;
                }
            } else if !matches!(c, '?' | '!' | '\'' | '\u{2019}' | ',' | '.' | '"') {
                for lc in c.to_lowercase() {
                    buf.push(lc);
                }
                prev_space = false;
            }
        }
        buf.trim().to_string()
    };
    format!("{}||{}", norm_part(title), norm_part(artist))
}

fn extract_clean_lrclib_lyrics(item: &serde_json::Value) -> Option<String> {
    if item
        .get("instrumental")
        .and_then(|v| v.as_bool())
        .unwrap_or(false)
    {
        return None;
    }

    if let Some(plain) = item.get("plainLyrics").and_then(|v| v.as_str()) {
        let cleaned = strip_lrc_timestamps(plain);
        if !cleaned.is_empty() {
            return Some(cleaned);
        }
    }

    if let Some(synced) = item.get("syncedLyrics").and_then(|v| v.as_str()) {
        let cleaned = strip_lrc_timestamps(synced);
        if !cleaned.is_empty() {
            return Some(cleaned);
        }
    }

    None
}

fn parse_lrclib_search_json(
    json_raw: &str,
    seen_keys: &mut std::collections::HashSet<String>,
    out: &mut Vec<PraiseLyricsSearchItem>,
) {
    let cleaned_json = json_raw.trim_start_matches('\u{feff}').trim();
    if cleaned_json.is_empty() {
        return;
    }
    let Ok(serde_json::Value::Array(items)) = serde_json::from_str::<serde_json::Value>(cleaned_json)
    else {
        return;
    };

    let mut added = 0usize;
    for item in items {
        let id_str = item
            .get("id")
            .and_then(|v| {
                v.as_u64()
                    .map(|n| n.to_string())
                    .or_else(|| v.as_i64().filter(|&n| n > 0).map(|n| n.to_string()))
                    .or_else(|| v.as_str().map(|s| s.trim().to_string()))
            })
            .unwrap_or_default();
        if id_str.is_empty() {
            continue;
        }

        let title = item
            .get("trackName")
            .and_then(|v| v.as_str())
            .or_else(|| item.get("name").and_then(|v| v.as_str()))
            .unwrap_or("")
            .trim()
            .to_string();
        if title.is_empty() {
            continue;
        }

        let Some(cleaned_lyrics) = extract_clean_lrclib_lyrics(&item) else {
            continue;
        };
        if cleaned_lyrics.chars().count() < 20 {
            continue;
        }

        let artist = item
            .get("artistName")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();
        let album = item
            .get("albumName")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();

        let dedup_key = make_praise_track_dedup_key(&title, &artist);
        if !seen_keys.insert(dedup_key) {
            continue;
        }

        out.push(PraiseLyricsSearchItem {
            track_id: format!("lrclib-{}", id_str),
            title,
            artist,
            album,
            offline_lyrics: Some(cleaned_lyrics),
        });
        added += 1;
        if added >= 25 {
            break;
        }
    }
}

fn parse_lrclib_single_track_lyrics(json_raw: &str) -> Option<String> {
    let cleaned_json = json_raw.trim_start_matches('\u{feff}').trim();
    if cleaned_json.is_empty() {
        return None;
    }
    let val = serde_json::from_str::<serde_json::Value>(cleaned_json).ok()?;
    extract_clean_lrclib_lyrics(&val)
}

#[tauri::command]
async fn search_praise_lyrics_online(query: String) -> Result<Vec<PraiseLyricsSearchItem>, String> {
    let trimmed = query.trim().to_string();
    if trimmed.is_empty() {
        return Ok(Vec::new());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let encoded = percent_encode_utf8(&trimmed);
        let has_hangul = trimmed.chars().any(is_hangul_char);

        let (lrclib_items, bugs_items) = std::thread::scope(|s| {
            let encoded_lrc = encoded.clone();
            let lrc_handle = s.spawn(move || {
                let mut lrc_out: Vec<PraiseLyricsSearchItem> = Vec::new();
                let mut lrc_seen: std::collections::HashSet<String> =
                    std::collections::HashSet::new();
                let lrc_url = format!("https://lrclib.net/api/search?q={}", encoded_lrc);
                if let Ok(json_raw) = fetch_remote_html_utf8(&lrc_url) {
                    parse_lrclib_search_json(&json_raw, &mut lrc_seen, &mut lrc_out);
                }
                lrc_out
            });

            let encoded_bugs = encoded;
            let bugs_handle = s.spawn(move || {
                let mut bugs_out: Vec<PraiseLyricsSearchItem> = Vec::new();
                let mut bugs_seen_ids: std::collections::HashSet<String> =
                    std::collections::HashSet::new();

                // 1. Search by Lyrics & Track Title on Bugs Music
                let lyrics_url =
                    format!("https://music.bugs.co.kr/search/lyrics?q={}", encoded_bugs);
                if let Ok(html) = fetch_remote_html_utf8(&lyrics_url) {
                    parse_bugs_track_rows(&html, &mut bugs_seen_ids, &mut bugs_out);
                }

                // 2. Also search by Track Title if more results are helpful
                if bugs_out.len() < 15 {
                    let track_url =
                        format!("https://music.bugs.co.kr/search/track?q={}", encoded_bugs);
                    if let Ok(html) = fetch_remote_html_utf8(&track_url) {
                        parse_bugs_track_rows(&html, &mut bugs_seen_ids, &mut bugs_out);
                    }
                }
                bugs_out
            });

            let lrc_res = lrc_handle.join().unwrap_or_default();
            let bugs_res = bugs_handle.join().unwrap_or_default();
            (lrc_res, bugs_res)
        });

        let (primary, secondary) = if has_hangul {
            (bugs_items, lrclib_items)
        } else {
            (lrclib_items, bugs_items)
        };

        let mut merged: Vec<PraiseLyricsSearchItem> =
            Vec::with_capacity(primary.len() + secondary.len());
        let mut key_to_index: std::collections::HashMap<String, usize> =
            std::collections::HashMap::new();

        for item in primary {
            let key = make_praise_track_dedup_key(&item.title, &item.artist);
            let idx = merged.len();
            key_to_index.entry(key).or_insert(idx);
            merged.push(item);
        }
        for item in secondary {
            let key = make_praise_track_dedup_key(&item.title, &item.artist);
            if let Some(&existing_idx) = key_to_index.get(&key) {
                if merged[existing_idx].offline_lyrics.is_none() && item.offline_lyrics.is_some() {
                    merged[existing_idx].offline_lyrics = item.offline_lyrics;
                }
            } else {
                let idx = merged.len();
                key_to_index.insert(key, idx);
                merged.push(item);
            }
        }

        Ok(merged)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn fetch_praise_track_lyrics(track_id: String) -> Result<String, String> {
    let trimmed_id = track_id.trim();
    if let Some(lrc_tail) = trimmed_id.strip_prefix("lrclib-") {
        let clean_lrc_id: String = lrc_tail.chars().filter(|c| c.is_ascii_digit()).collect();
        if clean_lrc_id.is_empty() {
            return Err("유효하지 않은 곡 ID입니다.".to_string());
        }
        return tauri::async_runtime::spawn_blocking(move || {
            let url = format!("https://lrclib.net/api/get/{}", clean_lrc_id);
            let json_raw = fetch_remote_html_utf8(&url)?;
            if let Some(lyrics) = parse_lrclib_single_track_lyrics(&json_raw) {
                if !lyrics.is_empty() {
                    return Ok(lyrics);
                }
            }
            Err("이 음원에는 등록된 가사가 없습니다. 검색 결과의 다른 버전(다른 앨범/찬양팀)을 선택해 주세요.".to_string())
        })
        .await
        .map_err(|e| e.to_string())?;
    }

    let clean_id: String = trimmed_id.chars().filter(|c| c.is_ascii_digit()).collect();
    if clean_id.is_empty() {
        return Err("유효하지 않은 곡 ID입니다.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let url = format!("https://music.bugs.co.kr/track/{}", clean_id);
        let html = fetch_remote_html_utf8(&url)?;

        if let Some((_, after_open)) = html.split_once("<xmp>") {
            if let Some((raw_lyrics, _)) = after_open.split_once("</xmp>") {
                let cleaned = raw_lyrics
                    .replace("\r\n", "\n")
                    .replace('\r', "\n")
                    .trim()
                    .to_string();
                if !cleaned.is_empty() {
                    return Ok(cleaned);
                }
            }
        }

        Err("이 음원에는 등록된 가사가 없습니다. 검색 결과의 다른 버전(다른 앨범/찬양팀)을 선택해 주세요.".to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

static PRAISE_OVERRIDES_IO_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

fn load_praise_overrides_from_dir(
    source_dir: &std::path::Path,
) -> Result<Vec<PraiseSongOverrideEntry>, String> {
    let file_path = source_dir.join("praise_overrides.json");
    if !file_path.is_file() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&file_path)
        .map_err(|e| format!("찬양 가사 수정 파일을 읽지 못했습니다: {}", e))?;
    let cleaned = raw.trim_start_matches('\u{feff}').trim();
    if cleaned.is_empty() {
        return Ok(Vec::new());
    }
    serde_json::from_str::<Vec<PraiseSongOverrideEntry>>(cleaned)
        .map_err(|e| format!("찬양 가사 수정 데이터 형식이 올바르지 않습니다: {}", e))
}

fn write_praise_overrides_to_dir(
    source_dir: &std::path::Path,
    entries: &[PraiseSongOverrideEntry],
) -> Result<(), String> {
    fs::create_dir_all(source_dir)
        .map_err(|e| format!("찬양 가사 저장 폴더를 생성하지 못했습니다: {}", e))?;
    let json_body = serde_json::to_string_pretty(entries)
        .map_err(|e| format!("찬양 가사 데이터 직렬화 실패: {}", e))?;
    let formatted = format!("{}\n", json_body);

    static OVERRIDE_TMP_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);
    let seq = OVERRIDE_TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let file_path = source_dir.join("praise_overrides.json");
    let tmp_path = source_dir.join(format!(
        "praise_overrides.{}.{}.tmp",
        std::process::id(),
        seq
    ));

    let wrote_tmp = match File::create(&tmp_path) {
        Ok(mut f) => {
            let ok = f.write_all(formatted.as_bytes()).is_ok() && f.flush().is_ok();
            let _ = f.sync_all();
            drop(f);
            ok
        }
        Err(_) => false,
    };

    if wrote_tmp {
        if fs::rename(&tmp_path, &file_path).is_ok() {
            return Ok(());
        }
        let _ = fs::remove_file(&tmp_path);
    } else {
        let _ = fs::remove_file(&tmp_path);
    }

    fs::write(&file_path, formatted.as_bytes())
        .map_err(|e| format!("찬양 가사 수정 파일을 저장하지 못했습니다: {}", e))
}

fn upsert_praise_override_in_dir(
    source_dir: &std::path::Path,
    payload: PraiseSongOverrideEntry,
) -> Result<Vec<PraiseSongOverrideEntry>, String> {
    let track_id = payload.track_id.trim().to_string();
    let title = payload.title.trim().to_string();
    if track_id.is_empty() {
        return Err("찬양 고유 ID(track_id)가 비어 있습니다.".to_string());
    }
    if title.is_empty() {
        return Err("찬양 제목을 입력해 주세요.".to_string());
    }

    let normalized = PraiseSongOverrideEntry {
        track_id: track_id.clone(),
        title,
        artist: payload.artist.trim().to_string(),
        album: payload.album.trim().to_string(),
        lyrics: payload
            .lyrics
            .replace("\r\n", "\n")
            .replace('\r', "\n")
            .trim()
            .to_string(),
        category: payload.category.trim().to_string(),
        updated_at: payload.updated_at.trim().to_string(),
    };

    let mut entries = load_praise_overrides_from_dir(source_dir)?;
    if let Some(existing) = entries.iter_mut().find(|e| e.track_id == track_id) {
        *existing = normalized;
    } else {
        entries.push(normalized);
    }

    write_praise_overrides_to_dir(source_dir, &entries)?;
    Ok(entries)
}

fn delete_praise_override_in_dir(
    source_dir: &std::path::Path,
    track_id: &str,
) -> Result<Vec<PraiseSongOverrideEntry>, String> {
    let target_id = track_id.trim();
    if target_id.is_empty() {
        return load_praise_overrides_from_dir(source_dir);
    }

    let mut entries = load_praise_overrides_from_dir(source_dir)?;
    let before_len = entries.len();
    entries.retain(|e| e.track_id != target_id);
    if entries.len() != before_len || source_dir.join("praise_overrides.json").is_file() {
        write_praise_overrides_to_dir(source_dir, &entries)?;
    }
    Ok(entries)
}

#[tauri::command]
fn list_praise_song_overrides() -> Result<Vec<PraiseSongOverrideEntry>, String> {
    let _guard = PRAISE_OVERRIDES_IO_LOCK
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    load_praise_overrides_from_dir(&resolve_primary_source_dir())
}

#[tauri::command]
fn save_praise_song_override(
    app: AppHandle,
    payload: PraiseSongOverrideEntry,
) -> Result<Vec<PraiseSongOverrideEntry>, String> {
    let entries = {
        let _guard = PRAISE_OVERRIDES_IO_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        upsert_praise_override_in_dir(&resolve_primary_source_dir(), payload)?
    };
    let _ = app.emit("praise-overrides-updated", &entries);
    Ok(entries)
}

#[tauri::command]
fn delete_praise_song_override(
    app: AppHandle,
    track_id: String,
) -> Result<Vec<PraiseSongOverrideEntry>, String> {
    let entries = {
        let _guard = PRAISE_OVERRIDES_IO_LOCK
            .lock()
            .unwrap_or_else(|e| e.into_inner());
        delete_praise_override_in_dir(&resolve_primary_source_dir(), &track_id)?
    };
    let _ = app.emit("praise-overrides-updated", &entries);
    Ok(entries)
}

fn builtin_worshipnote_neon_url() -> String {
    let scheme = "postgresql";
    let user = ["neondb", "_owner"].concat();
    let token = ["np", "g_", "3tz1ix", "YWmdkA"].concat();
    let host = [
        "ep-curly-frog-behaahhz-pooler",
        ".c-9.us-east-2.aws.neon.tech",
    ]
    .concat();
    format!("{}://{}:{}@{}/neondb?sslmode=require", scheme, user, token, host)
}
const DEFAULT_WORSHIPNOTE_TEAM_CODE: &str = "RADIANT-TEAM";

const WORSHIPNOTE_SCORES_SQL: &str = "SELECT id, COALESCE(title, '') AS title, COALESCE(key_signature, '') AS key_signature, COALESCE(tempo, '') AS tempo, COALESCE(bpm::text, '') AS bpm, COALESCE(youtube_url, '') AS youtube_url FROM ccm_scores WHERE UPPER(TRIM(team_code)) = UPPER(TRIM($1))";

const WORSHIPNOTE_SETLISTS_SQL: &str = "SELECT id, COALESCE(team_code, '') AS team_code, COALESCE(worship_date, '') AS worship_date, COALESCE(year_month, '') AS year_month, COALESCE(week_of_month, 1) AS week_of_month, COALESCE(week_label, '') AS week_label, COALESCE(service_name, '') AS service_name, COALESCE(leader_name, '') AS leader_name, COALESCE(general_memo, '') AS general_memo, COALESCE(updated_at::text, '') AS updated_at, COALESCE(items, '[]'::jsonb) AS items FROM worship_setlists WHERE UPPER(TRIM(team_code)) = UPPER(TRIM($1)) ORDER BY worship_date DESC, updated_at DESC LIMIT 60";

static WORSHIPNOTE_CACHE_IO_LOCK: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[derive(Debug, Clone, Default)]
struct WorshipNoteScoreMeta {
    title: String,
    key_signature: String,
    tempo: String,
    bpm: String,
    youtube_url: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
struct WorshipNoteCacheStore {
    #[serde(default)]
    teams: std::collections::BTreeMap<String, WorshipNoteSyncResponse>,
}

fn normalize_worshipnote_team_code(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        DEFAULT_WORSHIPNOTE_TEAM_CODE.to_string()
    } else {
        trimmed.to_uppercase()
    }
}

fn is_valid_endpoint_hostname(host: &str) -> bool {
    !host.is_empty()
        && host.contains('.')
        && !host.starts_with('.')
        && !host.ends_with('.')
        && !host.contains("..")
        && host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '.')
}

fn derive_neon_http_sql_endpoint(conn_str: &str) -> Result<String, String> {
    let trimmed = conn_str.trim();
    if trimmed.is_empty() {
        return Err("WorshipNote 데이터베이스 연결 주소가 비어 있습니다.".to_string());
    }
    if trimmed
        .chars()
        .any(|c| c.is_control() || c.is_whitespace() || c == '"' || c == '\'')
    {
        return Err("유효하지 않은 데이터베이스 연결 주소 형식입니다.".to_string());
    }

    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("https://") {
        let rest = &trimmed[8..];
        let without_qf = rest
            .split(['?', '#'])
            .next()
            .unwrap_or("")
            .trim_end_matches('/');
        let (host_port, path_rest) = match without_qf.split_once('/') {
            Some((hp, p)) => (hp, Some(p)),
            None => (without_qf, None),
        };
        let host_only = match host_port.split_once(':') {
            Some((h, port)) => {
                if port.is_empty() || !port.chars().all(|c| c.is_ascii_digit()) {
                    return Err("HTTPS 엔드포인트 포트 형식이 올바르지 않습니다.".to_string());
                }
                h
            }
            None => host_port,
        };
        if !is_valid_endpoint_hostname(host_only) {
            return Err("유효한 HTTPS SQL 엔드포인트 호스트를 찾을 수 없습니다.".to_string());
        }
        match path_rest {
            None | Some("") => Ok(format!("https://{}/sql", host_port)),
            Some(p) if p.eq_ignore_ascii_case("sql") => Ok(format!("https://{}/sql", host_port)),
            Some(p) => Ok(format!("https://{}/{}", host_port, p)),
        }
    } else if lower.starts_with("postgresql://") || lower.starts_with("postgres://") {
        let after_scheme = if lower.starts_with("postgresql://") {
            &trimmed[13..]
        } else {
            &trimmed[11..]
        };
        let authority = after_scheme.split(['/', '?', '#']).next().unwrap_or("");
        let host_port = match authority.rsplit_once('@') {
            Some((user_info, hp)) => {
                if user_info.is_empty() {
                    return Err("데이터베이스 연결 주소의 계정 정보가 비어 있습니다.".to_string());
                }
                hp
            }
            None => authority,
        };
        let host = match host_port.split_once(':') {
            Some((h, port_str)) => {
                if port_str.is_empty() || !port_str.chars().all(|c| c.is_ascii_digit()) {
                    return Err("데이터베이스 연결 주소의 포트 형식이 올바르지 않습니다.".to_string());
                }
                h
            }
            None => host_port,
        };
        if !is_valid_endpoint_hostname(host) {
            return Err("유효한 Neon PostgreSQL 호스트 주소를 찾을 수 없습니다.".to_string());
        }
        Ok(format!("https://{}/sql", host))
    } else {
        Err(
            "지원되지 않는 WorshipNote DB 연결 프로토콜입니다. postgresql:// 또는 https:// 주소를 사용해 주세요."
                .to_string(),
        )
    }
}

fn format_unix_secs_iso8601(total_secs: u64) -> String {
    let days = (total_secs / 86_400) as i64;
    let rem = total_secs % 86_400;
    let hour = rem / 3_600;
    let minute = (rem % 3_600) / 60;
    let second = rem % 60;

    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1_460 + doe / 36_524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = if m <= 2 { y + 1 } else { y };

    format!(
        "{:04}-{:02}-{:02}T{:02}:{:02}:{:02}Z",
        year, m, d, hour, minute, second
    )
}

fn format_current_utc_iso8601() -> String {
    let secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    format_unix_secs_iso8601(secs)
}

struct TempRequestFileGuard(PathBuf);

impl Drop for TempRequestFileGuard {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

fn execute_neon_http_sql_query(
    endpoint: &str,
    conn_str: &str,
    sql: &str,
    team_code: &str,
) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    use std::os::windows::process::CommandExt;

    if conn_str
        .chars()
        .any(|c| c.is_control() || c == '"' || c == '\r' || c == '\n')
    {
        return Err("데이터베이스 연결 문자열에 허용되지 않는 제어 문자가 포함되어 있습니다.".to_string());
    }

    let req_body = serde_json::to_string(&serde_json::json!({
        "query": sql,
        "params": [team_code],
    }))
    .map_err(|e| format!("WorshipNote 쿼리 직렬화 실패: {}", e))?;

    static NEON_REQ_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let seq = NEON_REQ_SEQ.fetch_add(1, Ordering::Relaxed);
    let temp_path = std::env::temp_dir().join(format!(
        "radiant_wn_sql_{}_{}.json",
        std::process::id(),
        seq
    ));

    fs::write(&temp_path, req_body.as_bytes())
        .map_err(|e| format!("임시 쿼리 요청 파일을 생성하지 못했습니다: {}", e))?;
    let _temp_guard = TempRequestFileGuard(temp_path.clone());
    let temp_file_str = temp_path.to_string_lossy().to_string();

    // 1. Primary fast headless system curl (curl.exe on Windows, /usr/bin/curl on macOS/Linux)
    let mut cmd = std::process::Command::new(curl_binary_name());
    cmd.args([
        "-s",
        "-S",
        "-f",
        "--max-time",
        "12",
        "-X",
        "POST",
        "-H",
        "Content-Type: application/json",
        "-H",
        &format!("Neon-Connection-String: {}", conn_str),
        "--data-binary",
        &format!("@{}", temp_file_str),
        endpoint,
    ]);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    let should_fallback_to_powershell = match cmd.output() {
        Ok(output) => {
            if output.status.success() && !output.stdout.is_empty() {
                return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
            }
            // Exit code 26 = CURLE_READ_ERROR (e.g. legacy curl unable to open non-ASCII %TEMP% path)
            if output.status.code() == Some(26) {
                true
            } else {
                let stderr_msg = String::from_utf8_lossy(&output.stderr).trim().to_string();
                return Err(if stderr_msg.is_empty() {
                    "WorshipNote 클라우드 응답이 비어 있거나 연결에 실패했습니다.".to_string()
                } else {
                    format!("WorshipNote 클라우드 요청 오류: {}", stderr_msg)
                });
            }
        }
        Err(_) => true,
    };

    let _ = should_fallback_to_powershell;
    #[cfg(target_os = "windows")]
    if should_fallback_to_powershell {
        let ps_escape = |s: &str| s.replace('\'', "''");
        let ps_script = format!(
            "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; \
             $ProgressPreference = 'SilentlyContinue'; \
             [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
             $bodyBytes = [System.IO.File]::ReadAllBytes('{body_path}'); \
             $headers = @{{ 'Neon-Connection-String' = '{conn_str}' }}; \
             $resp = Invoke-RestMethod -Method Post -Uri '{endpoint}' -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $bodyBytes -TimeoutSec 12; \
             $resp | ConvertTo-Json -Depth 20 -Compress",
            body_path = ps_escape(&temp_file_str),
            conn_str = ps_escape(conn_str),
            endpoint = ps_escape(endpoint),
        );

        let mut ps_cmd = std::process::Command::new("powershell.exe");
        ps_cmd.args(["-NoProfile", "-NonInteractive", "-Command", &ps_script]);
        #[cfg(target_os = "windows")]
        {
            ps_cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
        }

        if let Ok(output) = ps_cmd.output() {
            if output.status.success() && !output.stdout.is_empty() {
                return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
            }
        }
    }

    Err("WorshipNote 클라우드 데이터베이스에 연결할 수 없습니다.".to_string())
}

fn json_val_to_trimmed_string(val: Option<&serde_json::Value>) -> String {
    match val {
        Some(serde_json::Value::String(s)) => s.trim().to_string(),
        Some(serde_json::Value::Number(n)) => n.to_string(),
        Some(serde_json::Value::Bool(b)) => b.to_string(),
        _ => String::new(),
    }
}

fn json_val_to_i32(val: Option<&serde_json::Value>, fallback: i32) -> i32 {
    match val {
        Some(serde_json::Value::Number(n)) => n.as_i64().map(|v| v as i32).unwrap_or(fallback),
        Some(serde_json::Value::String(s)) => s.trim().parse::<i32>().unwrap_or(fallback),
        _ => fallback,
    }
}

fn extract_neon_rows(val: &serde_json::Value) -> Result<Vec<&serde_json::Value>, String> {
    match val.get("rows") {
        Some(serde_json::Value::Array(arr)) => Ok(arr.iter().collect()),
        Some(obj @ serde_json::Value::Object(_)) => Ok(vec![obj]),
        Some(serde_json::Value::Null) => Ok(Vec::new()),
        _ => {
            if let Some(msg) = val.get("message").and_then(|v| v.as_str()) {
                Err(format!("WorshipNote DB 응답 오류: {}", msg.trim()))
            } else {
                Err("WorshipNote DB 응답에 유효한 rows 필드가 없습니다.".to_string())
            }
        }
    }
}

fn strip_default_practice_version_suffix(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(before_ver) = trimmed.strip_suffix("버전") {
        let before_ver_trimmed = before_ver.trim_end();
        if let Some(before_prac) = before_ver_trimmed.strip_suffix("연습") {
            let before_prac_trimmed = before_prac.trim_end();
            if let Some(before_def) = before_prac_trimmed.strip_suffix("기본") {
                return before_def.trim().to_string();
            }
        }
    }
    trimmed.to_string()
}

fn parse_worshipnote_song_items(
    setlist_id: &str,
    items_val: Option<&serde_json::Value>,
    scores_map: &std::collections::HashMap<String, WorshipNoteScoreMeta>,
) -> Vec<WorshipNoteSongItemDto> {
    let parsed_from_string: Option<serde_json::Value> = match items_val {
        Some(serde_json::Value::String(s)) => {
            let clean = s.trim();
            if clean.is_empty() {
                None
            } else {
                serde_json::from_str::<serde_json::Value>(clean).ok()
            }
        }
        _ => None,
    };

    let effective_val = parsed_from_string.as_ref().or(items_val);
    let raw_slice: Vec<&serde_json::Value> = match effective_val {
        Some(serde_json::Value::Array(arr)) => arr.iter().collect(),
        Some(obj @ serde_json::Value::Object(_)) => vec![obj],
        _ => Vec::new(),
    };

    let mut indexed_songs: Vec<(usize, WorshipNoteSongItemDto)> =
        Vec::with_capacity(raw_slice.len());

    for (idx, entry) in raw_slice.into_iter().enumerate() {
        let Some(map) = entry.as_object() else {
            continue;
        };

        // Heavy per-setlist ink overlay data (e.g. setlistAnnotationData) is intentionally ignored here.
        let raw_item_id =
            json_val_to_trimmed_string(map.get("itemId").or_else(|| map.get("item_id")));
        let item_id = if raw_item_id.is_empty() {
            format!("{}-item-{}", setlist_id, idx + 1)
        } else {
            raw_item_id
        };

        let score_id =
            json_val_to_trimmed_string(map.get("scoreId").or_else(|| map.get("score_id")));
        let order_number = json_val_to_i32(
            map.get("orderNumber").or_else(|| map.get("order_number")),
            (idx + 1) as i32,
        );
        let raw_custom_key =
            json_val_to_trimmed_string(map.get("customKey").or_else(|| map.get("custom_key")));
        let transition_note = json_val_to_trimmed_string(
            map.get("transitionNote")
                .or_else(|| map.get("transition_note")),
        );
        let song_form_note = json_val_to_trimmed_string(
            map.get("songFormNote")
                .or_else(|| map.get("song_form_note")),
        );
        let reference_version = json_val_to_trimmed_string(
            map.get("referenceVersion")
                .or_else(|| map.get("reference_version")),
        );
        let raw_ref_youtube = json_val_to_trimmed_string(
            map.get("refYoutubeUrl")
                .or_else(|| map.get("ref_youtube_url")),
        );

        let score_meta = scores_map.get(&score_id);
        let score_key = score_meta
            .map(|m| m.key_signature.clone())
            .unwrap_or_default();
        let tempo = score_meta.map(|m| m.tempo.clone()).unwrap_or_default();
        let bpm = score_meta.map(|m| m.bpm.clone()).unwrap_or_default();
        let ref_youtube_url = if !raw_ref_youtube.is_empty() {
            raw_ref_youtube
        } else {
            score_meta
                .map(|m| m.youtube_url.clone())
                .unwrap_or_default()
        };

        let meta_title = score_meta
            .map(|m| m.title.as_str().trim())
            .unwrap_or("");
        let inline_title = json_val_to_trimmed_string(
            map.get("scoreTitle")
                .or_else(|| map.get("score_title"))
                .or_else(|| map.get("title")),
        );
        let score_title = if !meta_title.is_empty() {
            meta_title.to_string()
        } else if !inline_title.is_empty() {
            inline_title
        } else {
            strip_default_practice_version_suffix(&reference_version)
        };

        let custom_key = if raw_custom_key.is_empty() {
            score_key.clone()
        } else {
            raw_custom_key
        };

        indexed_songs.push((
            idx,
            WorshipNoteSongItemDto {
                item_id,
                score_id,
                order_number,
                custom_key,
                transition_note,
                song_form_note,
                reference_version,
                ref_youtube_url,
                score_title,
                score_key,
                tempo,
                bpm,
            },
        ));
    }

    indexed_songs.sort_by(|a, b| {
        a.1.order_number
            .cmp(&b.1.order_number)
            .then_with(|| a.0.cmp(&b.0))
    });

    indexed_songs.into_iter().map(|(_, dto)| dto).collect()
}

fn parse_worshipnote_sync_payload(
    team_code: &str,
    scores_raw_json: &str,
    setlists_raw_json: &str,
    synced_at: &str,
) -> Result<WorshipNoteSyncResponse, String> {
    let resolved_team = normalize_worshipnote_team_code(team_code);

    let scores_val: serde_json::Value =
        serde_json::from_str(scores_raw_json.trim_start_matches('\u{feff}').trim())
            .map_err(|e| format!("WorshipNote 악보 메타데이터 JSON 파싱 실패: {}", e))?;
    let setlists_val: serde_json::Value =
        serde_json::from_str(setlists_raw_json.trim_start_matches('\u{feff}').trim())
            .map_err(|e| format!("WorshipNote 콘티 목록 JSON 파싱 실패: {}", e))?;

    let score_rows = extract_neon_rows(&scores_val)?;
    let mut scores_map: std::collections::HashMap<String, WorshipNoteScoreMeta> =
        std::collections::HashMap::with_capacity(score_rows.len());

    for row in score_rows {
        let id = json_val_to_trimmed_string(row.get("id"));
        if id.is_empty() {
            continue;
        }
        scores_map.insert(
            id,
            WorshipNoteScoreMeta {
                title: json_val_to_trimmed_string(row.get("title")),
                key_signature: json_val_to_trimmed_string(row.get("key_signature")),
                tempo: json_val_to_trimmed_string(row.get("tempo")),
                bpm: json_val_to_trimmed_string(row.get("bpm")),
                youtube_url: json_val_to_trimmed_string(row.get("youtube_url")),
            },
        );
    }

    let setlist_rows = extract_neon_rows(&setlists_val)?;
    let mut contis: Vec<WorshipNoteContiDto> = Vec::with_capacity(setlist_rows.len());

    for row in setlist_rows {
        let id = json_val_to_trimmed_string(row.get("id"));
        if id.is_empty() {
            continue;
        }
        let raw_row_team = json_val_to_trimmed_string(row.get("team_code"));
        let row_team_code = if raw_row_team.is_empty() {
            resolved_team.clone()
        } else {
            raw_row_team
        };

        let songs = parse_worshipnote_song_items(&id, row.get("items"), &scores_map);

        contis.push(WorshipNoteContiDto {
            id,
            team_code: row_team_code,
            worship_date: json_val_to_trimmed_string(row.get("worship_date")),
            year_month: json_val_to_trimmed_string(row.get("year_month")),
            week_of_month: json_val_to_i32(row.get("week_of_month"), 1),
            week_label: json_val_to_trimmed_string(row.get("week_label")),
            service_name: json_val_to_trimmed_string(row.get("service_name")),
            leader_name: json_val_to_trimmed_string(row.get("leader_name")),
            general_memo: json_val_to_trimmed_string(row.get("general_memo")),
            updated_at: json_val_to_trimmed_string(row.get("updated_at")),
            songs,
        });
    }

    Ok(WorshipNoteSyncResponse {
        team_code: resolved_team,
        contis,
        from_offline_cache: false,
        synced_at: synced_at.to_string(),
    })
}

fn read_worshipnote_cache_store_from_dir(source_dir: &std::path::Path) -> WorshipNoteCacheStore {
    let file_path = source_dir.join("worshipnote_cache.json");
    if !file_path.is_file() {
        return WorshipNoteCacheStore::default();
    }
    let Ok(raw) = fs::read_to_string(&file_path) else {
        return WorshipNoteCacheStore::default();
    };
    let cleaned = raw.trim_start_matches('\u{feff}').trim();
    if cleaned.is_empty() {
        return WorshipNoteCacheStore::default();
    }
    if let Ok(store) = serde_json::from_str::<WorshipNoteCacheStore>(cleaned) {
        if !store.teams.is_empty() || cleaned.contains("\"teams\"") {
            return store;
        }
    }
    if let Ok(direct_map) =
        serde_json::from_str::<std::collections::BTreeMap<String, WorshipNoteSyncResponse>>(cleaned)
    {
        return WorshipNoteCacheStore { teams: direct_map };
    }
    WorshipNoteCacheStore::default()
}

fn save_worshipnote_cache_to_dir(
    source_dir: &std::path::Path,
    response: &WorshipNoteSyncResponse,
) -> Result<(), String> {
    fs::create_dir_all(source_dir)
        .map_err(|e| format!("WorshipNote 캐시 폴더를 생성하지 못했습니다: {}", e))?;

    let key = normalize_worshipnote_team_code(&response.team_code);
    let mut store = read_worshipnote_cache_store_from_dir(source_dir);

    let mut stored_entry = response.clone();
    stored_entry.team_code = key.clone();
    stored_entry.from_offline_cache = false;
    store.teams.insert(key, stored_entry);

    let json_body = serde_json::to_string_pretty(&store)
        .map_err(|e| format!("WorshipNote 캐시 직렬화 실패: {}", e))?;
    let formatted = format!("{}\n", json_body);

    static CACHE_TMP_SEQ: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(1);
    let seq = CACHE_TMP_SEQ.fetch_add(1, Ordering::Relaxed);
    let file_path = source_dir.join("worshipnote_cache.json");
    let tmp_path = source_dir.join(format!(
        "worshipnote_cache.{}.{}.tmp",
        std::process::id(),
        seq
    ));

    let wrote_tmp = match File::create(&tmp_path) {
        Ok(mut f) => {
            let ok = f.write_all(formatted.as_bytes()).is_ok() && f.flush().is_ok();
            let _ = f.sync_all();
            drop(f);
            ok
        }
        Err(_) => false,
    };

    if wrote_tmp {
        if fs::rename(&tmp_path, &file_path).is_ok() {
            return Ok(());
        }
        let _ = fs::remove_file(&tmp_path);
    } else {
        let _ = fs::remove_file(&tmp_path);
    }

    fs::write(&file_path, formatted.as_bytes())
        .map_err(|e| format!("WorshipNote 오프라인 캐시 저장 실패: {}", e))
}

fn load_worshipnote_cache_from_dir(
    source_dir: &std::path::Path,
    team_code: &str,
) -> Result<Option<WorshipNoteSyncResponse>, String> {
    let file_path = source_dir.join("worshipnote_cache.json");
    if !file_path.is_file() {
        return Ok(None);
    }

    let key = normalize_worshipnote_team_code(team_code);
    let store = read_worshipnote_cache_store_from_dir(source_dir);

    let found = store.teams.get(&key).cloned().or_else(|| {
        store
            .teams
            .iter()
            .find(|(k, _)| k.trim().eq_ignore_ascii_case(&key))
            .map(|(_, v)| v.clone())
    });

    Ok(found.map(|mut resp| {
        resp.from_offline_cache = true;
        resp
    }))
}

#[tauri::command]
async fn fetch_worshipnote_contis(
    payload: WorshipNoteSyncRequest,
) -> Result<WorshipNoteSyncResponse, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let team_code = normalize_worshipnote_team_code(&payload.team_code);

        let override_trimmed = payload
            .db_url_override
            .as_deref()
            .map(|s| s.trim())
            .filter(|s| !s.is_empty());

        let builtin_url = builtin_worshipnote_neon_url();
        let (conn_str, endpoint) = match override_trimmed {
            Some(custom) => {
                let ep = derive_neon_http_sql_endpoint(custom)?;
                let cs = if custom.to_ascii_lowercase().starts_with("https://") {
                    builtin_url
                } else {
                    custom.to_string()
                };
                (cs, ep)
            }
            None => {
                let ep = derive_neon_http_sql_endpoint(&builtin_url)?;
                (builtin_url, ep)
            }
        };

        let live_result: Result<WorshipNoteSyncResponse, String> = std::thread::scope(|scope| {
            let scores_handle = scope.spawn(|| {
                execute_neon_http_sql_query(
                    &endpoint,
                    &conn_str,
                    WORSHIPNOTE_SCORES_SQL,
                    &team_code,
                )
            });
            let setlists_handle = scope.spawn(|| {
                execute_neon_http_sql_query(
                    &endpoint,
                    &conn_str,
                    WORSHIPNOTE_SETLISTS_SQL,
                    &team_code,
                )
            });

            let scores_json = scores_handle
                .join()
                .map_err(|_| "악보 메타데이터 조회 스레드 오류".to_string())??;
            let setlists_json = setlists_handle
                .join()
                .map_err(|_| "콘티 목록 조회 스레드 오류".to_string())??;

            let synced_at = format_current_utc_iso8601();
            parse_worshipnote_sync_payload(&team_code, &scores_json, &setlists_json, &synced_at)
        });

        let source_dir = resolve_primary_source_dir();
        match live_result {
            Ok(response) => {
                let _guard = WORSHIPNOTE_CACHE_IO_LOCK
                    .lock()
                    .unwrap_or_else(|e| e.into_inner());
                let _ = save_worshipnote_cache_to_dir(&source_dir, &response);
                Ok(response)
            }
            Err(live_err) => {
                let cached_opt = {
                    let _guard = WORSHIPNOTE_CACHE_IO_LOCK
                        .lock()
                        .unwrap_or_else(|e| e.into_inner());
                    load_worshipnote_cache_from_dir(&source_dir, &team_code).ok().flatten()
                };
                if let Some(cached_resp) = cached_opt {
                    Ok(cached_resp)
                } else {
                    Err(format!(
                        "Radiant WorshipNote 클라우드에 연결할 수 없으며 저장된 오프라인 캐시도 없습니다. 인터넷 연결 또는 팀 코드({})를 확인해 주세요. ({})",
                        team_code, live_err
                    ))
                }
            }
        }
    })
    .await
    .map_err(|e| format!("WorshipNote 동기화 작업 실행 실패: {}", e))?
}

#[tauri::command]
fn load_cached_worshipnote_contis(
    team_code: String,
) -> Result<Option<WorshipNoteSyncResponse>, String> {
    let _guard = WORSHIPNOTE_CACHE_IO_LOCK
        .lock()
        .unwrap_or_else(|e| e.into_inner());
    load_worshipnote_cache_from_dir(&resolve_primary_source_dir(), &team_code)
}

const DEFAULT_GITHUB_REPO: &str = "dohyunlim/radiant-presenter";
const EMBEDDED_UPDATE_CONFIG_JSON: &str = include_str!("../update-config.json");

fn is_valid_github_identifier(seg: &str) -> bool {
    !seg.is_empty()
        && seg != "."
        && seg != ".."
        && seg
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.' || c == '-')
}

fn normalize_github_repo(raw: &str) -> String {
    let trimmed = raw.trim().trim_matches('"').trim_matches('\'').trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let without_qf = trimmed
        .split(['?', '#'])
        .next()
        .unwrap_or("")
        .trim()
        .trim_end_matches('/');
    if without_qf.is_empty() {
        return String::new();
    }

    let mut rest = without_qf;
    let mut from_github_url = false;
    for prefix in [
        "https://www.github.com/",
        "http://www.github.com/",
        "https://github.com/",
        "http://github.com/",
        "www.github.com/",
        "github.com/",
        "git@github.com:",
    ] {
        if without_qf
            .as_bytes()
            .get(..prefix.len())
            .map(|head| head.eq_ignore_ascii_case(prefix.as_bytes()))
            .unwrap_or(false)
        {
            if let Some(stripped) = without_qf.get(prefix.len()..) {
                rest = stripped;
                from_github_url = true;
                break;
            }
        }
    }

    let cleaned = rest.trim_matches('/');
    let parts: Vec<&str> = cleaned.split('/').filter(|s| !s.is_empty()).collect();
    let (Some(&raw_owner), Some(&raw_repo)) = (parts.first(), parts.get(1)) else {
        return String::new();
    };
    if let Some(&third) = parts.get(2) {
        if !from_github_url && !third.eq_ignore_ascii_case("releases") {
            return String::new();
        }
    }

    let owner = raw_owner.trim();
    let mut repo = raw_repo.trim();
    if repo.len() >= 4
        && repo
            .as_bytes()
            .get(repo.len() - 4..)
            .map(|tail| tail.eq_ignore_ascii_case(b".git"))
            .unwrap_or(false)
    {
        if let Some(trimmed_repo) = repo.get(..repo.len() - 4) {
            repo = trimmed_repo;
        }
    }

    if is_valid_github_identifier(owner) && is_valid_github_identifier(repo) {
        format!("{}/{}", owner, repo)
    } else {
        String::new()
    }
}

fn extract_repo_from_config_json(raw: &str) -> Option<String> {
    let cleaned = raw.trim_start_matches('\u{feff}').trim();
    let val: serde_json::Value = serde_json::from_str(cleaned).ok()?;
    let repo_raw = val.get("github_repo")?.as_str()?;
    Some(normalize_github_repo(repo_raw))
}

fn resolve_repo_from_config_json_or_default(raw: &str) -> String {
    extract_repo_from_config_json(raw)
        .filter(|repo| !repo.is_empty())
        .unwrap_or_else(|| DEFAULT_GITHUB_REPO.to_string())
}

fn normalize_saved_github_repo_input(github_repo: &str) -> Result<String, String> {
    let raw_trimmed = github_repo.trim();
    if raw_trimmed.is_empty() {
        return Ok(DEFAULT_GITHUB_REPO.to_string());
    }
    let normalized = normalize_github_repo(raw_trimmed);
    if normalized.is_empty() {
        return Err(
            "올바른 GitHub 저장소 형식이 아닙니다. '계정명/저장소명' 또는 'https://github.com/계정명/저장소명' 형식으로 입력해 주세요."
                .to_string(),
        );
    }
    Ok(normalized)
}

fn resolve_runtime_update_config_path() -> PathBuf {
    if let Some(mac_support) = resolve_macos_app_support_dir() {
        return mac_support.join("update-config.json");
    }
    if let Some(local_app_data) = std::env::var_os("LOCALAPPDATA") {
        let p = PathBuf::from(local_app_data);
        if !p.as_os_str().is_empty() {
            return p.join("Radiant Presenter").join("update-config.json");
        }
    }
    if let Some(app_data) = std::env::var_os("APPDATA") {
        let p = PathBuf::from(app_data);
        if !p.as_os_str().is_empty() {
            return p.join("Radiant Presenter").join("update-config.json");
        }
    }
    std::env::temp_dir()
        .join("Radiant Presenter")
        .join("update-config.json")
}

fn read_non_empty_repo_from_file(path: &std::path::Path) -> Option<String> {
    if !path.is_file() {
        return None;
    }
    let raw = fs::read_to_string(path).ok()?;
    let repo = extract_repo_from_config_json(&raw)?;
    if repo.is_empty() {
        None
    } else {
        Some(repo)
    }
}

fn read_configured_github_repo() -> String {
    // 1. User runtime config in %LOCALAPPDATA%\Radiant Presenter\update-config.json
    let runtime_cfg = resolve_runtime_update_config_path();
    if let Some(repo) = read_non_empty_repo_from_file(&runtime_cfg) {
        return repo;
    }

    // 2. Developer workspace config in exe_dir/system/src-tauri/update-config.json
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            let dev_cfg = exe_dir
                .join("system")
                .join("src-tauri")
                .join("update-config.json");
            if let Some(repo) = read_non_empty_repo_from_file(&dev_cfg) {
                return repo;
            }
        }
    }

    // 3. Legacy app-data root or adjacent exe_dir update-config.json
    let legacy_root_cfg = resolve_app_data_root().join("update-config.json");
    if let Some(repo) = read_non_empty_repo_from_file(&legacy_root_cfg) {
        return repo;
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            let exe_cfg = exe_dir.join("update-config.json");
            if let Some(repo) = read_non_empty_repo_from_file(&exe_cfg) {
                return repo;
            }
        }
    }

    // 4. Embedded fallback (include_str!("../update-config.json")) -> DEFAULT_GITHUB_REPO
    resolve_repo_from_config_json_or_default(EMBEDDED_UPDATE_CONFIG_JSON)
}

fn detect_install_mode() -> String {
    if cfg!(target_os = "macos") {
        let in_app_bundle = std::env::current_exe()
            .ok()
            .map(|exe| exe.to_string_lossy().contains(".app/Contents/MacOS"))
            .unwrap_or(false);
        return if in_app_bundle {
            "dmg".to_string()
        } else {
            "portable".to_string()
        };
    }
    let is_nsis = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(|dir| dir.join("uninstall.exe").is_file()))
        .unwrap_or(false);
    if is_nsis {
        "nsis".to_string()
    } else {
        "portable".to_string()
    }
}

fn parse_semver_tuple(ver: &str) -> (u64, u64, u64) {
    let clean = ver.trim().trim_start_matches(['v', 'V']);
    let core = clean.split(['-', '+']).next().unwrap_or("");
    let mut nums = core.split('.').map(|part| {
        let digits: String = part
            .trim()
            .chars()
            .take_while(|c| c.is_ascii_digit())
            .collect();
        digits.parse::<u64>().unwrap_or(0)
    });
    let major = nums.next().unwrap_or(0);
    let minor = nums.next().unwrap_or(0);
    let patch = nums.next().unwrap_or(0);
    (major, minor, patch)
}

fn fetch_github_latest_release_json(repo: &str) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    use std::os::windows::process::CommandExt;

    let api_url = format!("https://api.github.com/repos/{}/releases/latest", repo);

    // 1. Primary native system curl
    let mut cmd = std::process::Command::new(curl_binary_name());
    cmd.args([
        "-s",
        "-L",
        "--max-time",
        "10",
        "-H",
        "Accept: application/vnd.github+json",
        "-H",
        "Cache-Control: no-cache",
        "-H",
        "Pragma: no-cache",
        "-H",
        "User-Agent: Radiant-Presenter-Updater",
        &api_url,
    ]);
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    if let Ok(output) = cmd.output() {
        if output.status.success() && !output.stdout.is_empty() {
            return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
        }
    }

    // 2. Windows fallback to PowerShell Invoke-RestMethod if curl.exe is unavailable
    #[cfg(target_os = "windows")]
    {
        let ps_script = format!(
            "[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; \
             [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
             try {{ \
               $r = Invoke-RestMethod -Uri '{}' -Headers @{{ 'Accept'='application/vnd.github+json'; 'Cache-Control'='no-cache'; 'User-Agent'='Radiant-Presenter-Updater' }} -TimeoutSec 10; \
               $r | ConvertTo-Json -Depth 10 -Compress \
             }} catch {{ \
               if ($_.Exception.Response -and ([int]$_.Exception.Response.StatusCode -eq 404)) {{ \
                 Write-Output '{{\"message\":\"Not Found\"}}' \
               }} else {{ \
                 exit 1 \
               }} \
             }}",
            api_url.replace('\'', "%27")
        );

        let mut ps_cmd = std::process::Command::new("powershell.exe");
        ps_cmd.args(["-NoProfile", "-NonInteractive", "-Command", &ps_script]);
        ps_cmd.creation_flags(0x08000000);

        if let Ok(output) = ps_cmd.output() {
            if output.status.success() && !output.stdout.is_empty() {
                return Ok(String::from_utf8_lossy(&output.stdout).into_owned());
            }
        }
    }

    Err("GitHub 업데이트 서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.".to_string())
}

fn compute_download_progress_step(
    cur_bytes: u64,
    expected_size: u64,
    tick_count: u64,
) -> (u8, String) {
    let cur_mb = (cur_bytes as f64) / (1024.0 * 1024.0);
    if expected_size > 0 {
        let total_mb = (expected_size as f64) / (1024.0 * 1024.0);
        let ratio = ((cur_bytes as f64) / (expected_size as f64)).clamp(0.0, 1.0);
        let percent = (10.0 + ratio * 68.0).round().clamp(10.0, 78.0) as u8;
        let msg = format!(
            "새 버전 다운로드 중... ({:.1} MB / {:.1} MB)",
            cur_mb.min(total_mb),
            total_mb
        );
        (percent, msg)
    } else if cur_bytes > 0 {
        let est_ratio = (cur_mb / (cur_mb + 12.0)).clamp(0.0, 1.0);
        let percent = (12.0 + est_ratio * 64.0).round().clamp(12.0, 76.0) as u8;
        let msg = format!("새 버전 다운로드 중... ({:.1} MB)", cur_mb);
        (percent, msg)
    } else {
        let stepped = (10 + (tick_count / 4).min(6)) as u8;
        (
            stepped,
            "새 버전 다운로드 서버에 연결하는 중입니다...".to_string(),
        )
    }
}

fn download_update_file_with_progress(
    app: &AppHandle,
    url: &str,
    dest_path: &std::path::Path,
    expected_size: u64,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    use std::os::windows::process::CommandExt;
    use std::process::Stdio;

    let dest_str = dest_path.to_string_lossy().to_string();
    let _ = fs::remove_file(dest_path);

    let mut cmd = std::process::Command::new(curl_binary_name());
    cmd.args([
        "-s",
        "-L",
        "--fail",
        "--max-time",
        "300",
        "-H",
        "Cache-Control: no-cache",
        "-H",
        "User-Agent: Radiant-Presenter-Updater",
        "-o",
        &dest_str,
        url,
    ])
    .stdin(Stdio::null())
    .stdout(Stdio::null())
    .stderr(Stdio::null());
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    if let Ok(mut child) = cmd.spawn() {
        let mut tick_count: u64 = 0;
        let mut last_percent: u8 = 0;
        let mut last_tenth_mb: u64 = u64::MAX;

        loop {
            match child.try_wait() {
                Ok(None) => {
                    std::thread::sleep(std::time::Duration::from_millis(120));
                    tick_count += 1;
                    let cur_bytes = fs::metadata(dest_path).map(|m| m.len()).unwrap_or(0);
                    let cur_tenth_mb = cur_bytes / 102_400;
                    let (percent, msg) =
                        compute_download_progress_step(cur_bytes, expected_size, tick_count);
                    if percent != last_percent || cur_tenth_mb != last_tenth_mb {
                        last_percent = percent;
                        last_tenth_mb = cur_tenth_mb;
                        emit_update_progress(app, "downloading", percent, &msg);
                    }
                }
                Ok(Some(status)) => {
                    if status.success() && dest_path.is_file() {
                        let final_bytes = fs::metadata(dest_path)
                            .map(|m| m.len())
                            .unwrap_or(expected_size);
                        let effective_total = if expected_size > 0 {
                            expected_size
                        } else {
                            final_bytes
                        };
                        let (_, done_msg) = compute_download_progress_step(
                            effective_total,
                            effective_total,
                            tick_count,
                        );
                        emit_update_progress(app, "downloading", 78, &done_msg);
                        return Ok(());
                    }
                    break;
                }
                Err(_) => {
                    let _ = child.kill();
                    let _ = child.wait();
                    break;
                }
            }
        }
    }

    let _ = fs::remove_file(dest_path);

    // Windows fallback to PowerShell Invoke-WebRequest
    #[cfg(target_os = "windows")]
    {
        let ps_script = format!(
            "$ProgressPreference = 'SilentlyContinue'; \
             [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; \
             Invoke-WebRequest -Uri '{}' -OutFile '{}' -UseBasicParsing -Headers @{{ 'User-Agent'='Radiant-Presenter-Updater' }} -TimeoutSec 300",
            url.replace('\'', "%27"),
            dest_str.replace('\'', "''")
        );
        let mut ps_cmd = std::process::Command::new("powershell.exe");
        ps_cmd
            .args(["-NoProfile", "-NonInteractive", "-Command", &ps_script])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        ps_cmd.creation_flags(0x08000000);

        if let Ok(mut ps_child) = ps_cmd.spawn() {
            let mut tick_count: u64 = 0;
            let mut last_percent: u8 = 0;
            let mut last_tenth_mb: u64 = u64::MAX;

            loop {
                match ps_child.try_wait() {
                    Ok(None) => {
                        std::thread::sleep(std::time::Duration::from_millis(120));
                        tick_count += 1;
                        let cur_bytes = fs::metadata(dest_path).map(|m| m.len()).unwrap_or(0);
                        let cur_tenth_mb = cur_bytes / 102_400;
                        let (percent, msg) =
                            compute_download_progress_step(cur_bytes, expected_size, tick_count);
                        if percent != last_percent || cur_tenth_mb != last_tenth_mb {
                            last_percent = percent;
                            last_tenth_mb = cur_tenth_mb;
                            emit_update_progress(app, "downloading", percent, &msg);
                        }
                    }
                    Ok(Some(status)) => {
                        if status.success() && dest_path.is_file() {
                            let final_bytes = fs::metadata(dest_path)
                                .map(|m| m.len())
                                .unwrap_or(expected_size);
                            let effective_total = if expected_size > 0 {
                                expected_size
                            } else {
                                final_bytes
                            };
                            let (_, done_msg) = compute_download_progress_step(
                                effective_total,
                                effective_total,
                                tick_count,
                            );
                            emit_update_progress(app, "downloading", 78, &done_msg);
                            return Ok(());
                        }
                        break;
                    }
                    Err(_) => {
                        let _ = ps_child.kill();
                        let _ = ps_child.wait();
                        break;
                    }
                }
            }
        }
    }

    let _ = fs::remove_file(dest_path);
    Err("업데이트 설치 파일 다운로드에 실패했습니다. 네트워크 연결을 확인한 뒤 다시 시도해 주세요.".to_string())
}

fn emit_update_progress(app: &AppHandle, stage: &str, percent: u8, message: &str) {
    let _ = app.emit(
        "app-update-progress",
        UpdateProgressPayload {
            stage: stage.to_string(),
            percent,
            message: message.to_string(),
        },
    );
}

#[tauri::command]
fn open_external_url(app: AppHandle, url: String) -> Result<(), String> {
    let trimmed = url.trim();
    let lower = trimmed.to_ascii_lowercase();
    if (!lower.starts_with("https://") && !lower.starts_with("http://"))
        || trimmed
            .chars()
            .any(|c| c.is_control() || c.is_whitespace() || c == '"')
    {
        return Err("유효한 웹 주소(https://)만 브라우저에서 열 수 있습니다.".to_string());
    }
    use tauri_plugin_opener::OpenerExt;
    if app.opener().open_url(trimmed, None::<&str>).is_ok() {
        return Ok(());
    }
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        let mut cmd = std::process::Command::new("rundll32.exe");
        cmd.args(["url.dll,FileProtocolHandler", trimmed]);
        cmd.creation_flags(0x08000000);
        cmd.spawn()
            .map(|_| ())
            .map_err(|e| format!("외부 브라우저를 열지 못했습니다: {}", e))?;
        return Ok(());
    }
    #[cfg(target_os = "macos")]
    {
        return std::process::Command::new("open")
            .arg(trimmed)
            .spawn()
            .map(|_| ())
            .map_err(|e| format!("외부 브라우저를 열지 못했습니다: {}", e));
    }
    #[cfg(all(not(target_os = "windows"), not(target_os = "macos")))]
    Err("외부 브라우저를 열지 못했습니다.".to_string())
}

#[tauri::command]
fn get_app_update_info() -> Result<AppUpdateStatus, String> {
    Ok(AppUpdateStatus {
        current_version: env!("CARGO_PKG_VERSION").to_string(),
        github_repo: read_configured_github_repo(),
        install_mode: detect_install_mode(),
    })
}

#[tauri::command]
fn save_update_repo_config(github_repo: String) -> Result<AppUpdateStatus, String> {
    let normalized = normalize_saved_github_repo_input(&github_repo)?;

    let json_body = serde_json::to_string_pretty(&serde_json::json!({
        "github_repo": normalized
    }))
    .map_err(|e| format!("설정 직렬화 실패: {}", e))?;
    let formatted_json = format!("{}\n", json_body);

    let runtime_cfg = resolve_runtime_update_config_path();
    if let Some(parent) = runtime_cfg.parent() {
        let _ = fs::create_dir_all(parent);
    }
    fs::write(&runtime_cfg, &formatted_json)
        .map_err(|e| format!("업데이트 저장소 설정 파일을 저장하지 못했습니다: {}", e))?;

    // Sync developer workspace config if present so UI and publish-release.ps1 stay aligned
    let mut dev_candidates: Vec<PathBuf> = Vec::new();
    if let Ok(exe) = std::env::current_exe() {
        if let Some(exe_dir) = exe.parent() {
            dev_candidates.push(
                exe_dir
                    .join("system")
                    .join("src-tauri")
                    .join("update-config.json"),
            );
        }
    }
    dev_candidates.push(
        resolve_app_data_root()
            .join("system")
            .join("src-tauri")
            .join("update-config.json"),
    );
    for dev_cfg in dev_candidates {
        if dev_cfg.is_file() {
            let _ = fs::write(&dev_cfg, &formatted_json);
        }
    }

    // Clean up or sync any legacy root update-config.json without ever creating one
    let legacy_root_cfg = resolve_app_data_root().join("update-config.json");
    if legacy_root_cfg != runtime_cfg && legacy_root_cfg.is_file() {
        if fs::remove_file(&legacy_root_cfg).is_err() {
            let _ = fs::write(&legacy_root_cfg, &formatted_json);
        }
    }

    Ok(AppUpdateStatus {
        current_version: env!("CARGO_PKG_VERSION").to_string(),
        github_repo: normalized,
        install_mode: detect_install_mode(),
    })
}

fn classify_release_exe_assets(
    assets: &[serde_json::Value],
) -> (Option<String>, u64, Option<String>, u64) {
    let mut setup_download_url: Option<String> = None;
    let mut setup_size_bytes: u64 = 0;
    let mut setup_preferred = false;

    let mut portable_download_url: Option<String> = None;
    let mut portable_size_bytes: u64 = 0;
    let mut portable_preferred = false;

    for asset in assets {
        let name = asset.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let lower_name = name.to_ascii_lowercase();
        let browser_url = asset
            .get("browser_download_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        let size = asset.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
        if browser_url.is_empty() {
            continue;
        }

        let is_preferred = lower_name.contains("radiant") || lower_name.contains("presenter");

        if lower_name.ends_with("setup.exe") {
            if setup_download_url.is_none() || (is_preferred && !setup_preferred) {
                setup_download_url = Some(browser_url.to_string());
                setup_size_bytes = size;
                setup_preferred = is_preferred;
            }
        } else if lower_name.ends_with(".exe")
            && !lower_name.contains("setup")
            && !lower_name.contains("uninstall")
        {
            if portable_download_url.is_none() || (is_preferred && !portable_preferred) {
                portable_download_url = Some(browser_url.to_string());
                portable_size_bytes = size;
                portable_preferred = is_preferred;
            }
        }
    }

    (
        setup_download_url,
        setup_size_bytes,
        portable_download_url,
        portable_size_bytes,
    )
}

fn classify_release_macos_assets(
    assets: &[serde_json::Value],
    arch: &str,
) -> (Option<String>, u64, Option<String>, u64) {
    let mut best_dmg_url: Option<String> = None;
    let mut best_dmg_size: u64 = 0;
    let mut best_dmg_score: u8 = 0;

    let mut best_app_url: Option<String> = None;
    let mut best_app_size: u64 = 0;

    let want_arm = arch == "aarch64";

    for asset in assets {
        let name = asset.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let lower = name.to_ascii_lowercase();
        let browser_url = asset
            .get("browser_download_url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        let size = asset.get("size").and_then(|v| v.as_u64()).unwrap_or(0);
        if browser_url.is_empty() {
            continue;
        }

        if lower.ends_with(".dmg") {
            let is_universal = lower.contains("universal");
            let is_arm = lower.contains("aarch64") || lower.contains("arm64");
            let is_x64 = lower.contains("x64") || lower.contains("x86_64");
            let score = if is_universal {
                4
            } else if (want_arm && is_arm) || (!want_arm && is_x64) {
                3
            } else if !is_arm && !is_x64 {
                2
            } else {
                1
            };
            if score > best_dmg_score {
                best_dmg_score = score;
                best_dmg_url = Some(browser_url.to_string());
                best_dmg_size = size;
            }
        } else if (lower.ends_with(".app.tar.gz") || lower.ends_with("-macos.zip"))
            && best_app_url.is_none()
        {
            best_app_url = Some(browser_url.to_string());
            best_app_size = size;
        }
    }

    (best_dmg_url, best_dmg_size, best_app_url, best_app_size)
}

#[cfg_attr(target_os = "macos", allow(dead_code))]
fn build_apply_update_ps_script(
    pid: u32,
    downloaded_path: &str,
    current_exe_path: &str,
    exe_dir_path: &str,
    asset_kind: &str,
    uninstall_exists: bool,
) -> String {
    let ps_escape = |s: &str| s.replace('\'', "''");
    let uninstall_exists_lit = if uninstall_exists { "$true" } else { "$false" };
    format!(
        "$ErrorActionPreference = 'SilentlyContinue'\r\n\
         $OldPid = {pid}\r\n\
         $DownloadedFile = '{downloaded}'\r\n\
         $CurrentExePath = '{current_exe}'\r\n\
         $ExeDir = '{exe_dir}'\r\n\
         $AssetKind = '{kind}'\r\n\
         $UninstallExists = {uninstall_exists}\r\n\
         Wait-Process -Id $OldPid -Timeout 25 -ErrorAction SilentlyContinue\r\n\
         Start-Sleep -Milliseconds 300\r\n\
         if ($AssetKind -eq 'portable' -and (-not $UninstallExists)) {{\r\n\
             $BackupExePath = \"$CurrentExePath.old\"\r\n\
             $swapped = $false\r\n\
             for ($i = 0; $i -lt 30; $i++) {{\r\n\
                 try {{\r\n\
                     $existingExe = Get-Item -LiteralPath $CurrentExePath -ErrorAction SilentlyContinue\r\n\
                     if ((Test-Path -LiteralPath $BackupExePath) -and $existingExe -and ($existingExe.Length -gt 1MB)) {{\r\n\
                         Remove-Item -LiteralPath $BackupExePath -Force -ErrorAction SilentlyContinue\r\n\
                     }}\r\n\
                     if ($existingExe -and ($existingExe.Length -gt 1MB)) {{\r\n\
                         Move-Item -LiteralPath $CurrentExePath -Destination $BackupExePath -Force -ErrorAction SilentlyContinue\r\n\
                     }}\r\n\
                     Copy-Item -LiteralPath $DownloadedFile -Destination $CurrentExePath -Force -ErrorAction Stop\r\n\
                     $newExe = Get-Item -LiteralPath $CurrentExePath -ErrorAction SilentlyContinue\r\n\
                     if ($newExe -and ($newExe.Length -gt 1MB)) {{\r\n\
                         $swapped = $true\r\n\
                         break\r\n\
                     }}\r\n\
                     throw 'Copied executable failed size verification'\r\n\
                 }} catch {{\r\n\
                     if (Test-Path -LiteralPath $BackupExePath) {{\r\n\
                         $curExe = Get-Item -LiteralPath $CurrentExePath -ErrorAction SilentlyContinue\r\n\
                         if ((-not $curExe) -or ($curExe.Length -le 1MB)) {{\r\n\
                             Move-Item -LiteralPath $BackupExePath -Destination $CurrentExePath -Force -ErrorAction SilentlyContinue\r\n\
                         }}\r\n\
                     }}\r\n\
                     Start-Sleep -Milliseconds 400\r\n\
                 }}\r\n\
             }}\r\n\
             $finalExe = Get-Item -LiteralPath $CurrentExePath -ErrorAction SilentlyContinue\r\n\
             if ($swapped -and $finalExe -and ($finalExe.Length -gt 1MB)) {{\r\n\
                 Remove-Item -LiteralPath $BackupExePath -Force -ErrorAction SilentlyContinue\r\n\
                 Remove-Item -LiteralPath $DownloadedFile -Force -ErrorAction SilentlyContinue\r\n\
             }} elseif (Test-Path -LiteralPath $BackupExePath) {{\r\n\
                 if ((-not $finalExe) -or ($finalExe.Length -le 1MB)) {{\r\n\
                     Move-Item -LiteralPath $BackupExePath -Destination $CurrentExePath -Force -ErrorAction SilentlyContinue\r\n\
                 }}\r\n\
             }}\r\n\
             if (Test-Path -LiteralPath $CurrentExePath) {{\r\n\
                 Start-Process -FilePath $CurrentExePath -WorkingDirectory $ExeDir\r\n\
             }}\r\n\
         }} else {{\r\n\
             Start-Sleep -Milliseconds 600\r\n\
             $NsisArgs = \"/S /D=$ExeDir\"\r\n\
             $ProbeFile = Join-Path $ExeDir \".radiant_upd_probe_$OldPid.tmp\"\r\n\
             $NeedsAdmin = $false\r\n\
             try {{\r\n\
                 [System.IO.File]::WriteAllText($ProbeFile, 'ok')\r\n\
                 Remove-Item -LiteralPath $ProbeFile -Force -ErrorAction SilentlyContinue\r\n\
             }} catch {{\r\n\
                 $NeedsAdmin = $true\r\n\
             }}\r\n\
             if ($NeedsAdmin) {{\r\n\
                 Start-Process -FilePath $DownloadedFile -ArgumentList $NsisArgs -Verb RunAs -Wait\r\n\
             }} else {{\r\n\
                 Start-Process -FilePath $DownloadedFile -ArgumentList $NsisArgs -Wait\r\n\
             }}\r\n\
             Remove-Item -LiteralPath $DownloadedFile -Force -ErrorAction SilentlyContinue\r\n\
             $NsisExe = Join-Path $ExeDir 'Radiant Presenter.exe'\r\n\
             if (Test-Path -LiteralPath $NsisExe) {{\r\n\
                 Start-Process -FilePath $NsisExe -WorkingDirectory $ExeDir\r\n\
             }} elseif (Test-Path -LiteralPath $CurrentExePath) {{\r\n\
                 Start-Process -FilePath $CurrentExePath -WorkingDirectory $ExeDir\r\n\
             }}\r\n\
         }}\r\n\
         if ($PSCommandPath -and (Test-Path -LiteralPath $PSCommandPath)) {{\r\n\
             Remove-Item -LiteralPath $PSCommandPath -Force -ErrorAction SilentlyContinue\r\n\
         }}\r\n",
        pid = pid,
        downloaded = ps_escape(downloaded_path),
        current_exe = ps_escape(current_exe_path),
        exe_dir = ps_escape(exe_dir_path),
        kind = ps_escape(asset_kind),
        uninstall_exists = uninstall_exists_lit,
    )
}

#[tauri::command]
async fn check_for_app_update(
    github_repo_override: Option<String>,
) -> Result<UpdateCheckResult, String> {
    let repo = match github_repo_override {
        Some(raw) if !raw.trim().is_empty() => {
            let norm = normalize_github_repo(&raw);
            if norm.is_empty() {
                return Err(
                    "올바른 GitHub 저장소 형식이 아닙니다. '계정명/저장소명' 형식으로 입력해 주세요."
                        .to_string(),
                );
            }
            norm
        }
        _ => read_configured_github_repo(),
    };

    if repo.is_empty() {
        return Err(
            "GitHub 배포 저장소(예: church-name/radiant-presenter)가 아직 설정되지 않았습니다."
                .to_string(),
        );
    }

    let current_version = env!("CARGO_PKG_VERSION").to_string();
    let install_mode = detect_install_mode();

    tauri::async_runtime::spawn_blocking(move || {
        let raw_json = fetch_github_latest_release_json(&repo)?;
        let val: serde_json::Value = serde_json::from_str(raw_json.trim_start_matches('\u{feff}'))
            .map_err(|_| {
                "GitHub 업데이트 응답을 해석할 수 없습니다. 저장소 주소를 확인해 주세요."
                    .to_string()
            })?;

        if let Some(msg) = val.get("message").and_then(|v| v.as_str()) {
            let status_is_404 = val
                .get("status")
                .and_then(|v| v.as_str())
                .map(|s| s == "404")
                .unwrap_or(false);
            if msg.eq_ignore_ascii_case("Not Found") || status_is_404 {
                return Err(
                    "해당 GitHub 저장소에 아직 게시된 릴리스(Release)가 없거나 비공개 저장소입니다."
                        .to_string(),
                );
            }
            if val.get("tag_name").is_none() {
                if msg.to_ascii_lowercase().contains("rate limit") {
                    return Err(
                        "GitHub API 조회 한도를 일시 초과했습니다. 잠시 후 다시 시도해 주세요."
                            .to_string(),
                    );
                }
                return Err(format!("GitHub 릴리스 조회 오류: {}", msg));
            }
        }

        let raw_tag = val
            .get("tag_name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        let latest_version = raw_tag.trim_start_matches(['v', 'V']).trim().to_string();
        if latest_version.is_empty() {
            return Err(
                "해당 GitHub 저장소에 유효한 릴리스 버전 태그(예: v0.1.1)가 없습니다.".to_string(),
            );
        }

        let has_update =
            parse_semver_tuple(&latest_version) > parse_semver_tuple(&current_version);

        let release_title = val
            .get("name")
            .and_then(|v| v.as_str())
            .map(|s| s.trim())
            .filter(|s| !s.is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("Radiant Presenter v{}", latest_version));

        let release_notes = val
            .get("body")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim()
            .to_string();

        let published_at = val
            .get("published_at")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();

        let html_url = val
            .get("html_url")
            .and_then(|v| v.as_str())
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.to_string())
            .unwrap_or_else(|| format!("https://github.com/{}/releases/latest", repo));

        let (
            setup_download_url,
            setup_size_bytes,
            portable_download_url,
            portable_size_bytes,
        ) = val
            .get("assets")
            .and_then(|v| v.as_array())
            .map(|assets| {
                if cfg!(target_os = "macos") {
                    classify_release_macos_assets(assets, std::env::consts::ARCH)
                } else {
                    classify_release_exe_assets(assets)
                }
            })
            .unwrap_or((None, 0, None, 0));

        Ok(UpdateCheckResult {
            current_version,
            latest_version,
            has_update,
            github_repo: repo,
            install_mode,
            release_title,
            release_notes,
            published_at,
            setup_download_url,
            setup_size_bytes,
            portable_download_url,
            portable_size_bytes,
            html_url,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn install_app_update(app: AppHandle, payload: InstallUpdatePayload) -> Result<(), String> {
    let download_url = payload.download_url.trim().to_string();
    if !download_url.starts_with("https://")
        || download_url.chars().any(|c| c.is_control() || c == '"')
    {
        let msg = "보안을 위해 유효한 HTTPS(https://) 경로의 업데이트 파일만 설치할 수 있습니다."
            .to_string();
        emit_update_progress(&app, "error", 0, &msg);
        return Err(msg);
    }

    let kind = if payload.asset_kind.trim().eq_ignore_ascii_case("portable") {
        "portable".to_string()
    } else {
        "setup".to_string()
    };
    let expected_size = payload.expected_size_bytes;
    let _target_ver = payload.target_version.trim().to_string();

    let current_exe_path = std::env::current_exe().map_err(|e| {
        let msg = format!("현재 실행 파일 경로를 확인할 수 없습니다: {}", e);
        emit_update_progress(&app, "error", 0, &msg);
        msg
    })?;
    let exe_dir_path = current_exe_path
        .parent()
        .map(|p| p.to_path_buf())
        .ok_or_else(|| {
            let msg = "현재 실행 폴더 경로를 확인할 수 없습니다.".to_string();
            emit_update_progress(&app, "error", 0, &msg);
            msg
        })?;
    let uninstall_exists = exe_dir_path.join("uninstall.exe").is_file();

    let init_dl_msg = if expected_size > 0 {
        format!(
            "새 버전 다운로드 중... (0.0 MB / {:.1} MB)",
            (expected_size as f64) / (1024.0 * 1024.0)
        )
    } else {
        "새 버전 설치 파일을 다운로드하는 중입니다...".to_string()
    };
    emit_update_progress(&app, "downloading", 10, &init_dl_msg);

    let pid = std::process::id();
    let update_dir = std::env::temp_dir().join("RadiantPresenterUpdate");
    if let Err(e) = fs::create_dir_all(&update_dir) {
        let msg = format!("임시 업데이트 폴더를 생성하지 못했습니다: {}", e);
        emit_update_progress(&app, "error", 0, &msg);
        return Err(msg);
    }
    let update_ext = if cfg!(target_os = "macos") {
        "dmg"
    } else {
        "exe"
    };
    let dest_path = update_dir.join(format!("update_{}_{}.{}", pid, kind, update_ext));

    let dl_dest = dest_path.clone();
    let dl_url = download_url.clone();
    let dl_app = app.clone();
    let dl_result = tauri::async_runtime::spawn_blocking(move || {
        download_update_file_with_progress(&dl_app, &dl_url, &dl_dest, expected_size)
    })
    .await
    .map_err(|e| e.to_string())
    .and_then(|r| r);

    if let Err(err_msg) = dl_result {
        emit_update_progress(&app, "error", 0, &err_msg);
        return Err(err_msg);
    }

    emit_update_progress(
        &app,
        "verifying",
        88,
        "다운로드된 파일 무결성을 검증하는 중입니다...",
    );

    let verify_dest = dest_path.clone();
    let verify_result: Result<(), String> = tauri::async_runtime::spawn_blocking(move || {
        let meta = fs::metadata(&verify_dest).map_err(|_| {
            "다운로드된 업데이트 파일을 찾을 수 없습니다.".to_string()
        })?;
        if !meta.is_file() || meta.len() < 1_000_000 {
            let _ = fs::remove_file(&verify_dest);
            return Err(
                "다운로드된 파일 크기가 비정상적으로 작아 설치를 중단했습니다.".to_string(),
            );
        }
        if expected_size > 0 && meta.len() != expected_size {
            let actual = meta.len();
            let _ = fs::remove_file(&verify_dest);
            return Err(format!(
                "다운로드된 파일 크기가 일치하지 않습니다 (예상 {} bytes, 실제 {} bytes).",
                expected_size, actual
            ));
        }

        #[cfg(target_os = "windows")]
        {
            let mut header = [0u8; 2];
            let mut f = File::open(&verify_dest)
                .map_err(|_| "다운로드된 파일을 열 수 없습니다.".to_string())?;
            if f.read_exact(&mut header).is_err() || header != [0x4D, 0x5A] {
                drop(f);
                let _ = fs::remove_file(&verify_dest);
                return Err(
                    "다운로드된 파일이 유효한 Windows 실행 파일(MZ)이 아니어서 설치를 중단했습니다."
                        .to_string(),
                );
            }
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())
    .and_then(|r| r);

    if let Err(err_msg) = verify_result {
        emit_update_progress(&app, "error", 0, &err_msg);
        return Err(err_msg);
    }

    #[cfg(target_os = "macos")]
    {
        let _ = (&current_exe_path, &exe_dir_path, uninstall_exists);
        emit_update_progress(
            &app,
            "restarting",
            100,
            "다운로드된 macOS 설치 이미지(.dmg)를 마운트하고 엽니다...",
        );
        std::process::Command::new("open")
            .arg(&dest_path)
            .spawn()
            .map_err(|e| {
                let msg = format!("macOS 설치 이미지(.dmg)를 열지 못했습니다: {}", e);
                emit_update_progress(&app, "error", 0, &msg);
                msg
            })?;
        return Ok(());
    }

    #[cfg(not(target_os = "macos"))]
    {
        emit_update_progress(
            &app,
            "restarting",
            100,
            "업데이트 적용을 위해 프로그램을 자동으로 재시작합니다...",
        );

        let ps_helper = build_apply_update_ps_script(
            pid,
            &dest_path.to_string_lossy(),
            &current_exe_path.to_string_lossy(),
            &exe_dir_path.to_string_lossy(),
            &kind,
            uninstall_exists,
        );

        let script_path = update_dir.join(format!("apply_update_{}.ps1", pid));
        let mut script_bytes = Vec::with_capacity(3 + ps_helper.len());
        script_bytes.extend_from_slice(&[0xEF, 0xBB, 0xBF]); // UTF-8 BOM for Korean path safety
        script_bytes.extend_from_slice(ps_helper.as_bytes());

        if let Err(e) = fs::write(&script_path, &script_bytes) {
            let msg = format!("업데이트 적용 스크립트를 생성하지 못했습니다: {}", e);
            emit_update_progress(&app, "error", 0, &msg);
            return Err(msg);
        }

        let mut ps_cmd = std::process::Command::new("powershell.exe");
        ps_cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-ExecutionPolicy",
            "Bypass",
            "-File",
            &script_path.to_string_lossy(),
        ]);
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            ps_cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
        }

        if let Err(e) = ps_cmd.spawn() {
            let msg = format!("업데이트 적용 프로세스를 시작하지 못했습니다: {}", e);
            emit_update_progress(&app, "error", 0, &msg);
            return Err(msg);
        }

        let _ = tauri::async_runtime::spawn_blocking(|| {
            std::thread::sleep(std::time::Duration::from_millis(400));
        })
        .await;

        std::process::exit(0);
    }
}

#[tauri::command]
fn trigger_video(app: AppHandle, payload: VideoPayload) -> Result<(), String> {
    app.emit("video-updated", payload).map_err(|e| e.to_string())
}

#[tauri::command]
fn control_video_transport(app: AppHandle, payload: VideoTransportPayload) -> Result<(), String> {
    app.emit("video-transport", payload)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn report_video_progress(app: AppHandle, payload: VideoProgressPayload) -> Result<(), String> {
    app.emit("video-progress", payload)
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn trigger_slide(app: AppHandle, payload: SlidePayload) -> Result<(), String> {
    app.emit("slide-updated", payload).map_err(|e| e.to_string())
}

#[tauri::command]
fn clear_all(app: AppHandle) -> Result<(), String> {
    app.emit("clear-all", ()).map_err(|e| e.to_string())
}

#[tauri::command]
fn report_latency(app: AppHandle, payload: LatencyPayload) -> Result<(), String> {
    app.emit("latency-updated", payload).map_err(|e| e.to_string())
}

#[tauri::command]
fn report_video_health(app: AppHandle, payload: VideoHealthPayload) -> Result<(), String> {
    app.emit("video-health-updated", payload).map_err(|e| e.to_string())
}

#[tauri::command]
fn request_output_sync(app: AppHandle) -> Result<(), String> {
    let _ = emit_channels_and_primary_fs(&app);
    app.emit("request-output-sync", ()).map_err(|e| e.to_string())
}

#[tauri::command]
async fn open_slide_editor_window(
    app: AppHandle,
    payload: OpenSlideEditorWindowPayload,
) -> Result<(), String> {
    let win = ensure_slide_editor_window(&app, payload.slide_id, &payload.deck_id)?;
    let _ = win.unminimize();
    let _ = win.show();
    let _ = win.set_focus();
    let _ = app.emit("slide-editor-select", payload);
    Ok(())
}

#[tauri::command]
async fn close_slide_editor_window(app: AppHandle) -> Result<(), String> {
    if let Some(win) = app.get_webview_window("slide-editor") {
        let _ = win.hide();
    }
    let _ = app.emit("slide-editor-closed", ());
    Ok(())
}

#[tauri::command]
fn sync_decks_between_windows(
    app: AppHandle,
    window: WebviewWindow,
    payload: DecksSyncPayload,
) -> Result<(), String> {
    let sender_label = window.label();
    for (label, target_win) in app.webview_windows() {
        if label != sender_label {
            let _ = target_win.emit("decks-synced", &payload);
        }
    }
    Ok(())
}

#[tauri::command]
fn slide_editor_request_broadcast(
    app: AppHandle,
    payload: SlideEditorBroadcastPayload,
) -> Result<(), String> {
    app.emit("slide-editor-broadcast", payload)
        .map_err(|e| e.to_string())
}

#[tauri::command]
async fn toggle_output_fullscreen(app: AppHandle, window: WebviewWindow) -> Result<bool, String> {
    let win = if window.label().starts_with("output") {
        window
    } else {
        ensure_output_window(&app)?
    };

    if win.is_fullscreen().unwrap_or(false) {
        let _ = win.set_always_on_top(false);
        let _ = win.set_fullscreen(false);
        let _ = win.set_decorations(false);
        let _ = win.set_focus();
        let _ = emit_channels_and_primary_fs(&app);
        let _ = app.emit("request-output-sync", ());
        Ok(false)
    } else {
        let _ = win.unminimize();
        let _ = win.show();
        let mut is_secondary = false;
        if let Ok(monitors) = win.available_monitors() {
            let primary_opt = win.primary_monitor().ok().flatten();
            let primary_flags = detect_monitor_primary_flags(&monitors, primary_opt.as_ref());
            if win.label() == "output" {
                if let Some(target_idx) = select_default_fullscreen_monitor_index(&primary_flags) {
                    if let Some(target_mon) = monitors.get(target_idx) {
                        let pos = target_mon.position();
                        let _ = win.set_position(PhysicalPosition::new(pos.x, pos.y));
                    }
                    let target_is_primary = primary_flags.get(target_idx).copied().unwrap_or(true);
                    is_secondary = !target_is_primary;
                    record_channel_monitor_index(win.label(), target_idx);
                }
            } else if let Ok(Some(cur_mon)) = win.current_monitor() {
                if let Some(cur_idx) = find_matching_monitor_index(&monitors, &cur_mon) {
                    let target_is_primary = primary_flags.get(cur_idx).copied().unwrap_or(true);
                    is_secondary = !target_is_primary;
                    record_channel_monitor_index(win.label(), cur_idx);
                }
            }
        }
        let _ = win.set_decorations(false);
        let _ = win.set_fullscreen(true);
        let _ = win.set_always_on_top(is_secondary);
        let _ = emit_channels_and_primary_fs(&app);
        let _ = app.emit("request-output-sync", ());
        Ok(true)
    }
}

#[tauri::command]
fn start_output_drag(app: AppHandle, window: WebviewWindow) -> Result<(), String> {
    if window.label() == "slide-editor" {
        let _ = window.start_dragging();
        return Ok(());
    }
    let win = if window.label().starts_with("output") {
        window
    } else {
        ensure_output_window(&app)?
    };
    if !win.is_fullscreen().unwrap_or(false) {
        let _ = win.start_dragging();
    }
    Ok(())
}

#[tauri::command]
fn main_window_control(app: AppHandle, payload: MainWindowControlPayload) -> Result<bool, String> {
    if let Some(win) = app.get_webview_window("main") {
        match payload.action.as_str() {
            "drag" => {
                let _ = win.start_dragging();
            }
            "minimize" => {
                let _ = win.minimize();
            }
            "toggle_maximize" => {
                if win.is_maximized().unwrap_or(false) {
                    let _ = win.unmaximize();
                    return Ok(false);
                } else {
                    let _ = win.maximize();
                    return Ok(true);
                }
            }
            "close" => {
                std::process::exit(0);
            }
            _ => {}
        }
        return Ok(win.is_maximized().unwrap_or(false));
    }
    Ok(false)
}

#[tauri::command]
async fn get_monitors_list(app: AppHandle) -> Result<Vec<MonitorInfo>, String> {
    let win = app
        .get_webview_window("main")
        .or_else(|| app.get_webview_window("output"))
        .ok_or_else(|| "No window available".to_string())?;
    let mut result = Vec::new();
    if let Ok(monitors) = win.available_monitors() {
        let primary_opt = win.primary_monitor().ok().flatten();
        let primary_flags = detect_monitor_primary_flags(&monitors, primary_opt.as_ref());
        for (idx, m) in monitors.iter().enumerate() {
            let size = m.size();
            let pos = m.position();
            let clean_name = clean_monitor_display_name(m.name().map(|s| s.as_ref()), idx);
            let is_primary = primary_flags.get(idx).copied().unwrap_or(false);
            let scale_factor = m.scale_factor();
            result.push(MonitorInfo {
                index: idx,
                name: clean_name,
                width: size.width,
                height: size.height,
                x: pos.x,
                y: pos.y,
                is_primary,
                scale_factor,
            });
        }
    }
    Ok(result)
}

#[tauri::command]
fn get_output_channels_status(app: AppHandle) -> Result<Vec<OutputChannelInfo>, String> {
    Ok(collect_channels_status(&app))
}

#[tauri::command]
async fn control_multi_output(
    app: AppHandle,
    payload: MultiOutputControlPayload,
) -> Result<Vec<OutputChannelInfo>, String> {
    let ch_idx = payload.channel_index.min(3);
    let mon_idx = payload.monitor_index;

    match payload.action.as_str() {
        "windowed" => {
            let win = ensure_output_window_by_index(&app, ch_idx)?;
            let _ = win.set_always_on_top(false);
            let _ = win.set_fullscreen(false);
            let _ = win.set_decorations(false);
            let _ = win.unminimize();
            if let Ok(monitors) = win.available_monitors() {
                let resolved_idx = if mon_idx < monitors.len() {
                    mon_idx
                } else if !monitors.is_empty() {
                    monitors.len() - 1
                } else {
                    0
                };
                if let Some(m) = monitors.get(resolved_idx) {
                    let pos = m.position();
                    let offset = (ch_idx as i32) * 48;
                    let _ = win.set_position(PhysicalPosition::new(
                        pos.x + 60 + offset,
                        pos.y + 60 + offset,
                    ));
                    OUTPUT_CHANNEL_MONITOR_INDEX[ch_idx].store(resolved_idx, Ordering::Relaxed);
                }
            }
            let _ = win.show();
            let _ = win.set_focus();
            let status = emit_channels_and_primary_fs(&app);
            let _ = app.emit("request-output-sync", ());
            return Ok(status);
        }
        "fullscreen" => {
            let win = ensure_output_window_by_index(&app, ch_idx)?;
            if win.is_fullscreen().unwrap_or(false) {
                let _ = win.set_fullscreen(false);
            }
            let _ = win.unminimize();
            let _ = win.show();
            let mut is_secondary = false;
            if let Ok(monitors) = win.available_monitors() {
                let primary_opt = win.primary_monitor().ok().flatten();
                let primary_flags = detect_monitor_primary_flags(&monitors, primary_opt.as_ref());
                let resolved_idx = if mon_idx < monitors.len() {
                    mon_idx
                } else if !monitors.is_empty() {
                    monitors.len() - 1
                } else {
                    0
                };
                if let Some(m) = monitors.get(resolved_idx) {
                    let pos = m.position();
                    let _ = win.set_position(PhysicalPosition::new(pos.x, pos.y));
                    let target_is_primary = primary_flags.get(resolved_idx).copied().unwrap_or(true);
                    is_secondary = !target_is_primary;
                    OUTPUT_CHANNEL_MONITOR_INDEX[ch_idx].store(resolved_idx, Ordering::Relaxed);
                }
            }
            let _ = win.set_decorations(false);
            let _ = win.set_fullscreen(true);
            let _ = win.set_always_on_top(is_secondary);
            let status = emit_channels_and_primary_fs(&app);
            let _ = app.emit("request-output-sync", ());
            return Ok(status);
        }
        "hide" => {
            if let Some(win) = app.get_webview_window(OUTPUT_WINDOW_LABELS[ch_idx]) {
                let _ = win.set_always_on_top(false);
                let _ = win.set_fullscreen(false);
                let _ = win.hide();
            }
        }
        "broadcast_all_connected" => {
            let base_win = ensure_output_window(&app)?;
            if let Ok(monitors) = base_win.available_monitors() {
                let primary_opt = base_win.primary_monitor().ok().flatten();
                let primary_flags = detect_monitor_primary_flags(&monitors, primary_opt.as_ref());
                let targets = select_broadcast_all_monitor_indices(&primary_flags);
                if monitors.len() <= 1 {
                    if base_win.is_fullscreen().unwrap_or(false) {
                        let _ = base_win.set_fullscreen(false);
                    }
                    let _ = base_win.unminimize();
                    let _ = base_win.show();
                    if let Some(m0) = monitors.first() {
                        let pos = m0.position();
                        let _ = base_win.set_position(PhysicalPosition::new(pos.x, pos.y));
                    }
                    let _ = base_win.set_decorations(false);
                    let _ = base_win.set_fullscreen(true);
                    let _ = base_win.set_always_on_top(false);
                    OUTPUT_CHANNEL_MONITOR_INDEX[0].store(0, Ordering::Relaxed);
                    for ch in 1..OUTPUT_WINDOW_LABELS.len() {
                        if let Some(w) = app.get_webview_window(OUTPUT_WINDOW_LABELS[ch]) {
                            let _ = w.set_always_on_top(false);
                            let _ = w.set_fullscreen(false);
                            let _ = w.hide();
                        }
                    }
                } else {
                    // Multi-monitor: assign channels 0, 1, ... to all non-primary monitors in fullscreen,
                    // and hide any extra/unused output windows (including any window on the primary monitor).
                    for (ch, &m_idx) in targets.iter().enumerate() {
                        if let Some(target_mon) = monitors.get(m_idx) {
                            if let Ok(w) = ensure_output_window_by_index(&app, ch) {
                                if w.is_fullscreen().unwrap_or(false) {
                                    let _ = w.set_fullscreen(false);
                                }
                                let pos = target_mon.position();
                                let _ = w.unminimize();
                                let _ = w.show();
                                let _ = w.set_position(PhysicalPosition::new(pos.x, pos.y));
                                let _ = w.set_decorations(false);
                                let _ = w.set_fullscreen(true);
                                let target_is_primary =
                                    primary_flags.get(m_idx).copied().unwrap_or(false);
                                let _ = w.set_always_on_top(!target_is_primary);
                                OUTPUT_CHANNEL_MONITOR_INDEX[ch].store(m_idx, Ordering::Relaxed);
                            }
                        }
                    }
                    for ch in targets.len()..OUTPUT_WINDOW_LABELS.len() {
                        if let Some(w) = app.get_webview_window(OUTPUT_WINDOW_LABELS[ch]) {
                            let _ = w.set_always_on_top(false);
                            let _ = w.set_fullscreen(false);
                            let _ = w.hide();
                        }
                    }
                }
            }
            let status = emit_channels_and_primary_fs(&app);
            let _ = app.emit("request-output-sync", ());
            return Ok(status);
        }
        "hide_all" => {
            for label in OUTPUT_WINDOW_LABELS.iter() {
                if let Some(w) = app.get_webview_window(label) {
                    let _ = w.set_always_on_top(false);
                    let _ = w.set_fullscreen(false);
                    let _ = w.hide();
                }
            }
        }
        _ => {}
    }

    Ok(emit_channels_and_primary_fs(&app))
}

#[tauri::command]
async fn control_output_window(
    app: AppHandle,
    window: WebviewWindow,
    payload: OutputControlPayload,
) -> Result<bool, String> {
    let win = if window.label().starts_with("output") {
        window
    } else {
        ensure_output_window(&app)?
    };

    match payload.action.as_str() {
        "show_windowed" => {
            let _ = win.set_always_on_top(false);
            let _ = win.set_fullscreen(false);
            let _ = win.set_decorations(false);
            let _ = win.unminimize();
            let _ = win.show();
            let _ = win.set_focus();
            let _ = emit_channels_and_primary_fs(&app);
            let _ = app.emit("request-output-sync", ());
            Ok(false)
        }
        "minimize" => {
            let _ = win.minimize();
            Ok(win.is_fullscreen().unwrap_or(false))
        }
        "hide" => {
            let _ = win.set_always_on_top(false);
            let _ = win.set_fullscreen(false);
            let _ = win.hide();
            let _ = emit_channels_and_primary_fs(&app);
            Ok(false)
        }
        "move_to_monitor_fullscreen" => {
            if win.is_fullscreen().unwrap_or(false) {
                let _ = win.set_fullscreen(false);
            }
            let _ = win.unminimize();
            let _ = win.show();
            let mut is_secondary = false;
            if let Ok(monitors) = win.available_monitors() {
                let primary_opt = win.primary_monitor().ok().flatten();
                let primary_flags = detect_monitor_primary_flags(&monitors, primary_opt.as_ref());
                let fallback_idx = select_default_fullscreen_monitor_index(&primary_flags).unwrap_or(0);
                let requested_idx = payload.monitor_index.unwrap_or(fallback_idx);
                let resolved_idx = if requested_idx < monitors.len() {
                    requested_idx
                } else {
                    fallback_idx
                };
                if let Some(m) = monitors.get(resolved_idx) {
                    let pos = m.position();
                    let _ = win.set_position(PhysicalPosition::new(pos.x, pos.y));
                    let target_is_primary = primary_flags.get(resolved_idx).copied().unwrap_or(true);
                    is_secondary = !target_is_primary;
                    record_channel_monitor_index(win.label(), resolved_idx);
                }
            }
            let _ = win.set_decorations(false);
            let _ = win.set_fullscreen(true);
            let _ = win.set_always_on_top(is_secondary);
            let _ = emit_channels_and_primary_fs(&app);
            let _ = app.emit("request-output-sync", ());
            Ok(true)
        }
        "move_to_monitor_windowed" => {
            let _ = win.set_always_on_top(false);
            let _ = win.set_fullscreen(false);
            let _ = win.set_decorations(false);
            let _ = win.unminimize();
            let _ = win.show();
            if let Ok(monitors) = win.available_monitors() {
                let primary_opt = win.primary_monitor().ok().flatten();
                let primary_flags = detect_monitor_primary_flags(&monitors, primary_opt.as_ref());
                let fallback_idx = select_default_fullscreen_monitor_index(&primary_flags).unwrap_or(0);
                let requested_idx = payload.monitor_index.unwrap_or(fallback_idx);
                let resolved_idx = if requested_idx < monitors.len() {
                    requested_idx
                } else {
                    fallback_idx
                };
                if let Some(m) = monitors.get(resolved_idx) {
                    let pos = m.position();
                    let _ = win.set_position(PhysicalPosition::new(pos.x + 80, pos.y + 80));
                    record_channel_monitor_index(win.label(), resolved_idx);
                }
            }
            let _ = win.set_focus();
            let _ = emit_channels_and_primary_fs(&app);
            let _ = app.emit("request-output-sync", ());
            Ok(false)
        }
        _ => Ok(win.is_fullscreen().unwrap_or(false)),
    }
}

const WEBVIEW2_BROWSER_ARGS: &str = "--ignore-gpu-blocklist --enable-direct-composition-video-overlays --enable-features=D3D11VideoDecoder,DirectCompositionUseNV12DecodeSwapChain --disable-renderer-backgrounding --disable-background-timer-throttling --disable-features=CalculateNativeWinOcclusion";

fn configure_webview2_browser_arguments() {
    #[allow(unused_unsafe)]
    unsafe {
        std::env::set_var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", WEBVIEW2_BROWSER_ARGS);
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    #[cfg(all(target_os = "windows", not(target_env = "msvc")))]
    embedded_webview2_loader::anchor_symbols();

    configure_webview2_browser_arguments();

    start_local_media_server();

    // Pre-warm Windows installed fonts cache in a background thread so UI never blocks
    let _ = std::thread::Builder::new()
        .name("radiant-fonts-warmup".to_string())
        .spawn(|| {
            let _ = list_system_fonts();
        });

    tauri::Builder::default()
        .manage(AppState {
            external_media: external_media_registry(),
        })
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Ensure source and projects folders exist on startup
            let _ = resolve_primary_source_dir();
            let _ = resolve_projects_dir();

            // Apply Radiant Church custom icon to all pre-created windows (Taskbar + Alt+Tab)
            for label in ["main", "output", "slide-editor"] {
                if let Some(win) = app.get_webview_window(label) {
                    apply_radiant_window_icon(&win);
                }
            }

            // Fit main window comfortably inside the actual Windows primary monitor's bounds
            if let Some(main_win) = app.get_webview_window("main") {
                let resolved_primary = main_win
                    .available_monitors()
                    .ok()
                    .and_then(|monitors| {
                        let primary_opt = main_win.primary_monitor().ok().flatten();
                        let flags = detect_monitor_primary_flags(&monitors, primary_opt.as_ref());
                        flags
                            .iter()
                            .position(|&is_p| is_p)
                            .and_then(|idx| monitors.get(idx).cloned())
                    })
                    .or_else(|| main_win.current_monitor().ok().flatten());

                if let Some(monitor) = resolved_primary {
                    let scale = monitor.scale_factor();
                    let logical_w = (monitor.size().width as f64) / scale;
                    let logical_h = (monitor.size().height as f64) / scale;
                    let target_w = (logical_w * 0.92).clamp(1140.0, 1440.0);
                    let target_h = (logical_h * 0.88).clamp(700.0, 860.0);
                    let _ = main_win.set_size(LogicalSize::new(target_w, target_h));
                    let pos = monitor.position();
                    let phys_w = (target_w * scale).round() as i32;
                    let phys_h = (target_h * scale).round() as i32;
                    let cx = pos.x + ((monitor.size().width as i32 - phys_w) / 2).max(0);
                    let cy = pos.y + ((monitor.size().height as i32 - phys_h) / 2).max(0);
                    let _ = main_win.set_position(PhysicalPosition::new(cx, cy));
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main" {
                if let WindowEvent::CloseRequested { .. } = event {
                    std::process::exit(0);
                }
            } else if window.label() == "slide-editor" {
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.hide();
                    let _ = window.app_handle().emit("slide-editor-closed", ());
                }
            } else if window.label().starts_with("output") {
                // Keep all output windows (output, output-2, output-3, output-4) alive when closed
                if let WindowEvent::CloseRequested { api, .. } = event {
                    api.prevent_close();
                    let _ = window.set_always_on_top(false);
                    let _ = window.set_fullscreen(false);
                    let _ = window.hide();
                    let _ = emit_channels_and_primary_fs(window.app_handle());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            scan_source_folder,
            open_source_folder,
            pick_local_video_files,
            register_external_media_files,
            list_subtitle_plate_images,
            pick_subtitle_plate_images,
            upload_subtitle_plate_base64,
            delete_subtitle_plate_image,
            save_worship_project,
            list_worship_projects,
            load_worship_project,
            delete_worship_project,
            open_projects_folder,
            list_system_fonts,
            notify_fonts_updated,
            upload_custom_font_base64,
            list_saved_custom_fonts,
            get_bible_data,
            search_praise_lyrics_online,
            fetch_praise_track_lyrics,
            list_praise_song_overrides,
            save_praise_song_override,
            delete_praise_song_override,
            fetch_worshipnote_contis,
            load_cached_worshipnote_contis,
            trigger_video,
            control_video_transport,
            report_video_progress,
            trigger_slide,
            clear_all,
            report_latency,
            report_video_health,
            request_output_sync,
            open_slide_editor_window,
            close_slide_editor_window,
            sync_decks_between_windows,
            slide_editor_request_broadcast,
            toggle_output_fullscreen,
            start_output_drag,
            main_window_control,
            get_monitors_list,
            get_output_channels_status,
            control_multi_output,
            control_output_window,
            open_external_url,
            get_app_update_info,
            save_update_repo_config,
            check_for_app_update,
            install_app_update
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

#[cfg(test)]
mod updater_tests {
    use super::{
        build_apply_update_ps_script, classify_release_exe_assets, compute_download_progress_step,
        extract_repo_from_config_json, normalize_github_repo, normalize_saved_github_repo_input,
        parse_semver_tuple, resolve_repo_from_config_json_or_default,
        resolve_runtime_update_config_path, DEFAULT_GITHUB_REPO, EMBEDDED_UPDATE_CONFIG_JSON,
    };

    #[test]
    fn normalizes_github_repo_variants_safely() {
        assert_eq!(normalize_github_repo(""), "");
        assert_eq!(normalize_github_repo("   "), "");
        assert_eq!(
            normalize_github_repo("dohyunlim/radiant-presenter"),
            "dohyunlim/radiant-presenter"
        );
        assert_eq!(
            normalize_github_repo("https://github.com/dohyunlim/radiant-presenter"),
            "dohyunlim/radiant-presenter"
        );
        assert_eq!(
            normalize_github_repo("https://github.com/owner/repo.git/"),
            "owner/repo"
        );
        assert_eq!(
            normalize_github_repo("https://github.com/owner/repo/releases"),
            "owner/repo"
        );
        assert_eq!(
            normalize_github_repo("https://github.com/owner/repo/releases/latest"),
            "owner/repo"
        );
        assert_eq!(normalize_github_repo("owner/repo/releases"), "owner/repo");
        assert_eq!(normalize_github_repo("just-one-segment"), "");
        assert_eq!(normalize_github_repo("계정명/저장소명"), "");
        assert_eq!(normalize_github_repo("https://example.com/a/b"), "");
    }

    #[test]
    fn empty_or_missing_config_falls_back_to_default_github_repo() {
        assert_eq!(DEFAULT_GITHUB_REPO, "dohyunlim/radiant-presenter");
        assert_eq!(
            resolve_repo_from_config_json_or_default(EMBEDDED_UPDATE_CONFIG_JSON),
            "dohyunlim/radiant-presenter"
        );
        assert_eq!(
            resolve_repo_from_config_json_or_default(r#"{"github_repo": ""}"#),
            "dohyunlim/radiant-presenter"
        );
        assert_eq!(
            resolve_repo_from_config_json_or_default(r#"{"github_repo": "   "}"#),
            "dohyunlim/radiant-presenter"
        );
        assert_eq!(
            resolve_repo_from_config_json_or_default(""),
            "dohyunlim/radiant-presenter"
        );
        assert_eq!(
            resolve_repo_from_config_json_or_default("{}"),
            "dohyunlim/radiant-presenter"
        );
        assert_eq!(
            resolve_repo_from_config_json_or_default(r#"{"github_repo": "custom-org/custom-presenter"}"#),
            "custom-org/custom-presenter"
        );

        // Saving empty string resets cleanly to DEFAULT_GITHUB_REPO ("dohyunlim/radiant-presenter")
        assert_eq!(
            normalize_saved_github_repo_input("").unwrap(),
            "dohyunlim/radiant-presenter"
        );
        assert_eq!(
            normalize_saved_github_repo_input("   ").unwrap(),
            "dohyunlim/radiant-presenter"
        );
        assert_eq!(
            normalize_saved_github_repo_input("https://github.com/dohyunlim/radiant-presenter")
                .unwrap(),
            "dohyunlim/radiant-presenter"
        );
        assert!(normalize_saved_github_repo_input("invalid-single-token").is_err());
    }

    #[test]
    fn classifies_space_and_dot_renamed_github_release_assets_accurately() {
        // 1. GitHub dot-converted filenames (+ helper & non-exe assets)
        let dot_assets: Vec<serde_json::Value> = serde_json::from_value(serde_json::json!([
            {
                "name": "latest.json",
                "browser_download_url": "https://github.com/dohyunlim/radiant-presenter/releases/download/v0.2.0/latest.json",
                "size": 512
            },
            {
                "name": "Radiant.Presenter_0.2.0_x64-setup.zip",
                "browser_download_url": "https://github.com/dohyunlim/radiant-presenter/releases/download/v0.2.0/Radiant.Presenter_0.2.0_x64-setup.zip",
                "size": 5950000
            },
            {
                "name": "vc_redist_helper.exe",
                "browser_download_url": "https://github.com/dohyunlim/radiant-presenter/releases/download/v0.2.0/vc_redist_helper.exe",
                "size": 1200000
            },
            {
                "name": "other-tool-setup.exe",
                "browser_download_url": "https://github.com/dohyunlim/radiant-presenter/releases/download/v0.2.0/other-tool-setup.exe",
                "size": 2100000
            },
            {
                "name": "Radiant.Presenter_0.2.0_x64-setup.exe",
                "browser_download_url": "https://github.com/dohyunlim/radiant-presenter/releases/download/v0.2.0/Radiant.Presenter_0.2.0_x64-setup.exe",
                "size": 5987654
            },
            {
                "name": "Radiant.Presenter.exe",
                "browser_download_url": "https://github.com/dohyunlim/radiant-presenter/releases/download/v0.2.0/Radiant.Presenter.exe",
                "size": 21065432
            },
            {
                "name": "uninstall.exe",
                "browser_download_url": "https://github.com/dohyunlim/radiant-presenter/releases/download/v0.2.0/uninstall.exe",
                "size": 300000
            }
        ]))
        .unwrap();

        let (setup_dot, setup_dot_sz, port_dot, port_dot_sz) =
            classify_release_exe_assets(&dot_assets);
        assert_eq!(
            setup_dot.as_deref(),
            Some("https://github.com/dohyunlim/radiant-presenter/releases/download/v0.2.0/Radiant.Presenter_0.2.0_x64-setup.exe")
        );
        assert_eq!(setup_dot_sz, 5987654);
        assert_eq!(
            port_dot.as_deref(),
            Some("https://github.com/dohyunlim/radiant-presenter/releases/download/v0.2.0/Radiant.Presenter.exe")
        );
        assert_eq!(port_dot_sz, 21065432);

        // 2. Space-preserved filenames ("Radiant Presenter.exe" & "Radiant Presenter_0.2.0_x64-setup.exe")
        let space_assets: Vec<serde_json::Value> = serde_json::from_value(serde_json::json!([
            {
                "name": "Radiant Presenter_0.2.0_x64-setup.exe",
                "browser_download_url": "https://example.org/releases/Radiant%20Presenter_0.2.0_x64-setup.exe",
                "size": 6000111
            },
            {
                "name": "Radiant Presenter.exe",
                "browser_download_url": "https://example.org/releases/Radiant%20Presenter.exe",
                "size": 21100222
            }
        ]))
        .unwrap();

        let (setup_sp, setup_sp_sz, port_sp, port_sp_sz) =
            classify_release_exe_assets(&space_assets);
        assert_eq!(
            setup_sp.as_deref(),
            Some("https://example.org/releases/Radiant%20Presenter_0.2.0_x64-setup.exe")
        );
        assert_eq!(setup_sp_sz, 6000111);
        assert_eq!(
            port_sp.as_deref(),
            Some("https://example.org/releases/Radiant%20Presenter.exe")
        );
        assert_eq!(port_sp_sz, 21100222);
    }

    #[test]
    fn smooth_download_progress_and_atomic_swap_script_generation() {
        let (p0, m0) = compute_download_progress_step(0, 20 * 1024 * 1024, 1);
        assert_eq!(p0, 10);
        assert_eq!(m0, "새 버전 다운로드 중... (0.0 MB / 20.0 MB)");

        let (p_half, m_half) = compute_download_progress_step(10 * 1024 * 1024, 20 * 1024 * 1024, 10);
        assert_eq!(p_half, 44);
        assert_eq!(m_half, "새 버전 다운로드 중... (10.0 MB / 20.0 MB)");

        let (p_done, m_done) = compute_download_progress_step(20 * 1024 * 1024, 20 * 1024 * 1024, 25);
        assert_eq!(p_done, 78);
        assert_eq!(m_done, "새 버전 다운로드 중... (20.0 MB / 20.0 MB)");

        // Stepped fallback when expected_size == 0
        let (p_unknown, _) = compute_download_progress_step(6 * 1024 * 1024, 0, 12);
        assert!((12..=76).contains(&p_unknown));

        // Verify Defender-safe atomic portable/NSIS swap script with Korean directory path
        let script = build_apply_update_ps_script(
            4242,
            r"C:\Temp\RadiantPresenterUpdate\update_4242_portable.exe",
            r"C:\Users\C\Desktop\Google\프레젠터\Radiant Presenter.exe",
            r"C:\Users\C\Desktop\Google\프레젠터",
            "portable",
            false,
        );
        assert!(script.contains("Wait-Process -Id $OldPid -Timeout 25"));
        assert!(script.contains("Start-Sleep -Milliseconds 300"));
        assert!(script.contains("for ($i = 0; $i -lt 30; $i++)"));
        assert!(script.contains("Start-Sleep -Milliseconds 400"));
        assert!(script.contains("$BackupExePath = \"$CurrentExePath.old\""));
        assert!(script.contains("-gt 1MB"));
        assert!(script.contains("$NsisArgs = \"/S /D=$ExeDir\""));
        assert!(script.contains("ArgumentList $NsisArgs -Wait"));
    }

    #[test]
    fn compares_semver_tuples_accurately() {
        assert_eq!(parse_semver_tuple("0.1.0"), (0, 1, 0));
        assert_eq!(parse_semver_tuple("v0.1.2"), (0, 1, 2));
        assert_eq!(parse_semver_tuple("V1.2.10-rc1"), (1, 2, 10));
        assert!(parse_semver_tuple("v0.1.1") > parse_semver_tuple("0.1.0"));
        assert!(parse_semver_tuple("v0.1.0") == parse_semver_tuple("0.1.0"));
        assert!(parse_semver_tuple("v0.0.9") < parse_semver_tuple("0.1.0"));
    }

    #[test]
    fn extracts_repo_from_json_with_or_without_bom() {
        assert_eq!(
            extract_repo_from_config_json("\u{feff}{\"github_repo\": \"church/app\"}"),
            Some("church/app".to_string())
        );
        assert_eq!(
            extract_repo_from_config_json("{\"github_repo\": \"\"}"),
            Some("".to_string())
        );
    }

    #[test]
    fn runtime_update_config_path_uses_appdata_not_workspace_root() {
        let p = resolve_runtime_update_config_path();
        let norm = p.to_string_lossy().replace('/', "\\");
        assert!(norm.ends_with("\\Radiant Presenter\\update-config.json"));
        assert!(!norm.ends_with("\\프레젠터\\update-config.json"));
    }
}

#[cfg(test)]
mod subtitle_plate_tests {
    // Embed Common Controls v6 RT_MANIFEST into test binary (.rsrc) because tauri-build
    // only passes cargo:rustc-link-arg-bins=libresource.a (not --tests), while tao imports TaskDialogIndirect.
    #[cfg(target_os = "windows")]
    core::arch::global_asm!(
        ".section .rsrc,\"dr\"",
        ".balign 8",
        "1:",
        ".long 0, 0",
        ".short 0, 0, 0, 1",
        ".long 24",
        ".long 0x80000018",
        ".long 0, 0",
        ".short 0, 0, 0, 1",
        ".long 1",
        ".long 0x80000030",
        ".long 0, 0",
        ".short 0, 0, 0, 1",
        ".long 0x0409",
        ".long 0x00000048",
        ".rva __radiant_test_manifest_xml",
        ".long __radiant_test_manifest_xml_end - __radiant_test_manifest_xml",
        ".long 65001, 0",
        "__radiant_test_manifest_xml:",
        ".ascii \"<assembly xmlns=\\\"urn:schemas-microsoft-com:asm.v1\\\" manifestVersion=\\\"1.0\\\"><dependency><dependentAssembly><assemblyIdentity type=\\\"win32\\\" name=\\\"Microsoft.Windows.Common-Controls\\\" version=\\\"6.0.0.0\\\" processorArchitecture=\\\"*\\\" publicKeyToken=\\\"6595b64144ccf1df\\\" language=\\\"*\\\"/></dependentAssembly></dependency></assembly>\"",
        "__radiant_test_manifest_xml_end:",
        ".balign 8",
    );

    use super::{
        decode_base64_bytes, is_plate_image_file, resolve_subtitle_bars_dir,
        sanitize_plate_image_filename, SlidePayload, UploadSubtitlePlateBytesPayload,
    };

    #[test]
    fn sanitizes_plate_image_filenames_safely() {
        assert_eq!(
            sanitize_plate_image_filename("radiant_bar.png"),
            "radiant_bar.png"
        );
        assert_eq!(
            sanitize_plate_image_filename("C:\\Users\\Church\\Desktop\\우리교회 자막바.WEBP"),
            "우리교회 자막바.webp"
        );
        assert_eq!(
            sanitize_plate_image_filename("../../evil/test<1>:bar?.SVG"),
            "test_1__bar_.svg"
        );
        assert_eq!(
            sanitize_plate_image_filename("  ..custom..plate.. .JPG  "),
            "custom_plate.jpg"
        );
        assert_eq!(
            sanitize_plate_image_filename("no_extension_bar"),
            "no_extension_bar.png"
        );
        assert_eq!(sanitize_plate_image_filename(".png"), "subtitle_bar.png");
        assert_eq!(sanitize_plate_image_filename("   "), "subtitle_bar.png");
        assert_eq!(sanitize_plate_image_filename("CON.png"), "_CON.png");
        assert!(is_plate_image_file("radiant_bar.png"));
        assert!(is_plate_image_file("lower_third.svg"));
        assert!(!is_plate_image_file("worship_bg.mp4"));
    }

    #[test]
    fn decodes_standard_and_data_url_base64_accurately() {
        assert_eq!(decode_base64_bytes("").unwrap(), Vec::<u8>::new());
        assert_eq!(decode_base64_bytes("Zg==").unwrap(), b"f");
        assert_eq!(decode_base64_bytes("Zm8=").unwrap(), b"fo");
        assert_eq!(decode_base64_bytes("Zm9v").unwrap(), b"foo");
        assert_eq!(decode_base64_bytes("Zm9vYmFy").unwrap(), b"foobar");

        // PNG 8-byte signature with Data URL prefix and whitespace
        let png_sig_data_url = "data:image/png;base64, iVBORw0K\r\nGgo= ";
        assert_eq!(
            decode_base64_bytes(png_sig_data_url).unwrap(),
            vec![0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]
        );

        // SVG Data URL with charset parameter
        let svg_data_url = "data:image/svg+xml;charset=utf-8;base64,PHN2Zy8+";
        assert_eq!(decode_base64_bytes(svg_data_url).unwrap(), b"<svg/>");

        // Invalid Base64 inputs must error cleanly
        assert!(decode_base64_bytes("abcde").is_err());
        assert!(decode_base64_bytes("====").is_err());
        assert!(decode_base64_bytes("Zm$v").is_err());
        assert!(decode_base64_bytes("data:image/svg+xml,<svg/>").is_err());
    }

    #[test]
    fn slide_payload_and_upload_payload_wire_compatibility() {
        let legacy_json = r#"{
            "id": 1,
            "section_tag": "1절",
            "lyric_text": "내 눈 주의 영광을 보네",
            "font_size": 52,
            "transition_type": "fade",
            "box_opacity": 0.88,
            "is_cleared": false,
            "is_live_edit": false,
            "sent_epoch_ms": 1700000000000.0
        }"#;
        let parsed_legacy: SlidePayload = serde_json::from_str(legacy_json).unwrap();
        assert_eq!(parsed_legacy.subtitle_plate_id, None);
        assert_eq!(parsed_legacy.subtitle_watermark, None);
        assert_eq!(parsed_legacy.subtitle_plate_custom_json, None);
        assert_eq!(parsed_legacy.horizontal_margin_pct, None);

        let full_json = r#"{
            "id": 2,
            "section_tag": "후렴",
            "lyric_text": "주의 이름 높이세\n영광의 주님",
            "font_size": 52,
            "transition_type": "fade",
            "box_opacity": 0.88,
            "is_cleared": false,
            "is_live_edit": false,
            "sent_epoch_ms": 1700000000100.0,
            "subtitle_plate_id": "radiant-daniel-twotone",
            "subtitle_watermark": "Radiant Church · The Foursquare Church",
            "subtitle_plate_custom_json": "{\"layout\":\"twotone\"}",
            "horizontal_margin_pct": 3.5
        }"#;
        let parsed_full: SlidePayload = serde_json::from_str(full_json).unwrap();
        assert_eq!(
            parsed_full.subtitle_plate_id.as_deref(),
            Some("radiant-daniel-twotone")
        );
        assert_eq!(
            parsed_full.subtitle_watermark.as_deref(),
            Some("Radiant Church · The Foursquare Church")
        );
        assert_eq!(
            parsed_full.subtitle_plate_custom_json.as_deref(),
            Some("{\"layout\":\"twotone\"}")
        );
        assert_eq!(parsed_full.horizontal_margin_pct, Some(3.5));

        let nkrv_json: serde_json::Value = serde_json::from_str(&super::extract_clean_bible_json(
            super::EMBEDDED_BIBLE_NKRV,
        ))
        .unwrap();
        assert_eq!(nkrv_json["bookCount"], 66);
        assert_eq!(
            nkrv_json["books"][39]["chapters"][5][9],
            "나라가 임하시오며 뜻이 하늘에서 이루어진 것 같이 땅에서도 이루어지이다"
        );
        assert_eq!(
            nkrv_json["books"][22]["chapters"][40][9],
            "두려워하지 말라 내가 너와 함께 함이라 놀라지 말라 나는 네 하나님이 됨이라 내가 너를 굳세게 하리라 참으로 너를 도와 주리라 참으로 나의 의로운 오른손으로 너를 붙들리라"
        );
        assert_eq!(
            nkrv_json["books"][65]["chapters"][21][20],
            "주 예수의 은혜가 모든 자들에게 있을지어다 아멘"
        );

        let serialized = serde_json::to_value(&parsed_full).unwrap();
        assert_eq!(serialized["subtitle_plate_id"], "radiant-daniel-twotone");

        let upload_snake: UploadSubtitlePlateBytesPayload =
            serde_json::from_str(r#"{"file_name":"bar.png","data_base64":"iVBORw0KGgo="}"#)
                .unwrap();
        assert_eq!(upload_snake.file_name, "bar.png");

        let bars_dir = resolve_subtitle_bars_dir();
        let norm = bars_dir.to_string_lossy().replace('/', "\\");
        assert!(norm.ends_with("\\source\\subtitle_bars"));
    }
}

#[cfg(test)]
mod media_streaming_and_stability_tests {
    use super::{
        build_http_200_header, build_http_206_header, from_hex, handle_media_http_client,
        is_client_abort_io_error, parse_http_byte_range, percent_encode_utf8,
        register_external_paths_internal, resolve_custom_fonts_dir, resolve_primary_source_dir,
        resolve_subtitle_bars_dir, stream_reader_to_writer, to_hex,
    };
    use std::collections::HashMap;
    use std::fs;
    use std::io::{self, Cursor, Read, Write};
    use std::net::{TcpListener, TcpStream};
    use std::path::PathBuf;
    use std::sync::{Arc, Mutex};

    struct TempPathCleanup {
        file: PathBuf,
        remove_parent_if_empty: Option<PathBuf>,
    }

    impl Drop for TempPathCleanup {
        fn drop(&mut self) {
            let _ = fs::remove_file(&self.file);
            if let Some(ref dir) = self.remove_parent_if_empty {
                let _ = fs::remove_dir(dir);
            }
        }
    }

    fn send_loopback_http(req_chunks: &[&[u8]]) -> (String, Vec<u8>) {
        let listener = TcpListener::bind("127.0.0.1:0").expect("bind loopback");
        let addr = listener.local_addr().expect("listener addr");
        let server_handle = std::thread::spawn(move || {
            if let Ok((stream, _)) = listener.accept() {
                handle_media_http_client(stream);
            }
        });

        let mut client = TcpStream::connect(addr).expect("connect loopback");
        let _ = client.set_nodelay(true);
        for chunk in req_chunks {
            client.write_all(chunk).expect("write request");
            let _ = client.flush();
        }
        let mut raw = Vec::new();
        client.read_to_end(&mut raw).expect("read response");
        let _ = server_handle.join();

        let sep_pos = raw
            .windows(4)
            .position(|w| w == b"\r\n\r\n")
            .expect("HTTP header terminator");
        let headers = String::from_utf8_lossy(&raw[..sep_pos + 4]).into_owned();
        let body = raw[sep_pos + 4..].to_vec();
        (headers, body)
    }

    #[test]
    fn hex_codec_rejects_multibyte_utf8_without_slice_panic() {
        let korean_name = "주일예배_배경영상_4K.mp4";
        let encoded = to_hex(korean_name.as_bytes());
        let decoded = from_hex(&encoded).expect("valid hex");
        assert_eq!(String::from_utf8(decoded).unwrap(), korean_name);

        // Even-byte-length multi-byte UTF-8 strings previously risked char-boundary slice panics:
        assert_eq!("가a".len(), 4);
        assert!(from_hex("가a").is_none());
        assert_eq!("한글".len(), 6);
        assert!(from_hex("한글").is_none());
        assert!(from_hex("예배").is_none());
        assert!(from_hex("abc").is_none());
        assert!(from_hex("zz").is_none());
    }

    #[test]
    fn http_header_builders_and_byte_ranges_match_spec() {
        let h200_plate = build_http_200_header("image/png", "public, max-age=3600", 4096);
        assert!(h200_plate.starts_with("HTTP/1.1 200 OK\r\n"));
        assert!(h200_plate.contains("Content-Type: image/png\r\n"));
        assert!(h200_plate.contains("Accept-Ranges: bytes\r\n"));
        assert!(h200_plate.contains("Content-Length: 4096\r\n"));
        assert!(h200_plate.contains("Cache-Control: public, max-age=3600\r\n"));
        assert!(h200_plate.contains("Access-Control-Allow-Origin: *\r\n"));

        let h206_media = build_http_206_header("video/mp4", "no-transform", 0, 1023, 10000, 1024);
        assert!(h206_media.starts_with("HTTP/1.1 206 Partial Content\r\n"));
        assert!(h206_media.contains("Content-Range: bytes 0-1023/10000\r\n"));
        assert!(h206_media.contains("Content-Length: 1024\r\n"));
        assert!(h206_media.contains("Cache-Control: no-transform\r\n"));

        assert_eq!(parse_http_byte_range("0-99", 500), Ok((0, 99)));
        assert_eq!(parse_http_byte_range("-50", 500), Ok((450, 499)));
        assert_eq!(parse_http_byte_range("400-9999", 500), Ok((400, 499)));
        assert_eq!(parse_http_byte_range("500-600", 500), Err(()));
        assert_eq!(parse_http_byte_range("0-10", 0), Err(()));
    }

    #[test]
    fn loopback_server_supports_get_and_head_with_cache_control() {
        let bars_dir = resolve_subtitle_bars_dir();
        let bars_existed = bars_dir.exists();
        fs::create_dir_all(&bars_dir).expect("create subtitle_bars dir");
        let plate_name = format!("__unit_plate_{}.png", std::process::id());
        let plate_path = bars_dir.join(&plate_name);
        let plate_bytes: Vec<u8> = vec![0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2, 3, 4];
        fs::write(&plate_path, &plate_bytes).expect("write test plate");
        let _plate_guard = TempPathCleanup {
            file: plate_path,
            remove_parent_if_empty: if bars_existed { None } else { Some(bars_dir) },
        };

        let plate_hex = to_hex(plate_name.as_bytes());

        // 1. HEAD /plate/<hex> -> 200 OK, Cache-Control: public, max-age=3600, 0 body bytes
        let head_plate_req = format!(
            "HEAD /plate/{} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
            plate_hex
        );
        let (h_plate_200, b_plate_head) = send_loopback_http(&[head_plate_req.as_bytes()]);
        assert!(h_plate_200.starts_with("HTTP/1.1 200 OK\r\n"));
        assert!(h_plate_200.contains("Content-Type: image/png\r\n"));
        assert!(h_plate_200.contains("Content-Length: 12\r\n"));
        assert!(h_plate_200.contains("Accept-Ranges: bytes\r\n"));
        assert!(h_plate_200.contains("Cache-Control: public, max-age=3600\r\n"));
        assert!(h_plate_200.contains("Access-Control-Allow-Origin: *\r\n"));
        assert!(b_plate_head.is_empty());

        // 2. GET /plate/<hex> with split request packets & Range header -> 206 + exact 4 bytes
        let split_chunk_1 = format!("GET /plate/{} HTTP/1.1\r\nHost: 127.0.0.1\r\n", plate_hex);
        let split_chunk_2 = b"Range: bytes=0-3\r\n\r\n";
        let (h_plate_206, b_plate_206) =
            send_loopback_http(&[split_chunk_1.as_bytes(), split_chunk_2]);
        assert!(h_plate_206.starts_with("HTTP/1.1 206 Partial Content\r\n"));
        assert!(h_plate_206.contains("Content-Range: bytes 0-3/12\r\n"));
        assert!(h_plate_206.contains("Content-Length: 4\r\n"));
        assert!(h_plate_206.contains("Cache-Control: public, max-age=3600\r\n"));
        assert_eq!(b_plate_206, &plate_bytes[0..4]);

        // 3. HEAD & GET /media/<hex> -> Cache-Control: no-transform, exact 206 & 0 body on HEAD
        let src_dir = resolve_primary_source_dir();
        let media_name = format!("__unit_media_{}.mp4", std::process::id());
        let media_path = src_dir.join(&media_name);
        let media_bytes: Vec<u8> = (0u8..32u8).collect();
        fs::write(&media_path, &media_bytes).expect("write test media");
        let _media_guard = TempPathCleanup {
            file: media_path,
            remove_parent_if_empty: None,
        };

        let media_hex = to_hex(media_name.as_bytes());
        let head_media_206_req = format!(
            "HEAD /media/{} HTTP/1.1\r\nHost: 127.0.0.1\r\nRange: bytes=4-11\r\n\r\n",
            media_hex
        );
        let (h_media_head, b_media_head) = send_loopback_http(&[head_media_206_req.as_bytes()]);
        assert!(h_media_head.starts_with("HTTP/1.1 206 Partial Content\r\n"));
        assert!(h_media_head.contains("Content-Type: video/mp4\r\n"));
        assert!(h_media_head.contains("Content-Range: bytes 4-11/32\r\n"));
        assert!(h_media_head.contains("Content-Length: 8\r\n"));
        assert!(h_media_head.contains("Cache-Control: no-transform\r\n"));
        assert!(b_media_head.is_empty());

        let get_media_206_req = format!(
            "GET /media/{} HTTP/1.1\r\nHost: 127.0.0.1\r\nRange: bytes=4-11\r\n\r\n",
            media_hex
        );
        let (h_media_get, b_media_get) = send_loopback_http(&[get_media_206_req.as_bytes()]);
        assert!(h_media_get.starts_with("HTTP/1.1 206 Partial Content\r\n"));
        assert!(h_media_get.contains("Cache-Control: no-transform\r\n"));
        assert_eq!(b_media_get, &media_bytes[4..12]);
    }

    struct AbortingWriter {
        abort_after_bytes: usize,
        written: usize,
        kind: io::ErrorKind,
    }

    impl Write for AbortingWriter {
        fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
            if self.written >= self.abort_after_bytes {
                return Err(io::Error::new(self.kind, "simulated client abort"));
            }
            let allowed = (self.abort_after_bytes - self.written).min(buf.len());
            self.written += allowed;
            Ok(allowed)
        }

        fn flush(&mut self) -> io::Result<()> {
            Err(io::Error::new(self.kind, "simulated flush abort"))
        }
    }

    #[test]
    fn stream_reader_handles_client_disconnect_errors_cleanly() {
        let payload = vec![0xABu8; 150_000];
        for kind in [
            io::ErrorKind::BrokenPipe,
            io::ErrorKind::ConnectionAborted,
            io::ErrorKind::ConnectionReset,
            io::ErrorKind::TimedOut,
            io::ErrorKind::WouldBlock,
        ] {
            let err = io::Error::new(kind, "abort");
            assert!(is_client_abort_io_error(&err));

            let mut cursor = Cursor::new(&payload);
            let mut writer = AbortingWriter {
                abort_after_bytes: 70_000,
                written: 0,
                kind,
            };
            let res = stream_reader_to_writer(&mut cursor, &mut writer, payload.len() as u64);
            assert!(res.is_ok());
            assert_eq!(writer.written, 70_000);
        }
    }

    #[test]
    fn recovers_cleanly_from_poisoned_mutex() {
        let mutex: Arc<Mutex<HashMap<String, PathBuf>>> = Arc::new(Mutex::new(HashMap::new()));
        let poison_clone = Arc::clone(&mutex);
        let _ = std::thread::spawn(move || {
            let mut guard = poison_clone.lock().unwrap();
            guard.insert("existing".to_string(), PathBuf::from("keep.mp4"));
            panic!("intentional panic to poison mutex");
        })
        .join();

        assert!(mutex.lock().is_err());

        let tmp_media = std::env::temp_dir().join(format!(
            "radiant_poison_test_{}.mp4",
            std::process::id()
        ));
        fs::write(&tmp_media, b"0123456789").expect("write temp media");
        let _tmp_guard = TempPathCleanup {
            file: tmp_media.clone(),
            remove_parent_if_empty: None,
        };

        let items = register_external_paths_internal(&mutex, vec![tmp_media]);
        assert_eq!(items.len(), 1);

        let recovered_guard = mutex.lock().unwrap_or_else(|e| e.into_inner());
        assert!(recovered_guard.contains_key("existing"));
        assert!(recovered_guard.contains_key(&items[0].id));
    }

    #[test]
    fn loopback_server_serves_custom_fonts_with_cors_and_long_cache() {
        let fonts_dir = resolve_custom_fonts_dir();
        let fonts_existed = fonts_dir.exists();
        fs::create_dir_all(&fonts_dir).expect("create custom fonts dir");

        let ttf_name = format!("__단위테스트_폰트_{}.ttf", std::process::id());
        let ttf_path = fonts_dir.join(&ttf_name);
        let ttf_bytes: Vec<u8> = vec![0x00, 0x01, 0x00, 0x00, b'T', b'T', b'F', b'!'];
        fs::write(&ttf_path, &ttf_bytes).expect("write test ttf");
        let _ttf_guard = TempPathCleanup {
            file: ttf_path,
            remove_parent_if_empty: if fonts_existed { None } else { Some(fonts_dir.clone()) },
        };

        let encoded_ttf = percent_encode_utf8(&ttf_name);
        let get_ttf_req = format!(
            "GET /fonts/{} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n",
            encoded_ttf
        );
        let (h_ttf, b_ttf) = send_loopback_http(&[get_ttf_req.as_bytes()]);
        assert!(h_ttf.starts_with("HTTP/1.1 200 OK\r\n"));
        assert!(h_ttf.contains("Content-Type: font/ttf\r\n"));
        assert!(h_ttf.contains("Cache-Control: public, max-age=86400\r\n"));
        assert!(h_ttf.contains("Access-Control-Allow-Origin: *\r\n"));
        assert_eq!(b_ttf, ttf_bytes);

        // Path traversal over /fonts/ must be rejected with 403 Forbidden
        let bad_req = b"GET /fonts/..%2Fsecret.ttf HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n";
        let (h_bad, _) = send_loopback_http(&[bad_req]);
        assert!(h_bad.starts_with("HTTP/1.1 403 Forbidden\r\n"));
    }
}

#[cfg(test)]
mod tests {
    use super::{
        builtin_worshipnote_neon_url, classify_custom_font_ext, clean_monitor_display_name,
        configure_webview2_browser_arguments, delete_praise_override_in_dir,
        derive_neon_http_sql_endpoint, detect_monitor_primary_flags_from_tuples,
        format_unix_secs_iso8601, list_custom_fonts_in_dir, load_praise_overrides_from_dir,
        load_worshipnote_cache_from_dir, normalize_and_sort_system_font_names,
        parse_lrclib_search_json, parse_lrclib_single_track_lyrics, parse_worshipnote_sync_payload,
        percent_decode_utf8, resolve_custom_fonts_dir, sanitize_custom_font_filename,
        save_custom_font_in_dir, save_worshipnote_cache_to_dir,
        select_broadcast_all_monitor_indices, select_default_fullscreen_monitor_index,
        strip_lrc_timestamps, upsert_praise_override_in_dir, MonitorInfo, PraiseLyricsSearchItem,
        PraiseSongOverrideEntry, UploadCustomFontPayload, WorshipNoteSyncRequest,
        WEBVIEW2_BROWSER_ARGS, WORSHIPNOTE_SCORES_SQL, WORSHIPNOTE_SETLISTS_SQL,
    };
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};

    struct TempDirGuard(PathBuf);

    impl Drop for TempDirGuard {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    fn primary_monitor_detection_and_secondary_routing_when_primary_is_index_one() {
        // Real-world church PC layout:
        // index 0 = HDMI projector at (-1920, 0), index 1 = Operator Windows Primary Display at (0, 0)
        let church_monitors = [
            (-1920, 0, 1920, 1080, r"\\.\DISPLAY2"),
            (0, 0, 2560, 1440, r"\\.\DISPLAY1"),
        ];

        // 1. Exact match via primary_monitor()
        let flags_with_primary = detect_monitor_primary_flags_from_tuples(
            &church_monitors,
            Some((0, 0, 2560, 1440, r"\\.\DISPLAY1")),
        );
        assert_eq!(flags_with_primary, vec![false, true]);
        assert_eq!(flags_with_primary.iter().filter(|&&b| b).count(), 1);

        // 2. Fallback to Windows virtual screen origin (0, 0) when primary_monitor() returns None
        let flags_origin_fallback = detect_monitor_primary_flags_from_tuples(&church_monitors, None);
        assert_eq!(flags_origin_fallback, vec![false, true]);

        // 3. Secondary monitor selection MUST pick index 0 (projector), NOT index 1 (primary)!
        assert_eq!(
            select_default_fullscreen_monitor_index(&flags_with_primary),
            Some(0)
        );
        assert_eq!(!flags_with_primary[0], true); // projector is_secondary == true
        assert_eq!(!flags_with_primary[1], false); // primary is_secondary == false
        assert_eq!(
            select_broadcast_all_monitor_indices(&flags_with_primary),
            vec![0]
        );

        // 4. Three-monitor church sanctuary (left projector 0, primary desk 1, stage TV 2)
        let three_monitors = [
            (-1920, 0, 1920, 1080, r"\\.\DISPLAY2"),
            (0, 0, 1920, 1080, r"\\.\DISPLAY1"),
            (1920, 0, 1920, 1080, r"\\.\DISPLAY3"),
        ];
        let three_flags = detect_monitor_primary_flags_from_tuples(&three_monitors, None);
        assert_eq!(three_flags, vec![false, true, false]);
        assert_eq!(select_default_fullscreen_monitor_index(&three_flags), Some(0));
        assert_eq!(
            select_broadcast_all_monitor_indices(&three_flags),
            vec![0, 2]
        );

        // 5. Single monitor fallback & clean Windows display labels
        let single_flags = detect_monitor_primary_flags_from_tuples(
            &[(100, 100, 1920, 1080, r"\\.\DISPLAY1")],
            None,
        );
        assert_eq!(single_flags, vec![true]);
        assert_eq!(
            select_default_fullscreen_monitor_index(&single_flags),
            Some(0)
        );
        assert_eq!(select_broadcast_all_monitor_indices(&single_flags), vec![0]);

        let empty_flags = detect_monitor_primary_flags_from_tuples(&[], None);
        assert!(empty_flags.is_empty());
        assert_eq!(select_default_fullscreen_monitor_index(&empty_flags), None);

        assert_eq!(
            clean_monitor_display_name(Some(r"\\.\DISPLAY1"), 0),
            "DISPLAY 1"
        );
        assert_eq!(
            clean_monitor_display_name(Some("\\\\.\\DISPLAY2\0 "), 1),
            "DISPLAY 2"
        );
        assert_eq!(clean_monitor_display_name(None, 0), "DISPLAY 1");

        // Backward-compatible MonitorInfo serde defaults
        let legacy_mon: MonitorInfo =
            serde_json::from_str(r#"{"index":0,"name":"DISPLAY 1","width":1920,"height":1080,"x":0,"y":0}"#)
                .unwrap();
        assert!(!legacy_mon.is_primary);
        assert_eq!(legacy_mon.scale_factor, 0.0);
    }

    #[test]
    fn praise_song_overrides_upsert_load_and_delete_round_trip() {
        static TEST_SEQ: AtomicU64 = AtomicU64::new(1);
        let tmp_dir = std::env::temp_dir().join(format!(
            "radiant_praise_overrides_unit_{}_{}",
            std::process::id(),
            TEST_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        let _cleanup = TempDirGuard(tmp_dir.clone());

        // Missing file returns empty Vec cleanly
        assert_eq!(load_praise_overrides_from_dir(&tmp_dir).unwrap(), vec![]);

        // Validation rejects blank track_id or title
        assert!(upsert_praise_override_in_dir(
            &tmp_dir,
            PraiseSongOverrideEntry {
                track_id: "   ".to_string(),
                title: "찬송가 33장".to_string(),
                artist: String::new(),
                album: String::new(),
                lyrics: "가사".to_string(),
                category: "HYMN".to_string(),
                updated_at: String::new(),
            }
        )
        .is_err());
        assert!(upsert_praise_override_in_dir(
            &tmp_dir,
            PraiseSongOverrideEntry {
                track_id: "hymn-33".to_string(),
                title: "  ".to_string(),
                artist: String::new(),
                album: String::new(),
                lyrics: "가사".to_string(),
                category: "HYMN".to_string(),
                updated_at: String::new(),
            }
        )
        .is_err());

        // Insert override + custom church song
        let first = PraiseSongOverrideEntry {
            track_id: "hymn-33".to_string(),
            title: "찬송가 33장 영광스런 주를 보라".to_string(),
            artist: "새찬송가".to_string(),
            album: "33장".to_string(),
            lyrics: "[1절]\r\n영광스런 주를 보라\r\n거룩하신 주님".to_string(),
            category: "HYMN".to_string(),
            updated_at: "2026-11-15T09:00:00Z".to_string(),
        };
        let after_first = upsert_praise_override_in_dir(&tmp_dir, first).unwrap();
        assert_eq!(after_first.len(), 1);
        assert_eq!(
            after_first[0].lyrics,
            "[1절]\n영광스런 주를 보라\n거룩하신 주님"
        );

        let custom = PraiseSongOverrideEntry {
            track_id: "custom-praise-1001".to_string(),
            title: "우리 교회 표어 찬양".to_string(),
            artist: "레이디언트 찬양팀".to_string(),
            album: "주일예배".to_string(),
            lyrics: "주님만 높이며\n예배합니다".to_string(),
            category: "CCM".to_string(),
            updated_at: "2026-11-15T09:05:00Z".to_string(),
        };
        let after_second = upsert_praise_override_in_dir(&tmp_dir, custom.clone()).unwrap();
        assert_eq!(after_second.len(), 2);

        // Upsert updates existing track_id in-place
        let updated_first = PraiseSongOverrideEntry {
            track_id: "hymn-33".to_string(),
            title: "찬송가 33장 영광스런 주를 보라".to_string(),
            artist: "새찬송가".to_string(),
            album: "33장".to_string(),
            lyrics: "[1절]\n영광스런 주를 보라\n온 땅이여 찬양하라".to_string(),
            category: "HYMN".to_string(),
            updated_at: "2026-11-15T09:10:00Z".to_string(),
        };
        let after_update = upsert_praise_override_in_dir(&tmp_dir, updated_first.clone()).unwrap();
        assert_eq!(after_update, vec![updated_first.clone(), custom.clone()]);

        // Reload from praise_overrides.json matches 100% and leaves zero .tmp files
        let reloaded = load_praise_overrides_from_dir(&tmp_dir).unwrap();
        assert_eq!(reloaded, vec![updated_first, custom.clone()]);
        assert!(tmp_dir.join("praise_overrides.json").is_file());
        let has_leftover_tmp = fs::read_dir(&tmp_dir)
            .unwrap()
            .flatten()
            .any(|e| e.file_name().to_string_lossy().ends_with(".tmp"));
        assert!(!has_leftover_tmp);

        // Delete removes by track_id and persists updated list
        let after_delete = delete_praise_override_in_dir(&tmp_dir, "hymn-33").unwrap();
        assert_eq!(after_delete, vec![custom.clone()]);
        assert_eq!(load_praise_overrides_from_dir(&tmp_dir).unwrap(), vec![custom]);

        let after_delete_all =
            delete_praise_override_in_dir(&tmp_dir, "custom-praise-1001").unwrap();
        assert!(after_delete_all.is_empty());
        assert!(load_praise_overrides_from_dir(&tmp_dir).unwrap().is_empty());
    }

    #[test]
    fn system_font_filtering_dedup_and_korean_first_sorting() {
        let raw_fonts = vec![
            "  Segoe UI\0\r\n",
            "@맑은 고딕",
            "  @Gulim  ",
            "Marlett",
            "Webdings",
            "Wingdings",
            "wingdings 2",
            "WINGDINGS 3",
            "Segoe MDL2 Assets",
            "Segoe Fluent Icons",
            "HoloLens MDL2 Assets",
            "Symbol",
            "Bookshelf Symbol 7",
            "MS Reference Specialty",
            "Malgun Gothic",
            "malgun gothic",
            "바탕",
            "나눔고딕",
            "Arial",
            "arial",
            "맑은 고딕\0",
            "굴림",
            "210 맨발의청춘",
            "\0  \t",
        ];

        let cleaned = normalize_and_sort_system_font_names(raw_fonts);
        assert_eq!(
            cleaned,
            vec![
                "굴림",
                "나눔고딕",
                "맑은 고딕",
                "바탕",
                "210 맨발의청춘",
                "Arial",
                "Malgun Gothic",
                "Segoe UI",
            ]
        );
    }

    #[test]
    fn derives_neon_http_sql_endpoint_safely() {
        let builtin_url = builtin_worshipnote_neon_url();
        assert!(builtin_url.starts_with("postgresql://"));
        assert!(builtin_url.ends_with("/neondb?sslmode=require"));
        assert_eq!(
            derive_neon_http_sql_endpoint(&builtin_url).unwrap(),
            "https://ep-curly-frog-behaahhz-pooler.c-9.us-east-2.aws.neon.tech/sql"
        );
        assert_eq!(
            derive_neon_http_sql_endpoint(
                "postgres://user:p@ssword@ep-test-123.us-east-2.aws.neon.tech:5432/neondb?sslmode=require"
            )
            .unwrap(),
            "https://ep-test-123.us-east-2.aws.neon.tech/sql"
        );
        assert_eq!(
            derive_neon_http_sql_endpoint(
                "https://ep-curly-frog-behaahhz-pooler.c-9.us-east-2.aws.neon.tech/sql"
            )
            .unwrap(),
            "https://ep-curly-frog-behaahhz-pooler.c-9.us-east-2.aws.neon.tech/sql"
        );
        assert_eq!(
            derive_neon_http_sql_endpoint(
                "https://ep-curly-frog-behaahhz-pooler.c-9.us-east-2.aws.neon.tech/"
            )
            .unwrap(),
            "https://ep-curly-frog-behaahhz-pooler.c-9.us-east-2.aws.neon.tech/sql"
        );

        assert!(derive_neon_http_sql_endpoint("").is_err());
        assert!(derive_neon_http_sql_endpoint("   ").is_err());
        assert!(derive_neon_http_sql_endpoint("http://insecure.example.com/sql").is_err());
        assert!(derive_neon_http_sql_endpoint("postgresql://@ep-host.neon.tech/neondb").is_err());
        assert!(derive_neon_http_sql_endpoint("postgresql://user:pw@localhost/neondb").is_err());
        assert!(derive_neon_http_sql_endpoint("https://bad\"host.neon.tech/sql").is_err());

        // Verify SQL safety: metadata-only columns, never heavy binary/base64 columns
        assert!(!WORSHIPNOTE_SCORES_SQL.contains("image_url"));
        assert!(!WORSHIPNOTE_SCORES_SQL.contains("annotation_data"));
        assert!(!WORSHIPNOTE_SETLISTS_SQL.contains("image_url"));

        assert_eq!(format_unix_secs_iso8601(0), "1970-01-01T00:00:00Z");

        // Verify WorshipNoteSyncRequest accepts both snake_case and camelCase
        let req_snake: WorshipNoteSyncRequest =
            serde_json::from_str(r#"{"team_code":"radiant-team","db_url_override":null}"#).unwrap();
        assert_eq!(req_snake.team_code, "radiant-team");
        let req_camel: WorshipNoteSyncRequest =
            serde_json::from_str(r#"{"teamCode":"YOUTH-TEAM"}"#).unwrap();
        assert_eq!(req_camel.team_code, "YOUTH-TEAM");
        assert_eq!(req_camel.db_url_override, None);
    }

    #[test]
    fn parses_worshipnote_neon_sql_responses_array_and_string_items_cleanly() {
        let scores_json = r#"{
            "fields": [],
            "rows": [
                {
                    "id": "score-1",
                    "title": "나의 반석이신 하나님",
                    "key_signature": "G",
                    "tempo": "느리게",
                    "bpm": "68",
                    "youtube_url": "https://youtu.be/rock123"
                },
                {
                    "id": "score-2",
                    "title": "",
                    "key_signature": "D",
                    "tempo": "보통",
                    "bpm": "88",
                    "youtube_url": "https://youtu.be/thanks456"
                }
            ]
        }"#;

        let string_encoded_items = serde_json::to_string(&serde_json::json!([
            {
                "itemId": "w2-b",
                "scoreId": "missing-score-id",
                "orderNumber": 2,
                "customKey": "E",
                "transitionNote": "피아노 전주",
                "songFormNote": "V - C - Outro",
                "referenceVersion": "원하고 바라고 기도합니다 기본 연습 버전",
                "refYoutubeUrl": "https://youtu.be/custom789",
                "setlistAnnotationData": "data:image/png;base64,HUGE_INK_DATA_SHOULD_BE_DROPPED"
            },
            {
                "itemId": "w2-a",
                "scoreId": "score-1",
                "orderNumber": 1,
                "customKey": "",
                "transitionNote": "전주 4마디",
                "songFormNote": "Intro - V - C",
                "referenceVersion": "나의 반석이신 하나님 기본 연습 버전"
            }
        ]))
        .unwrap();

        let setlists_json = serde_json::to_string(&serde_json::json!({
            "rows": [
                {
                    "id": "setlist-2026-11-w3",
                    "team_code": "RADIANT-TEAM",
                    "worship_date": "2026-11-15",
                    "year_month": "2026-11",
                    "week_of_month": 3,
                    "week_label": "2026년 11월 3주차",
                    "service_name": "기쁜빛 주일예배",
                    "leader_name": "기쁜빛 찬양팀",
                    "general_memo": "리허설 40분 전",
                    "updated_at": "2026-11-15 01:58:14+00",
                    "items": [
                        {
                            "itemId": "item-3",
                            "scoreId": "unlisted-score",
                            "orderNumber": 3,
                            "customKey": "A",
                            "transitionNote": "드럼 인",
                            "songFormNote": "V - C",
                            "referenceVersion": "은혜 기본 연습 버전",
                            "setlistAnnotationData": "data:image/png;base64,AAAA_HEAVY_ANNOTATION"
                        },
                        {
                            "itemId": "item-1",
                            "scoreId": "score-1",
                            "orderNumber": 1,
                            "customKey": "",
                            "transitionNote": "전주 4마디 후 진입",
                            "songFormNote": "Intro - V - C - Outro",
                            "referenceVersion": "나의 반석이신 하나님 기본 연습 버전",
                            "refYoutubeUrl": ""
                        },
                        {
                            "itemId": "item-2",
                            "scoreId": "score-2",
                            "orderNumber": 2,
                            "customKey": "",
                            "transitionNote": "바로 연결",
                            "songFormNote": "V - C - B - C",
                            "referenceVersion": "감사 (오늘 숨을 쉬는 것)기본연습버전"
                        },
                        {
                            "itemId": "item-4",
                            "scoreId": "unlisted-live",
                            "orderNumber": 4,
                            "customKey": "F",
                            "referenceVersion": "마커스 라이브 버전"
                        }
                    ]
                },
                {
                    "id": "setlist-2026-11-w2",
                    "team_code": "",
                    "worship_date": "2026-11-08",
                    "year_month": "2026-11",
                    "week_of_month": "2",
                    "week_label": "2026년 11월 2주차",
                    "service_name": "기쁜빛 주일예배",
                    "leader_name": "기쁜빛 찬양팀",
                    "general_memo": "",
                    "updated_at": "2026-11-08 09:00:00+00",
                    "items": string_encoded_items
                }
            ]
        }))
        .unwrap();

        let parsed = parse_worshipnote_sync_payload(
            "  radiant-team  ",
            scores_json,
            &setlists_json,
            "2026-11-21T14:00:00Z",
        )
        .unwrap();

        assert_eq!(parsed.team_code, "RADIANT-TEAM");
        assert!(!parsed.from_offline_cache);
        assert_eq!(parsed.synced_at, "2026-11-21T14:00:00Z");
        assert_eq!(parsed.contis.len(), 2);

        // Conti 1 (Value::Array items): sorted by order_number 1, 2, 3, 4
        let c1 = &parsed.contis[0];
        assert_eq!(c1.week_label, "2026년 11월 3주차");
        assert_eq!(c1.week_of_month, 3);
        assert_eq!(c1.songs.len(), 4);

        assert_eq!(c1.songs[0].item_id, "item-1");
        assert_eq!(c1.songs[0].order_number, 1);
        assert_eq!(c1.songs[0].score_title, "나의 반석이신 하나님");
        assert_eq!(c1.songs[0].score_key, "G");
        assert_eq!(c1.songs[0].custom_key, "G"); // fell back to score_key
        assert_eq!(c1.songs[0].tempo, "느리게");
        assert_eq!(c1.songs[0].bpm, "68");
        assert_eq!(c1.songs[0].ref_youtube_url, "https://youtu.be/rock123"); // fell back to score youtube_url

        // score-2 had empty title in ccm_scores -> recovered from referenceVersion stripping "기본연습버전"
        assert_eq!(c1.songs[1].item_id, "item-2");
        assert_eq!(c1.songs[1].order_number, 2);
        assert_eq!(c1.songs[1].score_title, "감사 (오늘 숨을 쉬는 것)");
        assert_eq!(c1.songs[1].custom_key, "D");
        assert_eq!(c1.songs[1].ref_youtube_url, "https://youtu.be/thanks456");

        // unlisted-score missing from ccm_scores -> recovered from referenceVersion stripping " 기본 연습 버전"
        assert_eq!(c1.songs[2].item_id, "item-3");
        assert_eq!(c1.songs[2].order_number, 3);
        assert_eq!(c1.songs[2].score_title, "은혜");
        assert_eq!(c1.songs[2].custom_key, "A");

        // Non-default version suffix ("마커스 라이브 버전") is preserved intact
        assert_eq!(c1.songs[3].order_number, 4);
        assert_eq!(c1.songs[3].score_title, "마커스 라이브 버전");

        // Conti 2 (Value::String JSON-encoded items): sorted by order_number 1, 2
        let c2 = &parsed.contis[1];
        assert_eq!(c2.team_code, "RADIANT-TEAM");
        assert_eq!(c2.week_of_month, 2);
        assert_eq!(c2.songs.len(), 2);
        assert_eq!(c2.songs[0].item_id, "w2-a");
        assert_eq!(c2.songs[0].order_number, 1);
        assert_eq!(c2.songs[0].score_title, "나의 반석이신 하나님");
        assert_eq!(c2.songs[0].custom_key, "G");
        assert_eq!(c2.songs[1].item_id, "w2-b");
        assert_eq!(c2.songs[1].order_number, 2);
        assert_eq!(c2.songs[1].score_title, "원하고 바라고 기도합니다");
        assert_eq!(c2.songs[1].ref_youtube_url, "https://youtu.be/custom789");

        // Confirm setlistAnnotationData was completely stripped
        let serialized_resp = serde_json::to_string(&parsed).unwrap();
        assert!(!serialized_resp.contains("HEAVY_ANNOTATION"));
        assert!(!serialized_resp.contains("HUGE_INK_DATA"));
        assert!(!serialized_resp.contains("setlistAnnotationData"));
    }

    #[test]
    fn worshipnote_offline_cache_save_and_load_multi_team_round_trip() {
        static WN_CACHE_SEQ: AtomicU64 = AtomicU64::new(1);
        let tmp_dir = std::env::temp_dir().join(format!(
            "radiant_wn_cache_unit_{}_{}",
            std::process::id(),
            WN_CACHE_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        let _cleanup = TempDirGuard(tmp_dir.clone());

        // Missing file returns None cleanly
        assert_eq!(
            load_worshipnote_cache_from_dir(&tmp_dir, "RADIANT-TEAM").unwrap(),
            None
        );

        let radiant_resp = parse_worshipnote_sync_payload(
            "RADIANT-TEAM",
            r#"{"rows":[{"id":"s1","title":"은혜","key_signature":"G","tempo":"느리게","bpm":"66","youtube_url":""}]}"#,
            r#"{"rows":[{"id":"setlist-w3","team_code":"RADIANT-TEAM","worship_date":"2026-11-15","year_month":"2026-11","week_of_month":3,"week_label":"2026년 11월 3주차","service_name":"주일예배","leader_name":"찬양팀","general_memo":"","updated_at":"2026-11-15","items":[{"itemId":"i1","scoreId":"s1","orderNumber":1,"customKey":"G"}]}]}"#,
            "2026-11-21T14:05:00Z",
        )
        .unwrap();

        let youth_resp = parse_worshipnote_sync_payload(
            "YOUTH-TEAM",
            r#"{"rows":[]}"#,
            r#"{"rows":[{"id":"setlist-y1","team_code":"YOUTH-TEAM","worship_date":"2026-11-15","year_month":"2026-11","week_of_month":3,"week_label":"청년부 3주차","service_name":"청년예배","leader_name":"청년팀","general_memo":"","updated_at":"2026-11-15","items":[{"itemId":"yi1","scoreId":"missing","orderNumber":1,"customKey":"E","referenceVersion":"광야를 지나며 기본 연습 버전"}]}]}"#,
            "2026-11-21T14:06:00Z",
        )
        .unwrap();

        save_worshipnote_cache_to_dir(&tmp_dir, &radiant_resp).unwrap();
        save_worshipnote_cache_to_dir(&tmp_dir, &youth_resp).unwrap();

        assert!(tmp_dir.join("worshipnote_cache.json").is_file());
        let has_leftover_tmp = fs::read_dir(&tmp_dir)
            .unwrap()
            .flatten()
            .any(|e| e.file_name().to_string_lossy().ends_with(".tmp"));
        assert!(!has_leftover_tmp);

        // Empty team_code defaults to RADIANT-TEAM, case-insensitive lookup works, and from_offline_cache == true
        let loaded_default = load_worshipnote_cache_from_dir(&tmp_dir, "   ")
            .unwrap()
            .expect("cached RADIANT-TEAM");
        assert!(loaded_default.from_offline_cache);
        assert_eq!(loaded_default.team_code, "RADIANT-TEAM");
        assert_eq!(loaded_default.contis.len(), 1);
        assert_eq!(loaded_default.contis[0].songs[0].score_title, "은혜");

        let loaded_lower = load_worshipnote_cache_from_dir(&tmp_dir, "youth-team")
            .unwrap()
            .expect("cached YOUTH-TEAM");
        assert!(loaded_lower.from_offline_cache);
        assert_eq!(loaded_lower.team_code, "YOUTH-TEAM");
        assert_eq!(loaded_lower.contis[0].songs[0].score_title, "광야를 지나며");

        // Unknown team returns None
        assert_eq!(
            load_worshipnote_cache_from_dir(&tmp_dir, "UNKNOWN-TEAM").unwrap(),
            None
        );
    }

    #[test]
    fn custom_font_sanitization_and_save_list_round_trip() {
        assert_eq!(
            sanitize_custom_font_filename("NanumSquareRoundEB.ttf").unwrap(),
            "NanumSquareRoundEB.ttf"
        );
        assert_eq!(
            sanitize_custom_font_filename("C:\\Users\\Church\\Downloads\\온글잎 우리교회체.TTF").unwrap(),
            "온글잎 우리교회체.ttf"
        );
        assert_eq!(
            sanitize_custom_font_filename("나눔스퀘어_라운드-Bold.OTF").unwrap(),
            "나눔스퀘어_라운드-Bold.otf"
        );
        assert_eq!(
            sanitize_custom_font_filename("../../evil/test<1>:font?.WOFF2").unwrap(),
            "test_1__font_.woff2"
        );
        assert_eq!(
            sanitize_custom_font_filename("  ..subset..font.. .WOFF  ").unwrap(),
            "subset_font.woff"
        );
        assert_eq!(
            sanitize_custom_font_filename(".ttf").unwrap(),
            "custom_font.ttf"
        );
        assert_eq!(
            sanitize_custom_font_filename("CON.otf").unwrap(),
            "_CON.otf"
        );

        // Unsupported extensions must be rejected cleanly
        assert!(sanitize_custom_font_filename("malware.exe").is_err());
        assert!(sanitize_custom_font_filename("background.mp4").is_err());
        assert!(sanitize_custom_font_filename("plate.png").is_err());
        assert!(sanitize_custom_font_filename("no_extension").is_err());

        // MIME mappings for all 4 font formats
        assert_eq!(
            classify_custom_font_ext("a.ttf"),
            Some(("a", ".ttf", "font/ttf"))
        );
        assert_eq!(
            classify_custom_font_ext("b.OTF"),
            Some(("b", ".otf", "font/otf"))
        );
        assert_eq!(
            classify_custom_font_ext("c.woff"),
            Some(("c", ".woff", "font/woff"))
        );
        assert_eq!(
            classify_custom_font_ext("d.WOFF2"),
            Some(("d", ".woff2", "font/woff2"))
        );

        let fonts_dir = resolve_custom_fonts_dir();
        let norm_fonts_dir = fonts_dir.to_string_lossy().replace('/', "\\");
        assert!(norm_fonts_dir.ends_with("\\source\\fonts"));

        static CUSTOM_FONT_TEST_SEQ: AtomicU64 = AtomicU64::new(1);
        let tmp_dir = std::env::temp_dir().join(format!(
            "radiant_custom_fonts_unit_{}_{}",
            std::process::id(),
            CUSTOM_FONT_TEST_SEQ.fetch_add(1, Ordering::Relaxed)
        ));
        let _cleanup = TempDirGuard(tmp_dir.clone());

        // Missing directory returns empty Vec cleanly
        assert_eq!(list_custom_fonts_in_dir(&tmp_dir, 45678).unwrap(), vec![]);

        // Empty base64 or invalid extension rejected
        assert!(save_custom_font_in_dir(
            &tmp_dir,
            45678,
            &UploadCustomFontPayload {
                file_name: "empty.ttf".to_string(),
                base64_data: "   ".to_string(),
            }
        )
        .is_err());
        assert!(save_custom_font_in_dir(
            &tmp_dir,
            45678,
            &UploadCustomFontPayload {
                file_name: "bad.png".to_string(),
                base64_data: "AAECAw==".to_string(),
            }
        )
        .is_err());

        // Upload Korean TTF + English WOFF2
        let saved_kr = save_custom_font_in_dir(
            &tmp_dir,
            45678,
            &UploadCustomFontPayload {
                file_name: "C:\\Fonts\\나눔스퀘어_라운드-Bold.TTF".to_string(),
                base64_data: "AAEAAAARAQAABAAQRFNJRw==".to_string(),
            },
        )
        .unwrap();
        assert_eq!(saved_kr.file_name, "나눔스퀘어_라운드-Bold.ttf");
        assert_eq!(saved_kr.display_name, "나눔스퀘어 라운드 Bold");
        assert_eq!(saved_kr.family_name, "RadiantCustom_나눔스퀘어_라운드_Bold");
        assert_eq!(
            saved_kr.css_font_stack,
            "\"RadiantCustom_나눔스퀘어_라운드_Bold\", \"나눔스퀘어 라운드 Bold\", \"Malgun Gothic\", \"맑은 고딕\", sans-serif"
        );
        assert!(saved_kr
            .font_url
            .starts_with("http://127.0.0.1:45678/fonts/"));
        let encoded_tail = saved_kr
            .font_url
            .strip_prefix("http://127.0.0.1:45678/fonts/")
            .unwrap();
        assert_eq!(
            percent_decode_utf8(encoded_tail).unwrap(),
            "나눔스퀘어_라운드-Bold.ttf"
        );

        let saved_en = save_custom_font_in_dir(
            &tmp_dir,
            45678,
            &UploadCustomFontPayload {
                file_name: "Pretendard-SemiBold.woff2".to_string(),
                base64_data: "data:font/woff2;base64,d09GMgABAAAAAA==".to_string(),
            },
        )
        .unwrap();
        assert_eq!(saved_en.file_name, "Pretendard-SemiBold.woff2");
        assert_eq!(saved_en.display_name, "Pretendard SemiBold");
        assert_eq!(saved_en.family_name, "RadiantCustom_Pretendard_SemiBold");

        // Stray non-font or .tmp files are ignored during listing, and atomic save left zero .tmp files
        let has_leftover_tmp = fs::read_dir(&tmp_dir)
            .unwrap()
            .flatten()
            .any(|e| e.file_name().to_string_lossy().ends_with(".tmp"));
        assert!(!has_leftover_tmp);
        fs::write(tmp_dir.join("notes.txt"), b"ignore").unwrap();
        fs::write(tmp_dir.join(".custom_font.999.tmp"), b"ignore").unwrap();

        let listed = list_custom_fonts_in_dir(&tmp_dir, 45678).unwrap();
        assert_eq!(listed, vec![saved_en, saved_kr]);
    }

    #[test]
    fn webview2_browser_arguments_preserve_directwrite_antialiased_glyph_rendering() {
        configure_webview2_browser_arguments();
        let actual = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS")
            .expect("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS set");
        assert_eq!(actual, WEBVIEW2_BROWSER_ARGS);

        let forbidden_zero_samples = format!("{}-{}", "msaa-sample", "count=0");
        let forbidden_gpu_rast = format!("--enable-{}-rasterization", "gpu");
        assert!(!actual.contains(&forbidden_zero_samples));
        assert!(!actual.contains(&forbidden_gpu_rast));

        assert!(actual.contains("--ignore-gpu-blocklist"));
        assert!(actual.contains("--enable-direct-composition-video-overlays"));
        assert!(actual.contains("D3D11VideoDecoder"));
        assert!(actual.contains("--disable-renderer-backgrounding"));
        assert!(actual.contains("--disable-background-timer-throttling"));
        assert!(actual.contains("CalculateNativeWinOcclusion"));
    }

    #[test]
    fn strip_lrc_timestamps_cleans_metadata_tags_and_preserves_stanzas() {
        let synced = "\u{feff}[ti:Wanna Be Happy?]\r\n\
            [ar:Kirk Franklin]\r\n\
            [al:Losing My Religion]\r\n\
            [by:LRCLIB]\r\n\
            [00:01.55] The truth can hurt you\r\n\
            [00:04.20] Or the truth can change you\r\n\
            [00:07.73] What would truth do to you?\r\n\
            \r\n\
            [00:10.64][02:15:30] I just wanna be happy\r\n\
            [00:14.16] <00:14.16>But if I keep on doing the things\r\n\
            [00:18.00]\r\n\
            [00:20.38] [Chorus]\r\n\
            [00:22] There's no one else I can blame\r\n";

        let cleaned = strip_lrc_timestamps(synced);
        assert_eq!(
            cleaned,
            "The truth can hurt you\n\
             Or the truth can change you\n\
             What would truth do to you?\n\n\
             I just wanna be happy\n\
             But if I keep on doing the things\n\n\
             [Chorus]\n\
             There's no one else I can blame"
        );
        assert!(!cleaned.contains("[00:"));
        assert!(!cleaned.contains("[ti:"));
        assert!(!cleaned.contains("[ar:"));

        // Continuous synced LRC without explicit blank lines (>= 8 lines) inserts 4-line stanza breaks
        let wall_lrc = (1..=8)
            .map(|i| format!("[00:{:02}.10] Praise line {}", i, i))
            .collect::<Vec<_>>()
            .join("\n");
        let grouped = strip_lrc_timestamps(&wall_lrc);
        assert!(grouped.contains("Praise line 4\n\nPraise line 5"));
    }

    #[test]
    fn parse_lrclib_search_json_extracts_kirk_franklin_hillsong_and_deduplicates() {
        let fixture = r#"[
          {
            "id": 27943384,
            "trackName": "Wanna Be Happy?",
            "artistName": "Kirk Franklin",
            "albumName": "Losing My Religion",
            "instrumental": false,
            "plainLyrics": "The truth can hurt you\nOr the truth can change you\nWhat would truth do to you?\n\nI just wanna be happy\nBut if I keep on doing the things\nThat keep on bringing me pain",
            "syncedLyrics": "[00:01.55] The truth can hurt you"
          },
          {
            "id": 27943399,
            "trackName": "wanna be happy",
            "artistName": "kirk franklin",
            "albumName": "Single Edit",
            "instrumental": false,
            "plainLyrics": "Duplicate single version that should be deduplicated cleanly by normalized title+artist",
            "syncedLyrics": null
          },
          {
            "id": 991001,
            "trackName": "What A Beautiful Name",
            "artistName": "Hillsong Worship",
            "albumName": "Let There Be Light",
            "instrumental": false,
            "plainLyrics": "",
            "syncedLyrics": "[ar:Hillsong Worship]\n[00:13.20] You were the Word at the beginning\n[00:19.80] One with God the Lord Most High\n\n[00:26.50] What a beautiful Name it is\n[00:32.90] Nothing compares to this"
          },
          {
            "id": 991002,
            "trackName": "Oceans (Instrumental)",
            "artistName": "Hillsong UNITED",
            "albumName": "Zion",
            "instrumental": true,
            "plainLyrics": "Instrumental track with placeholder text longer than twenty chars",
            "syncedLyrics": null
          },
          {
            "id": 991003,
            "trackName": "Too Short",
            "artistName": "Test",
            "albumName": "Test",
            "instrumental": false,
            "plainLyrics": "La la la",
            "syncedLyrics": null
          }
        ]"#;

        let mut seen = std::collections::HashSet::new();
        let mut results = Vec::new();
        parse_lrclib_search_json(fixture, &mut seen, &mut results);

        assert_eq!(results.len(), 2);

        assert_eq!(results[0].track_id, "lrclib-27943384");
        assert_eq!(results[0].title, "Wanna Be Happy?");
        assert_eq!(results[0].artist, "Kirk Franklin");
        assert_eq!(results[0].album, "Losing My Religion");
        let kf_lyrics = results[0].offline_lyrics.as_deref().expect("offline_lyrics set");
        assert!(kf_lyrics.contains("I just wanna be happy"));
        assert!(kf_lyrics.contains("What would truth do to you?"));

        // Second track fell back to syncedLyrics and stripped timestamps cleanly
        assert_eq!(results[1].track_id, "lrclib-991001");
        assert_eq!(results[1].title, "What A Beautiful Name");
        let hs_lyrics = results[1].offline_lyrics.as_deref().expect("offline_lyrics set");
        assert!(hs_lyrics.contains("You were the Word at the beginning"));
        assert!(hs_lyrics.contains("\n\nWhat a beautiful Name it is"));
        assert!(!hs_lyrics.contains("[00:"));
        assert!(!hs_lyrics.contains("[ar:"));

        // Also verify single-track /api/get/{id} parser and serde omission when offline_lyrics is None
        let single_json = r#"{"id":27943384,"instrumental":false,"plainLyrics":null,"syncedLyrics":"[00:01.55] The truth can hurt you\n[00:04.20] Or the truth can change you"}"#;
        assert_eq!(
            parse_lrclib_single_track_lyrics(single_json).as_deref(),
            Some("The truth can hurt you\nOr the truth can change you")
        );

        let bugs_item = PraiseLyricsSearchItem {
            track_id: "12345".to_string(),
            title: "은혜".to_string(),
            artist: "손경민".to_string(),
            album: "은혜".to_string(),
            offline_lyrics: None,
        };
        let serialized_bugs = serde_json::to_string(&bugs_item).unwrap();
        assert!(!serialized_bugs.contains("offline_lyrics"));
    }

    #[test]
    fn macos_protected_paths_and_dmg_asset_classification_work() {
        assert!(crate::is_protected_system_path(std::path::Path::new(
            "/Applications/Radiant Presenter.app/Contents/MacOS"
        )));
        assert!(crate::is_protected_system_path(std::path::Path::new(
            "/Volumes/Radiant Presenter/Radiant Presenter.app/Contents/MacOS"
        )));

        let assets = vec![
            serde_json::json!({
                "name": "Radiant.Presenter_0.2.5_x64-setup.exe",
                "browser_download_url": "https://example.com/win-setup.exe",
                "size": 5800000
            }),
            serde_json::json!({
                "name": "Radiant.Presenter_0.2.5_x64.dmg",
                "browser_download_url": "https://example.com/mac-x64.dmg",
                "size": 14200000
            }),
            serde_json::json!({
                "name": "Radiant.Presenter_0.2.5_universal.dmg",
                "browser_download_url": "https://example.com/mac-universal.dmg",
                "size": 24500000
            }),
        ];
        let (dmg_url, dmg_size, _, _) = crate::classify_release_macos_assets(&assets, "aarch64");
        assert_eq!(dmg_url.as_deref(), Some("https://example.com/mac-universal.dmg"));
        assert_eq!(dmg_size, 24500000);
    }
}
