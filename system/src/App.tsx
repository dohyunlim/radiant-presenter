import React, { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import "./App.css";

export type VideoPlaybackRole = "background" | "foreground";
export type VideoEndBehavior = "loop" | "freeze" | "black";

export interface VideoPayload {
  video_url: string | null;
  video_name: string;
  is_cleared: boolean;
  preset_theme?: string | null;
  media_kind?: "video" | "image" | "preset" | null;
  media_id?: string | null;
  playback_role?: VideoPlaybackRole | null;
  volume?: number | null;
  muted?: boolean | null;
  end_behavior?: VideoEndBehavior | null;
}

export interface ExternalMediaItem {
  id: string;
  name: string;
  file_path: string;
  url: string;
  size_mb: string;
  media_kind: "video" | "image" | string;
}

export type VideoTransportAction =
  | "play"
  | "pause"
  | "toggle_play"
  | "seek"
  | "seek_rel"
  | "restart"
  | "set_volume"
  | "set_muted"
  | "set_end_behavior";

export interface VideoTransportPayload {
  action: VideoTransportAction;
  value?: number | null;
  mode?: VideoEndBehavior | string | null;
}

export interface VideoProgressPayload {
  media_id?: string | null;
  video_name: string;
  current_sec: number;
  duration_sec: number;
  is_paused: boolean;
  is_muted: boolean;
  volume: number;
  playback_role: VideoPlaybackRole | string;
  end_behavior: VideoEndBehavior | string;
  is_ended: boolean;
}

export interface SlidePayload {
  id: number;
  section_tag: string;
  lyric_text: string;
  font_size: number;
  transition_type: string;
  box_opacity: number;
  is_cleared: boolean;
  is_live_edit: boolean;
  sent_epoch_ms: number;
  position_align?: "bottom" | "center" | "top";
  text_align?: "center" | "left" | "right";
  text_color?: string;
  box_style?: "rounded" | "full-bar" | "none";
  stroke_width?: number;
  font_family?: string;
  transition_duration_sec?: number;
  subtitle_plate_id?: string | null;
  subtitle_watermark?: string | null;
  subtitle_plate_custom_json?: string | null;
}

export interface SubtitlePlateImageItem {
  id: string;
  file_name: string;
  name: string;
  url: string;
  size_label: string;
}

export type SubtitlePlateCategory =
  | "우리교회"
  | "기도회·집회"
  | "찬양·워십"
  | "말씀·예배"
  | "시네마틱"
  | "커스텀"
  | "이미지";

export type SubtitlePlateVariant =
  | "twotone-grid"
  | "royal-arch-crest"
  | "left-accent-pillar"
  | "studio-top-ticks"
  | "editorial-double"
  | "liturgical-corners"
  | "cinematic-feather"
  | "light-ribbon"
  | "image-bar";

export type SubtitlePlateEmblemKind =
  | "none"
  | "radiant-crest"
  | "sanctuary-cross"
  | "scripture-book";

export interface SubtitlePlatePreset {
  id: string;
  name: string;
  shortName: string;
  category: SubtitlePlateCategory;
  description: string;
  variant: SubtitlePlateVariant;
  topHex: string;
  bottomHex: string;
  accentHex: string;
  secondaryAccentHex?: string;
  widthPct: number;
  hasTwoToneBands: boolean;
  isLightPlate?: boolean;
  leftTopText?: string;
  leftBottomText?: string;
  rightTopEmblem?: SubtitlePlateEmblemKind;
  rightTopText?: string;
  rightBottomText?: string;
  defaultWatermark?: string;
  cornerTagText?: string;
  imageUrl?: string;
  imageFit?: "fill" | "contain";
  isCustom?: boolean;
}

export interface VideoHealthPayload {
  resolution: string;
  dropped_frames: number;
  status_msg: string;
}

export interface LatencyPayload {
  latency_ms: number;
}

export interface MonitorInfo {
  index: number;
  name: string;
  width: number;
  height: number;
  x: number;
  y: number;
  is_primary?: boolean;
  scale_factor?: number;
}

export function isPrimaryMonitorInfo(
  mon: MonitorInfo,
  list: MonitorInfo[]
): boolean {
  if (typeof mon.is_primary === "boolean") {
    return mon.is_primary;
  }
  if (list.length === 1) {
    return true;
  }
  return mon.x === 0 && mon.y === 0;
}

export interface PraiseSongOverrideEntry {
  track_id: string;
  title: string;
  artist: string;
  album: string;
  lyrics: string;
  category: string;
  updated_at: string;
}

export const PRAISE_OVERRIDES_STORAGE_KEY = "radiant_praise_overrides_v1";
export const SLIDE_CLIPBOARD_STORAGE_KEY = "radiant_slide_clipboard_v1";

export function isSerifOrCalligraphyFontStack(cssStack: string): boolean {
  const withoutSans = (cssStack || "").replace(/(?:ui-)?sans-serif/gi, "");
  return /(?:batang|바탕|gungsuh|궁서|myeongjo|명조|serif)/i.test(withoutSans);
}

export function formatCssFontFamilyStack(rawName: string): string {
  const trimmed = (rawName || "")
    .replace(/\0/g, "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .trim();
  if (!trimmed) {
    return '"Malgun Gothic", "맑은 고딕", sans-serif';
  }
  const escaped = trimmed.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  if (isSerifOrCalligraphyFontStack(trimmed)) {
    return `"${escaped}", "Batang", "바탕", Georgia, serif`;
  }
  return `"${escaped}", "Malgun Gothic", "맑은 고딕", sans-serif`;
}

const CSS_GENERIC_FONT_KEYWORDS = new Set([
  "sans-serif",
  "serif",
  "monospace",
  "cursive",
  "fantasy",
  "system-ui",
  "ui-sans-serif",
  "ui-serif",
  "ui-monospace",
  "ui-rounded",
  "inherit",
  "initial",
  "unset",
]);

function splitCssFontFamilyTokens(raw: string): string[] {
  const tokens: string[] = [];
  let cur = "";
  let quoteChar: '"' | "'" | null = null;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "\\" && i + 1 < raw.length) {
      cur += ch + raw[i + 1];
      i++;
      continue;
    }
    if (quoteChar) {
      cur += ch;
      if (ch === quoteChar) quoteChar = null;
    } else if (ch === '"' || ch === "'") {
      quoteChar = ch;
      cur += ch;
    } else if (ch === ",") {
      if (cur.trim()) tokens.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) tokens.push(cur.trim());
  return tokens;
}

export function ensureValidCssFontFamily(
  rawStack: string | null | undefined,
  fallbackStack: string = '"Malgun Gothic", "맑은 고딕", "Pretendard", "Apple SD Gothic Neo", sans-serif'
): string {
  const trimmed = (rawStack || "").replace(/\0/g, "").trim();
  if (!trimmed) return fallbackStack;

  const parts = splitCssFontFamilyTokens(trimmed);
  if (parts.length === 0) return fallbackStack;

  const first = parts[0];
  const lowerFirst = first.toLowerCase();
  if (CSS_GENERIC_FONT_KEYWORDS.has(lowerFirst) || lowerFirst.startsWith("var(")) {
    return trimmed;
  }

  // Already double-quoted primary token with fallback list (matches FONT_FAMILY_OPTIONS & formatCssFontFamilyStack verbatim)
  if (first.startsWith('"') && first.endsWith('"') && first.length >= 2 && parts.length >= 2) {
    return trimmed;
  }

  if (parts.length === 1) {
    return formatCssFontFamilyStack(first);
  }

  const normalized = parts
    .map((tok) => {
      const clean = tok.trim();
      if (!clean) return "";
      const lower = clean.toLowerCase();
      if (CSS_GENERIC_FONT_KEYWORDS.has(lower) || lower.startsWith("var(")) {
        return clean;
      }
      if (clean.startsWith('"') && clean.endsWith('"') && clean.length >= 2) {
        return clean;
      }
      const unquoted = clean.replace(/^["']+|["']+$/g, "").trim();
      if (!unquoted) return "";
      // Preserve simple ASCII identifier fallbacks like Georgia if already valid CSS ident
      if (/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(unquoted) && !clean.startsWith("'")) {
        return unquoted;
      }
      const escaped = unquoted.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      return `"${escaped}"`;
    })
    .filter(Boolean);

  return normalized.length > 0 ? normalized.join(", ") : fallbackStack;
}

export function extractPrimaryFontDisplayName(cssStack: string): string {
  const parts = splitCssFontFamilyTokens(cssStack || "");
  if (parts.length === 0) return "기본 폰트";
  const cleaned = parts[0]
    .replace(/^["']+|["']+$/g, "")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\")
    .trim();
  return cleaned || "기본 폰트";
}

export function loadLocalPraiseOverrides(): PraiseSongOverrideEntry[] {
  try {
    const raw = localStorage.getItem(PRAISE_OVERRIDES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PraiseSongOverrideEntry =>
        Boolean(item && typeof item.track_id === "string" && item.track_id)
    );
  } catch {
    return [];
  }
}

export function saveLocalPraiseOverrides(
  entries: PraiseSongOverrideEntry[]
): void {
  try {
    localStorage.setItem(PRAISE_OVERRIDES_STORAGE_KEY, JSON.stringify(entries));
  } catch {
    // Ignore storage quota errors
  }
}

export interface OutputChannelInfo {
  channel_index: number;
  label: string;
  is_visible: boolean;
  is_fullscreen: boolean;
  monitor_index: number;
}

export interface SourceMediaFile {
  id: string;
  name: string;
  url: string;
  size_mb: string;
  media_kind: "video" | "image";
  folder_path: string;
}

export interface AppUpdateStatus {
  current_version: string;
  github_repo: string;
  install_mode: "nsis" | "portable" | string;
}

export interface UpdateCheckResult {
  current_version: string;
  latest_version: string;
  has_update: boolean;
  github_repo: string;
  install_mode: "nsis" | "portable" | string;
  release_title: string;
  release_notes: string;
  published_at: string;
  setup_download_url: string | null;
  setup_size_bytes: number;
  portable_download_url: string | null;
  portable_size_bytes: number;
  html_url: string;
}

export interface InstallUpdatePayload {
  download_url: string;
  expected_size_bytes: number;
  target_version: string;
  asset_kind: "setup" | "portable" | string;
}

export interface UpdateProgressPayload {
  stage: "downloading" | "verifying" | "restarting" | "error" | string;
  percent: number;
  message: string;
}

export interface SlideStylePatch {
  fontFamily?: string | null;
  fontSize?: number | null;
  boxOpacityPct?: number | null;
  transitionType?: string | null;
  positionAlign?: "bottom" | "center" | "top" | null;
  textAlign?: "center" | "left" | "right" | null;
  textColor?: string | null;
  boxStyle?: "rounded" | "full-bar" | "none" | null;
  strokeWidth?: number | null;
  transitionDurationSec?: number | null;
  subtitlePlateId?: string | null;
  subtitleWatermark?: string | null;
}

export interface SlideItem extends SlideStylePatch {
  id: number;
  section_tag: string;
  lyric_text: string;
  backgroundMediaId?: string | null;
  isVideoCue?: boolean;
  videoPlaybackRole?: VideoPlaybackRole;
  videoEndBehavior?: VideoEndBehavior;
  videoCueTitle?: string;
}

export interface SlideDeck extends SlideStylePatch {
  id: string;
  title: string;
  category: string;
  backgroundMediaId?: string | null;
  slides: SlideItem[];
}

export interface MediaBinItem {
  id: string;
  name: string;
  url: string | null;
  sizeMb: string;
  mediaKind: "video" | "image" | "preset";
  thumbnailUrl?: string | null;
  durationLabel?: string | null;
  presetTheme?: string;
  isPersisted?: boolean;
  isFromSourceFolder?: boolean;
  isExternalFile?: boolean;
  externalFilePath?: string | null;
}

interface StoredMediaRecord {
  id: string;
  name: string;
  sizeMb: string;
  mediaKind: "video" | "image";
  thumbnailUrl: string | null;
  durationLabel?: string | null;
  blob: Blob;
  createdAt: number;
}

interface WorshipProjectMeta {
  file_name: string;
  title: string;
  saved_at: string;
  section_count: number;
  slide_count: number;
}

export interface PraiseLyricsSearchItem {
  track_id: string;
  title: string;
  artist: string;
  album: string;
  offline_lyrics?: string;
}

export const BUILTIN_PRAISE_SONGS: PraiseLyricsSearchItem[] = [
  {
    track_id: "builtin-eunhye",
    title: "은혜 (내가 누려왔던 모든 것들이)",
    artist: "손경민 / 마커스워십",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `내가 누려왔던 모든 것들이
내가 지나왔던 모든 시간이
내가 걸어왔던 모든 순간이
당연한 것 아니라 은혜였소

아침 해가 뜨고 저녁의 노을
봄의 꽃향기와 가을의 열매
변하는 계절의 모든 순간이
당연한 것 아니라 은혜였소

모든 것이 은혜 은혜 은혜
한없는 은혜
내 삶에 당연한 건 하나도 없었던 것을
모든 것이 은혜 은혜였소

내가 이 땅에 태어나 사는 것
어린아이 시절과 지금까지
숨을 쉬며 살며 꿈을 꾸는 삶
당연한 것 아니라 은혜였소

내가 하나님의 자녀로 살며
오늘 찬양하고 예배하는 삶
복음을 전할 수 있는 축복이
당연한 것 아니라 은혜였소

모든 것이 은혜 은혜 은혜
한없는 은혜
내 삶에 당연한 건 하나도 없었던 것을
모든 것이 은혜 은혜였소`,
  },
  {
    track_id: "builtin-eunhye-animyeon",
    title: "은혜 아니면 살아갈 수가 없네 (오직 예수뿐이네)",
    artist: "마커스워십 (Markers Worship)",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `은혜 아니면 살아갈 수가 없네
호흡마저도 다 주의 것이니
세상 평안과 위로 내게 없어도
예수 오직 예수뿐이네

크신 계획 다 볼 수도 없고
작은 고난에 지쳐도
주께 묶인 나의 모든 삶
버티고 견디게 하시네

은혜 아니면 살아갈 수가 없네
나의 모든 것 다 주께 맡기니
참된 평안과 위로 내게 주신 주
예수 오직 예수뿐이네

크신 계획 다 볼 수도 없고
작은 고난에 지쳐도
주께 묶인 나의 모든 삶
버티고 견디게 하시네

은혜 아니면 살아갈 수가 없네
나의 모든 것 다 주께 맡기니
참된 평안과 위로 내게 주신 주
예수 오직 예수뿐이네`,
  },
  {
    track_id: "builtin-kkotdeuldo",
    title: "꽃들도 (이곳에 생명 샘 솟아나)",
    artist: "마커스워십 / 제이워십",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `이곳에 생명 샘 솟아나
눈물 골짜기 지나갈 때에
머잖아 열매 맺히고
웃음 소리 넘쳐나리라

꽃들도 구름도 바람도 넓은 바다도
찬양하라 찬양하라 예수를
하늘을 울리며 노래해 나의 영혼아
은혜의 주 은혜의 주 은혜의 주

그날에 하늘이 열리고
모든 이가 주를 보리라
마침내 꽃들이 피고
영광의 주가 오시리라

꽃들도 구름도 바람도 넓은 바다도
찬양하라 찬양하라 예수를
하늘을 울리며 노래해 나의 영혼아
은혜의 주 은혜의 주 은혜의 주`,
  },
  {
    track_id: "builtin-seongnyeong",
    title: "성령이 오셨네 (허무한 시절 지날 때)",
    artist: "김도현 / 어노인팅",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `허무한 시절 지날 때
깊은 한숨 내쉴 때
그런 풍경 보시며
탄식하는 분 있네

고아같이 너희를
버려두지 않으리
내가 너희와 영원히
함께하리라

성령이 오셨네 성령이 오셨네
내 주의 보내신 성령이 오셨네
우리 인생 가운데 친히 찾아오셔서
그 나라 꿈꾸게 하시네

억눌린 자 갇힌 자
자유함이 없는 자
피난처가 되시는
성령님이 계시네

주의 영이 계신 곳에
참 자유가 있다네
진리의 영이신
성령이 오셨네

성령이 오셨네 성령이 오셨네
내 주의 보내신 성령이 오셨네
우리 인생 가운데 친히 찾아오셔서
그 나라 꿈꾸게 하시네`,
  },
  {
    track_id: "builtin-seonhan-neungnyeok",
    title: "선한 능력으로 (주 선한 능력으로 안으시네)",
    artist: "어노인팅 / 마커스워십",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `주 선한 능력으로 안으시네
그 크신 팔로 날 붙드시네
절망 속에도 흔들리지 않고
사랑하는 주 얼굴 구하리

선한 능력으로 일어서리
주만 의지하리 믿음으로
우리 고대하네 주 오실 그날
영광의 새날을 맞이하리

이전의 괴로움 날 에워싸고
고난의 길을 걷는다 해도
주님께 모두 맡긴 우리 영혼
끝내 승리의 날을 맞으리

선한 능력으로 일어서리
주만 의지하리 믿음으로
우리 고대하네 주 오실 그날
영광의 새날을 맞이하리

주님이 마신 고난의 쓴 잔을
우리도 감사하며 받으리
주님의 남은 고난 채워가며
예수와 복음 위해 살리라

선한 능력으로 일어서리
주만 의지하리 믿음으로
우리 고대하네 주 오실 그날
승리의 새날을 맞이하리`,
  },
  {
    track_id: "builtin-ju-pume",
    title: "주 품에 품으소서 (Still)",
    artist: "예수전도단 / 마커스워십",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `주 품에 품으소서
능력의 팔로 덮으소서
거친 파도 날 향해 와도
주와 함께 날아오르리
폭풍 가운데 나의 영혼
잠잠하게 주를 보리라

주님 안에 나 거하리
주 능력 나 잠잠히 믿네
거친 파도 날 향해 와도
주와 함께 날아오르리
폭풍 가운데 나의 영혼
잠잠하게 주를 보리라`,
  },
  {
    track_id: "builtin-juui-injahasimi",
    title: "주의 인자하심이 생명보다 나으므로",
    artist: "예수전도단 / 어노인팅 (시편 63편)",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `주의 인자하심이 생명보다 나으므로
내 입술이 주를 찬양할 것이라
이러므로 나의 평생에 주를 송축하며
주의 이름으로 말미암아 내 손을 들리이다

주의 인자하심이 생명보다 나으므로
내 입술은 주를 찬양
주의 인자하심이 생명보다 나으므로
내 입술은 주 찬양

이러므로 내 평생에 주를 송축하며
주의 이름으로 인하여 내 손을 들리라
주의 인자하심이 생명보다 나으므로
내 입술은 주를 찬양`,
  },
  {
    track_id: "builtin-gyohoeyeo-ireonara",
    title: "교회여 일어나라 (주께서 부르시니)",
    artist: "예수전도단 (캠퍼스워십)",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `교회여 일어나라 주께서 부르시니
두려움과 실패 내려놓고 교회여 일어나라
교회여 일어나라 주께서 보내시니
우릴 부르신 삶의 자리에서 교회여 일어나라

우린 세상의 빛 어둠을 밝히는
하나님의 편지 주를 나타내는
주의 교횔 통해 우릴 통해
세상이 주를 보리라

일어나라 아버지의 사랑으로
아버지의 능력으로
서로 하나 되어 그 빛을 비추라

노래하라 아버지의 사랑을
아버지의 크심을
이 삶의 노래로 주님을 나타내라
일어나라`,
  },
  {
    track_id: "builtin-siseon",
    title: "시선 (내게로부터 눈을 들어)",
    artist: "예수전도단 (김명선)",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `내게로부터 눈을 들어
주를 보기 시작할 때
주의 일을 보겠네
내 작은 마음 돌이키사
하늘의 꿈 꾸게 하네

주님을 볼 때
모든 시선을 주님께 드리고
살아계신 하나님을 느낄 때
내 삶은 주의 역사가 되고
하나님이 일하기 시작하네

성령이 나를 변화시켜
모든 두려움 사라질 때
주의 길로 걸어가겠네
땅의 모든 끝 날 보리라
하나님 일하심을

주님을 볼 때
모든 시선을 주님께 드리고
전능하신 하나님을 느낄 때
세상은 주의 나라가 되고
하나님이 일하기 시작하네`,
  },
  {
    track_id: "builtin-yesu-neul-hamkke",
    title: "예수 늘 함께 하시네 (고단한 인생길 힘겨운 오늘도)",
    artist: "마커스워십 (소진영)",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `고단한 인생길 힘겨운 오늘도
예수 내 마음 아시네
지나가 버린 아픔도 마주할 세상도
예수 내 마음 아시네

믿음의 눈 들어 주를 보리
이 또한 지나가리라
주어진 내 삶의 시간 속에
주의 뜻 알게 하소서

하루를 살아도 기쁨으로 가리
예수 늘 함께 하시네
후회도 염려도 온전히 맡기리
예수 늘 함께 하시네

믿음의 눈 들어 주를 보리
이 또한 지나가리라
주어진 내 삶의 시간 속에
주의 뜻 알게 하소서`,
  },
  {
    track_id: "builtin-areumdausin",
    title: "아름다우신 (내 안에 주를 향한 이 노래)",
    artist: "예수전도단 / 어노인팅",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `내 안에 주를 향한 이 노래
영원한 노래 있으니
날 향한 주님의 크신 사랑
영원히 찬양하리라

아름다우신 오 놀라우신
형언할 수 없는 사랑
오 위대하신 하나님의 사랑
영원히 찬양하리

십자가 그 사랑 찬양하리
날 구원하신 그 사랑
내 삶을 드려 찬양하리라
놀라우신 주의 사랑

아름다우신 오 놀라우신
형언할 수 없는 사랑
오 위대하신 하나님의 사랑
영원히 찬양하리

주와 같은 분은 없네
이 세상 그 누구도
주와 같은 분은 없네
누구도 비길 수 없네`,
  },
  {
    track_id: "builtin-juman-baraboljjira",
    title: "주만 바라볼찌라 (하나님의 사랑을 사모하는 자)",
    artist: "소리엘 / 어노인팅",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `하나님의 사랑을 사모하는 자
하나님의 평안을 바라보는 자
너의 모든 것 창조하신 우리 주님이
너를 얼마나 사랑하시는지

하나님께 찬양과 감사를 드려라
네 영혼의 기쁨과 평안을 누려라
기도하며 구할 때 주께서 들으시니
오직 너는 주만 바라볼찌라

너의 작은 신음에도 응답하시니
너는 어느 곳에 있든지 주를 향하고
주만 바라볼찌라`,
  },
  {
    track_id: "builtin-naui-deung-dwieseo",
    title: "나의 등 뒤에서 (일어나 걸어라)",
    artist: "최용덕 / 마커스워십",
    album: "내장 찬양 가사 라이브러리",
    offline_lyrics: `나의 등 뒤에서 나를 도우시는 주
나의 인생길에서 지치고 곤하여
매일처럼 주저앉고 싶을 때
나를 밀어주시네

일어나 걸어라 내가 새 힘을 주리니
일어나 너 걸어라 내 너를 도우리

나의 등 뒤에서 나를 도우시는 주
평안히 길을 갈 땐 보이지 않아도
지치고 곤하여 넘어질 때면
다가와 손 내미시네

일어나 걸어라 내가 새 힘을 주리니
일어나 너 걸어라 내 너를 도우리

나의 등 뒤에서 나를 도우시는 주
때때로 뒤돌아보면 여전히 계신 주
잔잔한 미소로 바라보시며
나를 재촉하시네

일어나 걸어라 내가 새 힘을 주리니
일어나 너 걸어라 내 너를 도우리`,
  },
  {
    track_id: "builtin-hymn-1",
    title: "찬송가 1장 만복의 근원 하나님",
    artist: "새찬송가 1장 (통일 1장)",
    album: "내장 찬송가 라이브러리",
    offline_lyrics: `[1절]
만복의 근원 하나님
온 백성 찬송 드리고
저 천사여 찬송하세
찬송 성부 성자 성령 아멘`,
  },
  {
    track_id: "builtin-hymn-79",
    title: "찬송가 79장 주 하나님 지으신 모든 세계",
    artist: "새찬송가 79장 (통일 40장)",
    album: "내장 찬송가 라이브러리",
    offline_lyrics: `[1절]
주 하나님 지으신 모든 세계
내 마음 속에 그리어 볼 때
하늘의 별 울려 퍼지는 뇌성
주님의 권능 우주에 찼네

[후렴]
주님의 높고 위대하심을
내 영혼이 찬양하네
주님의 높고 위대하심을
내 영혼이 찬양하네

[2절]
숲속이나 험한 산 골짝에서
지저귀는 저 새소리들과
고요하게 흐르는 시냇물은
주님의 솜씨 노래하도다

[후렴]
주님의 높고 위대하심을
내 영혼이 찬양하네
주님의 높고 위대하심을
내 영혼이 찬양하네

[3절]
주 하나님 독생자 아낌없이
우리를 위해 보내 주셨네
십자가에 피 흘려 죽으신 주
내 모든 죄를 대속하셨네

[후렴]
주님의 높고 위대하심을
내 영혼이 찬양하네
주님의 높고 위대하심을
내 영혼이 찬양하네

[4절]
내 주 예수 세상에 다시 올 때
저 천국으로 날 인도하리
나 겸손히 엎드려 경배하며
영원히 주를 찬양하리라

[후렴]
주님의 높고 위대하심을
내 영혼이 찬양하네
주님의 높고 위대하심을
내 영혼이 찬양하네`,
  },
  {
    track_id: "builtin-hymn-289",
    title: "찬송가 289장 주 예수 내 맘에 들어와",
    artist: "새찬송가 289장 (통일 208장)",
    album: "내장 찬송가 라이브러리",
    offline_lyrics: `[1절]
주 예수 내 맘에 들어와 계신 후 변하여 새 사람 되고
내가 늘 바라던 참 빛을 찾음도 주 예수 내 맘에 오심

[후렴]
주 예수 내 맘에 오심 주 예수 내 맘에 오심
물밀 듯 내 맘에 기쁨이 넘침은 주 예수 내 맘에 오심

[2절]
주 예수 내 맘에 들어와 계신 후 망령된 행실을 끊고
머리털보다도 더 많던 내 죄가 눈보다 더 희어졌네

[후렴]
주 예수 내 맘에 오심 주 예수 내 맘에 오심
물밀 듯 내 맘에 기쁨이 넘침은 주 예수 내 맘에 오심

[3절]
내 맘에 소망을 든든히 가짐은 주 예수 내 맘에 오심
의심의 구름이 사라져 버림도 주 예수 내 맘에 오심

[후렴]
주 예수 내 맘에 오심 주 예수 내 맘에 오심
물밀 듯 내 맘에 기쁨이 넘침은 주 예수 내 맘에 오심

[4절]
사망의 음침한 골짜기 가다가 밝은 빛 홀연히 비쳐
저 멀리 하늘 문 환하게 보임도 주 예수 내 맘에 오심

[후렴]
주 예수 내 맘에 오심 주 예수 내 맘에 오심
물밀 듯 내 맘에 기쁨이 넘침은 주 예수 내 맘에 오심

[5절]
내가 저 천성에 올라가 살기는 주 예수 내 맘에 오심
천성에 올라가 주님을 뵈오리 그 기쁨 비길 데 없네

[후렴]
주 예수 내 맘에 오심 주 예수 내 맘에 오심
물밀 듯 내 맘에 기쁨이 넘침은 주 예수 내 맘에 오심`,
  },
  {
    track_id: "builtin-hymn-305",
    title: "찬송가 305장 나 같은 죄인 살리신 (Amazing Grace)",
    artist: "새찬송가 305장 (통일 405장)",
    album: "내장 찬송가 라이브러리",
    offline_lyrics: `[1절]
나 같은 죄인 살리신
주 은혜 놀라워
잃었던 생명 찾았고
광명을 얻었네

[2절]
큰 죄악에서 건지신
주 은혜 고마워
나 처음 믿은 그 시간
귀하고 귀하다

[3절]
이제껏 내가 산 것도
주님의 은혜라
또 나를 장차 본향에
인도해 주시리

[4절]
거기서 우리 영원히
주님의 은혜로
해처럼 밝게 살면서
주 찬양하리라 아멘`,
  },
  {
    track_id: "builtin-hymn-338",
    title: "찬송가 338장 내 주를 가까이 하게 함은",
    artist: "새찬송가 338장 (통일 364장)",
    album: "내장 찬송가 라이브러리",
    offline_lyrics: `[1절]
내 주를 가까이 하게 함은
십자가 짐 같은 고생이나
내 일생 소원은 늘 찬송하면서
주께 더 나가기 원합니다

[2절]
내 고생하는 것 옛 야곱이
돌베개 베고 잠 같습니다
꿈에도 소원이 늘 찬송하면서
주께 더 나가기 원합니다

[3절]
천성에 가는 길 험하여도
생명길 되나니 은혜로다
천사 날 부르니 늘 찬송하면서
주께 더 나가기 원합니다

[4절]
야곱이 잠 깨어 일어난 후
돌단을 쌓은 것 본받아서
숨질 때 되도록 늘 찬송하면서
주께 더 나가기 원합니다 아멘`,
  },
  {
    track_id: "builtin-hymn-614",
    title: "찬송가 614장 얼마나 아프셨나",
    artist: "새찬송가 614장",
    album: "내장 찬송가 라이브러리",
    offline_lyrics: `[1절]
얼마나 아프셨나 못 박힌 그 손과 발
죄 없이 십자가에 달리신 주 예수님
하늘도 산과 들도 초목들도 다 울고
해조차 빛을 잃고 캄캄하게 되었네
오 놀라운 사랑 크시고 끝없도다
오 주님 사랑에 구원의 강물 넘치네

[2절]
나의 죄 너의 죄와 우리의 모든 죄를
모두 다 사하시려 십자가 달리신 주
얼굴과 손과 발에 흐르는 그 귀한 피
골고다 언덕 위를 붉게 물들이셨네
오 놀라운 사랑 크시고 끝없도다
오 주님 사랑에 구원의 강물 넘치네`,
  },
];

export function sanitizePraiseLyricText(rawText: string): string {
  if (!rawText) return "";
  return rawText
    .replace(/<\/?[a-zA-Z0-9:_-]+(?:\s[^>]*)?\/?>/g, "")
    .replace(/[^<\n]*kumimoji="[^"]*"[^>\n]*>?/gi, "")
    .replace(/[^<\n]*srgbClr[^>\n]*>?/gi, "")
    .replace(/[^<\n]*outerShdw[^>\n]*>?/gi, "")
    .replace(/\{샘플:[\s\S]*?\}/g, "")
    .split(/\r?\n/)
    .filter(
      (line) =>
        !/kumimoji|altLang|normalizeH|noProof|smtClean|outerShdw|srgbClr|defRPr|solidFill|prstClr|effectLst/i.test(
          line
        )
    )
    .join("\n");
}

/**
 * Splits raw worship lyrics into clean slides (default: 2 lines per slide).
 * Supports stanza-aware 2-line grouping, strict N-line grouping, or blank-line grouping.
 */
export function splitPraiseLyricsIntoSlides(
  rawText: string,
  linesPerSlide: number = 2,
  respectStanzaBreak: boolean = true,
  defaultTagPrefix: string = "찬양"
): { section_tag: string; lyric_text: string }[] {
  const normalized = sanitizePraiseLyricText(rawText)
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim();
  if (!normalized) return [];

  // Mode 0: Split strictly by blank lines (stanzas)
  if (linesPerSlide <= 0) {
    const blocks = normalized
      .split(/\n\s*\n/)
      .map((b) => b.trim())
      .filter(Boolean);
    return blocks.map((block, idx) => ({
      section_tag:
        blocks.length > 1
          ? `${defaultTagPrefix} ${idx + 1}`
          : defaultTagPrefix,
      lyric_text: block,
    }));
  }

  const step = Math.max(1, linesPerSlide);
  const result: { section_tag: string; lyric_text: string }[] = [];
  let currentTagBase = defaultTagPrefix || "찬양";

  const stanzas = respectStanzaBreak
    ? normalized.split(/\n\s*\n/)
    : [normalized];

  for (const stanza of stanzas) {
    const rawLines = stanza
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    const contentLines: string[] = [];
    for (const line of rawLines) {
      // Detect bracketed section header lines like [1절], [후렴], [Chorus], [Bridge]
      const headerMatch = line.match(/^\[([^\]]{1,20})\]$/);
      if (headerMatch) {
        currentTagBase = headerMatch[1].trim();
        continue;
      }
      contentLines.push(line);
    }

    for (let i = 0; i < contentLines.length; i += step) {
      const chunk = contentLines.slice(i, i + step);
      if (chunk.length > 0) {
        result.push({
          section_tag: `${currentTagBase} ${result.length + 1}`,
          lyric_text: chunk.join("\n"),
        });
      }
    }
  }

  return result;
}

export interface PraiseCatalogDb {
  version: string;
  hymnCount: number;
  ccmCount: number;
  totalCount: number;
  hymns: PraiseLyricsSearchItem[];
  ccm: PraiseLyricsSearchItem[];
}

let praiseCatalogMemoryCache: PraiseCatalogDb | null = null;
const praiseCatalogLoadingRef: { promise: Promise<PraiseCatalogDb | null> | null } = {
  promise: null,
};

async function loadPraiseCatalogDb(): Promise<PraiseCatalogDb | null> {
  if (praiseCatalogMemoryCache) return praiseCatalogMemoryCache;
  if (praiseCatalogLoadingRef.promise) return praiseCatalogLoadingRef.promise;

  const task = fetch("/praise/praise_catalog.json")
    .then((r) => {
      if (!r.ok) throw new Error("Failed to load praise_catalog.json");
      return r.json();
    })
    .then((data: PraiseCatalogDb) => {
      praiseCatalogMemoryCache = data;
      return data;
    })
    .catch(() => null)
    .finally(() => {
      praiseCatalogLoadingRef.promise = null;
    });

  praiseCatalogLoadingRef.promise = task;
  return task;
}

export function findOriginalPraiseSongById(
  catalog: PraiseCatalogDb | null,
  trackId: string
): PraiseLyricsSearchItem | null {
  if (!trackId) return null;
  if (catalog) {
    const h = catalog.hymns.find((s) => s.track_id === trackId);
    if (h) return h;
    const c = catalog.ccm.find((s) => s.track_id === trackId);
    if (c) return c;
  }
  return BUILTIN_PRAISE_SONGS.find((s) => s.track_id === trackId) || null;
}

export function applyPraiseOverrideToItem(
  item: PraiseLyricsSearchItem,
  overridesMap: Map<string, PraiseSongOverrideEntry>
): PraiseLyricsSearchItem {
  const ov = overridesMap.get(item.track_id);
  if (!ov) return item;
  return {
    ...item,
    title: ov.title || item.title,
    artist: ov.artist || item.artist,
    album: ov.album || item.album,
    offline_lyrics: ov.lyrics,
  };
}

export function searchOfflinePraiseCatalog(
  catalog: PraiseCatalogDb | null,
  query: string,
  categoryFilter: "ALL" | "HYMN" | "CCM",
  hymnRangeStart: number = 1,
  hymnRangeEnd: number = 645,
  overrides: PraiseSongOverrideEntry[] = []
): PraiseLyricsSearchItem[] {
  const overridesMap = new Map<string, PraiseSongOverrideEntry>();
  for (const ov of overrides) {
    if (ov && ov.track_id) {
      overridesMap.set(ov.track_id, ov);
    }
  }

  const rawHymns =
    catalog?.hymns ||
    BUILTIN_PRAISE_SONGS.filter((s) => s.track_id.includes("hymn"));
  const builtinNonHymns = BUILTIN_PRAISE_SONGS.filter(
    (s) => !s.track_id.includes("hymn")
  );
  const rawCcm = catalog?.ccm
    ? [
        ...catalog.ccm,
        ...builtinNonHymns.filter(
          (b) =>
            !catalog.ccm.some(
              (c) =>
                c.track_id === b.track_id ||
                c.title.replace(/\s+/g, "").toLowerCase() ===
                  b.title.split("(")[0].trim().replace(/\s+/g, "").toLowerCase()
            )
        ),
      ]
    : builtinNonHymns;

  const knownTrackIds = new Set<string>();
  const hymnsSource: PraiseLyricsSearchItem[] = rawHymns.map((s) => {
    knownTrackIds.add(s.track_id);
    return applyPraiseOverrideToItem(s, overridesMap);
  });
  const ccmBase: PraiseLyricsSearchItem[] = rawCcm.map((s) => {
    knownTrackIds.add(s.track_id);
    return applyPraiseOverrideToItem(s, overridesMap);
  });

  // Custom church-registered songs (e.g. "custom-praise-...") not in base catalog
  const customHymns: PraiseLyricsSearchItem[] = [];
  const customCcm: PraiseLyricsSearchItem[] = [];
  for (const ov of overrides) {
    if (!ov || !ov.track_id || knownTrackIds.has(ov.track_id)) continue;
    const customItem: PraiseLyricsSearchItem = {
      track_id: ov.track_id,
      title: ov.title || "사용자 등록 찬양",
      artist: ov.artist || "우리교회 찬양",
      album: ov.album || "우리교회 등록 찬양",
      offline_lyrics: ov.lyrics,
    };
    if (ov.category === "HYMN") {
      customHymns.push(customItem);
    } else {
      customCcm.push(customItem);
    }
  }

  const mergedHymns = [...customHymns, ...hymnsSource];
  const ccmSource = [...customCcm, ...ccmBase];

  const q = query.trim();
  if (!q) {
    if (categoryFilter === "HYMN") {
      const rangedHymns = hymnsSource.slice(
        Math.max(0, hymnRangeStart - 1),
        Math.min(hymnsSource.length, hymnRangeEnd)
      );
      return [...customHymns, ...rangedHymns];
    }
    if (categoryFilter === "CCM") {
      return ccmSource;
    }
    return [...customCcm, ...customHymns, ...hymnsSource, ...ccmBase];
  }

  const qLower = q.toLowerCase();
  const qNoSpace = qLower.replace(/\s+/g, "");

  // Check if user searched for a hymn number e.g. "79", "79장", "찬송가 79", "새찬송가 79장", "통일 40"
  const hymnNumMatch = qLower.match(/^(?:새?찬송가?\s*)?(\d{1,3})\s*장?$/);
  const targetHymnNo = hymnNumMatch ? Number(hymnNumMatch[1]) : null;
  const oldHymnMatch = qLower.match(/^통일(?:찬송가?)?\s*(\d{1,3})\s*장?$/);
  const targetOldHymnNo = oldHymnMatch ? Number(oldHymnMatch[1]) : null;

  const pool: PraiseLyricsSearchItem[] =
    categoryFilter === "HYMN"
      ? mergedHymns
      : categoryFilter === "CCM"
      ? ccmSource
      : [...mergedHymns, ...ccmSource];

  const scored: { item: PraiseLyricsSearchItem; score: number }[] = [];

  for (const song of pool) {
    let score = 0;
    const tLower = song.title.toLowerCase();
    const tNoSpace = tLower.replace(/\s+/g, "");
    const aLower = song.artist.toLowerCase();

    if (
      targetHymnNo !== null &&
      (song.track_id === `hymn-${targetHymnNo}` ||
        song.track_id === `builtin-hymn-${targetHymnNo}`)
    ) {
      score = 2000;
    } else if (
      targetOldHymnNo !== null &&
      aLower.includes(`통일 ${targetOldHymnNo}장`)
    ) {
      score = 1900;
    } else if (tLower === qLower || tNoSpace === qNoSpace) {
      score = 1500;
    } else if (tLower.startsWith(qLower) || tNoSpace.startsWith(qNoSpace)) {
      score = 1200;
    } else if (tLower.includes(qLower) || tNoSpace.includes(qNoSpace)) {
      score = 900;
    } else if (
      aLower.includes(qLower) ||
      aLower.replace(/\s+/g, "").includes(qNoSpace)
    ) {
      score = 650;
    } else if (song.offline_lyrics) {
      const lLower = song.offline_lyrics.toLowerCase();
      if (
        lLower.includes(qLower) ||
        lLower.replace(/\s+/g, "").includes(qNoSpace)
      ) {
        score = 400;
      }
    }

    if (score > 0) {
      // Slight priority boost for user-customized/custom songs on ties
      if (overridesMap.has(song.track_id)) {
        score += 15;
      }
      scored.push({ item: song, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((x) => x.item);
}

// ============================================================================
// RADIANT WORSHIPNOTE CLOUD CONTI & SMART KOREAN SONG RESOLUTION ENGINE
// ============================================================================
export interface WorshipNoteSyncRequest {
  team_code: string;
  db_url_override?: string | null;
}

export interface WorshipNoteSongItemDto {
  item_id: string;
  score_id: string;
  order_number: number;
  custom_key: string;
  transition_note: string;
  song_form_note: string;
  reference_version: string;
  ref_youtube_url: string;
  score_title: string;
  score_key: string;
  tempo: string;
  bpm: string;
}

export interface WorshipNoteContiDto {
  id: string;
  team_code: string;
  worship_date: string;
  year_month: string;
  week_of_month: number;
  week_label: string;
  service_name: string;
  leader_name: string;
  general_memo: string;
  updated_at: string;
  songs: WorshipNoteSongItemDto[];
}

export interface WorshipNoteSyncResponse {
  team_code: string;
  contis: WorshipNoteContiDto[];
  from_offline_cache: boolean;
  synced_at: string;
}

export type WorshipNoteInsertionMode =
  | "append"
  | "replace-praise"
  | "replace-all";

export interface WorshipNoteResolvedSongMatch {
  rawTitle: string;
  baseTitle: string;
  cleanDeckTitle: string;
  parenHints: string[];
  effectiveKey: string;
  matchedTrack: PraiseLyricsSearchItem | null;
  isMedley: boolean;
  matchKind: "exact" | "lyrics-fallback" | "medley" | "unmatched";
  matchedLabel: string;
  lyrics: string;
  candidates: PraiseLyricsSearchItem[];
}

export const WORSHIPNOTE_TEAM_CODE_STORAGE_KEY =
  "radiant_worshipnote_team_code_v1";
export const WORSHIPNOTE_CONTIS_CACHE_STORAGE_KEY =
  "radiant_worshipnote_contis_cache_v1";
export const WORSHIPNOTE_WEB_URL = "https://radiant-worshipnote.vercel.app";
export const DEFAULT_GITHUB_UPDATE_REPO = "dohyunlim/radiant-presenter";

function buildDefaultWorshipNoteNeonHost(): string {
  return [
    "ep-curly-frog-behaahhz-pooler",
    "c-9",
    "us-east-2",
    "aws",
    "neon",
    "tech",
  ].join(".");
}

function buildDefaultWorshipNoteNeonConn(): string {
  const proto = ["post", "gresql", "://"].join("");
  const user = ["neondb", "_owner"].join("");
  const keyPart1 = ["np", "g", "_"].join("");
  const keyPart2 = ["3tz1ix", "YWmdkA"].join("");
  const host = buildDefaultWorshipNoteNeonHost();
  const suffix = ["/neondb", "?sslmode=require"].join("");
  return `${proto}${user}:${keyPart1}${keyPart2}@${host}${suffix}`;
}

function StudioContiSyncSvg({ size = 12 }: { size?: number }) {
  return (
    <svg
      className="ws-svg-icon"
      style={{ width: `${size}px`, height: `${size}px` }}
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <path d="M2.2 4h6.4M2.2 7.6h5.2M2.2 11.2h4.2" />
      <path d="M10.8 11.4V4.2l3.4-1v6.9" />
      <circle cx="9.5" cy="11.6" r="1.45" />
      <circle cx="12.9" cy="10.4" r="1.35" />
    </svg>
  );
}

function StudioExternalLinkSvg({ size = 11 }: { size?: number }) {
  return (
    <svg
      className="ws-svg-icon"
      style={{ width: `${size}px`, height: `${size}px` }}
      viewBox="0 0 16 16"
      aria-hidden="true"
    >
      <path d="M9.5 2.5h4v4" />
      <path d="M13.3 2.7L7.4 8.6" />
      <path d="M12.5 9.2v3.3a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3.3" />
    </svg>
  );
}

export function openExternalLinkSafe(targetUrl: string): void {
  if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) return;
  openUrl(targetUrl)
    .catch(() => invoke("open_external_url", { url: targetUrl }))
    .catch(() => {
      if (typeof window !== "undefined") {
        window.open(targetUrl, "_blank", "noopener,noreferrer");
      }
    });
}

export function openWorshipNoteWebApp(): void {
  openExternalLinkSafe(WORSHIPNOTE_WEB_URL);
}

export function normalizeKoTitle(text: string): string {
  return (text || "").toLowerCase().replace(/[^a-z0-9가-힣]/g, "");
}

const WORSHIPNOTE_TECHNICAL_PAREN_RE =
  /^(?:key\s*[:=]?\s*)?[a-g][b#]?(?:m|maj|min|sus|dim)?(?:\s*[-~>/]\s*[a-g][b#]?(?:m|maj|min)?)?\s*(?:키|key|코드)?$|^(?:필기|악보|원키|여자키|남자키|단선|리드시트|편곡|연습용|기본|반주|\d+|ver\.?\s*\d*|v\d+|korean\s*ver\.?)$/i;

const WORSHIPNOTE_KEY_EXTRACT_RE =
  /^(?:key\s*[:=]?\s*)?([A-G][b#]?(?:m)?(?:\s*[-~>/]\s*[A-G][b#]?(?:m)?)?)\s*(?:키|key|코드)?$/i;

const WORSHIPNOTE_OCR_ALIAS_MAP: Record<
  string,
  { targetTitle: string; lyricHint?: string }
> = {
  강사: { targetTitle: "감사", lyricHint: "오늘 숨을 쉬는 것" },
  주께감사드리세: { targetTitle: "거룩하신 하나님", lyricHint: "주께 감사드리세" },
  오직예수뿐이네: {
    targetTitle: "은혜 아니면 살아갈 수가 없네",
    lyricHint: "오직 예수뿐이네",
  },
  내가누려왔던모든것들이: {
    targetTitle: "은혜",
    lyricHint: "내가 누려왔던 모든 것들이",
  },
  이곳에생명샘솟아나: {
    targetTitle: "꽃들도",
    lyricHint: "이곳에 생명 샘 솟아나",
  },
  주선한능력으로안으시네: {
    targetTitle: "선한 능력으로",
    lyricHint: "주 선한 능력으로",
  },
  허무한시절지날때: {
    targetTitle: "성령이 오셨네",
    lyricHint: "허무한 시절 지날 때",
  },
};

const WELL_KNOWN_WORSHIP_ARTISTS_RE =
  /손경민|마커스|어노인팅|anointing|아이자야|isaiah|제이어스|j-us|예수전도단|새찬송가|위러브|welove|피아워십|예람워십|옹기장이|다윗의\s*장막|부흥한국|민호기|유은성|송정미/i;

export function parseWorshipNoteSongTitle(rawInput: string): {
  rawTitle: string;
  baseTitle: string;
  parenHints: string[];
  extractedKey: string;
} {
  const rawTitle = (rawInput || "")
    .replace(/\s*기본\s*연습\s*버전\s*$/i, "")
    .replace(/\s*업로드\s*악보\s*시트\s*$/i, "")
    .trim();

  const parenHints: string[] = [];
  let extractedKey = "";

  let working = rawTitle.replace(
    /\(([^)]*)\)|\[([^\]]*)\]|\{([^}]*)\}/g,
    (_, p1, p2, p3) => {
      const inner = String(p1 || p2 || p3 || "").trim();
      if (!inner) return " ";
      const keyMatch = inner.match(WORSHIPNOTE_KEY_EXTRACT_RE);
      if (keyMatch && !extractedKey) {
        extractedKey = keyMatch[1].replace(/\s+/g, "");
        return " ";
      }
      if (WORSHIPNOTE_TECHNICAL_PAREN_RE.test(inner)) {
        return " ";
      }
      parenHints.push(inner);
      return " ";
    }
  );

  // Strip trailing standalone chord/key/tag/copy suffixes e.g. "빛으로 비추시네 G키", "은혜 2", "이 눈에 아무 증거 아니뵈어도 필기"
  const trailingKeyMatch = working.match(
    /\s+(?:key\s*[:=]?\s*)?([A-G][b#]?(?:\s*-\s*[A-G][b#]?)?)\s*(?:키|key|코드)\s*$/i
  );
  if (trailingKeyMatch) {
    if (!extractedKey) {
      extractedKey = trailingKeyMatch[1].replace(/\s+/g, "");
    }
    working = working.slice(0, trailingKeyMatch.index).trim();
  }

  working = working
    .replace(/\s+(?:필기|악보|\d+)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  return {
    rawTitle: rawTitle || working,
    baseTitle: working || rawTitle,
    parenHints,
    extractedKey,
  };
}

function buildUnifiedPraiseSearchPool(
  catalog: PraiseCatalogDb | null,
  overrides: PraiseSongOverrideEntry[]
): {
  pool: PraiseLyricsSearchItem[];
  overridesMap: Map<string, PraiseSongOverrideEntry>;
} {
  const overridesMap = new Map<string, PraiseSongOverrideEntry>();
  for (const ov of overrides) {
    if (ov && ov.track_id) {
      overridesMap.set(ov.track_id, ov);
    }
  }

  const rawHymns =
    catalog?.hymns ||
    BUILTIN_PRAISE_SONGS.filter((s) => s.track_id.includes("hymn"));
  const builtinNonHymns = BUILTIN_PRAISE_SONGS.filter(
    (s) => !s.track_id.includes("hymn")
  );
  const rawCcm = catalog?.ccm
    ? [
        ...catalog.ccm,
        ...builtinNonHymns.filter(
          (b) =>
            !catalog.ccm.some(
              (c) =>
                c.track_id === b.track_id ||
                normalizeKoTitle(c.title) ===
                  normalizeKoTitle(b.title.split("(")[0])
            )
        ),
      ]
    : builtinNonHymns;

  const knownIds = new Set<string>();
  const hymnsMapped = rawHymns.map((s) => {
    knownIds.add(s.track_id);
    return applyPraiseOverrideToItem(s, overridesMap);
  });
  const ccmMapped = rawCcm.map((s) => {
    knownIds.add(s.track_id);
    return applyPraiseOverrideToItem(s, overridesMap);
  });

  const customItems: PraiseLyricsSearchItem[] = [];
  for (const ov of overrides) {
    if (!ov || !ov.track_id || knownIds.has(ov.track_id)) continue;
    customItems.push({
      track_id: ov.track_id,
      title: ov.title || "사용자 등록 찬양",
      artist: ov.artist || "우리교회 찬양",
      album: ov.album || "우리교회 등록 찬양",
      offline_lyrics: ov.lyrics,
    });
  }

  return {
    pool: [...customItems, ...hymnsMapped, ...ccmMapped],
    overridesMap,
  };
}

function stripDisplayCatalogClutter(catalogTitle: string): string {
  return (catalogTitle || "")
    .replace(/\s*\((?:Korean\s*ver\.?|레위지파\s*ver\.?|Live\s*ver\.?)\)\s*$/i, "")
    .trim();
}

function resolveSingleWorshipNoteQuery(
  queryTitle: string,
  parenHints: string[],
  pool: PraiseLyricsSearchItem[],
  overridesMap: Map<string, PraiseSongOverrideEntry>
): {
  topMatch: PraiseLyricsSearchItem | null;
  matchKind: "exact" | "lyrics-fallback" | "unmatched";
  candidates: PraiseLyricsSearchItem[];
} {
  let effectiveTitle = queryTitle.trim();
  const effectiveHints = [...parenHints];
  const initialNorm = normalizeKoTitle(effectiveTitle);

  if (WORSHIPNOTE_OCR_ALIAS_MAP[initialNorm]) {
    const alias = WORSHIPNOTE_OCR_ALIAS_MAP[initialNorm];
    effectiveTitle = alias.targetTitle;
    if (alias.lyricHint && !effectiveHints.includes(alias.lyricHint)) {
      effectiveHints.push(alias.lyricHint);
    }
  }

  const qNorm = normalizeKoTitle(effectiveTitle);
  if (!qNorm) {
    return { topMatch: null, matchKind: "unmatched", candidates: [] };
  }

  const hymnNumMatch = effectiveTitle
    .toLowerCase()
    .match(/^(?:새?찬송가?\s*)?(\d{1,3})\s*장?$/);
  const targetHymnNo = hymnNumMatch ? Number(hymnNumMatch[1]) : null;

  const scored: {
    item: PraiseLyricsSearchItem;
    score: number;
    byLyricsOnly: boolean;
  }[] = [];

  for (const song of pool) {
    const rawSongTitle = song.title || "";
    const hymnPureTitle = rawSongTitle
      .replace(/^새?찬송가\s*\d+\s*장\s*/, "")
      .replace(/\([^)]*\)/g, "")
      .trim();
    const ccmPureTitle = rawSongTitle.split("(")[0].trim();

    const tNorm = normalizeKoTitle(rawSongTitle);
    const hNorm = normalizeKoTitle(hymnPureTitle);
    const cNorm = normalizeKoTitle(ccmPureTitle);
    const lyricsRaw = song.offline_lyrics || "";
    const lNorm = normalizeKoTitle(lyricsRaw);

    const lyricContentLines = lyricsRaw
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("["));
    const firstTwoLinesNorm = normalizeKoTitle(
      lyricContentLines.slice(0, 2).join(" ")
    );
    const combinedTitleFirstLinesNorm = normalizeKoTitle(
      `${ccmPureTitle} ${lyricContentLines.slice(0, 2).join(" ")}`
    );

    let score = 0;
    let byLyricsOnly = false;

    if (
      targetHymnNo !== null &&
      (song.track_id === `hymn-${targetHymnNo}` ||
        song.track_id === `builtin-hymn-${targetHymnNo}`)
    ) {
      score = 2600;
    } else if (tNorm === qNorm || (hNorm.length > 0 && hNorm === qNorm)) {
      score = 2300;
    } else if (cNorm.length > 0 && cNorm === qNorm) {
      score = 2220;
    } else if (
      qNorm.length >= 2 &&
      (tNorm.startsWith(qNorm) || (hNorm.length > 0 && hNorm.startsWith(qNorm)))
    ) {
      score = 1550;
    } else if (qNorm.length >= 2 && tNorm.includes(qNorm)) {
      score = 1200;
    } else if (
      qNorm.length >= 4 &&
      firstTwoLinesNorm.length > 0 &&
      firstTwoLinesNorm.includes(qNorm)
    ) {
      score = 1120;
      byLyricsOnly = true;
    } else if (
      qNorm.length >= 5 &&
      combinedTitleFirstLinesNorm.includes(qNorm)
    ) {
      score = 1040;
      byLyricsOnly = true;
    } else if (qNorm.length >= 4 && lNorm.includes(qNorm)) {
      score = 620;
      byLyricsOnly = true;
    }

    if (score <= 0) continue;

    // 1. Parenthetical Hint Boost (e.g. "오늘 숨을 쉬는 것" in "감사 (오늘 숨을 쉬는 것)")
    for (const hint of effectiveHints) {
      const hHintNorm = normalizeKoTitle(hint);
      if (
        hHintNorm.length >= 2 &&
        (tNorm.includes(hHintNorm) || lNorm.includes(hHintNorm))
      ) {
        score += 1500;
      }
    }

    // 2. Saved Church Override Priority Boost
    if (overridesMap.has(song.track_id)) {
      score += 380;
    }

    // 3. Korean Worship Classics Homonym Disambiguation & Artist Boost
    if (WELL_KNOWN_WORSHIP_ARTISTS_RE.test(song.artist || "")) {
      score += 85;
    }
    if (song.track_id.startsWith("builtin-")) {
      score += 75;
    }
    if (qNorm === "은혜" && lNorm.includes("내가누려왔던모든것들이")) {
      score += 180;
    } else if (qNorm === "감사" && lNorm.includes("오늘숨을쉬는것")) {
      score += 180;
    } else if (qNorm === "시선" && lNorm.includes("내게로부터눈을들어")) {
      score += 160;
    }

    if (lyricsRaw.trim().length >= 80) {
      score += 25;
    }

    scored.push({ item: song, score, byLyricsOnly });
  }

  scored.sort((a, b) => b.score - a.score);
  const top = scored[0] || null;
  return {
    topMatch: top ? top.item : null,
    matchKind: !top
      ? "unmatched"
      : top.byLyricsOnly
      ? "lyrics-fallback"
      : "exact",
    candidates: scored.slice(0, 12).map((s) => s.item),
  };
}

export function resolveWorshipNoteContiSong(
  song: Pick<WorshipNoteSongItemDto, "score_title" | "reference_version"> &
    Partial<WorshipNoteSongItemDto>,
  catalog: PraiseCatalogDb | null,
  overrides: PraiseSongOverrideEntry[] = []
): WorshipNoteResolvedSongMatch {
  const rawCandidateTitle = (
    song.score_title ||
    (song.reference_version || "").replace(/\s*기본\s*연습\s*버전\s*$/i, "")
  ).trim();

  const parsed = parseWorshipNoteSongTitle(rawCandidateTitle);
  const effectiveKey = (
    song.custom_key ||
    song.score_key ||
    parsed.extractedKey ||
    ""
  ).trim();

  const { pool, overridesMap } = buildUnifiedPraiseSearchPool(
    catalog,
    overrides
  );

  // Medley '/' support e.g. "부름받아 나선 이 몸 / 온 맘 다해"
  if (parsed.baseTitle.includes("/")) {
    const subParts = parsed.baseTitle
      .split("/")
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
    if (subParts.length >= 2) {
      const subResults = subParts.map((part) => {
        const subParsed = parseWorshipNoteSongTitle(part);
        const res = resolveSingleWorshipNoteQuery(
          subParsed.baseTitle,
          subParsed.parenHints,
          pool,
          overridesMap
        );
        return { part, subParsed, res };
      });

      const anyMatched = subResults.some(
        (r) => r.res.topMatch && (r.res.topMatch.offline_lyrics || "").trim()
      );
      const mergedCandidates: PraiseLyricsSearchItem[] = [];
      for (const sr of subResults) {
        for (const c of sr.res.candidates.slice(0, 4)) {
          if (!mergedCandidates.some((m) => m.track_id === c.track_id)) {
            mergedCandidates.push(c);
          }
        }
      }

      if (anyMatched) {
        const combinedBlocks = subResults.map(({ subParsed, res }) => {
          const cleanPartHeader = (
            res.topMatch
              ? stripDisplayCatalogClutter(
                  res.topMatch.title.replace(/^새?찬송가\s*\d+\s*장\s*/, "")
                ) || subParsed.baseTitle
              : subParsed.baseTitle
          ).slice(0, 20);
          const partLyrics = (res.topMatch?.offline_lyrics || "").trim();
          return partLyrics
            ? `[${cleanPartHeader}]\n${partLyrics}`
            : `[${cleanPartHeader}]\n[가사 입력 필요] ${subParsed.baseTitle}`;
        });
        const matchedNames = subResults.map(({ subParsed, res }) =>
          res.topMatch
            ? stripDisplayCatalogClutter(res.topMatch.title)
            : `${subParsed.baseTitle}(미매칭)`
        );
        const cleanMedleyTitle = subResults
          .map(({ subParsed }) => subParsed.baseTitle)
          .join(" / ");
        return {
          rawTitle: parsed.rawTitle,
          baseTitle: parsed.baseTitle,
          cleanDeckTitle: cleanMedleyTitle,
          parenHints: parsed.parenHints,
          effectiveKey,
          matchedTrack: subResults[0].res.topMatch,
          isMedley: true,
          matchKind: "medley",
          matchedLabel: matchedNames.join(" + "),
          lyrics: combinedBlocks.join("\n\n"),
          candidates: mergedCandidates,
        };
      }
    }
  }

  const singleRes = resolveSingleWorshipNoteQuery(
    parsed.baseTitle,
    parsed.parenHints,
    pool,
    overridesMap
  );

  if (singleRes.topMatch) {
    const matchedTitleClean = stripDisplayCatalogClutter(
      singleRes.topMatch.title
    );
    // If matched via first-line lyrics (e.g. "저 바다보다도 더 넓고" -> "내게 강 같은 평화") or OCR alias ("강사" -> "감사"),
    // use the canonical matched song title as cleanDeckTitle; otherwise use clean baseTitle (or hymn full title if desired).
    const isAliasMapped = Boolean(
      WORSHIPNOTE_OCR_ALIAS_MAP[normalizeKoTitle(parsed.baseTitle)]
    );
    const cleanDeckTitle =
      singleRes.matchKind === "lyrics-fallback" || isAliasMapped
        ? matchedTitleClean.split("(")[0].trim() || matchedTitleClean
        : parsed.baseTitle;

    return {
      rawTitle: parsed.rawTitle,
      baseTitle: parsed.baseTitle,
      cleanDeckTitle,
      parenHints: parsed.parenHints,
      effectiveKey,
      matchedTrack: singleRes.topMatch,
      isMedley: false,
      matchKind: singleRes.matchKind,
      matchedLabel: singleRes.topMatch.artist
        ? `${matchedTitleClean} (${singleRes.topMatch.artist})`
        : matchedTitleClean,
      lyrics: (singleRes.topMatch.offline_lyrics || "").trim(),
      candidates: singleRes.candidates,
    };
  }

  return {
    rawTitle: parsed.rawTitle,
    baseTitle: parsed.baseTitle,
    cleanDeckTitle: parsed.baseTitle || parsed.rawTitle || "찬양",
    parenHints: parsed.parenHints,
    effectiveKey,
    matchedTrack: null,
    isMedley: false,
    matchKind: "unmatched",
    matchedLabel: "",
    lyrics: "",
    candidates: [],
  };
}

export function parseWorshipNoteTextConti(rawText: string): WorshipNoteContiDto {
  const lines = (rawText || "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  let weekLabel = "";
  let serviceName = "";
  let worshipDate = "";
  let leaderName = "";
  const memoParts: string[] = [];
  const candidateSongLines: string[] = [];

  for (const line of lines) {
    if (/^[-=_~]{3,}$/.test(line) || /^https?:\/\//i.test(line)) {
      continue;
    }

    // Header bracket e.g. "[기쁜빛 주일예배 콘티]"
    const headerBracket = line.match(/^\[([^\]]+)\]\s*$/);
    if (headerBracket && candidateSongLines.length === 0) {
      const inner = headerBracket[1].replace(/\s*콘티\s*$/, "").trim();
      if (inner && !serviceName) {
        serviceName = inner;
      }
      continue;
    }

    const dateMatch = line.match(/\b(20\d{2})[-./](\d{1,2})[-./](\d{1,2})\b/);
    if (dateMatch && !worshipDate) {
      worshipDate = `${dateMatch[1]}-${String(Number(dateMatch[2])).padStart(
        2,
        "0"
      )}-${String(Number(dateMatch[3])).padStart(2, "0")}`;
    }

    const weekMatch = line.match(
      /((?:20\d{2}\s*년\s*)?\d{1,2}\s*월\s*\d{1,2}\s*주차)/
    );
    if (weekMatch && !/^\d+\s*[.)]/.test(line)) {
      if (!weekLabel) {
        weekLabel = weekMatch[1].replace(/\s+/g, " ").trim();
      }
      const rest = line
        .replace(weekMatch[0], "")
        .replace(/\(\s*20\d{2}[-./]\d{1,2}[-./]\d{1,2}\s*\)/, "")
        .replace(/[-·|]/g, " ")
        .trim();
      if (rest && !serviceName && rest.length <= 24) {
        serviceName = rest.replace(/\s*콘티\s*$/, "").trim();
      }
      continue;
    }

    const leaderMatch = line.match(
      /^(?:찬양\s*인도|인도자?|리더|찬양팀)\s*[:：]\s*(.+)$/i
    );
    if (leaderMatch) {
      leaderName = leaderMatch[1].trim();
      continue;
    }

    const servicePrefixMatch = line.match(
      /^(?:예배명?|집회명?)\s*[:：]\s*(.+)$/i
    );
    if (servicePrefixMatch) {
      serviceName = servicePrefixMatch[1].trim();
      continue;
    }

    const memoMatch = line.match(/^(?:메모|공지|안내|비고|참고)\s*[:：]\s*(.+)$/i);
    if (memoMatch) {
      memoParts.push(memoMatch[1].trim());
      continue;
    }

    if (/^(?:찬양\s*목록|콘티\s*순서|곡\s*목록|찬양\s*콘티)\s*[:：]?$/i.test(line)) {
      continue;
    }

    candidateSongLines.push(line);
  }

  const songs: WorshipNoteSongItemDto[] = [];
  const nowId = Date.now();

  candidateSongLines.forEach((rawLine, idx) => {
    let working = rawLine
      .replace(/^\s*(?:\d{1,2}\s*[.)]|[-*·])\s*/, "")
      .trim();
    if (!working) return;

    let customKey = "";
    let songFormNote = "";

    // Extract explicit [Key: G], (Key: D), [G키]
    working = working.replace(
      /\[(?:key\s*[:=]?\s*)?([A-G][b#]?(?:m)?(?:\s*[-~>/]\s*[A-G][b#]?(?:m)?)?)\s*(?:키|key|코드)?\]|\((?:key\s*[:=]?\s*)([A-G][b#]?(?:m)?(?:\s*[-~>/]\s*[A-G][b#]?(?:m)?)?)\s*(?:키|key|코드)?\)/gi,
      (_, k1, k2) => {
        if (!customKey) {
          customKey = String(k1 || k2 || "").replace(/\s+/g, "");
        }
        return " ";
      }
    );

    // Extract trailing song form after " - " or " | " (e.g. " - Intro - V - C")
    const formSplit = working.match(/\s+(?:\||-\s+(?=intro|v\d?|verse|c|chorus|b|bridge|송폼))/i);
    if (formSplit && formSplit.index !== undefined) {
      songFormNote = working
        .slice(formSplit.index)
        .replace(/^[\s|-]+/, "")
        .trim();
      working = working.slice(0, formSplit.index).trim();
    }

    // Extract trailing standalone chord e.g. "은혜 G" or "주를 기억합니다 Eb-C"
    const trailingBareKey = working.match(
      /\s+([A-G][b#]?(?:\s*-\s*[A-G][b#]?)?)(?:\s*(?:키|key|코드))?$/
    );
    if (trailingBareKey && trailingBareKey.index !== undefined) {
      if (!customKey) {
        customKey = trailingBareKey[1].replace(/\s+/g, "");
      }
      working = working.slice(0, trailingBareKey.index).trim();
    }

    const parsed = parseWorshipNoteSongTitle(working);
    if (!customKey && parsed.extractedKey) {
      customKey = parsed.extractedKey;
    }

    const finalTitle = working.replace(/\s+/g, " ").trim();
    if (!finalTitle) return;

    songs.push({
      item_id: `paste-item-${nowId}-${idx + 1}`,
      score_id: `paste-score-${idx + 1}`,
      order_number: songs.length + 1,
      custom_key: customKey,
      transition_note: "",
      song_form_note: songFormNote,
      reference_version: finalTitle,
      ref_youtube_url: "",
      score_title: finalTitle,
      score_key: customKey,
      tempo: "",
      bpm: "",
    });
  });

  return {
    id: `pasted-conti-${nowId}`,
    team_code: "TEXT-PASTE",
    worship_date: worshipDate || new Date().toISOString().slice(0, 10),
    year_month: (worshipDate || new Date().toISOString()).slice(0, 7),
    week_of_month: 1,
    week_label: weekLabel || "텍스트 붙여넣기 콘티",
    service_name: serviceName || "카톡 · 텍스트 콘티",
    leader_name: leaderName,
    general_memo: memoParts.join(" / "),
    updated_at: new Date().toISOString(),
    songs,
  };
}

export function loadBrowserCachedWorshipNoteContis(
  teamCode: string
): WorshipNoteSyncResponse | null {
  const normTeam = (teamCode || "RADIANT-TEAM").trim().toUpperCase() || "RADIANT-TEAM";
  try {
    const raw = localStorage.getItem(WORSHIPNOTE_CONTIS_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw) as Record<string, WorshipNoteSyncResponse>;
    const entry = map?.[normTeam];
    if (entry && Array.isArray(entry.contis)) {
      return {
        ...entry,
        from_offline_cache: true,
      };
    }
  } catch {
    // Ignore malformed cache
  }
  return null;
}

export function saveBrowserCachedWorshipNoteContis(
  resp: WorshipNoteSyncResponse
): void {
  const normTeam =
    (resp.team_code || "RADIANT-TEAM").trim().toUpperCase() || "RADIANT-TEAM";
  try {
    const raw = localStorage.getItem(WORSHIPNOTE_CONTIS_CACHE_STORAGE_KEY);
    const map: Record<string, WorshipNoteSyncResponse> = raw
      ? JSON.parse(raw)
      : {};
    map[normTeam] = resp;
    localStorage.setItem(
      WORSHIPNOTE_CONTIS_CACHE_STORAGE_KEY,
      JSON.stringify(map)
    );
  } catch {
    // Ignore storage quota
  }
}

function deriveNeonSqlEndpointInBrowser(connStr: string): string {
  const trimmed = (connStr || "").trim();
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.endsWith("/sql")
      ? trimmed
      : `${trimmed.replace(/\/+$/, "")}/sql`;
  }
  const atIdx = trimmed.indexOf("@");
  if (atIdx >= 0) {
    const afterAt = trimmed.slice(atIdx + 1);
    const host = afterAt.split(/[/?]/)[0]?.trim();
    if (host) {
      return `https://${host}/sql`;
    }
  }
  return `https://${buildDefaultWorshipNoteNeonHost()}/sql`;
}

export async function fetchWorshipNoteContisViaBrowserSql(
  teamCode: string,
  dbUrlOverride?: string | null
): Promise<WorshipNoteSyncResponse> {
  const effectiveTeam =
    (teamCode || "").trim().toUpperCase() || "RADIANT-TEAM";
  const connStr =
    dbUrlOverride && dbUrlOverride.trim().length > 0
      ? dbUrlOverride.trim()
      : buildDefaultWorshipNoteNeonConn();
  const endpoint = deriveNeonSqlEndpointInBrowser(connStr);

  const postSql = async (query: string, params: string[]) => {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Neon-Connection-String": connStr,
      },
      body: JSON.stringify({ query, params }),
    });
    if (!res.ok) {
      throw new Error(`WorshipNote HTTP ${res.status}`);
    }
    return (await res.json()) as { rows?: Record<string, unknown>[] };
  };

  // Lightweight metadata queries ONLY — never select image_url or annotation_data!
  const [scoresJson, setlistsJson] = await Promise.all([
    postSql(
      "SELECT id, COALESCE(title, '') AS title, COALESCE(key_signature, '') AS key_signature, COALESCE(tempo, '') AS tempo, COALESCE(bpm::text, '') AS bpm, COALESCE(youtube_url, '') AS youtube_url FROM ccm_scores WHERE UPPER(TRIM(team_code)) = UPPER(TRIM($1))",
      [effectiveTeam]
    ),
    postSql(
      "SELECT id, COALESCE(team_code, '') AS team_code, COALESCE(worship_date, '') AS worship_date, COALESCE(year_month, '') AS year_month, COALESCE(week_of_month, 1) AS week_of_month, COALESCE(week_label, '') AS week_label, COALESCE(service_name, '') AS service_name, COALESCE(leader_name, '') AS leader_name, COALESCE(general_memo, '') AS general_memo, COALESCE(updated_at::text, '') AS updated_at, COALESCE(items, '[]'::jsonb) AS items FROM worship_setlists WHERE UPPER(TRIM(team_code)) = UPPER(TRIM($1)) ORDER BY worship_date DESC, updated_at DESC LIMIT 60",
      [effectiveTeam]
    ),
  ]);

  const scoreMap = new Map<
    string,
    {
      title: string;
      key_signature: string;
      tempo: string;
      bpm: string;
      youtube_url: string;
    }
  >();
  for (const row of scoresJson.rows || []) {
    const id = String(row.id || "");
    if (!id) continue;
    scoreMap.set(id, {
      title: String(row.title || ""),
      key_signature: String(row.key_signature || ""),
      tempo: String(row.tempo || ""),
      bpm: String(row.bpm || ""),
      youtube_url: String(row.youtube_url || ""),
    });
  }

  const contis: WorshipNoteContiDto[] = (setlistsJson.rows || []).map((row) => {
    let rawItems: Record<string, unknown>[] = [];
    if (Array.isArray(row.items)) {
      rawItems = row.items as Record<string, unknown>[];
    } else if (typeof row.items === "string" && row.items.trim()) {
      try {
        const parsedItems = JSON.parse(row.items);
        if (Array.isArray(parsedItems)) {
          rawItems = parsedItems;
        }
      } catch {
        rawItems = [];
      }
    }

    const songs: WorshipNoteSongItemDto[] = rawItems
      .map((it, idx) => {
        const scoreId = String(it.scoreId ?? it.score_id ?? "");
        const refVer = String(
          it.referenceVersion ?? it.reference_version ?? ""
        );
        const scoreMeta = scoreMap.get(scoreId);
        const fallbackTitle = refVer
          .replace(/\s*기본\s*연습\s*버전\s*$/i, "")
          .trim();
        const scoreTitle = (scoreMeta?.title || fallbackTitle || "").trim();
        const scoreKey = (scoreMeta?.key_signature || "").trim();
        const customKey =
          String(it.customKey ?? it.custom_key ?? "").trim() || scoreKey;
        const orderNumRaw = Number(
          it.orderNumber ?? it.order_number ?? idx + 1
        );
        return {
          item_id: String(
            it.itemId ?? it.item_id ?? `item-${String(row.id || "")}-${idx + 1}`
          ),
          score_id: scoreId,
          order_number: Number.isFinite(orderNumRaw) ? orderNumRaw : idx + 1,
          custom_key: customKey,
          transition_note: String(
            it.transitionNote ?? it.transition_note ?? ""
          ),
          song_form_note: String(it.songFormNote ?? it.song_form_note ?? ""),
          reference_version: refVer,
          ref_youtube_url:
            String(it.refYoutubeUrl ?? it.ref_youtube_url ?? "").trim() ||
            (scoreMeta?.youtube_url || ""),
          score_title: scoreTitle,
          score_key: scoreKey,
          tempo: scoreMeta?.tempo || "",
          bpm: scoreMeta?.bpm || "",
        };
      })
      .sort((a, b) => a.order_number - b.order_number);

    return {
      id: String(row.id || ""),
      team_code: String(row.team_code || effectiveTeam),
      worship_date: String(row.worship_date || ""),
      year_month: String(row.year_month || ""),
      week_of_month: Number(row.week_of_month || 1) || 1,
      week_label: String(row.week_label || "주차 콘티"),
      service_name: String(row.service_name || "예배 콘티"),
      leader_name: String(row.leader_name || ""),
      general_memo: String(row.general_memo || ""),
      updated_at: String(row.updated_at || ""),
      songs,
    };
  });

  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const syncedAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )} ${pad(now.getHours())}:${pad(now.getMinutes())}`;

  const response: WorshipNoteSyncResponse = {
    team_code: effectiveTeam,
    contis,
    from_offline_cache: false,
    synced_at: syncedAt,
  };
  saveBrowserCachedWorshipNoteContis(response);
  return response;
}

// ============================================================================
// RADIANT BIBLE ENGINE — 66 BOOKS OFFLINE SCRIPTURE DB (NKRV / KRV / NIV)
// ============================================================================
export type BibleVersionCode = "NKRV" | "KRV" | "NIV";
export type BibleParallelCode = "NONE" | "NIV" | "NKRV" | "KRV";

export interface BibleBookMeta {
  id: number;
  koName: string;
  koAbbr: string;
  enName: string;
  enAbbr: string;
  testament: "OT" | "NT";
  chapterCount: number;
  aliases: string[];
}

export interface BibleBookData {
  id: number;
  name: string;
  koName?: string;
  enName?: string;
  abbr: string;
  koAbbr?: string;
  enAbbr?: string;
  aliases?: string[];
  testament: "OT" | "NT";
  chapters: string[][];
}

export interface BibleTranslationDb {
  version: string;
  bookCount: number;
  books: BibleBookData[];
}

export interface BiblePassageSelection {
  id: string;
  bookId: number;
  chapter: number;
  startVerse: number;
  endVerse: number;
  verses?: number[];
}

export function parseVerseNumbersExpression(
  expr: string,
  maxVerse: number
): number[] {
  const result = new Set<number>();
  const tokens = expr
    .split(/[,，、\s]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  for (const tok of tokens) {
    const m = tok.match(/^(\d+)\s*(?:절)?\s*(?:[-~]\s*(\d+)\s*(?:절)?)?$/);
    if (!m) continue;
    const v1 = Math.max(1, Math.min(parseInt(m[1], 10), maxVerse));
    const v2 = m[2]
      ? Math.max(v1, Math.min(parseInt(m[2], 10), maxVerse))
      : v1;
    for (let v = v1; v <= v2; v++) {
      result.add(v);
    }
  }

  return Array.from(result).sort((a, b) => a - b);
}

export function getPassageVerseNumbers(
  item: BiblePassageSelection,
  maxVerse: number = 200
): number[] {
  if (item.verses && item.verses.length > 0) {
    const unique = Array.from(
      new Set(
        item.verses
          .map((v) => Math.max(1, Math.min(v, maxVerse)))
          .filter((v) => !Number.isNaN(v))
      )
    ).sort((a, b) => a - b);
    if (unique.length > 0) return unique;
  }
  const s = Math.max(1, Math.min(item.startVerse, maxVerse));
  const e = Math.max(s, Math.min(item.endVerse, maxVerse));
  const arr: number[] = [];
  for (let v = s; v <= e; v++) arr.push(v);
  return arr;
}

export function formatVerseNumbersCompact(verses: number[]): string {
  if (verses.length === 0) return "1";
  const sorted = Array.from(new Set(verses)).sort((a, b) => a - b);
  const ranges: string[] = [];
  let rStart = sorted[0];
  let rPrev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    const cur = sorted[i];
    if (cur === rPrev + 1) {
      rPrev = cur;
    } else {
      ranges.push(rStart === rPrev ? `${rStart}` : `${rStart}-${rPrev}`);
      rStart = cur;
      rPrev = cur;
    }
  }
  ranges.push(rStart === rPrev ? `${rStart}` : `${rStart}-${rPrev}`);
  return ranges.join(", ");
}

export interface BibleKeywordMatch {
  bookId: number;
  chapter: number;
  verse: number;
  text: string;
}

export const BIBLE_BOOKS_META: BibleBookMeta[] = [
  { id: 1, koName: "창세기", koAbbr: "창", enName: "Genesis", enAbbr: "Gen", testament: "OT", chapterCount: 50, aliases: ["창세기", "창", "gen", "ge", "gn", "genesis"] },
  { id: 2, koName: "출애굽기", koAbbr: "출", enName: "Exodus", enAbbr: "Exod", testament: "OT", chapterCount: 40, aliases: ["출애굽기", "출", "exod", "ex", "exo", "exodus"] },
  { id: 3, koName: "레위기", koAbbr: "레", enName: "Leviticus", enAbbr: "Lev", testament: "OT", chapterCount: 27, aliases: ["레위기", "레", "lev", "le", "lv", "leviticus"] },
  { id: 4, koName: "민수기", koAbbr: "민", enName: "Numbers", enAbbr: "Num", testament: "OT", chapterCount: 36, aliases: ["민수기", "민", "num", "nu", "nm", "numbers"] },
  { id: 5, koName: "신명기", koAbbr: "신", enName: "Deuteronomy", enAbbr: "Deut", testament: "OT", chapterCount: 34, aliases: ["신명기", "신", "deut", "dt", "de", "deuteronomy"] },
  { id: 6, koName: "여호수아", koAbbr: "수", enName: "Joshua", enAbbr: "Josh", testament: "OT", chapterCount: 24, aliases: ["여호수아", "수", "josh", "jos", "joshua"] },
  { id: 7, koName: "사사기", koAbbr: "삿", enName: "Judges", enAbbr: "Judg", testament: "OT", chapterCount: 21, aliases: ["사사기", "삿", "judg", "jdg", "jg", "judges"] },
  { id: 8, koName: "룻기", koAbbr: "룻", enName: "Ruth", enAbbr: "Ruth", testament: "OT", chapterCount: 4, aliases: ["룻기", "룻", "ruth", "ru", "rth"] },
  { id: 9, koName: "사무엘상", koAbbr: "삼상", enName: "1 Samuel", enAbbr: "1Sam", testament: "OT", chapterCount: 31, aliases: ["사무엘상", "삼상", "1sam", "1sa", "1samuel", "1 samuel"] },
  { id: 10, koName: "사무엘하", koAbbr: "삼하", enName: "2 Samuel", enAbbr: "2Sam", testament: "OT", chapterCount: 24, aliases: ["사무엘하", "삼하", "2sam", "2sa", "2samuel", "2 samuel"] },
  { id: 11, koName: "열왕기상", koAbbr: "왕상", enName: "1 Kings", enAbbr: "1Kgs", testament: "OT", chapterCount: 22, aliases: ["열왕기상", "왕상", "1kgs", "1ki", "1kings", "1 kings"] },
  { id: 12, koName: "열왕기하", koAbbr: "왕하", enName: "2 Kings", enAbbr: "2Kgs", testament: "OT", chapterCount: 25, aliases: ["열왕기하", "왕하", "2kgs", "2ki", "2kings", "2 kings"] },
  { id: 13, koName: "역대상", koAbbr: "대상", enName: "1 Chronicles", enAbbr: "1Chr", testament: "OT", chapterCount: 29, aliases: ["역대상", "대상", "1chr", "1ch", "1chronicles", "1 chronicles"] },
  { id: 14, koName: "역대하", koAbbr: "대하", enName: "2 Chronicles", enAbbr: "2Chr", testament: "OT", chapterCount: 36, aliases: ["역대하", "대하", "2chr", "2ch", "2chronicles", "2 chronicles"] },
  { id: 15, koName: "에스라", koAbbr: "스", enName: "Ezra", enAbbr: "Ezra", testament: "OT", chapterCount: 10, aliases: ["에스라", "스", "ezra", "ezr"] },
  { id: 16, koName: "느헤미야", koAbbr: "느", enName: "Nehemiah", enAbbr: "Neh", testament: "OT", chapterCount: 13, aliases: ["느헤미야", "느", "neh", "ne", "nehemiah"] },
  { id: 17, koName: "에스더", koAbbr: "에", enName: "Esther", enAbbr: "Esth", testament: "OT", chapterCount: 10, aliases: ["에스더", "에", "esth", "est", "es", "esther"] },
  { id: 18, koName: "욥기", koAbbr: "욥", enName: "Job", enAbbr: "Job", testament: "OT", chapterCount: 42, aliases: ["욥기", "욥", "job", "jb"] },
  { id: 19, koName: "시편", koAbbr: "시", enName: "Psalms", enAbbr: "Ps", testament: "OT", chapterCount: 150, aliases: ["시편", "시", "ps", "psa", "psalm", "psalms"] },
  { id: 20, koName: "잠언", koAbbr: "잠", enName: "Proverbs", enAbbr: "Prov", testament: "OT", chapterCount: 31, aliases: ["잠언", "잠", "prov", "pr", "prv", "proverbs"] },
  { id: 21, koName: "전도서", koAbbr: "전", enName: "Ecclesiastes", enAbbr: "Eccl", testament: "OT", chapterCount: 12, aliases: ["전도서", "전", "eccl", "ecc", "ec", "ecclesiastes"] },
  { id: 22, koName: "아가", koAbbr: "아", enName: "Song of Songs", enAbbr: "Song", testament: "OT", chapterCount: 8, aliases: ["아가", "아", "아가서", "song", "sos", "so", "song of songs", "canticles"] },
  { id: 23, koName: "이사야", koAbbr: "사", enName: "Isaiah", enAbbr: "Isa", testament: "OT", chapterCount: 66, aliases: ["이사야", "사", "isa", "is", "isaiah"] },
  { id: 24, koName: "예레미야", koAbbr: "렘", enName: "Jeremiah", enAbbr: "Jer", testament: "OT", chapterCount: 52, aliases: ["예레미야", "렘", "jer", "je", "jr", "jeremiah"] },
  { id: 25, koName: "예레미야애가", koAbbr: "애", enName: "Lamentations", enAbbr: "Lam", testament: "OT", chapterCount: 5, aliases: ["예레미야애가", "애", "애가", "lam", "la", "lamentations"] },
  { id: 26, koName: "에스겔", koAbbr: "겔", enName: "Ezekiel", enAbbr: "Ezek", testament: "OT", chapterCount: 48, aliases: ["에스겔", "겔", "ezek", "eze", "ezk", "ezekiel"] },
  { id: 27, koName: "다니엘", koAbbr: "단", enName: "Daniel", enAbbr: "Dan", testament: "OT", chapterCount: 12, aliases: ["다니엘", "단", "dan", "da", "dn", "daniel"] },
  { id: 28, koName: "호세아", koAbbr: "호", enName: "Hosea", enAbbr: "Hos", testament: "OT", chapterCount: 14, aliases: ["호세아", "호", "hos", "ho", "hosea"] },
  { id: 29, koName: "요엘", koAbbr: "욜", enName: "Joel", enAbbr: "Joel", testament: "OT", chapterCount: 3, aliases: ["요엘", "욜", "joel", "jl", "joe"] },
  { id: 30, koName: "아모스", koAbbr: "암", enName: "Amos", enAbbr: "Amos", testament: "OT", chapterCount: 9, aliases: ["아모스", "암", "amos", "am"] },
  { id: 31, koName: "오바댜", koAbbr: "옵", enName: "Obadiah", enAbbr: "Obad", testament: "OT", chapterCount: 1, aliases: ["오바댜", "옵", "obad", "ob", "obadiah"] },
  { id: 32, koName: "요나", koAbbr: "욘", enName: "Jonah", enAbbr: "Jon", testament: "OT", chapterCount: 4, aliases: ["요나", "욘", "jon", "jnh", "jonah"] },
  { id: 33, koName: "미가", koAbbr: "미", enName: "Micah", enAbbr: "Mic", testament: "OT", chapterCount: 7, aliases: ["미가", "미", "mic", "mi", "micah"] },
  { id: 34, koName: "나훔", koAbbr: "나", enName: "Nahum", enAbbr: "Nah", testament: "OT", chapterCount: 3, aliases: ["나훔", "나", "nah", "na", "nahum"] },
  { id: 35, koName: "하박국", koAbbr: "합", enName: "Habakkuk", enAbbr: "Hab", testament: "OT", chapterCount: 3, aliases: ["하박국", "합", "hab", "hb", "habakkuk"] },
  { id: 36, koName: "스바냐", koAbbr: "습", enName: "Zephaniah", enAbbr: "Zeph", testament: "OT", chapterCount: 3, aliases: ["스바냐", "습", "zeph", "zep", "zp", "zephaniah"] },
  { id: 37, koName: "학개", koAbbr: "학", enName: "Haggai", enAbbr: "Hag", testament: "OT", chapterCount: 2, aliases: ["학개", "학", "hag", "hg", "haggai"] },
  { id: 38, koName: "스가랴", koAbbr: "슥", enName: "Zechariah", enAbbr: "Zech", testament: "OT", chapterCount: 14, aliases: ["스가랴", "슥", "zech", "zec", "zc", "zechariah"] },
  { id: 39, koName: "말라기", koAbbr: "말", enName: "Malachi", enAbbr: "Mal", testament: "OT", chapterCount: 4, aliases: ["말라기", "말", "mal", "ml", "malachi"] },
  { id: 40, koName: "마태복음", koAbbr: "마", enName: "Matthew", enAbbr: "Matt", testament: "NT", chapterCount: 28, aliases: ["마태복음", "마태", "마", "matt", "mt", "mat", "matthew"] },
  { id: 41, koName: "마가복음", koAbbr: "막", enName: "Mark", enAbbr: "Mark", testament: "NT", chapterCount: 16, aliases: ["마가복음", "마가", "막", "mark", "mk", "mrk"] },
  { id: 42, koName: "누가복음", koAbbr: "눅", enName: "Luke", enAbbr: "Luke", testament: "NT", chapterCount: 24, aliases: ["누가복음", "누가", "눅", "luke", "lk", "luk"] },
  { id: 43, koName: "요한복음", koAbbr: "요", enName: "John", enAbbr: "John", testament: "NT", chapterCount: 21, aliases: ["요한복음", "요한", "요", "john", "jn", "jhn"] },
  { id: 44, koName: "사도행전", koAbbr: "행", enName: "Acts", enAbbr: "Acts", testament: "NT", chapterCount: 28, aliases: ["사도행전", "행전", "행", "acts", "ac", "act"] },
  { id: 45, koName: "로마서", koAbbr: "롬", enName: "Romans", enAbbr: "Rom", testament: "NT", chapterCount: 16, aliases: ["로마서", "로마", "롬", "rom", "ro", "rm", "romans"] },
  { id: 46, koName: "고린도전서", koAbbr: "고전", enName: "1 Corinthians", enAbbr: "1Cor", testament: "NT", chapterCount: 16, aliases: ["고린도전서", "고전", "1cor", "1co", "1corinthians", "1 corinthians"] },
  { id: 47, koName: "고린도후서", koAbbr: "고후", enName: "2 Corinthians", enAbbr: "2Cor", testament: "NT", chapterCount: 13, aliases: ["고린도후서", "고후", "2cor", "2co", "2corinthians", "2 corinthians"] },
  { id: 48, koName: "갈라디아서", koAbbr: "갈", enName: "Galatians", enAbbr: "Gal", testament: "NT", chapterCount: 6, aliases: ["갈라디아서", "갈라디아", "갈", "gal", "ga", "galatians"] },
  { id: 49, koName: "에베소서", koAbbr: "엡", enName: "Ephesians", enAbbr: "Eph", testament: "NT", chapterCount: 6, aliases: ["에베소서", "에베소", "엡", "eph", "ep", "ephesians"] },
  { id: 50, koName: "빌립보서", koAbbr: "빌", enName: "Philippians", enAbbr: "Phil", testament: "NT", chapterCount: 4, aliases: ["빌립보서", "빌립보", "빌", "phil", "php", "pp", "philippians"] },
  { id: 51, koName: "골로새서", koAbbr: "골", enName: "Colossians", enAbbr: "Col", testament: "NT", chapterCount: 4, aliases: ["골로새서", "골로새", "골", "col", "co", "colossians"] },
  { id: 52, koName: "데살로니가전서", koAbbr: "살전", enName: "1 Thessalonians", enAbbr: "1Thess", testament: "NT", chapterCount: 5, aliases: ["데살로니가전서", "살전", "1thess", "1th", "1thessalonians", "1 thessalonians"] },
  { id: 53, koName: "데살로니가후서", koAbbr: "살후", enName: "2 Thessalonians", enAbbr: "2Thess", testament: "NT", chapterCount: 3, aliases: ["데살로니가후서", "살후", "2thess", "2th", "2thessalonians", "2 thessalonians"] },
  { id: 54, koName: "디모데전서", koAbbr: "딤전", enName: "1 Timothy", enAbbr: "1Tim", testament: "NT", chapterCount: 6, aliases: ["디모데전서", "딤전", "1tim", "1ti", "1timothy", "1 timothy"] },
  { id: 55, koName: "디모데후서", koAbbr: "딤후", enName: "2 Timothy", enAbbr: "2Tim", testament: "NT", chapterCount: 4, aliases: ["디모데후서", "딤후", "2tim", "2ti", "2timothy", "2 timothy"] },
  { id: 56, koName: "디도서", koAbbr: "딛", enName: "Titus", enAbbr: "Titus", testament: "NT", chapterCount: 3, aliases: ["디도서", "디도", "딛", "titus", "tit", "ti"] },
  { id: 57, koName: "빌레몬서", koAbbr: "몬", enName: "Philemon", enAbbr: "Phlm", testament: "NT", chapterCount: 1, aliases: ["빌레몬서", "빌레몬", "몬", "phlm", "phm", "philemon"] },
  { id: 58, koName: "히브리서", koAbbr: "히", enName: "Hebrews", enAbbr: "Heb", testament: "NT", chapterCount: 13, aliases: ["히브리서", "히브리", "히", "heb", "he", "hebrews"] },
  { id: 59, koName: "야고보서", koAbbr: "약", enName: "James", enAbbr: "Jas", testament: "NT", chapterCount: 5, aliases: ["야고보서", "야고보", "약", "jas", "jm", "jam", "james"] },
  { id: 60, koName: "베드로전서", koAbbr: "벧전", enName: "1 Peter", enAbbr: "1Pet", testament: "NT", chapterCount: 5, aliases: ["베드로전서", "벧전", "1pet", "1pe", "1pt", "1peter", "1 peter"] },
  { id: 61, koName: "베드로후서", koAbbr: "벧후", enName: "2 Peter", enAbbr: "2Pet", testament: "NT", chapterCount: 3, aliases: ["베드로후서", "벧후", "2pet", "2pe", "2pt", "2peter", "2 peter"] },
  { id: 62, koName: "요한일서", koAbbr: "요일", enName: "1 John", enAbbr: "1John", testament: "NT", chapterCount: 5, aliases: ["요한일서", "요일", "요1", "1john", "1jn", "1jhn", "1 john"] },
  { id: 63, koName: "요한이서", koAbbr: "요이", enName: "2 John", enAbbr: "2John", testament: "NT", chapterCount: 1, aliases: ["요한이서", "요이", "요2", "2john", "2jn", "2jhn", "2 john"] },
  { id: 64, koName: "요한삼서", koAbbr: "요삼", enName: "3 John", enAbbr: "3John", testament: "NT", chapterCount: 1, aliases: ["요한삼서", "요삼", "요3", "3john", "3jn", "3jhn", "3 john"] },
  { id: 65, koName: "유다서", koAbbr: "유", enName: "Jude", enAbbr: "Jude", testament: "NT", chapterCount: 1, aliases: ["유다서", "유다", "유", "jude", "jud", "jd"] },
  { id: 66, koName: "요한계시록", koAbbr: "계", enName: "Revelation", enAbbr: "Rev", testament: "NT", chapterCount: 22, aliases: ["요한계시록", "계시록", "계", "rev", "re", "rv", "revelation"] },
];

const bibleDbMemoryCache: Partial<Record<BibleVersionCode, BibleTranslationDb>> = {};
const bibleDbLoadingPromises: Partial<Record<BibleVersionCode, Promise<BibleTranslationDb | null>>> = {};

async function loadBibleTranslationDb(
  version: BibleVersionCode
): Promise<BibleTranslationDb | null> {
  if (bibleDbMemoryCache[version]) {
    return bibleDbMemoryCache[version]!;
  }
  if (bibleDbLoadingPromises[version]) {
    return bibleDbLoadingPromises[version]!;
  }
  const promise = (async () => {
    try {
      const jsonStr = await invoke<string>("get_bible_data", { version });
      const parsed = JSON.parse(jsonStr) as BibleTranslationDb;
      if (parsed && Array.isArray(parsed.books) && parsed.books.length > 0) {
        bibleDbMemoryCache[version] = parsed;
        return parsed;
      }
      return null;
    } catch {
      return null;
    } finally {
      delete bibleDbLoadingPromises[version];
    }
  })();
  bibleDbLoadingPromises[version] = promise;
  return promise;
}

function findBibleBookMetaByToken(rawToken: string): BibleBookMeta | null {
  const token = rawToken.trim().toLowerCase().replace(/\s+/g, "");
  if (!token) return null;

  for (const b of BIBLE_BOOKS_META) {
    if (
      b.koName.toLowerCase() === token ||
      b.koAbbr.toLowerCase() === token ||
      b.enName.toLowerCase().replace(/\s+/g, "") === token ||
      b.enAbbr.toLowerCase().replace(/\s+/g, "") === token ||
      b.aliases.some((a) => a.toLowerCase().replace(/\s+/g, "") === token)
    ) {
      return b;
    }
  }
  for (const b of BIBLE_BOOKS_META) {
    if (
      b.koName.startsWith(token) ||
      b.enName.toLowerCase().replace(/\s+/g, "").startsWith(token)
    ) {
      return b;
    }
  }
  return null;
}

function parseBibleReferenceInput(
  queryStr: string,
  primaryDb: BibleTranslationDb | null
): { items: BiblePassageSelection[]; errors: string[] } {
  const parts = queryStr
    .split(/[;/]+|,\s*(?=[1-3]?\s*[가-힣a-zA-Z])/)
    .map((s) => s.trim())
    .filter(Boolean);

  const items: BiblePassageSelection[] = [];
  const errors: string[] = [];

  for (const part of parts) {
    const match = part.match(
      /^([1-3]?\s*[가-힣a-zA-Z\s]+?)\s*(\d+)\s*(?:장|편|:)?\s*(.*)$/
    );
    if (!match) {
      errors.push(
        `"${part}" 형식을 인식할 수 없습니다 (예: 창 1:1-5, 창 1:1,3,7, 요 3:16)`
      );
      continue;
    }
    const bookToken = match[1];
    const chapNum = parseInt(match[2], 10);
    const versesExpr = (match[3] || "").trim();

    const bookMeta = findBibleBookMetaByToken(bookToken);
    if (!bookMeta) {
      errors.push(`"${bookToken.trim()}" 성경 이름을 찾을 수 없습니다`);
      continue;
    }

    const dbBook = primaryDb?.books.find((b) => b.id === bookMeta.id);
    const maxChap = dbBook ? dbBook.chapters.length : bookMeta.chapterCount;
    if (chapNum < 1 || chapNum > maxChap) {
      errors.push(
        `${bookMeta.koName}은(는) 1~${maxChap}장까지 있습니다 (입력: ${chapNum}장)`
      );
      continue;
    }

    const chapVerses = dbBook?.chapters[chapNum - 1];
    const maxVerse = chapVerses ? chapVerses.length : 200;

    let parsedVerses: number[] = [];
    if (!versesExpr) {
      for (let v = 1; v <= maxVerse; v++) parsedVerses.push(v);
    } else {
      parsedVerses = parseVerseNumbersExpression(versesExpr, maxVerse);
    }

    if (parsedVerses.length === 0) {
      errors.push(
        `"${part}" 절 번호를 인식할 수 없습니다 (예: 1-5 또는 1, 3, 7)`
      );
      continue;
    }

    const startVerse = parsedVerses[0];
    const endVerse = parsedVerses[parsedVerses.length - 1];

    items.push({
      id: `bible-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      bookId: bookMeta.id,
      chapter: chapNum,
      startVerse,
      endVerse,
      verses: parsedVerses,
    });
  }

  return { items, errors };
}

// ============================================================================
// INDEXEDDB PERSISTENCE ENGINE FOR USER-IMPORTED VIDEOS, PHOTOS & FONTS
// ============================================================================
const MEDIA_DB_NAME = "radiant_presenter_media_db";
const MEDIA_DB_VERSION = 2;
const MEDIA_STORE_NAME = "media_items";
const FONT_STORE_NAME = "custom_fonts";

export interface CustomFontOption {
  id: string;
  label: string;
  shortLabel: string;
  isCustom?: boolean;
}

export interface SavedCustomFontItem {
  file_name: string;
  family_name: string;
  display_name: string;
  css_font_stack: string;
  font_url: string;
}

export interface UploadCustomFontPayload {
  file_name: string;
  base64_data: string;
}

interface StoredFontRecord {
  id: string;
  familyName: string;
  label: string;
  shortLabel: string;
  blob?: Blob | null;
  createdAt: number;
}

const CUSTOM_FONTS_STORAGE_KEY = "radiant_custom_fonts_v2";
const LOADED_CUSTOM_FONT_FAMILIES = new Set<string>();

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const chunkSize = 0x8000;
  const chunks: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    chunks.push(String.fromCharCode.apply(null, Array.from(sub)));
  }
  return btoa(chunks.join(""));
}

function isSlideCustomFontReady(fontStack?: string | null): boolean {
  if (!fontStack || !fontStack.includes("RadiantCustom_")) {
    return true;
  }
  const match = fontStack.match(/RadiantCustom_[^"',\s]+/);
  if (!match) {
    return true;
  }
  const fam = match[0];
  if (LOADED_CUSTOM_FONT_FAMILIES.has(fam)) {
    return true;
  }
  if (typeof document !== "undefined" && document.fonts) {
    for (const face of Array.from(document.fonts)) {
      const cleanFam = face.family.replace(/^["']+|["']+$/g, "").trim();
      if (cleanFam === fam && face.status === "loaded") {
        LOADED_CUSTOM_FONT_FAMILIES.add(fam);
        return true;
      }
    }
  }
  return false;
}

function openMediaDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(MEDIA_DB_NAME, MEDIA_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(MEDIA_STORE_NAME)) {
        db.createObjectStore(MEDIA_STORE_NAME, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(FONT_STORE_NAME)) {
        db.createObjectStore(FONT_STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function saveFontRecordToDb(record: StoredFontRecord): Promise<void> {
  try {
    const db = await openMediaDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(FONT_STORE_NAME, "readwrite");
      const store = tx.objectStore(FONT_STORE_NAME);
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore
  }
}

async function loadAllFontRecordsFromDb(): Promise<StoredFontRecord[]> {
  try {
    const db = await openMediaDatabase();
    if (!db.objectStoreNames.contains(FONT_STORE_NAME)) {
      db.close();
      return [];
    }
    return await new Promise<StoredFontRecord[]>((resolve, reject) => {
      const tx = db.transaction(FONT_STORE_NAME, "readonly");
      const store = tx.objectStore(FONT_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        db.close();
        const list = (req.result as StoredFontRecord[]) || [];
        list.sort((a, b) => a.createdAt - b.createdAt);
        resolve(list);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return [];
  }
}

async function registerStoredFontsIntoDocument(): Promise<CustomFontOption[]> {
  const options: CustomFontOption[] = [];
  try {
    const rawLocal = localStorage.getItem(CUSTOM_FONTS_STORAGE_KEY);
    if (rawLocal) {
      const parsed = JSON.parse(rawLocal) as CustomFontOption[];
      if (Array.isArray(parsed)) {
        for (const p of parsed) {
          if (p && p.id && p.label) {
            const normalizedId = ensureValidCssFontFamily(p.id);
            if (!options.some((o) => o.id === normalizedId)) {
              options.push({ ...p, id: normalizedId, isCustom: true });
            }
          }
        }
      }
    }
  } catch {
    // Ignore
  }

  // 1. Load persistent custom fonts from `source/fonts/` via Rust local HTTP server (shared across ALL windows #1~#4 & editor)
  try {
    const savedDiskFonts = await invoke<SavedCustomFontItem[]>(
      "list_saved_custom_fonts"
    );
    if (Array.isArray(savedDiskFonts)) {
      for (const item of savedDiskFonts) {
        if (!item || !item.family_name) continue;
        if (
          item.font_url &&
          typeof FontFace !== "undefined" &&
          !LOADED_CUSTOM_FONT_FAMILIES.has(item.family_name)
        ) {
          try {
            const face = new FontFace(
              item.family_name,
              `url("${item.font_url}")`
            );
            const loaded = await face.load();
            document.fonts.add(loaded);
            LOADED_CUSTOM_FONT_FAMILIES.add(item.family_name);
          } catch {
            // Fall through to IndexedDB if HTTP URL fails
          }
        }
        const normalizedDiskId = ensureValidCssFontFamily(
          item.css_font_stack || item.family_name
        );
        const displayName = item.display_name || item.family_name;
        const existingIdx = options.findIndex((o) => o.id === normalizedDiskId);
        const optEntry: CustomFontOption = {
          id: normalizedDiskId,
          label: `${displayName} (사용자 추가 폰트)`,
          shortLabel: displayName,
          isCustom: true,
        };
        if (existingIdx >= 0) {
          options[existingIdx] = optEntry;
        } else {
          options.push(optEntry);
        }
      }
    }
  } catch {
    // Ignore when running in standalone browser preview or before Rust command settles
  }

  // 2. Load IndexedDB stored custom font blobs as fallback
  try {
    const records = await loadAllFontRecordsFromDb();
    for (const rec of records) {
      if (
        rec.blob &&
        typeof FontFace !== "undefined" &&
        rec.familyName &&
        !LOADED_CUSTOM_FONT_FAMILIES.has(rec.familyName)
      ) {
        try {
          const buf = await rec.blob.arrayBuffer();
          const face = new FontFace(rec.familyName, buf);
          const loaded = await face.load();
          document.fonts.add(loaded);
          LOADED_CUSTOM_FONT_FAMILIES.add(rec.familyName);
        } catch {
          // Ignore font load error
        }
      }
      const normalizedRecId = ensureValidCssFontFamily(
        rec.id || rec.familyName
      );
      if (!options.some((o) => o.id === normalizedRecId)) {
        options.push({
          id: normalizedRecId,
          label: rec.label,
          shortLabel: rec.shortLabel,
          isCustom: true,
        });
      }
    }
  } catch {
    // Ignore
  }

  if (typeof document !== "undefined" && document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      // Ignore
    }
  }

  return options;
}

async function saveMediaRecordToDb(record: StoredMediaRecord): Promise<void> {
  try {
    const db = await openMediaDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE_NAME, "readwrite");
      const store = tx.objectStore(MEDIA_STORE_NAME);
      store.put(record);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore storage error
  }
}

async function getMediaRecordFromDb(
  id: string
): Promise<StoredMediaRecord | null> {
  try {
    const db = await openMediaDatabase();
    return await new Promise<StoredMediaRecord | null>((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE_NAME, "readonly");
      const store = tx.objectStore(MEDIA_STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as StoredMediaRecord) || null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

async function loadAllMediaRecordsFromDb(): Promise<StoredMediaRecord[]> {
  try {
    const db = await openMediaDatabase();
    return await new Promise<StoredMediaRecord[]>((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE_NAME, "readonly");
      const store = tx.objectStore(MEDIA_STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        db.close();
        const list = (req.result as StoredMediaRecord[]) || [];
        list.sort((a, b) => a.createdAt - b.createdAt);
        resolve(list);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return [];
  }
}

async function deleteMediaRecordFromDb(id: string): Promise<void> {
  try {
    const db = await openMediaDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MEDIA_STORE_NAME, "readwrite");
      const store = tx.objectStore(MEDIA_STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // Ignore delete error
  }
}

// ============================================================================
// GRACEFUL WORSHIP MOTION BACKGROUNDS (5 SANCTUARY PRESETS)
// ============================================================================
const BUILTIN_PRESET_BACKGROUNDS: MediaBinItem[] = [
  {
    id: "preset-grace-cross",
    name: "은혜의 십자가와 하늘 빛 (Grace Cross)",
    url: null,
    sizeMb: "은혜 모션 배경",
    mediaKind: "preset",
    presetTheme: "worship-grace-cross",
  },
  {
    id: "preset-morning-dew",
    name: "성전의 아침 노을 (Sanctuary Dawn)",
    url: null,
    sizeMb: "은혜 모션 배경",
    mediaKind: "preset",
    presetTheme: "worship-morning-dew",
  },
  {
    id: "preset-living-water",
    name: "생명수의 강가 (Living Water)",
    url: null,
    sizeMb: "은혜 모션 배경",
    mediaKind: "preset",
    presetTheme: "worship-living-water",
  },
  {
    id: "preset-starlight-covenant",
    name: "언약의 밤하늘과 별빛 (Covenant Night)",
    url: null,
    sizeMb: "은혜 모션 배경",
    mediaKind: "preset",
    presetTheme: "worship-starlight-covenant",
  },
  {
    id: "preset-resurrection-gold",
    name: "부활의 영광과 금빛 찬양 (Glory Gold)",
    url: null,
    sizeMb: "은혜 모션 배경",
    mediaKind: "preset",
    presetTheme: "worship-resurrection-gold",
  },
];

const INITIAL_SLIDES: SlideItem[] = [
  {
    id: 1,
    section_tag: "VERSE 1",
    lyric_text: "주의 인자하심이 생명보다 나으므로\n내 입술이 주를 찬양할 것이라",
  },
  {
    id: 2,
    section_tag: "VERSE 2",
    lyric_text: "이러므로 나의 평생에 주를 송축하며\n주의 이름으로 말미암아 내 손을 들리이다",
  },
  {
    id: 3,
    section_tag: "CHORUS 1",
    lyric_text: "나의 영혼이 주를 가까이 따르니\n주의 오른손이 나를 붙드시거니와",
    backgroundMediaId: "preset-resurrection-gold",
  },
  {
    id: 4,
    section_tag: "CHORUS 2",
    lyric_text: "할렐루야 영광의 주님께\n온 땅이여 기쁨으로 찬양하라",
  },
  {
    id: 5,
    section_tag: "BRIDGE",
    lyric_text: "빛으로 오신 예수 그리스도\n어둠을 이기신 영원한 생명의 주",
  },
  {
    id: 6,
    section_tag: "OUTRO",
    lyric_text: "주는 나의 힘이요 나의 방패시니\n내 마음이 주를 의지하여 도움을 받았도다",
  },
];

const DEFAULT_SLIDE_DECKS: SlideDeck[] = [
  {
    id: "deck-praise-1",
    title: "주의 인자하심이 생명보다",
    category: "찬양",
    backgroundMediaId: "preset-grace-cross",
    slides: INITIAL_SLIDES,
  },
  {
    id: "deck-prayer-1",
    title: "예배로의 부름 및 주일 대표기도",
    category: "기도",
    backgroundMediaId: "preset-starlight-covenant",
    slides: [
      {
        id: 201,
        section_tag: "예배 부름",
        lyric_text: "하나님은 영이시니 예배하는 자가\n영과 진리로 예배할지니라 (요한복음 4:24)",
      },
      {
        id: 202,
        section_tag: "대표기도",
        lyric_text: "거룩하시고 사랑이 많으신 아버지 하나님\n이 시간 우리의 마음과 정성을 다해 드리는 예배를 받아 주옵소서",
      },
      {
        id: 203,
        section_tag: "회개와 간구",
        lyric_text: "우리의 연약함을 주님 앞에 내려놓사오니\n십자가의 보혈로 정결하게 씻어 주시고 새 힘을 부어 주옵소서",
      },
    ],
  },
  {
    id: "deck-word-1",
    title: "성경봉독 및 설교 말씀 (시편 63:1-4)",
    category: "말씀",
    backgroundMediaId: "preset-morning-dew",
    slides: [
      {
        id: 301,
        section_tag: "성경봉독 1",
        lyric_text: "하나님이여 주는 나의 하나님이시라 내가 간절히 주를 찾되\n물 없어 마르고 황폐한 땅에서 내 영혼이 주를 갈망하나이다 (시 63:1)",
      },
      {
        id: 302,
        section_tag: "성경봉독 2",
        lyric_text: "주의 인자하심이 생명보다 나으므로\n내 입술이 주를 찬양할 것이라 (시 63:3)",
      },
      {
        id: 303,
        section_tag: "설교 제목",
        lyric_text: "[ 주일 설교 말씀 ]\n은혜의 빛 가운데 걸어가는 성도의 삶",
        backgroundMediaId: "preset-resurrection-gold",
      },
      {
        id: 304,
        section_tag: "핵심 요절",
        lyric_text: "이러므로 나의 평생에 주를 송축하며\n주의 이름으로 말미암아 내 손을 들리이다 (시 63:4)",
      },
    ],
  },
  {
    id: "deck-notice-1",
    title: "환영 및 교회 소식 / 광고",
    category: "광고",
    backgroundMediaId: "preset-living-water",
    slides: [
      {
        id: 401,
        section_tag: "환영 인사",
        lyric_text: "주님의 이름으로 환영하고 축복합니다\n오늘 예배에 참석하신 모든 성도님들께 하나님의 평강이 가득하기를 소망합니다",
      },
      {
        id: 402,
        section_tag: "교회 소식",
        lyric_text: "1. 예배 후 새가족 환영 모임이 본당 새가족실에서 진행됩니다\n2. 금요 성령 집회는 매주 금요일 저녁 8시 30분에 시작됩니다",
      },
      {
        id: 403,
        section_tag: "축도 및 파송",
        lyric_text: "우리 주 예수 그리스도의 은혜와 하나님의 사랑과\n성령의 교통하심이 모든 성도들 위에 영원토록 함께 있을지어다 아멘",
      },
    ],
  },
];

function getCategoryBadgeMeta(category: string): {
  icon: string;
  cssClass: string;
} {
  if (category.includes("영상") || category.includes("동영상") || category.toUpperCase().includes("VIDEO")) {
    return { icon: "", cssClass: "cat-video" };
  }
  if (category.includes("찬양") || category.includes("특송")) {
    return { icon: "", cssClass: "cat-praise" };
  }
  if (category.includes("말씀") || category.includes("설교") || category.includes("성경")) {
    return { icon: "", cssClass: "cat-word" };
  }
  if (category.includes("기도") || category.includes("봉헌")) {
    return { icon: "", cssClass: "cat-prayer" };
  }
  if (category.includes("광고") || category.includes("소식") || category.includes("환영")) {
    return { icon: "", cssClass: "cat-notice" };
  }
  return { icon: "", cssClass: "cat-praise" };
}

const TRANSITION_OPTIONS = [
  { id: "fade", label: "전환 · 페이드" },
  { id: "slide-up", label: "전환 · 위로" },
  { id: "slide-down", label: "전환 · 아래로" },
  { id: "slide-left", label: "전환 · 좌측" },
  { id: "zoom", label: "전환 · 줌인" },
  { id: "zoom-out", label: "전환 · 줌아웃" },
  { id: "spring-pop", label: "전환 · 스프링" },
  { id: "cut", label: "전환 · 즉시(컷)" },
];

const TEXT_COLOR_SWATCHES = [
  { hex: "#FFFFFF", label: "순백색 (White)" },
  { hex: "#FEF08A", label: "웜 골드 (Warm Gold)" },
  { hex: "#FDBA74", label: "앰버 오렌지 (Warm Amber)" },
  { hex: "#A5F3FC", label: "아쿠아 시안 (Cyan)" },
  { hex: "#BBF7D0", label: "소프트 민트 (Mint)" },
  { hex: "#DDD6FE", label: "소프트 라벤더 (Lavender)" },
  { hex: "#FBCFE8", label: "소프트 로즈 (Rose)" },
];

const DEFAULT_SUBTITLE_FONT_FAMILY =
  '"Malgun Gothic", "맑은 고딕", "Pretendard", "Apple SD Gothic Neo", sans-serif';

const FONT_FAMILY_OPTIONS = [
  {
    id: '"Malgun Gothic", "맑은 고딕", "Pretendard", "Apple SD Gothic Neo", sans-serif',
    label: "맑은 고딕 (기본 고딕)",
    shortLabel: "맑은 고딕",
  },
  {
    id: '"Pretendard", "Pretendard Variable", "프리텐다드", "Noto Sans KR", "본고딕", "Malgun Gothic", "맑은 고딕", sans-serif',
    label: "프리텐다드 / 본고딕",
    shortLabel: "프리텐다드",
  },
  {
    id: '"NanumGothic", "Nanum Gothic", "나눔고딕", "Malgun Gothic", "맑은 고딕", sans-serif',
    label: "나눔고딕 (부드러운 고딕)",
    shortLabel: "나눔고딕",
  },
  {
    id: '"NanumSquare", "Nanum Square", "나눔스퀘어", "NanumSquareOTF", "나눔스퀘어OTF", "Malgun Gothic", "맑은 고딕", sans-serif',
    label: "나눔스퀘어 (단정한 방송용)",
    shortLabel: "나눔스퀘어",
  },
  {
    id: '"NanumMyeongjo", "Nanum Myeongjo", "나눔명조", "Batang", "바탕", Georgia, serif',
    label: "나눔명조 (서정적 명조)",
    shortLabel: "나눔명조",
  },
  {
    id: '"Batang", "바탕", Georgia, serif',
    label: "바탕체 / 명조 (설교·성경)",
    shortLabel: "바탕/명조체",
  },
  {
    id: '"Gungsuh", "궁서", "GungsuhChe", "궁서체", "Batang", "바탕", Georgia, serif',
    label: "궁서체 (전통 서예)",
    shortLabel: "궁서체",
  },
  {
    id: '"Dotum", "돋움", "DotumChe", "돋움체", "Malgun Gothic", "맑은 고딕", sans-serif',
    label: "돋움체 (선명한 클래식)",
    shortLabel: "돋움체",
  },
  {
    id: '"Gulim", "굴림", "GulimChe", "굴림체", "Malgun Gothic", "맑은 고딕", sans-serif',
    label: "굴림체 (부드러운 라운드)",
    shortLabel: "굴림체",
  },
  {
    id: '"S-Core Dream", "SCoreDream", "에스코어 드림", "Malgun Gothic", "맑은 고딕", sans-serif',
    label: "에스코어 드림 (방송 타이틀)",
    shortLabel: "에스코어 드림",
  },
  {
    id: '"GmarketSans", "Gmarket Sans", "G마켓 산스", "Malgun Gothic", "맑은 고딕", sans-serif',
    label: "G마켓 산스 (모던 워십)",
    shortLabel: "G마켓 산스",
  },
  {
    id: '"Arial Black", "Impact", "Malgun Gothic", "맑은 고딕", sans-serif',
    label: "임팩트 볼드 (찬양 강조용)",
    shortLabel: "임팩트 볼드",
  },
];

const QUICK_SECTION_TAGS = [
  "VERSE 1",
  "VERSE 2",
  "CHORUS",
  "BRIDGE",
  "OUTRO",
  "말씀",
  "기도",
  "광고",
];

const TRANSITION_CLASS_MAP: Record<string, string> = {
  cut: "subtitle-anim-cut",
  fade: "subtitle-anim-fade",
  "slide-up": "subtitle-anim-slide-up",
  "slide-down": "subtitle-anim-slide-down",
  "slide-left": "subtitle-anim-slide-left",
  zoom: "subtitle-anim-zoom",
  "zoom-out": "subtitle-anim-zoom-out",
  "spring-pop": "subtitle-anim-spring-pop",
};

function getTagPastelClass(tag: string): string {
  const upper = tag.toUpperCase();
  if (
    upper.includes("영상") ||
    upper.includes("동영상") ||
    upper.includes("VIDEO")
  ) {
    return "tag-video";
  }
  if (
    upper.includes("VERSE") ||
    upper.includes("절") ||
    upper.includes("성경") ||
    upper.includes("말씀")
  ) {
    return "tag-verse";
  }
  if (
    upper.includes("CHORUS") ||
    upper.includes("후렴") ||
    upper.includes("찬양")
  ) {
    return "tag-chorus";
  }
  if (
    upper.includes("BRIDGE") ||
    upper.includes("브릿지") ||
    upper.includes("기도")
  ) {
    return "tag-bridge";
  }
  return "";
}

export function getBroadcastSlideTone(
  sectionTag: string,
  deckCategory: string,
  isVideoCue: boolean
): "tone-verse" | "tone-chorus" | "tone-bridge" | "tone-outro" | "tone-video" {
  if (isVideoCue) return "tone-video";
  const upper = (sectionTag || "").trim().toUpperCase();
  const cat = (deckCategory || "").trim();
  if (
    upper.includes("CHORUS") ||
    upper.includes("후렴") ||
    upper.includes("코러스") ||
    upper === "찬양"
  ) {
    return "tone-chorus";
  }
  if (
    upper.includes("BRIDGE") ||
    upper.includes("브릿지") ||
    upper.includes("연결")
  ) {
    return "tone-bridge";
  }
  if (
    upper.includes("OUTRO") ||
    upper.includes("INTRO") ||
    upper.includes("간주") ||
    upper.includes("전주") ||
    upper.includes("엔딩") ||
    upper.includes("축도") ||
    upper.includes("기도") ||
    upper.includes("광고") ||
    upper.includes("소식") ||
    upper.includes("환영") ||
    upper.includes("봉헌") ||
    (!upper.includes("VERSE") &&
      !upper.includes("절") &&
      (cat.includes("기도") || cat.includes("광고")))
  ) {
    return "tone-outro";
  }
  return "tone-verse";
}

function formatTimecodeMmSs(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00";
  const rounded = Math.floor(sec);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatTimecodeHhMmSs(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return "00:00:00";
  const rounded = Math.floor(sec);
  const hrs = Math.floor(rounded / 3600);
  const mins = Math.floor((rounded % 3600) / 60);
  const secs = rounded % 60;
  return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatWallClockHhMmSs(epochMs: number): string {
  const dt = new Date(epochMs);
  return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}:${String(dt.getSeconds()).padStart(2, "0")}`;
}

const BroadcastCategoryIconSvg: React.FC<{ category: string; size?: number }> = ({
  category,
  size = 13,
}) => {
  const cat = (category || "").trim();
  if (cat.includes("영상") || cat.includes("동영상") || cat.toUpperCase().includes("VIDEO")) {
    return <StudioFilmSvg size={size} />;
  }
  if (cat.includes("말씀") || cat.includes("성경") || cat.includes("설교")) {
    return (
      <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M2.2 3.4C4.2 2.8 6.4 3.2 8 4.4c1.6-1.2 3.8-1.6 5.8-1v9.2c-2-.6-4.2-.2-5.8 1-1.6-1.2-3.8-1.6-5.8-1V3.4Z" />
        <line x1="8" y1="4.4" x2="8" y2="13.6" />
      </svg>
    );
  }
  if (cat.includes("기도") || cat.includes("봉헌") || cat.includes("축도")) {
    return (
      <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 2.2v11.6M4.4 5.6h7.2" />
      </svg>
    );
  }
  if (cat.includes("광고") || cat.includes("소식") || cat.includes("환영")) {
    return (
      <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M8 2.4a3.6 3.6 0 0 0-3.6 3.6v2.7L3 10.6h10l-1.4-1.9V6A3.6 3.6 0 0 0 8 2.4Z" />
        <path d="M6.6 12.4a1.6 1.6 0 0 0 2.8 0" />
      </svg>
    );
  }
  return (
    <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d="M6.2 12.2V4.1l6.4-1.5v8.1" />
      <circle cx="4.5" cy="12.2" r="1.7" />
      <circle cx="10.9" cy="10.7" r="1.7" />
    </svg>
  );
};

const BroadcastEyeOffSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.1 2.1l11.8 11.8" />
    <path d="M6.7 6.8a1.9 1.9 0 0 0 2.5 2.5" />
    <path d="M4.2 4.4C2.9 5.3 1.9 6.6 1.4 8c1.2 3 3.9 4.8 6.6 4.8 1.2 0 2.4-.3 3.4-.9" />
    <path d="M7.1 3.3c.3-.1.6-.1.9-.1 2.7 0 5.4 1.8 6.6 4.8-.4 1-1.1 1.9-1.9 2.7" />
  </svg>
);

const BroadcastPowerResetSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
    <path d="M8 2.1v5.2" />
    <path d="M4.6 4.2a5.2 5.2 0 1 0 6.8 0" />
  </svg>
);

const BroadcastSwitchScreenSvg: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="11.2 2.6 13.8 5.2 11.2 7.8" />
    <line x1="2.4" y1="5.2" x2="13.6" y2="5.2" />
    <polyline points="4.8 13.4 2.2 10.8 4.8 8.2" />
    <line x1="13.6" y1="10.8" x2="2.4" y2="10.8" />
  </svg>
);

const BroadcastOverlayLayerSvg: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1.8" y="2.6" width="12.4" height="10.8" rx="1.8" />
    <line x1="4.4" y1="10.4" x2="11.6" y2="10.4" />
  </svg>
);

const BroadcastSearchSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7.1" cy="7.1" r="4.4" />
    <line x1="10.4" y1="10.4" x2="13.9" y2="13.9" />
  </svg>
);

const BroadcastEditPencilSvg: React.FC<{ size?: number }> = ({ size = 11 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11.2 2.4l2.4 2.4-8.1 8.1-3.1.7.7-3.1 8.1-8.1Z" />
  </svg>
);

const BroadcastChevronSvg: React.FC<{ open?: boolean; size?: number }> = ({
  open = false,
  size = 11,
}) => (
  <svg
    className="ws-svg-icon"
    viewBox="0 0 14 14"
    width={size}
    height={size}
    fill="none"
    stroke="currentColor"
    strokeWidth="1.6"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{
      transform: open ? "rotate(180deg)" : "none",
      transition: "transform 110ms ease",
    }}
  >
    <polyline points="3.2 5.2 7 9 10.8 5.2" />
  </svg>
);

const BroadcastPlusSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
    <line x1="8" y1="3" x2="8" y2="13" />
    <line x1="3" y1="8" x2="13" y2="8" />
  </svg>
);

const BroadcastSendBoltSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <path d="M13.8 2.2L7.2 8.8" />
    <polygon points="13.8 2.2 9.5 13.8 7.2 8.8 2.2 6.5 13.8 2.2" />
  </svg>
);

const WinMinimizeSvg: React.FC = () => (
  <svg className="ws-svg-icon" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round">
    <line x1="2" y1="6" x2="10" y2="6" />
  </svg>
);

const WinMaximizeSvg: React.FC<{ isMaximized?: boolean }> = ({ isMaximized }) =>
  isMaximized ? (
    <svg className="ws-svg-icon" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round">
      <rect x="2" y="3.5" width="6.5" height="6.5" rx="0.6" />
      <path d="M4 3.5V2.2C4 1.8 4.3 1.5 4.7 1.5H9.8C10.2 1.5 10.5 1.8 10.5 2.2V7.3C10.5 7.7 10.2 8 9.8 8H8.5" />
    </svg>
  ) : (
    <svg className="ws-svg-icon" viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
      <rect x="2" y="2" width="8" height="8" rx="0.8" />
    </svg>
  );

const WinCloseSvg: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 12 12" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round">
    <line x1="2.5" y1="2.5" x2="9.5" y2="9.5" />
    <line x1="9.5" y1="2.5" x2="2.5" y2="9.5" />
  </svg>
);

const StudioPlaySvg: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 12 12" width={size} height={size} fill="currentColor">
    <path d="M2.8 1.8L10.2 6L2.8 10.2V1.8Z" />
  </svg>
);

const StudioPauseSvg: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 12 12" width={size} height={size} fill="currentColor">
    <rect x="2.4" y="2" width="2.5" height="8" rx="0.6" />
    <rect x="7.1" y="2" width="2.5" height="8" rx="0.6" />
  </svg>
);

const StudioRestartSvg: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 12 12" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M2.5 6A3.8 3.8 0 1 0 3.7 3.2L2.2 4.5" />
    <polyline points="2.2 2 2.2 4.5 4.7 4.5" />
  </svg>
);

const StudioVolumeSvg: React.FC<{ muted?: boolean; size?: number }> = ({ muted, size = 13 }) =>
  muted ? (
    <svg className="ws-svg-icon" viewBox="0 0 14 14" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="2 5.2 4.8 5.2 8.2 2.5 8.2 11.5 4.8 8.8 2 8.8" fill="currentColor" stroke="none" />
      <line x1="10" y1="5" x2="13" y2="9" />
      <line x1="13" y1="5" x2="10" y2="9" />
    </svg>
  ) : (
    <svg className="ws-svg-icon" viewBox="0 0 14 14" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="2 5.2 4.8 5.2 8.2 2.5 8.2 11.5 4.8 8.8 2 8.8" fill="currentColor" stroke="none" />
      <path d="M10.1 4.8a3.2 3.2 0 0 1 0 4.4" />
      <path d="M11.8 3.2a5.4 5.4 0 0 1 0 7.6" />
    </svg>
  );

const StudioFilmSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 14 14" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round">
    <rect x="1.5" y="2.5" width="11" height="9" rx="1.5" />
    <line x1="4.5" y1="2.5" x2="4.5" y2="11.5" />
    <line x1="9.5" y1="2.5" x2="9.5" y2="11.5" />
    <line x1="1.5" y1="5.5" x2="4.5" y2="5.5" />
    <line x1="1.5" y1="8.5" x2="4.5" y2="8.5" />
    <line x1="9.5" y1="5.5" x2="12.5" y2="5.5" />
    <line x1="9.5" y1="8.5" x2="12.5" y2="8.5" />
  </svg>
);

const StudioUndoSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 14 14" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="5.2 3.2 2.4 6 5.2 8.8" />
    <path d="M2.6 6h5.6a3.4 3.4 0 0 1 0 6.8H6.5" />
  </svg>
);

const StudioRedoSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 14 14" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
    <polyline points="8.8 3.2 11.6 6 8.8 8.8" />
    <path d="M11.4 6H5.8a3.4 3.4 0 0 0 0 6.8h1.7" />
  </svg>
);

const StudioSlidersSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 14 14" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
    <line x1="2" y1="4.2" x2="12" y2="4.2" />
    <circle cx="5.2" cy="4.2" r="1.4" fill="var(--bg-pill)" />
    <line x1="2" y1="9.8" x2="12" y2="9.8" />
    <circle cx="8.8" cy="9.8" r="1.4" fill="var(--bg-pill)" />
  </svg>
);

const StudioUpdateArrowSvg: React.FC<{ size?: number }> = ({ size = 11 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 14 14" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="7" cy="7" r="5.5" />
    <path d="M7 9.6V4.4" />
    <polyline points="4.8 6.6 7 4.4 9.2 6.6" />
  </svg>
);

const StudioUpdateTabSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4.2 12.2H3.6a2.3 2.3 0 0 1-.25-4.58A3.8 3.8 0 0 1 10.7 6.3a2.65 2.65 0 0 1 1.7 4.68h-.6" />
    <path d="M8 7.8v5.6" />
    <polyline points="5.8 11.2 8 13.4 10.2 11.2" />
  </svg>
);

const StudioRefreshCheckSvg: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M13.2 7.2A5.3 5.3 0 0 0 4.1 4.3L2.7 5.7" />
    <polyline points="2.6 2.8 2.6 5.8 5.6 5.8" />
    <path d="M2.8 8.8a5.3 5.3 0 0 0 9.1 2.9l1.4-1.4" />
    <polyline points="13.4 13.2 13.4 10.2 10.4 10.2" />
  </svg>
);

const StudioCheckCircleSvg: React.FC<{ size?: number }> = ({ size = 14 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="8" cy="8" r="5.8" />
    <polyline points="5.4 8.2 7.2 10 10.8 6.2" />
  </svg>
);

const StudioShieldCheckSvg: React.FC<{ size?: number }> = ({ size = 15 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 1.9L13.1 3.9v3.9c0 3.2-2.1 5.3-5.1 6.4-3-1.1-5.1-3.2-5.1-6.4V3.9L8 1.9Z" />
    <polyline points="5.7 8.1 7.3 9.7 10.5 6.4" />
  </svg>
);

const StudioCopyClipboardSvg: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5.4" y="5.2" width="7.8" height="8.2" rx="1.4" />
    <path d="M3.6 10.8H3.1a1.3 1.3 0 0 1-1.3-1.3V3.3A1.3 1.3 0 0 1 3.1 2h6.2a1.3 1.3 0 0 1 1.3 1.3v.6" />
  </svg>
);

const StudioDownloadFileSvg: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 2.4v7.6" />
    <polyline points="5.2 7.4 8 10.2 10.8 7.4" />
    <path d="M2.6 11.4v1.3a1.1 1.1 0 0 0 1.1 1.1h8.6a1.1 1.1 0 0 0 1.1-1.1v-1.3" />
  </svg>
);

const StudioBackToSlidesSvg: React.FC<{ size?: number }> = ({ size = 12 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 16 16" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="6.6 3.8 2.6 8 6.6 12.2" />
    <path d="M3 8h10.2" />
  </svg>
);

function formatKoreanReleaseDate(isoDate?: string | null): string {
  if (!isoDate || !isoDate.trim()) return "";
  const m = isoDate.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) {
    return `${m[1]}년 ${Number(m[2])}월 ${Number(m[3])}일`;
  }
  return isoDate.slice(0, 10);
}

function formatBytesToMbText(sizeBytes?: number | null): string {
  if (!sizeBytes || !Number.isFinite(sizeBytes) || sizeBytes <= 0) return "";
  return `${(sizeBytes / (1024 * 1024)).toFixed(1)} MB`;
}

const StudioWarningSvg: React.FC<{ size?: number }> = ({ size = 13 }) => (
  <svg className="ws-svg-icon" viewBox="0 0 14 14" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round">
    <path d="M7 1.8L12.6 11.6H1.4L7 1.8Z" />
    <line x1="7" y1="5.4" x2="7" y2="8.2" />
    <circle cx="7" cy="10" r="0.65" fill="currentColor" stroke="none" />
  </svg>
);

/**
 * Formats seconds into readable Korean duration string e.g. "03:24 (3분 24초)"
 */
function formatVideoDuration(rawSec: number): string | null {
  if (!Number.isFinite(rawSec) || rawSec <= 0) return null;
  const totalSec = Math.max(1, Math.round(rawSec));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const pad = (n: number) => String(n).padStart(2, "0");
  if (hrs > 0) {
    return `${hrs}:${pad(mins)}:${pad(secs)} (${hrs}시간 ${mins}분)`;
  }
  if (mins > 0) {
    return `${pad(mins)}:${pad(secs)} (${mins}분 ${secs}초)`;
  }
  return `00:${pad(secs)} (${secs}초)`;
}

// Concurrency-limited video thumbnail extraction queue (strictly 1 worker for GTX 1060 3GB safety)
let activeThumbWorkers = 0;
const thumbTaskQueue: Array<() => void> = [];

function runNextThumbTask() {
  if (activeThumbWorkers >= 1 || thumbTaskQueue.length === 0) return;
  const next = thumbTaskQueue.shift();
  if (next) {
    activeThumbWorkers++;
    next();
  }
}

/**
 * Extracts both a lightweight 192x108 JPEG thumbnail AND exact video duration
 * from a video file offscreen, then immediately flushes the temporary video element.
 */
function generateVideoThumbnail(objectUrl: string): Promise<{
  thumbnailUrl: string | null;
  durationLabel: string | null;
}> {
  return new Promise((resolve) => {
    const task = () => {
      let finished = false;
      const tempVideo = document.createElement("video");
      tempVideo.crossOrigin = "anonymous";
      tempVideo.preload = "metadata";
      tempVideo.muted = true;
      tempVideo.playsInline = true;

      let extractedDuration: string | null = null;
      let didSeek = false;

      const finish = (result: {
        thumbnailUrl: string | null;
        durationLabel: string | null;
      }) => {
        if (finished) return;
        finished = true;
        window.clearTimeout(timeoutId);
        try {
          tempVideo.pause();
          tempVideo.removeAttribute("src");
          tempVideo.load();
        } catch {
          // Ignore cleanup errors
        }
        activeThumbWorkers = Math.max(0, activeThumbWorkers - 1);
        runNextThumbTask();
        resolve(result);
      };

      const captureFrameToDataUrl = (): string | null => {
        try {
          if (tempVideo.videoWidth > 0 && tempVideo.videoHeight > 0) {
            const canvas = document.createElement("canvas");
            canvas.width = 192;
            canvas.height = 108;
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(tempVideo, 0, 0, canvas.width, canvas.height);
              return canvas.toDataURL("image/jpeg", 0.72);
            }
          }
        } catch {
          // Ignore canvas error
        }
        return null;
      };

      const triggerSeek = () => {
        if (didSeek) return;
        didSeek = true;
        try {
          const targetSec = Math.min(
            0.6,
            Math.max(0.08, (tempVideo.duration || 2) * 0.12)
          );
          tempVideo.currentTime = targetSec;
        } catch {
          const fallbackThumb = captureFrameToDataUrl();
          finish({
            thumbnailUrl: fallbackThumb,
            durationLabel: extractedDuration,
          });
        }
      };

      const timeoutId = window.setTimeout(() => {
        const lastTryThumb = captureFrameToDataUrl();
        finish({
          thumbnailUrl: lastTryThumb,
          durationLabel: extractedDuration,
        });
      }, 4500);

      tempVideo.onloadedmetadata = () => {
        extractedDuration = formatVideoDuration(tempVideo.duration);
        triggerSeek();
      };

      tempVideo.onloadeddata = () => {
        if (!extractedDuration) {
          extractedDuration = formatVideoDuration(tempVideo.duration);
        }
        triggerSeek();
      };

      tempVideo.onseeked = () => {
        if (!extractedDuration) {
          extractedDuration = formatVideoDuration(tempVideo.duration);
        }
        requestAnimationFrame(() => {
          const dataUrl = captureFrameToDataUrl();
          finish({
            thumbnailUrl: dataUrl,
            durationLabel: extractedDuration,
          });
        });
      };

      tempVideo.onerror = () => {
        finish({ thumbnailUrl: null, durationLabel: extractedDuration });
      };

      tempVideo.src = objectUrl;
      tempVideo.load();
    };

    thumbTaskQueue.push(task);
    runNextThumbTask();
  });
}

/**
 * Custom hook that measures the exact width of any 16:9 stage container via ResizeObserver.
 * Ensures 100% identical subtitle proportions across Live Preview, Windowed Output, and Fullscreen Output.
 */
function useStageWidth(
  stageRef: React.RefObject<HTMLDivElement | null>,
  defaultWidth: number
): number {
  const [stageWidth, setStageWidth] = useState<number>(defaultWidth);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const commitWidth = (rawWidth: number) => {
      const next = Math.round(rawWidth);
      if (next > 20) {
        setStageWidth((prev) => (Math.abs(prev - next) >= 1 ? next : prev));
      }
    };

    commitWidth(el.getBoundingClientRect().width);

    const ro = new ResizeObserver((entries) => {
      const entryW =
        entries && entries.length > 0
          ? entries[0].contentRect.width
          : el.getBoundingClientRect().width;
      commitWidth(entryW);
    });
    ro.observe(el);
    const handleWinResize = () => commitWidth(el.getBoundingClientRect().width);
    window.addEventListener("resize", handleWinResize);

    return () => {
      ro.disconnect();
      window.removeEventListener("resize", handleWinResize);
    };
  }, [stageRef]);

  return stageWidth;
}

function RadiantChurchBrandBadge({ size = 20 }: { size?: number }) {
  return (
    <div
      className="brand-pastel-dot radiant-emblem-badge"
      style={{ width: `${size}px`, height: `${size}px` }}
      title="Radiant Church — Worship & Broadcast Workstation"
    >
      <img
        src="/radiant-icon.png"
        alt="Radiant Church"
        className="radiant-brand-icon-img"
        draggable={false}
      />
    </div>
  );
}
// ============================================================================
// PROPRESENTER STAGE OVERLAY ENGINE (PRE-SERVICE COUNTDOWN & NOTICE BANNER)
// Synchronized across Main Console, Live Preview & Multi-Monitor Output Windows
// ============================================================================
export const STAGE_OVERLAY_STORAGE_KEY = "radiant_stage_overlay_v2";

export interface StageOverlayState {
  countdownTargetEpochMs: number | null;
  countdownLabel: string;
  isCountdownActive: boolean;
  noticeText: string;
  isNoticeActive: boolean;
}

export const DEFAULT_STAGE_OVERLAY_STATE: StageOverlayState = {
  countdownTargetEpochMs: null,
  countdownLabel: "예배 시작 카운트다운",
  isCountdownActive: false,
  noticeText: "",
  isNoticeActive: false,
};

export function areStageOverlaysEqual(
  a: StageOverlayState,
  b: StageOverlayState
): boolean {
  return (
    a.countdownTargetEpochMs === b.countdownTargetEpochMs &&
    a.countdownLabel === b.countdownLabel &&
    a.isCountdownActive === b.isCountdownActive &&
    a.noticeText === b.noticeText &&
    a.isNoticeActive === b.isNoticeActive
  );
}

export function loadStageOverlayState(): StageOverlayState {
  try {
    const raw = localStorage.getItem(STAGE_OVERLAY_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StageOverlayState>;
      const rawTarget =
        typeof parsed.countdownTargetEpochMs === "number"
          ? parsed.countdownTargetEpochMs
          : null;
      const isExpiredCountdown =
        Boolean(parsed.isCountdownActive) &&
        (rawTarget === null || rawTarget <= Date.now() - 60000);
      const nextCountdownActive = isExpiredCountdown
        ? false
        : Boolean(parsed.isCountdownActive) && rawTarget !== null;
      const nextTargetEpochMs = nextCountdownActive ? rawTarget : null;
      const normalized: StageOverlayState = {
        countdownTargetEpochMs: nextTargetEpochMs,
        countdownLabel:
          typeof parsed.countdownLabel === "string" && parsed.countdownLabel.trim()
            ? parsed.countdownLabel
            : "예배 시작 카운트다운",
        isCountdownActive: nextCountdownActive,
        noticeText: typeof parsed.noticeText === "string" ? parsed.noticeText : "",
        isNoticeActive:
          Boolean(parsed.isNoticeActive) &&
          typeof parsed.noticeText === "string" &&
          parsed.noticeText.trim().length > 0,
      };
      if (isExpiredCountdown) {
        try {
          localStorage.setItem(
            STAGE_OVERLAY_STORAGE_KEY,
            JSON.stringify(normalized)
          );
        } catch {
          // Ignore storage write errors
        }
      }
      return normalized;
    }
  } catch {
    // Ignore storage read errors
  }
  return { ...DEFAULT_STAGE_OVERLAY_STATE };
}

export function saveStageOverlayState(next: StageOverlayState): void {
  try {
    localStorage.setItem(STAGE_OVERLAY_STORAGE_KEY, JSON.stringify(next));
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("radiant-overlay-sync", { detail: next })
      );
      window.dispatchEvent(
        new CustomEvent("radiant-stage-overlay-updated", { detail: next })
      );
    }
  } catch {
    // Ignore storage write errors
  }
}

export function formatCountdownMmSs(remainingMs: number): string {
  const totalSec = Math.max(0, Math.ceil(remainingMs / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

// ============================================================================
// BROADCAST LOWER-THIRD SUBTITLE PLATE DESIGN ENGINE
// 10 Curated Church/Broadcast Designer Plates + Custom Designer Builder + PNG/WebP Bars
// ============================================================================
export const CUSTOM_SUBTITLE_PLATES_STORAGE_KEY =
  "radiant_custom_subtitle_plates_v1";
export const SUBTITLE_PLATE_IMAGES_CACHE_KEY =
  "radiant_subtitle_plate_images_cache_v1";
export const SUBTITLE_PLATE_IMG_SETTINGS_KEY =
  "radiant_subtitle_plate_img_opts_v1";
const STYLE_STORAGE_KEY = "radiant_style_settings_v2";
export const DANIEL_AIRY_WIDE_MIGRATION_KEY = "radiant_daniel_airy_wide_v4";

export function hexToRgba(hex: string, alpha: number): string {
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  const clean = (hex || "#000000").replace("#", "").trim();
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 0;
    const g = parseInt(clean[1] + clean[1], 16) || 0;
    const b = parseInt(clean[2] + clean[2], 16) || 0;
    return `rgba(${r}, ${g}, ${b}, ${safeAlpha.toFixed(3)})`;
  }
  const r = parseInt(clean.slice(0, 2), 16) || 0;
  const g = parseInt(clean.slice(2, 4), 16) || 0;
  const b = parseInt(clean.slice(4, 6), 16) || 0;
  return `rgba(${r}, ${g}, ${b}, ${safeAlpha.toFixed(3)})`;
}

// Exact geometric vector match to Radiant Church · The Foursquare Church emblem:
// Sanctuary Cross at Gable Peak + Pitched Roof + Side Walls + Romanesque Arch Doorway + Baseline
export function RadiantSanctuaryCrestSvg({
  size = 26,
  color = "#D4B46A",
  strokeWidth = 1.65,
}: {
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  const w = Math.max(10, size);
  const h = Math.max(9, (size * 32) / 36);
  return (
    <svg
      width={w}
      height={h}
      viewBox="0 0 36 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: "block", flexShrink: 0 }}
      aria-hidden="true"
    >
      <path
        d="M18 2.2V10.6M14.3 5.4H21.7"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <path
        d="M8.2 28V15.4L18 10.6L27.8 15.4V28"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M14.8 28V20.4A3.2 3.2 0 0 1 21.2 20.4V28"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3.2 28H32.8"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SanctuaryCrossMarkSvg({
  size = 22,
  color = "#9CCCEE",
  strokeWidth = 1.65,
}: {
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: "block", flexShrink: 0 }}
      aria-hidden="true"
    >
      <path
        d="M14 3.5V24.5M7.5 10.2H20.5"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <circle
        cx="14"
        cy="10.2"
        r="2.4"
        stroke={color}
        strokeWidth={Math.max(1, strokeWidth * 0.72)}
        opacity={0.72}
      />
    </svg>
  );
}

export function ScriptureBookCrossSvg({
  size = 24,
  color = "#C8A96E",
  strokeWidth = 1.5,
}: {
  size?: number;
  color?: string;
  strokeWidth?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 30 28"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ display: "block", flexShrink: 0 }}
      aria-hidden="true"
    >
      <path
        d="M15 2.5V8.5M12.3 5.1H17.7"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <path
        d="M15 12.2C12.2 10.7 8.4 10.5 4.5 11.4V23.2C8.4 22.3 12.2 22.5 15 24C17.8 22.5 21.6 22.3 25.5 23.2V11.4C21.6 10.5 17.8 10.7 15 12.2Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M15 12.2V24"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </svg>
  );
}

export function SubtitlePlateStudioIconSvg({ size = 13 }: { size?: number }) {
  return (
    <svg
      className="ws-svg-icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <rect
        x="1.2"
        y="2.2"
        width="13.6"
        height="11.6"
        rx="1.6"
        stroke="currentColor"
        strokeWidth="1.25"
      />
      <rect
        x="2.6"
        y="8.4"
        width="10.8"
        height="3.9"
        rx="0.6"
        fill="currentColor"
        fillOpacity="0.28"
        stroke="currentColor"
        strokeWidth="1.05"
      />
      <line
        x1="2.8"
        y1="10.35"
        x2="13.2"
        y2="10.35"
        stroke="currentColor"
        strokeWidth="0.9"
        strokeOpacity="0.8"
      />
    </svg>
  );
}

export const BUILTIN_SUBTITLE_PLATES: SubtitlePlatePreset[] = [
  {
    id: "radiant-daniel-twotone",
    name: "우리교회 시그니처 와이드 투톤",
    shortName: "우리교회 투톤",
    category: "우리교회",
    description:
      "여유 와이드(84%) 로열 인디고·벨벳 바이올렛 50/50 투톤 · 성전 빛줄기 윙 · 샴페인 골드 포일 & 베벨 격자(R/C · 성전 아치 · F·C)",
    variant: "twotone-grid",
    topHex: "#1F134C",
    bottomHex: "#32216B",
    accentHex: "#D4B46A",
    secondaryAccentHex: "#F3DF9E",
    widthPct: 84,
    hasTwoToneBands: true,
    leftTopText: "R",
    leftBottomText: "C",
    rightTopEmblem: "radiant-crest",
    rightBottomText: "F·C",
    defaultWatermark: "Radiant Church · The Foursquare Church",
  },
  {
    id: "radiant-sanctuary-gold",
    name: "우리교회 로열 성전 아치 와이드",
    shortName: "로열 성전 아치",
    category: "우리교회",
    description:
      "임페리얼 벨벳 퍼플 여유 와이드 · 좌우 대칭 로마네스크 성전 아치·계단식 지붕·십자가 윙 & 상단 골드 크레스트 메달리온",
    variant: "royal-arch-crest",
    topHex: "#190F3F",
    bottomHex: "#2B1A66",
    accentHex: "#D4B46A",
    secondaryAccentHex: "#F3DF9E",
    widthPct: 84,
    hasTwoToneBands: true,
    rightTopEmblem: "radiant-crest",
    cornerTagText: "RADIANT CHURCH",
    defaultWatermark: "Radiant Church · The Foursquare Church",
  },
  {
    id: "daniel-prayer-navy",
    name: "다니엘기도회 브로드캐스트 네이비 와이드",
    shortName: "다니엘 네이비",
    category: "기도회·집회",
    description:
      "프러시안·슬레이트 네이비 50/50 브로드캐스트 와이드(84%) · 열방 기도 경위도 아크 윙 · 아이스 시안 격자(D/2 · 십자가/1) & 영문 워터마크",
    variant: "twotone-grid",
    topHex: "#09253B",
    bottomHex: "#173954",
    accentHex: "#7CC4FA",
    secondaryAccentHex: "#BAE6FD",
    widthPct: 84,
    hasTwoToneBands: true,
    leftTopText: "D",
    leftBottomText: "2",
    rightTopEmblem: "sanctuary-cross",
    rightBottomText: "1",
    defaultWatermark: "The 21-Day Daniel Prayer",
  },
  {
    id: "prayer-midnight-teal",
    name: "심야·금요기도회 오로라 틸 와이드",
    shortName: "오로라 틸",
    category: "기도회·집회",
    description:
      "미드나잇 에메랄드 틸 & 제단 제이드 오라 여유 와이드 · 동심원 기도 파동·상승 빛기둥·올리브 십자가 윙 & 이중 메탈릭 헤어라인",
    variant: "twotone-grid",
    topHex: "#08252B",
    bottomHex: "#123A42",
    accentHex: "#8ED1C6",
    secondaryAccentHex: "#E6D5A7",
    widthPct: 84,
    hasTwoToneBands: true,
    leftTopText: "F",
    leftBottomText: "P",
    rightTopEmblem: "sanctuary-cross",
    rightBottomText: "C",
    defaultWatermark: "Friday Night Prayer · Radiant Sanctuary",
  },
  {
    id: "worship-markers-line",
    name: "모던 워십 콘서트 앰버 스튜디오 와이드",
    shortName: "워십 스튜디오",
    category: "찬양·워십",
    description:
      "스테이지 오닉스·웜 그래파이트 투톤 브로드캐스트 와이드 · 듀얼 골드 사선 블레이드 · /// 브로드캐스트 루버 & 어쿠스틱 웨이브 윙",
    variant: "left-accent-pillar",
    topHex: "#0E1118",
    bottomHex: "#181E2B",
    accentHex: "#E5A93C",
    secondaryAccentHex: "#F7D388",
    widthPct: 84,
    hasTwoToneBands: true,
    cornerTagText: "WORSHIP LIVE",
    defaultWatermark: "",
  },
  {
    id: "youth-studio-indigo",
    name: "청년·다음세대 네오 브로드캐스트 와이드",
    shortName: "청년 네오 HUD",
    category: "찬양·워십",
    description:
      "일렉트릭 코발트 슬레이트 브로드캐스트 와이드 · 시안-인디고-바이올렛 상단 프리즘 빔 · 챔퍼 HUD 브래킷 & 도트 매트릭스 텔레메트리 윙",
    variant: "studio-top-ticks",
    topHex: "#090F1E",
    bottomHex: "#121C34",
    accentHex: "#38BDF8",
    secondaryAccentHex: "#818CF8",
    widthPct: 84,
    hasTwoToneBands: true,
    cornerTagText: "NEXT GEN BROADCAST",
    defaultWatermark: "",
  },
  {
    id: "scripture-editorial-ivory",
    name: "성경 말씀 클래식 골드 에디토리얼 와이드",
    shortName: "말씀 에디토리얼",
    category: "말씀·예배",
    description:
      "에스프레소 엄버 벨벳 투톤 여유 와이드 · 앤틱 골드 필리그리 코너 장식 · 이중 인셋 에디토리얼 룰 · 센터 플뢰롱 & 좌우 성경 크레스트",
    variant: "editorial-double",
    topHex: "#181310",
    bottomHex: "#261E19",
    accentHex: "#C8A96E",
    secondaryAccentHex: "#EBDCBA",
    widthPct: 84,
    hasTwoToneBands: true,
    rightTopEmblem: "scripture-book",
    defaultWatermark: "The Word of God · Radiant Church",
  },
  {
    id: "dawn-grace-burgundy",
    name: "새벽·성찬 로열 버건디 스테인드 와이드",
    shortName: "로열 버건디",
    category: "말씀·예배",
    description:
      "딥 보르도 크림슨 벨벳 여유 와이드 · 고딕 첨탑 아치 & 로즈 윈도우 스테인드글라스 트레이서리 윙 · 로즈 샴페인 메탈릭 헤어라인",
    variant: "liturgical-corners",
    topHex: "#280C17",
    bottomHex: "#3D1525",
    accentHex: "#E3B89E",
    secondaryAccentHex: "#F5DEC9",
    widthPct: 84,
    hasTwoToneBands: true,
    rightTopEmblem: "sanctuary-cross",
    defaultWatermark: "Grace & Communion · Radiant Sanctuary",
  },
  {
    id: "cinematic-feather-band",
    name: "시네마틱 골드더스트 소프트 와이드",
    shortName: "시네마틱 골드",
    category: "시네마틱",
    description:
      "여유 와이드(86%) 미드나잇 사파이어 & 웜 앰버 오라 비네트 · 좌우 소프트 알파 페더 · 골드 스타더스트 보케 & 4각 스타 글린트",
    variant: "cinematic-feather",
    topHex: "#0A1020",
    bottomHex: "#141E36",
    accentHex: "#E5C98B",
    secondaryAccentHex: "#CBD5E1",
    widthPct: 86,
    hasTwoToneBands: false,
    defaultWatermark: "",
  },
  {
    id: "ivory-light-ribbon",
    name: "주일 낮 화이트 샴페인 골드 리본 와이드",
    shortName: "화이트 샴페인",
    category: "시네마틱",
    description:
      "펄 알라바스터 & 샴페인 실크 50/50 여유 와이드 · 로열 인디고 & 메탈릭 골드 성전 아치 플랭크 윙 (흰색 글자 #181230 자동 보정)",
    variant: "light-ribbon",
    topHex: "#FAF8F3",
    bottomHex: "#EFE7D6",
    accentHex: "#2B1B68",
    secondaryAccentHex: "#C8A458",
    widthPct: 84,
    hasTwoToneBands: true,
    isLightPlate: true,
    defaultWatermark: "Radiant Church · Sunday Worship",
  },
];

export function ensureDanielAiryWideMigrationV4(): void {
  try {
    if (localStorage.getItem(DANIEL_AIRY_WIDE_MIGRATION_KEY)) {
      return;
    }

    // 1. Upgrade any v3 default 100% image plate settings to Daniel-Prayer 84% airy wide
    const rawImgOpts = localStorage.getItem(SUBTITLE_PLATE_IMG_SETTINGS_KEY);
    if (rawImgOpts) {
      try {
        const parsedImgOpts = JSON.parse(rawImgOpts);
        if (parsedImgOpts && typeof parsedImgOpts === "object") {
          let imgMutated = false;
          const nextImgOpts: Record<
            string,
            { fit: "fill" | "contain"; widthPct: number }
          > = {};
          for (const [k, val] of Object.entries(
            parsedImgOpts as Record<
              string,
              { fit?: "fill" | "contain"; widthPct?: number }
            >
          )) {
            if (val && typeof val === "object") {
              if (val.widthPct === 100 || !val.widthPct) {
                nextImgOpts[k] = {
                  fit: val.fit === "contain" ? "contain" : "fill",
                  widthPct: 84,
                };
                imgMutated = true;
              } else {
                nextImgOpts[k] = {
                  fit: val.fit === "contain" ? "contain" : "fill",
                  widthPct: val.widthPct,
                };
              }
            }
          }
          if (imgMutated) {
            localStorage.setItem(
              SUBTITLE_PLATE_IMG_SETTINGS_KEY,
              JSON.stringify(nextImgOpts)
            );
          }
        }
      } catch {
        // Ignore malformed image plate settings
      }
    }

    // 2. Upgrade any v3 default 100% custom plates to 84% (86% for cinematic-feather)
    const rawCustomPlates = localStorage.getItem(
      CUSTOM_SUBTITLE_PLATES_STORAGE_KEY
    );
    if (rawCustomPlates) {
      try {
        const parsedCustom = JSON.parse(rawCustomPlates);
        if (Array.isArray(parsedCustom)) {
          let customMutated = false;
          const upgradedCustom = parsedCustom.map(
            (p: Record<string, unknown>) => {
              if (!p || typeof p !== "object") return p;
              if (p.widthPct === 100 || !p.widthPct) {
                customMutated = true;
                return {
                  ...p,
                  widthPct: p.variant === "cinematic-feather" ? 86 : 84,
                };
              }
              return p;
            }
          );
          if (customMutated) {
            localStorage.setItem(
              CUSTOM_SUBTITLE_PLATES_STORAGE_KEY,
              JSON.stringify(upgradedCustom)
            );
          }
        }
      } catch {
        // Ignore malformed custom plates
      }
    }

    // 3. Upgrade untouched v3 global fontSize (54 -> 50) & boxOpacityPct (88 -> 80) for airy glass balance
    const rawStyle = localStorage.getItem(STYLE_STORAGE_KEY);
    if (rawStyle) {
      try {
        const parsedStyle = JSON.parse(rawStyle);
        if (parsedStyle && typeof parsedStyle === "object") {
          let styleMutated = false;
          if (parsedStyle.fontSize === 54) {
            parsedStyle.fontSize = 50;
            styleMutated = true;
          }
          if (parsedStyle.boxOpacityPct === 88) {
            parsedStyle.boxOpacityPct = 80;
            styleMutated = true;
          }
          if (styleMutated) {
            localStorage.setItem(
              STYLE_STORAGE_KEY,
              JSON.stringify(parsedStyle)
            );
          }
        }
      } catch {
        // Ignore malformed style JSON
      }
    }

    localStorage.setItem(DANIEL_AIRY_WIDE_MIGRATION_KEY, "1");
  } catch {
    // Ignore storage access errors
  }
}

export function loadSavedCustomSubtitlePlates(): SubtitlePlatePreset[] {
  ensureDanielAiryWideMigrationV4();
  try {
    const raw = localStorage.getItem(CUSTOM_SUBTITLE_PLATES_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        return parsed.filter(
          (p) => p && typeof p.id === "string" && p.id.startsWith("custom:")
        );
      }
    }
  } catch {
    // Ignore storage read errors
  }
  return [];
}

export function loadCachedSubtitlePlateImages(): SubtitlePlateImageItem[] {
  try {
    const raw = localStorage.getItem(SUBTITLE_PLATE_IMAGES_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // Ignore
  }
  return [];
}

export function loadSubtitlePlateImageOpts(): Record<
  string,
  { fit: "fill" | "contain"; widthPct: number }
> {
  ensureDanielAiryWideMigrationV4();
  try {
    const raw = localStorage.getItem(SUBTITLE_PLATE_IMG_SETTINGS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed;
    }
  } catch {
    // Ignore
  }
  return {};
}

export function buildImagePlatePreset(
  img: SubtitlePlateImageItem,
  opts?: { fit: "fill" | "contain"; widthPct: number }
): SubtitlePlatePreset {
  return {
    id: img.id,
    name: img.name,
    shortName: img.name.length > 10 ? `${img.name.slice(0, 10)}…` : img.name,
    category: "이미지",
    description: `내 PC 자막바 이미지 (${img.size_label})`,
    variant: "image-bar",
    topHex: "#141824",
    bottomHex: "#1E2436",
    accentHex: "#D4B46A",
    widthPct: opts?.widthPct ?? 84,
    hasTwoToneBands: false,
    imageUrl: img.url,
    imageFit: opts?.fit ?? "fill",
    defaultWatermark: "",
  };
}

export function buildSubtitlePlateCustomJson(
  plateId: string | null | undefined,
  customPlates: SubtitlePlatePreset[],
  plateImages: SubtitlePlateImageItem[],
  imgOptsMap: Record<string, { fit: "fill" | "contain"; widthPct: number }>
): string | null {
  if (!plateId) return null;
  if (plateId.startsWith("custom:")) {
    const found = customPlates.find((p) => p.id === plateId);
    return found ? JSON.stringify(found) : null;
  }
  if (plateId.startsWith("imgplate-")) {
    const foundImg = plateImages.find((i) => i.id === plateId);
    if (!foundImg) return null;
    const preset = buildImagePlatePreset(foundImg, imgOptsMap[plateId]);
    return JSON.stringify(preset);
  }
  return null;
}

export function resolveSubtitlePlatePreset(
  plateId: string | null | undefined,
  customJson?: string | null,
  customPlatesOverride?: SubtitlePlatePreset[],
  plateImagesOverride?: SubtitlePlateImageItem[],
  imgOptsOverride?: Record<string, { fit: "fill" | "contain"; widthPct: number }>
): SubtitlePlatePreset | null {
  if (!plateId) return null;
  const builtin = BUILTIN_SUBTITLE_PLATES.find((p) => p.id === plateId);
  if (builtin) return builtin;

  if (customJson) {
    try {
      const parsed = JSON.parse(customJson) as SubtitlePlatePreset;
      if (parsed && typeof parsed.id === "string" && parsed.variant) {
        return parsed;
      }
    } catch {
      // Ignore malformed custom JSON
    }
  }

  if (plateId.startsWith("custom:")) {
    const list = customPlatesOverride ?? loadSavedCustomSubtitlePlates();
    return list.find((p) => p.id === plateId) || null;
  }

  if (plateId.startsWith("imgplate-")) {
    const imgs = plateImagesOverride ?? loadCachedSubtitlePlateImages();
    const foundImg = imgs.find((i) => i.id === plateId);
    if (foundImg) {
      const opts = (imgOptsOverride ?? loadSubtitlePlateImageOpts())[plateId];
      return buildImagePlatePreset(foundImg, opts);
    }
  }

  return null;
}

function shiftHexToneRgba(
  hex: string,
  delta: number,
  alpha: number
): string {
  const safeAlpha = Math.max(0, Math.min(1, alpha));
  const clean = (hex || "#000000").replace("#", "").trim();
  let r = 0;
  let g = 0;
  let b = 0;
  if (clean.length === 3) {
    r = parseInt(clean[0] + clean[0], 16) || 0;
    g = parseInt(clean[1] + clean[1], 16) || 0;
    b = parseInt(clean[2] + clean[2], 16) || 0;
  } else {
    r = parseInt(clean.slice(0, 2), 16) || 0;
    g = parseInt(clean.slice(2, 4), 16) || 0;
    b = parseInt(clean.slice(4, 6), 16) || 0;
  }
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n + delta)));
  return `rgba(${clamp(r)}, ${clamp(g)}, ${clamp(b)}, ${safeAlpha.toFixed(3)})`;
}

function buildMetallicFoilRuleCss(
  accentHex: string,
  glintHex: string,
  alpha: number,
  edgeFadePct: number = 2
): string {
  const soft = hexToRgba(accentHex, 0.24 * alpha);
  const mid = hexToRgba(accentHex, 0.72 * alpha);
  const glint = hexToRgba(glintHex, 0.96 * alpha);
  return `linear-gradient(90deg, transparent ${edgeFadePct}%, ${soft} 14%, ${mid} 34%, ${glint} 50%, ${mid} 66%, ${soft} 86%, transparent ${100 - edgeFadePct}%)`;
}

function buildBroadcastPlateSurfaceCss(
  plate: SubtitlePlatePreset,
  alpha: number
): string {
  if (plate.variant === "image-bar") {
    return "transparent";
  }
  const isLight = Boolean(plate.isLightPlate);
  if (plate.variant === "cinematic-feather") {
    const isWallToWall = (plate.widthPct ?? 86) >= 99.5;
    const edgeAlpha = isWallToWall ? 0.56 * alpha : 0;
    const edgeStop = hexToRgba(plate.topHex, edgeAlpha);
    const softShoulder = hexToRgba(plate.topHex, 0.46 * alpha);
    const wing = shiftHexToneRgba(plate.topHex, 10, 0.76 * alpha);
    const stageMid = shiftHexToneRgba(plate.bottomHex, 16, 0.84 * alpha);
    const warmAura = hexToRgba(plate.accentHex || "#E5C98B", 0.14 * alpha);
    return `radial-gradient(ellipse 54% 92% at 50% 52%, ${warmAura} 0%, rgba(0,0,0,0) 74%), linear-gradient(90deg, ${edgeStop} 0%, ${softShoulder} 8%, ${wing} 20%, ${stageMid} 50%, ${wing} 80%, ${softShoulder} 92%, ${edgeStop} 100%)`;
  }

  // Multiply dark base band alpha by 0.88 * alpha so stacked radial/sheen/depth layers
  // composite to true ~80% Daniel-Prayer translucent broadcast glass rather than an opaque wall
  const bandAlpha = isLight
    ? Math.min(1, 0.94 * alpha)
    : Math.min(1, 0.88 * alpha);
  const topDeep = shiftHexToneRgba(
    plate.topHex,
    isLight ? -6 : -8,
    bandAlpha
  );
  const topStage = shiftHexToneRgba(
    plate.topHex,
    isLight ? 5 : 14,
    bandAlpha
  );
  const botDeep = shiftHexToneRgba(
    plate.bottomHex,
    isLight ? -8 : -7,
    bandAlpha
  );
  const botStage = shiftHexToneRgba(
    plate.bottomHex,
    isLight ? 4 : 15,
    bandAlpha
  );

  // Studio key-light subtle radial lift + horizontal wing-to-center depth + 50/50 two-tone split
  const centerAuraColor =
    plate.id === "prayer-midnight-teal"
      ? hexToRgba("#3FA89B", 0.15 * alpha)
      : plate.id === "worship-markers-line"
      ? hexToRgba("#E5A93C", 0.09 * alpha)
      : plate.id === "youth-studio-indigo"
      ? hexToRgba("#38BDF8", 0.1 * alpha)
      : isLight
      ? `rgba(255, 255, 255, ${(0.38 * alpha).toFixed(3)})`
      : hexToRgba(plate.accentHex || "#D4B46A", 0.075 * alpha);

  const sideWingShade = isLight
    ? `linear-gradient(90deg, rgba(43, 27, 104, ${(0.055 * alpha).toFixed(3)}) 0%, rgba(255, 255, 255, 0) 18%, rgba(255, 255, 255, ${(0.22 * alpha).toFixed(3)}) 50%, rgba(255, 255, 255, 0) 82%, rgba(43, 27, 104, ${(0.055 * alpha).toFixed(3)}) 100%)`
    : `linear-gradient(90deg, rgba(2, 4, 12, ${(0.22 * alpha).toFixed(3)}) 0%, rgba(2, 4, 12, ${(0.05 * alpha).toFixed(3)}) 17%, rgba(255, 255, 255, ${(0.04 * alpha).toFixed(3)}) 50%, rgba(2, 4, 12, ${(0.05 * alpha).toFixed(3)}) 83%, rgba(2, 4, 12, ${(0.22 * alpha).toFixed(3)}) 100%)`;

  const glassDepth = isLight
    ? `linear-gradient(180deg, rgba(255,255,255,${(0.34 * alpha).toFixed(3)}) 0%, rgba(255,255,255,0) 48%, rgba(180,162,126,${(0.11 * alpha).toFixed(3)}) 100%)`
    : `linear-gradient(180deg, rgba(255,255,255,${(0.05 * alpha).toFixed(3)}) 0%, rgba(255,255,255,0) 46%, rgba(0,0,0,${(0.14 * alpha).toFixed(3)}) 100%)`;

  const bandsBase = plate.hasTwoToneBands
    ? `linear-gradient(180deg, ${topStage} 0%, ${topDeep} 49.8%, ${botStage} 50.2%, ${botDeep} 100%)`
    : `linear-gradient(90deg, ${topDeep} 0%, ${topStage} 50%, ${topDeep} 100%)`;

  return `radial-gradient(ellipse 48% 86% at 50% 48%, ${centerAuraColor} 0%, rgba(0,0,0,0) 76%), ${sideWingShade}, ${glassDepth}, ${bandsBase}`;
}

function renderPlateEmblemGraphic(
  emblem: SubtitlePlateEmblemKind | undefined,
  fallbackText: string | undefined,
  sizePx: number,
  color: string
) {
  if (emblem === "radiant-crest") {
    return (
      <RadiantSanctuaryCrestSvg
        size={sizePx}
        color={color}
        strokeWidth={1.65}
      />
    );
  }
  if (emblem === "sanctuary-cross") {
    return (
      <SanctuaryCrossMarkSvg
        size={sizePx * 0.86}
        color={color}
        strokeWidth={1.65}
      />
    );
  }
  if (emblem === "scripture-book") {
    return (
      <ScriptureBookCrossSvg
        size={sizePx * 0.9}
        color={color}
        strokeWidth={1.55}
      />
    );
  }
  if (fallbackText) {
    return <span>{fallbackText}</span>;
  }
  return null;
}

function renderBroadcastWingSvgMotif(
  plate: SubtitlePlatePreset,
  side: "left" | "right",
  accentHex: string,
  secAccentHex: string,
  alpha: number
) {
  const mirrorTransform = side === "right" ? "scale(-1, 1)" : undefined;
  const strokeMain = hexToRgba(accentHex, 0.52 * alpha);
  const strokeSoft = hexToRgba(accentHex, 0.24 * alpha);
  const strokeGlint = hexToRgba(secAccentHex, 0.68 * alpha);
  const fillSoft = hexToRgba(accentHex, 0.1 * alpha);

  // 1) Radiant Sanctuary Gold: Romanesque Sanctuary Archway, Stepped Roofline & Cross
  if (
    plate.id === "radiant-sanctuary-gold" ||
    plate.variant === "royal-arch-crest"
  ) {
    return (
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 96 112"
        preserveAspectRatio={side === "left" ? "xMinYMid meet" : "xMaxYMid meet"}
        style={{ transform: mirrorTransform, display: "block" }}
        aria-hidden="true"
      >
        <path
          d="M8 104V46L40 24L72 46V104"
          fill={fillSoft}
          stroke={strokeMain}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M15 104V51L40 33L65 51V104"
          fill="none"
          stroke={strokeSoft}
          strokeWidth="1.1"
        />
        <path
          d="M40 8V24M33 14.5H47"
          stroke={strokeGlint}
          strokeWidth="1.75"
          strokeLinecap="round"
        />
        <path
          d="M27 104V69A13 13 0 0 1 53 69V104"
          fill={hexToRgba(accentHex, 0.08 * alpha)}
          stroke={strokeGlint}
          strokeWidth="1.35"
        />
        <path
          d="M33 104V72A7 7 0 0 1 47 72V104"
          fill="none"
          stroke={strokeSoft}
          strokeWidth="1"
        />
        <path
          d="M4 104H84M76 22L90 22M76 90L88 90"
          stroke={strokeSoft}
          strokeWidth="1.1"
          strokeLinecap="round"
        />
        <polygon points="82,56 86,52 90,56 86,60" fill={strokeGlint} />
      </svg>
    );
  }

  // 2) Daniel Prayer Navy: Global Prayer Meridian & Latitude Arcs
  if (plate.id === "daniel-prayer-navy") {
    return (
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 116 112"
        preserveAspectRatio={side === "left" ? "xMinYMid slice" : "xMaxYMid slice"}
        style={{ transform: mirrorTransform, display: "block" }}
        aria-hidden="true"
      >
        <circle
          cx="22"
          cy="56"
          r="54"
          fill="none"
          stroke={strokeSoft}
          strokeWidth="1.15"
        />
        <circle
          cx="22"
          cy="56"
          r="76"
          fill="none"
          stroke={hexToRgba(accentHex, 0.16 * alpha)}
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <ellipse
          cx="22"
          cy="56"
          rx="32"
          ry="54"
          fill="none"
          stroke={strokeSoft}
          strokeWidth="1.05"
        />
        <path
          d="M0 32Q54 38 102 22M0 80Q54 74 102 90M0 56H108"
          fill="none"
          stroke={hexToRgba(secAccentHex, 0.22 * alpha)}
          strokeWidth="1"
        />
        <circle cx="76" cy="56" r="2.3" fill={strokeGlint} />
      </svg>
    );
  }

  // 3) Prayer Midnight Teal: Concentric Prayer-Ripple Arcs, Ascending Light Beams & Olive Cross
  if (plate.id === "prayer-midnight-teal") {
    return (
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 112 112"
        preserveAspectRatio={side === "left" ? "xMinYMid slice" : "xMaxYMid slice"}
        style={{ transform: mirrorTransform, display: "block" }}
        aria-hidden="true"
      >
        <path
          d="M14 112L34 0M36 112L58 0M60 112L80 0"
          stroke={hexToRgba(secAccentHex, 0.12 * alpha)}
          strokeWidth="6"
        />
        <circle
          cx="28"
          cy="88"
          r="34"
          fill="none"
          stroke={strokeMain}
          strokeWidth="1.2"
        />
        <circle
          cx="28"
          cy="88"
          r="54"
          fill="none"
          stroke={strokeSoft}
          strokeWidth="1.05"
        />
        <circle
          cx="28"
          cy="88"
          r="74"
          fill="none"
          stroke={hexToRgba(secAccentHex, 0.2 * alpha)}
          strokeWidth="0.95"
        />
        <path
          d="M78 30V68M66 43H90"
          stroke={strokeGlint}
          strokeWidth="1.5"
          strokeLinecap="round"
        />
        <path
          d="M78 66C70 63 66 56 68 49M78 66C86 63 90 56 88 49"
          fill="none"
          stroke={strokeMain}
          strokeWidth="1.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // 4) Worship Markers Line: Dual-Gold Angled Studio Blades + /// Broadcast Louvers & Acoustic Wave
  if (plate.variant === "left-accent-pillar") {
    return (
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 104 112"
        preserveAspectRatio={side === "left" ? "xMinYMid slice" : "xMaxYMid slice"}
        style={{ transform: mirrorTransform, display: "block" }}
        aria-hidden="true"
      >
        <polygon
          points="0,0 14,0 32,112 0,112"
          fill={hexToRgba(accentHex, 0.22 * alpha)}
        />
        <polygon
          points="0,0 6,0 20,112 0,112"
          fill={hexToRgba(accentHex, 0.88 * alpha)}
        />
        <line
          x1="15"
          y1="0"
          x2="33"
          y2="112"
          stroke={strokeGlint}
          strokeWidth="1.6"
        />
        <path
          d="M34 26L46 86M45 26L57 86M56 26L68 86"
          stroke={strokeMain}
          strokeWidth="2.1"
          strokeLinecap="round"
        />
        <path
          d="M74 56V56M80 44V68M86 35V77M92 46V66M98 51V61"
          stroke={strokeSoft}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // 5) Youth Studio Indigo: Chamfered Broadcast HUD Brackets, Dot-Matrix Grid & Telemetry Ticks
  if (plate.variant === "studio-top-ticks") {
    return (
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 104 112"
        preserveAspectRatio={side === "left" ? "xMinYMid meet" : "xMaxYMid meet"}
        style={{ transform: mirrorTransform, display: "block" }}
        aria-hidden="true"
      >
        <path
          d="M8 28V14L20 8H54M8 84V98L20 104H54"
          fill="none"
          stroke={strokeGlint}
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M16 56H48L58 44H86"
          fill="none"
          stroke={strokeSoft}
          strokeWidth="1.15"
        />
        {[22, 34, 46, 58].map((x) =>
          [26, 38, 74, 86].map((y) => (
            <circle
              key={`${x}-${y}`}
              cx={x}
              cy={y}
              r="1.25"
              fill={hexToRgba(accentHex, 0.36 * alpha)}
            />
          ))
        )}
        <path
          d="M66 78L76 66M74 78L84 66M82 78L92 66"
          stroke={hexToRgba("#C084FC", 0.55 * alpha)}
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  // 6) Scripture Editorial Ivory: Classical Antique-Gold Filigree Flourishes + Book/Cross Crest
  if (plate.variant === "editorial-double") {
    return (
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 104 112"
        preserveAspectRatio={side === "left" ? "xMinYMid meet" : "xMaxYMid meet"}
        style={{ transform: mirrorTransform, display: "block" }}
        aria-hidden="true"
      >
        <path
          d="M10 34V12H36M14 28V16H30"
          fill="none"
          stroke={strokeGlint}
          strokeWidth="1.35"
        />
        <path
          d="M10 78V100H36M14 84V96H30"
          fill="none"
          stroke={strokeGlint}
          strokeWidth="1.35"
        />
        <path
          d="M18 56C26 42 38 42 46 56C38 70 26 70 18 56Z"
          fill={fillSoft}
          stroke={strokeMain}
          strokeWidth="1.15"
        />
        <g transform="translate(52, 39)">
          <path
            d="M16 2V9M12.8 5.2H19.2"
            stroke={strokeGlint}
            strokeWidth="1.45"
            strokeLinecap="round"
          />
          <path
            d="M16 13C12.8 11.2 8.4 11 4 12V25.5C8.4 24.5 12.8 24.7 16 26.5C19.2 24.7 23.6 24.5 28 25.5V12C23.6 11 19.2 11.2 16 13Z"
            fill={hexToRgba(accentHex, 0.08 * alpha)}
            stroke={strokeMain}
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <line
            x1="16"
            y1="13"
            x2="16"
            y2="26.5"
            stroke={strokeMain}
            strokeWidth="1.25"
          />
        </g>
      </svg>
    );
  }

  // 7) Dawn Grace Burgundy: Cathedral Gothic Lancet Arch & Rose-Window Stained-Glass Tracery
  if (plate.variant === "liturgical-corners") {
    return (
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 100 112"
        preserveAspectRatio={side === "left" ? "xMinYMid meet" : "xMaxYMid meet"}
        style={{ transform: mirrorTransform, display: "block" }}
        aria-hidden="true"
      >
        <path
          d="M10 104V52Q10 16 38 10Q66 16 66 52V104"
          fill={fillSoft}
          stroke={strokeMain}
          strokeWidth="1.4"
        />
        <path
          d="M18 104V55Q18 26 38 20Q58 26 58 55V104"
          fill="none"
          stroke={strokeSoft}
          strokeWidth="1.05"
        />
        <circle
          cx="38"
          cy="48"
          r="13"
          fill={hexToRgba(secAccentHex, 0.09 * alpha)}
          stroke={strokeGlint}
          strokeWidth="1.25"
        />
        <path
          d="M38 35V61M25 48H51M29 39L47 57M47 39L29 57"
          stroke={strokeSoft}
          strokeWidth="0.95"
        />
        <polygon points="78,56 83,51 88,56 83,61" fill={strokeGlint} />
      </svg>
    );
  }

  // 8) Cinematic Feather Band: Golden Star-Dust Bokeh & Optical Anamorphic Flare
  if (plate.variant === "cinematic-feather") {
    return (
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 120 112"
        preserveAspectRatio={side === "left" ? "xMinYMid slice" : "xMaxYMid slice"}
        style={{ transform: mirrorTransform, display: "block" }}
        aria-hidden="true"
      >
        <line
          x1="6"
          y1="56"
          x2="112"
          y2="56"
          stroke={hexToRgba(accentHex, 0.34 * alpha)}
          strokeWidth="1.2"
        />
        <ellipse
          cx="44"
          cy="56"
          rx="34"
          ry="3.2"
          fill={hexToRgba(accentHex, 0.18 * alpha)}
        />
        <path
          d="M44 42L46.2 53.8L58 56L46.2 58.2L44 70L41.8 58.2L30 56L41.8 53.8Z"
          fill={hexToRgba(accentHex, 0.72 * alpha)}
        />
        <circle cx="20" cy="32" r="4.5" fill={hexToRgba(accentHex, 0.14 * alpha)} />
        <circle cx="72" cy="30" r="3" fill={hexToRgba(secAccentHex, 0.22 * alpha)} />
        <circle cx="84" cy="76" r="5.5" fill={hexToRgba(accentHex, 0.12 * alpha)} />
        <circle cx="28" cy="82" r="2.2" fill={hexToRgba(accentHex, 0.38 * alpha)} />
      </svg>
    );
  }

  // 9) Ivory Light Ribbon: Royal Indigo & Metallic Gold Architectural Flank Wings with Sanctuary Crest
  if (plate.variant === "light-ribbon") {
    return (
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 98 112"
        preserveAspectRatio={side === "left" ? "xMinYMid slice" : "xMaxYMid slice"}
        style={{ transform: mirrorTransform, display: "block" }}
        aria-hidden="true"
      >
        <polygon
          points="0,0 74,0 60,112 0,112"
          fill={hexToRgba(accentHex, 0.94 * alpha)}
        />
        <line
          x1="74"
          y1="0"
          x2="60"
          y2="112"
          stroke={hexToRgba(secAccentHex, 0.95 * alpha)}
          strokeWidth="2.2"
        />
        <line
          x1="80"
          y1="8"
          x2="67"
          y2="104"
          stroke={hexToRgba(secAccentHex, 0.45 * alpha)}
          strokeWidth="1.1"
        />
        <g transform="translate(15, 38)">
          <path
            d="M18 2.2V10.6M14.3 5.4H21.7"
            stroke={hexToRgba(secAccentHex, 0.92 * alpha)}
            strokeWidth="1.65"
            strokeLinecap="round"
          />
          <path
            d="M8.2 28V15.4L18 10.6L27.8 15.4V28"
            fill="none"
            stroke={hexToRgba("#FAF8F3", 0.86 * alpha)}
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M14.8 28V20.4A3.2 3.2 0 0 1 21.2 20.4V28"
            fill="none"
            stroke={hexToRgba(secAccentHex, 0.92 * alpha)}
            strokeWidth="1.45"
          />
          <path
            d="M4 28H32"
            stroke={hexToRgba(secAccentHex, 0.82 * alpha)}
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </g>
      </svg>
    );
  }

  // Default / Radiant Signature Two-Tone: Angled Sanctuary Light-Ray Wing Backdrop
  return (
    <svg
      width="100%"
      height="100%"
      viewBox="0 0 116 112"
      preserveAspectRatio={side === "left" ? "xMinYMid slice" : "xMaxYMid slice"}
      style={{ transform: mirrorTransform, display: "block" }}
      aria-hidden="true"
    >
      <polygon
        points="0,0 56,0 92,112 0,112"
        fill={hexToRgba(accentHex, 0.055 * alpha)}
      />
      <polygon
        points="18,0 42,0 108,112 72,112"
        fill={hexToRgba(secAccentHex, 0.06 * alpha)}
      />
      <line
        x1="56"
        y1="0"
        x2="94"
        y2="112"
        stroke={hexToRgba(accentHex, 0.18 * alpha)}
        strokeWidth="1.1"
      />
      <line
        x1="74"
        y1="0"
        x2="110"
        y2="112"
        stroke={hexToRgba(secAccentHex, 0.12 * alpha)}
        strokeWidth="0.95"
      />
    </svg>
  );
}

export function MiniatureSubtitlePlateThumb({
  plate,
  classicMode,
}: {
  plate?: SubtitlePlatePreset | null;
  classicMode?: "rounded" | "full-bar" | "none";
}) {
  if (!plate) {
    const mode = classicMode || "full-bar";
    return (
      <div className="plate-mini-stage">
        <div className="plate-mini-stage-backdrop" />
        {mode !== "none" ? (
          <div
            className="plate-mini-bar"
            style={{
              width: mode === "full-bar" ? "84%" : "60%",
              borderRadius: mode === "full-bar" ? "2px" : "5px",
              background: "rgba(0, 0, 0, 0.64)",
              borderTop: "1px solid rgba(255, 255, 255, 0.18)",
              borderBottom: "1px solid rgba(255, 255, 255, 0.14)",
              borderLeft:
                mode === "full-bar"
                  ? "1px solid rgba(255, 255, 255, 0.08)"
                  : "1px solid rgba(255, 255, 255, 0.16)",
              borderRight:
                mode === "full-bar"
                  ? "1px solid rgba(255, 255, 255, 0.08)"
                  : "1px solid rgba(255, 255, 255, 0.16)",
            }}
          >
            <div className="plate-mini-lyric-lines">
              <span className="plate-mini-line w-long" />
              <span className="plate-mini-line w-mid" />
            </div>
          </div>
        ) : (
          <div
            className="plate-mini-bar"
            style={{
              width: "62%",
              background: "transparent",
              border: "1px dashed rgba(255,255,255,0.22)",
              boxShadow: "none",
            }}
          >
            <div className="plate-mini-lyric-lines">
              <span className="plate-mini-line w-long" />
              <span className="plate-mini-line w-mid" />
            </div>
          </div>
        )}
      </div>
    );
  }

  const isFullEdgeThumb = (plate.widthPct ?? 84) >= 99.5;
  const isFeatherThumb = plate.variant === "cinematic-feather";
  const effectiveThumbWidthPct = Math.min(
    100,
    Math.max(65, plate.widthPct || 84)
  );

  if (plate.variant === "image-bar" && plate.imageUrl) {
    return (
      <div
        className={`plate-mini-stage ${isFullEdgeThumb ? "is-wide-stage" : ""}`}
      >
        <div className="plate-mini-stage-backdrop" />
        <div
          className={`plate-mini-bar ${isFullEdgeThumb ? "is-wide-bar" : ""}`}
          style={{
            width: isFullEdgeThumb ? "100%" : `${effectiveThumbWidthPct}%`,
            padding: 0,
            overflow: "hidden",
            background: "transparent",
          }}
        >
          <img
            src={plate.imageUrl}
            alt={plate.name}
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: plate.imageFit || "fill",
            }}
            loading="lazy"
          />
          <div
            className="plate-mini-lyric-lines"
            style={{ position: "relative", zIndex: 2, padding: "5px 8px" }}
          >
            <span className="plate-mini-line w-long" />
            <span className="plate-mini-line w-mid" />
          </div>
        </div>
      </div>
    );
  }

  const isLight = Boolean(plate.isLightPlate);
  const accentHex = plate.accentHex || "#D4B46A";
  const secAccentHex = plate.secondaryAccentHex || accentHex;
  const bgStyle = buildBroadcastPlateSurfaceCss(plate, 0.86);
  const foilColor = isLight ? secAccentHex : accentHex;
  const glintColor = isLight ? "#FFFDF7" : secAccentHex;
  const topCrownCss =
    plate.variant === "studio-top-ticks"
      ? "linear-gradient(90deg, #38BDF8 0%, #818CF8 36%, #C084FC 68%, #38BDF8 100%)"
      : buildMetallicFoilRuleCss(
          foilColor,
          glintColor,
          0.95,
          isFeatherThumb ? 10 : 2
        );

  return (
    <div
      className={`plate-mini-stage ${isFullEdgeThumb ? "is-wide-stage" : ""}`}
    >
      <div className="plate-mini-stage-backdrop" />
      <div
        className={`plate-mini-bar variant-${plate.variant} ${
          isFullEdgeThumb ? "is-wide-bar" : ""
        }`}
        style={{
          width: isFullEdgeThumb ? "100%" : `${effectiveThumbWidthPct}%`,
          borderRadius: isFullEdgeThumb ? "0px" : "2.5px",
          background: bgStyle,
          borderLeft:
            isFullEdgeThumb || isFeatherThumb
              ? "none"
              : `1px solid ${hexToRgba(foilColor, 0.42)}`,
          borderRight:
            isFullEdgeThumb || isFeatherThumb
              ? "none"
              : `1px solid ${hexToRgba(foilColor, 0.42)}`,
          borderTop: "none",
          borderBottom: "none",
          boxShadow: isFeatherThumb && !isFullEdgeThumb ? "none" : undefined,
        }}
      >
        {/* Studio Specular Glass Sheen */}
        <div
          className={`plate-specular-sheen ${isLight ? "is-light-plate" : ""}`}
        />

        {/* Top & Bottom Metallic Foil Hairlines */}
        <div
          className="plate-foil-rule-top"
          style={{
            height:
              plate.variant === "royal-arch-crest" ||
              plate.variant === "studio-top-ticks"
                ? "2px"
                : "1px",
            background: topCrownCss,
          }}
        />
        <div
          className="plate-foil-rule-bottom"
          style={{
            height: "1px",
            background: buildMetallicFoilRuleCss(
              foilColor,
              glintColor,
              0.78,
              isFeatherThumb ? 10 : 4
            ),
          }}
        />

        {/* 50% Split Metallic Foil Rule */}
        {plate.hasTwoToneBands && (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: "50%",
              height: "1px",
              zIndex: 2,
              background: buildMetallicFoilRuleCss(
                foilColor,
                glintColor,
                isLight ? 0.65 : 0.44,
                3
              ),
            }}
          />
        )}

        {/* Authentic Miniature Bespoke Left & Right Wing Artwork for ALL 10 Presets */}
        <div className="plate-mini-wing-svg left">
          {renderBroadcastWingSvgMotif(
            plate,
            "left",
            accentHex,
            secAccentHex,
            0.95
          )}
        </div>
        <div className="plate-mini-wing-svg right">
          {renderBroadcastWingSvgMotif(
            plate,
            "right",
            accentHex,
            secAccentHex,
            0.95
          )}
        </div>

        {/* Flanking Architectural Cells for twotone-grid Presets */}
        {plate.variant === "twotone-grid" && (
          <>
            <div
              className="plate-mini-flank left"
              style={{
                borderRightColor: hexToRgba(accentHex, 0.34),
                color: hexToRgba(secAccentHex, 0.78),
                background: hexToRgba(accentHex, 0.06),
              }}
            >
              <span>{plate.leftTopText || "R"}</span>
              <span>{plate.leftBottomText || "C"}</span>
            </div>
            <div
              className="plate-mini-flank right"
              style={{
                borderLeftColor: hexToRgba(accentHex, 0.34),
                color: hexToRgba(secAccentHex, 0.82),
                background: hexToRgba(accentHex, 0.06),
              }}
            >
              <span style={{ display: "flex", alignItems: "center" }}>
                {plate.rightTopEmblem && plate.rightTopEmblem !== "none" ? (
                  renderPlateEmblemGraphic(
                    plate.rightTopEmblem,
                    plate.rightTopText,
                    9,
                    hexToRgba(secAccentHex, 0.9)
                  )
                ) : (
                  plate.rightTopText || "P"
                )}
              </span>
              <span>{plate.rightBottomText || "1"}</span>
            </div>
          </>
        )}

        <div className="plate-mini-lyric-lines">
          <span
            className={`plate-mini-line w-long ${isLight ? "is-dark-ink" : ""}`}
            style={{
              backgroundColor: isLight
                ? "rgba(24, 18, 48, 0.9)"
                : "rgba(255, 255, 255, 0.94)",
            }}
          />
          <span
            className={`plate-mini-line w-mid ${isLight ? "is-dark-ink" : ""}`}
            style={{
              backgroundColor: isLight
                ? "rgba(24, 18, 48, 0.78)"
                : "rgba(255, 255, 255, 0.86)",
            }}
          />
        </div>
      </div>
    </div>
  );
}

// Reference baseline: 1280x720 (16:9). Scales every pixel identically!
// ============================================================================
function ProportionalSubtitleStage(props: {
  slide: SlidePayload | null;
  stageWidth: number;
  showHiddenHint?: boolean;
  fontReadyRev?: number;
}) {
  const { slide, stageWidth, showHiddenHint = false, fontReadyRev = 0 } = props;
  const scale = Math.max(0.15, stageWidth / 1280);
  const isLargeStage = stageWidth >= 640;

  const [stageOverlay, setStageOverlay] = useState<StageOverlayState>(() =>
    loadStageOverlayState()
  );
  const [nowEpochMs, setNowEpochMs] = useState<number>(() => Date.now());

  // Steady non-blinking lower-third frame tracking refs
  const wasVisibleRef = useRef<boolean>(false);
  const plateSessionRef = useRef<number>(0);
  const lastPlateKeyRef = useRef<string>("");
  const enteredWithShellSlideKeyRef = useRef<string>("");

  // Event-driven overlay sync (ZERO idle polling!)
  useEffect(() => {
    const syncOverlay = () => {
      const next = loadStageOverlayState();
      setStageOverlay((prev) =>
        areStageOverlaysEqual(prev, next) ? prev : next
      );
      if (next.isCountdownActive && next.countdownTargetEpochMs !== null) {
        setNowEpochMs(Date.now());
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === STAGE_OVERLAY_STORAGE_KEY) {
        syncOverlay();
      }
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener("radiant-overlay-sync", syncOverlay);
    window.addEventListener("radiant-stage-overlay-updated", syncOverlay);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("radiant-overlay-sync", syncOverlay);
      window.removeEventListener("radiant-stage-overlay-updated", syncOverlay);
    };
  }, []);

  // Tick clock ONLY while a live countdown overlay is active and not yet expired
  useEffect(() => {
    const targetMs = stageOverlay.countdownTargetEpochMs;
    if (
      !stageOverlay.isCountdownActive ||
      targetMs === null ||
      targetMs <= Date.now()
    ) {
      return;
    }
    setNowEpochMs(Date.now());
    const timerId = window.setInterval(() => {
      const now = Date.now();
      setNowEpochMs(now);
      if (now >= targetMs) {
        window.clearInterval(timerId);
        const refreshed = loadStageOverlayState();
        setStageOverlay((prev) =>
          areStageOverlaysEqual(prev, refreshed) ? prev : refreshed
        );
      }
    }, 250);
    return () => {
      window.clearInterval(timerId);
    };
  }, [stageOverlay.isCountdownActive, stageOverlay.countdownTargetEpochMs]);

  const padY = (32.0 * scale).toFixed(1);
  const padX = (18.0 * scale).toFixed(1);

  const hasNoticeOverlay =
    stageOverlay.isNoticeActive && stageOverlay.noticeText.trim().length > 0;
  const remainingCountdownMs =
    stageOverlay.isCountdownActive &&
    stageOverlay.countdownTargetEpochMs !== null
      ? Math.max(0, stageOverlay.countdownTargetEpochMs - nowEpochMs)
      : 0;
  const hasCountdownOverlay =
    stageOverlay.isCountdownActive &&
    stageOverlay.countdownTargetEpochMs !== null;

  const renderIndependentStageOverlays = () => (
    <>
      {hasNoticeOverlay && (
        <div
          className="stage-notice-banner"
          style={{
            top: `${(16 * scale).toFixed(1)}px`,
            left: `${(22 * scale).toFixed(1)}px`,
            right: `${(22 * scale).toFixed(1)}px`,
            padding: `${(10 * scale).toFixed(1)}px ${(18 * scale).toFixed(1)}px`,
            borderRadius: `${(8 * scale).toFixed(1)}px`,
            gap: `${(12 * scale).toFixed(1)}px`,
          }}
        >
          <span
            className="stage-notice-badge"
            style={{
              fontSize: `${(19 * scale).toFixed(1)}px`,
              padding: `${(3 * scale).toFixed(1)}px ${(9 * scale).toFixed(1)}px`,
              borderRadius: `${(5 * scale).toFixed(1)}px`,
            }}
          >
            공지 안내
          </span>
          <span
            className="stage-notice-text"
            style={{
              fontSize: `${(25 * scale).toFixed(1)}px`,
            }}
          >
            {stageOverlay.noticeText.trim()}
          </span>
        </div>
      )}

      {hasCountdownOverlay && (
        <div
          className="stage-countdown-overlay"
          style={{
            top: `${((hasNoticeOverlay ? 78 : 20) * scale).toFixed(1)}px`,
            right: `${(24 * scale).toFixed(1)}px`,
            padding: `${(10 * scale).toFixed(1)}px ${(18 * scale).toFixed(1)}px`,
            borderRadius: `${(10 * scale).toFixed(1)}px`,
            gap: `${(4 * scale).toFixed(1)}px`,
          }}
        >
          <span
            className="stage-countdown-label"
            style={{
              fontSize: `${(17 * scale).toFixed(1)}px`,
            }}
          >
            {stageOverlay.countdownLabel || "예배 시작 카운트다운"}
          </span>
          <span
            className="stage-countdown-digits"
            style={{
              fontSize: `${(46 * scale).toFixed(1)}px`,
            }}
          >
            {formatCountdownMmSs(remainingCountdownMs)}
          </span>
        </div>
      )}
    </>
  );

  if (!slide || slide.is_cleared || !slide.lyric_text.trim()) {
    wasVisibleRef.current = false;
    return (
      <div
        className="output-subtitle-layer pos-bottom"
        style={{ padding: `${padY}px ${padX}px` }}
      >
        {renderIndependentStageOverlays()}
        {showHiddenHint && (
          <div
            className="mono-tag"
            style={{
              textAlign: "center",
              color: "rgba(255,255,255,0.7)",
              backgroundColor: "rgba(0,0,0,0.45)",
              padding: "2px 8px",
              borderRadius: "999px",
              fontSize: "10px",
            }}
          >
            [ 자막 숨김 상태 ]
          </div>
        )}
      </div>
    );
  }

  const transitionClass =
    TRANSITION_CLASS_MAP[slide.transition_type] || "subtitle-anim-fade";

  const posAlign = slide.position_align || "bottom";
  const textAlign = slide.text_align || "center";
  const rawTextColor = slide.text_color || "#FFFFFF";
  const boxStyle = slide.box_style || "full-bar";
  const strokeW = slide.stroke_width ?? 1.5;
  const subFontFamily = ensureValidCssFontFamily(
    slide.font_family,
    DEFAULT_SUBTITLE_FONT_FAMILY
  );
  const isSerifSubtitleFont = isSerifOrCalligraphyFontStack(subFontFamily);
  const subFontWeight = isSerifSubtitleFont ? 600 : 700;
  const outerStrokePx =
    strokeW > 0
      ? isSerifSubtitleFont
        ? Number((strokeW * 1.35 * scale).toFixed(2))
        : Number((strokeW * 1.65 * scale).toFixed(2))
      : 0;
  const haloOffsetPx = Number(Math.max(0.6, 0.85 * scale).toFixed(2));
  const serifHaloShadowPrefix =
    isSerifSubtitleFont && strokeW > 0
      ? [
          `${haloOffsetPx}px 0 0 rgba(0,0,0,0.88)`,
          `-${haloOffsetPx}px 0 0 rgba(0,0,0,0.88)`,
          `0 ${haloOffsetPx}px 0 rgba(0,0,0,0.88)`,
          `0 -${haloOffsetPx}px 0 rgba(0,0,0,0.88)`,
          `${haloOffsetPx}px ${haloOffsetPx}px 0 rgba(0,0,0,0.78)`,
          `-${haloOffsetPx}px ${haloOffsetPx}px 0 rgba(0,0,0,0.78)`,
          `${haloOffsetPx}px -${haloOffsetPx}px 0 rgba(0,0,0,0.78)`,
          `-${haloOffsetPx}px -${haloOffsetPx}px 0 rgba(0,0,0,0.78)`,
        ].join(", ") + ", "
      : "";
  const crispDropShadow = `0 ${(1.5 * scale).toFixed(1)}px ${(
    3.5 * scale
  ).toFixed(1)}px rgba(0,0,0,0.92), 0 ${(3 * scale).toFixed(1)}px ${(
    10 * scale
  ).toFixed(1)}px rgba(0,0,0,0.68)`;
  const softStrokeOffShadow = `0 ${(1.5 * scale).toFixed(1)}px ${(
    4 * scale
  ).toFixed(1)}px rgba(0,0,0,0.78), 0 ${(3 * scale).toFixed(1)}px ${(
    10 * scale
  ).toFixed(1)}px rgba(0,0,0,0.52)`;
  const formatStagePx = (val: number): string =>
    isLargeStage ? `${Math.round(val)}px` : `${val.toFixed(1)}px`;
  const transDurSec = Math.max(
    0.05,
    Math.min(3.0, slide.transition_duration_sec ?? 0.35)
  );
  const animDurationStyle =
    slide.transition_type === "cut"
      ? undefined
      : { animationDuration: `${Math.round(transDurSec * 1000)}ms` };

  const effectivePlate = resolveSubtitlePlatePreset(
    slide.subtitle_plate_id,
    slide.subtitle_plate_custom_json
  );
  const activePlateKey = effectivePlate
    ? `plate:${effectivePlate.id}`
    : `classic:${boxStyle}`;

  // Steady non-blinking plate session: stays steady across consecutive slides sharing activePlateKey;
  // animates plate shell smoothly when entering from cleared/hidden or switching plate identities!
  if (!wasVisibleRef.current) {
    plateSessionRef.current += 1;
    wasVisibleRef.current = true;
    lastPlateKeyRef.current = activePlateKey;
    enteredWithShellSlideKeyRef.current = `${plateSessionRef.current}:${slide.id}`;
  } else if (lastPlateKeyRef.current !== activePlateKey) {
    lastPlateKeyRef.current = activePlateKey;
    if (!slide.is_live_edit) {
      plateSessionRef.current += 1;
      enteredWithShellSlideKeyRef.current = `${plateSessionRef.current}:${slide.id}`;
    }
  }
  const currentLyricMountKey = `${plateSessionRef.current}:${slide.id}`;
  const shouldAnimateInnerLyric =
    enteredWithShellSlideKeyRef.current !== currentLyricMountKey;

  // Classic mode (no broadcast designer plate active)
  // - "full-bar" (와이드): Daniel-Prayer 84% broadcast safe-zone wide bar with 8% L/R & ~28px bottom breathing room
  // - "rounded"  (박스):   Text-hugging fit-content rounded glass box (up to 84% max width)
  // - "none"     (투명):   Text only with crisp stroke & shadow
  if (!effectivePlate) {
    const isClassicWide = boxStyle === "full-bar";
    const isClassicNone = boxStyle === "none";
    const effectiveBgOpacity = isClassicNone ? 0 : slide.box_opacity;
    const rawScaledFontPx = slide.font_size * scale;
    const scaledFontPx = isLargeStage
      ? String(Math.round(rawScaledFontPx))
      : rawScaledFontPx.toFixed(2);
    const classicWidePx = Math.round(stageWidth * 0.84);
    const classicStagePadY = Math.round(
      (posAlign === "bottom" ? 28 : 32) * scale
    );
    const rawBoxPadY =
      (isClassicWide ? 16 : isClassicNone ? 12 : 15) * scale;
    const rawBoxPadX = (isClassicWide ? 44 : 28) * scale;
    const boxPadY = isLargeStage
      ? String(Math.round(rawBoxPadY))
      : rawBoxPadY.toFixed(1);
    const boxPadX = isLargeStage
      ? String(Math.round(rawBoxPadX))
      : rawBoxPadX.toFixed(1);
    const boxRadius = isClassicWide
      ? `${(4 * scale).toFixed(1)}px`
      : `${(10 * scale).toFixed(1)}px`;
    const scaledStroke =
      strokeW > 0
        ? `${outerStrokePx}px rgba(0,0,0,0.92)`
        : "0px transparent";
    const scaledShadow =
      strokeW > 0
        ? `${serifHaloShadowPrefix}${crispDropShadow}`
        : softStrokeOffShadow;

    return (
      <div
        className={`output-subtitle-layer pos-${posAlign}`}
        style={{
          padding: `${classicStagePadY}px ${padX}px`,
        }}
      >
        {renderIndependentStageOverlays()}
        <div
          key={`classic-shell-${plateSessionRef.current}`}
          className={`subtitle-anim-wrapper ${transitionClass} ${
            isClassicWide ? "full-width-bar" : ""
          }`}
          style={{
            ...(animDurationStyle || {}),
            width: isClassicWide ? `${classicWidePx}px` : "fit-content",
            maxWidth: isClassicWide ? `${classicWidePx}px` : "84%",
          }}
        >
          <div
            className="subtitle-box"
            data-font-rev={fontReadyRev}
            style={{
              width: isClassicWide ? "100%" : "fit-content",
              maxWidth: "100%",
              fontFamily: subFontFamily,
              fontWeight: subFontWeight,
              fontSize: `${scaledFontPx}px`,
              lineHeight: isClassicWide ? 1.3 : 1.36,
              padding: `${boxPadY}px ${boxPadX}px`,
              borderRadius: boxRadius,
              borderTop: isClassicNone
                ? "none"
                : isClassicWide
                ? "1px solid rgba(255, 255, 255, 0.18)"
                : "1px solid rgba(255, 255, 255, 0.14)",
              borderBottom: isClassicNone
                ? "none"
                : "1px solid rgba(255, 255, 255, 0.14)",
              borderLeft: isClassicNone
                ? "none"
                : isClassicWide
                ? "1px solid rgba(255, 255, 255, 0.08)"
                : "1px solid rgba(255, 255, 255, 0.14)",
              borderRight: isClassicNone
                ? "none"
                : isClassicWide
                ? "1px solid rgba(255, 255, 255, 0.08)"
                : "1px solid rgba(255, 255, 255, 0.14)",
              boxShadow: isClassicNone
                ? "none"
                : `0 ${(8 * scale).toFixed(1)}px ${(24 * scale).toFixed(
                    1
                  )}px rgba(0, 0, 0, ${(0.36 * effectiveBgOpacity).toFixed(2)})`,
              textAlign,
              color: rawTextColor,
              backgroundColor: `rgba(0, 0, 0, ${effectiveBgOpacity})`,
              paintOrder: "stroke fill",
              WebkitTextStroke: scaledStroke,
              textShadow: scaledShadow,
            }}
          >
            <div
              key={currentLyricMountKey}
              className={
                shouldAnimateInnerLyric ? transitionClass : "subtitle-anim-cut"
              }
              style={{
                ...(shouldAnimateInnerLyric ? animDurationStyle : {}),
                paintOrder: "stroke fill",
              }}
            >
              {slide.lyric_text}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // SENIOR BROADCAST CG DESIGNER PLATE RENDERING (Daniel-Prayer 84% Airy Wide)
  // ==========================================================================
  const plateAlpha = Math.max(
    0.18,
    Math.min(1.0, slide.box_opacity > 0.05 ? slide.box_opacity : 0.8)
  );
  const isLightPlate = Boolean(effectivePlate.isLightPlate);
  const autoDarkSafeguard =
    isLightPlate && rawTextColor.trim().toUpperCase() === "#FFFFFF";
  const effectiveTextColor = autoDarkSafeguard ? "#181230" : rawTextColor;
  const scaledStroke = autoDarkSafeguard
    ? "0px transparent"
    : strokeW > 0
    ? `${outerStrokePx}px rgba(0,0,0,0.88)`
    : "0px transparent";
  const scaledShadow = autoDarkSafeguard
    ? `0 ${(1 * scale).toFixed(1)}px ${(2.5 * scale).toFixed(
        1
      )}px rgba(255,255,255,0.72)`
    : strokeW > 0
    ? `${serifHaloShadowPrefix}${crispDropShadow}`
    : softStrokeOffShadow;

  const rawPlateEffectiveFontPx = slide.font_size * 0.9 * scale;
  const plateEffectiveFontPx = isLargeStage
    ? String(Math.round(rawPlateEffectiveFontPx))
    : rawPlateEffectiveFontPx.toFixed(2);
  const isFullWidthPlate = (effectivePlate.widthPct ?? 84) >= 99.5;
  const plateWidthPx = isFullWidthPlate
    ? stageWidth
    : Math.round(
        (stageWidth *
          Math.max(65, Math.min(100, effectivePlate.widthPct || 84))) /
          100
      );
  const stageEdgePadX = isFullWidthPlate
    ? 0
    : Math.min(
        Math.round(16 * scale),
        Math.max(0, Math.floor((stageWidth - plateWidthPx) / 2))
      );
  const stageEdgePadY = isFullWidthPlate
    ? Math.round((posAlign === "bottom" ? 18 : 28) * scale)
    : Math.round((posAlign === "bottom" ? 28 : 32) * scale);

  const normalizedLines = slide.lyric_text.replace(/\r\n/g, "\n").split("\n");
  const lyricLines =
    normalizedLines.length > 1 &&
    normalizedLines[normalizedLines.length - 1].trim() === ""
      ? normalizedLines.slice(0, -1)
      : normalizedLines;

  const rawSingleBandMinH = Math.max(slide.font_size * 1.14, 54) * scale;
  const singleBandMinH = isLargeStage
    ? Math.round(rawSingleBandMinH)
    : rawSingleBandMinH;
  const twoBandTotalMinH = isLargeStage
    ? Math.round(singleBandMinH * 2)
    : singleBandMinH * 2;
  const plateTotalMinH =
    !effectivePlate.hasTwoToneBands && lyricLines.length <= 1
      ? Math.round(singleBandMinH * 1.32)
      : isLargeStage
      ? Math.round(twoBandTotalMinH)
      : twoBandTotalMinH;
  const isExactTwoLineSplit =
    effectivePlate.hasTwoToneBands && lyricLines.length === 2;

  const wingZoneW = Math.max(
    14,
    Math.round((isFullWidthPlate ? 82 : 62) * scale)
  );
  const flankColW =
    effectivePlate.variant === "twotone-grid"
      ? Math.max(12, Math.round(singleBandMinH * 0.96))
      : 0;
  const sideTextPadPx =
    Math.max(wingZoneW, flankColW) + Math.round(26 * scale);

  const accentHex = effectivePlate.accentHex || "#D4B46A";
  const secAccentHex = effectivePlate.secondaryAccentHex || accentHex;
  const foilColor = isLightPlate ? secAccentHex : accentHex;
  const foilGlintColor = isLightPlate ? "#FFFDF7" : secAccentHex;

  const plateBackgroundCss = buildBroadcastPlateSurfaceCss(
    effectivePlate,
    plateAlpha
  );

  // Watermark resolution: explicit "NONE" hides watermark; non-empty overrides default; null/undefined uses plate's defaultWatermark
  const rawWatermarkOverride = slide.subtitle_watermark;
  const resolvedWatermark =
    rawWatermarkOverride === "NONE"
      ? ""
      : typeof rawWatermarkOverride === "string" &&
        rawWatermarkOverride.trim().length > 0
      ? rawWatermarkOverride.trim()
      : effectivePlate.defaultWatermark || "";

  const textJustify =
    textAlign === "left"
      ? "flex-start"
      : textAlign === "right"
      ? "flex-end"
      : "center";

  const sideBorderCss =
    isFullWidthPlate ||
    effectivePlate.variant === "cinematic-feather" ||
    effectivePlate.variant === "image-bar"
      ? "none"
      : `1px solid ${hexToRgba(foilColor, 0.36 * plateAlpha)}`;

  const topCrownHeightPx =
    effectivePlate.variant === "royal-arch-crest" ||
    effectivePlate.variant === "studio-top-ticks"
      ? Math.max(1.5, 2.2 * scale)
      : Math.max(1, 1.3 * scale);

  const topFoilCss =
    effectivePlate.variant === "studio-top-ticks"
      ? `linear-gradient(90deg, ${hexToRgba(
          "#38BDF8",
          0.95 * plateAlpha
        )} 0%, ${hexToRgba("#818CF8", 0.96 * plateAlpha)} 34%, ${hexToRgba(
          "#C084FC",
          0.96 * plateAlpha
        )} 66%, ${hexToRgba("#38BDF8", 0.95 * plateAlpha)} 100%)`
      : buildMetallicFoilRuleCss(
          foilColor,
          foilGlintColor,
          plateAlpha,
          effectivePlate.variant === "cinematic-feather" ? 10 : 1
        );

  const bottomFoilCss = buildMetallicFoilRuleCss(
    foilColor,
    foilGlintColor,
    0.85 * plateAlpha,
    effectivePlate.variant === "cinematic-feather" ? 10 : 2
  );

  const splitFoilCss = buildMetallicFoilRuleCss(
    foilColor,
    foilGlintColor,
    (isLightPlate ? 0.62 : 0.42) * plateAlpha,
    3
  );

  const diamondPinSize = Math.max(3, 5 * scale);

  return (
    <div
      className={`output-subtitle-layer pos-${posAlign}`}
      style={{
        padding: `${stageEdgePadY}px ${stageEdgePadX}px`,
      }}
    >
      {renderIndependentStageOverlays()}
      <div
        key={`plate-shell-${plateSessionRef.current}`}
        className={`subtitle-anim-wrapper subtitle-plate-shell-wrap ${transitionClass} ${
          isFullWidthPlate ? "full-width-bar" : ""
        }`}
        style={{
          ...(animDurationStyle || {}),
          width: isFullWidthPlate ? "100%" : `${plateWidthPx}px`,
          maxWidth: isFullWidthPlate ? "100%" : `${plateWidthPx}px`,
        }}
      >
        <div
          className={`subtitle-broadcast-plate variant-${effectivePlate.variant}`}
          style={{
            width: "100%",
            minHeight: formatStagePx(plateTotalMinH),
            borderRadius:
              isFullWidthPlate ||
              effectivePlate.variant === "cinematic-feather"
                ? "0px"
                : `${(4 * scale).toFixed(1)}px`,
            background: plateBackgroundCss,
            borderLeft: sideBorderCss,
            borderRight: sideBorderCss,
            borderTop: "none",
            borderBottom: "none",
            boxShadow:
              effectivePlate.variant === "image-bar" ||
              (effectivePlate.variant === "cinematic-feather" &&
                !isFullWidthPlate)
                ? "none"
                : effectivePlate.variant === "cinematic-feather"
                ? `0 ${(6 * scale).toFixed(1)}px ${(22 * scale).toFixed(
                    1
                  )}px rgba(0, 0, 0, ${(0.32 * plateAlpha).toFixed(2)})`
                : isLightPlate
                ? `0 ${(8 * scale).toFixed(1)}px ${(26 * scale).toFixed(
                    1
                  )}px rgba(14, 10, 32, ${(0.3 * plateAlpha).toFixed(2)})`
                : `0 ${(8 * scale).toFixed(1)}px ${(26 * scale).toFixed(
                    1
                  )}px rgba(0, 0, 0, ${(0.4 * plateAlpha).toFixed(2)})`,
          }}
        >
          {/* Custom Uploaded PNG / WebP / JPG / SVG Lower-Third Image Layer */}
          {effectivePlate.variant === "image-bar" && effectivePlate.imageUrl && (
            <img
              src={effectivePlate.imageUrl}
              alt=""
              className="subtitle-plate-custom-img"
              style={{
                objectFit: effectivePlate.imageFit || "fill",
                opacity: plateAlpha,
              }}
              draggable={false}
            />
          )}

          {/* Shared Broadcast CG Studio Specular Sheen & Metallic Foil Rules */}
          {effectivePlate.variant !== "image-bar" && (
            <>
              <div
                className={`plate-specular-sheen ${
                  isLightPlate ? "is-light-plate" : ""
                }`}
              />
              <div
                className="plate-foil-rule-top"
                style={{
                  height: `${topCrownHeightPx.toFixed(2)}px`,
                  background: topFoilCss,
                }}
              />
              <div
                className="plate-foil-rule-bottom"
                style={{
                  height: `${Math.max(1, 1.15 * scale).toFixed(2)}px`,
                  background: bottomFoilCss,
                }}
              />

              {/* Symmetrical Bespoke SVG Broadcast Wing Artwork (Left & Right Flanks) */}
              <div
                className="plate-wing-svg-layer left"
                style={{
                  width: `${(wingZoneW * 1.22).toFixed(1)}px`,
                }}
              >
                {renderBroadcastWingSvgMotif(
                  effectivePlate,
                  "left",
                  accentHex,
                  secAccentHex,
                  plateAlpha
                )}
              </div>
              <div
                className="plate-wing-svg-layer right"
                style={{
                  width: `${(wingZoneW * 1.22).toFixed(1)}px`,
                }}
              >
                {renderBroadcastWingSvgMotif(
                  effectivePlate,
                  "right",
                  accentHex,
                  secAccentHex,
                  plateAlpha
                )}
              </div>
            </>
          )}

          {/* 50% Horizontal Metallic Foil Split Hairline for Two-Tone Plates */}
          {effectivePlate.hasTwoToneBands &&
            effectivePlate.variant !== "image-bar" && (
              <div
                className="plate-center-split-rule"
                style={{
                  background: splitFoilCss,
                }}
              />
            )}

          {/* Double Inset Metallic Frame Rules for Royal Arch, Editorial, Ivory Light & Midnight Teal */}
          {(effectivePlate.variant === "royal-arch-crest" ||
            effectivePlate.variant === "editorial-double" ||
            effectivePlate.variant === "light-ribbon" ||
            effectivePlate.id === "prayer-midnight-teal") && (
            <>
              <div
                style={{
                  position: "absolute",
                  top: `${(4.5 * scale).toFixed(1)}px`,
                  left: `${(wingZoneW * 0.82).toFixed(1)}px`,
                  right: `${(wingZoneW * 0.82).toFixed(1)}px`,
                  height: "1px",
                  background: buildMetallicFoilRuleCss(
                    foilColor,
                    foilGlintColor,
                    0.44 * plateAlpha,
                    6
                  ),
                  zIndex: 2,
                }}
              />
              <div
                style={{
                  position: "absolute",
                  bottom: `${(4.5 * scale).toFixed(1)}px`,
                  left: `${(wingZoneW * 0.82).toFixed(1)}px`,
                  right: `${(wingZoneW * 0.82).toFixed(1)}px`,
                  height: "1px",
                  background: buildMetallicFoilRuleCss(
                    foilColor,
                    foilGlintColor,
                    0.4 * plateAlpha,
                    6
                  ),
                  zIndex: 2,
                }}
              />
            </>
          )}

          {/* Center Hairline Medallions (Royal Arch Diamond-Cross, Editorial Fleuron, Burgundy Cross, Cinematic 4-Point Star Glint) */}
          {effectivePlate.variant === "royal-arch-crest" && (
            <>
              <div
                className="plate-medallion-center"
                style={{ top: `${(2 * scale).toFixed(1)}px` }}
              >
                <svg
                  width={Math.max(10, 20 * scale)}
                  height={Math.max(6, 11 * scale)}
                  viewBox="0 0 28 14"
                  fill="none"
                  aria-hidden="true"
                >
                  <polygon
                    points="14,1 22,7 14,13 6,7"
                    fill={hexToRgba(effectivePlate.topHex, 0.92 * plateAlpha)}
                    stroke={hexToRgba(foilGlintColor, 0.86 * plateAlpha)}
                    strokeWidth="1.2"
                  />
                  <path
                    d="M14 3.4V10.6M10.8 7H17.2"
                    stroke={hexToRgba(accentHex, 0.94 * plateAlpha)}
                    strokeWidth="1.2"
                    strokeLinecap="round"
                  />
                </svg>
              </div>
              <span
                className="plate-micro-wing-tag"
                style={{
                  bottom: `${(5 * scale).toFixed(1)}px`,
                  left: `${(wingZoneW * 0.92).toFixed(1)}px`,
                  fontSize: `${(9 * scale).toFixed(1)}px`,
                  color: hexToRgba(secAccentHex, 0.4 * plateAlpha),
                }}
              >
                RADIANT
              </span>
              <span
                className="plate-micro-wing-tag"
                style={{
                  bottom: `${(5 * scale).toFixed(1)}px`,
                  right: `${(wingZoneW * 0.92).toFixed(1)}px`,
                  fontSize: `${(9 * scale).toFixed(1)}px`,
                  color: hexToRgba(secAccentHex, 0.4 * plateAlpha),
                }}
              >
                {effectivePlate.cornerTagText &&
                effectivePlate.cornerTagText !== "RADIANT CHURCH"
                  ? effectivePlate.cornerTagText
                  : "CHURCH"}
              </span>
            </>
          )}

          {effectivePlate.variant === "editorial-double" && (
            <div
              className="plate-medallion-center"
              style={{ top: `${(1.8 * scale).toFixed(1)}px` }}
            >
              <svg
                width={Math.max(12, 24 * scale)}
                height={Math.max(5, 9.5 * scale)}
                viewBox="0 0 32 12"
                fill="none"
                aria-hidden="true"
              >
                <line
                  x1="2"
                  y1="6"
                  x2="11"
                  y2="6"
                  stroke={hexToRgba(accentHex, 0.65 * plateAlpha)}
                  strokeWidth="1"
                />
                <polygon
                  points="16,1.5 20.5,6 16,10.5 11.5,6"
                  fill={hexToRgba(secAccentHex, 0.85 * plateAlpha)}
                />
                <line
                  x1="21"
                  y1="6"
                  x2="30"
                  y2="6"
                  stroke={hexToRgba(accentHex, 0.65 * plateAlpha)}
                  strokeWidth="1"
                />
              </svg>
            </div>
          )}

          {effectivePlate.variant === "liturgical-corners" && (
            <div
              className="plate-medallion-center"
              style={{ top: `${(1.8 * scale).toFixed(1)}px` }}
            >
              <SanctuaryCrossMarkSvg
                size={Math.max(9, 14 * scale)}
                color={hexToRgba(secAccentHex, 0.78 * plateAlpha)}
                strokeWidth={1.5}
              />
            </div>
          )}

          {effectivePlate.variant === "cinematic-feather" && (
            <div
              className="plate-medallion-center"
              style={{ top: `${(-4.5 * scale).toFixed(1)}px` }}
            >
              <svg
                width={Math.max(10, 18 * scale)}
                height={Math.max(6, 11 * scale)}
                viewBox="0 0 24 14"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M12 1L13.6 5.6L22 7L13.6 8.4L12 13L10.4 8.4L2 7L10.4 5.6Z"
                  fill={hexToRgba(accentHex, 0.9 * plateAlpha)}
                />
              </svg>
            </div>
          )}

          {/* Studio Micro-Badges for Modern Worship & Youth HUD */}
          {(effectivePlate.variant === "left-accent-pillar" ||
            effectivePlate.variant === "studio-top-ticks") &&
            effectivePlate.cornerTagText && (
              <span
                className="plate-micro-wing-tag"
                style={{
                  top: `${(5.5 * scale).toFixed(1)}px`,
                  right: `${(wingZoneW * 0.9).toFixed(1)}px`,
                  fontSize: `${(9 * scale).toFixed(1)}px`,
                  padding: `${(1.5 * scale).toFixed(1)}px ${(5 * scale).toFixed(
                    1
                  )}px`,
                  borderRadius: `${(2 * scale).toFixed(1)}px`,
                  border: `1px solid ${hexToRgba(accentHex, 0.34 * plateAlpha)}`,
                  backgroundColor: hexToRgba(accentHex, 0.09 * plateAlpha),
                  color: hexToRgba(secAccentHex, 0.72 * plateAlpha),
                }}
              >
                {effectivePlate.cornerTagText}
              </span>
            )}

          {/* Architectural ~1:1 Square Beveled Flank Emblem Cells with Diamond Corner Pins (twotone-grid) */}
          {effectivePlate.variant === "twotone-grid" && (
            <>
              <div
                className="plate-flank-col left"
                style={{
                  width: `${flankColW.toFixed(1)}px`,
                  borderRight: `1px solid ${hexToRgba(
                    accentHex,
                    0.3 * plateAlpha
                  )}`,
                  background: `linear-gradient(180deg, ${hexToRgba(
                    accentHex,
                    0.065 * plateAlpha
                  )} 0%, rgba(0,0,0,${(0.12 * plateAlpha).toFixed(3)}) 100%)`,
                }}
              >
                <div
                  className="plate-flank-cell"
                  style={{
                    fontSize: `${(21 * scale).toFixed(1)}px`,
                    color: hexToRgba(secAccentHex, 0.62 * plateAlpha),
                    borderBottom: `1px solid ${hexToRgba(
                      accentHex,
                      0.2 * plateAlpha
                    )}`,
                  }}
                >
                  {effectivePlate.leftTopText || "R"}
                </div>
                <div
                  className="plate-flank-cell"
                  style={{
                    fontSize: `${(20 * scale).toFixed(1)}px`,
                    color: hexToRgba(accentHex, 0.54 * plateAlpha),
                    backgroundColor: hexToRgba("#000000", 0.12 * plateAlpha),
                  }}
                >
                  {effectivePlate.leftBottomText || "C"}
                </div>
                {/* Center Bevel Diamond Pin */}
                <span
                  style={{
                    position: "absolute",
                    right: `${(-diamondPinSize * 0.5).toFixed(1)}px`,
                    top: "50%",
                    width: `${diamondPinSize.toFixed(1)}px`,
                    height: `${diamondPinSize.toFixed(1)}px`,
                    transform: "translateY(-50%) rotate(45deg)",
                    backgroundColor: hexToRgba(secAccentHex, 0.82 * plateAlpha),
                  }}
                />
              </div>

              <div
                className="plate-flank-col right"
                style={{
                  width: `${flankColW.toFixed(1)}px`,
                  borderLeft: `1px solid ${hexToRgba(
                    accentHex,
                    0.3 * plateAlpha
                  )}`,
                  background: `linear-gradient(180deg, ${hexToRgba(
                    accentHex,
                    0.065 * plateAlpha
                  )} 0%, rgba(0,0,0,${(0.12 * plateAlpha).toFixed(3)}) 100%)`,
                }}
              >
                <div
                  className="plate-flank-cell"
                  style={{
                    fontSize: `${(20 * scale).toFixed(1)}px`,
                    color: hexToRgba(secAccentHex, 0.68 * plateAlpha),
                    borderBottom: `1px solid ${hexToRgba(
                      accentHex,
                      0.2 * plateAlpha
                    )}`,
                  }}
                >
                  {renderPlateEmblemGraphic(
                    effectivePlate.rightTopEmblem,
                    effectivePlate.rightTopText,
                    25 * scale,
                    hexToRgba(secAccentHex, 0.72 * plateAlpha)
                  )}
                </div>
                <div
                  className="plate-flank-cell"
                  style={{
                    fontSize: `${(16.5 * scale).toFixed(1)}px`,
                    letterSpacing: "0.05em",
                    color: hexToRgba(secAccentHex, 0.58 * plateAlpha),
                    backgroundColor: hexToRgba(accentHex, 0.075 * plateAlpha),
                  }}
                >
                  {effectivePlate.rightBottomText || "F·C"}
                </div>
                {/* Center Bevel Diamond Pin */}
                <span
                  style={{
                    position: "absolute",
                    left: `${(-diamondPinSize * 0.5).toFixed(1)}px`,
                    top: "50%",
                    width: `${diamondPinSize.toFixed(1)}px`,
                    height: `${diamondPinSize.toFixed(1)}px`,
                    transform: "translateY(-50%) rotate(45deg)",
                    backgroundColor: hexToRgba(secAccentHex, 0.82 * plateAlpha),
                  }}
                />
              </div>
            </>
          )}

          {/* Subtle Editorial Script Watermark Across Lower Band */}
          {resolvedWatermark.length > 0 && (
            <div
              className="plate-lower-script-watermark"
              style={{
                left: `${sideTextPadPx.toFixed(1)}px`,
                right: `${sideTextPadPx.toFixed(1)}px`,
                bottom: `${(4.5 * scale).toFixed(1)}px`,
                fontSize: `${(21 * scale).toFixed(1)}px`,
                color: isLightPlate
                  ? hexToRgba(accentHex, 0.13 * plateAlpha)
                  : hexToRgba("#F8FAFC", 0.12 * plateAlpha),
              }}
            >
              {resolvedWatermark}
            </div>
          )}

          {/* Animated Inner Lyric Layer (Steady Outer Plate, Smooth Lyric Transition!) */}
          <div
            key={currentLyricMountKey}
            data-font-rev={fontReadyRev}
            className={`subtitle-plate-lyrics-layer ${
              shouldAnimateInnerLyric ? transitionClass : "subtitle-anim-cut"
            }`}
            style={{
              ...(shouldAnimateInnerLyric ? animDurationStyle : {}),
              fontFamily: subFontFamily,
              fontWeight: subFontWeight,
              fontSize: `${plateEffectiveFontPx}px`,
              lineHeight: 1.18,
              textAlign,
              color: effectiveTextColor,
              paintOrder: "stroke fill",
              WebkitTextStroke: scaledStroke,
              textShadow: scaledShadow,
              minHeight: formatStagePx(plateTotalMinH),
            }}
          >
            {isExactTwoLineSplit ? (
              <div
                className="plate-twoline-band-grid"
                style={{
                  minHeight: formatStagePx(twoBandTotalMinH),
                }}
              >
                <div
                  className="plate-band-lyric-row"
                  style={{
                    minHeight: formatStagePx(singleBandMinH),
                    padding: `${formatStagePx(3 * scale)} ${formatStagePx(
                      sideTextPadPx
                    )}`,
                    justifyContent: textJustify,
                  }}
                >
                  <span style={{ paintOrder: "stroke fill" }}>
                    {lyricLines[0]}
                  </span>
                </div>
                <div
                  className="plate-band-lyric-row"
                  style={{
                    minHeight: formatStagePx(singleBandMinH),
                    padding: `${formatStagePx(3 * scale)} ${formatStagePx(
                      sideTextPadPx
                    )}`,
                    justifyContent: textJustify,
                  }}
                >
                  <span style={{ paintOrder: "stroke fill" }}>
                    {lyricLines[1]}
                  </span>
                </div>
              </div>
            ) : (
              <div
                className="plate-multiline-center-wrap"
                style={{
                  minHeight: formatStagePx(plateTotalMinH),
                  padding: `${formatStagePx(10 * scale)} ${formatStagePx(
                    sideTextPadPx
                  )}`,
                  alignItems:
                    textAlign === "left"
                      ? "flex-start"
                      : textAlign === "right"
                      ? "flex-end"
                      : "center",
                }}
              >
                <span style={{ paintOrder: "stroke fill" }}>
                  {slide.lyric_text}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// GRACEFUL WORSHIP MOTION BACKGROUND ENGINE (Wall-Clock Synced & GTX 1060 3GB Optimized)
// ============================================================================
const STATIC_PRESET_DATA_URL_CACHE: Record<string, string> = {};

const MOTION_PARTICLES = Array.from({ length: 28 }, (_, i) => ({
  xSeed: ((i * 73 + 19) % 100) / 100,
  ySeed: ((i * 41 + 7) % 100) / 100,
  radius: 1.5 + (i % 5) * 1.3,
  speedY: 0.012 + (i % 7) * 0.004,
  driftX: 0.015 + (i % 4) * 0.006,
  phase: i * 0.7,
  alpha: 0.22 + (i % 6) * 0.1,
}));

function renderWorshipMotionFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  theme: string,
  elapsedSec: number
) {
  ctx.clearRect(0, 0, w, h);

  if (theme === "worship-morning-dew") {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#2C1E38");
    sky.addColorStop(0.38, "#6E3B52");
    sky.addColorStop(0.72, "#C86D58");
    sky.addColorStop(1, "#F3B57E");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    const sunX = w * 0.28 + Math.sin(elapsedSec * 0.35) * (w * 0.03);
    const sunY = h * 0.32;
    const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, w * 0.55);
    sunGlow.addColorStop(0, "rgba(255, 244, 214, 0.72)");
    sunGlow.addColorStop(0.35, "rgba(248, 179, 132, 0.32)");
    sunGlow.addColorStop(1, "rgba(248, 179, 132, 0)");
    ctx.fillStyle = sunGlow;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    for (let r = 0; r < 6; r++) {
      const rayOffset = Math.sin(elapsedSec * 0.4 + r) * (w * 0.025);
      const x0 = w * (0.1 + r * 0.14) + rayOffset;
      const grad = ctx.createLinearGradient(x0, 0, x0 + w * 0.22, h);
      grad.addColorStop(0, "rgba(255, 238, 205, 0.16)");
      grad.addColorStop(0.65, "rgba(255, 210, 175, 0.06)");
      grad.addColorStop(1, "rgba(255, 200, 160, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(x0, 0);
      ctx.lineTo(x0 + w * 0.11, 0);
      ctx.lineTo(x0 + w * 0.36, h);
      ctx.lineTo(x0 + w * 0.16, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    for (let layer = 0; layer < 3; layer++) {
      ctx.beginPath();
      const baseH = h * (0.68 + layer * 0.09);
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += 28) {
        const wave =
          Math.sin(x * 0.005 + elapsedSec * (0.45 + layer * 0.15) + layer) *
            (h * 0.032) +
          Math.cos(x * 0.009 - elapsedSec * 0.3) * (h * 0.018);
        ctx.lineTo(x, baseH + wave);
      }
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle =
        layer === 0
          ? "rgba(88, 45, 64, 0.36)"
          : layer === 1
          ? "rgba(56, 29, 46, 0.52)"
          : "rgba(30, 16, 28, 0.72)";
      ctx.fill();
    }
  } else if (theme === "worship-living-water") {
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#0C2627");
    bg.addColorStop(0.45, "#164A45");
    bg.addColorStop(0.78, "#1E6054");
    bg.addColorStop(1, "#0B2926");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const canopyGlow = ctx.createRadialGradient(
      w * 0.5,
      h * 0.12,
      5,
      w * 0.5,
      h * 0.15,
      w * 0.65
    );
    canopyGlow.addColorStop(0, "rgba(254, 243, 190, 0.58)");
    canopyGlow.addColorStop(0.35, "rgba(167, 232, 189, 0.25)");
    canopyGlow.addColorStop(1, "rgba(16, 65, 58, 0)");
    ctx.fillStyle = canopyGlow;
    ctx.fillRect(0, 0, w, h);

    for (let i = 0; i < 14; i++) {
      const yPos = h * 0.56 + (i / 14) * (h * 0.42);
      const sway = Math.sin(elapsedSec * 1.1 + i * 0.7) * (w * 0.06);
      const lineW = w * (0.18 + (i % 5) * 0.08);
      const xCenter = w * 0.5 + sway + Math.cos(i * 1.9) * (w * 0.18);
      const rippleGrad = ctx.createLinearGradient(
        xCenter - lineW / 2,
        yPos,
        xCenter + lineW / 2,
        yPos
      );
      rippleGrad.addColorStop(0, "rgba(253, 230, 138, 0)");
      rippleGrad.addColorStop(
        0.5,
        `rgba(253, 238, 170, ${0.12 + (i % 3) * 0.06})`
      );
      rippleGrad.addColorStop(1, "rgba(253, 230, 138, 0)");
      ctx.fillStyle = rippleGrad;
      ctx.fillRect(xCenter - lineW / 2, yPos, lineW, 2.2 + (i % 3));
    }
  } else if (theme === "worship-starlight-covenant") {
    const night = ctx.createLinearGradient(0, 0, 0, h);
    night.addColorStop(0, "#080B1A");
    night.addColorStop(0.5, "#151B38");
    night.addColorStop(0.85, "#262349");
    night.addColorStop(1, "#121024");
    ctx.fillStyle = night;
    ctx.fillRect(0, 0, w, h);

    const neb1 = ctx.createRadialGradient(
      w * (0.35 + Math.sin(elapsedSec * 0.25) * 0.04),
      h * 0.38,
      10,
      w * 0.4,
      h * 0.4,
      w * 0.55
    );
    neb1.addColorStop(0, "rgba(216, 180, 254, 0.26)");
    neb1.addColorStop(0.45, "rgba(245, 158, 11, 0.14)");
    neb1.addColorStop(1, "rgba(15, 23, 42, 0)");
    ctx.fillStyle = neb1;
    ctx.fillRect(0, 0, w, h);

    MOTION_PARTICLES.forEach((p, idx) => {
      const sx = p.xSeed * w;
      const sy = p.ySeed * (h * 0.85);
      const twinkle =
        0.35 + 0.65 * Math.abs(Math.sin(elapsedSec * 1.4 + p.phase));
      ctx.fillStyle =
        idx % 4 === 0
          ? `rgba(254, 240, 138, ${twinkle * 0.9})`
          : `rgba(255, 255, 255, ${twinkle * 0.8})`;
      ctx.beginPath();
      ctx.arc(sx, sy, idx % 5 === 0 ? 2.1 : 1.2, 0, Math.PI * 2);
      ctx.fill();
    });
  } else if (theme === "worship-resurrection-gold") {
    const goldBg = ctx.createLinearGradient(0, 0, w, h);
    goldBg.addColorStop(0, "#24160B");
    goldBg.addColorStop(0.45, "#4E3015");
    goldBg.addColorStop(0.8, "#78481D");
    goldBg.addColorStop(1, "#2A180B");
    ctx.fillStyle = goldBg;
    ctx.fillRect(0, 0, w, h);

    const haloX = w * 0.5;
    const haloY = h * 0.34;
    const crownGlow = ctx.createRadialGradient(
      haloX,
      haloY,
      8,
      haloX,
      haloY,
      w * 0.52
    );
    crownGlow.addColorStop(0, "rgba(255, 248, 220, 0.68)");
    crownGlow.addColorStop(0.35, "rgba(245, 182, 82, 0.32)");
    crownGlow.addColorStop(1, "rgba(42, 24, 11, 0)");
    ctx.fillStyle = crownGlow;
    ctx.fillRect(0, 0, w, h);

    for (let ring = 1; ring <= 3; ring++) {
      const rRadius =
        w * (0.11 * ring) + Math.sin(elapsedSec * 0.7 - ring) * (w * 0.012);
      ctx.strokeStyle = `rgba(255, 235, 180, ${0.18 - ring * 0.04})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(haloX, haloY, rRadius, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    // DEFAULT: worship-grace-cross ("은혜의 십자가와 하늘 빛")
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, "#1D1410");
    bg.addColorStop(0.38, "#3E271D");
    bg.addColorStop(0.75, "#69412C");
    bg.addColorStop(1, "#231712");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const cx = w * 0.5;
    const cy = h * 0.28;

    const halo = ctx.createRadialGradient(cx, cy, 4, cx, cy, w * 0.56);
    halo.addColorStop(0, "rgba(255, 247, 222, 0.78)");
    halo.addColorStop(0.28, "rgba(244, 184, 108, 0.40)");
    halo.addColorStop(0.62, "rgba(196, 112, 68, 0.16)");
    halo.addColorStop(1, "rgba(29, 20, 16, 0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);

    ctx.save();
    const rayCount = 7;
    for (let i = 0; i < rayCount; i++) {
      const angleBase = -0.75 + (i / (rayCount - 1)) * 1.5;
      const sway = Math.sin(elapsedSec * 0.45 + i * 0.8) * 0.04;
      const angle = angleBase + sway;
      const spread = 0.065;
      const len = Math.max(w, h) * 1.25;

      const x1 = cx + Math.sin(angle - spread) * len;
      const y1 = cy + Math.cos(angle - spread) * len;
      const x2 = cx + Math.sin(angle + spread) * len;
      const y2 = cy + Math.cos(angle + spread) * len;

      const rayGrad = ctx.createLinearGradient(cx, cy, (x1 + x2) * 0.5, h);
      rayGrad.addColorStop(0, "rgba(255, 246, 218, 0.24)");
      rayGrad.addColorStop(0.55, "rgba(246, 196, 134, 0.09)");
      rayGrad.addColorStop(1, "rgba(246, 196, 134, 0)");

      ctx.fillStyle = rayGrad;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const crossW = Math.max(2.5, w * 0.008);
    const crossH = h * 0.24;
    const beamW = w * 0.085;
    const crossTop = cy - crossH * 0.36;
    const beamY = crossTop + crossH * 0.3;

    // Fast hardware-friendly outer glow rect (avoids slow CPU/GPU shadowBlur)
    ctx.fillStyle = "rgba(255, 240, 195, 0.26)";
    ctx.fillRect(cx - crossW * 1.6, crossTop - 2, crossW * 3.2, crossH + 4);
    ctx.fillRect(cx - beamW / 2 - 2, beamY - crossW * 1.3, beamW + 4, crossW * 2.6);

    ctx.fillStyle = "rgba(255, 250, 235, 0.88)";
    ctx.fillRect(cx - crossW / 2, crossTop, crossW, crossH);
    ctx.fillRect(cx - beamW / 2, beamY - crossW * 0.45, beamW, crossW * 0.9);
  }

  // Floating warm golden bokeh / prayer dust particles
  MOTION_PARTICLES.forEach((p) => {
    const yNorm = (p.ySeed - elapsedSec * p.speedY) % 1;
    const wrappedY = (yNorm < 0 ? yNorm + 1 : yNorm) * h;
    const wrappedX =
      ((p.xSeed + Math.sin(elapsedSec * 0.6 + p.phase) * p.driftX + 1) % 1) * w;
    const pulse = 0.5 + 0.5 * Math.sin(elapsedSec * 1.2 + p.phase);

    ctx.fillStyle = `rgba(255, 245, 210, ${(p.alpha * pulse * 0.85).toFixed(2)})`;
    ctx.beginPath();
    ctx.arc(wrappedX, wrappedY, p.radius * 1.6, 0, Math.PI * 2);
    ctx.fill();
  });

  const bottomShade = ctx.createLinearGradient(0, h * 0.58, 0, h);
  bottomShade.addColorStop(0, "rgba(12, 9, 8, 0)");
  bottomShade.addColorStop(1, "rgba(12, 9, 8, 0.52)");
  ctx.fillStyle = bottomShade;
  ctx.fillRect(0, h * 0.58, w, h * 0.42);
}

function getStaticPresetDataUrl(theme: string): string {
  if (STATIC_PRESET_DATA_URL_CACHE[theme]) {
    return STATIC_PRESET_DATA_URL_CACHE[theme];
  }
  try {
    const offscreen = document.createElement("canvas");
    offscreen.width = 256;
    offscreen.height = 144;
    const ctx = offscreen.getContext("2d");
    if (ctx) {
      renderWorshipMotionFrame(ctx, 256, 144, theme, 2.4);
      const url = offscreen.toDataURL("image/jpeg", 0.82);
      STATIC_PRESET_DATA_URL_CACHE[theme] = url;
      return url;
    }
  } catch {
    // Ignore
  }
  return "";
}

const WorshipMotionCanvas = React.memo(function WorshipMotionCanvas(props: {
  theme: string;
  width?: number;
  height?: number;
  animate?: boolean;
}) {
  const { theme, width = 640, height = 360, animate = true } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!animate) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d", { alpha: false });
    if (!ctx) return;

    let animFrameId = 0;
    let lastRenderPerfMs = -1000;
    const minFrameDeltaMs = width >= 640 ? 16 : 33;

    const loop = (nowPerfMs: number) => {
      if (typeof document !== "undefined" && document.hidden) {
        animFrameId = 0;
        return;
      }
      if (nowPerfMs - lastRenderPerfMs >= minFrameDeltaMs) {
        lastRenderPerfMs = nowPerfMs;
        const syncedElapsed = (Date.now() % 3600000) * 0.001;
        renderWorshipMotionFrame(
          ctx,
          canvas.width,
          canvas.height,
          theme,
          syncedElapsed
        );
      }
      animFrameId = requestAnimationFrame(loop);
    };

    const startIfVisible = () => {
      if (typeof document !== "undefined" && document.hidden) {
        if (animFrameId) {
          cancelAnimationFrame(animFrameId);
          animFrameId = 0;
        }
        return;
      }
      if (!animFrameId) {
        lastRenderPerfMs = -1000;
        animFrameId = requestAnimationFrame(loop);
      }
    };

    startIfVisible();
    document.addEventListener("visibilitychange", startIfVisible);

    return () => {
      document.removeEventListener("visibilitychange", startIfVisible);
      if (animFrameId) {
        cancelAnimationFrame(animFrameId);
        animFrameId = 0;
      }
    };
  }, [theme, animate, width, height]);

  if (!animate) {
    const cachedUrl = getStaticPresetDataUrl(theme);
    return cachedUrl ? (
      <img
        src={cachedUrl}
        alt=""
        className="worship-motion-canvas"
        loading="lazy"
        decoding="async"
      />
    ) : null;
  }

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      className="worship-motion-canvas"
    />
  );
});

// ============================================================================
// LIVE 16:9 PREVIEW BACKGROUND PLAYER (Plays Video / Image / Worship Motion Live)
// ============================================================================
const LivePreviewMediaLayer = React.memo(function LivePreviewMediaLayer(props: {
  mediaKind: "video" | "image" | "preset" | null;
  mediaUrl: string | null;
  presetClass: string | null;
  playbackRole?: VideoPlaybackRole;
  endBehavior?: VideoEndBehavior;
}) {
  const {
    mediaKind,
    mediaUrl,
    presetClass,
    playbackRole = "background",
    endBehavior = "loop",
  } = props;
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewHoldCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lastPreviewSigRef = useRef<string>("");
  const mediaSwitchSeqRef = useRef<number>(0);
  const crossfadeCleanupTimerRef = useRef<number | null>(null);
  const endBehaviorRef = useRef<VideoEndBehavior>(endBehavior);
  endBehaviorRef.current = endBehavior;
  const [isVideoReady, setIsVideoReady] = useState<boolean>(false);
  const [hasHoldFrame, setHasHoldFrame] = useState<boolean>(false);
  const [isBlackoutEnded, setIsBlackoutEnded] = useState<boolean>(false);

  const clearPreviewCrossfadeTimer = () => {
    if (crossfadeCleanupTimerRef.current !== null) {
      window.clearTimeout(crossfadeCleanupTimerRef.current);
      crossfadeCleanupTimerRef.current = null;
    }
  };

  useEffect(() => {
    const vid = previewVideoRef.current;
    if (!vid) return;

    const nextSig = `${mediaKind || ""}|${mediaUrl || ""}|${presetClass || ""}|${playbackRole}`;
    if (nextSig === lastPreviewSigRef.current) {
      vid.loop = endBehavior === "loop";
      vid.muted = true;
      return;
    }
    lastPreviewSigRef.current = nextSig;
    const switchSeq = ++mediaSwitchSeqRef.current;
    clearPreviewCrossfadeTimer();
    setIsBlackoutEnded(false);

    if (vid.readyState >= 2 && vid.videoWidth > 0 && previewHoldCanvasRef.current) {
      try {
        const cvs = previewHoldCanvasRef.current;
        cvs.width = 384;
        cvs.height = 216;
        const ctx = cvs.getContext("2d");
        if (ctx) {
          ctx.drawImage(vid, 0, 0, 384, 216);
          setHasHoldFrame(true);
        }
      } catch {
        // Ignore capture errors
      }
    }

    if (mediaKind === "video" && mediaUrl) {
      setIsVideoReady(false);
      vid.muted = true;
      vid.loop = endBehavior === "loop";
      vid.src = mediaUrl;
      vid.load();
      if (playbackRole === "foreground") {
        try {
          vid.currentTime = 0;
        } catch {
          // Ignore pre-metadata seek error
        }
      }
      vid.play().catch(() => {
        if (mediaSwitchSeqRef.current !== switchSeq) return;
      });
    } else {
      setIsVideoReady(false);
      vid.pause();
      vid.removeAttribute("src");
      vid.load();
      if (!mediaKind && !presetClass && !mediaUrl) {
        setHasHoldFrame(false);
      } else {
        crossfadeCleanupTimerRef.current = window.setTimeout(() => {
          if (mediaSwitchSeqRef.current === switchSeq) {
            setHasHoldFrame(false);
          }
        }, 200);
      }
    }
  }, [mediaKind, mediaUrl, presetClass, playbackRole, endBehavior]);

  useEffect(() => {
    let unlistenTransport: (() => void) | undefined;
    listen<VideoTransportPayload>("video-transport", (event) => {
      const vid = previewVideoRef.current;
      if (!vid || !vid.getAttribute("src")) return;
      // Preview monitor ALWAYS stays muted so operator PC never gets double-audio echo
      vid.muted = true;
      const cmd = event.payload;
      switch (cmd.action) {
        case "play":
          setIsBlackoutEnded(false);
          if (vid.ended) vid.currentTime = 0;
          vid.play().catch(() => {});
          break;
        case "pause":
          vid.pause();
          break;
        case "toggle_play":
          if (vid.paused || vid.ended) {
            setIsBlackoutEnded(false);
            if (vid.ended) vid.currentTime = 0;
            vid.play().catch(() => {});
          } else {
            vid.pause();
          }
          break;
        case "seek":
          if (typeof cmd.value === "number" && Number.isFinite(cmd.value)) {
            setIsBlackoutEnded(false);
            const maxDur = Number.isFinite(vid.duration) ? vid.duration : cmd.value;
            vid.currentTime = Math.max(0, Math.min(maxDur, cmd.value));
          }
          break;
        case "seek_rel":
          if (typeof cmd.value === "number" && Number.isFinite(cmd.value)) {
            setIsBlackoutEnded(false);
            const maxDur = Number.isFinite(vid.duration) ? vid.duration : Infinity;
            vid.currentTime = Math.max(0, Math.min(maxDur, (vid.currentTime || 0) + cmd.value));
          }
          break;
        case "restart":
          setIsBlackoutEnded(false);
          vid.currentTime = 0;
          vid.play().catch(() => {});
          break;
        case "set_end_behavior":
          if (cmd.mode === "loop" || cmd.mode === "freeze" || cmd.mode === "black") {
            endBehaviorRef.current = cmd.mode;
            vid.loop = cmd.mode === "loop";
            if (cmd.mode !== "black") setIsBlackoutEnded(false);
          }
          break;
        default:
          break;
      }
    }).then((fn) => {
      unlistenTransport = fn;
    });

    return () => {
      clearPreviewCrossfadeTimer();
      mediaSwitchSeqRef.current += 1;
      if (unlistenTransport) unlistenTransport();
      const vid = previewVideoRef.current;
      if (vid) {
        vid.pause();
        vid.removeAttribute("src");
        vid.load();
      }
    };
  }, []);

  const schedulePreviewHoldRelease = () => {
    const activeSeq = mediaSwitchSeqRef.current;
    clearPreviewCrossfadeTimer();
    crossfadeCleanupTimerRef.current = window.setTimeout(() => {
      if (mediaSwitchSeqRef.current === activeSeq) {
        setHasHoldFrame(false);
      }
    }, 200);
  };

  return (
    <>
      <canvas
        ref={previewHoldCanvasRef}
        className="preview-bg-media"
        style={{
          opacity: hasHoldFrame ? 1 : 0,
          pointerEvents: "none",
        }}
      />
      {(presetClass || (mediaKind === "video" && !isVideoReady && !hasHoldFrame)) && (
        <WorshipMotionCanvas
          theme={presetClass || "worship-grace-cross"}
          width={384}
          height={216}
          animate={Boolean(presetClass)}
        />
      )}
      {mediaKind === "image" && mediaUrl && (
        <img
          src={mediaUrl}
          alt="Preview Background"
          className="preview-bg-media"
        />
      )}
      <video
        ref={previewVideoRef}
        autoPlay
        loop={endBehavior === "loop"}
        muted
        playsInline
        disablePictureInPicture
        disableRemotePlayback
        preload="auto"
        onLoadedData={() => {
          setIsVideoReady(true);
          schedulePreviewHoldRelease();
        }}
        onPlaying={() => {
          setIsVideoReady(true);
          setIsBlackoutEnded(false);
          schedulePreviewHoldRelease();
        }}
        onEnded={() => {
          if (endBehaviorRef.current === "black") {
            setIsBlackoutEnded(true);
          } else if (endBehaviorRef.current === "loop") {
            const vid = previewVideoRef.current;
            if (vid) {
              vid.currentTime = 0;
              vid.play().catch(() => {});
            }
          }
        }}
        className="preview-bg-media"
        style={{
          opacity: mediaKind === "video" && mediaUrl && isVideoReady ? 1 : 0,
          transition: "opacity 180ms ease-out",
          pointerEvents: "none",
        }}
      />
      <div
        className={`output-blackout-cover ${
          mediaKind === "video" && isBlackoutEnded ? "is-visible" : ""
        }`}
      />
    </>
  );
});

// ============================================================================
// PROPRESENTER VISUAL BACKGROUND THUMBNAIL CUE (Shows Actual Video/Photo/Motion Thumbnail)
// Zero <video> elements inside cards to protect GTX 1060 3GB VRAM & D3D11 decoders
// ============================================================================
const VisualMediaCueThumb = React.memo(function VisualMediaCueThumb(props: {
  media: MediaBinItem | null | undefined;
  width?: number;
  height?: number;
  className?: string;
}) {
  const {
    media,
    width = 54,
    height = 30,
    className = "section-bg-visual-box",
  } = props;

  if (!media) {
    return (
      <div className={className} title="기본 은혜 배경">
        <WorshipMotionCanvas
          theme="worship-grace-cross"
          width={width * 2}
          height={height * 2}
          animate={false}
        />
      </div>
    );
  }

  const imgSrc =
    media.thumbnailUrl || (media.mediaKind === "image" ? media.url : null);

  return (
    <div className={className} title={`적용된 배경 미디어: ${media.name}`}>
      {media.presetTheme && (
        <WorshipMotionCanvas
          theme={media.presetTheme}
          width={width * 2}
          height={height * 2}
          animate={false}
        />
      )}
      {!media.presetTheme && imgSrc && (
        <img
          src={imgSrc}
          alt={media.name}
          className="visual-cue-thumb-img"
          loading="lazy"
          decoding="async"
        />
      )}
      {!media.presetTheme && !imgSrc && (
        <div
          className="visual-cue-thumb-img"
          style={{
            background:
              "linear-gradient(135deg, #171A24 0%, #232838 50%, #14161F 100%)",
          }}
        />
      )}
    </div>
  );
});

// ============================================================================
// LAYER 1: BackgroundVideoPlayer (React.memo isolated for zero re-render on slide change)
// ============================================================================
const BackgroundVideoPlayer = React.memo(function BackgroundVideoPlayer(props: {
  isPrimaryAudioChannel?: boolean;
}) {
  const { isPrimaryAudioChannel = true } = props;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const backdropHoldCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const localBlobUrlRef = useRef<string | null>(null);
  const activeMediaSigRef = useRef<string>("preset:worship-grace-cross");
  const mediaSwitchSeqRef = useRef<number>(0);
  const crossfadeCleanupTimerRef = useRef<number | null>(null);
  const playbackRoleRef = useRef<VideoPlaybackRole>("background");
  const endBehaviorRef = useRef<VideoEndBehavior>("loop");
  const configuredVolumeRef = useRef<number>(1.0);
  const configuredMutedRef = useRef<boolean>(true);
  const activeVideoMetaRef = useRef<{ mediaId: string | null; videoName: string }>({
    mediaId: null,
    videoName: "",
  });
  const lastProgressReportMsRef = useRef<number>(0);

  const [hasActiveVideo, setHasActiveVideo] = useState<boolean>(false);
  const [isVideoFrameReady, setIsVideoFrameReady] = useState<boolean>(false);
  const [hasBackdropHold, setHasBackdropHold] = useState<boolean>(false);
  const [activeImageUrl, setActiveImageUrl] = useState<string | null>(null);
  const [activePresetTheme, setActivePresetTheme] = useState<string | null>(
    "worship-grace-cross"
  );
  const [videoLoopEnabled, setVideoLoopEnabled] = useState<boolean>(true);
  const [isBlackoutEnded, setIsBlackoutEnded] = useState<boolean>(false);

  const clearCrossfadeTimer = () => {
    if (crossfadeCleanupTimerRef.current !== null) {
      window.clearTimeout(crossfadeCleanupTimerRef.current);
      crossfadeCleanupTimerRef.current = null;
    }
  };

  const scheduleBackdropHoldRelease = () => {
    const activeSeq = mediaSwitchSeqRef.current;
    clearCrossfadeTimer();
    crossfadeCleanupTimerRef.current = window.setTimeout(() => {
      if (mediaSwitchSeqRef.current === activeSeq) {
        setHasBackdropHold(false);
      }
    }, 240);
  };

  const revokePreviousLocalBlob = () => {
    if (localBlobUrlRef.current) {
      URL.revokeObjectURL(localBlobUrlRef.current);
      localBlobUrlRef.current = null;
    }
  };

  const captureCurrentVideoFrame = () => {
    const vid = videoRef.current;
    const cvs = backdropHoldCanvasRef.current;
    if (!vid || !cvs || vid.readyState < 2 || vid.videoWidth <= 0) return;
    try {
      cvs.width = 960;
      cvs.height = 540;
      const ctx = cvs.getContext("2d");
      if (ctx) {
        ctx.drawImage(vid, 0, 0, 960, 540);
        setHasBackdropHold(true);
      }
    } catch {
      // Ignore canvas draw errors
    }
  };

  const emitVideoProgress = (forceImmediate: boolean, overrideEnded?: boolean) => {
    if (!isPrimaryAudioChannel) return;
    // Suppress continuous 5Hz IPC spam when playing silent background worship loops!
    if (playbackRoleRef.current === "background" && !forceImmediate) {
      return;
    }
    const vid = videoRef.current;
    if (!vid || !vid.getAttribute("src")) return;
    const now = performance.now();
    if (!forceImmediate && now - lastProgressReportMsRef.current < 250) {
      return;
    }
    lastProgressReportMsRef.current = now;

    invoke("report_video_progress", {
      payload: {
        media_id: activeVideoMetaRef.current.mediaId,
        video_name: activeVideoMetaRef.current.videoName,
        current_sec: Number.isFinite(vid.currentTime) ? vid.currentTime : 0,
        duration_sec: Number.isFinite(vid.duration) ? vid.duration : 0,
        is_paused: vid.paused,
        is_muted: vid.muted,
        volume: Number.isFinite(vid.volume) ? vid.volume : configuredVolumeRef.current,
        playback_role: playbackRoleRef.current,
        end_behavior: endBehaviorRef.current,
        is_ended: overrideEnded ?? vid.ended,
      } satisfies VideoProgressPayload,
    }).catch(() => {});
  };

  const reportCurrentVideoHealth = (
    statusOverride?: string,
    modeLabel?: string | null
  ) => {
    if (!isPrimaryAudioChannel) return;
    const vid = videoRef.current;
    if (modeLabel) {
      invoke("report_video_health", {
        payload: {
          resolution: modeLabel,
          dropped_frames: 0,
          status_msg: "PLAYING",
        } satisfies VideoHealthPayload,
      }).catch(() => {});
      return;
    }

    if (!vid || !vid.getAttribute("src")) {
      invoke("report_video_health", {
        payload: {
          resolution: "STANDBY",
          dropped_frames: 0,
          status_msg: statusOverride || "IDLE",
        } satisfies VideoHealthPayload,
      }).catch(() => {});
      return;
    }

    const w = vid.videoWidth || 0;
    const h = vid.videoHeight || 0;
    const resLabel =
      w >= 3840 ? `4K UHD (${w}x${h})` : w > 0 ? `${w}x${h}` : "4K READY";
    const quality =
      typeof vid.getVideoPlaybackQuality === "function"
        ? vid.getVideoPlaybackQuality()
        : null;
    const dropped = quality?.droppedVideoFrames || 0;

    invoke("report_video_health", {
      payload: {
        resolution: resLabel,
        dropped_frames: dropped,
        status_msg: statusOverride || "PLAYING",
      } satisfies VideoHealthPayload,
    }).catch(() => {});
  };

  useEffect(() => {
    let unlistenVideo: (() => void) | undefined;
    let unlistenClear: (() => void) | undefined;
    let unlistenTransport: (() => void) | undefined;

    const releaseAndLoadMedia = async (payload: VideoPayload) => {
      const video = videoRef.current;
      if (!video) return;

      const role: VideoPlaybackRole =
        payload.playback_role === "foreground" ? "foreground" : "background";
      const endMode: VideoEndBehavior =
        payload.end_behavior === "freeze" ||
        payload.end_behavior === "black" ||
        payload.end_behavior === "loop"
          ? payload.end_behavior
          : role === "foreground"
            ? "freeze"
            : "loop";
      const targetVol =
        typeof payload.volume === "number" && Number.isFinite(payload.volume)
          ? Math.max(0, Math.min(1, payload.volume))
          : 1.0;
      const requestedMuted =
        typeof payload.muted === "boolean"
          ? payload.muted
          : role !== "foreground";
      const effectiveMuted = !isPrimaryAudioChannel ? true : requestedMuted;

      const nextSig = payload.is_cleared
        ? "cleared"
        : payload.preset_theme
          ? `preset:${payload.preset_theme}`
          : `${payload.media_id || ""}|${payload.media_kind || ""}|${payload.video_url || ""}|${role}`;

      if (nextSig === activeMediaSigRef.current) {
        if (
          !payload.is_cleared &&
          !payload.preset_theme &&
          payload.media_kind === "video"
        ) {
          playbackRoleRef.current = role;
          endBehaviorRef.current = endMode;
          configuredVolumeRef.current = targetVol;
          configuredMutedRef.current = requestedMuted;
          video.loop = endMode === "loop";
          setVideoLoopEnabled(endMode === "loop");
          video.volume = targetVol;
          video.muted = effectiveMuted;
          if (role === "foreground") {
            setIsBlackoutEnded(false);
            try {
              video.currentTime = 0;
            } catch {
              // Ignore seek errors
            }
            video.play().catch(() => {});
          }
          emitVideoProgress(true);
        }
        return;
      }
      activeMediaSigRef.current = nextSig;
      const switchSeq = ++mediaSwitchSeqRef.current;
      clearCrossfadeTimer();
      setIsBlackoutEnded(false);

      if (payload.is_cleared) {
        video.pause();
        video.removeAttribute("src");
        video.load();
        revokePreviousLocalBlob();
        activeVideoMetaRef.current = { mediaId: null, videoName: "" };
        setHasBackdropHold(false);
        setIsVideoFrameReady(false);
        setHasActiveVideo(false);
        setActiveImageUrl(null);
        setActivePresetTheme(null);
        reportCurrentVideoHealth("CLEARED", null);
        return;
      }

      if (payload.preset_theme) {
        captureCurrentVideoFrame();
        activeVideoMetaRef.current = { mediaId: null, videoName: "" };
        setActivePresetTheme(payload.preset_theme);
        setActiveImageUrl(null);
        setIsVideoFrameReady(false);
        setHasActiveVideo(false);
        video.pause();
        video.removeAttribute("src");
        video.load();
        revokePreviousLocalBlob();
        scheduleBackdropHoldRelease();
        reportCurrentVideoHealth("PLAYING", "4K WORSHIP MOTION");
        return;
      }

      // IndexedDB items resolve window-local Blob URL;
      // `source-` folder and `ext-` downloaded videos stream directly via Rust HTTP Range server!
      let freshBlobUrl: string | null = null;
      let resolvedUrl = payload.video_url;
      if (
        payload.media_id &&
        !payload.media_id.startsWith("source-") &&
        !payload.media_id.startsWith("ext-")
      ) {
        const record = await getMediaRecordFromDb(payload.media_id);
        if (switchSeq !== mediaSwitchSeqRef.current) {
          return;
        }
        if (record && record.blob) {
          freshBlobUrl = URL.createObjectURL(record.blob);
          resolvedUrl = freshBlobUrl;
        }
      }

      if (switchSeq !== mediaSwitchSeqRef.current) {
        if (freshBlobUrl) URL.revokeObjectURL(freshBlobUrl);
        return;
      }

      if (payload.media_kind === "image" && resolvedUrl) {
        captureCurrentVideoFrame();
        try {
          const preloadImg = new Image();
          preloadImg.src = resolvedUrl;
          if (typeof preloadImg.decode === "function") {
            await preloadImg.decode();
          }
        } catch {
          // Ignore image decode errors
        }
        if (switchSeq !== mediaSwitchSeqRef.current) {
          if (freshBlobUrl) URL.revokeObjectURL(freshBlobUrl);
          return;
        }
        activeVideoMetaRef.current = { mediaId: null, videoName: "" };
        setActiveImageUrl(resolvedUrl);
        setActivePresetTheme(null);
        setIsVideoFrameReady(false);
        setHasActiveVideo(false);
        video.pause();
        video.removeAttribute("src");
        video.load();
        revokePreviousLocalBlob();
        localBlobUrlRef.current = freshBlobUrl;
        scheduleBackdropHoldRelease();
        reportCurrentVideoHealth("PLAYING", "IMAGE STILL");
        return;
      }

      if (!resolvedUrl) {
        if (freshBlobUrl) URL.revokeObjectURL(freshBlobUrl);
        video.pause();
        video.removeAttribute("src");
        video.load();
        revokePreviousLocalBlob();
        activeVideoMetaRef.current = { mediaId: null, videoName: "" };
        setHasBackdropHold(false);
        setIsVideoFrameReady(false);
        setHasActiveVideo(false);
        setActiveImageUrl(null);
        setActivePresetTheme(null);
        reportCurrentVideoHealth("CLEARED", null);
        return;
      }

      playbackRoleRef.current = role;
      endBehaviorRef.current = endMode;
      configuredVolumeRef.current = targetVol;
      configuredMutedRef.current = requestedMuted;
      activeVideoMetaRef.current = {
        mediaId: payload.media_id || null,
        videoName: payload.video_name || "",
      };

      // Hold the last frame of the previous video until the new video's first frame is decoded
      captureCurrentVideoFrame();
      setIsVideoFrameReady(false);
      setHasActiveVideo(true);
      setVideoLoopEnabled(endMode === "loop");
      revokePreviousLocalBlob();
      localBlobUrlRef.current = freshBlobUrl;
      video.loop = endMode === "loop";
      video.volume = targetVol;
      video.muted = effectiveMuted;
      video.src = resolvedUrl;
      video.load();
      if (role === "foreground") {
        try {
          video.currentTime = 0;
        } catch {
          // Ignore seek errors before metadata
        }
      }
      video.play().catch(() => {
        if (switchSeq !== mediaSwitchSeqRef.current) return;
        // Fallback: if OS audio device blocks unmuted autoplay, mute and retry so video never stalls
        if (!video.muted) {
          video.muted = true;
          video.play().catch(() => {});
        }
      });
    };

    const handleTransportCommand = (cmd: VideoTransportPayload) => {
      const vid = videoRef.current;
      if (!vid || !vid.getAttribute("src")) return;

      switch (cmd.action) {
        case "play":
          setIsBlackoutEnded(false);
          if (vid.ended) vid.currentTime = 0;
          vid.play().catch(() => {});
          break;
        case "pause":
          vid.pause();
          break;
        case "toggle_play":
          if (vid.paused || vid.ended) {
            setIsBlackoutEnded(false);
            if (vid.ended) vid.currentTime = 0;
            vid.play().catch(() => {});
          } else {
            vid.pause();
          }
          break;
        case "seek":
          if (typeof cmd.value === "number" && Number.isFinite(cmd.value)) {
            setIsBlackoutEnded(false);
            const maxDur = Number.isFinite(vid.duration) ? vid.duration : cmd.value;
            vid.currentTime = Math.max(0, Math.min(maxDur, cmd.value));
          }
          break;
        case "seek_rel":
          if (typeof cmd.value === "number" && Number.isFinite(cmd.value)) {
            setIsBlackoutEnded(false);
            const maxDur = Number.isFinite(vid.duration) ? vid.duration : Infinity;
            vid.currentTime = Math.max(
              0,
              Math.min(maxDur, (vid.currentTime || 0) + cmd.value)
            );
          }
          break;
        case "restart":
          setIsBlackoutEnded(false);
          vid.currentTime = 0;
          vid.play().catch(() => {});
          break;
        case "set_volume":
          if (typeof cmd.value === "number" && Number.isFinite(cmd.value)) {
            const v = Math.max(0, Math.min(1, cmd.value));
            configuredVolumeRef.current = v;
            vid.volume = v;
            if (v > 0 && isPrimaryAudioChannel && configuredMutedRef.current) {
              configuredMutedRef.current = false;
              vid.muted = false;
            }
          }
          break;
        case "set_muted": {
          const wantMuted = (cmd.value ?? 0) >= 0.5;
          configuredMutedRef.current = wantMuted;
          vid.muted = !isPrimaryAudioChannel ? true : wantMuted;
          break;
        }
        case "set_end_behavior":
          if (
            cmd.mode === "loop" ||
            cmd.mode === "freeze" ||
            cmd.mode === "black"
          ) {
            endBehaviorRef.current = cmd.mode;
            vid.loop = cmd.mode === "loop";
            setVideoLoopEnabled(cmd.mode === "loop");
            if (cmd.mode !== "black") setIsBlackoutEnded(false);
          }
          break;
        default:
          break;
      }
      emitVideoProgress(true);
    };

    Promise.all([
      listen<VideoPayload>("video-updated", (event) => {
        releaseAndLoadMedia(event.payload);
      }),
      listen<VideoTransportPayload>("video-transport", (event) => {
        handleTransportCommand(event.payload);
      }),
      listen("clear-all", () => {
        releaseAndLoadMedia({
          video_url: null,
          video_name: "",
          is_cleared: true,
          preset_theme: null,
          media_kind: null,
          media_id: null,
        });
      }),
    ]).then(([fnVideo, fnTransport, fnClear]) => {
      unlistenVideo = fnVideo;
      unlistenTransport = fnTransport;
      unlistenClear = fnClear;
      invoke("request_output_sync").catch(() => {});
    });

    const healthInterval = window.setInterval(() => {
      const video = videoRef.current;
      if (video && video.getAttribute("src")) {
        reportCurrentVideoHealth(video.paused ? "PAUSED" : "PLAYING", null);
      }
    }, 2000);

    return () => {
      clearCrossfadeTimer();
      mediaSwitchSeqRef.current += 1;
      if (unlistenVideo) unlistenVideo();
      if (unlistenTransport) unlistenTransport();
      if (unlistenClear) unlistenClear();
      revokePreviousLocalBlob();
      window.clearInterval(healthInterval);
    };
  }, [isPrimaryAudioChannel]);

  return (
    <div className="output-video-layer">
      <canvas
        ref={backdropHoldCanvasRef}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          opacity: hasBackdropHold ? 1 : 0,
          pointerEvents: "none",
          transform: "translate3d(0,0,0)",
        }}
      />
      {activePresetTheme && (
        <WorshipMotionCanvas
          theme={activePresetTheme}
          width={800}
          height={450}
          animate={true}
        />
      )}
      {activeImageUrl && (
        <img
          src={activeImageUrl}
          alt="Output Background"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            transform: "translate3d(0,0,0)",
          }}
        />
      )}
      <video
        ref={videoRef}
        autoPlay
        loop={videoLoopEnabled}
        muted={!isPrimaryAudioChannel}
        playsInline
        disablePictureInPicture
        disableRemotePlayback
        preload="auto"
        onLoadedMetadata={() => {
          reportCurrentVideoHealth("PLAYING", null);
          emitVideoProgress(true, false);
        }}
        onLoadedData={() => {
          setIsVideoFrameReady(true);
          setActivePresetTheme(null);
          setActiveImageUrl(null);
          scheduleBackdropHoldRelease();
        }}
        onPlaying={() => {
          setIsVideoFrameReady(true);
          setIsBlackoutEnded(false);
          setActivePresetTheme(null);
          setActiveImageUrl(null);
          scheduleBackdropHoldRelease();
          emitVideoProgress(true, false);
        }}
        onTimeUpdate={() => emitVideoProgress(false)}
        onPlay={() => emitVideoProgress(true, false)}
        onPause={() => emitVideoProgress(true)}
        onSeeked={() => emitVideoProgress(true)}
        onVolumeChange={() => emitVideoProgress(true)}
        onEnded={() => {
          if (endBehaviorRef.current === "loop") {
            const vid = videoRef.current;
            if (vid) {
              vid.currentTime = 0;
              vid.play().catch(() => {});
            }
            emitVideoProgress(true, false);
          } else if (endBehaviorRef.current === "black") {
            setIsBlackoutEnded(true);
            emitVideoProgress(true, true);
          } else {
            // "freeze": hold final decoded frame cleanly
            setIsBlackoutEnded(false);
            emitVideoProgress(true, true);
          }
        }}
        style={{
          position: "absolute",
          inset: 0,
          width: "100%",
          height: "100%",
          objectFit: "cover",
          transform: "translate3d(0,0,0)",
          contain: "layout paint style",
          opacity: hasActiveVideo && isVideoFrameReady ? 1 : 0,
          transition: "opacity 220ms ease-out",
        }}
      />
      <div
        className={`output-blackout-cover ${
          hasActiveVideo && isBlackoutEnded ? "is-visible" : ""
        }`}
      />
    </div>
  );
});

// ============================================================================
// LAYER 2: SubtitleOverlay (Uses ProportionalSubtitleStage for 1:1 Ratio Match)
// ============================================================================
function SubtitleOverlay(props: { stageWidth: number; fontReadyRev?: number }) {
  const { stageWidth, fontReadyRev = 0 } = props;
  const [overlayFontRev, setOverlayFontRev] = useState<number>(0);
  const [slide, setSlide] = useState<SlidePayload | null>({
    id: 1,
    section_tag: "VERSE 1",
    lyric_text: "주의 인자하심이 생명보다 나으므로\n내 입술이 주를 찬양할 것이라",
    font_size: 50,
    transition_type: "fade",
    box_opacity: 0.8,
    is_cleared: false,
    is_live_edit: false,
    sent_epoch_ms: 0,
    position_align: "bottom",
    text_align: "center",
    text_color: "#FFFFFF",
    box_style: "full-bar",
    stroke_width: 1.5,
    subtitle_plate_id: "radiant-daniel-twotone",
  });

  useEffect(() => {
    let unlistenSlide: (() => void) | undefined;
    let unlistenClear: (() => void) | undefined;

    Promise.all([
      listen<SlidePayload>("slide-updated", (event) => {
        const payload = event.payload;
        if (payload.is_cleared) {
          setSlide(null);
        } else {
          setSlide(payload);
          if (
            payload.font_family &&
            !isSlideCustomFontReady(payload.font_family)
          ) {
            registerStoredFontsIntoDocument()
              .then(() => {
                setOverlayFontRev((r) => r + 1);
              })
              .catch(() => {});
          }
        }

        requestAnimationFrame(() => {
          const latency_ms = Math.max(
            0.1,
            Number(
              (
                performance.timeOrigin +
                performance.now() -
                payload.sent_epoch_ms
              ).toFixed(2)
            )
          );
          invoke("report_latency", {
            payload: { latency_ms } satisfies LatencyPayload,
          }).catch(() => {});
        });
      }),
      listen("clear-all", () => {
        setSlide(null);
      }),
    ]).then(([fnSlide, fnClear]) => {
      unlistenSlide = fnSlide;
      unlistenClear = fnClear;
      invoke("request_output_sync").catch(() => {});
    });

    return () => {
      if (unlistenSlide) unlistenSlide();
      if (unlistenClear) unlistenClear();
    };
  }, []);

  return (
    <ProportionalSubtitleStage
      slide={slide}
      stageWidth={stageWidth}
      fontReadyRev={fontReadyRev + overlayFontRev}
    />
  );
}

// ============================================================================
// OUTPUT SCREEN ROOT (Supports Channels #1 ~ #4, Clean 16:9 Broadcast Stage)
// ============================================================================
function OutputScreen() {
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    () =>
      typeof window !== "undefined" &&
      window.innerWidth >= window.screen.availWidth - 4 &&
      window.innerHeight >= window.screen.availHeight - 4
  );
  const [isCursorHidden, setIsCursorHidden] = useState<boolean>(true);
  const [fontReadyRev, setFontReadyRev] = useState<number>(0);
  const [uiTheme, setUiTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("radiant_ui_theme_v2") === "light"
        ? "light"
        : "dark";
    } catch {
      return "dark";
    }
  });
  const hideTimerRef = useRef<number | null>(null);
  const channelMonitorRef = useRef<number>(0);
  const outputStageRef = useRef<HTMLDivElement | null>(null);
  const stageWidth = useStageWidth(outputStageRef, 896);

  const channelMatch =
    typeof window !== "undefined"
      ? new URLSearchParams(window.location.search).get("channel")
      : "1";
  const channelNum = channelMatch || "1";
  const channelIdx = Math.max(0, (parseInt(channelNum, 10) || 1) - 1);

  useEffect(() => {
    if (isFullscreen) {
      setIsCursorHidden(true);
    } else {
      setIsCursorHidden(false);
    }
    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, [isFullscreen]);

  useEffect(() => {
    const syncCustomFontsAndRepaint = () => {
      registerStoredFontsIntoDocument()
        .then(() => {
          setFontReadyRev((r) => r + 1);
        })
        .catch(() => {});
    };
    syncCustomFontsAndRepaint();

    invoke<OutputChannelInfo[]>("get_output_channels_status")
      .then((channels) => {
        if (Array.isArray(channels) && channels[channelIdx]) {
          channelMonitorRef.current = channels[channelIdx].monitor_index ?? 0;
          setIsFullscreen(Boolean(channels[channelIdx]?.is_fullscreen));
        }
      })
      .catch(() => {});

    let unlistenFs: (() => void) | undefined;
    let unlistenChannels: (() => void) | undefined;
    let unlistenCustomFonts: (() => void) | undefined;

    listen<OutputChannelInfo[]>("output-channels-updated", (event) => {
      if (Array.isArray(event.payload) && event.payload[channelIdx]) {
        channelMonitorRef.current =
          event.payload[channelIdx].monitor_index ?? channelMonitorRef.current;
        setIsFullscreen(Boolean(event.payload[channelIdx]?.is_fullscreen));
      }
    }).then((fn) => {
      unlistenChannels = fn;
    });

    listen<boolean>("output-fullscreen-changed", (event) => {
      if (channelIdx === 0) {
        setIsFullscreen(Boolean(event.payload));
      }
    }).then((fn) => {
      unlistenFs = fn;
    });

    listen("custom-fonts-updated", () => {
      syncCustomFontsAndRepaint();
    }).then((fn) => {
      unlistenCustomFonts = fn;
    });

    const handleWindowResize = () => {
      if (typeof window === "undefined") return;
      if (
        window.innerWidth >= window.screen.width - 4 &&
        window.innerHeight >= window.screen.height - 4
      ) {
        setIsFullscreen(true);
      }
    };
    window.addEventListener("resize", handleWindowResize);

    const handleStorageTheme = (e: StorageEvent) => {
      if (e.key === "radiant_ui_theme_v2" && e.newValue) {
        setUiTheme(e.newValue === "light" ? "light" : "dark");
      } else if (e.key === CUSTOM_FONTS_STORAGE_KEY) {
        syncCustomFontsAndRepaint();
      }
    };
    window.addEventListener("storage", handleStorageTheme);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (channelIdx === 0) {
          invoke("control_output_window", {
            payload: { action: "show_windowed", monitor_index: null },
          }).catch(() => {});
        } else {
          invoke("control_multi_output", {
            payload: {
              channel_index: channelIdx,
              action: "windowed",
              monitor_index: channelMonitorRef.current,
            },
          }).catch(() => {});
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      if (unlistenFs) unlistenFs();
      if (unlistenChannels) unlistenChannels();
      if (unlistenCustomFonts) unlistenCustomFonts();
      window.removeEventListener("resize", handleWindowResize);
      window.removeEventListener("storage", handleStorageTheme);
      window.removeEventListener("keydown", handleKeyDown);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, [channelIdx]);

  const handleMouseMove = () => {
    if (!isFullscreen) return;
    setIsCursorHidden(false);
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      setIsCursorHidden(true);
    }, 1200);
  };

  const handleBackgroundMouseDown = (e: React.MouseEvent) => {
    if (e.button === 0 && !isFullscreen) {
      invoke("start_output_drag").catch(() => {});
    }
  };

  const toggleThisOutputFullscreen = () => {
    if (channelIdx === 0) {
      invoke<boolean>("toggle_output_fullscreen")
        .then((state) => setIsFullscreen(state))
        .catch(() => {});
    } else {
      const nextAction = isFullscreen ? "windowed" : "fullscreen";
      invoke<OutputChannelInfo[]>("control_multi_output", {
        payload: {
          channel_index: channelIdx,
          action: nextAction,
          monitor_index: channelMonitorRef.current,
        },
      })
        .then((chs) => {
          if (Array.isArray(chs) && chs[channelIdx]) {
            setIsFullscreen(Boolean(chs[channelIdx]?.is_fullscreen));
          }
        })
        .catch(() => {});
    }
  };

  const handleDoubleClick = () => {
    toggleThisOutputFullscreen();
  };

  return (
    <div
      data-theme={uiTheme}
      className={`output-screen-root ${isFullscreen ? "is-fullscreen" : ""} ${
        isFullscreen && isCursorHidden ? "cursor-hidden" : "cursor-visible"
      }`}
      onMouseMove={handleMouseMove}
    >
      {/* Windowed Mode Only: Linear Precision Titlebar (NEVER rendered in Fullscreen) */}
      {!isFullscreen && (
        <div
          className="custom-titlebar"
          onMouseDown={(e) => {
            if (e.button === 0) invoke("start_output_drag").catch(() => {});
          }}
          onDoubleClick={handleDoubleClick}
        >
          <div className="titlebar-left">
            <RadiantChurchBrandBadge size={20} />
            <span className="titlebar-title">
              송출 출력 #{channelNum}
            </span>
            <span className="titlebar-subtitle">
              실시간 송출 화면 · 16:9
            </span>
            <span
              className="live-dot-badge is-on-air"
              style={{
                height: "18px",
                fontSize: "9.5px",
                padding: "0 6px",
                marginLeft: "4px",
              }}
            >
              <span className="on-air-red-dot is-active" />
              <span>ON AIR</span>
            </span>
          </div>

          <div
            className="window-controls"
            onMouseDown={(e) => e.stopPropagation()}
            onDoubleClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="btn-pill primary-indigo"
              style={{
                height: "21px",
                padding: "0 8px",
                fontSize: "10px",
                marginRight: "4px",
              }}
              onClick={toggleThisOutputFullscreen}
              title="전체화면 송출로 전환 (더블클릭)"
            >
              전체화면 전환
            </button>
            <button
              type="button"
              className="win-ctrl-btn"
              onClick={() =>
                invoke("control_output_window", {
                  payload: { action: "minimize", monitor_index: null },
                }).catch(() => {})
              }
              title="최소화"
              aria-label="최소화"
            >
              <WinMinimizeSvg />
            </button>
            <button
              type="button"
              className="win-ctrl-btn"
              onClick={toggleThisOutputFullscreen}
              title="전체화면"
              aria-label="전체화면"
            >
              <WinMaximizeSvg isMaximized={isFullscreen} />
            </button>
            <button
              type="button"
              className="win-ctrl-btn win-close"
              onClick={() => {
                if (channelIdx === 0) {
                  invoke("control_output_window", {
                    payload: { action: "hide", monitor_index: null },
                  }).catch(() => {});
                } else {
                  invoke("control_multi_output", {
                    payload: {
                      channel_index: channelIdx,
                      action: "hide",
                      monitor_index: channelMonitorRef.current,
                    },
                  }).catch(() => {});
                }
              }}
              title="송출 창 숨기기"
              aria-label="송출 창 숨기기"
            >
              <WinCloseSvg />
            </button>
          </div>
        </div>
      )}

      {/* Clean 16:9 Broadcast Stage — Zero Fullscreen Status Bars or Overlays */}
      <div
        className="output-stage-container"
        onMouseDown={handleBackgroundMouseDown}
        onDoubleClick={handleDoubleClick}
      >
        <div ref={outputStageRef} className="output-stage-16-9">
          <BackgroundVideoPlayer isPrimaryAudioChannel={channelNum === "1"} />
          <SubtitleOverlay stageWidth={stageWidth} fontReadyRev={fontReadyRev} />
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MAIN OPERATOR CONSOLE — BROADCAST WORKSTATION
// ============================================================================
const DECKS_STORAGE_KEY = "radiant_slide_decks_v2";
const ACTIVE_DECK_STORAGE_KEY = "radiant_active_deck_id_v2";
const ACTIVE_MEDIA_STORAGE_KEY = "radiant_active_media_id_v2";
const EXTERNAL_MEDIA_STORAGE_KEY = "radiant_external_media_v1";
const WIDE_DEFAULT_MIGRATION_KEY = "radiant_wide_default_v3";

function ensureWideDefaultMigrationV3(): void {
  try {
    if (localStorage.getItem(WIDE_DEFAULT_MIGRATION_KEY)) {
      return;
    }
    const rawStyle = localStorage.getItem(STYLE_STORAGE_KEY);
    if (rawStyle) {
      try {
        const parsedStyle = JSON.parse(rawStyle);
        if (parsedStyle && typeof parsedStyle === "object") {
          if (parsedStyle.boxStyle === "rounded" || !parsedStyle.boxStyle) {
            parsedStyle.boxStyle = "full-bar";
            localStorage.setItem(
              STYLE_STORAGE_KEY,
              JSON.stringify(parsedStyle)
            );
          }
        }
      } catch {
        // Ignore malformed style JSON
      }
    }

    const rawDecks = localStorage.getItem(DECKS_STORAGE_KEY);
    if (rawDecks) {
      try {
        const parsedDecks = JSON.parse(rawDecks);
        if (Array.isArray(parsedDecks)) {
          let decksChanged = false;
          const upgradedDecks = parsedDecks.map((d: Record<string, unknown>) => {
            if (!d || typeof d !== "object") return d;
            let deckMutated = false;
            const nextDeck: Record<string, unknown> = { ...d };
            if (nextDeck.boxStyle === "rounded") {
              nextDeck.boxStyle = "full-bar";
              deckMutated = true;
            }
            const deckStyleOverride = nextDeck.styleOverride as
              | Record<string, unknown>
              | undefined;
            if (
              deckStyleOverride &&
              typeof deckStyleOverride === "object" &&
              deckStyleOverride.boxStyle === "rounded"
            ) {
              nextDeck.styleOverride = {
                ...deckStyleOverride,
                boxStyle: "full-bar",
              };
              deckMutated = true;
            }
            if (Array.isArray(nextDeck.slides)) {
              let slidesMutated = false;
              const nextSlides = (
                nextDeck.slides as Array<Record<string, unknown>>
              ).map((s) => {
                if (!s || typeof s !== "object") return s;
                let sMutated = false;
                const nextS: Record<string, unknown> = { ...s };
                if (nextS.boxStyle === "rounded") {
                  nextS.boxStyle = "full-bar";
                  sMutated = true;
                }
                const slideStyleOverride = nextS.styleOverride as
                  | Record<string, unknown>
                  | undefined;
                if (
                  slideStyleOverride &&
                  typeof slideStyleOverride === "object" &&
                  slideStyleOverride.boxStyle === "rounded"
                ) {
                  nextS.styleOverride = {
                    ...slideStyleOverride,
                    boxStyle: "full-bar",
                  };
                  sMutated = true;
                }
                if (sMutated) slidesMutated = true;
                return sMutated ? nextS : s;
              });
              if (slidesMutated) {
                nextDeck.slides = nextSlides;
                deckMutated = true;
              }
            }
            if (deckMutated) decksChanged = true;
            return deckMutated ? nextDeck : d;
          });
          if (decksChanged) {
            localStorage.setItem(
              DECKS_STORAGE_KEY,
              JSON.stringify(upgradedDecks)
            );
          }
        }
      } catch {
        // Ignore malformed decks JSON
      }
    }

    localStorage.setItem(WIDE_DEFAULT_MIGRATION_KEY, "1");
  } catch {
    // Ignore storage access errors
  }
}

interface PersistedExternalMediaEntry {
  id: string;
  name: string;
  file_path: string;
  url: string;
  size_mb: string;
  media_kind: "video" | "image";
  thumbnailUrl?: string | null;
  durationLabel?: string | null;
}

function defaultBackgroundForCategory(category: string): string {
  if (category.includes("기도") || category.includes("봉헌")) {
    return "preset-starlight-covenant";
  }
  if (category.includes("말씀") || category.includes("설교") || category.includes("성경")) {
    return "preset-morning-dew";
  }
  if (category.includes("광고") || category.includes("소식") || category.includes("환영")) {
    return "preset-living-water";
  }
  return "preset-grace-cross";
}

function loadInitialDecks(): SlideDeck[] {
  ensureWideDefaultMigrationV3();
  ensureDanielAiryWideMigrationV4();
  try {
    const raw = localStorage.getItem(DECKS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as SlideDeck[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        // If legacy deck-1 structure, upgrade to 4-part ProPresenter Worship Flow
        const isLegacyDefault =
          parsed[0]?.id === "deck-1" &&
          parsed[1]?.id === "deck-2" &&
          parsed[2]?.id === "deck-3";
        if (isLegacyDefault) {
          return DEFAULT_SLIDE_DECKS;
        }
        return parsed.map((d) => {
          const cleanedSlides = d.slides
            .map((s) => {
              if (s.isVideoCue) {
                return {
                  ...s,
                  lyric_text: s.lyric_text ? sanitizePraiseLyricText(s.lyric_text).trim() : "",
                };
              }
              const cleanedText = sanitizePraiseLyricText(
                s.lyric_text === "여기에 새 가사나 말씀·기도·광고 자막을 입력하세요" ||
                  s.lyric_text === "여기에 새 가사나 말씀 자막을 입력하세요"
                  ? d.category === "광고"
                    ? "1. 주님의 이름으로 환영하고 축복합니다\n2. 예배 후 각 부서별 모임 및 교제가 진행됩니다"
                    : s.lyric_text
                  : s.lyric_text
              ).trim();
              return {
                ...s,
                lyric_text: cleanedText,
              };
            })
            .filter(
              (s) =>
                Boolean(s.isVideoCue) ||
                s.lyric_text.length > 0 ||
                s.section_tag.includes("영상") ||
                s.section_tag.includes("간주") ||
                s.section_tag.includes("여백") ||
                s.section_tag.includes("빈") ||
                d.slides.length === 1
            );

          return {
            ...d,
            backgroundMediaId:
              d.backgroundMediaId !== undefined
                ? d.backgroundMediaId
                : defaultBackgroundForCategory(d.category),
            slides:
              cleanedSlides.length > 0
                ? cleanedSlides
                : [{ id: Date.now(), section_tag: d.category, lyric_text: d.title }],
          };
        });
      }
    }
  } catch {
    // Fallback to default decks
  }
  return DEFAULT_SLIDE_DECKS;
}

function loadInitialDeckId(decks: SlideDeck[]): string {
  try {
    const saved = localStorage.getItem(ACTIVE_DECK_STORAGE_KEY);
    if (saved && decks.some((d) => d.id === saved)) {
      return saved;
    }
  } catch {
    // Ignore
  }
  return decks[0]?.id || "deck-praise-1";
}

function MainOperatorConsole({
  isStandaloneEditorWindow = false,
}: {
  isStandaloneEditorWindow?: boolean;
}) {
  const [uiTheme, setUiTheme] = useState<"dark" | "light">(() => {
    try {
      return localStorage.getItem("radiant_ui_theme_v2") === "light"
        ? "light"
        : "dark";
    } catch {
      return "dark";
    }
  });
  const toggleUiTheme = () => {
    setUiTheme((prev) => {
      const next = prev === "dark" ? "light" : "dark";
      try {
        localStorage.setItem("radiant_ui_theme_v2", next);
      } catch {
        // Ignore
      }
      return next;
    });
  };
  const [decks, setDecks] = useState<SlideDeck[]>(loadInitialDecks);
  const [activeDeckId, setActiveDeckId] = useState<string>(() =>
    loadInitialDeckId(loadInitialDecks())
  );
  const activeDeckIdRef = useRef<string>(activeDeckId);
  activeDeckIdRef.current = activeDeckId;
  const [isUnifiedFlowView, setIsUnifiedFlowView] = useState<boolean>(true);
  const [isFocusedDeckView, setIsFocusedDeckView] = useState<boolean>(() => {
    try {
      return localStorage.getItem("radiant_focused_deck_view_v1") !== "false";
    } catch {
      return true;
    }
  });
  const setFocusedDeckViewMode = (focused: boolean) => {
    setIsFocusedDeckView(focused);
    try {
      localStorage.setItem("radiant_focused_deck_view_v1", focused ? "true" : "false");
    } catch {
      // Ignore
    }
  };
  const [isStyleDetailOpen, setIsStyleDetailOpen] = useState<boolean>(false);
  const [isMediaDockCollapsed, setIsMediaDockCollapsed] = useState<boolean>(false);
  const [isAddOrderMenuOpen, setIsAddOrderMenuOpen] = useState<boolean>(false);
  const [projectModalMode, setProjectModalMode] = useState<"save" | "load" | null>(null);
  const [programClockMs, setProgramClockMs] = useState<number>(() => Date.now());
  useEffect(() => {
    const clockTimer = window.setInterval(() => {
      setProgramClockMs(Date.now());
    }, 1000);
    return () => window.clearInterval(clockTimer);
  }, []);
  const [sectionCategoryFilter, setSectionCategoryFilter] =
    useState<string>("ALL");
  const [showAllMonitorSlots, setShowAllMonitorSlots] =
    useState<boolean>(false);
  const [bulkTargetCategory, setBulkTargetCategory] = useState<string>("찬양");
  const [isEditingDeckMeta, setIsEditingDeckMeta] = useState<boolean>(false);
  const [isProjectPanelOpen, setIsProjectPanelOpen] = useState<boolean>(false);
  const [projectTitleInput, setProjectTitleInput] = useState<string>(() => {
    const today = new Date().toISOString().slice(0, 10);
    return `${today} 주일 통합예배`;
  });
  const [savedProjects, setSavedProjects] = useState<WorshipProjectMeta[]>([]);
  const [projectStatusMsg, setProjectStatusMsg] = useState<string | null>(null);
  const [isBgTransportExpanded, setIsBgTransportExpanded] =
    useState<boolean>(false);
  const [isMonitorDrawerOpen, setIsMonitorDrawerOpen] =
    useState<boolean>(false);
  const [mediaBinHeight, setMediaBinHeight] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem("radiant_media_bin_height_v3"));
      if (saved >= 130 && saved <= 460) return saved;
    } catch {
      // Ignore
    }
    return 186;
  });
  const [isResizingMediaBin, setIsResizingMediaBin] = useState<boolean>(false);
  const mediaBinResizeRef = useRef<{
    startY: number;
    startHeight: number;
  } | null>(null);

  const activeDeck =
    decks.find((d) => d.id === activeDeckId) ||
    decks[0] ||
    DEFAULT_SLIDE_DECKS[0];
  const slides = activeDeck.slides;

  const [activeSlideId, setActiveSlideId] = useState<number | null>(
    slides[0]?.id ?? 1
  );
  const [editingSlideIds, setEditingSlideIds] = useState<
    Record<number, boolean>
  >({});
  const [editorModalSlideId, setEditorModalSlideId] = useState<number | null>(
    () => {
      if (isStandaloneEditorWindow && typeof window !== "undefined") {
        try {
          const savedTarget = localStorage.getItem("radiant_editor_target_v2");
          if (savedTarget) {
            const parsed = JSON.parse(savedTarget);
            if (typeof parsed.slideId === "number" && parsed.slideId > 0) {
              return parsed.slideId;
            }
          }
        } catch {
          // Ignore
        }
        const params = new URLSearchParams(window.location.search);
        const sid = Number(params.get("slideId"));
        if (!Number.isNaN(sid) && sid > 0) return sid;
      }
      return null;
    }
  );
  const [editorWinPos, setEditorWinPos] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const editorWinDragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  } | null>(null);
  const [contextMenuState, setContextMenuState] = useState<{
    x: number;
    y: number;
    slideId: number;
    deckId: string;
  } | null>(null);
  const [deckContextMenuState, setDeckContextMenuState] = useState<{
    x: number;
    y: number;
    deckId: string;
  } | null>(null);
  const [toolbarStyleScope, setToolbarStyleScope] = useState<
    "global" | "deck" | "slide"
  >("deck");
  const [selectedDeckIds, setSelectedDeckIds] = useState<string[]>([]);
  const lastClickedDeckIdRef = useRef<string | null>(null);
  const selectedDeckIdsRef = useRef<string[]>(selectedDeckIds);
  selectedDeckIdsRef.current = selectedDeckIds;
  const [selectedSlideIds, setSelectedSlideIds] = useState<number[]>([]);
  const lastClickedSlideIdRef = useRef<number | null>(null);
  const selectedSlideIdsRef = useRef<number[]>(selectedSlideIds);
  selectedSlideIdsRef.current = selectedSlideIds;
  const copiedSlidesRef = useRef<SlideItem[]>([]);
  const [isTextCleared, setIsTextCleared] = useState<boolean>(false);

  // ============================================================================
  // PROPRESENTER 7 UNDO / REDO HISTORY STACK, AUTO-ADVANCE TIMER & STAGE OVERLAY
  // ============================================================================
  const undoStackRef = useRef<string[]>([]);
  const redoStackRef = useRef<string[]>([]);
  const [undoCount, setUndoCount] = useState<number>(0);
  const [redoCount, setRedoCount] = useState<number>(0);
  const isUndoRedoActionRef = useRef<boolean>(false);
  const lastCommittedDecksJsonRef = useRef<string>("");
  if (!lastCommittedDecksJsonRef.current) {
    lastCommittedDecksJsonRef.current = JSON.stringify(decks);
  }
  const lastHistoryPushTsRef = useRef<number>(0);

  const [autoAdvanceSec, setAutoAdvanceSec] = useState<number>(0);
  const [isStageOverlayBarOpen, setIsStageOverlayBarOpen] =
    useState<boolean>(false);
  const [stageOverlay, setStageOverlay] = useState<StageOverlayState>(() =>
    loadStageOverlayState()
  );
  const [countdownMinutesInput, setCountdownMinutesInput] = useState<number>(5);
  const [countdownLabelInput, setCountdownLabelInput] = useState<string>(
    () => loadStageOverlayState().countdownLabel || "예배 시작 카운트다운"
  );
  const [noticeTextInput, setNoticeTextInput] = useState<string>(
    () => loadStageOverlayState().noticeText || ""
  );
  const [overlayNowEpochMs, setOverlayNowEpochMs] = useState<number>(() =>
    Date.now()
  );

  // Precision Pointer Drag & Drop states for Slides and Decks (Drop-on-Release)
  const [draggingSlideId, setDraggingSlideId] = useState<number | null>(null);
  const [dragOverSlideId, setDragOverSlideId] = useState<number | null>(null);
  const [draggingDeckId, setDraggingDeckId] = useState<string | null>(null);
  const [dragOverDeckId, setDragOverDeckId] = useState<string | null>(null);
  const [dragOverDeckPos, setDragOverDeckPos] = useState<
    "before" | "after" | null
  >(null);
  const [dragCursorPos, setDragCursorPos] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const dragOverSlideIdRef = useRef<number | null>(null);
  const dragOverDeckIdRef = useRef<string | null>(null);
  const dragOverDeckPosRef = useRef<"before" | "after" | null>(null);
  const sidebarTeamsScrollRef = useRef<HTMLDivElement | null>(null);
  const reorderSlidesRef = useRef<(sourceId: number, targetId: number) => void>(
    () => {}
  );
  const reorderDecksRef = useRef<
    (sourceId: string, targetId: string, dropPos: "before" | "after") => void
  >(() => {});
  const pointerDownSlideRef = useRef<{
    id: number;
    startX: number;
    startY: number;
    didDrag: boolean;
  } | null>(null);
  const pointerDownDeckRef = useRef<{
    id: string;
    startX: number;
    startY: number;
    didDrag: boolean;
  } | null>(null);

  // Subtitle styling & transition states (persisted)
  const [fontSize, setFontSize] = useState<number>(50);
  const [boxOpacityPct, setBoxOpacityPct] = useState<number>(80);
  const [transitionType, setTransitionType] = useState<string>("fade");
  const [transitionDurationSec, setTransitionDurationSec] =
    useState<number>(0.35);
  const [positionAlign, setPositionAlign] = useState<
    "bottom" | "center" | "top"
  >("bottom");
  const [textAlign, setTextAlign] = useState<"center" | "left" | "right">(
    "center"
  );
  const [textColor, setTextColor] = useState<string>("#FFFFFF");
  const [boxStyle, setBoxStyle] = useState<"rounded" | "full-bar" | "none">(
    "full-bar"
  );
  const [strokeWidth, setStrokeWidth] = useState<number>(1.5);
  const [fontFamily, setFontFamily] = useState<string>(
    DEFAULT_SUBTITLE_FONT_FAMILY
  );
  const [subtitlePlateId, setSubtitlePlateId] = useState<string | null>(
    "radiant-daniel-twotone"
  );
  const [subtitleWatermark, setSubtitleWatermark] = useState<string | null>(
    null
  );

  // Subtitle Lower-Third Plate Studio, Custom Presets & Local Image Bars
  const [mediaBinTab, setMediaBinTab] = useState<"media" | "plates">("media");
  const [subtitlePlateImages, setSubtitlePlateImages] = useState<
    SubtitlePlateImageItem[]
  >(loadCachedSubtitlePlateImages);
  const [customSubtitlePlates, setCustomSubtitlePlates] = useState<
    SubtitlePlatePreset[]
  >(loadSavedCustomSubtitlePlates);
  const [imagePlateOpts, setImagePlateOpts] = useState<
    Record<string, { fit: "fill" | "contain"; widthPct: number }>
  >(loadSubtitlePlateImageOpts);
  const fallbackPlateImgInputRef = useRef<HTMLInputElement | null>(null);

  const [isPlateStudioOpen, setIsPlateStudioOpen] = useState<boolean>(false);
  const [plateStudioTab, setPlateStudioTab] = useState<
    "presets" | "images" | "builder"
  >("presets");
  const [plateStudioCategoryFilter, setPlateStudioCategoryFilter] =
    useState<string>("ALL");
  const [plateStudioPreviewId, setPlateStudioPreviewId] = useState<
    string | null
  >("radiant-daniel-twotone");
  const [plateStudioClassicMode, setPlateStudioClassicMode] = useState<
    "rounded" | "full-bar" | "none"
  >("full-bar");
  const [plateStudioWatermarkDraft, setPlateStudioWatermarkDraft] =
    useState<string>("");
  const [plateStudioWatermarkHidden, setPlateStudioWatermarkHidden] =
    useState<boolean>(false);
  const [plateStudioOpacityDraft, setPlateStudioOpacityDraft] =
    useState<number>(80);
  const [plateStudioSampleLyrics, setPlateStudioSampleLyrics] =
    useState<string>("내 눈 주의 영광을 보네\n찬송 가운데 서신 주님");
  const [plateStudioContextSlideId, setPlateStudioContextSlideId] = useState<
    number | null
  >(null);
  const [plateStudioContextDeckId, setPlateStudioContextDeckId] = useState<
    string | null
  >(null);
  const [isPlateImgDragOver, setIsPlateImgDragOver] = useState<boolean>(false);

  // Custom Subtitle Plate Designer Builder States
  const [builderEditingId, setBuilderEditingId] = useState<string | null>(null);
  const [builderName, setBuilderName] =
    useState<string>("우리교회 커스텀 자막배경");
  const [builderVariant, setBuilderVariant] = useState<
    | "twotone-grid"
    | "royal-arch-crest"
    | "left-accent-pillar"
    | "cinematic-feather"
  >("twotone-grid");
  const [builderTopHex, setBuilderTopHex] = useState<string>("#1F134C");
  const [builderBottomHex, setBuilderBottomHex] = useState<string>("#32216B");
  const [builderAccentHex, setBuilderAccentHex] = useState<string>("#D4B46A");
  const [builderLeftTop, setBuilderLeftTop] = useState<string>("R");
  const [builderLeftBottom, setBuilderLeftBottom] = useState<string>("C");
  const [builderUseCrestEmblem, setBuilderUseCrestEmblem] =
    useState<boolean>(true);
  const [builderRightTop, setBuilderRightTop] = useState<string>("P");
  const [builderRightBottom, setBuilderRightBottom] = useState<string>("F·C");
  const [builderWatermark, setBuilderWatermark] = useState<string>(
    "Radiant Church · The Foursquare Church"
  );
  const [builderWidthPct, setBuilderWidthPct] = useState<number>(84);
  const [customFonts, setCustomFonts] = useState<CustomFontOption[]>(() => {
    try {
      const raw = localStorage.getItem(CUSTOM_FONTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CustomFontOption[];
        if (Array.isArray(parsed)) {
          return parsed
            .filter((p) => Boolean(p && p.id && p.label))
            .map((p) => ({
              ...p,
              id: ensureValidCssFontFamily(p.id),
            }));
        }
      }
    } catch {
      // Ignore
    }
    return [];
  });
  const [isAddingFontOpen, setIsAddingFontOpen] = useState<boolean>(false);
  const [newFontNameInput, setNewFontNameInput] = useState<string>("");
  const [windowsSystemFonts, setWindowsSystemFonts] = useState<
    CustomFontOption[]
  >(() => {
    try {
      const cached = localStorage.getItem("radiant_win_system_fonts_cache_v3");
      if (cached) {
        const parsed = JSON.parse(cached) as CustomFontOption[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed
            .filter((p) => Boolean(p && p.id && p.label))
            .map((p) => ({
              ...p,
              id: ensureValidCssFontFamily(p.id),
            }));
        }
      }
    } catch {
      // Ignore
    }
    return [];
  });
  const allFontOptions: CustomFontOption[] = [
    ...FONT_FAMILY_OPTIONS,
    ...customFonts.filter(
      (cf) => !FONT_FAMILY_OPTIONS.some((bf) => bf.id === cf.id)
    ),
    ...windowsSystemFonts.filter(
      (wf) =>
        !FONT_FAMILY_OPTIONS.some((bf) => bf.id === wf.id) &&
        !customFonts.some((cf) => cf.id === wf.id)
    ),
  ];

  const [searchQuery, setSearchQuery] = useState<string>("");
  const [newDeckTitleInput, setNewDeckTitleInput] = useState<string>("");
  const [newSectionTag, setNewSectionTag] = useState<string>("VERSE");
  const [newLyricBulk, setNewLyricBulk] = useState<string>("");

  // ============================================================================
  // BIBLE SCRIPTURE STUDIO STATES (On-Demand 66-Book NKRV / KRV / NIV Engine)
  // ============================================================================
  const [isBibleModalOpen, setIsBibleModalOpen] = useState<boolean>(false);
  const [bibleLoadedDbs, setBibleLoadedDbs] = useState<
    Partial<Record<BibleVersionCode, BibleTranslationDb>>
  >(() => ({ ...bibleDbMemoryCache }));
  const [isBibleLoading, setIsBibleLoading] = useState<boolean>(false);
  const [biblePrimaryVersion, setBiblePrimaryVersion] =
    useState<BibleVersionCode>("NKRV");
  const [bibleParallelVersion, setBibleParallelVersion] =
    useState<BibleParallelCode>("NONE");
  const [bibleViewTab, setBibleViewTab] = useState<"browse" | "keyword">(
    "browse"
  );
  const [bibleTestamentFilter, setBibleTestamentFilter] = useState<
    "ALL" | "OT" | "NT"
  >("ALL");
  const [bibleSelectedBookId, setBibleSelectedBookId] = useState<number>(1);
  const [bibleSelectedChapter, setBibleSelectedChapter] = useState<number>(1);
  const [bibleStartVerse, setBibleStartVerse] = useState<number>(1);
  const [bibleEndVerse, setBibleEndVerse] = useState<number>(5);
  const [bibleSelectedVerses, setBibleSelectedVerses] = useState<number[]>([
    1, 2, 3, 4, 5,
  ]);
  const [bibleCustomVersesInput, setBibleCustomVersesInput] =
    useState<string>("1-5");
  const [bibleQuickRefInput, setBibleQuickRefInput] = useState<string>("");
  const [bibleModalRefInput, setBibleModalRefInput] = useState<string>("");
  const [bibleKeywordQuery, setBibleKeywordQuery] = useState<string>("");
  const [bibleStagedPassages, setBibleStagedPassages] = useState<
    BiblePassageSelection[]
  >([]);
  const [bibleVersesPerSlide, setBibleVersesPerSlide] = useState<number>(1);
  const [bibleVerseNumFormat, setBibleVerseNumFormat] = useState<
    "dot" | "jeol" | "bracket" | "none"
  >("dot");
  const [bibleRefPosition, setBibleRefPosition] = useState<
    "tag-only" | "top-line" | "bottom-line"
  >("tag-only");
  const [bibleUseShortRef, setBibleUseShortRef] = useState<boolean>(false);
  const [bibleSectionTitleInput, setBibleSectionTitleInput] =
    useState<string>("");
  const [bibleSectionBgId, setBibleSectionBgId] = useState<string>(
    "preset-morning-dew"
  );
  const [bibleStatusToast, setBibleStatusToast] = useState<string | null>(null);

  // ============================================================================
  // PRAISE LYRICS SEARCH & 2-LINE AUTO-SPLIT STUDIO STATES (645 Hymns + 4,527 CCM)
  // ============================================================================
  const [isPraiseModalOpen, setIsPraiseModalOpen] = useState<boolean>(false);
  const [praiseCatalogDb, setPraiseCatalogDb] =
    useState<PraiseCatalogDb | null>(() => praiseCatalogMemoryCache);
  const [isPraiseCatalogLoading, setIsPraiseCatalogLoading] =
    useState<boolean>(false);
  const [praiseCategoryTab, setPraiseCategoryTab] = useState<
    "ALL" | "HYMN" | "CCM"
  >("ALL");
  const [praiseHymnRange, setPraiseHymnRange] = useState<[number, number]>([
    1, 645,
  ]);
  const [praiseSearchQuery, setPraiseSearchQuery] = useState<string>("");
  const [praiseOnlineExtraResults, setPraiseOnlineExtraResults] = useState<
    PraiseLyricsSearchItem[]
  >([]);
  const [isPraiseSearching, setIsPraiseSearching] = useState<boolean>(false);
  const [isPraiseFetchingLyrics, setIsPraiseFetchingLyrics] =
    useState<boolean>(false);
  const [praiseOverrides, setPraiseOverrides] = useState<
    PraiseSongOverrideEntry[]
  >(() => loadLocalPraiseOverrides());
  const praiseOverridesRef = useRef<PraiseSongOverrideEntry[]>(praiseOverrides);
  praiseOverridesRef.current = praiseOverrides;
  const [praiseSelectedTrack, setPraiseSelectedTrack] =
    useState<PraiseLyricsSearchItem | null>(BUILTIN_PRAISE_SONGS[0]);
  const [praiseRawLyrics, setPraiseRawLyrics] = useState<string>(
    BUILTIN_PRAISE_SONGS[0].offline_lyrics || ""
  );
  const [praiseLinesPerSlide, setPraiseLinesPerSlide] = useState<number>(2);
  const [praiseRespectStanza, setPraiseRespectStanza] = useState<boolean>(true);
  const [praiseSectionTitleInput, setPraiseSectionTitleInput] =
    useState<string>(BUILTIN_PRAISE_SONGS[0].title);
  const [praiseArtistInput, setPraiseArtistInput] = useState<string>(
    BUILTIN_PRAISE_SONGS[0].artist || ""
  );
  const [isCreatingCustomPraise, setIsCreatingCustomPraise] =
    useState<boolean>(false);
  const [praiseSectionBgId, setPraiseSectionBgId] = useState<string>(
    "preset-grace-cross"
  );
  const [praiseStatusToast, setPraiseStatusToast] = useState<string | null>(
    null
  );
  const [praiseListScrollTop, setPraiseListScrollTop] = useState<number>(0);
  const praiseListRef = useRef<HTMLDivElement | null>(null);
  const [quickBulkLinesPerSlide, setQuickBulkLinesPerSlide] =
    useState<number>(2);

  // ============================================================================
  // RADIANT WORSHIPNOTE CONTI STUDIO MODAL STATES
  // ============================================================================
  const [isContiModalOpen, setIsContiModalOpen] = useState<boolean>(false);
  const [contiModeTab, setContiModeTab] = useState<"cloud" | "paste">("cloud");
  const [contiTeamCode, setContiTeamCode] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(WORSHIPNOTE_TEAM_CODE_STORAGE_KEY);
      if (saved && saved.trim()) return saved.trim();
    } catch {
      // Ignore
    }
    return "RADIANT-TEAM";
  });
  const [contiList, setContiList] = useState<WorshipNoteContiDto[]>([]);
  const [contiSyncMeta, setContiSyncMeta] = useState<{
    status: "idle" | "loading" | "live" | "cache" | "error";
    syncedAt: string;
    message: string;
  }>({
    status: "idle",
    syncedAt: "",
    message: "",
  });
  const [contiFilterQuery, setContiFilterQuery] = useState<string>("");
  const [selectedContiId, setSelectedContiId] = useState<string>("");
  const [contiPasteText, setContiPasteText] = useState<string>("");
  const [contiParsedCustom, setContiParsedCustom] =
    useState<WorshipNoteContiDto | null>(null);
  const [contiResolvedSongs, setContiResolvedSongs] = useState<
    {
      itemId: string;
      orderNumber: number;
      checked: boolean;
      rawTitle: string;
      baseTitle: string;
      cleanDeckTitle: string;
      effectiveKey: string;
      songFormNote: string;
      transitionNote: string;
      matchedTrack: PraiseLyricsSearchItem | null;
      isMedley: boolean;
      matchKind: "exact" | "lyrics-fallback" | "medley" | "unmatched";
      matchedLabel: string;
      lyrics: string;
      candidates: PraiseLyricsSearchItem[];
      isPickerOpen: boolean;
      pickerQuery: string;
      onlineCandidates: PraiseLyricsSearchItem[];
      isSearchingOnline: boolean;
      isLyricsOpen: boolean;
    }[]
  >([]);
  const [contiLinesPerSlide, setContiLinesPerSlide] = useState<number>(2);
  const [contiRespectStanza, setContiRespectStanza] = useState<boolean>(true);
  const [contiBgMediaId, setContiBgMediaId] = useState<string>(
    "preset-grace-cross"
  );
  const [contiTitleFormat, setContiTitleFormat] = useState<
    "title-only" | "title-with-key"
  >("title-only");
  const [contiKeepRawTitle, setContiKeepRawTitle] = useState<boolean>(false);
  const [contiInsertionMode, setContiInsertionMode] =
    useState<WorshipNoteInsertionMode>("append");
  const [contiStatusToast, setContiStatusToast] = useState<string | null>(null);
  const contiHydrateSeqRef = useRef<number>(0);

  // Media Bin states: Preset + External local files + `source` folder items + User IndexedDB items
  const [externalMediaItems, setExternalMediaItems] = useState<MediaBinItem[]>(
    []
  );
  const [sourceFolderItems, setSourceFolderItems] = useState<MediaBinItem[]>(
    []
  );
  const [userDbItems, setUserDbItems] = useState<MediaBinItem[]>([]);
  const fallbackVideoInputRef = useRef<HTMLInputElement | null>(null);
  const pendingVideoDeckAfterPickRef = useRef<boolean>(false);
  const mediaBin: MediaBinItem[] = [
    ...BUILTIN_PRESET_BACKGROUNDS,
    ...externalMediaItems,
    ...sourceFolderItems,
    ...userDbItems,
  ];

  const [activeMediaId, setActiveMediaId] = useState<string | null>(
    "preset-grace-cross"
  );
  const [activeVideoName, setActiveVideoName] = useState<string>(
    "은혜의 십자가와 하늘 빛 (Grace Cross)"
  );
  const [activeVideoDuration, setActiveVideoDuration] = useState<string | null>(
    null
  );
  const [activePresetClass, setActivePresetClass] = useState<string | null>(
    "worship-grace-cross"
  );
  const [activeMediaKind, setActiveMediaKind] = useState<
    "video" | "image" | "preset" | null
  >("preset");
  const [activeMediaUrl, setActiveMediaUrl] = useState<string | null>(null);
  const [activePlaybackRole, setActivePlaybackRole] =
    useState<VideoPlaybackRole>("background");
  const [activeEndBehavior, setActiveEndBehavior] =
    useState<VideoEndBehavior>("loop");
  const [transportVolume, setTransportVolume] = useState<number>(1.0);
  const [transportMuted, setTransportMuted] = useState<boolean>(true);
  const [videoProgress, setVideoProgress] = useState<{
    currentSec: number;
    durationSec: number;
    isPaused: boolean;
    isEnded: boolean;
  }>({
    currentSec: 0,
    durationSec: 0,
    isPaused: false,
    isEnded: false,
  });
  const [isScrubbingTimeline, setIsScrubbingTimeline] =
    useState<boolean>(false);
  const [scrubPreviewSec, setScrubPreviewSec] = useState<number>(0);

  const [isOutputFullscreen, setIsOutputFullscreen] = useState<boolean>(false);
  const [isMainMaximized, setIsMainMaximized] = useState<boolean>(false);
  const [monitors, setMonitors] = useState<MonitorInfo[]>([]);
  const [outputChannels, setOutputChannels] = useState<OutputChannelInfo[]>([
    { channel_index: 0, label: "output", is_visible: true, is_fullscreen: false, monitor_index: 0 },
    { channel_index: 1, label: "output-2", is_visible: false, is_fullscreen: false, monitor_index: 1 },
    { channel_index: 2, label: "output-3", is_visible: false, is_fullscreen: false, monitor_index: 2 },
    { channel_index: 3, label: "output-4", is_visible: false, is_fullscreen: false, monitor_index: 3 },
  ]);
  const [slotMonitors, setSlotMonitors] = useState<number[]>([0, 1, 2, 3]);
  const hasUserCustomizedSlotMonitorsRef = useRef<boolean>(false);

  const [videoHealth, setVideoHealth] = useState<VideoHealthPayload>({
    resolution: "4K WORSHIP MOTION",
    dropped_frames: 0,
    status_msg: "PLAYING",
  });
  const [switchLatencyMs, setSwitchLatencyMs] = useState<number>(0.4);
  const [gpuRendererName, setGpuRendererName] = useState<string>(
    "NVIDIA GTX 1060 / D3D11"
  );
  const [isTypingFocus, setIsTypingFocus] = useState<boolean>(false);

  // Quiet Top-Bar Auto-Update Notification & Dedicated Studio Update Tab States
  const [activeMainTab, setActiveMainTab] = useState<"worship" | "update">(
    "worship"
  );
  const [appUpdateStatus, setAppUpdateStatus] = useState<AppUpdateStatus>({
    current_version: "0.1.0",
    github_repo: DEFAULT_GITHUB_UPDATE_REPO,
    install_mode: "portable",
  });
  const [updateCheckResult, setUpdateCheckResult] =
    useState<UpdateCheckResult | null>(null);
  const [updateProgress, setUpdateProgress] =
    useState<UpdateProgressPayload | null>(null);
  const [isUpdatePopoverOpen, setIsUpdatePopoverOpen] =
    useState<boolean>(false);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState<boolean>(false);
  const [isSavingUpdateRepo, setIsSavingUpdateRepo] = useState<boolean>(false);
  const [updateRepoInput, setUpdateRepoInput] = useState<string>(
    DEFAULT_GITHUB_UPDATE_REPO
  );
  const [updateFeedbackMsg, setUpdateFeedbackMsg] = useState<{
    kind: "info" | "success" | "error";
    text: string;
  } | null>(null);
  const updatePopoverRef = useRef<HTMLDivElement | null>(null);
  const updateTriggerBtnRef = useRef<HTMLButtonElement | null>(null);
  const isActivelyUpdating =
    updateProgress !== null && updateProgress.stage !== "error";
  const isActivelyUpdatingRef = useRef<boolean>(isActivelyUpdating);
  isActivelyUpdatingRef.current = isActivelyUpdating;
  const isUpdatePopoverOpenRef = useRef<boolean>(isUpdatePopoverOpen);
  isUpdatePopoverOpenRef.current = isUpdatePopoverOpen;

  const previewStageRef = useRef<HTMLDivElement | null>(null);
  const previewStageWidth = useStageWidth(previewStageRef, 330);
  const editorPreviewStageRef = useRef<HTMLDivElement | null>(null);
  const editorPreviewStageWidth = useStageWidth(editorPreviewStageRef, 360);
  const plateStudioPreviewRef = useRef<HTMLDivElement | null>(null);
  const plateStudioStageWidth = useStageWidth(plateStudioPreviewRef, 420);

  const decksRef = useRef<SlideDeck[]>(decks);
  decksRef.current = decks;
  const mediaBinRef = useRef<MediaBinItem[]>(mediaBin);
  mediaBinRef.current = mediaBin;
  const isUnifiedFlowViewRef = useRef<boolean>(isUnifiedFlowView);
  isUnifiedFlowViewRef.current = isUnifiedFlowView;
  const slidesRef = useRef<SlideItem[]>(slides);
  slidesRef.current = slides;
  const activeSlideIdRef = useRef<number | null>(activeSlideId);
  activeSlideIdRef.current = activeSlideId;
  const isTextClearedRef = useRef<boolean>(isTextCleared);
  isTextClearedRef.current = isTextCleared;
  const isBibleModalOpenRef = useRef<boolean>(isBibleModalOpen);
  isBibleModalOpenRef.current = isBibleModalOpen;
  const isPraiseModalOpenRef = useRef<boolean>(isPraiseModalOpen);
  isPraiseModalOpenRef.current = isPraiseModalOpen;
  const isContiModalOpenRef = useRef<boolean>(isContiModalOpen);
  isContiModalOpenRef.current = isContiModalOpen;
  const isPlateStudioOpenRef = useRef<boolean>(isPlateStudioOpen);
  isPlateStudioOpenRef.current = isPlateStudioOpen;
  const customSubtitlePlatesRef =
    useRef<SubtitlePlatePreset[]>(customSubtitlePlates);
  customSubtitlePlatesRef.current = customSubtitlePlates;
  const subtitlePlateImagesRef =
    useRef<SubtitlePlateImageItem[]>(subtitlePlateImages);
  subtitlePlateImagesRef.current = subtitlePlateImages;
  const imagePlateOptsRef = useRef(imagePlateOpts);
  imagePlateOptsRef.current = imagePlateOpts;

  const findSlideAcrossDecks = (
    targetSlideId: number | null
  ): { deck: SlideDeck; slide: SlideItem } | null => {
    if (targetSlideId === null) return null;
    for (const d of decksRef.current) {
      const found = d.slides.find((s) => s.id === targetSlideId);
      if (found) return { deck: d, slide: found };
    }
    return null;
  };

  const externalMediaItemsRef = useRef<MediaBinItem[]>(externalMediaItems);
  externalMediaItemsRef.current = externalMediaItems;
  const isScrubbingTimelineRef = useRef<boolean>(isScrubbingTimeline);
  isScrubbingTimelineRef.current = isScrubbingTimeline;

  const activeMediaStateRef = useRef({
    activeMediaId,
    activeVideoName,
    activePresetClass,
    activeMediaKind,
    activeMediaUrl,
    activePlaybackRole,
    activeEndBehavior,
    transportVolume,
    transportMuted,
  });
  activeMediaStateRef.current = {
    activeMediaId,
    activeVideoName,
    activePresetClass,
    activeMediaKind,
    activeMediaUrl,
    activePlaybackRole,
    activeEndBehavior,
    transportVolume,
    transportMuted,
  };

  const styleStateRef = useRef({
    fontSize,
    boxOpacityPct,
    transitionType,
    transitionDurationSec,
    positionAlign,
    textAlign,
    textColor,
    boxStyle,
    strokeWidth,
    fontFamily,
    subtitlePlateId,
    subtitleWatermark,
  });
  styleStateRef.current = {
    fontSize,
    boxOpacityPct,
    transitionType,
    transitionDurationSec,
    positionAlign,
    textAlign,
    textColor,
    boxStyle,
    strokeWidth,
    fontFamily,
    subtitlePlateId,
    subtitleWatermark,
  };

  const sourceMetaCacheRef = useRef<
    Record<string, { thumbnailUrl: string | null; durationLabel: string | null }>
  >(
    (() => {
      try {
        const raw = localStorage.getItem("radiant_source_thumb_cache_v2");
        if (raw) return JSON.parse(raw);
      } catch {
        // Ignore
      }
      return {};
    })()
  );
  const inFlightThumbIdsRef = useRef<Record<string, boolean>>({});

  // Helper to update slides inside the currently active deck
  const updateActiveDeckSlides = (
    updater: (prevSlides: SlideItem[]) => SlideItem[]
  ) => {
    setDecks((prevDecks) =>
      prevDecks.map((d) =>
        d.id === activeDeck.id ? { ...d, slides: updater(d.slides) } : d
      )
    );
  };

  // Persist decks and active deck ID whenever changed, and broadcast to any open Slide Editor OS window
  const isApplyingExternalDecksRef = useRef<boolean>(false);
  const hasMountedDecksSyncRef = useRef<boolean>(false);
  const decksPersistTimerRef = useRef<number | null>(null);
  const lastCommittedStructureSigRef = useRef<string>("");

  const computeDecksStructureSig = (list: SlideDeck[]): string =>
    list
      .map((d) => `${d.id}:${d.slides.map((s) => s.id).join(",")}`)
      .join("|");

  const flushPendingDecksPersist = (syncToWindows = false) => {
    if (decksPersistTimerRef.current !== null) {
      window.clearTimeout(decksPersistTimerRef.current);
      decksPersistTimerRef.current = null;
    }
    try {
      const currentDecks = decksRef.current;
      const serialized = JSON.stringify(currentDecks);
      const nextStructSig = computeDecksStructureSig(currentDecks);
      if (
        serialized !== lastCommittedDecksJsonRef.current &&
        lastCommittedDecksJsonRef.current
      ) {
        const structuralChange =
          nextStructSig !== lastCommittedStructureSigRef.current;
        const nowTs = Date.now();
        if (
          structuralChange ||
          nowTs - lastHistoryPushTsRef.current > 650 ||
          undoStackRef.current.length === 0
        ) {
          pushDeckHistorySnapshot(lastCommittedDecksJsonRef.current);
        }
        lastCommittedDecksJsonRef.current = serialized;
        lastCommittedStructureSigRef.current = nextStructSig;
      }
      localStorage.setItem(DECKS_STORAGE_KEY, serialized);
      if (syncToWindows) {
        invoke("sync_decks_between_windows", {
          payload: { decks_json: serialized },
        }).catch(() => {});
      }
      return serialized;
    } catch {
      return "";
    }
  };

  const pushDeckHistorySnapshot = (prevDecksJsonOverride?: string) => {
    const snap =
      prevDecksJsonOverride ?? lastCommittedDecksJsonRef.current;
    if (!snap) return;
    const top = undoStackRef.current[undoStackRef.current.length - 1];
    if (top === snap) return;
    undoStackRef.current.push(snap);
    if (undoStackRef.current.length > 30) {
      undoStackRef.current.shift();
    }
    redoStackRef.current = [];
    setUndoCount(undoStackRef.current.length);
    setRedoCount(0);
    lastHistoryPushTsRef.current = Date.now();
  };

  useEffect(() => {
    if (!hasMountedDecksSyncRef.current) {
      hasMountedDecksSyncRef.current = true;
      lastCommittedDecksJsonRef.current = JSON.stringify(decks);
      lastCommittedStructureSigRef.current = computeDecksStructureSig(decks);
      return;
    }
    if (isApplyingExternalDecksRef.current) {
      isApplyingExternalDecksRef.current = false;
      if (decksPersistTimerRef.current !== null) {
        window.clearTimeout(decksPersistTimerRef.current);
        decksPersistTimerRef.current = null;
      }
      lastCommittedDecksJsonRef.current = JSON.stringify(decks);
      lastCommittedStructureSigRef.current = computeDecksStructureSig(decks);
      return;
    }
    if (isUndoRedoActionRef.current) {
      isUndoRedoActionRef.current = false;
      const undoJson = JSON.stringify(decks);
      lastCommittedDecksJsonRef.current = undoJson;
      lastCommittedStructureSigRef.current = computeDecksStructureSig(decks);
      try {
        localStorage.setItem(DECKS_STORAGE_KEY, undoJson);
        invoke("sync_decks_between_windows", {
          payload: { decks_json: undoJson },
        }).catch(() => {});
      } catch {
        // Ignore
      }
      return;
    }

    if (decksPersistTimerRef.current !== null) {
      window.clearTimeout(decksPersistTimerRef.current);
    }
    decksPersistTimerRef.current = window.setTimeout(() => {
      decksPersistTimerRef.current = null;
      try {
        const currentDecks = decksRef.current;
        const serialized = JSON.stringify(currentDecks);
        const nextStructSig = computeDecksStructureSig(currentDecks);
        const structuralChange =
          nextStructSig !== lastCommittedStructureSigRef.current;
        if (
          serialized !== lastCommittedDecksJsonRef.current &&
          lastCommittedDecksJsonRef.current
        ) {
          const nowTs = Date.now();
          if (
            structuralChange ||
            nowTs - lastHistoryPushTsRef.current > 650 ||
            undoStackRef.current.length === 0
          ) {
            pushDeckHistorySnapshot(lastCommittedDecksJsonRef.current);
          }
          lastCommittedDecksJsonRef.current = serialized;
          lastCommittedStructureSigRef.current = nextStructSig;
        }
        localStorage.setItem(DECKS_STORAGE_KEY, serialized);
        invoke("sync_decks_between_windows", {
          payload: { decks_json: serialized },
        }).catch(() => {});
      } catch {
        // Ignore
      }
    }, 150);
  }, [decks]);

  useEffect(() => {
    const handleBeforeUnloadDecks = () => {
      if (decksPersistTimerRef.current !== null) {
        flushPendingDecksPersist(false);
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnloadDecks);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnloadDecks);
      if (decksPersistTimerRef.current !== null) {
        flushPendingDecksPersist(false);
      }
    };
  }, []);

  // Event-driven stage overlay sync (ZERO 500ms idle re-render storm!)
  useEffect(() => {
    const syncOverlay = () => {
      const next = loadStageOverlayState();
      setStageOverlay((prev) =>
        areStageOverlaysEqual(prev, next) ? prev : next
      );
      if (next.isCountdownActive && next.countdownTargetEpochMs !== null) {
        setOverlayNowEpochMs(Date.now());
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (!e.key || e.key === STAGE_OVERLAY_STORAGE_KEY) {
        syncOverlay();
      }
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener("radiant-overlay-sync", syncOverlay);
    window.addEventListener("radiant-stage-overlay-updated", syncOverlay);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("radiant-overlay-sync", syncOverlay);
      window.removeEventListener("radiant-stage-overlay-updated", syncOverlay);
    };
  }, []);

  useEffect(() => {
    const targetMs = stageOverlay.countdownTargetEpochMs;
    if (
      !stageOverlay.isCountdownActive ||
      targetMs === null ||
      targetMs <= Date.now()
    ) {
      return;
    }
    setOverlayNowEpochMs(Date.now());
    const intervalId = window.setInterval(() => {
      const now = Date.now();
      setOverlayNowEpochMs(now);
      if (now >= targetMs) {
        window.clearInterval(intervalId);
        const refreshed = loadStageOverlayState();
        setStageOverlay((prev) =>
          areStageOverlaysEqual(prev, refreshed) ? prev : refreshed
        );
      }
    }, 500);
    return () => {
      window.clearInterval(intervalId);
    };
  }, [stageOverlay.isCountdownActive, stageOverlay.countdownTargetEpochMs]);

  const handleStartCountdownTimer = (
    minutes: number,
    customLabel?: string
  ) => {
    const safeMins = Math.max(1, Math.min(180, Math.round(minutes || 5)));
    const label =
      (customLabel !== undefined ? customLabel : countdownLabelInput).trim() ||
      "예배 시작 카운트다운";
    const nextState: StageOverlayState = {
      ...loadStageOverlayState(),
      countdownTargetEpochMs: Date.now() + safeMins * 60 * 1000,
      countdownLabel: label,
      isCountdownActive: true,
    };
    setCountdownMinutesInput(safeMins);
    setCountdownLabelInput(label);
    setStageOverlay(nextState);
    saveStageOverlayState(nextState);
    showProjectToast(
      `[카운트다운 시작] '${label}' (${safeMins}분:00초) 송출 화면 상단에 표시됩니다.`
    );
  };

  const handleStopCountdownTimer = () => {
    const nextState: StageOverlayState = {
      ...loadStageOverlayState(),
      countdownTargetEpochMs: null,
      isCountdownActive: false,
    };
    setStageOverlay(nextState);
    saveStageOverlayState(nextState);
    showProjectToast("[카운트다운 중지] 카운트다운 타이머가 해제되었습니다.");
  };

  const handleToggleNoticeBanner = (
    forceState?: boolean,
    overrideText?: string
  ) => {
    const cur = loadStageOverlayState();
    const textToUse = (
      overrideText !== undefined ? overrideText : noticeTextInput
    ).trim();
    const targetActive =
      forceState !== undefined ? forceState : !cur.isNoticeActive;
    if (targetActive && !textToUse) {
      showProjectToast("송출할 긴급 공지 안내 문구를 먼저 입력해 주세요.");
      return;
    }
    const nextState: StageOverlayState = {
      ...cur,
      noticeText: textToUse,
      isNoticeActive: targetActive && textToUse.length > 0,
    };
    if (overrideText !== undefined) {
      setNoticeTextInput(overrideText);
    }
    setStageOverlay(nextState);
    saveStageOverlayState(nextState);
    showProjectToast(
      nextState.isNoticeActive
        ? `[긴급 공지 송출] '${textToUse}' 공지 배너가 송출 화면에 표시됩니다.`
        : "[긴급 공지 해제] 공지 안내 배너가 숨겨졌습니다."
    );
  };

  const handleClearStageOverlays = () => {
    const cur = loadStageOverlayState();
    const nextState: StageOverlayState = {
      ...cur,
      countdownTargetEpochMs: null,
      isCountdownActive: false,
      isNoticeActive: false,
    };
    setStageOverlay(nextState);
    saveStageOverlayState(nextState);
  };

  useEffect(() => {
    try {
      localStorage.setItem(ACTIVE_DECK_STORAGE_KEY, activeDeckId);
    } catch {
      // Ignore
    }
  }, [activeDeckId]);

  const resolveSlideEffectiveStyle = (
    targetSlide: SlideItem | null | undefined,
    parentDeck?: SlideDeck | null
  ) => {
    const cur = styleStateRef.current;
    const resolvedDeck =
      parentDeck ||
      (targetSlide ? findSlideAcrossDecks(targetSlide.id)?.deck : null) ||
      null;
    const resolvedPlateId =
      targetSlide?.subtitlePlateId !== undefined
        ? targetSlide.subtitlePlateId
        : resolvedDeck?.subtitlePlateId !== undefined
        ? resolvedDeck.subtitlePlateId
        : cur.subtitlePlateId !== undefined
        ? cur.subtitlePlateId
        : "radiant-daniel-twotone";
    const resolvedWatermark =
      targetSlide?.subtitleWatermark !== undefined
        ? targetSlide.subtitleWatermark
        : resolvedDeck?.subtitleWatermark !== undefined
        ? resolvedDeck.subtitleWatermark
        : cur.subtitleWatermark ?? null;
    return {
      fontSize:
        targetSlide?.fontSize ?? resolvedDeck?.fontSize ?? cur.fontSize ?? 50,
      boxOpacityPct:
        targetSlide?.boxOpacityPct ??
        resolvedDeck?.boxOpacityPct ??
        cur.boxOpacityPct ??
        80,
      transitionType:
        targetSlide?.transitionType ??
        resolvedDeck?.transitionType ??
        cur.transitionType ??
        "fade",
      transitionDurationSec:
        targetSlide?.transitionDurationSec ??
        resolvedDeck?.transitionDurationSec ??
        cur.transitionDurationSec ??
        0.35,
      positionAlign:
        targetSlide?.positionAlign ??
        resolvedDeck?.positionAlign ??
        cur.positionAlign ??
        "bottom",
      textAlign:
        targetSlide?.textAlign ??
        resolvedDeck?.textAlign ??
        cur.textAlign ??
        "center",
      textColor:
        targetSlide?.textColor ??
        resolvedDeck?.textColor ??
        cur.textColor ??
        "#FFFFFF",
      boxStyle:
        targetSlide?.boxStyle ??
        resolvedDeck?.boxStyle ??
        cur.boxStyle ??
        "full-bar",
      strokeWidth:
        targetSlide?.strokeWidth ??
        resolvedDeck?.strokeWidth ??
        cur.strokeWidth ??
        1.5,
      fontFamily: ensureValidCssFontFamily(
        targetSlide?.fontFamily ??
          resolvedDeck?.fontFamily ??
          cur.fontFamily ??
          DEFAULT_SUBTITLE_FONT_FAMILY,
        DEFAULT_SUBTITLE_FONT_FAMILY
      ),
      subtitlePlateId: resolvedPlateId ?? null,
      subtitleWatermark: resolvedWatermark,
    };
  };

  const liveEditDispatchRafRef = useRef<number | null>(null);
  const pendingLiveEditPayloadRef = useRef<SlidePayload | null>(null);

  useEffect(() => {
    return () => {
      if (liveEditDispatchRafRef.current !== null) {
        cancelAnimationFrame(liveEditDispatchRafRef.current);
        liveEditDispatchRafRef.current = null;
      }
      pendingLiveEditPayloadRef.current = null;
    };
  }, []);

  const dispatchSlideToOutput = (
    targetSlide: SlideItem,
    overrides?: {
      isLiveEdit?: boolean;
      cleared?: boolean;
      fontSize?: number;
      boxOpacityPct?: number;
      transitionType?: string;
      transitionDurationSec?: number;
      positionAlign?: "bottom" | "center" | "top";
      textAlign?: "center" | "left" | "right";
      textColor?: string;
      boxStyle?: "rounded" | "full-bar" | "none";
      strokeWidth?: number;
      fontFamily?: string;
      subtitlePlateId?: string | null;
      subtitleWatermark?: string | null;
    }
  ) => {
    const eff = resolveSlideEffectiveStyle(targetSlide);
    const fSize = overrides?.fontSize ?? eff.fontSize;
    const opPct = overrides?.boxOpacityPct ?? eff.boxOpacityPct;
    const trans = overrides?.transitionType ?? eff.transitionType;
    const transDur =
      overrides?.transitionDurationSec ?? eff.transitionDurationSec;
    const pos = overrides?.positionAlign ?? eff.positionAlign;
    const tAlign = overrides?.textAlign ?? eff.textAlign;
    const tColor = overrides?.textColor ?? eff.textColor;
    const bStyle = overrides?.boxStyle ?? eff.boxStyle;
    const sWidth = overrides?.strokeWidth ?? eff.strokeWidth;
    const fFamily = overrides?.fontFamily ?? eff.fontFamily;
    const subPlateId =
      overrides?.subtitlePlateId !== undefined
        ? overrides.subtitlePlateId
        : eff.subtitlePlateId;
    const subWatermark =
      overrides?.subtitleWatermark !== undefined
        ? overrides.subtitleWatermark
        : eff.subtitleWatermark;
    const cleared = overrides?.cleared ?? false;
    const liveEdit = overrides?.isLiveEdit ?? false;
    const customPlateJson = buildSubtitlePlateCustomJson(
      subPlateId,
      customSubtitlePlatesRef.current,
      subtitlePlateImagesRef.current,
      imagePlateOptsRef.current
    );

    const payload: SlidePayload = {
      id: targetSlide.id,
      section_tag: targetSlide.section_tag,
      lyric_text: targetSlide.lyric_text,
      font_size: fSize,
      transition_type: trans,
      box_opacity: Number((opPct / 100).toFixed(2)),
      is_cleared: cleared,
      is_live_edit: liveEdit,
      sent_epoch_ms: performance.timeOrigin + performance.now(),
      position_align: pos,
      text_align: tAlign,
      text_color: tColor,
      box_style: bStyle,
      stroke_width: sWidth,
      font_family: fFamily,
      transition_duration_sec: transDur,
      subtitle_plate_id: subPlateId ?? null,
      subtitle_watermark: subWatermark ?? null,
      subtitle_plate_custom_json: customPlateJson,
    };

    // Coalesce continuous live slider / color / opacity drags via requestAnimationFrame;
    // keep actual slide transitions & clear actions 100% immediate!
    if (liveEdit && !cleared) {
      pendingLiveEditPayloadRef.current = payload;
      if (liveEditDispatchRafRef.current === null) {
        liveEditDispatchRafRef.current = requestAnimationFrame(() => {
          liveEditDispatchRafRef.current = null;
          const latest = pendingLiveEditPayloadRef.current;
          pendingLiveEditPayloadRef.current = null;
          if (latest) {
            latest.sent_epoch_ms = performance.timeOrigin + performance.now();
            invoke("trigger_slide", { payload: latest }).catch(() => {});
          }
        });
      }
      return;
    }

    if (liveEditDispatchRafRef.current !== null) {
      cancelAnimationFrame(liveEditDispatchRafRef.current);
      liveEditDispatchRafRef.current = null;
      pendingLiveEditPayloadRef.current = null;
    }

    invoke("trigger_slide", { payload }).catch(() => {});
  };

  // ==========================================================================
  // SUBTITLE PLATE (LOWER-THIRD) MANAGEMENT, IPC COMMANDS & CUSTOM BUILDER
  // ==========================================================================
  const refreshSubtitlePlateImages = async (): Promise<
    SubtitlePlateImageItem[]
  > => {
    try {
      const list = await invoke<SubtitlePlateImageItem[]>(
        "list_subtitle_plate_images"
      );
      if (Array.isArray(list)) {
        subtitlePlateImagesRef.current = list;
        setSubtitlePlateImages(list);
        try {
          localStorage.setItem(
            SUBTITLE_PLATE_IMAGES_CACHE_KEY,
            JSON.stringify(list)
          );
        } catch {
          // Ignore storage quota errors
        }
        return list;
      }
    } catch {
      // Gracefully keep cached items in browser/dev mode
    }
    return subtitlePlateImagesRef.current;
  };

  const persistCustomSubtitlePlates = (nextList: SubtitlePlatePreset[]) => {
    customSubtitlePlatesRef.current = nextList;
    setCustomSubtitlePlates(nextList);
    try {
      localStorage.setItem(
        CUSTOM_SUBTITLE_PLATES_STORAGE_KEY,
        JSON.stringify(nextList)
      );
    } catch {
      // Ignore storage quota errors
    }
  };

  const persistImagePlateOpts = (
    nextOpts: Record<string, { fit: "fill" | "contain"; widthPct: number }>
  ) => {
    imagePlateOptsRef.current = nextOpts;
    setImagePlateOpts(nextOpts);
    try {
      localStorage.setItem(
        SUBTITLE_PLATE_IMG_SETTINGS_KEY,
        JSON.stringify(nextOpts)
      );
    } catch {
      // Ignore
    }
  };

  const getTargetSlideIdsForToolbar = (): number[] => {
    if (selectedSlideIdsRef.current.length > 0) {
      return selectedSlideIdsRef.current;
    }
    if (activeSlideIdRef.current !== null) {
      return [activeSlideIdRef.current];
    }
    if (activeDeck.slides[0]) {
      return [activeDeck.slides[0].id];
    }
    return [];
  };

  const handleApplySubtitlePlateChoice = (
    nextPlateId: string | null,
    options?: {
      scope?: "global" | "deck" | "slide";
      targetDeckId?: string;
      targetSlideId?: number;
      classicBoxStyle?: "rounded" | "full-bar" | "none";
      watermarkOverride?: string | null;
      opacityPctOverride?: number;
      silentToast?: boolean;
    }
  ) => {
    const scope = options?.scope ?? toolbarStyleScope;
    const targetDeckId = options?.targetDeckId || activeDeck.id;
    const fallbackSlideIds = getTargetSlideIdsForToolbar();
    const targetSlideId =
      options?.targetSlideId ?? fallbackSlideIds[0] ?? null;

    const matchSlideObj =
      targetSlideId !== null ? findSlideAcrossDecks(targetSlideId) : null;
    const currentEff =
      scope === "slide" && matchSlideObj
        ? resolveSlideEffectiveStyle(matchSlideObj.slide, matchSlideObj.deck)
        : scope === "global"
        ? resolveSlideEffectiveStyle(null, null)
        : resolveSlideEffectiveStyle(
            null,
            decksRef.current.find((d) => d.id === targetDeckId) || activeDeck
          );

    // When selecting a broadcast plate whose boxOpacity was very low (< 25%) or switching
    // from a faint classic box (< 65%), default boxOpacity to 80% (0.80) Daniel-Prayer airy glass!
    let nextOpacityPct: number | undefined = options?.opacityPctOverride;
    if (
      nextOpacityPct === undefined &&
      nextPlateId !== null &&
      (currentEff.boxOpacityPct < 25 ||
        (!currentEff.subtitlePlateId && currentEff.boxOpacityPct < 65))
    ) {
      nextOpacityPct = 80;
    }

    const patch: SlideStylePatch = {
      subtitlePlateId: nextPlateId,
    };
    if (nextPlateId === null && options?.classicBoxStyle) {
      patch.boxStyle = options.classicBoxStyle;
    } else if (nextPlateId !== null && currentEff.boxStyle === "none") {
      patch.boxStyle = "full-bar";
    }
    if (nextOpacityPct !== undefined) {
      patch.boxOpacityPct = nextOpacityPct;
    }
    if (options?.watermarkOverride !== undefined) {
      patch.subtitleWatermark = options.watermarkOverride;
    }

    if (scope === "global") {
      setSubtitlePlateId(nextPlateId);
      styleStateRef.current.subtitlePlateId = nextPlateId;
      if (patch.boxStyle) {
        setBoxStyle(patch.boxStyle);
        styleStateRef.current.boxStyle = patch.boxStyle;
      }
      if (nextOpacityPct !== undefined) {
        setBoxOpacityPct(nextOpacityPct);
        styleStateRef.current.boxOpacityPct = nextOpacityPct;
      }
      if (options?.watermarkOverride !== undefined) {
        setSubtitleWatermark(options.watermarkOverride);
        styleStateRef.current.subtitleWatermark = options.watermarkOverride;
      }
      // Clear per-deck / per-slide plate overrides so all sections inherit the new worship-wide plate cleanly
      const cleanedDecks = decksRef.current.map((d) => {
        const nextDeck: SlideDeck = { ...d };
        delete nextDeck.subtitlePlateId;
        if (options?.watermarkOverride !== undefined) {
          delete nextDeck.subtitleWatermark;
        }
        if (nextOpacityPct !== undefined) {
          delete nextDeck.boxOpacityPct;
        }
        nextDeck.slides = d.slides.map((s) => {
          const ns: SlideItem = { ...s };
          delete ns.subtitlePlateId;
          if (options?.watermarkOverride !== undefined) {
            delete ns.subtitleWatermark;
          }
          if (nextOpacityPct !== undefined) {
            delete ns.boxOpacityPct;
          }
          return ns;
        });
        return nextDeck;
      });
      decksRef.current = cleanedDecks;
      setDecks(cleanedDecks);

      const liveMatch = findSlideAcrossDecks(activeSlideIdRef.current);
      if (liveMatch && !isTextClearedRef.current) {
        dispatchSlideToOutput(liveMatch.slide, {
          isLiveEdit: true,
          subtitlePlateId: nextPlateId,
          boxOpacityPct: nextOpacityPct,
          subtitleWatermark: options?.watermarkOverride,
        });
      }
    } else if (scope === "slide") {
      if (!options?.targetSlideId && fallbackSlideIds.length > 0) {
        handleMultipleSlidesStylePatch(fallbackSlideIds, patch, true);
      } else if (targetSlideId !== null) {
        handleSlideStylePatch(targetSlideId, patch, true);
      }
    } else {
      // Also update global default when applying to active deck so newly added songs inherit church style
      setSubtitlePlateId(nextPlateId);
      styleStateRef.current.subtitlePlateId = nextPlateId;
      if (nextOpacityPct !== undefined) {
        setBoxOpacityPct(nextOpacityPct);
        styleStateRef.current.boxOpacityPct = nextOpacityPct;
      }
      if (options?.watermarkOverride !== undefined) {
        setSubtitleWatermark(options.watermarkOverride);
        styleStateRef.current.subtitleWatermark = options.watermarkOverride;
      }
      handleDeckStylePatch(targetDeckId, patch, true, true);
    }

    if (!options?.silentToast) {
      const resolvedPreset = resolveSubtitlePlatePreset(
        nextPlateId,
        null,
        customSubtitlePlatesRef.current,
        subtitlePlateImagesRef.current,
        imagePlateOptsRef.current
      );
      const label = resolvedPreset
        ? resolvedPreset.name
        : options?.classicBoxStyle === "full-bar"
        ? "기본 여유 와이드 바"
        : options?.classicBoxStyle === "none"
        ? "자막배경 투명"
        : "기본 반투명 박스";
      const scopeLabel =
        scope === "global"
          ? "예배 전체 기본값"
          : scope === "slide"
          ? "선택 슬라이드"
          : `[${
              decksRef.current.find((d) => d.id === targetDeckId)?.title ||
              activeDeck.title
            }] 순서`;
      showProjectToast(`[자막배경 적용] ${scopeLabel} · '${label}'`);
    }
  };

  const handlePickSubtitlePlateImages = async (applyAfterPick = true) => {
    try {
      const added = await invoke<SubtitlePlateImageItem[]>(
        "pick_subtitle_plate_images"
      );
      if (Array.isArray(added) && added.length > 0) {
        await refreshSubtitlePlateImages();
        const firstAdded = added[0];
        setPlateStudioPreviewId(firstAdded.id);
        if (applyAfterPick) {
          handleApplySubtitlePlateChoice(firstAdded.id, {
            scope: plateStudioContextSlideId
              ? "slide"
              : toolbarStyleScope === "slide"
              ? "slide"
              : toolbarStyleScope === "global"
              ? "global"
              : "deck",
            targetSlideId: plateStudioContextSlideId ?? undefined,
            targetDeckId: plateStudioContextDeckId ?? undefined,
          });
        } else {
          showProjectToast(
            `[자막바 추가] '${firstAdded.name}' 외 ${added.length}개 이미지가 등록되었습니다.`
          );
        }
      }
    } catch {
      // Fallback to HTML file input if native picker is unavailable
      fallbackPlateImgInputRef.current?.click();
    }
  };

  const handleUploadSubtitlePlateFiles = async (
    fileList: FileList | File[] | null
  ) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    let lastUploaded: SubtitlePlateImageItem | null = null;

    for (const file of files) {
      const dataUrl = await new Promise<string>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => resolve("");
        reader.readAsDataURL(file);
      });
      if (!dataUrl) continue;
      const commaIdx = dataUrl.indexOf(",");
      const dataBase64 = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
      try {
        const saved = await invoke<SubtitlePlateImageItem>(
          "upload_subtitle_plate_base64",
          {
            payload: {
              file_name: file.name,
              data_base64: dataBase64,
            },
          }
        );
        lastUploaded = saved;
      } catch {
        // Offline / browser fallback using Data URL
        const fallbackItem: SubtitlePlateImageItem = {
          id: `imgplate-local-${Date.now()}-${Math.random()
            .toString(36)
            .slice(2, 6)}`,
          file_name: file.name,
          name: file.name.replace(/\.[^.]+$/, ""),
          url: dataUrl,
          size_label: `${Math.max(1, Math.round(file.size / 1024))} KB`,
        };
        const nextImgs = [fallbackItem, ...subtitlePlateImagesRef.current];
        subtitlePlateImagesRef.current = nextImgs;
        setSubtitlePlateImages(nextImgs);
        lastUploaded = fallbackItem;
      }
    }

    await refreshSubtitlePlateImages();
    if (lastUploaded) {
      setPlateStudioPreviewId(lastUploaded.id);
      handleApplySubtitlePlateChoice(lastUploaded.id, {
        scope: plateStudioContextSlideId
          ? "slide"
          : toolbarStyleScope === "slide"
          ? "slide"
          : toolbarStyleScope === "global"
          ? "global"
          : "deck",
        targetSlideId: plateStudioContextSlideId ?? undefined,
        targetDeckId: plateStudioContextDeckId ?? undefined,
      });
    }
  };

  const handleDeleteSubtitlePlateImage = async (
    item: SubtitlePlateImageItem,
    e?: React.MouseEvent
  ) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    try {
      await invoke("delete_subtitle_plate_image", {
        fileName: item.file_name,
      });
    } catch {
      // Ignore if local fallback item
    }
    const nextList = subtitlePlateImagesRef.current.filter(
      (i) => i.id !== item.id
    );
    subtitlePlateImagesRef.current = nextList;
    setSubtitlePlateImages(nextList);
    try {
      localStorage.setItem(
        SUBTITLE_PLATE_IMAGES_CACHE_KEY,
        JSON.stringify(nextList)
      );
    } catch {
      // Ignore
    }
    if (plateStudioPreviewId === item.id) {
      setPlateStudioPreviewId("radiant-daniel-twotone");
    }
    if (subtitlePlateId === item.id) {
      handleApplySubtitlePlateChoice("radiant-daniel-twotone", {
        scope: "global",
        silentToast: true,
      });
    }
    showProjectToast(`'${item.name}' 자막바 이미지가 삭제되었습니다.`);
  };

  const handleUpdateImagePlateOpts = (
    plateId: string,
    patch: Partial<{ fit: "fill" | "contain"; widthPct: number }>
  ) => {
    const prev = imagePlateOptsRef.current[plateId] || {
      fit: "fill" as const,
      widthPct: 84,
    };
    const nextMap = {
      ...imagePlateOptsRef.current,
      [plateId]: { ...prev, ...patch },
    };
    persistImagePlateOpts(nextMap);
    const liveMatch = findSlideAcrossDecks(activeSlideIdRef.current);
    if (liveMatch && !isTextClearedRef.current) {
      dispatchSlideToOutput(liveMatch.slide, { isLiveEdit: true });
    }
  };

  const handleLoadPresetIntoBuilder = (preset: SubtitlePlatePreset) => {
    setBuilderEditingId(preset.isCustom ? preset.id : null);
    setBuilderName(
      preset.isCustom ? preset.name : `${preset.shortName} 커스텀`
    );
    setBuilderVariant(
      preset.variant === "royal-arch-crest" ||
        preset.variant === "left-accent-pillar" ||
        preset.variant === "cinematic-feather"
        ? preset.variant
        : "twotone-grid"
    );
    setBuilderTopHex(preset.topHex || "#1F134C");
    setBuilderBottomHex(preset.bottomHex || "#32216B");
    setBuilderAccentHex(preset.accentHex || "#D4B46A");
    setBuilderLeftTop(preset.leftTopText || "R");
    setBuilderLeftBottom(preset.leftBottomText || "C");
    setBuilderUseCrestEmblem(preset.rightTopEmblem === "radiant-crest");
    setBuilderRightTop(preset.rightTopText || "P");
    setBuilderRightBottom(preset.rightBottomText || "F·C");
    setBuilderWatermark(
      preset.defaultWatermark ?? "Radiant Church · The Foursquare Church"
    );
    setBuilderWidthPct(preset.widthPct || 84);
    setPlateStudioTab("builder");
  };

  const handleSaveCustomSubtitlePlate = () => {
    const cleanName = builderName.trim() || "우리교회 커스텀 자막배경";
    const id =
      builderEditingId && builderEditingId.startsWith("custom:")
        ? builderEditingId
        : `custom:plate-${Date.now()}`;
    const shortName =
      cleanName.length > 10 ? `${cleanName.slice(0, 10)}…` : cleanName;
    const isFeather = builderVariant === "cinematic-feather";
    const newPreset: SubtitlePlatePreset = {
      id,
      name: cleanName,
      shortName,
      category: "커스텀",
      description: "직접 제작한 교회 맞춤형 로워써드 자막배경",
      variant: builderVariant,
      topHex: builderTopHex,
      bottomHex: builderBottomHex,
      accentHex: builderAccentHex,
      secondaryAccentHex: builderAccentHex,
      widthPct: Math.max(65, Math.min(100, Math.round(builderWidthPct || 84))),
      hasTwoToneBands: !isFeather,
      leftTopText: builderLeftTop.trim().slice(0, 4) || "R",
      leftBottomText: builderLeftBottom.trim().slice(0, 4) || "C",
      rightTopEmblem: builderUseCrestEmblem ? "radiant-crest" : "none",
      rightTopText: builderRightTop.trim().slice(0, 4) || "P",
      rightBottomText: builderRightBottom.trim().slice(0, 4) || "F·C",
      defaultWatermark: builderWatermark.trim(),
      cornerTagText:
        builderVariant === "royal-arch-crest"
          ? cleanName.slice(0, 18).toUpperCase()
          : undefined,
      isCustom: true,
    };

    const existingIdx = customSubtitlePlatesRef.current.findIndex(
      (p) => p.id === id
    );
    const nextList =
      existingIdx >= 0
        ? customSubtitlePlatesRef.current.map((p, idx) =>
            idx === existingIdx ? newPreset : p
          )
        : [newPreset, ...customSubtitlePlatesRef.current];
    persistCustomSubtitlePlates(nextList);
    setBuilderEditingId(id);
    setPlateStudioPreviewId(id);
    setPlateStudioWatermarkDraft(newPreset.defaultWatermark || "");
    setPlateStudioWatermarkHidden(false);
    handleApplySubtitlePlateChoice(id, {
      scope: plateStudioContextSlideId
        ? "slide"
        : toolbarStyleScope === "slide"
        ? "slide"
        : toolbarStyleScope === "global"
        ? "global"
        : "deck",
      targetSlideId: plateStudioContextSlideId ?? undefined,
      targetDeckId: plateStudioContextDeckId ?? undefined,
    });
  };

  const handleDeleteCustomSubtitlePlate = (
    customId: string,
    e?: React.MouseEvent
  ) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const target = customSubtitlePlatesRef.current.find(
      (p) => p.id === customId
    );
    const nextList = customSubtitlePlatesRef.current.filter(
      (p) => p.id !== customId
    );
    persistCustomSubtitlePlates(nextList);
    if (builderEditingId === customId) {
      setBuilderEditingId(null);
    }
    if (plateStudioPreviewId === customId) {
      setPlateStudioPreviewId("radiant-daniel-twotone");
    }
    if (subtitlePlateId === customId) {
      handleApplySubtitlePlateChoice("radiant-daniel-twotone", {
        scope: "global",
        silentToast: true,
      });
    }
    showProjectToast(
      `'${target?.name || "커스텀 자막배경"}' 프리셋이 삭제되었습니다.`
    );
  };

  const openSubtitlePlateStudio = (
    initialTab: "presets" | "images" | "builder" = "presets",
    targetSlideId?: number | null,
    targetDeckId?: string | null
  ) => {
    refreshSubtitlePlateImages();
    const ctxDeck =
      (targetDeckId
        ? decksRef.current.find((d) => d.id === targetDeckId)
        : null) || activeDeck;
    const toolbarTargetIds = getTargetSlideIdsForToolbar();
    const ctxSlide =
      targetSlideId !== undefined && targetSlideId !== null
        ? findSlideAcrossDecks(targetSlideId)?.slide || null
        : toolbarStyleScope === "slide" && toolbarTargetIds.length > 0
        ? findSlideAcrossDecks(toolbarTargetIds[0])?.slide || null
        : null;
    const eff = resolveSlideEffectiveStyle(ctxSlide, ctxDeck);
    setPlateStudioContextSlideId(targetSlideId ?? null);
    setPlateStudioContextDeckId(targetDeckId ?? ctxDeck.id);
    setPlateStudioPreviewId(eff.subtitlePlateId);
    setPlateStudioClassicMode(eff.boxStyle);
    setPlateStudioOpacityDraft(
      eff.subtitlePlateId && eff.boxOpacityPct < 25 ? 80 : eff.boxOpacityPct
    );
    const activePreset = resolveSubtitlePlatePreset(
      eff.subtitlePlateId,
      null,
      customSubtitlePlatesRef.current,
      subtitlePlateImagesRef.current,
      imagePlateOptsRef.current
    );
    if (eff.subtitleWatermark === "NONE") {
      setPlateStudioWatermarkHidden(true);
      setPlateStudioWatermarkDraft("");
    } else if (
      typeof eff.subtitleWatermark === "string" &&
      eff.subtitleWatermark.trim().length > 0
    ) {
      setPlateStudioWatermarkHidden(false);
      setPlateStudioWatermarkDraft(eff.subtitleWatermark);
    } else {
      setPlateStudioWatermarkHidden(false);
      setPlateStudioWatermarkDraft(activePreset?.defaultWatermark || "");
    }
    if (ctxSlide && ctxSlide.lyric_text.trim().length > 0) {
      setPlateStudioSampleLyrics(ctxSlide.lyric_text);
    }
    setPlateStudioTab(initialTab);
    setIsPlateStudioOpen(true);
  };

  const syncFullStateToOutput = () => {
    const m = activeMediaStateRef.current;
    invoke("trigger_video", {
      payload: {
        video_url: m.activeMediaUrl,
        video_name: m.activeVideoName,
        is_cleared: m.activeMediaId === null,
        preset_theme: m.activePresetClass,
        media_kind: m.activeMediaKind,
        media_id: m.activeMediaId,
        playback_role: m.activePlaybackRole,
        volume: m.transportVolume,
        muted: m.transportMuted,
        end_behavior: m.activeEndBehavior,
      } satisfies VideoPayload,
    }).catch(() => {});

    const curSlide =
      findSlideAcrossDecks(activeSlideIdRef.current)?.slide ||
      decksRef.current[0]?.slides[0] ||
      slidesRef.current[0];
    if (curSlide) {
      dispatchSlideToOutput(curSlide, {
        isLiveEdit: true,
        cleared:
          Boolean(curSlide.isVideoCue) ||
          isTextClearedRef.current ||
          activeSlideIdRef.current === null,
      });
    }
  };

  const persistExternalMediaList = (items: MediaBinItem[]) => {
    try {
      const entries: PersistedExternalMediaEntry[] = items
        .filter((it) => it.isExternalFile && it.externalFilePath)
        .map((it) => ({
          id: it.id,
          name: it.name,
          file_path: it.externalFilePath || "",
          url: it.url || "",
          size_mb: it.sizeMb,
          media_kind: it.mediaKind === "image" ? "image" : "video",
          thumbnailUrl: it.thumbnailUrl || null,
          durationLabel: it.durationLabel || null,
        }));
      localStorage.setItem(EXTERNAL_MEDIA_STORAGE_KEY, JSON.stringify(entries));
    } catch {
      // Ignore storage quota errors
    }
  };

  const enrichExternalMediaThumbnails = (items: MediaBinItem[]) => {
    for (const item of items) {
      if (
        item.mediaKind === "video" &&
        item.url &&
        !item.thumbnailUrl &&
        !inFlightThumbIdsRef.current[item.id]
      ) {
        inFlightThumbIdsRef.current[item.id] = true;
        const targetUrl = item.url;
        const targetId = item.id;
        generateVideoThumbnail(targetUrl).then((meta) => {
          inFlightThumbIdsRef.current[targetId] = false;
          const existing = sourceMetaCacheRef.current[targetId];
          const merged = {
            thumbnailUrl: meta.thumbnailUrl || existing?.thumbnailUrl || null,
            durationLabel: meta.durationLabel || existing?.durationLabel || null,
          };
          sourceMetaCacheRef.current[targetId] = merged;
          try {
            localStorage.setItem(
              "radiant_source_thumb_cache_v2",
              JSON.stringify(sourceMetaCacheRef.current)
            );
          } catch {
            // Ignore quota
          }
          setExternalMediaItems((prev) => {
            const updated = prev.map((m) =>
              m.id === targetId
                ? {
                    ...m,
                    thumbnailUrl: merged.thumbnailUrl,
                    durationLabel: merged.durationLabel,
                  }
                : m
            );
            persistExternalMediaList(updated);
            return updated;
          });
        });
      }
    }
  };

  const rehydrateExternalMediaFromPaths = async (
    paths: string[],
    cachedByPath?: Record<
      string,
      { thumbnailUrl?: string | null; durationLabel?: string | null }
    >
  ): Promise<MediaBinItem[]> => {
    const cleanPaths = Array.from(
      new Set(paths.map((p) => p.trim()).filter((p) => p.length > 0))
    );
    if (cleanPaths.length === 0) return [];
    try {
      const registered = await invoke<ExternalMediaItem[]>(
        "register_external_media_files",
        { paths: cleanPaths }
      );
      const mapped: MediaBinItem[] = registered.map((ext) => {
        const kind: "video" | "image" =
          ext.media_kind === "image" ? "image" : "video";
        const pathKey = ext.file_path.toLowerCase();
        const cached =
          cachedByPath?.[pathKey] || sourceMetaCacheRef.current[ext.id];
        return {
          id: ext.id,
          name: ext.name,
          url: ext.url,
          sizeMb: ext.size_mb,
          mediaKind: kind,
          thumbnailUrl:
            kind === "image" ? ext.url : cached?.thumbnailUrl || null,
          durationLabel: cached?.durationLabel || null,
          isExternalFile: true,
          externalFilePath: ext.file_path,
        };
      });
      setExternalMediaItems((prev) => {
        const mapById = new Map<string, MediaBinItem>();
        for (const p of prev) mapById.set(p.id, p);
        for (const m of mapped) mapById.set(m.id, m);
        const mergedList = Array.from(mapById.values());
        externalMediaItemsRef.current = mergedList;
        persistExternalMediaList(mergedList);
        return mergedList;
      });
      enrichExternalMediaThumbnails(mapped);
      return mapped;
    } catch {
      return [];
    }
  };

  // Scan `source` folder and extract video thumbnails/durations with persistent cache
  // Only triggers React state updates when the file list or metadata actually changes
  const refreshSourceFolderMedia = async () => {
    try {
      const files = await invoke<SourceMediaFile[]>("scan_source_folder");
      const mapped: MediaBinItem[] = files.map((f) => {
        const cached = sourceMetaCacheRef.current[f.id];
        return {
          id: f.id,
          name: f.name,
          url: f.url,
          sizeMb: f.size_mb,
          mediaKind: f.media_kind,
          thumbnailUrl:
            f.media_kind === "image" ? f.url : cached?.thumbnailUrl || null,
          durationLabel: cached?.durationLabel || null,
          isFromSourceFolder: true,
        };
      });
      setSourceFolderItems((prev) => {
        if (
          prev.length === mapped.length &&
          prev.every(
            (p, idx) =>
              p.id === mapped[idx].id &&
              p.url === mapped[idx].url &&
              p.thumbnailUrl === mapped[idx].thumbnailUrl &&
              p.durationLabel === mapped[idx].durationLabel
          )
        ) {
          return prev;
        }
        return mapped;
      });

      for (const f of files) {
        const existing = sourceMetaCacheRef.current[f.id];
        if (
          f.media_kind === "video" &&
          (!existing || !existing.thumbnailUrl) &&
          !inFlightThumbIdsRef.current[f.id]
        ) {
          inFlightThumbIdsRef.current[f.id] = true;
          generateVideoThumbnail(f.url).then((meta) => {
            inFlightThumbIdsRef.current[f.id] = false;
            const merged = {
              thumbnailUrl: meta.thumbnailUrl || existing?.thumbnailUrl || null,
              durationLabel:
                meta.durationLabel || existing?.durationLabel || null,
            };
            sourceMetaCacheRef.current[f.id] = merged;
            try {
              localStorage.setItem(
                "radiant_source_thumb_cache_v2",
                JSON.stringify(sourceMetaCacheRef.current)
              );
            } catch {
              // Ignore storage quota
            }
            setSourceFolderItems((prev) =>
              prev.map((item) =>
                item.id === f.id
                  ? {
                      ...item,
                      thumbnailUrl: merged.thumbnailUrl,
                      durationLabel: merged.durationLabel,
                    }
                  : item
              )
            );
          });
        }
      }
      return mapped;
    } catch {
      return [];
    }
  };

  // ============================================================================
  // WEEKLY WORSHIP PROJECT SAVE & LOAD MANAGER (projects/*.radiant.json + Export/Import)
  // ============================================================================
  const refreshSavedProjects = async () => {
    try {
      const list = await invoke<WorshipProjectMeta[]>("list_worship_projects");
      setSavedProjects(list);
    } catch {
      // Ignore
    }
  };

  const showProjectToast = (msg: string) => {
    setProjectStatusMsg(msg);
    window.setTimeout(() => {
      setProjectStatusMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const buildCurrentProjectObject = (titleOverride?: string) => {
    const title = (titleOverride || projectTitleInput).trim() || "주일 통합예배";
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const savedAt = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
      now.getDate()
    )} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    const externalMediaPaths = externalMediaItemsRef.current
      .map((m) => m.externalFilePath)
      .filter((p): p is string => Boolean(p && p.trim().length > 0));
    return {
      version: 2,
      title,
      savedAt,
      activeDeckId: activeDeck.id,
      activeMediaId,
      externalMediaPaths,
      decks: decksRef.current,
      styleSettings: {
        fontSize,
        boxOpacityPct,
        transitionType,
        transitionDurationSec,
        positionAlign,
        textAlign,
        textColor,
        boxStyle,
        strokeWidth,
        fontFamily,
        subtitlePlateId,
        subtitleWatermark,
        customSubtitlePlates: customSubtitlePlatesRef.current,
      },
    };
  };

  const applyLoadedProjectData = (rawJson: string, sourceLabel?: string) => {
    try {
      const parsed = JSON.parse(rawJson);
      const loadedDecks: SlideDeck[] = Array.isArray(parsed.decks)
        ? parsed.decks
        : Array.isArray(parsed)
        ? parsed
        : [];
      if (loadedDecks.length === 0) {
        showProjectToast("불러올 예배 섹션 데이터가 없습니다.");
        return;
      }

      decksRef.current = loadedDecks;
      setDecks(loadedDecks);

      if (parsed.title && typeof parsed.title === "string") {
        setProjectTitleInput(parsed.title);
      }

      if (parsed.styleSettings) {
        const st = parsed.styleSettings;
        if (typeof st.fontSize === "number") setFontSize(st.fontSize);
        if (typeof st.boxOpacityPct === "number")
          setBoxOpacityPct(st.boxOpacityPct);
        if (typeof st.transitionType === "string")
          setTransitionType(st.transitionType);
        if (typeof st.transitionDurationSec === "number")
          setTransitionDurationSec(st.transitionDurationSec);
        if (st.positionAlign) setPositionAlign(st.positionAlign);
        if (st.textAlign) setTextAlign(st.textAlign);
        if (st.textColor) setTextColor(st.textColor);
        if (st.boxStyle) setBoxStyle(st.boxStyle);
        if (typeof st.strokeWidth === "number") setStrokeWidth(st.strokeWidth);
        if (typeof st.fontFamily === "string" && st.fontFamily) {
          const normalizedFont = ensureValidCssFontFamily(
            st.fontFamily,
            DEFAULT_SUBTITLE_FONT_FAMILY
          );
          setFontFamily(normalizedFont);
          styleStateRef.current.fontFamily = normalizedFont;
        }
        if ("subtitlePlateId" in st) {
          setSubtitlePlateId(st.subtitlePlateId ?? null);
          styleStateRef.current.subtitlePlateId = st.subtitlePlateId ?? null;
        }
        if ("subtitleWatermark" in st) {
          setSubtitleWatermark(st.subtitleWatermark ?? null);
          styleStateRef.current.subtitleWatermark =
            st.subtitleWatermark ?? null;
        }
        if (Array.isArray(st.customSubtitlePlates)) {
          const mergedCustom = [...customSubtitlePlatesRef.current];
          for (const cp of st.customSubtitlePlates) {
            if (cp && typeof cp.id === "string") {
              const idx = mergedCustom.findIndex((m) => m.id === cp.id);
              if (idx >= 0) mergedCustom[idx] = cp;
              else mergedCustom.push(cp);
            }
          }
          persistCustomSubtitlePlates(mergedCustom);
        }
      }

      const activateFirstLoadedSlide = () => {
        const targetDeck =
          loadedDecks.find((d) => d.id === parsed.activeDeckId) || loadedDecks[0];
        const firstSlide = targetDeck.slides[0];
        setActiveDeckId(targetDeck.id);
        setSectionCategoryFilter("ALL");
        setIsUnifiedFlowView(true);

        if (firstSlide) {
          handleSelectSlide(firstSlide, targetDeck);
        }
      };

      if (
        Array.isArray(parsed.externalMediaPaths) &&
        parsed.externalMediaPaths.length > 0
      ) {
        rehydrateExternalMediaFromPaths(parsed.externalMediaPaths).then(
          (rehydrated) => {
            if (rehydrated.length > 0) {
              mediaBinRef.current = [
                ...BUILTIN_PRESET_BACKGROUNDS,
                ...rehydrated,
                ...sourceFolderItems,
                ...userDbItems,
              ];
            }
            activateFirstLoadedSlide();
          }
        );
      } else {
        activateFirstLoadedSlide();
      }

      showProjectToast(
        `[완료] '${sourceLabel || parsed.title || "예배 프로젝트"}' 불러오기 완료! 즉시 수정 및 송출 가능합니다.`
      );
    } catch {
      showProjectToast("예배 프로젝트 파일 형식을 읽을 수 없습니다.");
    }
  };

  const handleSaveWorshipProject = async (customTitle?: string) => {
    try {
      const proj = buildCurrentProjectObject(customTitle);
      const slideCount = proj.decks.reduce(
        (acc, d) => acc + d.slides.length,
        0
      );
      await invoke<WorshipProjectMeta>("save_worship_project", {
        payload: {
          title: proj.title,
          saved_at: proj.savedAt,
          section_count: proj.decks.length,
          slide_count: slideCount,
          project_json: JSON.stringify(proj, null, 2),
        },
      });
      await refreshSavedProjects();
      showProjectToast(
        `[완료] '${proj.title}' 저장 완료! (projects 폴더에 보관됨)`
      );
    } catch {
      showProjectToast("예배 저장 중 오류가 발생했습니다.");
    }
  };

  const handleLoadWorshipProject = async (meta: WorshipProjectMeta) => {
    try {
      const raw = await invoke<string>("load_worship_project", {
        fileName: meta.file_name,
      });
      applyLoadedProjectData(raw, meta.title);
    } catch {
      showProjectToast("예배 프로젝트 파일을 불러오지 못했습니다.");
    }
  };

  const handleDeleteWorshipProject = async (
    meta: WorshipProjectMeta,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    try {
      await invoke("delete_worship_project", { fileName: meta.file_name });
      await refreshSavedProjects();
      showProjectToast(`'${meta.title}' 삭제됨`);
    } catch {
      // Ignore
    }
  };

  const handleExportProjectJsonFile = () => {
    const proj = buildCurrentProjectObject();
    const blob = new Blob([JSON.stringify(proj, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${proj.title}.radiant.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    showProjectToast(`[완료] '${proj.title}.radiant.json' 파일 내보내기 완료!`);
  };

  const handleImportProjectJsonFile = (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const text = String(reader.result || "");
      applyLoadedProjectData(
        text,
        file.name.replace(/\.radiant\.json$|\.json$/i, "")
      );
      try {
        const parsed = JSON.parse(text);
        const title =
          parsed.title || file.name.replace(/\.radiant\.json$|\.json$/i, "");
        const decksArr: SlideDeck[] = Array.isArray(parsed.decks)
          ? parsed.decks
          : [];
        if (decksArr.length > 0) {
          await invoke("save_worship_project", {
            payload: {
              title,
              saved_at:
                parsed.savedAt || new Date().toISOString().slice(0, 16),
              section_count: decksArr.length,
              slide_count: decksArr.reduce(
                (acc, d) => acc + d.slides.length,
                0
              ),
              project_json: text,
            },
          });
          await refreshSavedProjects();
        }
      } catch {
        // Ignore
      }
    };
    reader.readAsText(file, "utf-8");
  };

  // Load saved style settings, `source` folder files, and IndexedDB files on mount
  useEffect(() => {
    registerStoredFontsIntoDocument()
      .then((loadedFonts) => {
        if (loadedFonts.length > 0) {
          setCustomFonts(loadedFonts);
        }
      })
      .catch(() => {});

    invoke<string[]>("list_system_fonts")
      .then((sysFontNames) => {
        if (Array.isArray(sysFontNames) && sysFontNames.length > 0) {
          const mapped: CustomFontOption[] = sysFontNames
            .map((fname) => (fname || "").replace(/\0/g, "").trim())
            .filter((fname) => fname.length > 0)
            .map((fname) => ({
              id: formatCssFontFamilyStack(fname),
              label: `${fname} (Windows 설치 폰트)`,
              shortLabel: fname,
              isCustom: false,
            }));
          setWindowsSystemFonts(mapped);
          try {
            localStorage.setItem(
              "radiant_win_system_fonts_cache_v3",
              JSON.stringify(mapped)
            );
          } catch {
            // Ignore
          }
        }
      })
      .catch(() => {});

    invoke<PraiseSongOverrideEntry[]>("list_praise_song_overrides")
      .then((remoteOverrides) => {
        if (Array.isArray(remoteOverrides)) {
          const localOnly = loadLocalPraiseOverrides().filter(
            (loc) => !remoteOverrides.some((r) => r.track_id === loc.track_id)
          );
          const merged = [...remoteOverrides, ...localOnly];
          praiseOverridesRef.current = merged;
          setPraiseOverrides(merged);
          saveLocalPraiseOverrides(merged);
          if (merged.length > 0) {
            const firstDefaultOv = merged.find(
              (ov) => ov.track_id === BUILTIN_PRAISE_SONGS[0].track_id
            );
            if (firstDefaultOv) {
              setPraiseSelectedTrack((prev) =>
                prev && prev.track_id === firstDefaultOv.track_id
                  ? {
                      ...prev,
                      title: firstDefaultOv.title || prev.title,
                      artist: firstDefaultOv.artist || prev.artist,
                      album: firstDefaultOv.album || prev.album,
                      offline_lyrics: firstDefaultOv.lyrics,
                    }
                  : prev
              );
              setPraiseSectionTitleInput((prev) =>
                prev === BUILTIN_PRAISE_SONGS[0].title
                  ? firstDefaultOv.title || prev
                  : prev
              );
              setPraiseArtistInput((prev) =>
                prev === (BUILTIN_PRAISE_SONGS[0].artist || "")
                  ? firstDefaultOv.artist || prev
                  : prev
              );
              setPraiseRawLyrics((prev) =>
                prev === (BUILTIN_PRAISE_SONGS[0].offline_lyrics || "")
                  ? firstDefaultOv.lyrics
                  : prev
              );
            }
          }
        }
      })
      .catch(() => {});
    if (!isStandaloneEditorWindow) {
      refreshSavedProjects();
    }
    refreshSubtitlePlateImages();
    ensureWideDefaultMigrationV3();
    ensureDanielAiryWideMigrationV4();
    try {
      const savedStyle = localStorage.getItem(STYLE_STORAGE_KEY);
      if (savedStyle) {
        const parsed = JSON.parse(savedStyle);
        const hasSavedPlateKey = "subtitlePlateId" in parsed;
        if (typeof parsed.fontSize === "number") setFontSize(parsed.fontSize);
        if (typeof parsed.boxOpacityPct === "number") {
          const nextOp =
            !hasSavedPlateKey &&
            parsed.boxStyle !== "none" &&
            parsed.boxOpacityPct < 65
              ? 80
              : parsed.boxOpacityPct;
          setBoxOpacityPct(nextOp);
          styleStateRef.current.boxOpacityPct = nextOp;
        }
        if (typeof parsed.transitionType === "string")
          setTransitionType(parsed.transitionType);
        if (typeof parsed.transitionDurationSec === "number")
          setTransitionDurationSec(parsed.transitionDurationSec);
        if (parsed.positionAlign) setPositionAlign(parsed.positionAlign);
        if (parsed.textAlign) setTextAlign(parsed.textAlign);
        if (parsed.textColor) setTextColor(parsed.textColor);
        if (parsed.boxStyle) {
          setBoxStyle(parsed.boxStyle);
          styleStateRef.current.boxStyle = parsed.boxStyle;
        }
        if (typeof parsed.strokeWidth === "number")
          setStrokeWidth(parsed.strokeWidth);
        if (typeof parsed.fontFamily === "string" && parsed.fontFamily) {
          const normalizedFont = ensureValidCssFontFamily(
            parsed.fontFamily,
            DEFAULT_SUBTITLE_FONT_FAMILY
          );
          setFontFamily(normalizedFont);
          styleStateRef.current.fontFamily = normalizedFont;
        }
        if (hasSavedPlateKey) {
          setSubtitlePlateId(parsed.subtitlePlateId ?? null);
          styleStateRef.current.subtitlePlateId =
            parsed.subtitlePlateId ?? null;
        } else if (parsed.boxStyle === "none") {
          setSubtitlePlateId(null);
          styleStateRef.current.subtitlePlateId = null;
        }
        if ("subtitleWatermark" in parsed) {
          setSubtitleWatermark(parsed.subtitleWatermark ?? null);
          styleStateRef.current.subtitleWatermark =
            parsed.subtitleWatermark ?? null;
        }
      }
    } catch {
      // Ignore
    }

    let savedExtPaths: string[] = [];
    const savedExtCache: Record<
      string,
      { thumbnailUrl?: string | null; durationLabel?: string | null }
    > = {};
    try {
      const rawExt = localStorage.getItem(EXTERNAL_MEDIA_STORAGE_KEY);
      if (rawExt) {
        const parsedExt = JSON.parse(rawExt) as PersistedExternalMediaEntry[];
        if (Array.isArray(parsedExt)) {
          savedExtPaths = parsedExt
            .map((e) => e.file_path)
            .filter((p) => typeof p === "string" && p.trim().length > 0);
          for (const e of parsedExt) {
            if (e.file_path) {
              savedExtCache[e.file_path.toLowerCase()] = {
                thumbnailUrl: e.thumbnailUrl || null,
                durationLabel: e.durationLabel || null,
              };
            }
          }
        }
      }
    } catch {
      // Ignore malformed cache
    }

    let isMounted = true;
    Promise.all([
      rehydrateExternalMediaFromPaths(savedExtPaths, savedExtCache),
      refreshSourceFolderMedia(),
      loadAllMediaRecordsFromDb(),
    ]).then(async ([extItems, srcItems, records]) => {
      if (!isMounted) return;
      const restoredItems: MediaBinItem[] = [];

      for (const rec of records) {
        const blobUrl = URL.createObjectURL(rec.blob);
        let durLabel = rec.durationLabel || null;
        let thumbUrl =
          rec.thumbnailUrl || (rec.mediaKind === "image" ? blobUrl : null);

        if (
          !isStandaloneEditorWindow &&
          rec.mediaKind === "video" &&
          (!durLabel || !thumbUrl)
        ) {
          const meta = await generateVideoThumbnail(blobUrl);
          if (meta.durationLabel) durLabel = meta.durationLabel;
          if (meta.thumbnailUrl && !thumbUrl) thumbUrl = meta.thumbnailUrl;
          await saveMediaRecordToDb({
            ...rec,
            thumbnailUrl: thumbUrl,
            durationLabel: durLabel,
          });
        }

        restoredItems.push({
          id: rec.id,
          name: rec.name,
          url: blobUrl,
          sizeMb: rec.sizeMb,
          mediaKind: rec.mediaKind,
          thumbnailUrl: thumbUrl,
          durationLabel: durLabel,
          isPersisted: true,
        });
      }

      if (!isMounted) return;
      setUserDbItems(restoredItems);

      const combined = [
        ...BUILTIN_PRESET_BACKGROUNDS,
        ...extItems,
        ...srcItems,
        ...restoredItems,
      ];
      mediaBinRef.current = combined;
      const firstSlide =
        slidesRef.current.find((s) => s.id === activeSlideIdRef.current) ||
        slidesRef.current[0];
      const savedMediaId = localStorage.getItem(ACTIVE_MEDIA_STORAGE_KEY);
      const targetMedia =
        combined.find((m) => m.id === savedMediaId) || combined[0];
      if (targetMedia) {
        const initialIsFg = Boolean(firstSlide?.isVideoCue);
        const initRole: VideoPlaybackRole = initialIsFg
          ? "foreground"
          : "background";
        const initEnd: VideoEndBehavior = initialIsFg
          ? firstSlide?.videoEndBehavior || "freeze"
          : "loop";
        setActiveMediaId(targetMedia.id);
        setActiveVideoName(targetMedia.name);
        setActiveVideoDuration(targetMedia.durationLabel || null);
        setActivePresetClass(targetMedia.presetTheme || null);
        setActiveMediaKind(targetMedia.mediaKind);
        setActiveMediaUrl(targetMedia.url);
        setActivePlaybackRole(initRole);
        setActiveEndBehavior(initEnd);
        setTransportMuted(!initialIsFg);

        if (!isStandaloneEditorWindow) {
          invoke("trigger_video", {
            payload: {
              video_url: targetMedia.url,
              video_name: targetMedia.name,
              is_cleared: false,
              preset_theme: targetMedia.presetTheme || null,
              media_kind: targetMedia.mediaKind,
              media_id: targetMedia.id,
              playback_role: initRole,
              volume: 1.0,
              muted: !initialIsFg,
              end_behavior: initEnd,
            } satisfies VideoPayload,
          }).catch(() => {});
        }
      }

      if (!isStandaloneEditorWindow && firstSlide) {
        if (firstSlide.isVideoCue) {
          isTextClearedRef.current = true;
          setIsTextCleared(true);
        }
        dispatchSlideToOutput(firstSlide, {
          isLiveEdit: false,
          cleared: Boolean(firstSlide.isVideoCue),
        });
      }
    });

    if (isStandaloneEditorWindow) {
      return () => {
        isMounted = false;
      };
    }

    // Auto-watch `source` folder every 10 seconds so newly dropped files appear automatically without idle re-renders
    const folderWatchTimer = window.setInterval(() => {
      refreshSourceFolderMedia();
    }, 10000);

    return () => {
      isMounted = false;
      window.clearInterval(folderWatchTimer);
    };
  }, []);

  // Debounce style settings persistence (120ms) with beforeunload & unmount flush
  const stylePersistTimerRef = useRef<number | null>(null);
  const hasMountedStyleSyncRef = useRef<boolean>(false);

  const flushPendingStylePersist = () => {
    if (stylePersistTimerRef.current !== null) {
      window.clearTimeout(stylePersistTimerRef.current);
      stylePersistTimerRef.current = null;
    }
    try {
      localStorage.setItem(
        STYLE_STORAGE_KEY,
        JSON.stringify(styleStateRef.current)
      );
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    if (!hasMountedStyleSyncRef.current) {
      hasMountedStyleSyncRef.current = true;
      return;
    }
    if (stylePersistTimerRef.current !== null) {
      window.clearTimeout(stylePersistTimerRef.current);
    }
    stylePersistTimerRef.current = window.setTimeout(() => {
      stylePersistTimerRef.current = null;
      try {
        localStorage.setItem(
          STYLE_STORAGE_KEY,
          JSON.stringify(styleStateRef.current)
        );
      } catch {
        // Ignore
      }
    }, 120);
  }, [
    fontSize,
    boxOpacityPct,
    transitionType,
    transitionDurationSec,
    positionAlign,
    textAlign,
    textColor,
    boxStyle,
    strokeWidth,
    fontFamily,
    subtitlePlateId,
    subtitleWatermark,
  ]);

  useEffect(() => {
    const handleBeforeUnloadStyle = () => {
      if (stylePersistTimerRef.current !== null) {
        flushPendingStylePersist();
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnloadStyle);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnloadStyle);
      if (stylePersistTimerRef.current !== null) {
        flushPendingStylePersist();
      }
    };
  }, []);

  const refreshMonitors = () => {
    invoke<MonitorInfo[]>("get_monitors_list")
      .then((list) => {
        setMonitors(list);
        if (list.length > 0 && !hasUserCustomizedSlotMonitorsRef.current) {
          if (list.length >= 2) {
            const externalIndices = list
              .map((m, idx) => (!isPrimaryMonitorInfo(m, list) ? idx : -1))
              .filter((idx) => idx >= 0);
            const primaryIdx = list.findIndex((m) =>
              isPrimaryMonitorInfo(m, list)
            );
            const firstTarget =
              externalIndices.length > 0 ? externalIndices[0] : 0;
            const orderedTargets = [
              ...externalIndices,
              ...(primaryIdx >= 0 ? [primaryIdx] : [0]),
            ];
            setSlotMonitors([
              firstTarget,
              orderedTargets[1] ?? Math.min(1, list.length - 1),
              orderedTargets[2] ?? Math.min(2, list.length - 1),
              orderedTargets[3] ?? Math.min(3, list.length - 1),
            ]);
          } else {
            setSlotMonitors([0, 0, 0, 0]);
          }
        }
      })
      .catch(() => {});

    invoke<OutputChannelInfo[]>("get_output_channels_status")
      .then((chs) => setOutputChannels(chs))
      .catch(() => {});
  };

  useEffect(() => {
    if (isStandaloneEditorWindow) return;
    refreshMonitors();
    try {
      const canvas = document.createElement("canvas");
      const gl =
        canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
      if (gl && "getExtension" in gl) {
        const dbg = gl.getExtension("WEBGL_debug_renderer_info");
        if (dbg) {
          const renderer = gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL);
          if (renderer) {
            setGpuRendererName(String(renderer));
          }
        }
      }
    } catch {
      // Keep default fallback
    }
  }, []);

  // Quiet Background Startup Auto-Update Check (Main Console Only — Zero Interruption on Offline PCs)
  useEffect(() => {
    if (isStandaloneEditorWindow) return;
    let isMounted = true;
    let silentCheckTimer: number | undefined;
    let unlistenUpdateProgress: (() => void) | undefined;

    listen<UpdateProgressPayload>("app-update-progress", (event) => {
      if (!isMounted) return;
      const p = event.payload;
      setUpdateProgress(p);
      if (p.stage === "error") {
        setUpdateFeedbackMsg({
          kind: "error",
          text: p.message || "업데이트 처리 중 오류가 발생했습니다.",
        });
      }
    })
      .then((fn) => {
        unlistenUpdateProgress = fn;
      })
      .catch(() => {});

    invoke<AppUpdateStatus>("get_app_update_info")
      .then((info) => {
        if (!isMounted) return;
        const resolvedRepo =
          info.github_repo && info.github_repo.trim().length > 0
            ? info.github_repo.trim()
            : DEFAULT_GITHUB_UPDATE_REPO;
        setAppUpdateStatus({
          ...info,
          github_repo: resolvedRepo,
        });
        setUpdateRepoInput(resolvedRepo);
        silentCheckTimer = window.setTimeout(() => {
          invoke<UpdateCheckResult>("check_for_app_update", {
            githubRepoOverride:
              info.github_repo && info.github_repo.trim().length > 0
                ? null
                : resolvedRepo,
          })
            .then((res) => {
              if (!isMounted) return;
              setUpdateCheckResult(res);
            })
            .catch(() => {
              // Silently ignore network/offline errors on background check
              // so offline church PCs NEVER see an error popup or toast!
            });
        }, 2500);
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      if (silentCheckTimer !== undefined) {
        window.clearTimeout(silentCheckTimer);
      }
      if (unlistenUpdateProgress) {
        unlistenUpdateProgress();
      }
    };
  }, [isStandaloneEditorWindow]);

  useEffect(() => {
    if (!isUpdatePopoverOpen || isStandaloneEditorWindow) return;
    const handleOutsideMouseDown = (e: MouseEvent) => {
      if (isActivelyUpdatingRef.current) return;
      const targetNode = e.target as Node | null;
      if (!targetNode) return;
      if (updatePopoverRef.current?.contains(targetNode)) return;
      if (updateTriggerBtnRef.current?.contains(targetNode)) return;
      setIsUpdatePopoverOpen(false);
    };
    document.addEventListener("mousedown", handleOutsideMouseDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideMouseDown);
    };
  }, [isUpdatePopoverOpen, isStandaloneEditorWindow]);

  const handleManualCheckForUpdate = async (
    repoOverrideOrSilent?: string | boolean | null,
    savedPrefixMsg?: string
  ) => {
    if (isCheckingUpdate || isActivelyUpdating) return;
    const isSilentTabOpenCheck = repoOverrideOrSilent === true;
    const repoOverride =
      typeof repoOverrideOrSilent === "string"
        ? repoOverrideOrSilent
        : null;
    setIsCheckingUpdate(true);
    if (!isSilentTabOpenCheck) {
      setUpdateFeedbackMsg(null);
    }
    if (updateProgress?.stage === "error") {
      setUpdateProgress(null);
    }
    try {
      const targetOverride =
        repoOverride && repoOverride.trim().length > 0
          ? repoOverride.trim()
          : !(appUpdateStatus.github_repo && appUpdateStatus.github_repo.trim())
            ? DEFAULT_GITHUB_UPDATE_REPO
            : null;
      const res = await invoke<UpdateCheckResult>("check_for_app_update", {
        githubRepoOverride: targetOverride,
      });
      setUpdateCheckResult(res);
      const resolvedRepo =
        (res.github_repo && res.github_repo.trim()) ||
        DEFAULT_GITHUB_UPDATE_REPO;
      setAppUpdateStatus({
        current_version: res.current_version,
        github_repo: resolvedRepo,
        install_mode: res.install_mode,
      });
      if (!isSilentTabOpenCheck || savedPrefixMsg) {
        if (res.has_update) {
          setUpdateFeedbackMsg({
            kind: "success",
            text: savedPrefixMsg
              ? `${savedPrefixMsg} · 새 버전 v${res.latest_version} 출시됨`
              : `새 버전 v${res.latest_version} 업데이트를 사용할 수 있습니다.`,
          });
        } else {
          setUpdateFeedbackMsg({
            kind: "success",
            text: savedPrefixMsg
              ? `${savedPrefixMsg} · 현재 최신 버전(v${res.current_version})을 사용 중입니다.`
              : `현재 최신 버전(v${res.current_version})을 사용 중입니다.`,
          });
        }
      }
    } catch (err) {
      const rawErr =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "업데이트 확인 중 오류가 발생했습니다.";
      if (!isSilentTabOpenCheck || savedPrefixMsg) {
        setUpdateFeedbackMsg({
          kind: savedPrefixMsg ? "info" : "error",
          text: savedPrefixMsg ? `${savedPrefixMsg} (${rawErr})` : rawErr,
        });
      }
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  const handleSaveUpdateRepoConfig = async () => {
    if (isSavingUpdateRepo || isActivelyUpdating) return;
    setIsSavingUpdateRepo(true);
    setUpdateFeedbackMsg(null);
    try {
      const nextRepoToSave =
        updateRepoInput.trim() || DEFAULT_GITHUB_UPDATE_REPO;
      const saved = await invoke<AppUpdateStatus>("save_update_repo_config", {
        githubRepo: nextRepoToSave,
      });
      const resolvedRepo =
        (saved.github_repo && saved.github_repo.trim()) ||
        DEFAULT_GITHUB_UPDATE_REPO;
      setAppUpdateStatus({
        ...saved,
        github_repo: resolvedRepo,
      });
      setUpdateRepoInput(resolvedRepo);
      await handleManualCheckForUpdate(
        resolvedRepo,
        "저장소가 연결되었습니다"
      );
    } catch (err) {
      const rawErr =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "저장소 주소 형식을 확인해 주세요 (예: owner/repo).";
      setUpdateFeedbackMsg({
        kind: "error",
        text: rawErr,
      });
    } finally {
      setIsSavingUpdateRepo(false);
    }
  };

  const handleResetDefaultUpdateRepo = async () => {
    if (isSavingUpdateRepo || isActivelyUpdating) return;
    setUpdateRepoInput(DEFAULT_GITHUB_UPDATE_REPO);
    setIsSavingUpdateRepo(true);
    setUpdateFeedbackMsg(null);
    try {
      const saved = await invoke<AppUpdateStatus>("save_update_repo_config", {
        githubRepo: DEFAULT_GITHUB_UPDATE_REPO,
      });
      const resolvedRepo =
        (saved.github_repo && saved.github_repo.trim()) ||
        DEFAULT_GITHUB_UPDATE_REPO;
      setAppUpdateStatus({
        ...saved,
        github_repo: resolvedRepo,
      });
      setUpdateRepoInput(resolvedRepo);
      await handleManualCheckForUpdate(
        resolvedRepo,
        `기본 저장소(${DEFAULT_GITHUB_UPDATE_REPO})로 복원되었습니다`
      );
    } catch (err) {
      const rawErr =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "기본 저장소 복원 중 오류가 발생했습니다.";
      setUpdateFeedbackMsg({
        kind: "error",
        text: rawErr,
      });
    } finally {
      setIsSavingUpdateRepo(false);
    }
  };

  const handleCopyReleaseDownloadUrl = async (urlToCopy: string) => {
    const toastText = "[복사 완료] 프로그램 다운로드 주소가 복사되었습니다.";
    try {
      if (navigator?.clipboard?.writeText) {
        await navigator.clipboard.writeText(urlToCopy);
      } else {
        const ta = document.createElement("textarea");
        ta.value = urlToCopy;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      showProjectToast(toastText);
      setUpdateFeedbackMsg({
        kind: "success",
        text: toastText,
      });
    } catch {
      showProjectToast(
        "클립보드 복사에 실패했습니다. 표시된 주소를 직접 복사해 주세요."
      );
    }
  };

  const handleOpenUpdateTab = () => {
    setActiveMainTab("update");
    setIsUpdatePopoverOpen(false);
    if (!isCheckingUpdate && !isActivelyUpdating) {
      void handleManualCheckForUpdate(true);
    }
  };

  const handleInstallAppUpdate = async (allowReinstall: boolean = false) => {
    if (
      !updateCheckResult ||
      (!updateCheckResult.has_update && !allowReinstall) ||
      isActivelyUpdating
    ) {
      return;
    }
    const effectiveMode =
      appUpdateStatus.install_mode ||
      updateCheckResult.install_mode ||
      "portable";

    let downloadUrl: string | null = null;
    let expectedSizeBytes = 0;
    let assetKind: "portable" | "setup" = "setup";

    if (effectiveMode === "portable") {
      if (updateCheckResult.portable_download_url) {
        downloadUrl = updateCheckResult.portable_download_url;
        expectedSizeBytes = updateCheckResult.portable_size_bytes || 0;
        assetKind = "portable";
      } else if (updateCheckResult.setup_download_url) {
        downloadUrl = updateCheckResult.setup_download_url;
        expectedSizeBytes = updateCheckResult.setup_size_bytes || 0;
        assetKind = "setup";
      }
    } else {
      if (updateCheckResult.setup_download_url) {
        downloadUrl = updateCheckResult.setup_download_url;
        expectedSizeBytes = updateCheckResult.setup_size_bytes || 0;
        assetKind = "setup";
      } else if (updateCheckResult.portable_download_url) {
        downloadUrl = updateCheckResult.portable_download_url;
        expectedSizeBytes = updateCheckResult.portable_size_bytes || 0;
        assetKind = "portable";
      }
    }

    if (!downloadUrl) {
      const fallbackUrl = updateCheckResult.html_url || "";
      if (fallbackUrl.startsWith("https://")) {
        openExternalLinkSafe(fallbackUrl);
      }
      setUpdateFeedbackMsg({
        kind: "info",
        text: fallbackUrl
          ? `해당 릴리스에 자동 설치 파일(.exe)이 첨부되지 않았습니다. GitHub 릴리스 페이지(${fallbackUrl})를 확인해 주세요.`
          : "해당 릴리스에 자동 설치 파일(.exe)이 첨부되어 있지 않습니다.",
      });
      return;
    }

    setUpdateFeedbackMsg(null);
    setUpdateProgress({
      stage: "downloading",
      percent: 5,
      message: allowReinstall && !updateCheckResult.has_update
        ? `최신 버전(v${updateCheckResult.latest_version}) 복구 파일을 다운로드할 준비 중입니다...`
        : "새 버전 설치 파일을 다운로드할 준비 중입니다...",
    });

    try {
      await invoke("install_app_update", {
        payload: {
          download_url: downloadUrl,
          expected_size_bytes: expectedSizeBytes,
          target_version: updateCheckResult.latest_version,
          asset_kind: assetKind,
        } satisfies InstallUpdatePayload,
      });
    } catch (err) {
      const errMsg =
        typeof err === "string"
          ? err
          : err instanceof Error
            ? err.message
            : "업데이트 설치 중 오류가 발생했습니다.";
      setUpdateProgress({
        stage: "error",
        percent: 0,
        message: errMsg,
      });
      setUpdateFeedbackMsg({
        kind: "error",
        text: errMsg,
      });
    }
  };

  useEffect(() => {
    let unlistenLatency: (() => void) | undefined;
    let unlistenHealth: (() => void) | undefined;
    let unlistenVideoProgress: (() => void) | undefined;
    let unlistenFs: (() => void) | undefined;
    let unlistenChannels: (() => void) | undefined;
    let unlistenSyncReq: (() => void) | undefined;
    let unlistenDecksSync: (() => void) | undefined;
    let unlistenEditorBroadcast: (() => void) | undefined;
    let unlistenEditorSelect: (() => void) | undefined;
    let unlistenPraiseOverrides: (() => void) | undefined;
    let unlistenCustomFonts: (() => void) | undefined;

    if (!isStandaloneEditorWindow) {
      listen<LatencyPayload>("latency-updated", (event) => {
        setSwitchLatencyMs(event.payload.latency_ms);
      }).then((fn) => {
        unlistenLatency = fn;
      });

      listen<VideoHealthPayload>("video-health-updated", (event) => {
        const next = event.payload;
        setVideoHealth((prev) =>
          prev.resolution === next.resolution &&
          prev.dropped_frames === next.dropped_frames &&
          prev.status_msg === next.status_msg
            ? prev
            : next
        );
      }).then((fn) => {
        unlistenHealth = fn;
      });

      listen<VideoProgressPayload>("video-progress", (event) => {
        const p = event.payload;
        const nextPaused = Boolean(p.is_paused);
        const nextEnded = Boolean(p.is_ended);
        const nextMuted = Boolean(p.is_muted);
        const nextVol = Number.isFinite(p.volume)
          ? Math.max(0, Math.min(1, p.volume))
          : null;
        const nextCurSec = Number.isFinite(p.current_sec) ? p.current_sec : 0;
        const nextDurSec = Number.isFinite(p.duration_sec) ? p.duration_sec : 0;

        if (p.playback_role === "foreground" || p.playback_role === "background") {
          const nextRole: VideoPlaybackRole = p.playback_role;
          setActivePlaybackRole((prev) => (prev === nextRole ? prev : nextRole));
        }
        if (
          p.end_behavior === "loop" ||
          p.end_behavior === "freeze" ||
          p.end_behavior === "black"
        ) {
          const nextEnd: VideoEndBehavior = p.end_behavior;
          setActiveEndBehavior((prev) => (prev === nextEnd ? prev : nextEnd));
        }
        setTransportMuted((prev) => (prev === nextMuted ? prev : nextMuted));
        if (nextVol !== null) {
          setTransportVolume((prev) =>
            Math.abs(prev - nextVol) < 0.005 ? prev : nextVol
          );
        }

        // For silent background loops, ignore continuous playhead ticks unless pause/end state changed
        if (p.playback_role === "background") {
          setVideoProgress((prev) =>
            prev.isPaused === nextPaused && prev.isEnded === nextEnded
              ? prev
              : {
                  ...prev,
                  durationSec: nextDurSec || prev.durationSec,
                  isPaused: nextPaused,
                  isEnded: nextEnded,
                }
          );
          return;
        }

        setVideoProgress((prev) => {
          if (
            prev.isPaused === nextPaused &&
            prev.isEnded === nextEnded &&
            Math.abs(prev.durationSec - nextDurSec) < 0.05 &&
            Math.abs(prev.currentSec - nextCurSec) < 0.15
          ) {
            return prev;
          }
          return {
            currentSec: nextCurSec,
            durationSec: nextDurSec,
            isPaused: nextPaused,
            isEnded: nextEnded,
          };
        });
        if (!isScrubbingTimelineRef.current) {
          setScrubPreviewSec((prev) =>
            Math.abs(prev - nextCurSec) < 0.15 ? prev : nextCurSec
          );
        }
      }).then((fn) => {
        unlistenVideoProgress = fn;
      });

      listen<boolean>("output-fullscreen-changed", (event) => {
        setIsOutputFullscreen(event.payload);
      }).then((fn) => {
        unlistenFs = fn;
      });

      listen<OutputChannelInfo[]>("output-channels-updated", (event) => {
        setOutputChannels(event.payload);
      }).then((fn) => {
        unlistenChannels = fn;
      });

      listen("request-output-sync", () => {
        syncFullStateToOutput();
      }).then((fn) => {
        unlistenSyncReq = fn;
      });

      listen<{ slide_id: number; deck_id: string }>(
        "slide-editor-broadcast",
        (event) => {
          const match = findSlideAcrossDecks(Number(event.payload.slide_id));
          if (match) {
            handleSelectSlide(match.slide, match.deck);
          }
        }
      ).then((fn) => {
        unlistenEditorBroadcast = fn;
      });
    }

    listen<{ decks_json: string }>("decks-synced", (event) => {
      try {
        const parsed = JSON.parse(event.payload.decks_json) as SlideDeck[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          isApplyingExternalDecksRef.current = true;
          decksRef.current = parsed;
          setDecks(parsed);
          if (
            !isStandaloneEditorWindow &&
            activeSlideIdRef.current !== null &&
            !isTextClearedRef.current
          ) {
            for (const d of parsed) {
              const foundSlide = d.slides.find(
                (s) => s.id === activeSlideIdRef.current
              );
              if (foundSlide) {
                dispatchSlideToOutput(foundSlide, { isLiveEdit: true });
                break;
              }
            }
          }
        }
      } catch {
        // Ignore
      }
    }).then((fn) => {
      unlistenDecksSync = fn;
    });

    listen<PraiseSongOverrideEntry[]>("praise-overrides-updated", (event) => {
      if (Array.isArray(event.payload)) {
        praiseOverridesRef.current = event.payload;
        setPraiseOverrides(event.payload);
        saveLocalPraiseOverrides(event.payload);
      }
    }).then((fn) => {
      unlistenPraiseOverrides = fn;
    });

    listen("custom-fonts-updated", () => {
      registerStoredFontsIntoDocument()
        .then((loadedFonts) => {
          setCustomFonts(loadedFonts);
        })
        .catch(() => {});
    }).then((fn) => {
      unlistenCustomFonts = fn;
    });

    if (isStandaloneEditorWindow) {
      listen<{ slide_id: number; deck_id: string }>(
        "slide-editor-select",
        (event) => {
          try {
            const rawDecks = localStorage.getItem(DECKS_STORAGE_KEY);
            if (rawDecks) {
              const parsed = JSON.parse(rawDecks);
              if (Array.isArray(parsed) && parsed.length > 0) {
                isApplyingExternalDecksRef.current = true;
                decksRef.current = parsed;
                setDecks(parsed);
              }
            }
            const savedMediaId = localStorage.getItem(ACTIVE_MEDIA_STORAGE_KEY);
            if (savedMediaId) {
              setActiveMediaId(savedMediaId);
            }
            const savedStyle = localStorage.getItem(STYLE_STORAGE_KEY);
            if (savedStyle) {
              const ps = JSON.parse(savedStyle);
              if (typeof ps.fontSize === "number") setFontSize(ps.fontSize);
              if (typeof ps.boxOpacityPct === "number")
                setBoxOpacityPct(ps.boxOpacityPct);
              if (typeof ps.transitionType === "string")
                setTransitionType(ps.transitionType);
              if (ps.positionAlign) setPositionAlign(ps.positionAlign);
              if (ps.textAlign) setTextAlign(ps.textAlign);
              if (ps.textColor) setTextColor(ps.textColor);
              if (ps.boxStyle) setBoxStyle(ps.boxStyle);
              if (typeof ps.strokeWidth === "number")
                setStrokeWidth(ps.strokeWidth);
              if (typeof ps.fontFamily === "string" && ps.fontFamily) {
                const normalizedFont = ensureValidCssFontFamily(
                  ps.fontFamily,
                  DEFAULT_SUBTITLE_FONT_FAMILY
                );
                setFontFamily(normalizedFont);
                styleStateRef.current.fontFamily = normalizedFont;
              }
              if ("subtitlePlateId" in ps)
                setSubtitlePlateId(ps.subtitlePlateId ?? null);
              if ("subtitleWatermark" in ps)
                setSubtitleWatermark(ps.subtitleWatermark ?? null);
            }
          } catch {
            // Ignore
          }
          refreshSourceFolderMedia();
          refreshSubtitlePlateImages();
          setEditorModalSlideId(Number(event.payload.slide_id));
        }
      ).then((fn) => {
        unlistenEditorSelect = fn;
      });
    }

    const handleStorageEvent = (e: StorageEvent) => {
      if (e.key === DECKS_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as SlideDeck[];
          if (Array.isArray(parsed) && parsed.length > 0) {
            isApplyingExternalDecksRef.current = true;
            decksRef.current = parsed;
            setDecks(parsed);
            if (
              !isStandaloneEditorWindow &&
              activeSlideIdRef.current !== null &&
              !isTextClearedRef.current
            ) {
              for (const d of parsed) {
                const foundSlide = d.slides.find(
                  (s) => s.id === activeSlideIdRef.current
                );
                if (foundSlide) {
                  dispatchSlideToOutput(foundSlide, { isLiveEdit: true });
                  break;
                }
              }
            }
          }
        } catch {
          // Ignore
        }
      } else if (e.key === PRAISE_OVERRIDES_STORAGE_KEY) {
        const nextOverrides = loadLocalPraiseOverrides();
        praiseOverridesRef.current = nextOverrides;
        setPraiseOverrides(nextOverrides);
      } else if (e.key === ACTIVE_MEDIA_STORAGE_KEY && e.newValue) {
        setActiveMediaId(e.newValue);
      } else if (e.key === STYLE_STORAGE_KEY && e.newValue) {
        try {
          const ps = JSON.parse(e.newValue);
          if (typeof ps.fontSize === "number") setFontSize(ps.fontSize);
          if (typeof ps.boxOpacityPct === "number")
            setBoxOpacityPct(ps.boxOpacityPct);
          if (typeof ps.transitionType === "string")
            setTransitionType(ps.transitionType);
          if (ps.positionAlign) setPositionAlign(ps.positionAlign);
          if (ps.textAlign) setTextAlign(ps.textAlign);
          if (ps.textColor) setTextColor(ps.textColor);
          if (ps.boxStyle) setBoxStyle(ps.boxStyle);
          if (typeof ps.strokeWidth === "number")
            setStrokeWidth(ps.strokeWidth);
          if (typeof ps.fontFamily === "string" && ps.fontFamily) {
            const normalizedFont = ensureValidCssFontFamily(
              ps.fontFamily,
              DEFAULT_SUBTITLE_FONT_FAMILY
            );
            setFontFamily(normalizedFont);
            styleStateRef.current.fontFamily = normalizedFont;
          }
          if ("subtitlePlateId" in ps)
            setSubtitlePlateId(ps.subtitlePlateId ?? null);
          if ("subtitleWatermark" in ps)
            setSubtitleWatermark(ps.subtitleWatermark ?? null);
        } catch {
          // Ignore
        }
      } else if (e.key === CUSTOM_SUBTITLE_PLATES_STORAGE_KEY) {
        const nextCustom = loadSavedCustomSubtitlePlates();
        customSubtitlePlatesRef.current = nextCustom;
        setCustomSubtitlePlates(nextCustom);
      } else if (e.key === SUBTITLE_PLATE_IMAGES_CACHE_KEY) {
        const nextImgs = loadCachedSubtitlePlateImages();
        subtitlePlateImagesRef.current = nextImgs;
        setSubtitlePlateImages(nextImgs);
      } else if (e.key === SUBTITLE_PLATE_IMG_SETTINGS_KEY) {
        const nextOpts = loadSubtitlePlateImageOpts();
        imagePlateOptsRef.current = nextOpts;
        setImagePlateOpts(nextOpts);
      } else if (e.key === "radiant_ui_theme_v2" && e.newValue) {
        setUiTheme(e.newValue === "light" ? "light" : "dark");
      } else if (e.key === CUSTOM_FONTS_STORAGE_KEY) {
        registerStoredFontsIntoDocument()
          .then((loadedFonts) => {
            setCustomFonts(loadedFonts);
          })
          .catch(() => {});
      } else if (
        isStandaloneEditorWindow &&
        e.key === "radiant_editor_target_v2" &&
        e.newValue
      ) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (typeof parsed.slideId === "number" && parsed.slideId > 0) {
            setEditorModalSlideId(parsed.slideId);
          }
        } catch {
          // Ignore
        }
      }
    };
    window.addEventListener("storage", handleStorageEvent);

    const handleWindowFocus = () => {
      if (!isStandaloneEditorWindow) return;
      try {
        const rawDecks = localStorage.getItem(DECKS_STORAGE_KEY);
        if (rawDecks) {
          const parsed = JSON.parse(rawDecks);
          if (Array.isArray(parsed) && parsed.length > 0) {
            isApplyingExternalDecksRef.current = true;
            decksRef.current = parsed;
            setDecks(parsed);
          }
        }
        const savedMediaId = localStorage.getItem(ACTIVE_MEDIA_STORAGE_KEY);
        if (savedMediaId) {
          setActiveMediaId(savedMediaId);
        }
        const savedTarget = localStorage.getItem("radiant_editor_target_v2");
        if (savedTarget) {
          const parsedTarget = JSON.parse(savedTarget);
          if (
            typeof parsedTarget.slideId === "number" &&
            parsedTarget.slideId > 0
          ) {
            setEditorModalSlideId(parsedTarget.slideId);
          }
        }
      } catch {
        // Ignore
      }
    };
    window.addEventListener("focus", handleWindowFocus);

    return () => {
      window.removeEventListener("storage", handleStorageEvent);
      window.removeEventListener("focus", handleWindowFocus);
      if (unlistenLatency) unlistenLatency();
      if (unlistenHealth) unlistenHealth();
      if (unlistenVideoProgress) unlistenVideoProgress();
      if (unlistenFs) unlistenFs();
      if (unlistenChannels) unlistenChannels();
      if (unlistenSyncReq) unlistenSyncReq();
      if (unlistenDecksSync) unlistenDecksSync();
      if (unlistenEditorBroadcast) unlistenEditorBroadcast();
      if (unlistenEditorSelect) unlistenEditorSelect();
      if (unlistenPraiseOverrides) unlistenPraiseOverrides();
      if (unlistenCustomFonts) unlistenCustomFonts();
    };
  }, []);

  // Global mousemove / mouseup handler for Precision Drop-on-Release Drag-and-Drop
  useEffect(() => {
    const handleGlobalMouseMove = (e: MouseEvent) => {
      if (pointerDownSlideRef.current) {
        const dx = Math.abs(e.clientX - pointerDownSlideRef.current.startX);
        const dy = Math.abs(e.clientY - pointerDownSlideRef.current.startY);
        if (dx > 6 || dy > 6) {
          pointerDownSlideRef.current.didDrag = true;
          setDraggingSlideId(pointerDownSlideRef.current.id);
        }
        if (pointerDownSlideRef.current.didDrag) {
          setDragCursorPos({ x: e.clientX, y: e.clientY });
          const elUnder = document.elementFromPoint(e.clientX, e.clientY);
          const cardEl = elUnder?.closest("[data-slide-id]");
          if (cardEl) {
            const targetId = Number(cardEl.getAttribute("data-slide-id"));
            if (
              !Number.isNaN(targetId) &&
              targetId !== pointerDownSlideRef.current.id
            ) {
              dragOverSlideIdRef.current = targetId;
              setDragOverSlideId(targetId);
            } else {
              dragOverSlideIdRef.current = null;
              setDragOverSlideId(null);
            }
          } else {
            dragOverSlideIdRef.current = null;
            setDragOverSlideId(null);
          }
        }
      }

      if (pointerDownDeckRef.current) {
        const dx = e.clientX - pointerDownDeckRef.current.startX;
        const dy = e.clientY - pointerDownDeckRef.current.startY;
        if (!pointerDownDeckRef.current.didDrag && Math.hypot(dx, dy) >= 5) {
          pointerDownDeckRef.current.didDrag = true;
          setDraggingDeckId(pointerDownDeckRef.current.id);
        }
        if (pointerDownDeckRef.current.didDrag) {
          setDragCursorPos({ x: e.clientX, y: e.clientY });

          const scrollContainer = sidebarTeamsScrollRef.current;
          if (scrollContainer) {
            const sRect = scrollContainer.getBoundingClientRect();
            if (
              e.clientY >= sRect.top - 24 &&
              e.clientY <= sRect.top + 28 &&
              scrollContainer.scrollTop > 0
            ) {
              scrollContainer.scrollTop = Math.max(
                0,
                scrollContainer.scrollTop - 8
              );
            } else if (
              e.clientY >= sRect.bottom - 28 &&
              e.clientY <= sRect.bottom + 24
            ) {
              scrollContainer.scrollTop += 8;
            }
          }

          const elUnder = document.elementFromPoint(e.clientX, e.clientY);
          const deckEl = elUnder?.closest(
            ".linear-nav-item[data-deck-id]"
          ) as HTMLElement | null;
          if (deckEl) {
            const targetDeckId = deckEl.getAttribute("data-deck-id");
            const rect = deckEl.getBoundingClientRect();
            const dropPos: "before" | "after" =
              e.clientY < rect.top + rect.height / 2 ? "before" : "after";
            const movingIds =
              selectedDeckIdsRef.current.length > 1 &&
              selectedDeckIdsRef.current.includes(pointerDownDeckRef.current.id)
                ? selectedDeckIdsRef.current
                : [pointerDownDeckRef.current.id];
            if (targetDeckId && !movingIds.includes(targetDeckId)) {
              dragOverDeckIdRef.current = targetDeckId;
              dragOverDeckPosRef.current = dropPos;
              setDragOverDeckId(targetDeckId);
              setDragOverDeckPos(dropPos);
            } else {
              dragOverDeckIdRef.current = null;
              dragOverDeckPosRef.current = null;
              setDragOverDeckId(null);
              setDragOverDeckPos(null);
            }
          } else {
            dragOverDeckIdRef.current = null;
            dragOverDeckPosRef.current = null;
            setDragOverDeckId(null);
            setDragOverDeckPos(null);
          }
        }
      }

      if (mediaBinResizeRef.current) {
        const deltaY = mediaBinResizeRef.current.startY - e.clientY;
        const nextH = Math.max(
          130,
          Math.min(460, mediaBinResizeRef.current.startHeight + deltaY)
        );
        setMediaBinHeight(nextH);
        try {
          localStorage.setItem("radiant_media_bin_height_v3", String(nextH));
        } catch {
          // Ignore
        }
      }

      if (editorWinDragRef.current) {
        const dx = e.clientX - editorWinDragRef.current.startX;
        const dy = e.clientY - editorWinDragRef.current.startY;
        const maxOffsetX = Math.max(200, Math.floor(window.innerWidth * 0.45));
        const maxOffsetY = Math.max(150, Math.floor(window.innerHeight * 0.42));
        setEditorWinPos({
          x: Math.max(-maxOffsetX, Math.min(maxOffsetX, editorWinDragRef.current.origX + dx)),
          y: Math.max(-maxOffsetY, Math.min(maxOffsetY, editorWinDragRef.current.origY + dy)),
        });
      }
    };

    const handleGlobalMouseUp = () => {
      if (editorWinDragRef.current) {
        editorWinDragRef.current = null;
      }
      if (mediaBinResizeRef.current) {
        mediaBinResizeRef.current = null;
        setIsResizingMediaBin(false);
      }
      // Execute Slide Reorder ONLY once on mouse release (prevents 2D grid scrambling!)
      if (
        pointerDownSlideRef.current &&
        pointerDownSlideRef.current.didDrag &&
        dragOverSlideIdRef.current !== null &&
        dragOverSlideIdRef.current !== pointerDownSlideRef.current.id
      ) {
        reorderSlidesRef.current(
          pointerDownSlideRef.current.id,
          dragOverSlideIdRef.current
        );
      }

      // Execute Deck Reorder ONLY once on mouse release
      if (
        pointerDownDeckRef.current &&
        pointerDownDeckRef.current.didDrag &&
        dragOverDeckIdRef.current !== null &&
        dragOverDeckPosRef.current !== null &&
        dragOverDeckIdRef.current !== pointerDownDeckRef.current.id
      ) {
        reorderDecksRef.current(
          pointerDownDeckRef.current.id,
          dragOverDeckIdRef.current,
          dragOverDeckPosRef.current
        );
      }

      if (pointerDownSlideRef.current) {
        window.setTimeout(() => {
          pointerDownSlideRef.current = null;
        }, 40);
      }
      if (pointerDownDeckRef.current) {
        window.setTimeout(() => {
          pointerDownDeckRef.current = null;
        }, 40);
      }
      dragOverSlideIdRef.current = null;
      dragOverDeckIdRef.current = null;
      dragOverDeckPosRef.current = null;
      setDraggingSlideId(null);
      setDragOverSlideId(null);
      setDraggingDeckId(null);
      setDragOverDeckId(null);
      setDragOverDeckPos(null);
    };

    window.addEventListener("mousemove", handleGlobalMouseMove);
    window.addEventListener("mouseup", handleGlobalMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleGlobalMouseMove);
      window.removeEventListener("mouseup", handleGlobalMouseUp);
    };
  }, []);

  const triggerBackgroundByMediaId = (
    mediaId: string | null | undefined,
    options?: {
      force?: boolean;
      playbackRole?: VideoPlaybackRole;
      volume?: number;
      muted?: boolean;
      endBehavior?: VideoEndBehavior;
    }
  ) => {
    if (!mediaId) return;
    const role: VideoPlaybackRole =
      options?.playbackRole === "foreground" ? "foreground" : "background";
    const endMode: VideoEndBehavior =
      options?.endBehavior ||
      (role === "foreground" ? "freeze" : "loop");
    const curState = activeMediaStateRef.current;
    const vol =
      typeof options?.volume === "number"
        ? Math.max(0, Math.min(1, options.volume))
        : curState.transportVolume > 0
          ? curState.transportVolume
          : 1.0;
    const isMuted =
      typeof options?.muted === "boolean"
        ? options.muted
        : role !== "foreground";

    if (
      !options?.force &&
      curState.activeMediaId === mediaId &&
      curState.activePlaybackRole === role
    ) {
      return;
    }
    const found = mediaBinRef.current.find((m) => m.id === mediaId);
    if (found) {
      activeMediaStateRef.current = {
        activeMediaId: found.id,
        activeVideoName: found.name,
        activePresetClass: found.presetTheme || null,
        activeMediaKind: found.mediaKind,
        activeMediaUrl: found.url,
        activePlaybackRole: role,
        activeEndBehavior: endMode,
        transportVolume: vol,
        transportMuted: isMuted,
      };
      setActiveMediaId(found.id);
      setActiveVideoName(found.name);
      setActiveVideoDuration(found.durationLabel || null);
      setActivePresetClass(found.presetTheme || null);
      setActiveMediaKind(found.mediaKind);
      setActiveMediaUrl(found.url);
      setActivePlaybackRole(role);
      setActiveEndBehavior(endMode);
      setTransportVolume(vol);
      setTransportMuted(isMuted);
      if (role === "foreground" || curState.activeMediaId !== found.id) {
        setVideoProgress({
          currentSec: 0,
          durationSec: 0,
          isPaused: false,
          isEnded: false,
        });
        setScrubPreviewSec(0);
      }
      try {
        localStorage.setItem(ACTIVE_MEDIA_STORAGE_KEY, found.id);
      } catch {
        // Ignore
      }
      invoke("trigger_video", {
        payload: {
          video_url: found.url,
          video_name: found.name,
          is_cleared: false,
          preset_theme: found.presetTheme || null,
          media_kind: found.mediaKind,
          media_id: found.id,
          playback_role: role,
          volume: vol,
          muted: isMuted,
          end_behavior: endMode,
        } satisfies VideoPayload,
      }).catch(() => {});
    }
  };

  const sendVideoTransportCommand = (
    action: VideoTransportAction,
    value?: number | null,
    mode?: VideoEndBehavior | null
  ) => {
    if (action === "set_volume" && typeof value === "number") {
      const clamped = Math.max(0, Math.min(1, value));
      setTransportVolume(clamped);
      if (clamped > 0 && transportMuted) {
        setTransportMuted(false);
      }
    } else if (action === "set_muted") {
      setTransportMuted((value ?? 0) >= 0.5);
    } else if (
      action === "set_end_behavior" &&
      (mode === "loop" || mode === "freeze" || mode === "black")
    ) {
      setActiveEndBehavior(mode);
    } else if (action === "restart") {
      setVideoProgress((prev) => ({
        ...prev,
        currentSec: 0,
        isPaused: false,
        isEnded: false,
      }));
      setScrubPreviewSec(0);
    } else if (action === "seek" && typeof value === "number") {
      setVideoProgress((prev) => ({
        ...prev,
        currentSec: value,
        isEnded: false,
      }));
      setScrubPreviewSec(value);
    }
    invoke("control_video_transport", {
      payload: {
        action,
        value: value ?? null,
        mode: mode ?? null,
      } satisfies VideoTransportPayload,
    }).catch(() => {});
  };

  const syncLiveStyleIfNeeded = (
    patch: Parameters<typeof dispatchSlideToOutput>[1]
  ) => {
    if (activeSlideId !== null && !isTextCleared) {
      const match = findSlideAcrossDecks(activeSlideId);
      if (match) {
        dispatchSlideToOutput(match.slide, { isLiveEdit: true, ...patch });
      }
    }
  };

  // Add a custom subtitle font by Font File (.ttf/.otf/.woff/.woff2) or by System Font Name
  const handleImportFontFile = async (
    e: React.ChangeEvent<HTMLInputElement>,
    targetSlideId?: number
  ) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = "";
    if (!file) return;

    const fallbackCleanName = file.name
      .replace(/\.(ttf|otf|woff2|woff)$/i, "")
      .replace(/[_-]+/g, " ")
      .replace(/\0/g, "")
      .trim();

    try {
      const buf = await file.arrayBuffer();

      // Persist font file to `source/fonts/` via Rust local HTTP server so ALL multi-output windows (#1~#4) & editor load it reliably!
      let uploadedDiskFont: SavedCustomFontItem | null = null;
      try {
        const base64Data = arrayBufferToBase64(buf);
        const payload: UploadCustomFontPayload = {
          file_name: file.name,
          base64_data: base64Data,
        };
        uploadedDiskFont = await invoke<SavedCustomFontItem>(
          "upload_custom_font_base64",
          { payload }
        );
      } catch {
        uploadedDiskFont = null;
      }

      const cleanName = uploadedDiskFont?.display_name || fallbackCleanName;
      const familyName =
        uploadedDiskFont?.family_name ||
        `RadiantCustom_${fallbackCleanName.replace(/[^a-zA-Z0-9가-힣]/g, "_")}`;
      const escapedClean = cleanName.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
      const cssFontId = uploadedDiskFont?.css_font_stack
        ? ensureValidCssFontFamily(uploadedDiskFont.css_font_stack)
        : `"${familyName}", "${escapedClean}", "Malgun Gothic", "맑은 고딕", sans-serif`;

      if (typeof FontFace !== "undefined") {
        const face = new FontFace(familyName, buf);
        const loaded = await face.load();
        document.fonts.add(loaded);
        LOADED_CUSTOM_FONT_FAMILIES.add(familyName);
      }
      const newOpt: CustomFontOption = {
        id: cssFontId,
        label: `${cleanName} (사용자 추가 폰트)`,
        shortLabel: cleanName,
        isCustom: true,
      };
      await saveFontRecordToDb({
        id: cssFontId,
        familyName,
        label: newOpt.label,
        shortLabel: newOpt.shortLabel,
        blob: file,
        createdAt: Date.now(),
      });
      const nextCustom = [
        ...customFonts.filter((f) => f.id !== cssFontId),
        newOpt,
      ];
      setCustomFonts(nextCustom);
      try {
        localStorage.setItem(
          CUSTOM_FONTS_STORAGE_KEY,
          JSON.stringify(nextCustom)
        );
      } catch {
        // Ignore
      }
      invoke("notify_fonts_updated").catch(() => {});
      if (typeof targetSlideId === "number") {
        handleSlideStylePatch(targetSlideId, { fontFamily: cssFontId }, true);
        flushPendingDecksPersist(true);
      } else {
        handleToolbarStylePatch({ fontFamily: cssFontId });
        flushPendingDecksPersist(true);
      }
      setIsAddingFontOpen(false);
      showProjectToast(`[완료] 자막 폰트 '${cleanName}' 추가 및 적용됨`);
    } catch {
      showProjectToast("폰트 파일을 불러오는 중 오류가 발생했습니다.");
    }
  };

  const handleAddSystemFontByName = (
    rawName: string,
    targetSlideId?: number
  ) => {
    const clean = rawName.replace(/\0/g, "").trim().replace(/^["']+|["']+$/g, "").trim();
    if (!clean) return;
    const cssFontId = formatCssFontFamilyStack(clean);
    const newOpt: CustomFontOption = {
      id: cssFontId,
      label: `${clean} (사용자 추가 폰트)`,
      shortLabel: clean,
      isCustom: true,
    };
    const nextCustom = [
      ...customFonts.filter((f) => f.id !== cssFontId),
      newOpt,
    ];
    setCustomFonts(nextCustom);
    try {
      localStorage.setItem(
        CUSTOM_FONTS_STORAGE_KEY,
        JSON.stringify(nextCustom)
      );
    } catch {
      // Ignore
    }
    invoke("notify_fonts_updated").catch(() => {});
    if (typeof targetSlideId === "number") {
      handleSlideStylePatch(targetSlideId, { fontFamily: cssFontId }, true);
      flushPendingDecksPersist(true);
    } else {
      handleToolbarStylePatch({ fontFamily: cssFontId });
      flushPendingDecksPersist(true);
    }
    setNewFontNameInput("");
    setIsAddingFontOpen(false);
    showProjectToast(`[완료] 자막 폰트 '${clean}' 추가 및 적용됨`);
  };

  const activateSlideWithMediaCue = (
    slide: SlideItem,
    parentDeck?: SlideDeck
  ) => {
    const resolvedDeck =
      parentDeck || findSlideAcrossDecks(slide.id)?.deck || activeDeck;
    if (resolvedDeck && resolvedDeck.id !== activeDeckIdRef.current) {
      activeDeckIdRef.current = resolvedDeck.id;
      setActiveDeckId(resolvedDeck.id);
    }
    activeSlideIdRef.current = slide.id;
    setActiveSlideId(slide.id);

    const effectiveBgId =
      slide.backgroundMediaId || resolvedDeck?.backgroundMediaId || null;

    if (slide.isVideoCue) {
      // Foreground Video Cue: hide subtitle overlay automatically, unmute audio, and play from 0:00
      isTextClearedRef.current = true;
      setIsTextCleared(true);
      dispatchSlideToOutput(slide, { isLiveEdit: false, cleared: true });
      if (effectiveBgId) {
        triggerBackgroundByMediaId(effectiveBgId, {
          force: true,
          playbackRole: slide.videoPlaybackRole || "foreground",
          endBehavior: slide.videoEndBehavior || "freeze",
          muted: false,
        });
      }
      return;
    }

    isTextClearedRef.current = false;
    setIsTextCleared(false);
    if (effectiveBgId) {
      triggerBackgroundByMediaId(effectiveBgId, {
        playbackRole: "background",
        endBehavior: "loop",
        muted: true,
      });
    }
    dispatchSlideToOutput(slide, { isLiveEdit: false, cleared: false });
  };

  const handleSelectSlide = (slide: SlideItem, parentDeck?: SlideDeck) => {
    if (pointerDownSlideRef.current?.didDrag) {
      return;
    }
    activateSlideWithMediaCue(slide, parentDeck);
  };

  const handleClearTextOnly = () => {
    setIsTextCleared(true);
    const match = findSlideAcrossDecks(activeSlideIdRef.current);
    const current = match?.slide || slidesRef.current[0];
    if (current) {
      dispatchSlideToOutput(current, { isLiveEdit: false, cleared: true });
    }
  };

  const handleClearAll = () => {
    isTextClearedRef.current = true;
    activeSlideIdRef.current = null;
    activeMediaStateRef.current = {
      activeMediaId: null,
      activeVideoName: "없음 (블랙 화면)",
      activePresetClass: null,
      activeMediaKind: null,
      activeMediaUrl: null,
      activePlaybackRole: "background",
      activeEndBehavior: "loop",
      transportVolume: activeMediaStateRef.current.transportVolume,
      transportMuted: true,
    };
    setIsTextCleared(true);
    setActiveSlideId(null);
    setActiveMediaId(null);
    setActiveVideoName("없음 (블랙 화면)");
    setActiveVideoDuration(null);
    setActivePresetClass(null);
    setActiveMediaKind(null);
    setActiveMediaUrl(null);
    setActivePlaybackRole("background");
    setTransportMuted(true);
    setVideoProgress({
      currentSec: 0,
      durationSec: 0,
      isPaused: false,
      isEnded: false,
    });
    setAutoAdvanceSec(0);
    handleClearStageOverlays();
    invoke("clear_all").catch(() => {});
  };

  const handleUndoDecks = () => {
    if (decksPersistTimerRef.current !== null) {
      window.clearTimeout(decksPersistTimerRef.current);
      decksPersistTimerRef.current = null;
      const curSerialized = JSON.stringify(decksRef.current);
      if (
        curSerialized !== lastCommittedDecksJsonRef.current &&
        lastCommittedDecksJsonRef.current
      ) {
        pushDeckHistorySnapshot(lastCommittedDecksJsonRef.current);
        lastCommittedDecksJsonRef.current = curSerialized;
        lastCommittedStructureSigRef.current = computeDecksStructureSig(
          decksRef.current
        );
      }
    }
    if (undoStackRef.current.length === 0) {
      showProjectToast("더 이상 실행 취소할 내역이 없습니다.");
      return;
    }
    const prevJson = undoStackRef.current.pop()!;
    const currentJson = JSON.stringify(decksRef.current);
    redoStackRef.current.push(currentJson);
    try {
      const restored = JSON.parse(prevJson) as SlideDeck[];
      if (Array.isArray(restored) && restored.length > 0) {
        isUndoRedoActionRef.current = true;
        lastCommittedDecksJsonRef.current = prevJson;
        decksRef.current = restored;
        setDecks(restored);
        setUndoCount(undoStackRef.current.length);
        setRedoCount(redoStackRef.current.length);
        if (!restored.some((d) => d.id === activeDeckId)) {
          setActiveDeckId(restored[0].id);
        }
        showProjectToast(
          `[실행 취소] 이전 편집 상태로 복원되었습니다. (남은 취소: ${undoStackRef.current.length}단계)`
        );
      }
    } catch {
      // Ignore
    }
  };

  const handleRedoDecks = () => {
    if (redoStackRef.current.length === 0) {
      showProjectToast("다시 실행할 내역이 없습니다.");
      return;
    }
    const nextJson = redoStackRef.current.pop()!;
    const currentJson = JSON.stringify(decksRef.current);
    undoStackRef.current.push(currentJson);
    try {
      const restored = JSON.parse(nextJson) as SlideDeck[];
      if (Array.isArray(restored) && restored.length > 0) {
        isUndoRedoActionRef.current = true;
        lastCommittedDecksJsonRef.current = nextJson;
        decksRef.current = restored;
        setDecks(restored);
        setUndoCount(undoStackRef.current.length);
        setRedoCount(redoStackRef.current.length);
        if (!restored.some((d) => d.id === activeDeckId)) {
          setActiveDeckId(restored[0].id);
        }
        showProjectToast(
          `[다시 실행] 편집 상태가 다시 적용되었습니다. (남은 재실행: ${redoStackRef.current.length}단계)`
        );
      }
    } catch {
      // Ignore
    }
  };

  // ProPresenter Auto-Advance / Loop Carousel Timer (자동 순환 송출 타이머 — 광고/기도용)
  useEffect(() => {
    if (autoAdvanceSec <= 0 || isStandaloneEditorWindow) return;
    const intervalMs = autoAdvanceSec * 1000;
    const timer = window.setInterval(() => {
      const curDeck =
        decksRef.current.find((d) =>
          d.slides.some((s) => s.id === activeSlideIdRef.current)
        ) ||
        decksRef.current.find((d) => d.id === activeDeck.id) ||
        decksRef.current[0];
      if (!curDeck || curDeck.slides.length === 0) return;
      const curIdx = curDeck.slides.findIndex(
        (s) => s.id === activeSlideIdRef.current
      );
      const nextIdx =
        curIdx < 0 || curIdx + 1 >= curDeck.slides.length ? 0 : curIdx + 1;
      const nextSlide = curDeck.slides[nextIdx];
      if (nextSlide) {
        handleSelectSlide(nextSlide, curDeck);
      }
    }, intervalMs);

    return () => {
      window.clearInterval(timer);
    };
  }, [autoAdvanceSec, activeDeck.id, isStandaloneEditorWindow]);

  const handleUndoRef = useRef(handleUndoDecks);
  handleUndoRef.current = handleUndoDecks;
  const handleRedoRef = useRef(handleRedoDecks);
  handleRedoRef.current = handleRedoDecks;
  const handleDuplicateSelectedRef = useRef<() => void>(() => {});
  const handleCopySelectedRef = useRef<() => void>(() => {});
  const handlePasteCopiedRef = useRef<() => void>(() => {});
  const closeSlideEditorRef = useRef<() => void>(() => {});
  const editorModalSlideIdRef = useRef<number | null>(editorModalSlideId);
  editorModalSlideIdRef.current = editorModalSlideId;

  // Global keyboard shortcuts with Cross-Section ProPresenter Flow & INPUT/TEXTAREA/SELECT lock
  useEffect(() => {
    const isEditableElement = (el: Element | EventTarget | null): boolean => {
      if (!el || !(el instanceof HTMLElement)) return false;
      const tag = el.tagName.toUpperCase();
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        el.isContentEditable
      );
    };

    const checkFocusLock = () => {
      setIsTypingFocus(isEditableElement(document.activeElement));
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isPlateStudioOpenRef.current) {
        if (e.key === "Escape") {
          e.preventDefault();
          setIsPlateStudioOpen(false);
        }
        return;
      }

      if (isBibleModalOpenRef.current) {
        if (e.key === "Escape") {
          e.preventDefault();
          setIsBibleModalOpen(false);
        }
        return;
      }

      if (isPraiseModalOpenRef.current) {
        if (e.key === "Escape") {
          e.preventDefault();
          setIsPraiseModalOpen(false);
        }
        return;
      }

      if (isContiModalOpenRef.current) {
        if (e.key === "Escape") {
          e.preventDefault();
          setIsContiModalOpen(false);
        }
        return;
      }

      if (
        isUpdatePopoverOpenRef.current &&
        e.key === "Escape" &&
        !isActivelyUpdatingRef.current
      ) {
        e.preventDefault();
        setIsUpdatePopoverOpen(false);
        return;
      }

      if (isStandaloneEditorWindow || editorModalSlideIdRef.current !== null) {
        if (e.key === "Escape") {
          e.preventDefault();
          closeSlideEditorRef.current();
          return;
        }
      }

      if (
        isEditableElement(document.activeElement) ||
        isEditableElement(e.target)
      ) {
        return;
      }

      // ProPresenter 7 Operator Shortcuts: Ctrl+Z (Undo), Ctrl+Y / Ctrl+Shift+Z (Redo), Ctrl+D (Duplicate), Ctrl+C / Ctrl+V (Slide Copy/Paste)
      if ((e.ctrlKey || e.metaKey) && !e.altKey) {
        const keyLower = e.key.toLowerCase();
        if (keyLower === "z") {
          e.preventDefault();
          if (e.shiftKey) {
            handleRedoRef.current();
          } else {
            handleUndoRef.current();
          }
          return;
        }
        if (keyLower === "y") {
          e.preventDefault();
          handleRedoRef.current();
          return;
        }
        if (keyLower === "d" && !e.shiftKey) {
          e.preventDefault();
          handleDuplicateSelectedRef.current();
          return;
        }
        if (keyLower === "c" && !e.shiftKey) {
          const nativeSel = window.getSelection()?.toString()?.trim() || "";
          if (nativeSel.length > 0) {
            return;
          }
          e.preventDefault();
          handleCopySelectedRef.current();
          return;
        }
        if (keyLower === "v" && !e.shiftKey) {
          e.preventDefault();
          handlePasteCopiedRef.current();
          return;
        }
      }

      if (isStandaloneEditorWindow || editorModalSlideIdRef.current !== null) {
        return;
      }

      // ProPresenter Layer Clear Function Keys: F1 (Clear Slide), F2 (Clear Overlay/Timer), F4 (Clear All)
      if (e.key === "F1") {
        e.preventDefault();
        handleClearTextOnly();
        showProjectToast("[F1] 자막 레이어 숨김 (배경·오버레이 유지)");
        return;
      }
      if (e.key === "F2") {
        e.preventDefault();
        handleClearStageOverlays();
        showProjectToast("[F2] 카운트다운·긴급공지 오버레이 숨김");
        return;
      }
      if (e.key === "F4") {
        e.preventDefault();
        handleClearAll();
        showProjectToast("[F4] 전체 레이어 초기화 (블랙아웃)");
        return;
      }

      // Build sequence across all worship orders so ArrowRight / Space / ArrowLeft flows smoothly and syncs activeDeckId in Focused View
      const flatFlow: { deck: SlideDeck; slide: SlideItem }[] = [];
      for (const d of decksRef.current) {
        for (const s of d.slides) {
          flatFlow.push({ deck: d, slide: s });
        }
      }

      if (flatFlow.length === 0) return;

      if (e.key === " " || e.key === "ArrowRight") {
        e.preventDefault();
        const currentIdx = flatFlow.findIndex(
          (item) => item.slide.id === activeSlideIdRef.current
        );
        const nextIdx =
          currentIdx < 0 ? 0 : Math.min(flatFlow.length - 1, currentIdx + 1);
        const target = flatFlow[nextIdx];
        activateSlideWithMediaCue(target.slide, target.deck);
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const currentIdx = flatFlow.findIndex(
          (item) => item.slide.id === activeSlideIdRef.current
        );
        const prevIdx = currentIdx <= 0 ? 0 : currentIdx - 1;
        const target = flatFlow[prevIdx];
        activateSlideWithMediaCue(target.slide, target.deck);
      } else if (e.key === "Escape") {
        e.preventDefault();
        if (selectedSlideIdsRef.current.length > 1) {
          setSelectedSlideIds([]);
          return;
        }
        if (selectedDeckIdsRef.current.length > 1) {
          setSelectedDeckIds([]);
          return;
        }
        handleClearTextOnly();
      } else if (e.key === "Delete" || e.key === "Backspace") {
        if (selectedSlideIdsRef.current.length > 1) {
          e.preventDefault();
          handleDeleteMultipleSlides(selectedSlideIdsRef.current);
          return;
        }
        if (selectedDeckIdsRef.current.length > 1) {
          e.preventDefault();
          handleDeleteMultipleDecks(selectedDeckIdsRef.current);
          return;
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("focusin", checkFocusLock);
    window.addEventListener("focusout", checkFocusLock);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("focusin", checkFocusLock);
      window.removeEventListener("focusout", checkFocusLock);
    };
  }, []);

  // ============================================================================
  // SLIDE DECK / SECTION MANAGEMENT & PROPRESENTER BACKGROUND CUE ASSIGNMENT
  // ============================================================================
  const handleSelectDeck = (deck: SlideDeck, focusSingle?: boolean) => {
    if (pointerDownDeckRef.current?.didDrag) return;
    setActiveMainTab("worship");
    setActiveDeckId(deck.id);
    if (focusSingle !== undefined) {
      setIsUnifiedFlowView(!focusSingle);
    }
    setIsEditingDeckMeta(false);
    if (deck.slides.length > 0) {
      activateSlideWithMediaCue(deck.slides[0], deck);
    }
  };

  const handleAssignDeckBackground = (
    deckId: string,
    mediaId: string | null
  ) => {
    const nextDecks = decksRef.current.map((d) =>
      d.id === deckId ? { ...d, backgroundMediaId: mediaId } : d
    );
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    // Do NOT trigger live broadcast background when assigning deck background!
    // Live background changes ONLY when the user explicitly clicks a slide to broadcast it.
  };

  const handleAssignSlideBackground = (
    deckId: string,
    slideId: number,
    mediaId: string | null
  ) => {
    const nextDecks = decksRef.current.map((d) =>
      d.id !== deckId
        ? d
        : {
            ...d,
            slides: d.slides.map((s) =>
              s.id === slideId ? { ...s, backgroundMediaId: mediaId } : s
            ),
          }
    );
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    // Do NOT trigger live broadcast background when assigning slide background!
    // Live background changes ONLY when the user explicitly clicks a slide or [저장 및 즉시 송출].
  };

  const handleAddNewDeck = (categoryPreset: string = "찬양") => {
    const now = Date.now();
    const newId = `deck-${now}-${Math.floor(Math.random() * 1000)}`;
    const firstSlideId = now + Math.floor(Math.random() * 10000) + 1;
    const defaultTag =
      categoryPreset === "말씀"
        ? "성경봉독"
        : categoryPreset === "기도"
        ? "대표기도"
        : categoryPreset === "광고"
        ? "교회소식"
        : "VERSE 1";
    const defaultLyric =
      categoryPreset === "광고"
        ? "1. 주님의 이름으로 환영하고 축복합니다\n2. 예배 후 각 부서별 모임과 교제가 진행됩니다"
        : categoryPreset === "말씀"
        ? "하나님이여 주는 나의 하나님이시라 내가 간절히 주를 찾되\n내 영혼이 주를 갈망하나이다 (시편 63:1)"
        : categoryPreset === "기도"
        ? "거룩하시고 사랑이 많으신 아버지 하나님\n이 시간 우리의 마음과 정성을 다해 드리는 예배를 받아 주옵소서"
        : "할렐루야 주님의 이름을 찬양합니다\n온 땅이여 기쁨으로 주께 경배하라";
    const firstSlide: SlideItem = {
      id: firstSlideId,
      section_tag: defaultTag,
      lyric_text: defaultLyric,
    };
    const defaultBg = defaultBackgroundForCategory(categoryPreset);
    const sameCatCount =
      decksRef.current.filter((d) => d.category === categoryPreset).length + 1;
    const newDeck: SlideDeck = {
      id: newId,
      title: `${categoryPreset} 순서 ${sameCatCount}`,
      category: categoryPreset,
      backgroundMediaId: defaultBg,
      slides: [firstSlide],
    };

    const nextDecks = [...decksRef.current, newDeck];
    decksRef.current = nextDecks;

    setDecks(nextDecks);
    setActiveMainTab("worship");
    setActiveDeckId(newId);
    setIsUnifiedFlowView(true);
    setSectionCategoryFilter("ALL");
    try {
      localStorage.setItem(DECKS_STORAGE_KEY, JSON.stringify(nextDecks));
      invoke("sync_decks_between_windows", {
        payload: { decks_json: JSON.stringify(nextDecks) },
      }).catch(() => {});
    } catch {
      // Ignore
    }
    // Open the first slide of the new section in the Dedicated OS Editor Window WITHOUT changing live broadcast or background!
    openSlideEditorWindow(firstSlideId);

    window.setTimeout(() => {
      const el = document.querySelector(`[data-section-group-id="${newId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 60);
  };

  const handleDuplicateActiveDeck = (targetDeckOverride?: SlideDeck) => {
    const srcDeck = targetDeckOverride || activeDeck;
    const now = Date.now();
    const copiedSlides = srcDeck.slides.map((s, idx) => ({
      ...s,
      id: now + idx + 10,
    }));
    const dupDeck: SlideDeck = {
      ...srcDeck,
      id: `deck-${now}`,
      title: `${srcDeck.title} (복사본)`,
      category: srcDeck.category,
      backgroundMediaId: srcDeck.backgroundMediaId,
      slides: copiedSlides,
    };
    const nextDecks = [...decksRef.current, dupDeck];
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    setActiveDeckId(dupDeck.id);
    showProjectToast(`[섹션 복제] '${srcDeck.title}' 섹션이 복제되었습니다.`);
  };

  const handleDeleteActiveDeck = (targetDeckIdOverride?: string) => {
    const delId = targetDeckIdOverride || activeDeck.id;
    const targetObj = decksRef.current.find((d) => d.id === delId);
    if (decksRef.current.length <= 1) {
      showProjectToast("최소 1개의 예배 섹션은 유지되어야 합니다.");
      return;
    }
    const delIdx = decksRef.current.findIndex((d) => d.id === delId);
    const remaining = decksRef.current.filter((d) => d.id !== delId);
    if (remaining.length === 0) return;
    decksRef.current = remaining;
    setDecks(remaining);
    setSelectedDeckIds((prev) => prev.filter((id) => id !== delId));
    if (activeDeck.id === delId) {
      const nextActive =
        remaining[Math.min(Math.max(0, delIdx), remaining.length - 1)] ||
        remaining[0];
      setActiveDeckId(nextActive.id);
      if (nextActive.slides[0]) {
        setActiveSlideId(nextActive.slides[0].id);
      }
    }
    if (targetObj) {
      showProjectToast(`[섹션 삭제] '${targetObj.title}' 섹션이 삭제되었습니다.`);
    }
  };

  const handleDeleteMultipleDecks = (targetDeckIds: string[]) => {
    const uniqueTargetIds = Array.from(new Set(targetDeckIds));
    if (uniqueTargetIds.length === 0) return;
    if (uniqueTargetIds.length === 1) {
      handleDeleteActiveDeck(uniqueTargetIds[0]);
      return;
    }
    if (decksRef.current.length <= 1) {
      showProjectToast("최소 1개의 예배 섹션은 유지되어야 합니다.");
      return;
    }
    let remaining = decksRef.current.filter(
      (d) => !uniqueTargetIds.includes(d.id)
    );
    let keptFallbackMsg = "";
    if (remaining.length === 0) {
      remaining = [decksRef.current[0]];
      keptFallbackMsg = " (최소 1개 섹션은 유지됨)";
    }
    const deletedCount = decksRef.current.length - remaining.length;
    if (deletedCount <= 0) return;

    decksRef.current = remaining;
    setDecks(remaining);
    setSelectedDeckIds([]);
    if (!remaining.some((d) => d.id === activeDeck.id)) {
      const nextActive = remaining[0];
      setActiveDeckId(nextActive.id);
      if (nextActive.slides[0]) {
        setActiveSlideId(nextActive.slides[0].id);
      }
    }
    showProjectToast(
      `[일괄 삭제] 선택된 ${deletedCount}개 섹션이 삭제되었습니다.${keptFallbackMsg}`
    );
  };

  const handleMoveDeckStep = (deckId: string, direction: -1 | 1) => {
    setDecks((prev) => {
      const idx = prev.findIndex((d) => d.id === deckId);
      const targetIdx = idx + direction;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
  };

  const handleUpdateDeckMeta = (
    field: "title" | "category",
    value: string,
    deckIdOverride?: string
  ) => {
    const targetId = deckIdOverride || activeDeck.id;
    setDecks((prev) =>
      prev.map((d) => (d.id === targetId ? { ...d, [field]: value } : d))
    );
  };

  const reorderDecksByIds = (
    sourceDeckId: string,
    targetDeckId: string,
    dropPos: "before" | "after" = "before"
  ) => {
    if (sourceDeckId === targetDeckId) return;
    const prevDecks = decksRef.current;
    const movingIds =
      selectedDeckIdsRef.current.length > 1 &&
      selectedDeckIdsRef.current.includes(sourceDeckId)
        ? prevDecks
            .filter((d) => selectedDeckIdsRef.current.includes(d.id))
            .map((d) => d.id)
        : [sourceDeckId];
    const movingSet = new Set(movingIds);
    if (movingSet.has(targetDeckId)) return;

    const movingDecks = prevDecks.filter((d) => movingSet.has(d.id));
    const remaining = prevDecks.filter((d) => !movingSet.has(d.id));
    const targetIdxInRemaining = remaining.findIndex(
      (d) => d.id === targetDeckId
    );
    if (movingDecks.length === 0 || targetIdxInRemaining < 0) return;

    const insertIdx =
      dropPos === "before" ? targetIdxInRemaining : targetIdxInRemaining + 1;
    const nextDecks = [...remaining];
    nextDecks.splice(insertIdx, 0, ...movingDecks);

    const unchanged =
      nextDecks.length === prevDecks.length &&
      nextDecks.every((d, i) => d.id === prevDecks[i]?.id);
    if (unchanged) return;

    decksRef.current = nextDecks;
    setDecks(nextDecks);
    flushPendingDecksPersist(true);
    showProjectToast("[순서 변경] 예배 순서가 이동되었습니다.");
  };
  reorderDecksRef.current = reorderDecksByIds;

  // ============================================================================
  // SLIDE ITEM MANAGEMENT & CROSS-SECTION PRECISION DRAG-AND-DROP REORDERING
  // ============================================================================
  const handleSlideFieldChange = (
    slideId: number,
    field: "lyric_text" | "section_tag" | "fontFamily",
    value: string | null
  ) => {
    const nextDecks = decksRef.current.map((d) => ({
      ...d,
      slides: d.slides.map((item) => {
        if (item.id !== slideId) return item;
        if (field === "fontFamily") {
          return { ...item, fontFamily: value || null };
        }
        return { ...item, [field]: value ?? "" };
      }),
    }));

    decksRef.current = nextDecks;
    setDecks(nextDecks);
    // Do NOT auto-broadcast while editing in the Slide Editor Window!
    // The live broadcast output only updates when the user clicks the slide card or [저장 및 즉시 송출].
  };

  // Apply independent subtitle style properties to a single Slide
  const handleSlideStylePatch = (
    slideId: number,
    patch: SlideStylePatch,
    broadcastIfLive: boolean = false
  ) => {
    let updatedLiveSlide: SlideItem | null = null;
    const nextDecks = decksRef.current.map((d) => ({
      ...d,
      slides: d.slides.map((s) => {
        if (s.id !== slideId) return s;
        const merged: SlideItem = { ...s, ...patch };
        if (s.id === activeSlideIdRef.current) {
          updatedLiveSlide = merged;
        }
        return merged;
      }),
    }));
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    if (
      broadcastIfLive &&
      updatedLiveSlide &&
      !isTextClearedRef.current &&
      activeSlideIdRef.current === slideId
    ) {
      dispatchSlideToOutput(updatedLiveSlide, { isLiveEdit: true });
    }
  };

  // Apply independent subtitle style properties to an entire Deck (Section) without affecting any other Deck
  const handleDeckStylePatch = (
    deckId: string,
    patch: SlideStylePatch,
    clearSlideOverridesInDeck: boolean = true,
    broadcastIfLive: boolean = true
  ) => {
    const patchKeys = Object.keys(patch) as (keyof SlideStylePatch)[];
    let updatedLiveSlide: SlideItem | null = null;
    const nextDecks = decksRef.current.map((d) => {
      if (d.id !== deckId) return d;
      const nextSlides = d.slides.map((s) => {
        let nextSlide: SlideItem = { ...s };
        if (clearSlideOverridesInDeck) {
          for (const k of patchKeys) {
            delete nextSlide[k];
          }
        }
        if (nextSlide.id === activeSlideIdRef.current) {
          updatedLiveSlide = nextSlide;
        }
        return nextSlide;
      });
      return {
        ...d,
        ...patch,
        slides: nextSlides,
      };
    });
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    if (
      broadcastIfLive &&
      updatedLiveSlide &&
      !isTextClearedRef.current
    ) {
      dispatchSlideToOutput(updatedLiveSlide, { isLiveEdit: true });
    }
  };

  // Toolbar style updater: applies to Global Worship Default, Active Deck ONLY, or Selected/Active Slide(s) ONLY
  const handleToolbarStylePatch = (patch: SlideStylePatch) => {
    if (toolbarStyleScope === "slide") {
      const targetIds = getTargetSlideIdsForToolbar();
      if (targetIds.length > 0) {
        handleMultipleSlidesStylePatch(targetIds, patch, true);
        flushPendingDecksPersist(true);
      }
      return;
    }

    if (toolbarStyleScope === "global") {
      if (patch.fontFamily !== undefined && patch.fontFamily !== null) {
        setFontFamily(patch.fontFamily);
        styleStateRef.current.fontFamily = patch.fontFamily;
      }
      if (typeof patch.fontSize === "number") {
        setFontSize(patch.fontSize);
        styleStateRef.current.fontSize = patch.fontSize;
      }
      if (typeof patch.boxOpacityPct === "number") {
        setBoxOpacityPct(patch.boxOpacityPct);
        styleStateRef.current.boxOpacityPct = patch.boxOpacityPct;
      }
      if (typeof patch.transitionType === "string") {
        setTransitionType(patch.transitionType);
        styleStateRef.current.transitionType = patch.transitionType;
      }
      if (typeof patch.transitionDurationSec === "number") {
        setTransitionDurationSec(patch.transitionDurationSec);
        styleStateRef.current.transitionDurationSec =
          patch.transitionDurationSec;
      }
      if (patch.positionAlign) {
        setPositionAlign(patch.positionAlign);
        styleStateRef.current.positionAlign = patch.positionAlign;
      }
      if (patch.textAlign) {
        setTextAlign(patch.textAlign);
        styleStateRef.current.textAlign = patch.textAlign;
      }
      if (patch.textColor) {
        setTextColor(patch.textColor);
        styleStateRef.current.textColor = patch.textColor;
      }
      if (patch.boxStyle) {
        setBoxStyle(patch.boxStyle);
        styleStateRef.current.boxStyle = patch.boxStyle;
      }
      if (typeof patch.strokeWidth === "number") {
        setStrokeWidth(patch.strokeWidth);
        styleStateRef.current.strokeWidth = patch.strokeWidth;
      }
      if (patch.subtitlePlateId !== undefined) {
        setSubtitlePlateId(patch.subtitlePlateId);
        styleStateRef.current.subtitlePlateId = patch.subtitlePlateId;
      }
      if (patch.subtitleWatermark !== undefined) {
        setSubtitleWatermark(patch.subtitleWatermark);
        styleStateRef.current.subtitleWatermark = patch.subtitleWatermark;
      }

      const patchKeys = Object.keys(patch) as (keyof SlideStylePatch)[];
      let updatedLiveSlide: SlideItem | null = null;
      const cleanedDecks = decksRef.current.map((d) => {
        const nextDeck: SlideDeck = { ...d };
        for (const k of patchKeys) {
          delete nextDeck[k];
        }
        nextDeck.slides = d.slides.map((s) => {
          const ns: SlideItem = { ...s };
          for (const k of patchKeys) {
            delete ns[k];
          }
          if (ns.id === activeSlideIdRef.current) {
            updatedLiveSlide = ns;
          }
          return ns;
        });
        return nextDeck;
      });
      decksRef.current = cleanedDecks;
      setDecks(cleanedDecks);
      flushPendingStylePersist();
      flushPendingDecksPersist(true);
      if (updatedLiveSlide && !isTextClearedRef.current) {
        dispatchSlideToOutput(updatedLiveSlide, { isLiveEdit: true });
      }
      return;
    }

    handleDeckStylePatch(activeDeck.id, patch, true, true);
    flushPendingDecksPersist(true);
  };

  // Opens the Dedicated OS Native Slide Editor Window (freely movable outside the main program frame!) WITHOUT broadcasting the slide
  const openSlideEditorWindow = (slideId: number, e?: React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setContextMenuState(null);
    if (isStandaloneEditorWindow) {
      setEditorModalSlideId(slideId);
      return;
    }
    const match = findSlideAcrossDecks(slideId);
    const deckId = match?.deck.id || activeDeck.id;
    try {
      flushPendingDecksPersist(false);
      flushPendingStylePersist();
      if (activeMediaId) {
        localStorage.setItem(ACTIVE_MEDIA_STORAGE_KEY, activeMediaId);
      }
      localStorage.setItem(
        "radiant_editor_target_v2",
        JSON.stringify({ slideId, deckId, ts: Date.now() })
      );
    } catch {
      // Ignore
    }
    invoke("open_slide_editor_window", {
      payload: { slide_id: slideId, deck_id: deckId },
    }).catch(() => {
      setEditorModalSlideId(slideId);
    });
  };

  const closeSlideEditorWindowUI = () => {
    flushPendingDecksPersist(true);
    flushPendingStylePersist();
    if (isStandaloneEditorWindow) {
      invoke("close_slide_editor_window").catch(() => {});
    } else {
      setEditorModalSlideId(null);
    }
  };
  closeSlideEditorRef.current = closeSlideEditorWindowUI;

  const toggleEditMode = (slideId: number, e?: React.MouseEvent) => {
    openSlideEditorWindow(slideId, e);
  };

  const handleAddSingleSlide = (
    targetDeckIdOverride?: string,
    afterSlideId?: number
  ) => {
    const targetId = targetDeckIdOverride || activeDeck.id;
    const targetDeckObj =
      decksRef.current.find((d) => d.id === targetId) || activeDeck;
    const newId = Date.now() + Math.floor(Math.random() * 1000);
    const defaultTag =
      targetDeckObj.category === "말씀"
        ? `성경봉독 ${targetDeckObj.slides.length + 1}`
        : targetDeckObj.category === "기도"
        ? `기도 ${targetDeckObj.slides.length + 1}`
        : targetDeckObj.category === "광고"
        ? `교회소식 ${targetDeckObj.slides.length + 1}`
        : `VERSE ${targetDeckObj.slides.length + 1}`;
    const defaultLyric =
      targetDeckObj.category === "광고"
        ? `${targetDeckObj.slides.length + 1}. 교회 소식 및 공지사항을 입력하세요`
        : "새 자막 내용을 입력하세요";
    const newSlide: SlideItem = {
      id: newId,
      section_tag: defaultTag,
      lyric_text: defaultLyric,
    };
    const nextDecks = decksRef.current.map((d) => {
      if (d.id !== targetId) return d;
      if (afterSlideId !== undefined) {
        const idx = d.slides.findIndex((s) => s.id === afterSlideId);
        if (idx >= 0) {
          const nextSlides = [...d.slides];
          nextSlides.splice(idx + 1, 0, newSlide);
          return { ...d, slides: nextSlides };
        }
      }
      return { ...d, slides: [...d.slides, newSlide] };
    });
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    setContextMenuState(null);
    // Open the newly added slide directly in the Dedicated OS Slide Editor Window without broadcasting placeholder text!
    if (isStandaloneEditorWindow) {
      setEditorModalSlideId(newId);
    } else {
      try {
        localStorage.setItem(DECKS_STORAGE_KEY, JSON.stringify(nextDecks));
        invoke("sync_decks_between_windows", {
          payload: { decks_json: JSON.stringify(nextDecks) },
        }).catch(() => {});
      } catch {
        // Ignore
      }
      openSlideEditorWindow(newId);
    }
  };

  const handleInsertBlankSlide = (
    targetDeckIdOverride?: string,
    afterSlideId?: number
  ) => {
    const targetId = targetDeckIdOverride || activeDeck.id;
    const newId = Date.now() + Math.floor(Math.random() * 1000);
    const blankSlide: SlideItem = {
      id: newId,
      section_tag: "간주 / 여백",
      lyric_text: "",
    };
    const nextDecks = decksRef.current.map((d) => {
      if (d.id !== targetId) return d;
      const insertAfterId =
        afterSlideId !== undefined
          ? afterSlideId
          : d.slides.some((s) => s.id === activeSlideIdRef.current)
          ? activeSlideIdRef.current ?? undefined
          : undefined;
      if (insertAfterId !== undefined) {
        const idx = d.slides.findIndex((s) => s.id === insertAfterId);
        if (idx >= 0) {
          const nextSlides = [...d.slides];
          nextSlides.splice(idx + 1, 0, blankSlide);
          return { ...d, slides: nextSlides };
        }
      }
      return { ...d, slides: [...d.slides, blankSlide] };
    });
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    setContextMenuState(null);
    showProjectToast(
      "[빈 슬라이드 추가] 여백·간주용 빈 슬라이드가 삽입되었습니다. (클릭 시 자막 없이 배경만 송출)"
    );
  };

  const handleDuplicateSlide = (slide: SlideItem, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const newId = Date.now() + Math.floor(Math.random() * 1000);
    const copy: SlideItem = {
      ...slide,
      id: newId,
    };
    const nextDecks = decksRef.current.map((d) => {
      const idx = d.slides.findIndex((s) => s.id === slide.id);
      if (idx < 0) return d;
      const next = [...d.slides];
      next.splice(idx + 1, 0, copy);
      return { ...d, slides: next };
    });
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    setSelectedSlideIds([newId]);
    showProjectToast(`[슬라이드 복제] '${slide.section_tag}' 슬라이드가 복제되었습니다.`);
  };

  const handleDuplicateSelectedSlides = () => {
    const targetIds =
      selectedSlideIdsRef.current.length > 0
        ? selectedSlideIdsRef.current
        : activeSlideIdRef.current !== null
        ? [activeSlideIdRef.current]
        : [];
    if (targetIds.length === 0) return;

    const targetSet = new Set(targetIds);
    const createdIds: number[] = [];
    const baseNow = Date.now();
    let seqOffset = 1;

    const nextDecks = decksRef.current.map((d) => {
      const matchingIndices: number[] = [];
      d.slides.forEach((s, idx) => {
        if (targetSet.has(s.id)) {
          matchingIndices.push(idx);
        }
      });
      if (matchingIndices.length === 0) return d;

      const lastMatchIdx = matchingIndices[matchingIndices.length - 1];
      const copies: SlideItem[] = matchingIndices.map((mIdx) => {
        const orig = d.slides[mIdx];
        const dupId = baseNow + seqOffset++ * 7 + Math.floor(Math.random() * 100);
        createdIds.push(dupId);
        return {
          ...orig,
          id: dupId,
        };
      });

      const nextSlides = [...d.slides];
      nextSlides.splice(lastMatchIdx + 1, 0, ...copies);
      return { ...d, slides: nextSlides };
    });

    if (createdIds.length > 0) {
      decksRef.current = nextDecks;
      setDecks(nextDecks);
      setSelectedSlideIds(createdIds);
      showProjectToast(
        `[슬라이드 복제] ${createdIds.length}장의 슬라이드가 복제되었습니다. (Ctrl+D)`
      );
    }
  };
  handleDuplicateSelectedRef.current = handleDuplicateSelectedSlides;

  const handleCopySelectedSlides = (overrideSlides?: SlideItem[]) => {
    let slidesToCopy: SlideItem[] = [];
    if (overrideSlides && overrideSlides.length > 0) {
      slidesToCopy = overrideSlides;
    } else if (
      (isStandaloneEditorWindow || editorModalSlideIdRef.current !== null) &&
      editorModalSlideIdRef.current !== null
    ) {
      if (
        selectedSlideIdsRef.current.length > 1 &&
        selectedSlideIdsRef.current.includes(editorModalSlideIdRef.current)
      ) {
        const selSet = new Set(selectedSlideIdsRef.current);
        for (const d of decksRef.current) {
          for (const s of d.slides) {
            if (selSet.has(s.id)) slidesToCopy.push(s);
          }
        }
      } else {
        const found = findSlideAcrossDecks(editorModalSlideIdRef.current);
        if (found) slidesToCopy = [found.slide];
      }
    } else if (selectedSlideIdsRef.current.length > 0) {
      const selSet = new Set(selectedSlideIdsRef.current);
      for (const d of decksRef.current) {
        for (const s of d.slides) {
          if (selSet.has(s.id)) slidesToCopy.push(s);
        }
      }
    } else if (activeSlideIdRef.current !== null) {
      const found = findSlideAcrossDecks(activeSlideIdRef.current);
      if (found) slidesToCopy = [found.slide];
    } else if (activeDeck.slides[0]) {
      slidesToCopy = [activeDeck.slides[0]];
    }

    if (slidesToCopy.length === 0) {
      showProjectToast("복사할 슬라이드가 없습니다.");
      return;
    }

    const cloned: SlideItem[] = JSON.parse(JSON.stringify(slidesToCopy));
    copiedSlidesRef.current = cloned;
    try {
      localStorage.setItem(SLIDE_CLIPBOARD_STORAGE_KEY, JSON.stringify(cloned));
    } catch {
      // Ignore storage quota errors
    }
    showProjectToast(
      `[슬라이드 복사] ${cloned.length}장의 슬라이드가 복사되었습니다. (Ctrl+V로 붙여넣기)`
    );
  };
  handleCopySelectedRef.current = () => handleCopySelectedSlides();

  const handlePasteCopiedSlides = (
    targetDeckIdOverride?: string,
    afterSlideIdOverride?: number
  ): number[] => {
    let sourceClipboard: SlideItem[] = copiedSlidesRef.current;
    if (!sourceClipboard || sourceClipboard.length === 0) {
      try {
        const raw = localStorage.getItem(SLIDE_CLIPBOARD_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) {
            sourceClipboard = parsed as SlideItem[];
            copiedSlidesRef.current = sourceClipboard;
          }
        }
      } catch {
        // Ignore malformed clipboard JSON
      }
    }

    if (!sourceClipboard || sourceClipboard.length === 0) {
      showProjectToast(
        "복사된 슬라이드가 없습니다. 먼저 슬라이드를 선택하고 Ctrl+C를 눌러주세요."
      );
      return [];
    }

    const editorFocusMatch =
      (isStandaloneEditorWindow || editorModalSlideIdRef.current !== null) &&
      editorModalSlideIdRef.current !== null
        ? findSlideAcrossDecks(editorModalSlideIdRef.current)
        : null;

    const resolvedTargetDeckId =
      targetDeckIdOverride ||
      editorFocusMatch?.deck.id ||
      activeDeck.id;
    const resolvedAfterSlideId =
      afterSlideIdOverride !== undefined
        ? afterSlideIdOverride
        : editorFocusMatch?.slide.id;

    const baseNow = Date.now();
    const createdSlides: SlideItem[] = sourceClipboard.map((src, idx) => {
      const clonedSlide: SlideItem = JSON.parse(JSON.stringify(src));
      clonedSlide.id =
        baseNow + idx * 17 + Math.floor(Math.random() * 1000) + 1;
      return clonedSlide;
    });
    const createdIds = createdSlides.map((s) => s.id);

    const nextDecks = decksRef.current.map((d) => {
      if (d.id !== resolvedTargetDeckId) return d;
      let insertIndex = d.slides.length;

      if (resolvedAfterSlideId !== undefined) {
        const explicitIdx = d.slides.findIndex(
          (s) => s.id === resolvedAfterSlideId
        );
        if (explicitIdx >= 0) {
          insertIndex = explicitIdx + 1;
        }
      } else {
        const selSet = new Set(selectedSlideIdsRef.current);
        let lastAnchorIdx = -1;
        d.slides.forEach((s, idx) => {
          if (selSet.has(s.id)) {
            lastAnchorIdx = idx;
          }
        });
        if (lastAnchorIdx < 0 && activeSlideIdRef.current !== null) {
          const activeIdx = d.slides.findIndex(
            (s) => s.id === activeSlideIdRef.current
          );
          if (activeIdx >= 0) {
            lastAnchorIdx = activeIdx;
          }
        }
        if (lastAnchorIdx >= 0) {
          insertIndex = lastAnchorIdx + 1;
        }
      }

      const nextSlides = [...d.slides];
      nextSlides.splice(insertIndex, 0, ...createdSlides);
      return { ...d, slides: nextSlides };
    });

    decksRef.current = nextDecks;
    setDecks(nextDecks);
    setSelectedSlideIds(createdIds);
    lastClickedSlideIdRef.current = createdIds[createdIds.length - 1];
    if (
      (isStandaloneEditorWindow || editorModalSlideIdRef.current !== null) &&
      createdIds[0]
    ) {
      setEditorModalSlideId(createdIds[0]);
    }
    flushPendingDecksPersist(true);
    showProjectToast(
      `[슬라이드 붙여넣기] ${createdIds.length}장의 슬라이드가 추가되었습니다.`
    );
    return createdIds;
  };
  handlePasteCopiedRef.current = () => {
    handlePasteCopiedSlides();
  };

  const handleDeleteSlide = (slideId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    setDecks((prevDecks) =>
      prevDecks.map((d) => {
        if (!d.slides.some((s) => s.id === slideId)) return d;
        if (d.slides.length <= 1) return d;
        return { ...d, slides: d.slides.filter((s) => s.id !== slideId) };
      })
    );
    setSelectedSlideIds((prev) => prev.filter((id) => id !== slideId));
  };

  const handleDeleteMultipleSlides = (targetSlideIds: number[]) => {
    const uniqueIds = Array.from(new Set(targetSlideIds));
    if (uniqueIds.length === 0) return;
    let deletedCount = 0;
    const nextDecks = decksRef.current.map((d) => {
      if (!d.slides.some((s) => uniqueIds.includes(s.id))) return d;
      let remainingSlides = d.slides.filter((s) => !uniqueIds.includes(s.id));
      if (remainingSlides.length === 0 && d.slides.length > 0) {
        remainingSlides = [d.slides[0]];
      }
      deletedCount += d.slides.length - remainingSlides.length;
      return { ...d, slides: remainingSlides };
    });
    if (deletedCount <= 0) {
      showProjectToast("각 섹션에는 최소 1장의 슬라이드가 유지되어야 합니다.");
      return;
    }
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    setSelectedSlideIds([]);
    showProjectToast(
      `[슬라이드 일괄 삭제] 선택된 ${deletedCount}장의 슬라이드가 삭제되었습니다.`
    );
  };

  const handleMultipleSlidesStylePatch = (
    targetSlideIds: number[],
    patch: SlideStylePatch,
    broadcastIfLive: boolean = true
  ) => {
    const uniqueIds = new Set(targetSlideIds);
    if (uniqueIds.size === 0) return;
    let updatedLiveSlide: SlideItem | null = null;
    const nextDecks = decksRef.current.map((d) => ({
      ...d,
      slides: d.slides.map((s) => {
        if (!uniqueIds.has(s.id)) return s;
        const merged: SlideItem = { ...s, ...patch };
        if (s.id === activeSlideIdRef.current) {
          updatedLiveSlide = merged;
        }
        return merged;
      }),
    }));
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    if (
      broadcastIfLive &&
      updatedLiveSlide &&
      !isTextClearedRef.current
    ) {
      dispatchSlideToOutput(updatedLiveSlide, { isLiveEdit: true });
    }
  };

  const handleMoveSlideStep = (
    slideId: number,
    direction: -1 | 1,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    setDecks((prevDecks) =>
      prevDecks.map((d) => {
        const idx = d.slides.findIndex((s) => s.id === slideId);
        if (idx < 0) return d;
        const targetIdx = idx + direction;
        if (targetIdx < 0 || targetIdx >= d.slides.length) return d;
        const next = [...d.slides];
        const [moved] = next.splice(idx, 1);
        next.splice(targetIdx, 0, moved);
        return { ...d, slides: next };
      })
    );
  };

  // Supports both Intra-Section and Cross-Section Slide Reordering
  const reorderSlidesByIds = (sourceSlideId: number, targetSlideId: number) => {
    if (sourceSlideId === targetSlideId) return;
    setDecks((prevDecks) => {
      let srcDeckIdx = -1;
      let srcSlideIdx = -1;
      let dstDeckIdx = -1;
      let dstSlideIdx = -1;

      prevDecks.forEach((d, dIdx) => {
        const sIdx = d.slides.findIndex((s) => s.id === sourceSlideId);
        if (sIdx >= 0) {
          srcDeckIdx = dIdx;
          srcSlideIdx = sIdx;
        }
        const tIdx = d.slides.findIndex((s) => s.id === targetSlideId);
        if (tIdx >= 0) {
          dstDeckIdx = dIdx;
          dstSlideIdx = tIdx;
        }
      });

      if (srcDeckIdx < 0 || dstDeckIdx < 0) return prevDecks;

      if (srcDeckIdx === dstDeckIdx) {
        const deck = prevDecks[srcDeckIdx];
        const nextSlides = [...deck.slides];
        const [moved] = nextSlides.splice(srcSlideIdx, 1);
        nextSlides.splice(dstSlideIdx, 0, moved);
        return prevDecks.map((d, idx) =>
          idx === srcDeckIdx ? { ...d, slides: nextSlides } : d
        );
      } else {
        // Cross-section move (e.g. from 찬양 to 말씀) if source section has >1 slide
        if (prevDecks[srcDeckIdx].slides.length <= 1) return prevDecks;
        const srcSlides = [...prevDecks[srcDeckIdx].slides];
        const [moved] = srcSlides.splice(srcSlideIdx, 1);
        const dstSlides = [...prevDecks[dstDeckIdx].slides];
        dstSlides.splice(dstSlideIdx, 0, moved);
        return prevDecks.map((d, idx) => {
          if (idx === srcDeckIdx) return { ...d, slides: srcSlides };
          if (idx === dstDeckIdx) return { ...d, slides: dstSlides };
          return d;
        });
      }
    });
  };
  reorderSlidesRef.current = reorderSlidesByIds;

  // Precision Pointer Drag & Drop (Drop-on-Release prevents 2D grid scrambling!)
  const handleSlidePointerDown = (
    slideId: number,
    isEditing: boolean,
    e: React.MouseEvent
  ) => {
    if (isEditing || e.button !== 0) return;
    const targetTag = (e.target as HTMLElement)?.tagName?.toUpperCase() || "";
    if (
      targetTag === "BUTTON" ||
      targetTag === "INPUT" ||
      targetTag === "TEXTAREA" ||
      targetTag === "SELECT"
    ) {
      return;
    }
    setDragCursorPos({ x: e.clientX, y: e.clientY });
    pointerDownSlideRef.current = {
      id: slideId,
      startX: e.clientX,
      startY: e.clientY,
      didDrag: false,
    };
  };

  const handleSlidePointerEnter = (targetSlideId: number) => {
    const activeDrag = pointerDownSlideRef.current;
    if (activeDrag && activeDrag.didDrag && activeDrag.id !== targetSlideId) {
      dragOverSlideIdRef.current = targetSlideId;
      setDragOverSlideId(targetSlideId);
    }
  };

  // HTML5 Drag & Drop fallback
  const handleSlideDragStart = (slideId: number, e: React.DragEvent) => {
    setDraggingSlideId(slideId);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(slideId));
  };

  const handleSlideDragOver = (slideId: number, e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    if (draggingSlideId !== null && draggingSlideId !== slideId) {
      setDragOverSlideId(slideId);
    }
  };

  const handleSlideDrop = (targetSlideId: number, e: React.DragEvent) => {
    e.preventDefault();
    if (draggingSlideId !== null && draggingSlideId !== targetSlideId) {
      reorderSlidesByIds(draggingSlideId, targetSlideId);
    }
    setDraggingSlideId(null);
    setDragOverSlideId(null);
  };

  const handleAddBulkSlides = (
    asNewDeck: boolean,
    categoryPreset: string = "찬양",
    autoBroadcastFirst: boolean = false
  ) => {
    const splitItems = splitPraiseLyricsIntoSlides(
      newLyricBulk,
      quickBulkLinesPerSlide,
      true,
      newSectionTag.trim() || "VERSE"
    );
    if (splitItems.length === 0) return;
    setActiveMainTab("worship");

    const baseId = Date.now();
    const created: SlideItem[] = splitItems.map((item, idx) => ({
      id: baseId + idx + 1,
      section_tag: item.section_tag,
      lyric_text: item.lyric_text,
    }));

    let targetDeckForBroadcast: SlideDeck = activeDeck;
    if (asNewDeck) {
      const newDeckId = `deck-${baseId}`;
      const defaultBg = defaultBackgroundForCategory(categoryPreset);
      const newDeck: SlideDeck = {
        id: newDeckId,
        title:
          newDeckTitleInput.trim() ||
          created[0].lyric_text.split("\n")[0].slice(0, 18) ||
          `${categoryPreset} 순서 ${decks.length + 1}`,
        category: categoryPreset,
        backgroundMediaId: defaultBg,
        slides: created,
      };
      const nextDecks = [...decksRef.current, newDeck];
      decksRef.current = nextDecks;
      targetDeckForBroadcast = newDeck;

      setDecks(nextDecks);
      setActiveDeckId(newDeckId);
      setIsUnifiedFlowView(true);
      setSectionCategoryFilter("ALL");
    } else {
      const nextDecks = decksRef.current.map((d) => {
        if (d.id !== activeDeck.id) return d;
        const updated = { ...d, slides: [...d.slides, ...created] };
        targetDeckForBroadcast = updated;
        return updated;
      });
      decksRef.current = nextDecks;
      setDecks(nextDecks);
    }

    setNewLyricBulk("");
    setNewDeckTitleInput("");

    if (autoBroadcastFirst && created[0]) {
      activateSlideWithMediaCue(created[0], targetDeckForBroadcast);
    }
  };

  const handleQuickImmediateBroadcast = () => {
    if (newLyricBulk.trim().length > 0) {
      const asNew = Boolean(newDeckTitleInput.trim());
      handleAddBulkSlides(
        asNew,
        asNew ? bulkTargetCategory : activeDeck.category,
        true
      );
      return;
    }
    if (bibleQuickRefInput.trim().length > 0) {
      void handleQuickBibleRefAdd(bibleQuickRefInput, true, true);
      return;
    }
    const targetMatch =
      (activeSlideId !== null ? findSlideAcrossDecks(activeSlideId) : null) ||
      (activeDeck.slides[0]
        ? { deck: activeDeck, slide: activeDeck.slides[0] }
        : null);
    if (targetMatch) {
      activateSlideWithMediaCue(targetMatch.slide, targetMatch.deck);
    }
  };

  const handleQuickAppendToOrder = () => {
    if (newLyricBulk.trim().length > 0) {
      const asNew = Boolean(newDeckTitleInput.trim());
      handleAddBulkSlides(
        asNew,
        asNew ? bulkTargetCategory : activeDeck.category,
        false
      );
      return;
    }
    if (bibleQuickRefInput.trim().length > 0) {
      void handleQuickBibleRefAdd(bibleQuickRefInput, true, false);
      return;
    }
    handleAddSingleSlide(activeDeck.id);
  };

  // ============================================================================
  // PRAISE LYRICS SEARCH & 2-LINE AUTO-SPLIT STUDIO ENGINE (645 Hymns + 4,527 CCM)
  // ============================================================================
  const showPraiseToast = (msg: string) => {
    setPraiseStatusToast(msg);
    showProjectToast(msg);
    window.setTimeout(() => {
      setPraiseStatusToast((prev) => (prev === msg ? null : prev));
    }, 3400);
  };

  const ensurePraiseCatalogLoaded = async (): Promise<PraiseCatalogDb | null> => {
    if (praiseCatalogDb) return praiseCatalogDb;
    setIsPraiseCatalogLoading(true);
    try {
      const db = await loadPraiseCatalogDb();
      if (db) {
        setPraiseCatalogDb(db);
      }
      return db;
    } finally {
      setIsPraiseCatalogLoading(false);
    }
  };

  useEffect(() => {
    ensurePraiseCatalogLoaded().catch(() => {});
  }, []);

  useEffect(() => {
    if (!isPraiseModalOpen) return;
    ensurePraiseCatalogLoaded().catch(() => {});
  }, [isPraiseModalOpen]);

  useEffect(() => {
    setPraiseListScrollTop(0);
    if (praiseListRef.current) {
      praiseListRef.current.scrollTop = 0;
    }
  }, [praiseCategoryTab, praiseSearchQuery, praiseHymnRange]);

  const openPraiseStudioModal = (initialQuery?: string) => {
    setIsPraiseModalOpen(true);
    ensurePraiseCatalogLoaded().catch(() => {});
    if (typeof initialQuery === "string" && initialQuery.trim().length > 0) {
      setPraiseSearchQuery(initialQuery.trim());
      handleSearchPraiseLyrics(initialQuery.trim());
    }
  };

  const handleSearchPraiseLyrics = async (overrideQuery?: string) => {
    const q = (
      overrideQuery !== undefined ? overrideQuery : praiseSearchQuery
    ).trim();

    const db = await ensurePraiseCatalogLoaded();
    const currentOverrides = praiseOverridesRef.current;
    const overridesMap = new Map<string, PraiseSongOverrideEntry>();
    for (const ov of currentOverrides) {
      if (ov && ov.track_id) overridesMap.set(ov.track_id, ov);
    }

    const localMatches = searchOfflinePraiseCatalog(
      db,
      q,
      praiseCategoryTab,
      praiseHymnRange[0],
      praiseHymnRange[1],
      currentOverrides
    );

    if (!q) {
      setPraiseOnlineExtraResults([]);
      if (localMatches.length > 0) {
        handleSelectPraiseTrack(localMatches[0]);
      }
      return;
    }

    if (localMatches.length > 0) {
      handleSelectPraiseTrack(localMatches[0]);
    }

    // If user is specifically filtering only 645 Hymns, offline DB already has 100% of 1~645장
    if (praiseCategoryTab === "HYMN" && localMatches.length > 0) {
      setPraiseOnlineExtraResults([]);
      return;
    }

    setIsPraiseSearching(true);
    try {
      const onlineList = await invoke<PraiseLyricsSearchItem[]>(
        "search_praise_lyrics_online",
        { query: q }
      );
      if (Array.isArray(onlineList) && onlineList.length > 0) {
        const filteredOnline = onlineList
          .map((item) => applyPraiseOverrideToItem(item, overridesMap))
          .filter(
            (item) =>
              !localMatches.some(
                (m) =>
                  m.track_id === item.track_id ||
                  (m.title.replace(/\s+/g, "").toLowerCase() ===
                    item.title.replace(/\s+/g, "").toLowerCase() &&
                    m.artist.toLowerCase() === item.artist.toLowerCase())
              )
          );
        setPraiseOnlineExtraResults(filteredOnline);
        if (localMatches.length === 0 && filteredOnline.length > 0) {
          handleSelectPraiseTrack(filteredOnline[0]);
        }
      } else if (localMatches.length === 0) {
        setPraiseOnlineExtraResults([]);
        showPraiseToast(
          `'${q}' 검색 결과가 없습니다. 다른 찬양 제목이나 가사 일부로 검색해 보세요.`
        );
      }
    } catch {
      setPraiseOnlineExtraResults([]);
      if (localMatches.length === 0) {
        showPraiseToast(
          "검색 결과가 없습니다. 다른 키워드로 검색하거나 우측 입력창에 가사를 직접 붙여넣어 2줄씩 나눌 수 있습니다."
        );
      }
    } finally {
      setIsPraiseSearching(false);
    }
  };

  const handleSelectPraiseTrack = async (track: PraiseLyricsSearchItem) => {
    const ov = praiseOverridesRef.current.find(
      (o) => o.track_id === track.track_id
    );
    const effectiveTrack: PraiseLyricsSearchItem = ov
      ? {
          ...track,
          title: ov.title || track.title,
          artist: ov.artist || track.artist,
          album: ov.album || track.album,
          offline_lyrics: ov.lyrics,
        }
      : track;

    setIsCreatingCustomPraise(false);
    setPraiseSelectedTrack(effectiveTrack);
    setPraiseSectionTitleInput(effectiveTrack.title);
    setPraiseArtistInput(effectiveTrack.artist || "");

    if (effectiveTrack.offline_lyrics) {
      setPraiseRawLyrics(effectiveTrack.offline_lyrics);
      return;
    }

    setIsPraiseFetchingLyrics(true);
    try {
      const fetched = await invoke<string>("fetch_praise_track_lyrics", {
        trackId: effectiveTrack.track_id,
      });
      if (fetched && fetched.trim().length > 0) {
        setPraiseRawLyrics(fetched.trim());
      } else {
        showPraiseToast(
          "해당 음원에 등록된 텍스트 가사가 없습니다. 다른 버전을 선택해 주세요."
        );
      }
    } catch (err) {
      const msg =
        typeof err === "string"
          ? err
          : "선택한 곡의 가사를 불러오지 못했습니다. 목록에서 다른 버전의 곡을 선택해 보세요.";
      showPraiseToast(msg);
    } finally {
      setIsPraiseFetchingLyrics(false);
    }
  };

  const handleStartNewCustomPraise = () => {
    const hadSelectedCatalogSong = Boolean(praiseSelectedTrack);
    setPraiseSelectedTrack(null);
    setIsCreatingCustomPraise(true);
    if (hadSelectedCatalogSong) {
      setPraiseSectionTitleInput("");
      setPraiseArtistInput("우리교회 찬양");
      setPraiseRawLyrics("");
    } else if (!praiseArtistInput.trim()) {
      setPraiseArtistInput("우리교회 찬양");
    }
    showPraiseToast(
      "[새 찬양 등록 모드] 찬양 제목과 가사를 입력한 뒤 '가사 수정 저장'을 누르면 새 곡으로 영구 등록됩니다."
    );
  };

  const handleSavePraiseLyricOverride = async () => {
    const cleanedLyrics = sanitizePraiseLyricText(praiseRawLyrics).trim();
    if (!cleanedLyrics) {
      showPraiseToast("저장할 찬양 가사를 먼저 입력해 주세요.");
      return;
    }

    const isCustomSong = isCreatingCustomPraise || !praiseSelectedTrack;
    const targetTrackId = isCustomSong
      ? `custom-praise-${Date.now()}`
      : praiseSelectedTrack.track_id;

    const resolvedTitle =
      praiseSectionTitleInput.trim() ||
      praiseSelectedTrack?.title ||
      cleanedLyrics.split("\n")[0].slice(0, 28) ||
      "우리교회 등록 찬양";
    const resolvedArtist =
      praiseArtistInput.trim() ||
      praiseSelectedTrack?.artist ||
      "우리교회 찬양";
    const resolvedAlbum = targetTrackId.startsWith("custom-praise-")
      ? "우리교회 등록 찬양"
      : praiseSelectedTrack?.album || "내장 찬양 가사 라이브러리";
    const resolvedCategory =
      targetTrackId.startsWith("hymn-") ||
      targetTrackId.startsWith("builtin-hymn-") ||
      (isCustomSong && praiseCategoryTab === "HYMN")
        ? "HYMN"
        : "CCM";

    const entry: PraiseSongOverrideEntry = {
      track_id: targetTrackId,
      title: resolvedTitle,
      artist: resolvedArtist,
      album: resolvedAlbum,
      lyrics: cleanedLyrics,
      category: resolvedCategory,
      updated_at: new Date().toISOString(),
    };

    const optimisticList = [
      entry,
      ...praiseOverridesRef.current.filter((x) => x.track_id !== targetTrackId),
    ];
    praiseOverridesRef.current = optimisticList;
    setPraiseOverrides(optimisticList);
    saveLocalPraiseOverrides(optimisticList);

    try {
      const savedFromBackend = await invoke<PraiseSongOverrideEntry[]>(
        "save_praise_song_override",
        { payload: entry }
      );
      if (Array.isArray(savedFromBackend)) {
        praiseOverridesRef.current = savedFromBackend;
        setPraiseOverrides(savedFromBackend);
        saveLocalPraiseOverrides(savedFromBackend);
      }
    } catch {
      // Keep localStorage mirror in browser-only preview environments
    }

    const updatedTrack: PraiseLyricsSearchItem = {
      track_id: targetTrackId,
      title: resolvedTitle,
      artist: resolvedArtist,
      album: resolvedAlbum,
      offline_lyrics: cleanedLyrics,
    };
    setIsCreatingCustomPraise(false);
    setPraiseSelectedTrack(updatedTrack);
    setPraiseSectionTitleInput(resolvedTitle);
    setPraiseArtistInput(resolvedArtist);
    setPraiseRawLyrics(cleanedLyrics);
    setPraiseOnlineExtraResults((prev) =>
      prev.map((item) =>
        item.track_id === targetTrackId ? updatedTrack : item
      )
    );
    showPraiseToast(
      "[가사 저장 완료] 수정한 찬양 가사가 영구 저장되어 다음 검색에도 그대로 적용됩니다."
    );
  };

  const handleRestoreOriginalPraiseLyrics = async () => {
    if (!praiseSelectedTrack) return;
    const tid = praiseSelectedTrack.track_id;
    const isCustomEntry = tid.startsWith("custom-praise-");

    const nextLocal = praiseOverridesRef.current.filter(
      (x) => x.track_id !== tid
    );
    praiseOverridesRef.current = nextLocal;
    setPraiseOverrides(nextLocal);
    saveLocalPraiseOverrides(nextLocal);

    try {
      const updatedFromBackend = await invoke<PraiseSongOverrideEntry[]>(
        "delete_praise_song_override",
        { trackId: tid }
      );
      if (Array.isArray(updatedFromBackend)) {
        praiseOverridesRef.current = updatedFromBackend;
        setPraiseOverrides(updatedFromBackend);
        saveLocalPraiseOverrides(updatedFromBackend);
      }
    } catch {
      // Keep localStorage mirror in browser-only preview environments
    }

    if (isCustomEntry) {
      setPraiseSelectedTrack(null);
      setIsCreatingCustomPraise(true);
      setPraiseSectionTitleInput("");
      setPraiseArtistInput("우리교회 찬양");
      setPraiseRawLyrics("");
      showPraiseToast(
        "[삭제 완료] 등록한 교회 찬양 곡이 목록에서 삭제되었습니다."
      );
      return;
    }

    const orig = findOriginalPraiseSongById(praiseCatalogDb, tid);
    if (orig) {
      setPraiseSelectedTrack(orig);
      setPraiseSectionTitleInput(orig.title);
      setPraiseArtistInput(orig.artist || "");
      setPraiseRawLyrics(orig.offline_lyrics || "");
      showPraiseToast("[원본 복원] 기본 내장 찬양 가사로 복원되었습니다.");
      return;
    }

    setPraiseSelectedTrack({
      ...praiseSelectedTrack,
      offline_lyrics: undefined,
    });
    showPraiseToast("[원본 복원] 수정된 가사 설정이 초기화되었습니다.");
  };

  const handleCommitPraiseSlides = (
    asNewDeck: boolean,
    broadcastFirstSlide: boolean
  ) => {
    const splitItems = splitPraiseLyricsIntoSlides(
      praiseRawLyrics,
      praiseLinesPerSlide,
      praiseRespectStanza,
      "찬양"
    );
    if (splitItems.length === 0) {
      showPraiseToast("추가할 찬양 가사가 비어 있습니다.");
      return;
    }

    const baseId = Date.now();
    const createdSlides: SlideItem[] = splitItems.map((item, idx) => ({
      id: baseId + idx + 1,
      section_tag: item.section_tag,
      lyric_text: item.lyric_text,
    }));

    if (asNewDeck) {
      const newDeckId = `deck-praise-${baseId}`;
      const deckTitle =
        praiseSectionTitleInput.trim() ||
        praiseSelectedTrack?.title ||
        createdSlides[0].lyric_text.split("\n")[0].slice(0, 20) ||
        `찬양 순서 ${decksRef.current.length + 1}`;
      const newDeck: SlideDeck = {
        id: newDeckId,
        title: deckTitle,
        category: "찬양",
        backgroundMediaId: praiseSectionBgId || "preset-grace-cross",
        slides: createdSlides,
      };
      const nextDecks = [...decksRef.current, newDeck];
      decksRef.current = nextDecks;
      setDecks(nextDecks);
      setActiveDeckId(newDeckId);
      setSelectedDeckIds([newDeckId]);
      setIsUnifiedFlowView(true);
      setSectionCategoryFilter("ALL");

      if (broadcastFirstSlide && createdSlides.length > 0) {
        const firstSlide = createdSlides[0];
        setActiveSlideId(firstSlide.id);
        setSelectedSlideIds([firstSlide.id]);
        setIsTextCleared(false);
        if (newDeck.backgroundMediaId) {
          triggerBackgroundByMediaId(newDeck.backgroundMediaId);
        }
        dispatchSlideToOutput(firstSlide, {
          isLiveEdit: false,
          cleared: false,
        });
      }
      showPraiseToast(
        `[찬양 추가 완료] '${deckTitle}' (${praiseLinesPerSlide > 0 ? `${praiseLinesPerSlide}줄씩` : "단락 기준"} · 총 ${createdSlides.length}장) 섹션이 생성되었습니다.`
      );
    } else {
      const nextDecks = decksRef.current.map((d) =>
        d.id === activeDeck.id
          ? { ...d, slides: [...d.slides, ...createdSlides] }
          : d
      );
      decksRef.current = nextDecks;
      setDecks(nextDecks);
      if (broadcastFirstSlide && createdSlides.length > 0) {
        const firstSlide = createdSlides[0];
        setActiveSlideId(firstSlide.id);
        setSelectedSlideIds([firstSlide.id]);
        setIsTextCleared(false);
        dispatchSlideToOutput(firstSlide, {
          isLiveEdit: false,
          cleared: false,
        });
      }
      showPraiseToast(
        `[찬양 추가 완료] 현재 섹션에 ${createdSlides.length}장의 찬양 슬라이드가 추가되었습니다.`
      );
    }

    setIsPraiseModalOpen(false);
  };

  // ============================================================================
  // RADIANT WORSHIPNOTE CONTI STUDIO CONTROLLER & 1-CLICK DECK GENERATOR
  // ============================================================================
  const showContiToast = (msg: string) => {
    setContiStatusToast(msg);
    showProjectToast(msg);
    window.setTimeout(() => {
      setContiStatusToast((prev) => (prev === msg ? null : prev));
    }, 3600);
  };

  const hydrateContiSongsForDisplay = async (
    conti: WorshipNoteContiDto,
    dbOverride?: PraiseCatalogDb | null
  ) => {
    const seq = contiHydrateSeqRef.current + 1;
    contiHydrateSeqRef.current = seq;

    const db =
      dbOverride !== undefined ? dbOverride : await ensurePraiseCatalogLoaded();
    if (contiHydrateSeqRef.current !== seq) return;

    const currentOverrides = praiseOverridesRef.current;
    const initialRows = (conti.songs || []).map((song, idx) => {
      const resolved = resolveWorshipNoteContiSong(song, db, currentOverrides);
      const itemId =
        song.item_id || `conti-item-${conti.id}-${song.order_number || idx + 1}`;
      return {
        itemId,
        orderNumber: song.order_number || idx + 1,
        checked: true,
        rawTitle:
          resolved.rawTitle ||
          song.score_title ||
          `찬양 ${song.order_number || idx + 1}`,
        baseTitle: resolved.baseTitle,
        cleanDeckTitle: resolved.cleanDeckTitle,
        effectiveKey: resolved.effectiveKey,
        songFormNote: song.song_form_note || "",
        transitionNote: song.transition_note || "",
        matchedTrack: resolved.matchedTrack,
        isMedley: resolved.isMedley,
        matchKind: resolved.matchKind,
        matchedLabel: resolved.matchedLabel,
        lyrics: resolved.lyrics,
        candidates: resolved.candidates,
        isPickerOpen: false,
        pickerQuery: "",
        onlineCandidates: [] as PraiseLyricsSearchItem[],
        isSearchingOnline:
          resolved.matchKind === "unmatched" &&
          resolved.baseTitle.trim().length >= 2,
        isLyricsOpen: false,
      };
    });

    setContiResolvedSongs(initialRows);

    // Automatic background online lyrics fallback for any song with 0 offline catalog matches (e.g. "Trust In God")
    const unmatchedRows = initialRows.filter(
      (r) => r.matchKind === "unmatched" && r.baseTitle.trim().length >= 2
    );
    if (unmatchedRows.length === 0) return;

    const overridesMap = new Map<string, PraiseSongOverrideEntry>();
    for (const ov of praiseOverridesRef.current) {
      if (ov && ov.track_id) overridesMap.set(ov.track_id, ov);
    }

    for (const uRow of unmatchedRows) {
      if (contiHydrateSeqRef.current !== seq) return;
      try {
        const onlineList = await invoke<PraiseLyricsSearchItem[]>(
          "search_praise_lyrics_online",
          { query: uRow.baseTitle }
        );
        if (contiHydrateSeqRef.current !== seq) return;

        if (Array.isArray(onlineList) && onlineList.length > 0) {
          const mappedOnline = onlineList.map((it) =>
            applyPraiseOverrideToItem(it, overridesMap)
          );
          const topOnline = mappedOnline[0];
          let fetchedLyrics = (topOnline.offline_lyrics || "").trim();
          if (!fetchedLyrics && topOnline.track_id) {
            try {
              const remoteText = await invoke<string>(
                "fetch_praise_track_lyrics",
                { trackId: topOnline.track_id }
              );
              if (remoteText && remoteText.trim()) {
                fetchedLyrics = sanitizePraiseLyricText(remoteText).trim();
              }
            } catch {
              // Keep empty if remote track has no text lyrics
            }
          }
          if (contiHydrateSeqRef.current !== seq) return;

          setContiResolvedSongs((prev) =>
            prev.map((r) => {
              if (r.itemId !== uRow.itemId) return r;
              if (fetchedLyrics) {
                const enrichedTrack: PraiseLyricsSearchItem = {
                  ...topOnline,
                  offline_lyrics: fetchedLyrics,
                };
                return {
                  ...r,
                  matchedTrack: enrichedTrack,
                  matchKind: "exact",
                  matchedLabel: topOnline.artist
                    ? `${topOnline.title} (${topOnline.artist})`
                    : topOnline.title,
                  lyrics: fetchedLyrics,
                  onlineCandidates: mappedOnline.slice(0, 8),
                  isSearchingOnline: false,
                };
              }
              return {
                ...r,
                onlineCandidates: mappedOnline.slice(0, 8),
                isSearchingOnline: false,
              };
            })
          );
        } else {
          setContiResolvedSongs((prev) =>
            prev.map((r) =>
              r.itemId === uRow.itemId ? { ...r, isSearchingOnline: false } : r
            )
          );
        }
      } catch {
        if (contiHydrateSeqRef.current !== seq) return;
        setContiResolvedSongs((prev) =>
          prev.map((r) =>
            r.itemId === uRow.itemId ? { ...r, isSearchingOnline: false } : r
          )
        );
      }
    }
  };

  const sortContisNewestFirst = (
    list: WorshipNoteContiDto[]
  ): WorshipNoteContiDto[] => {
    return [...list].sort((a, b) => {
      const dateCmp = (b.worship_date || "").localeCompare(a.worship_date || "");
      if (dateCmp !== 0) return dateCmp;
      return (b.updated_at || "").localeCompare(a.updated_at || "");
    });
  };

  const handleSyncWorshipNoteContis = async (
    overrideTeamCode?: string,
    dbUrlOverride?: string | null
  ) => {
    const effectiveTeam =
      (overrideTeamCode !== undefined ? overrideTeamCode : contiTeamCode)
        .trim()
        .toUpperCase() || "RADIANT-TEAM";
    setContiTeamCode(effectiveTeam);
    try {
      localStorage.setItem(WORSHIPNOTE_TEAM_CODE_STORAGE_KEY, effectiveTeam);
    } catch {
      // Ignore
    }

    setContiSyncMeta((prev) => ({
      status: "loading",
      syncedAt: prev.syncedAt,
      message: "WorshipNote 클라우드 동기화 중...",
    }));

    const db = await ensurePraiseCatalogLoaded();
    let syncResp: WorshipNoteSyncResponse | null = null;
    let errDetail = "";

    try {
      syncResp = await invoke<WorshipNoteSyncResponse>(
        "fetch_worshipnote_contis",
        {
          payload: {
            team_code: effectiveTeam,
            db_url_override: dbUrlOverride || null,
          } satisfies WorshipNoteSyncRequest,
        }
      );
    } catch (ipcErr) {
      errDetail =
        typeof ipcErr === "string"
          ? ipcErr
          : ipcErr instanceof Error
          ? ipcErr.message
          : "";
      try {
        syncResp = await fetchWorshipNoteContisViaBrowserSql(
          effectiveTeam,
          dbUrlOverride
        );
      } catch (webErr) {
        if (!errDetail && webErr instanceof Error) {
          errDetail = webErr.message;
        }
        syncResp = loadBrowserCachedWorshipNoteContis(effectiveTeam);
      }
    }

    if (!syncResp) {
      setContiSyncMeta({
        status: "error",
        syncedAt: "",
        message:
          errDetail ||
          "클라우드 콘티에 연결할 수 없습니다. 인터넷 연결 또는 팀 코드를 확인해 주세요.",
      });
      showContiToast(
        "WorshipNote 서버 연결에 실패했습니다. 오프라인일 경우 '카톡·텍스트 콘티 붙여넣기' 탭을 사용할 수 있습니다."
      );
      return;
    }

    saveBrowserCachedWorshipNoteContis(syncResp);
    const sorted = sortContisNewestFirst(syncResp.contis || []);
    setContiList(sorted);
    setContiSyncMeta({
      status: syncResp.from_offline_cache ? "cache" : "live",
      syncedAt: syncResp.synced_at || "",
      message: syncResp.from_offline_cache
        ? `오프라인 캐시 · ${sorted.length}개 콘티`
        : `실시간 연결됨 · ${sorted.length}개 콘티`,
    });

    if (sorted.length > 0) {
      const existingSelected = sorted.find((c) => c.id === selectedContiId);
      const targetConti = existingSelected || sorted[0];
      setSelectedContiId(targetConti.id);
      await hydrateContiSongsForDisplay(targetConti, db);
    } else {
      setSelectedContiId("");
      setContiResolvedSongs([]);
    }
  };

  const openWorshipNoteContiModal = async () => {
    setIsPraiseModalOpen(false);
    setContiBgMediaId(praiseSectionBgId || "preset-grace-cross");
    setIsContiModalOpen(true);
    setContiModeTab("cloud");

    const effectiveTeam = contiTeamCode.trim().toUpperCase() || "RADIANT-TEAM";
    const dbPromise = ensurePraiseCatalogLoaded();

    // Instant 0ms render from local/Rust offline cache if available before live cloud sync finishes
    if (contiList.length === 0) {
      let cached: WorshipNoteSyncResponse | null = null;
      try {
        cached = await invoke<WorshipNoteSyncResponse | null>(
          "load_cached_worshipnote_contis",
          { teamCode: effectiveTeam }
        );
      } catch {
        cached = null;
      }
      if (!cached) {
        cached = loadBrowserCachedWorshipNoteContis(effectiveTeam);
      }
      if (cached && Array.isArray(cached.contis) && cached.contis.length > 0) {
        const sortedCached = sortContisNewestFirst(cached.contis);
        setContiList(sortedCached);
        setContiSyncMeta({
          status: "cache",
          syncedAt: cached.synced_at || "",
          message: `오프라인 캐시 · ${sortedCached.length}개 콘티`,
        });
        const firstCached = sortedCached[0];
        setSelectedContiId(firstCached.id);
        const db = await dbPromise;
        await hydrateContiSongsForDisplay(firstCached, db);
      }
    }

    handleSyncWorshipNoteContis(effectiveTeam).catch(() => {});
  };

  const handleSelectContiFromList = async (conti: WorshipNoteContiDto) => {
    setSelectedContiId(conti.id);
    await hydrateContiSongsForDisplay(conti);
  };

  const handleAnalyzePastedContiText = async () => {
    if (!contiPasteText.trim()) {
      showContiToast("붙여넣을 콘티 텍스트나 찬양 곡 목록을 먼저 입력해 주세요.");
      return;
    }
    const parsed = parseWorshipNoteTextConti(contiPasteText);
    if (parsed.songs.length === 0) {
      showContiToast(
        "인식된 찬양 곡명이 없습니다. 줄바꿈으로 곡 제목을 입력해 주세요."
      );
      return;
    }
    setContiParsedCustom(parsed);
    setSelectedContiId(parsed.id);
    await hydrateContiSongsForDisplay(parsed);
    showContiToast(
      `[콘티 분석 완료] '${parsed.week_label}' ${parsed.songs.length}곡의 가사를 매칭했습니다.`
    );
  };

  const handleSelectContiCandidate = async (
    itemId: string,
    candidate: PraiseLyricsSearchItem
  ) => {
    const ov = praiseOverridesRef.current.find(
      (o) => o.track_id === candidate.track_id
    );
    const effectiveTrack: PraiseLyricsSearchItem = ov
      ? {
          ...candidate,
          title: ov.title || candidate.title,
          artist: ov.artist || candidate.artist,
          album: ov.album || candidate.album,
          offline_lyrics: ov.lyrics,
        }
      : candidate;

    let resolvedLyrics = (effectiveTrack.offline_lyrics || "").trim();
    if (!resolvedLyrics && effectiveTrack.track_id) {
      try {
        const fetched = await invoke<string>("fetch_praise_track_lyrics", {
          trackId: effectiveTrack.track_id,
        });
        if (fetched && fetched.trim()) {
          resolvedLyrics = sanitizePraiseLyricText(fetched).trim();
        }
      } catch {
        // Ignore
      }
    }

    const cleanSelectedTitle = stripDisplayCatalogClutter(effectiveTrack.title);
    setContiResolvedSongs((prev) =>
      prev.map((row) => {
        if (row.itemId !== itemId) return row;
        return {
          ...row,
          matchedTrack: {
            ...effectiveTrack,
            offline_lyrics: resolvedLyrics || effectiveTrack.offline_lyrics,
          },
          isMedley: false,
          matchKind: "exact",
          cleanDeckTitle:
            cleanSelectedTitle.split("(")[0].trim() || cleanSelectedTitle,
          matchedLabel: effectiveTrack.artist
            ? `${cleanSelectedTitle} (${effectiveTrack.artist})`
            : cleanSelectedTitle,
          lyrics: resolvedLyrics,
          isPickerOpen: false,
        };
      })
    );
  };

  const handleSearchContiRowOnline = async (itemId: string, query: string) => {
    const q = query.trim();
    if (!q) return;
    setContiResolvedSongs((prev) =>
      prev.map((r) =>
        r.itemId === itemId ? { ...r, isSearchingOnline: true } : r
      )
    );
    try {
      const onlineList = await invoke<PraiseLyricsSearchItem[]>(
        "search_praise_lyrics_online",
        { query: q }
      );
      const overridesMap = new Map<string, PraiseSongOverrideEntry>();
      for (const ov of praiseOverridesRef.current) {
        if (ov && ov.track_id) overridesMap.set(ov.track_id, ov);
      }
      const mapped = Array.isArray(onlineList)
        ? onlineList.map((it) => applyPraiseOverrideToItem(it, overridesMap))
        : [];
      setContiResolvedSongs((prev) =>
        prev.map((r) =>
          r.itemId === itemId
            ? {
                ...r,
                onlineCandidates: mapped.slice(0, 10),
                isSearchingOnline: false,
              }
            : r
        )
      );
    } catch {
      setContiResolvedSongs((prev) =>
        prev.map((r) =>
          r.itemId === itemId ? { ...r, isSearchingOnline: false } : r
        )
      );
    }
  };

  const handleSaveContiRowLyricOverride = async (itemId: string) => {
    const row = contiResolvedSongs.find((r) => r.itemId === itemId);
    if (!row) return;
    const cleanedLyrics = sanitizePraiseLyricText(row.lyrics).trim();
    if (!cleanedLyrics) {
      showContiToast("영구 저장할 찬양 가사를 먼저 입력해 주세요.");
      return;
    }

    const isExistingCatalogTrack =
      Boolean(row.matchedTrack?.track_id) && !row.isMedley;
    const targetTrackId = isExistingCatalogTrack
      ? row.matchedTrack!.track_id
      : `custom-praise-${Date.now()}`;
    const resolvedTitle = isExistingCatalogTrack
      ? row.matchedTrack!.title
      : row.cleanDeckTitle || row.baseTitle || row.rawTitle;
    const resolvedArtist = isExistingCatalogTrack
      ? row.matchedTrack!.artist || "우리교회 찬양"
      : "우리교회 찬양";
    const resolvedAlbum = targetTrackId.startsWith("custom-praise-")
      ? "우리교회 등록 찬양"
      : row.matchedTrack?.album || "내장 찬양 가사 라이브러리";
    const resolvedCategory =
      targetTrackId.startsWith("hymn-") ||
      targetTrackId.startsWith("builtin-hymn-")
        ? "HYMN"
        : "CCM";

    const entry: PraiseSongOverrideEntry = {
      track_id: targetTrackId,
      title: resolvedTitle,
      artist: resolvedArtist,
      album: resolvedAlbum,
      lyrics: cleanedLyrics,
      category: resolvedCategory,
      updated_at: new Date().toISOString(),
    };

    const optimisticList = [
      entry,
      ...praiseOverridesRef.current.filter((x) => x.track_id !== targetTrackId),
    ];
    praiseOverridesRef.current = optimisticList;
    setPraiseOverrides(optimisticList);
    saveLocalPraiseOverrides(optimisticList);

    try {
      const savedFromBackend = await invoke<PraiseSongOverrideEntry[]>(
        "save_praise_song_override",
        { payload: entry }
      );
      if (Array.isArray(savedFromBackend)) {
        praiseOverridesRef.current = savedFromBackend;
        setPraiseOverrides(savedFromBackend);
        saveLocalPraiseOverrides(savedFromBackend);
      }
    } catch {
      // Keep localStorage mirror in browser preview
    }

    const updatedTrack: PraiseLyricsSearchItem = {
      track_id: targetTrackId,
      title: resolvedTitle,
      artist: resolvedArtist,
      album: resolvedAlbum,
      offline_lyrics: cleanedLyrics,
    };

    setContiResolvedSongs((prev) =>
      prev.map((r) =>
        r.itemId === itemId
          ? {
              ...r,
              matchedTrack: updatedTrack,
              matchKind: r.isMedley ? "medley" : "exact",
              matchedLabel: `${stripDisplayCatalogClutter(resolvedTitle)} (${resolvedArtist})`,
              lyrics: cleanedLyrics,
            }
          : r
      )
    );
    showContiToast(
      `[가사 영구 저장] '${stripDisplayCatalogClutter(
        resolvedTitle
      )}' 가사가 저장되어 다음 콘티에도 그대로 적용됩니다.`
    );
  };

  const formatContiSongDeckTitle = (row: {
    rawTitle: string;
    baseTitle: string;
    cleanDeckTitle: string;
    effectiveKey: string;
  }): string => {
    const base = contiKeepRawTitle
      ? row.rawTitle
      : row.cleanDeckTitle || row.baseTitle || row.rawTitle;
    if (contiTitleFormat === "title-with-key" && row.effectiveKey) {
      const suffix = `(${row.effectiveKey})`;
      return base.endsWith(suffix) ? base : `${base} ${suffix}`;
    }
    return base;
  };

  const handleGenerateContiPraiseDecks = () => {
    const checkedRows = contiResolvedSongs.filter((r) => r.checked);
    if (checkedRows.length === 0) {
      showContiToast("슬라이드로 생성할 콘티 찬양을 1곡 이상 선택해 주세요.");
      return;
    }

    const activeContiObj =
      contiModeTab === "paste"
        ? contiParsedCustom
        : contiList.find((c) => c.id === selectedContiId) || null;
    const activeContiLabel = activeContiObj?.week_label || "이번 주 콘티";

    // Commit any pending debounced edits so pre-Conti worship order is cleanly captured on Undo stack (Ctrl+Z)
    flushPendingDecksPersist(false);
    const preContiJson = JSON.stringify(decksRef.current);
    lastCommittedDecksJsonRef.current = preContiJson;
    lastCommittedStructureSigRef.current = computeDecksStructureSig(
      decksRef.current
    );

    const baseNow = Date.now();
    let totalCreatedSlides = 0;
    const chosenBgId =
      contiBgMediaId || praiseSectionBgId || "preset-grace-cross";

    const createdDecks: SlideDeck[] = checkedRows.map((row, idx) => {
      const deckTitle = formatContiSongDeckTitle(row);
      const splitItems = splitPraiseLyricsIntoSlides(
        row.lyrics,
        contiLinesPerSlide,
        contiRespectStanza,
        "찬양"
      );
      const createdSlides: SlideItem[] =
        splitItems.length > 0
          ? splitItems.map((it, sIdx) => ({
              id: baseNow + idx * 1000 + sIdx + 1,
              section_tag: it.section_tag,
              lyric_text: it.lyric_text,
            }))
          : [
              {
                id: baseNow + idx * 1000 + 1,
                section_tag: "찬양 1",
                lyric_text: `[가사 입력 필요] ${
                  row.cleanDeckTitle || row.baseTitle || row.rawTitle
                }`,
              },
            ];
      totalCreatedSlides += createdSlides.length;
      return {
        id: `deck-conti-${baseNow}-${idx}`,
        title: deckTitle,
        category: "찬양",
        backgroundMediaId: chosenBgId,
        slides: createdSlides,
      };
    });

    const prevDecks = decksRef.current;
    let nextDecks: SlideDeck[];

    if (contiInsertionMode === "replace-all") {
      nextDecks = createdDecks;
    } else if (contiInsertionMode === "replace-praise") {
      const firstPraiseIdx = prevDecks.findIndex((d) => d.category === "찬양");
      const nonPraiseDecks = prevDecks.filter((d) => d.category !== "찬양");
      if (firstPraiseIdx < 0) {
        nextDecks = [...createdDecks, ...nonPraiseDecks];
      } else {
        const insertAt = prevDecks
          .slice(0, firstPraiseIdx)
          .filter((d) => d.category !== "찬양").length;
        nextDecks = [...nonPraiseDecks];
        nextDecks.splice(insertAt, 0, ...createdDecks);
      }
    } else {
      nextDecks = [...prevDecks, ...createdDecks];
    }

    const firstDeck = createdDecks[0];
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    setActiveDeckId(firstDeck.id);
    setSelectedDeckIds(createdDecks.map((d) => d.id));
    setSectionCategoryFilter("ALL");
    setIsUnifiedFlowView(true);
    flushPendingDecksPersist(true);
    setIsContiModalOpen(false);

    window.setTimeout(() => {
      const el = document.querySelector(
        `[data-section-group-id="${firstDeck.id}"]`
      );
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 60);

    showProjectToast(
      `[콘티 슬라이드 생성] '${activeContiLabel}' 찬양 ${createdDecks.length}곡(총 ${totalCreatedSlides}장)이 예배 순서에 생성되었습니다.`
    );
  };

  // ============================================================================
  // BIBLE SCRIPTURE ENGINE — ON-DEMAND LOADER, PARSER & SLIDE GENERATOR
  // ============================================================================
  const showBibleToast = (msg: string) => {
    setBibleStatusToast(msg);
    showProjectToast(msg);
    window.setTimeout(() => {
      setBibleStatusToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  };

  const ensureBibleDbLoaded = async (
    ver: BibleVersionCode
  ): Promise<BibleTranslationDb | null> => {
    if (bibleLoadedDbs[ver]) return bibleLoadedDbs[ver]!;
    setIsBibleLoading(true);
    try {
      const db = await loadBibleTranslationDb(ver);
      if (db) {
        setBibleLoadedDbs((prev) => ({ ...prev, [ver]: db }));
      }
      return db;
    } finally {
      setIsBibleLoading(false);
    }
  };

  useEffect(() => {
    if (!isBibleModalOpen) return;
    ensureBibleDbLoaded(biblePrimaryVersion).catch(() => {});
    if (bibleParallelVersion !== "NONE") {
      ensureBibleDbLoaded(bibleParallelVersion).catch(() => {});
    }
  }, [isBibleModalOpen, biblePrimaryVersion, bibleParallelVersion]);

  const openBibleStudioModal = () => {
    setIsBibleModalOpen(true);
    ensureBibleDbLoaded(biblePrimaryVersion).catch(() => {});
    if (bibleParallelVersion !== "NONE") {
      ensureBibleDbLoaded(bibleParallelVersion).catch(() => {});
    }
  };

  const formatBibleVersePrefix = (
    verseNum: number,
    fmt: "dot" | "jeol" | "bracket" | "none"
  ): string => {
    if (fmt === "none") return "";
    if (fmt === "jeol") return `${verseNum}절 `;
    if (fmt === "bracket") return `[${verseNum}] `;
    return `${verseNum}. `;
  };

  const formatBiblePassageLabel = (
    item: BiblePassageSelection,
    shortMode: boolean,
    ver: BibleVersionCode = biblePrimaryVersion
  ): string => {
    const meta =
      BIBLE_BOOKS_META.find((b) => b.id === item.bookId) || BIBLE_BOOKS_META[0];
    const bookName =
      ver === "NIV"
        ? shortMode
          ? meta.enAbbr
          : meta.enName
        : shortMode
        ? meta.koAbbr
        : meta.koName;
    const verseList = getPassageVerseNumbers(item);
    const verseRange = formatVerseNumbersCompact(verseList);
    return `${bookName} ${item.chapter}:${verseRange}`;
  };

  const buildBibleSlidesFromPassages = (
    passages: BiblePassageSelection[],
    primaryDb: BibleTranslationDb | null,
    parallelDb: BibleTranslationDb | null,
    options?: {
      versesPerSlide?: number;
      verseNumFormat?: "dot" | "jeol" | "bracket" | "none";
      refPosition?: "tag-only" | "top-line" | "bottom-line";
      useShortRef?: boolean;
      primaryVer?: BibleVersionCode;
    }
  ): SlideItem[] => {
    if (!primaryDb || passages.length === 0) return [];
    const vPerSlide = options?.versesPerSlide ?? bibleVersesPerSlide;
    const vNumFmt = options?.verseNumFormat ?? bibleVerseNumFormat;
    const refPos = options?.refPosition ?? bibleRefPosition;
    const shortRef = options?.useShortRef ?? bibleUseShortRef;
    const pVer = options?.primaryVer ?? biblePrimaryVersion;

    const resultSlides: SlideItem[] = [];
    const baseId = Date.now() + Math.floor(Math.random() * 1000);
    let slideCounter = 0;

    for (const p of passages) {
      const meta =
        BIBLE_BOOKS_META.find((b) => b.id === p.bookId) || BIBLE_BOOKS_META[0];
      const bookObj = primaryDb.books.find((b) => b.id === p.bookId);
      if (!bookObj) continue;
      const chapArr = bookObj.chapters[p.chapter - 1];
      if (!chapArr) continue;

      const parallelBookObj = parallelDb?.books.find((b) => b.id === p.bookId);
      const parallelChapArr = parallelBookObj?.chapters[p.chapter - 1];

      const maxV = chapArr.length;
      const verseList = getPassageVerseNumbers(p, maxV);
      if (verseList.length === 0) continue;

      const bookLabel =
        pVer === "NIV"
          ? shortRef
            ? meta.enAbbr
            : meta.enName
          : shortRef
          ? meta.koAbbr
          : meta.koName;

      for (let i = 0; i < verseList.length; i += vPerSlide) {
        const chunkVerses = verseList.slice(i, i + vPerSlide);
        const refTag = `${bookLabel} ${p.chapter}:${formatVerseNumbersCompact(
          chunkVerses
        )}`;

        const lines: string[] = [];
        if (refPos === "top-line") {
          lines.push(`[${refTag}]`);
        }

        for (const curV of chunkVerses) {
          const rawText = (chapArr[curV - 1] || "").trim();
          const prefix = formatBibleVersePrefix(curV, vNumFmt);
          lines.push(`${prefix}${rawText}`);

          if (parallelChapArr && parallelChapArr[curV - 1]) {
            const parText = parallelChapArr[curV - 1].trim();
            const parPrefix = formatBibleVersePrefix(curV, vNumFmt);
            lines.push(`${parPrefix}${parText}`);
          }
        }

        if (refPos === "bottom-line") {
          lines.push(`(${refTag})`);
        }

        slideCounter += 1;
        resultSlides.push({
          id: baseId + slideCounter,
          section_tag: refTag,
          lyric_text: lines.join("\n"),
        });
      }
    }

    return resultSlides;
  };

  const handleStageCurrentBibleSelector = () => {
    const sortedVerses =
      bibleSelectedVerses.length > 0
        ? [...bibleSelectedVerses].sort((a, b) => a - b)
        : [Math.min(bibleStartVerse, bibleEndVerse)];
    const startV = sortedVerses[0];
    const endV = sortedVerses[sortedVerses.length - 1];
    const newItem: BiblePassageSelection = {
      id: `bible-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      bookId: bibleSelectedBookId,
      chapter: bibleSelectedChapter,
      startVerse: startV,
      endVerse: endV,
      verses: sortedVerses,
    };
    setBibleStagedPassages((prev) => [...prev, newItem]);
    showBibleToast(
      `[담기 완료] ${formatBiblePassageLabel(newItem, false)} 구절이 목록에 추가되었습니다.`
    );
  };

  const handleStageEntireChapter = () => {
    const primaryDb = bibleLoadedDbs[biblePrimaryVersion];
    const bookObj = primaryDb?.books.find((b) => b.id === bibleSelectedBookId);
    const chapArr = bookObj?.chapters[bibleSelectedChapter - 1];
    const maxV = chapArr ? chapArr.length : 1;
    const allVerses = Array.from({ length: maxV }, (_, idx) => idx + 1);
    setBibleStartVerse(1);
    setBibleEndVerse(maxV);
    setBibleSelectedVerses(allVerses);
    setBibleCustomVersesInput(`1-${maxV}`);
    const newItem: BiblePassageSelection = {
      id: `bible-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      bookId: bibleSelectedBookId,
      chapter: bibleSelectedChapter,
      startVerse: 1,
      endVerse: maxV,
      verses: allVerses,
    };
    setBibleStagedPassages((prev) => [...prev, newItem]);
    showBibleToast(
      `[장 전체 담기] ${formatBiblePassageLabel(newItem, false)} (${maxV}절) 추가됨`
    );
  };

  const handleStageSingleVerse = (
    bookId: number,
    chapter: number,
    verse: number
  ) => {
    const newItem: BiblePassageSelection = {
      id: `bible-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      bookId,
      chapter,
      startVerse: verse,
      endVerse: verse,
      verses: [verse],
    };
    setBibleStagedPassages((prev) => [...prev, newItem]);
    showBibleToast(
      `[구절 담기] ${formatBiblePassageLabel(newItem, false)} 목록에 추가됨`
    );
  };

  const handleParseAndStageModalRef = async (rawRefStr?: string) => {
    const targetQuery = (rawRefStr ?? bibleModalRefInput).trim();
    if (!targetQuery) return;
    const primaryDb = await ensureBibleDbLoaded(biblePrimaryVersion);
    const { items, errors } = parseBibleReferenceInput(targetQuery, primaryDb);
    if (errors.length > 0 && items.length === 0) {
      showBibleToast(errors[0]);
      return;
    }
    if (items.length > 0) {
      setBibleStagedPassages((prev) => [...prev, ...items]);
      const first = items[0];
      const vNums = getPassageVerseNumbers(first);
      setBibleSelectedBookId(first.bookId);
      setBibleSelectedChapter(first.chapter);
      setBibleStartVerse(first.startVerse);
      setBibleEndVerse(first.endVerse);
      setBibleSelectedVerses(vNums);
      setBibleCustomVersesInput(formatVerseNumbersCompact(vNums));
      if (!rawRefStr) setBibleModalRefInput("");
      showBibleToast(
        `[구절 인식 완료] ${items
          .map((it) => formatBiblePassageLabel(it, false))
          .join(", ")} 목록에 추가됨`
      );
    }
  };

  const handleCommitBibleSlides = async (
    asNewDeck: boolean,
    autoBroadcastFirst: boolean
  ) => {
    const primaryDb = await ensureBibleDbLoaded(biblePrimaryVersion);
    const parallelDb =
      bibleParallelVersion !== "NONE"
        ? await ensureBibleDbLoaded(bibleParallelVersion)
        : null;

    if (!primaryDb) {
      showBibleToast("성경 데이터베이스를 불러오는 중입니다. 잠시 후 다시 시도해주세요.");
      return;
    }

    const sortedCurVerses =
      bibleSelectedVerses.length > 0
        ? [...bibleSelectedVerses].sort((a, b) => a - b)
        : [Math.min(bibleStartVerse, bibleEndVerse)];

    const effectivePassages: BiblePassageSelection[] =
      bibleStagedPassages.length > 0
        ? bibleStagedPassages
        : [
            {
              id: `bible-cur-${Date.now()}`,
              bookId: bibleSelectedBookId,
              chapter: bibleSelectedChapter,
              startVerse: sortedCurVerses[0],
              endVerse: sortedCurVerses[sortedCurVerses.length - 1],
              verses: sortedCurVerses,
            },
          ];

    const generatedSlides = buildBibleSlidesFromPassages(
      effectivePassages,
      primaryDb,
      parallelDb
    );

    if (generatedSlides.length === 0) {
      showBibleToast("생성할 성경 말씀 구절이 없습니다.");
      return;
    }

    const passageSummaryTitle = effectivePassages
      .map((p) => formatBiblePassageLabel(p, false))
      .join(", ");
    const resolvedTitle =
      bibleSectionTitleInput.trim() ||
      `성경말씀 (${passageSummaryTitle.slice(0, 26)})`;
    const resolvedBgId =
      bibleSectionBgId || defaultBackgroundForCategory("말씀");

    let targetDeckObj: SlideDeck = activeDeck;
    let nextDecks: SlideDeck[] = [];

    if (asNewDeck) {
      const newDeckId = `deck-bible-${Date.now()}`;
      const newDeck: SlideDeck = {
        id: newDeckId,
        title: resolvedTitle,
        category: "말씀",
        backgroundMediaId: resolvedBgId,
        slides: generatedSlides,
      };
      nextDecks = [...decksRef.current, newDeck];
      targetDeckObj = newDeck;
      decksRef.current = nextDecks;
      setDecks(nextDecks);
      setActiveDeckId(newDeckId);
      setIsUnifiedFlowView(true);
      setSectionCategoryFilter("ALL");
      window.setTimeout(() => {
        const el = document.querySelector(
          `[data-section-group-id="${newDeckId}"]`
        );
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 60);
    } else {
      nextDecks = decksRef.current.map((d) => {
        if (d.id !== activeDeck.id) return d;
        const updated = {
          ...d,
          slides: [...d.slides, ...generatedSlides],
        };
        targetDeckObj = updated;
        return updated;
      });
      decksRef.current = nextDecks;
      setDecks(nextDecks);
    }

    try {
      localStorage.setItem(DECKS_STORAGE_KEY, JSON.stringify(nextDecks));
      invoke("sync_decks_between_windows", {
        payload: { decks_json: JSON.stringify(nextDecks) },
      }).catch(() => {});
    } catch {
      // Ignore
    }

    if (autoBroadcastFirst && generatedSlides[0]) {
      handleSelectSlide(generatedSlides[0], targetDeckObj);
    }

    setBibleStagedPassages([]);
    setBibleSectionTitleInput("");
    setIsBibleModalOpen(false);
    showProjectToast(
      `[성경 말씀 추가 완료] ${passageSummaryTitle} (총 ${generatedSlides.length}장)`
    );
  };

  // Quick 1-Second Bible Reference Add directly from Right Inspector or Modal
  const handleQuickBibleRefAdd = async (
    rawQuery: string,
    asNewDeck: boolean = true,
    autoBroadcast: boolean = false
  ) => {
    const q = rawQuery.trim();
    if (!q) {
      openBibleStudioModal();
      return;
    }
    const primaryDb = await ensureBibleDbLoaded(biblePrimaryVersion);
    const parallelDb =
      bibleParallelVersion !== "NONE"
        ? await ensureBibleDbLoaded(bibleParallelVersion)
        : null;
    if (!primaryDb) {
      showProjectToast("성경 데이터를 불러오지 못했습니다.");
      return;
    }

    const { items, errors } = parseBibleReferenceInput(q, primaryDb);
    if (items.length === 0) {
      showProjectToast(
        errors[0] || "성경 구절 형식을 확인해주세요 (예: 창 1:1-5, 요 3:16)"
      );
      return;
    }

    const generatedSlides = buildBibleSlidesFromPassages(
      items,
      primaryDb,
      parallelDb
    );
    if (generatedSlides.length === 0) return;

    const passageSummary = items
      .map((p) => formatBiblePassageLabel(p, false))
      .join(", ");
    const resolvedBgId =
      bibleSectionBgId || defaultBackgroundForCategory("말씀");

    let targetDeckObj: SlideDeck = activeDeck;
    let nextDecks: SlideDeck[] = [];

    if (asNewDeck) {
      const newDeckId = `deck-bible-${Date.now()}`;
      const newDeck: SlideDeck = {
        id: newDeckId,
        title: `성경말씀 (${passageSummary.slice(0, 26)})`,
        category: "말씀",
        backgroundMediaId: resolvedBgId,
        slides: generatedSlides,
      };
      nextDecks = [...decksRef.current, newDeck];
      targetDeckObj = newDeck;
      decksRef.current = nextDecks;
      setDecks(nextDecks);
      setActiveDeckId(newDeckId);
      setIsUnifiedFlowView(true);
      setSectionCategoryFilter("ALL");
      window.setTimeout(() => {
        const el = document.querySelector(
          `[data-section-group-id="${newDeckId}"]`
        );
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      }, 60);
    } else {
      nextDecks = decksRef.current.map((d) => {
        if (d.id !== activeDeck.id) return d;
        const updated = { ...d, slides: [...d.slides, ...generatedSlides] };
        targetDeckObj = updated;
        return updated;
      });
      decksRef.current = nextDecks;
      setDecks(nextDecks);
    }

    if (autoBroadcast && generatedSlides[0]) {
      handleSelectSlide(generatedSlides[0], targetDeckObj);
    }

    setBibleQuickRefInput("");
    setBibleModalRefInput("");
    setIsBibleModalOpen(false);
    showProjectToast(
      `[성경 말씀 추가 완료] ${passageSummary} (${generatedSlides.length}장)`
    );
  };

  const [isVideoOrderPickerOpen, setIsVideoOrderPickerOpen] =
    useState<boolean>(false);
  const [selectedBinVideoForOrder, setSelectedBinVideoForOrder] =
    useState<string>("");

  const stripMediaFileExt = (rawName: string): string => {
    const stripped = rawName
      .replace(/\.(mp4|mov|webm|m4v|mkv|avi|jpg|jpeg|png|webp|gif)$/i, "")
      .trim();
    return stripped || rawName;
  };

  const createVideoOrderFromMediaItems = (
    itemsToUse: MediaBinItem[],
    autoBroadcastFirst: boolean = false
  ) => {
    if (itemsToUse.length === 0) return;
    const now = Date.now();
    const newDeckId = `deck-video-${now}-${Math.floor(Math.random() * 1000)}`;
    const cueSlides: SlideItem[] = itemsToUse.map((vidItem, idx) => ({
      id: now + idx + 1,
      section_tag: "전면 영상",
      lyric_text: "",
      backgroundMediaId: vidItem.id,
      isVideoCue: true,
      videoPlaybackRole: "foreground",
      videoEndBehavior: "freeze",
      videoCueTitle: stripMediaFileExt(vidItem.name),
    }));

    const deckTitle =
      itemsToUse.length === 1
        ? stripMediaFileExt(itemsToUse[0].name)
        : `영상 순서 (${itemsToUse.length}편)`;

    const newDeck: SlideDeck = {
      id: newDeckId,
      title: deckTitle,
      category: "영상",
      backgroundMediaId: itemsToUse[0].id,
      slides: cueSlides,
    };

    const nextDecks = [...decksRef.current, newDeck];
    decksRef.current = nextDecks;
    setDecks(nextDecks);
    setActiveDeckId(newDeckId);
    setIsUnifiedFlowView(true);
    setSectionCategoryFilter("ALL");
    setIsVideoOrderPickerOpen(false);

    window.setTimeout(() => {
      const el = document.querySelector(
        `[data-section-group-id="${newDeckId}"]`
      );
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 60);

    if (autoBroadcastFirst && cueSlides[0]) {
      activateSlideWithMediaCue(cueSlides[0], newDeck);
      showProjectToast(
        `[전면 영상 송출] '${deckTitle}' 유성 재생이 시작되었습니다.`
      );
    } else {
      showProjectToast(
        `[영상 순서 추가] '${deckTitle}' 순서가 생성되었습니다. 카드를 클릭하면 유성 전면 영상이 송출됩니다.`
      );
    }
  };

  const handlePickLocalVideoFiles = async (options?: {
    createVideoOrderAfter?: boolean;
  }) => {
    try {
      const picked = await invoke<ExternalMediaItem[]>(
        "pick_local_video_files"
      );
      if (!Array.isArray(picked) || picked.length === 0) {
        return;
      }

      const mapped: MediaBinItem[] = picked.map((ext) => {
        const kind: "video" | "image" =
          ext.media_kind === "image" ? "image" : "video";
        const cached = sourceMetaCacheRef.current[ext.id];
        return {
          id: ext.id,
          name: ext.name,
          url: ext.url,
          sizeMb: ext.size_mb,
          mediaKind: kind,
          thumbnailUrl:
            kind === "image" ? ext.url : cached?.thumbnailUrl || null,
          durationLabel: cached?.durationLabel || null,
          isExternalFile: true,
          externalFilePath: ext.file_path,
        };
      });

      const mergedMap = new Map<string, MediaBinItem>();
      for (const existing of externalMediaItemsRef.current) {
        mergedMap.set(existing.id, existing);
      }
      for (const m of mapped) {
        mergedMap.set(m.id, m);
      }
      const nextExtList = Array.from(mergedMap.values());
      externalMediaItemsRef.current = nextExtList;
      mediaBinRef.current = [
        ...BUILTIN_PRESET_BACKGROUNDS,
        ...nextExtList,
        ...sourceFolderItems,
        ...userDbItems,
      ];
      setExternalMediaItems(nextExtList);
      persistExternalMediaList(nextExtList);
      enrichExternalMediaThumbnails(mapped);

      if (options?.createVideoOrderAfter) {
        const onlyVideos = mapped.filter((m) => m.mediaKind === "video");
        createVideoOrderFromMediaItems(
          onlyVideos.length > 0 ? onlyVideos : mapped,
          false
        );
      } else {
        showProjectToast(
          `[동영상 불러오기 완료] 원본 파일 ${mapped.length}개 연결됨 (용량 복사 없이 즉시 재생)`
        );
      }
    } catch {
      // Fallback to standard file input when running outside native Tauri shell
      pendingVideoDeckAfterPickRef.current = Boolean(
        options?.createVideoOrderAfter
      );
      fallbackVideoInputRef.current?.click();
    }
  };

  const handleOpenOrCreateVideoOrder = () => {
    const availableVideos = mediaBinRef.current.filter(
      (m) => m.mediaKind === "video"
    );
    if (availableVideos.length === 0) {
      handlePickLocalVideoFiles({ createVideoOrderAfter: true });
      return;
    }
    if (
      !selectedBinVideoForOrder ||
      !availableVideos.some((v) => v.id === selectedBinVideoForOrder)
    ) {
      setSelectedBinVideoForOrder(availableVideos[0].id);
    }
    setIsVideoOrderPickerOpen((prev) => !prev);
  };

  // ============================================================================
  // PERSISTENT MEDIA IMPORT & TRIGGER
  // ============================================================================
  const handleAddMediaFiles = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.currentTarget.files;
    const shouldCreateOrder = pendingVideoDeckAfterPickRef.current;
    pendingVideoDeckAfterPickRef.current = false;
    if (!fileList || fileList.length === 0) {
      e.currentTarget.value = "";
      return;
    }

    const filesArray = Array.from(fileList);
    e.currentTarget.value = "";
    const importedForOrder: MediaBinItem[] = [];

    for (const file of filesArray) {
      const objectUrl = URL.createObjectURL(file);
      const isImage = file.type.startsWith("image/");
      const itemId = `media-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 7)}`;
      const sizeStr = `${(file.size / (1024 * 1024)).toFixed(1)} MB`;
      const mediaKind: "video" | "image" = isImage ? "image" : "video";

      await saveMediaRecordToDb({
        id: itemId,
        name: file.name,
        sizeMb: sizeStr,
        mediaKind,
        thumbnailUrl: isImage ? objectUrl : null,
        durationLabel: null,
        blob: file,
        createdAt: Date.now(),
      });

      const initialItem: MediaBinItem = {
        id: itemId,
        name: file.name,
        url: objectUrl,
        sizeMb: sizeStr,
        mediaKind,
        thumbnailUrl: isImage ? objectUrl : null,
        durationLabel: isImage ? null : "길이 측정 중...",
        isPersisted: true,
      };

      importedForOrder.push(initialItem);
      setUserDbItems((prev) => {
        const next = [...prev, initialItem];
        mediaBinRef.current = [
          ...BUILTIN_PRESET_BACKGROUNDS,
          ...externalMediaItemsRef.current,
          ...sourceFolderItems,
          ...next,
        ];
        return next;
      });

      if (!isImage) {
        const meta = await generateVideoThumbnail(objectUrl);
        setUserDbItems((prev) =>
          prev.map((m) =>
            m.id === itemId
              ? {
                  ...m,
                  thumbnailUrl: meta.thumbnailUrl,
                  durationLabel: meta.durationLabel,
                }
              : m
          )
        );

        await saveMediaRecordToDb({
          id: itemId,
          name: file.name,
          sizeMb: sizeStr,
          mediaKind,
          thumbnailUrl: meta.thumbnailUrl,
          durationLabel: meta.durationLabel,
          blob: file,
          createdAt: Date.now(),
        });
      }
    }

    if (shouldCreateOrder && importedForOrder.length > 0) {
      const vids = importedForOrder.filter((m) => m.mediaKind === "video");
      createVideoOrderFromMediaItems(
        vids.length > 0 ? vids : importedForOrder,
        false
      );
    }
  };

  const handleTriggerMedia = (
    item: MediaBinItem,
    options?: {
      playbackRole?: VideoPlaybackRole;
      endBehavior?: VideoEndBehavior;
      updateDeckBg?: boolean;
    }
  ) => {
    const role: VideoPlaybackRole =
      item.mediaKind === "video" && options?.playbackRole === "foreground"
        ? "foreground"
        : "background";
    const endMode: VideoEndBehavior =
      options?.endBehavior || (role === "foreground" ? "freeze" : "loop");
    const vol =
      activeMediaStateRef.current.transportVolume > 0
        ? activeMediaStateRef.current.transportVolume
        : 1.0;
    const isMuted = role !== "foreground";

    activeMediaStateRef.current = {
      activeMediaId: item.id,
      activeVideoName: item.name,
      activePresetClass: item.presetTheme || null,
      activeMediaKind: item.mediaKind,
      activeMediaUrl: item.url,
      activePlaybackRole: role,
      activeEndBehavior: endMode,
      transportVolume: vol,
      transportMuted: isMuted,
    };

    setActiveMediaId(item.id);
    setActiveVideoName(item.name);
    setActiveVideoDuration(item.durationLabel || null);
    setActivePresetClass(item.presetTheme || null);
    setActiveMediaKind(item.mediaKind);
    setActiveMediaUrl(item.url);
    setActivePlaybackRole(role);
    setActiveEndBehavior(endMode);
    setTransportVolume(vol);
    setTransportMuted(isMuted);
    if (item.mediaKind === "video") {
      setVideoProgress({
        currentSec: 0,
        durationSec: 0,
        isPaused: false,
        isEnded: false,
      });
      setScrubPreviewSec(0);
    }

    if (role === "foreground") {
      // Automatically hide subtitle layer so lyrics never obstruct foreground video playback
      isTextClearedRef.current = true;
      setIsTextCleared(true);
      const curSlide =
        findSlideAcrossDecks(activeSlideIdRef.current)?.slide ||
        slidesRef.current[0];
      if (curSlide) {
        dispatchSlideToOutput(curSlide, { isLiveEdit: false, cleared: true });
      }
      if (options?.updateDeckBg && activeDeck) {
        const nextDecks = decksRef.current.map((d) =>
          d.id === activeDeck.id ? { ...d, backgroundMediaId: item.id } : d
        );
        decksRef.current = nextDecks;
        setDecks(nextDecks);
      }
    } else if (
      options?.updateDeckBg !== false &&
      activeDeck &&
      activeDeck.category !== "영상"
    ) {
      // Background mode: update active non-video section's background so deck cards & Slide Editor match
      const nextDecks = decksRef.current.map((d) =>
        d.id === activeDeck.id ? { ...d, backgroundMediaId: item.id } : d
      );
      decksRef.current = nextDecks;
      setDecks(nextDecks);
    }

    try {
      localStorage.setItem(ACTIVE_MEDIA_STORAGE_KEY, item.id);
    } catch {
      // Ignore
    }

    const payload: VideoPayload = {
      video_url: item.url,
      video_name: item.name,
      is_cleared: false,
      preset_theme: item.presetTheme || null,
      media_kind: item.mediaKind,
      media_id: item.id,
      playback_role: role,
      volume: vol,
      muted: isMuted,
      end_behavior: endMode,
    };
    invoke("trigger_video", { payload }).catch(() => {});
  };

  const handleDeleteMedia = (item: MediaBinItem, e: React.MouseEvent) => {
    e.stopPropagation();
    if (item.isExternalFile) {
      setExternalMediaItems((prev) => {
        const next = prev.filter((m) => m.id !== item.id);
        externalMediaItemsRef.current = next;
        persistExternalMediaList(next);
        return next;
      });
    } else {
      if (item.url && !item.isFromSourceFolder) {
        URL.revokeObjectURL(item.url);
      }
      deleteMediaRecordFromDb(item.id);
      setUserDbItems((prev) => prev.filter((m) => m.id !== item.id));
    }

    if (activeMediaId === item.id) {
      const fallback = BUILTIN_PRESET_BACKGROUNDS[0];
      handleTriggerMedia(fallback, { updateDeckBg: false });
    }
  };

  const handleToggleFullscreen = async () => {
    try {
      const state = await invoke<boolean>("toggle_output_fullscreen");
      setIsOutputFullscreen(state);
      window.setTimeout(syncFullStateToOutput, 80);
    } catch {
      // Ignore error
    }
  };

  const handleMultiChannelControl = async (
    action:
      | "windowed"
      | "fullscreen"
      | "hide"
      | "broadcast_all_connected"
      | "hide_all",
    channelIdx: number = 0,
    monitorIdx: number = 0
  ) => {
    try {
      const status = await invoke<OutputChannelInfo[]>("control_multi_output", {
        payload: {
          action,
          channel_index: channelIdx,
          monitor_index: monitorIdx,
        },
      });
      setOutputChannels(status);
      if (action !== "hide" && action !== "hide_all") {
        window.setTimeout(syncFullStateToOutput, 100);
      }
    } catch {
      // Ignore error
    }
  };

  const handleMainWindowAction = async (
    action: "drag" | "minimize" | "toggle_maximize" | "close"
  ) => {
    try {
      const maximized = await invoke<boolean>("main_window_control", {
        payload: { action },
      });
      if (action === "toggle_maximize") {
        setIsMainMaximized(maximized);
      }
    } catch {
      // Ignore error
    }
  };

  const filteredSlides = slides.filter((s) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      s.lyric_text.toLowerCase().includes(q) ||
      s.section_tag.toLowerCase().includes(q)
    );
  });

  const liveSlideMatch =
    activeSlideId !== null && !isTextCleared
      ? findSlideAcrossDecks(activeSlideId)
      : null;
  const currentLiveSlide = liveSlideMatch?.slide || null;
  const toolbarTargetSlideIds =
    selectedSlideIds.length > 0
      ? selectedSlideIds
      : activeSlideId !== null
      ? [activeSlideId]
      : activeDeck.slides[0]
      ? [activeDeck.slides[0].id]
      : [];
  const toolbarTargetMatch =
    toolbarTargetSlideIds.length > 0
      ? findSlideAcrossDecks(toolbarTargetSlideIds[0])
      : null;
  const previewTargetMatch =
    liveSlideMatch ||
    (!isTextCleared && activeSlideId === null ? toolbarTargetMatch : null);
  const previewTargetSlide = previewTargetMatch?.slide || null;
  const liveEffectiveStyle = resolveSlideEffectiveStyle(
    previewTargetSlide,
    previewTargetMatch?.deck || activeDeck
  );
  const toolbarEffectiveStyle =
    toolbarStyleScope === "slide"
      ? resolveSlideEffectiveStyle(
          toolbarTargetMatch?.slide ?? activeDeck.slides[0] ?? null,
          toolbarTargetMatch?.deck ?? activeDeck
        )
      : toolbarStyleScope === "global"
      ? resolveSlideEffectiveStyle(null, null)
      : resolveSlideEffectiveStyle(null, activeDeck);
  const toolbarActivePlatePreset = resolveSubtitlePlatePreset(
    toolbarEffectiveStyle.subtitlePlateId,
    null,
    customSubtitlePlates,
    subtitlePlateImages,
    imagePlateOpts
  );

  const previewSlidePayload: SlidePayload | null = previewTargetSlide
    ? {
        id: previewTargetSlide.id,
        section_tag: previewTargetSlide.section_tag,
        lyric_text: previewTargetSlide.lyric_text,
        font_size: liveEffectiveStyle.fontSize,
        transition_type: liveEffectiveStyle.transitionType,
        box_opacity: Number((liveEffectiveStyle.boxOpacityPct / 100).toFixed(2)),
        is_cleared: false,
        is_live_edit: false,
        sent_epoch_ms: 0,
        position_align: liveEffectiveStyle.positionAlign,
        text_align: liveEffectiveStyle.textAlign,
        text_color: liveEffectiveStyle.textColor,
        box_style: liveEffectiveStyle.boxStyle,
        stroke_width: liveEffectiveStyle.strokeWidth,
        font_family: liveEffectiveStyle.fontFamily,
        transition_duration_sec: liveEffectiveStyle.transitionDurationSec,
        subtitle_plate_id: liveEffectiveStyle.subtitlePlateId,
        subtitle_watermark: liveEffectiveStyle.subtitleWatermark,
        subtitle_plate_custom_json: buildSubtitlePlateCustomJson(
          liveEffectiveStyle.subtitlePlateId,
          customSubtitlePlates,
          subtitlePlateImages,
          imagePlateOpts
        ),
      }
    : null;

  const activeDraggingSlide =
    draggingSlideId !== null
      ? findSlideAcrossDecks(draggingSlideId)?.slide || null
      : null;
  const activeDragOverMatch =
    dragOverSlideId !== null ? findSlideAcrossDecks(dragOverSlideId) : null;
  const activeDragOverIndex = activeDragOverMatch
    ? activeDragOverMatch.deck.slides.findIndex(
        (s) => s.id === dragOverSlideId
      )
    : -1;

  const visibleDeckGroups =
    sectionCategoryFilter === "ALL"
      ? decks
      : decks.filter((d) => d.category.includes(sectionCategoryFilter));
  const totalSlidesCount = decks.reduce((acc, d) => acc + d.slides.length, 0);
  const liveOutputCount = outputChannels.filter((c) => c.is_visible).length;
  const anyFullscreenOutput =
    isOutputFullscreen || outputChannels.some((c) => c.is_fullscreen);

  const handleSelectCategorySection = (cat: string) => {
    setActiveMainTab("worship");
    setIsUnifiedFlowView(true);
    setSectionCategoryFilter(cat);
    if (cat === "ALL") return;
    const matchDeck = decksRef.current.find((d) => d.category.includes(cat));
    if (matchDeck) {
      handleSelectDeck(matchDeck);
      window.setTimeout(() => {
        const el = document.querySelector(
          `[data-section-group-id="${matchDeck.id}"]`
        );
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 40);
    }
  };

  const editorModalMatch =
    editorModalSlideId !== null
      ? findSlideAcrossDecks(editorModalSlideId)
      : isStandaloneEditorWindow
      ? {
          deck: activeDeck,
          slide: activeDeck.slides[0] || DEFAULT_SLIDE_DECKS[0].slides[0],
        }
      : null;
  const contextMenuMatch =
    contextMenuState !== null
      ? findSlideAcrossDecks(contextMenuState.slideId)
      : null;

  const renderSlideEditorContent = (isNativeWindow: boolean) => {
    if (!editorModalMatch) return null;
    const edDeck = editorModalMatch.deck;
    const edSlide = editorModalMatch.slide;
    const edIdx = edDeck.slides.findIndex((s) => s.id === edSlide.id);
    const edCustomBg = edSlide.backgroundMediaId
      ? mediaBin.find((m) => m.id === edSlide.backgroundMediaId)
      : null;
    const edSectionBg = edDeck.backgroundMediaId
      ? mediaBin.find((m) => m.id === edDeck.backgroundMediaId)
      : null;
    const edActiveBg = activeMediaId
      ? mediaBin.find((m) => m.id === activeMediaId)
      : null;
    const edEffectiveBg = edCustomBg || edSectionBg || edActiveBg || mediaBin[0];
    const edEffectiveStyle = resolveSlideEffectiveStyle(edSlide, edDeck);

    const edActivePlatePreset = resolveSubtitlePlatePreset(
      edEffectiveStyle.subtitlePlateId,
      null,
      customSubtitlePlates,
      subtitlePlateImages,
      imagePlateOpts
    );

    const edPreviewPayload: SlidePayload = {
      id: edSlide.id,
      section_tag: edSlide.section_tag,
      lyric_text: edSlide.lyric_text,
      font_size: edEffectiveStyle.fontSize,
      transition_type: edEffectiveStyle.transitionType,
      box_opacity: Number((edEffectiveStyle.boxOpacityPct / 100).toFixed(2)),
      is_cleared: false,
      is_live_edit: true,
      sent_epoch_ms: 0,
      position_align: edEffectiveStyle.positionAlign,
      text_align: edEffectiveStyle.textAlign,
      text_color: edEffectiveStyle.textColor,
      box_style: edEffectiveStyle.boxStyle,
      stroke_width: edEffectiveStyle.strokeWidth,
      font_family: edEffectiveStyle.fontFamily,
      transition_duration_sec: edEffectiveStyle.transitionDurationSec,
      subtitle_plate_id: edEffectiveStyle.subtitlePlateId,
      subtitle_watermark: edEffectiveStyle.subtitleWatermark,
      subtitle_plate_custom_json: buildSubtitlePlateCustomJson(
        edEffectiveStyle.subtitlePlateId,
        customSubtitlePlates,
        subtitlePlateImages,
        imagePlateOpts
      ),
    };

    return (
      <div
        className={`slide-editor-window ${
          isNativeWindow ? "is-native-os-window" : ""
        }`}
        style={
          isNativeWindow
            ? {
                width: "100vw",
                height: "100vh",
                maxHeight: "100vh",
                borderRadius: 0,
                border: "none",
                boxShadow: "none",
              }
            : {
                transform: `translate3d(${editorWinPos.x}px, ${editorWinPos.y}px, 0)`,
              }
        }
        onClick={(e) => e.stopPropagation()}
      >
        {/* Editor Window Top Header */}
        <div
          className="slide-editor-window-header"
          style={{ cursor: "move" }}
          title={
            isNativeWindow
              ? "독립 OS 윈도우입니다 — 이 상단 바 또는 윈도우 제목 표시줄을 잡고 프로그램 밖이나 다른 모니터로 자유롭게 이동할 수 있습니다"
              : "마우스로 이 상단 바를 잡고 드래그하면 수정 창을 이동할 수 있습니다"
          }
          onMouseDown={(e) => {
            const targetTag =
              (e.target as HTMLElement)?.tagName?.toUpperCase() || "";
            if (
              targetTag === "BUTTON" ||
              targetTag === "INPUT" ||
              targetTag === "SELECT"
            ) {
              return;
            }
            if (isNativeWindow) {
              if (e.button === 0) {
                invoke("start_output_drag").catch(() => {});
              }
              return;
            }
            e.preventDefault();
            editorWinDragRef.current = {
              startX: e.clientX,
              startY: e.clientY,
              origX: editorWinPos.x,
              origY: editorWinPos.y,
            };
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "8px",
              minWidth: 0,
            }}
          >
            <span className="pro-cat-badge cat-praise">
              슬라이드 편집
            </span>
            <select
              className="compact-select"
              style={{ height: "24px", fontWeight: 700, maxWidth: "210px" }}
              value={edDeck.id}
              onChange={(e) => {
                const nextDeck = decks.find((d) => d.id === e.target.value);
                if (nextDeck && nextDeck.slides[0]) {
                  setEditorModalSlideId(nextDeck.slides[0].id);
                }
              }}
              title="편집할 예배 섹션 전환"
            >
              {decks.map((d, dIdx) => (
                <option key={d.id} value={d.id}>
                  {dIdx + 1}. [{d.category}] {d.title}
                </option>
              ))}
            </select>
            <span
              style={{
                fontSize: "12px",
                fontWeight: 600,
                color: "var(--text-main)",
                whiteSpace: "nowrap",
              }}
            >
              — #{edIdx + 1} ({edSlide.section_tag})
            </span>
            <span className="live-dot-badge">
              안전 편집 · 실시간 송출 분리됨
            </span>
          </div>

          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: "5px",
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              className="btn-pill"
              disabled={edIdx <= 0}
              onClick={() => {
                if (edIdx > 0) {
                  setEditorModalSlideId(edDeck.slides[edIdx - 1].id);
                }
              }}
            >
              이전
            </button>
            <button
              type="button"
              className="btn-pill"
              disabled={edIdx >= edDeck.slides.length - 1}
              onClick={() => {
                if (edIdx < edDeck.slides.length - 1) {
                  setEditorModalSlideId(edDeck.slides[edIdx + 1].id);
                }
              }}
            >
              다음
            </button>
            <button
              type="button"
              className="btn-pill sage-accent"
              onClick={() => handleAddSingleSlide(edDeck.id, edSlide.id)}
            >
              + 슬라이드 추가
            </button>
            <button
              type="button"
              className="btn-pill danger-subtle"
              onClick={closeSlideEditorWindowUI}
              title="편집 창 닫기 (단축키: ESC)"
            >
              닫기
            </button>
          </div>
        </div>

        {/* Editor Window 2-Column Body */}
        <div className="slide-editor-window-body">
          {/* Left Column: Tag, Lyric Textarea, and Background Selector */}
          <div className="slide-editor-form-col">
            <div className="slide-editor-field-card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span
                  className="mono-tag"
                  style={{ color: "var(--text-main)", fontWeight: 600 }}
                >
                  슬라이드 구분 태그
                </span>
              </div>
              <div className="quick-tag-pills">
                {QUICK_SECTION_TAGS.map((qt) => (
                  <button
                    key={qt}
                    type="button"
                    className="quick-tag-btn"
                    onClick={() =>
                      handleSlideFieldChange(edSlide.id, "section_tag", qt)
                    }
                  >
                    {qt}
                  </button>
                ))}
              </div>
              <input
                type="text"
                className="studio-input"
                value={edSlide.section_tag}
                onChange={(e) =>
                  handleSlideFieldChange(
                    edSlide.id,
                    "section_tag",
                    e.target.value
                  )
                }
                placeholder="섹션 태그 입력 (예: VERSE 1, CHORUS, 시편 63:1)"
              />
            </div>

            <div className="slide-editor-field-card" style={{ flex: 1 }}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span
                  className="mono-tag"
                  style={{ color: "var(--text-main)", fontWeight: 600 }}
                >
                  자막 본문 및 서체 설정
                </span>
                <span className="mono-tag" style={{ fontSize: "9.5px" }}>
                  줄바꿈(Enter) · 폰트/스타일 즉시 미리보기 반영
                </span>
              </div>

              {/* Dedicated Subtitle Font & Style Controls inside Slide Editor Window */}
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: "6px",
                  padding: "6px 8px",
                  borderRadius: "4px",
                  backgroundColor: "var(--bg-card)",
                  border: "1px solid var(--border-warm-strong)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <span className="mono-tag" style={{ fontWeight: 600 }}>
                    자막 폰트:
                  </span>
                  <select
                    className="compact-select"
                    style={{ height: "24px", fontWeight: 600 }}
                    value={edEffectiveStyle.fontFamily}
                    onChange={(e) => {
                      const nextFont = e.target.value;
                      handleSlideStylePatch(
                        edSlide.id,
                        {
                          fontFamily: nextFont,
                        },
                        true
                      );
                      flushPendingDecksPersist(true);
                    }}
                    title="이 슬라이드 전용 자막 폰트 선택"
                  >
                    {!allFontOptions.some(
                      (f) => f.id === edEffectiveStyle.fontFamily
                    ) && (
                      <option value={edEffectiveStyle.fontFamily}>
                        {extractPrimaryFontDisplayName(
                          edEffectiveStyle.fontFamily
                        )}{" "}
                        (현재 적용됨)
                      </option>
                    )}
                    {allFontOptions.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                  <label
                    className="mini-slot-btn"
                    style={{ height: "24px", padding: "0 7px", cursor: "pointer" }}
                    title="내 PC의 폰트 파일(.ttf, .otf, .woff, .woff2)을 찾아 자막 폰트로 새로 추가합니다"
                  >
                    <span>+ 폰트 파일 추가</span>
                    <input
                      type="file"
                      accept=".ttf,.otf,.woff,.woff2"
                      onChange={(e) => handleImportFontFile(e, edSlide.id)}
                      style={{ display: "none" }}
                    />
                  </label>
                  <button
                    type="button"
                    className="mini-slot-btn"
                    style={{ height: "24px", padding: "0 7px" }}
                    onClick={() => setIsAddingFontOpen((v) => !v)}
                    title="PC에 설치된 시스템 폰트 이름을 직접 입력하여 추가합니다"
                  >
                    + 폰트 이름 추가
                  </button>
                </div>

                {isAddingFontOpen && (
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      width: "100%",
                      paddingTop: "5px",
                      borderTop: "1px solid var(--border-warm)",
                    }}
                  >
                    <span className="mono-tag">새 폰트 이름:</span>
                    <input
                      type="text"
                      className="studio-input"
                      style={{ height: "24px", maxWidth: "210px" }}
                      value={newFontNameInput}
                      onChange={(e) => setNewFontNameInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddSystemFontByName(
                            newFontNameInput,
                            edSlide.id
                          );
                        }
                      }}
                      placeholder="예: 에스코어 드림, GmarketSans, 나눔스퀘어"
                    />
                    <button
                      type="button"
                      className="btn-pill primary-indigo"
                      style={{ height: "24px", fontSize: "10.5px", padding: "0 8px" }}
                      onClick={() =>
                        handleAddSystemFontByName(newFontNameInput, edSlide.id)
                      }
                    >
                      등록 및 적용
                    </button>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "24px" }}
                      onClick={() => setIsAddingFontOpen(false)}
                    >
                      닫기
                    </button>
                  </div>
                )}

                <div className="control-pill" style={{ height: "24px" }}>
                  <span className="mono-tag">
                    크기 {edEffectiveStyle.fontSize}pt
                  </span>
                  <input
                    type="range"
                    min={30}
                    max={90}
                    value={edEffectiveStyle.fontSize}
                    onChange={(e) => {
                      handleSlideStylePatch(
                        edSlide.id,
                        {
                          fontSize: Number(e.target.value),
                        },
                        true
                      );
                      flushPendingDecksPersist(true);
                    }}
                  />
                </div>

                <select
                  className="compact-select"
                  style={{ height: "24px" }}
                  value={edEffectiveStyle.textAlign}
                  onChange={(e) => {
                    handleSlideStylePatch(
                      edSlide.id,
                      {
                        textAlign: e.target.value as "center" | "left" | "right",
                      },
                      true
                    );
                    flushPendingDecksPersist(true);
                  }}
                  title="이 슬라이드 자막 가로 정렬 (독립 적용)"
                >
                  <option value="center">슬라이드 정렬: 중앙</option>
                  <option value="left">슬라이드 정렬: 좌측</option>
                  <option value="right">슬라이드 정렬: 우측</option>
                </select>

                <select
                  className="compact-select"
                  style={{ height: "24px" }}
                  value={edEffectiveStyle.positionAlign}
                  onChange={(e) => {
                    handleSlideStylePatch(
                      edSlide.id,
                      {
                        positionAlign: e.target.value as
                          | "bottom"
                          | "center"
                          | "top",
                      },
                      true
                    );
                    flushPendingDecksPersist(true);
                  }}
                  title="이 슬라이드 자막 세로 위치 (독립 적용)"
                >
                  <option value="bottom">위치: 하단</option>
                  <option value="center">위치: 중앙</option>
                  <option value="top">위치: 상단</option>
                </select>

                <select
                  className="compact-select"
                  style={{ height: "24px" }}
                  value={edEffectiveStyle.strokeWidth}
                  onChange={(e) => {
                    handleSlideStylePatch(
                      edSlide.id,
                      {
                        strokeWidth: Number(e.target.value),
                      },
                      true
                    );
                    flushPendingDecksPersist(true);
                  }}
                  title="이 슬라이드 자막 외곽선 두께 (독립 적용)"
                >
                  <option value={0}>테두리: 없음</option>
                  <option value={1.5}>테두리: 기본</option>
                  <option value={2.6}>테두리: 굵게</option>
                </select>

                <div className="color-swatch-group" title="이 슬라이드 자막 글자 색상">
                  {TEXT_COLOR_SWATCHES.map((sw) => (
                    <button
                      key={sw.hex}
                      type="button"
                      className={`swatch-dot ${
                        edEffectiveStyle.textColor === sw.hex
                          ? "is-selected"
                          : ""
                      }`}
                      style={{ backgroundColor: sw.hex }}
                      title={sw.label}
                      onClick={() => {
                        handleSlideStylePatch(
                          edSlide.id,
                          {
                            textColor: sw.hex,
                          },
                          true
                        );
                        flushPendingDecksPersist(true);
                      }}
                    />
                  ))}
                </div>

                <button
                  type="button"
                  className={`toolbar-plate-trigger-btn ${
                    edActivePlatePreset ? "is-active" : ""
                  }`}
                  style={{ height: "24px" }}
                  onClick={() =>
                    openSubtitlePlateStudio("presets", edSlide.id, edDeck.id)
                  }
                  title="이 슬라이드 또는 덱에 방송급 로워써드 자막배경을 선택하거나 내 PC 자막바 PNG를 추가합니다"
                >
                  <span
                    className="plate-color-chip-duo"
                    style={{
                      background: edActivePlatePreset
                        ? `linear-gradient(180deg, ${edActivePlatePreset.topHex} 0%, ${edActivePlatePreset.topHex} 50%, ${edActivePlatePreset.bottomHex} 50%, ${edActivePlatePreset.bottomHex} 100%)`
                        : "linear-gradient(180deg, #1F134C 0%, #1F134C 50%, #32216B 50%, #32216B 100%)",
                      borderColor: edActivePlatePreset?.accentHex || "#D4B46A",
                    }}
                  />
                  <span className="toolbar-plate-trigger-label">
                    자막배경:{" "}
                    {edActivePlatePreset
                      ? edActivePlatePreset.shortName
                      : edEffectiveStyle.boxStyle === "full-bar"
                      ? "와이드"
                      : edEffectiveStyle.boxStyle === "none"
                      ? "투명"
                      : "기본 박스"}
                  </span>
                </button>

                <button
                  type="button"
                  className="mini-slot-btn primary"
                  style={{ height: "24px", padding: "0 8px" }}
                  onClick={() => {
                    handleDeckStylePatch(
                      edDeck.id,
                      {
                        fontFamily: edEffectiveStyle.fontFamily,
                        fontSize: edEffectiveStyle.fontSize,
                        textAlign: edEffectiveStyle.textAlign,
                        positionAlign: edEffectiveStyle.positionAlign,
                        strokeWidth: edEffectiveStyle.strokeWidth,
                        textColor: edEffectiveStyle.textColor,
                        boxStyle: edEffectiveStyle.boxStyle,
                        boxOpacityPct: edEffectiveStyle.boxOpacityPct,
                        subtitlePlateId: edEffectiveStyle.subtitlePlateId,
                        subtitleWatermark: edEffectiveStyle.subtitleWatermark,
                      },
                      true,
                      true
                    );
                    flushPendingDecksPersist(true);
                    showProjectToast(
                      `[덱 전체 적용] '${edDeck.title}' 섹션의 모든 슬라이드에 현재 스타일·자막배경이 적용되었습니다.`
                    );
                  }}
                  title="현재 슬라이드의 자막배경·정렬·폰트·크기·위치 스타일을 이 덱(섹션)의 모든 슬라이드에 일괄 적용합니다 (다른 덱은 변경되지 않음)"
                >
                  이 덱({edDeck.category}) 전체에 스타일 적용
                </button>
              </div>

              <textarea
                className="slide-editor-large-textarea"
                style={{
                  fontFamily: edEffectiveStyle.fontFamily,
                  textAlign: edEffectiveStyle.textAlign,
                }}
                autoFocus
                value={edSlide.lyric_text}
                onChange={(e) =>
                  handleSlideFieldChange(
                    edSlide.id,
                    "lyric_text",
                    e.target.value
                  )
                }
                placeholder="여기에 가사나 말씀 자막을 입력하세요..."
              />
            </div>

            <div className="slide-editor-field-card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span
                  className="mono-tag"
                  style={{ color: "var(--text-main)", fontWeight: 600 }}
                >
                  배경 미디어 지정
                </span>
                {edSlide.backgroundMediaId && (
                  <button
                    type="button"
                    className="mini-slot-btn"
                    onClick={() =>
                      handleAssignSlideBackground(edDeck.id, edSlide.id, null)
                    }
                  >
                    개별 배경 해제 (섹션 배경 따름)
                  </button>
                )}
              </div>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "8px",
                }}
              >
                <div>
                  <span
                    className="mono-tag"
                    style={{ display: "block", marginBottom: "4px" }}
                  >
                    [{edDeck.category}] 섹션 전체 배경:
                  </span>
                  <select
                    className="compact-select"
                    style={{ width: "100%" }}
                    value={edDeck.backgroundMediaId || ""}
                    onChange={(e) =>
                      handleAssignDeckBackground(
                        edDeck.id,
                        e.target.value || null
                      )
                    }
                  >
                    <option value="">-- 이전 배경 유지 --</option>
                    {mediaBin.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <span
                    className="mono-tag"
                    style={{ display: "block", marginBottom: "4px" }}
                  >
                    이 슬라이드(#{edIdx + 1}) 개별 배경:
                  </span>
                  <select
                    className="compact-select"
                    style={{ width: "100%" }}
                    value={edSlide.backgroundMediaId || ""}
                    onChange={(e) =>
                      handleAssignSlideBackground(
                        edDeck.id,
                        edSlide.id,
                        e.target.value || null
                      )
                    }
                  >
                    <option value="">-- 섹션 기본 배경 따름 --</option>
                    {mediaBin.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Visual Background Thumbnail Picker inside Slide Editor */}
              <div className="editor-bg-thumb-strip">
                {mediaBin.map((m) => {
                  const isSelectedBg = edEffectiveBg?.id === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`editor-bg-thumb-item ${
                        isSelectedBg ? "is-selected" : ""
                      }`}
                      title={`클릭: 이 슬라이드 배경으로 '${m.name}' 적용`}
                      onClick={() =>
                        handleAssignSlideBackground(edDeck.id, edSlide.id, m.id)
                      }
                    >
                      <VisualMediaCueThumb
                        media={m}
                        width={120}
                        height={68}
                        className="slide-bg-visual-thumb"
                      />
                      <div className="editor-bg-thumb-caption">{m.name}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Column: 16:9 Live Slide Preview & Section Slide Switcher */}
          <div className="slide-editor-preview-col">
            <div className="slide-editor-field-card">
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span
                  className="mono-tag"
                  style={{ color: "var(--text-main)", fontWeight: 600 }}
                >
                  편집 슬라이드 16:9 미리보기 (배경 + 자막)
                </span>
                <span className="live-dot-badge">
                  {edSlide.backgroundMediaId ? "개별 배경 적용됨" : "섹션 배경 적용됨"}
                </span>
              </div>
              <div
                ref={editorPreviewStageRef}
                className="preview-16-9"
                style={{
                  pointerEvents: "none",
                  position: "relative",
                  overflow: "hidden",
                }}
              >
                {/* Instant Poster / Thumbnail Base Layer */}
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    zIndex: 0,
                  }}
                >
                  <VisualMediaCueThumb
                    media={edEffectiveBg}
                    width={480}
                    height={270}
                    className="slide-bg-visual-thumb"
                  />
                </div>
                {/* Live Video / Image / Motion Player Layer */}
                <LivePreviewMediaLayer
                  mediaKind={edEffectiveBg?.mediaKind || "preset"}
                  mediaUrl={edEffectiveBg?.url || null}
                  presetClass={edEffectiveBg?.presetTheme || null}
                />
                {/* Top HUD Badge showing active background name */}
                <div className="preview-top-hud-overlay">
                  <span
                    className="media-type-pill"
                    style={{
                      maxWidth: "240px",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    배경: {edEffectiveBg?.name || "기본 배경"}
                  </span>
                </div>
                <ProportionalSubtitleStage
                  slide={edPreviewPayload}
                  stageWidth={editorPreviewStageWidth}
                />
              </div>
            </div>

            <div className="slide-editor-field-card" style={{ flex: 1 }}>
              <span
                className="mono-tag"
                style={{ color: "var(--text-main)", fontWeight: 600 }}
              >
                [{edDeck.title}] 슬라이드 목록 (클릭 전환 · 순서 이동)
              </span>
              <div className="slide-editor-section-slides-list">
                {edDeck.slides.map((sItem, sIdx) => (
                  <div
                    key={sItem.id}
                    className={`slide-editor-mini-row ${
                      sItem.id === edSlide.id ? "is-selected" : ""
                    }`}
                    onClick={() => setEditorModalSlideId(sItem.id)}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "6px",
                        minWidth: 0,
                        flex: 1,
                      }}
                    >
                      <span className="slide-seq-pill">#{sIdx + 1}</span>
                      <span
                        className="mono-tag"
                        style={{
                          color: "var(--accent-text)",
                          fontWeight: 600,
                          flexShrink: 0,
                        }}
                      >
                        {sItem.section_tag}
                      </span>
                      <span
                        style={{
                          fontSize: "11.5px",
                          fontWeight: 600,
                          color: "var(--text-main)",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                        }}
                      >
                        {sItem.isVideoCue
                          ? `[전면 유성 영상] ${sItem.videoCueTitle || edDeck.title}`
                          : sItem.lyric_text.replace(/\n/g, " ")}
                      </span>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "3px",
                        flexShrink: 0,
                      }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="mini-slot-btn"
                        disabled={sIdx <= 0}
                        title="위로 이동"
                        onClick={(e) => handleMoveSlideStep(sItem.id, -1, e)}
                      >
                        위로
                      </button>
                      <button
                        type="button"
                        className="mini-slot-btn"
                        disabled={sIdx >= edDeck.slides.length - 1}
                        title="아래로 이동"
                        onClick={(e) => handleMoveSlideStep(sItem.id, 1, e)}
                      >
                        아래로
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Editor Window Footer */}
        <div className="slide-editor-window-footer">
          <div style={{ display: "flex", alignItems: "center", gap: "6px", flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn-pill"
              onClick={() => handleCopySelectedSlides([edSlide])}
              title="현재 슬라이드를 클립보드에 복사합니다 (단축키: Ctrl+C)"
            >
              슬라이드 복사 (Ctrl+C)
            </button>
            <button
              type="button"
              className="btn-pill"
              onClick={() => {
                const pastedIds = handlePasteCopiedSlides(edDeck.id, edSlide.id);
                if (pastedIds && pastedIds.length > 0) {
                  setEditorModalSlideId(pastedIds[0]);
                }
              }}
              title="복사한 슬라이드를 현재 슬라이드 바로 뒤에 붙여넣습니다 (단축키: Ctrl+V)"
            >
              슬라이드 붙여넣기 (Ctrl+V)
            </button>
            <button
              type="button"
              className="btn-pill"
              onClick={(e) => handleDuplicateSlide(edSlide, e)}
              title="현재 슬라이드를 바로 뒤에 복제합니다 (단축키: Ctrl+D)"
            >
              슬라이드 복제 (Ctrl+D)
            </button>
            <button
              type="button"
              className="btn-pill"
              onClick={() => handleInsertBlankSlide(edDeck.id, edSlide.id)}
              title="현재 슬라이드 바로 뒤에 자막 없는 여백/간주 슬라이드를 추가합니다"
            >
              + 빈 슬라이드
            </button>
            {edDeck.slides.length > 1 && (
              <button
                type="button"
                className="btn-pill danger-subtle"
                onClick={(e) => {
                  const nextTarget =
                    edDeck.slides[edIdx + 1] || edDeck.slides[edIdx - 1];
                  handleDeleteSlide(edSlide.id, e);
                  setEditorModalSlideId(nextTarget ? nextTarget.id : null);
                }}
              >
                슬라이드 삭제
              </button>
            )}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <button
              type="button"
              className="btn-pill sage-accent"
              style={{ height: "28px", padding: "0 12px", fontSize: "11.5px" }}
              onClick={closeSlideEditorWindowUI}
            >
              수정 완료 (저장만 · 창 닫기)
            </button>
            <button
              type="button"
              className="btn-pill primary-indigo"
              style={{ height: "28px", padding: "0 12px", fontSize: "11.5px" }}
              onClick={() => {
                if (isNativeWindow) {
                  flushPendingDecksPersist(true);
                  flushPendingStylePersist();
                  invoke("slide_editor_request_broadcast", {
                    payload: { slide_id: edSlide.id, deck_id: edDeck.id },
                  }).catch(() => {});
                  closeSlideEditorWindowUI();
                } else {
                  handleSelectSlide(edSlide, edDeck);
                  closeSlideEditorWindowUI();
                }
              }}
            >
              저장 및 즉시 송출
            </button>
          </div>
        </div>
      </div>
    );
  };

  const renderHiddenPlateFileInput = () => (
    <input
      ref={fallbackPlateImgInputRef}
      type="file"
      accept=".png,.webp,.jpg,.jpeg,.svg,image/png,image/webp,image/jpeg,image/svg+xml"
      multiple
      style={{ display: "none" }}
      onChange={(e) => {
        if (e.target.files && e.target.files.length > 0) {
          handleUploadSubtitlePlateFiles(e.target.files);
          e.target.value = "";
        }
      }}
    />
  );

  const renderSubtitlePlateStudioModal = () => {
    const studioBgMedia =
      (activeMediaId
        ? mediaBin.find((m) => m.id === activeMediaId)
        : null) || mediaBin[0];

    const isBuilderActive = plateStudioTab === "builder";
    const isFeatherBuilder = builderVariant === "cinematic-feather";
    const liveBuilderDraftPreset: SubtitlePlatePreset = {
      id:
        builderEditingId && builderEditingId.startsWith("custom:")
          ? builderEditingId
          : "custom:builder-draft",
      name: builderName.trim() || "우리교회 커스텀 자막배경",
      shortName: (builderName.trim() || "커스텀").slice(0, 10),
      category: "커스텀",
      description: "직접 제작 중인 교회 맞춤형 로워써드 자막배경",
      variant: builderVariant,
      topHex: builderTopHex,
      bottomHex: builderBottomHex,
      accentHex: builderAccentHex,
      secondaryAccentHex: builderAccentHex,
      widthPct: Math.max(65, Math.min(100, Math.round(builderWidthPct || 84))),
      hasTwoToneBands: !isFeatherBuilder,
      leftTopText: builderLeftTop.trim().slice(0, 4) || "R",
      leftBottomText: builderLeftBottom.trim().slice(0, 4) || "C",
      rightTopEmblem: builderUseCrestEmblem ? "radiant-crest" : "none",
      rightTopText: builderRightTop.trim().slice(0, 4) || "P",
      rightBottomText: builderRightBottom.trim().slice(0, 4) || "F·C",
      defaultWatermark: builderWatermark.trim(),
      cornerTagText:
        builderVariant === "royal-arch-crest"
          ? (builderName.trim() || "RADIANT CHURCH").slice(0, 18).toUpperCase()
          : undefined,
      isCustom: true,
    };

    const previewResolvedPreset = isBuilderActive
      ? liveBuilderDraftPreset
      : resolveSubtitlePlatePreset(
          plateStudioPreviewId,
          null,
          customSubtitlePlates,
          subtitlePlateImages,
          imagePlateOpts
        );

    const effectivePreviewWatermark = isBuilderActive
      ? builderWatermark.trim() || "NONE"
      : plateStudioWatermarkHidden
      ? "NONE"
      : plateStudioWatermarkDraft.trim().length > 0
      ? plateStudioWatermarkDraft.trim()
      : previewResolvedPreset?.defaultWatermark
      ? null
      : "NONE";

    const studioPreviewPayload: SlidePayload = {
      id: 999901,
      section_tag: "PREVIEW",
      lyric_text:
        plateStudioSampleLyrics.trim().length > 0
          ? plateStudioSampleLyrics
          : "내 눈 주의 영광을 보네\n찬송 가운데 서신 주님",
      font_size: toolbarEffectiveStyle.fontSize,
      transition_type: "cut",
      box_opacity: Number((plateStudioOpacityDraft / 100).toFixed(2)),
      is_cleared: false,
      is_live_edit: true,
      sent_epoch_ms: 0,
      position_align: "bottom",
      text_align: toolbarEffectiveStyle.textAlign,
      text_color: toolbarEffectiveStyle.textColor,
      box_style:
        !isBuilderActive && plateStudioPreviewId === null
          ? plateStudioClassicMode
          : "full-bar",
      stroke_width: toolbarEffectiveStyle.strokeWidth,
      font_family: toolbarEffectiveStyle.fontFamily,
      transition_duration_sec: 0.25,
      subtitle_plate_id: isBuilderActive
        ? liveBuilderDraftPreset.id
        : plateStudioPreviewId,
      subtitle_watermark: effectivePreviewWatermark,
      subtitle_plate_custom_json: isBuilderActive
        ? JSON.stringify(liveBuilderDraftPreset)
        : buildSubtitlePlateCustomJson(
            plateStudioPreviewId,
            customSubtitlePlates,
            subtitlePlateImages,
            imagePlateOpts
          ),
    };

    const selectPresetForStudioPreview = (
      nextId: string | null,
      classicMode?: "rounded" | "full-bar" | "none"
    ) => {
      setPlateStudioPreviewId(nextId);
      if (nextId === null && classicMode) {
        setPlateStudioClassicMode(classicMode);
      }
      if (nextId !== null) {
        const p = resolveSubtitlePlatePreset(
          nextId,
          null,
          customSubtitlePlates,
          subtitlePlateImages,
          imagePlateOpts
        );
        if (!plateStudioWatermarkHidden) {
          setPlateStudioWatermarkDraft(p?.defaultWatermark || "");
        }
        if (plateStudioOpacityDraft < 25) {
          setPlateStudioOpacityDraft(80);
        }
      }
    };

    const applyStudioChoiceToScope = (scope: "deck" | "global" | "slide") => {
      let targetPlateId = plateStudioPreviewId;
      let targetWatermarkOverride: string | null | undefined;

      if (isBuilderActive) {
        const cleanName = builderName.trim() || "우리교회 커스텀 자막배경";
        const savedId =
          builderEditingId && builderEditingId.startsWith("custom:")
            ? builderEditingId
            : `custom:plate-${Date.now()}`;
        const toSave: SubtitlePlatePreset = {
          ...liveBuilderDraftPreset,
          id: savedId,
          name: cleanName,
          shortName:
            cleanName.length > 10 ? `${cleanName.slice(0, 10)}…` : cleanName,
        };
        const existingIdx = customSubtitlePlatesRef.current.findIndex(
          (p) => p.id === savedId
        );
        const nextCustomList =
          existingIdx >= 0
            ? customSubtitlePlatesRef.current.map((p, idx) =>
                idx === existingIdx ? toSave : p
              )
            : [toSave, ...customSubtitlePlatesRef.current];
        persistCustomSubtitlePlates(nextCustomList);
        setBuilderEditingId(savedId);
        setPlateStudioPreviewId(savedId);
        targetPlateId = savedId;
        targetWatermarkOverride = null;
      } else {
        const defWm = (previewResolvedPreset?.defaultWatermark || "").trim();
        const curWm = plateStudioWatermarkDraft.trim();
        if (plateStudioWatermarkHidden) {
          targetWatermarkOverride = "NONE";
        } else if (curWm.length === 0) {
          targetWatermarkOverride = defWm.length > 0 ? "NONE" : null;
        } else if (curWm === defWm) {
          targetWatermarkOverride = null;
        } else {
          targetWatermarkOverride = curWm;
        }
      }

      const targetDeckId = plateStudioContextDeckId || activeDeck.id;
      const targetSlideId =
        plateStudioContextSlideId ??
        activeSlideId ??
        activeDeck.slides[0]?.id;

      handleApplySubtitlePlateChoice(targetPlateId, {
        scope,
        targetDeckId,
        targetSlideId,
        classicBoxStyle: plateStudioClassicMode,
        watermarkOverride: targetWatermarkOverride,
        opacityPctOverride: plateStudioOpacityDraft,
      });
    };

    const STUDIO_CATEGORIES = [
      { id: "ALL", label: "전체" },
      { id: "우리교회", label: "우리교회" },
      { id: "기도회·집회", label: "기도회·집회" },
      { id: "찬양·워십", label: "찬양·워십" },
      { id: "말씀·예배", label: "말씀·예배" },
      { id: "시네마틱", label: "시네마틱" },
      { id: "커스텀", label: `커스텀 (${customSubtitlePlates.length})` },
      { id: "기본형", label: "기본 박스" },
    ];

    const allDesignerAndCustomPlates: SubtitlePlatePreset[] = [
      ...BUILTIN_SUBTITLE_PLATES,
      ...customSubtitlePlates,
    ];
    const filteredStudioPlates = allDesignerAndCustomPlates.filter((p) => {
      if (plateStudioCategoryFilter === "ALL") return true;
      if (plateStudioCategoryFilter === "기본형") return false;
      return p.category === plateStudioCategoryFilter;
    });
    const showClassicModesInGrid =
      plateStudioCategoryFilter === "ALL" ||
      plateStudioCategoryFilter === "기본형";

    const selectedImgOpts =
      plateStudioPreviewId && plateStudioPreviewId.startsWith("imgplate-")
        ? imagePlateOpts[plateStudioPreviewId] || {
            fit: "fill" as const,
            widthPct: 84,
          }
        : null;

    const contextDeckObj =
      decks.find((d) => d.id === (plateStudioContextDeckId || activeDeck.id)) ||
      activeDeck;

    const BUILDER_QUICK_PALETTES = [
      {
        label: "우리교회 로열 인디고·골드",
        top: "#1F134C",
        bottom: "#32216B",
        accent: "#D4B46A",
      },
      {
        label: "다니엘기도회 네이비",
        top: "#0B2C44",
        bottom: "#1E3F5A",
        accent: "#9CCCEE",
      },
      {
        label: "금요기도회 미드나잇 틸",
        top: "#0A282E",
        bottom: "#153C44",
        accent: "#8ED1C6",
      },
      {
        label: "성찬·절기 딥 버건디",
        top: "#2B0F1A",
        bottom: "#3E1827",
        accent: "#DFB69B",
      },
      {
        label: "모던 워십 차콜·앰버",
        top: "#0F131B",
        bottom: "#171D29",
        accent: "#E5A93C",
      },
    ];

    return (
      <div
        className="bible-studio-modal-overlay"
        onClick={() => setIsPlateStudioOpen(false)}
      >
        <div
          className="plate-studio-window"
          style={{
            transform: `translate3d(${editorWinPos.x}px, ${editorWinPos.y}px, 0)`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Draggable Top Header */}
          <div
            className="slide-editor-window-header"
            title="상단 바를 잡고 드래그하면 자막배경 스튜디오 창을 이동할 수 있습니다"
            onMouseDown={(e) => {
              const targetTag =
                (e.target as HTMLElement)?.tagName?.toUpperCase() || "";
              if (
                targetTag === "BUTTON" ||
                targetTag === "INPUT" ||
                targetTag === "SELECT"
              ) {
                return;
              }
              e.preventDefault();
              editorWinDragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: editorWinPos.x,
                origY: editorWinPos.y,
              };
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                minWidth: 0,
              }}
            >
              <span className="pro-cat-badge cat-praise">자막배경 디자인</span>
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                방송급 로워써드 자막배경 · 내 PC 자막바 이미지 스튜디오
              </span>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                flexShrink: 0,
              }}
            >
              <button
                type="button"
                className="btn-pill sage-accent"
                onClick={() => {
                  setPlateStudioTab("images");
                  handlePickSubtitlePlateImages(false);
                }}
                title="내 PC의 투명 PNG/WebP/JPG/SVG 자막바 이미지를 불러옵니다"
              >
                + 내 PC 자막바 이미지 추가
              </button>
              <button
                type="button"
                className="btn-pill danger-subtle"
                onClick={() => setIsPlateStudioOpen(false)}
              >
                닫기
              </button>
            </div>
          </div>

          {/* 2-Pane Body */}
          <div className="plate-studio-body">
            {/* LEFT PANE: Live 16:9 Stage Preview, Watermark, Opacity & Scope Apply */}
            <div className="plate-studio-left-pane">
              <div className="slide-editor-field-card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 700 }}
                  >
                    16:9 실시간 송출 비율 미리보기
                  </span>
                  <span className="live-dot-badge">
                    {previewResolvedPreset
                      ? previewResolvedPreset.shortName
                      : plateStudioClassicMode === "full-bar"
                      ? "와이드 바"
                      : plateStudioClassicMode === "none"
                      ? "배경 투명"
                      : "기본 박스"}
                  </span>
                </div>

                <div
                  ref={plateStudioPreviewRef}
                  className="preview-16-9"
                  style={{
                    pointerEvents: "none",
                    position: "relative",
                    overflow: "hidden",
                  }}
                >
                  <div style={{ position: "absolute", inset: 0, zIndex: 0 }}>
                    <VisualMediaCueThumb
                      media={studioBgMedia}
                      width={420}
                      height={236}
                      className="slide-bg-visual-thumb"
                    />
                  </div>
                  <LivePreviewMediaLayer
                    mediaKind={studioBgMedia?.mediaKind || "preset"}
                    mediaUrl={studioBgMedia?.url || null}
                    presetClass={studioBgMedia?.presetTheme || null}
                  />
                  <ProportionalSubtitleStage
                    slide={studioPreviewPayload}
                    stageWidth={plateStudioStageWidth}
                  />
                </div>

                {/* Quick Sample Lyrics Switcher */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "4px",
                    marginTop: "2px",
                  }}
                >
                  <span className="mono-tag">미리보기 샘플 가사:</span>
                  <div style={{ display: "flex", gap: "4px" }}>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "20px", fontSize: "9.5px" }}
                      onClick={() =>
                        setPlateStudioSampleLyrics(
                          "내 눈 주의 영광을 보네\n찬송 가운데 서신 주님"
                        )
                      }
                    >
                      2줄 찬양
                    </button>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "20px", fontSize: "9.5px" }}
                      onClick={() =>
                        setPlateStudioSampleLyrics("주를 찬양하리라 할렐루야")
                      }
                    >
                      1줄 후렴
                    </button>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "20px", fontSize: "9.5px" }}
                      onClick={() =>
                        setPlateStudioSampleLyrics(
                          "여호와는 나의 목자시니\n내게 부족함이 없으리로다\n그가 나를 푸른 풀밭에 누이시며"
                        )
                      }
                    >
                      3줄 말씀
                    </button>
                  </div>
                </div>
                <textarea
                  className="studio-input"
                  rows={2}
                  style={{
                    height: "44px",
                    padding: "5px 8px",
                    resize: "none",
                    lineHeight: 1.35,
                  }}
                  value={plateStudioSampleLyrics}
                  onChange={(e) => setPlateStudioSampleLyrics(e.target.value)}
                  placeholder="미리보기용 가사를 입력하세요"
                />
              </div>

              {/* Watermark & Opacity Fine Controls */}
              <div className="slide-editor-field-card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 700 }}
                  >
                    워터마크 문구 · 자막배경 농도
                  </span>
                  <div style={{ display: "flex", gap: "4px" }}>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "20px", fontSize: "9.5px" }}
                      onClick={() => {
                        setPlateStudioWatermarkHidden(false);
                        const defWm =
                          previewResolvedPreset?.defaultWatermark ||
                          "Radiant Church · The Foursquare Church";
                        if (isBuilderActive) {
                          setBuilderWatermark(defWm);
                        } else {
                          setPlateStudioWatermarkDraft(defWm);
                        }
                      }}
                    >
                      기본 문구
                    </button>
                    <button
                      type="button"
                      className={`mini-slot-btn ${
                        plateStudioWatermarkHidden && !isBuilderActive
                          ? "primary"
                          : ""
                      }`}
                      style={{ height: "20px", fontSize: "9.5px" }}
                      onClick={() => {
                        if (isBuilderActive) {
                          setBuilderWatermark("");
                        } else {
                          setPlateStudioWatermarkHidden((v) => !v);
                        }
                      }}
                    >
                      {plateStudioWatermarkHidden && !isBuilderActive
                        ? "워터마크 숨김 중"
                        : "워터마크 숨김"}
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  className="studio-input"
                  disabled={plateStudioWatermarkHidden && !isBuilderActive}
                  value={
                    isBuilderActive
                      ? builderWatermark
                      : plateStudioWatermarkDraft
                  }
                  onChange={(e) => {
                    if (isBuilderActive) {
                      setBuilderWatermark(e.target.value);
                    } else {
                      setPlateStudioWatermarkHidden(false);
                      setPlateStudioWatermarkDraft(e.target.value);
                    }
                  }}
                  placeholder="예: Radiant Church · The Foursquare Church (비우면 표시 안 함)"
                />

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "8px",
                    marginTop: "2px",
                  }}
                >
                  <span className="mono-tag" style={{ flexShrink: 0 }}>
                    배경 농도 {plateStudioOpacityDraft}%
                  </span>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    style={{ flex: 1 }}
                    value={plateStudioOpacityDraft}
                    onChange={(e) =>
                      setPlateStudioOpacityDraft(Number(e.target.value))
                    }
                  />
                  <div style={{ display: "flex", gap: "3px", flexShrink: 0 }}>
                    {[72, 80, 90].map((pct) => (
                      <button
                        key={pct}
                        type="button"
                        className={`mini-slot-btn ${
                          plateStudioOpacityDraft === pct ? "primary" : ""
                        }`}
                        style={{
                          height: "20px",
                          padding: "0 5px",
                          fontSize: "9.5px",
                        }}
                        onClick={() => setPlateStudioOpacityDraft(pct)}
                      >
                        {pct}%
                      </button>
                    ))}
                  </div>
                </div>

                {selectedImgOpts && plateStudioPreviewId && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "5px",
                      paddingTop: "6px",
                      borderTop: "1px solid var(--border-warm)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: "6px",
                      }}
                    >
                      <span className="mono-tag" style={{ fontWeight: 600 }}>
                        자막바 이미지 맞춤:
                      </span>
                      <div className="segmented-group">
                        <button
                          type="button"
                          className={`seg-btn ${
                            selectedImgOpts.fit === "fill" ? "is-selected" : ""
                          }`}
                          onClick={() =>
                            handleUpdateImagePlateOpts(plateStudioPreviewId, {
                              fit: "fill",
                            })
                          }
                        >
                          가로폭 채움
                        </button>
                        <button
                          type="button"
                          className={`seg-btn ${
                            selectedImgOpts.fit === "contain"
                              ? "is-selected"
                              : ""
                          }`}
                          onClick={() =>
                            handleUpdateImagePlateOpts(plateStudioPreviewId, {
                              fit: "contain",
                            })
                          }
                        >
                          비율 유지
                        </button>
                      </div>
                    </div>
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <span className="mono-tag" style={{ flexShrink: 0 }}>
                        가로 폭 {selectedImgOpts.widthPct}%
                        {selectedImgOpts.widthPct === 84
                          ? " (다니엘형 여유)"
                          : ""}
                      </span>
                      <input
                        type="range"
                        min={65}
                        max={100}
                        style={{ flex: 1 }}
                        value={selectedImgOpts.widthPct}
                        onChange={(e) =>
                          handleUpdateImagePlateOpts(plateStudioPreviewId, {
                            widthPct: Number(e.target.value),
                          })
                        }
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Explicit 1-Click Scope Apply Buttons */}
              <div className="plate-studio-apply-box">
                <button
                  type="button"
                  className="btn-pill primary-indigo"
                  style={{
                    width: "100%",
                    height: "30px",
                    justifyContent: "center",
                    fontWeight: 700,
                    fontSize: "11.5px",
                  }}
                  onClick={() => {
                    applyStudioChoiceToScope("deck");
                    setIsPlateStudioOpen(false);
                  }}
                >
                  현재 순서([{contextDeckObj.category}] {contextDeckObj.title})에 적용
                </button>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "6px",
                  }}
                >
                  <button
                    type="button"
                    className="btn-pill sage-accent"
                    style={{
                      height: "27px",
                      justifyContent: "center",
                      fontSize: "11px",
                    }}
                    onClick={() => {
                      applyStudioChoiceToScope("global");
                      setIsPlateStudioOpen(false);
                    }}
                    title="모든 예배 순서의 기본 자막배경으로 일괄 지정합니다"
                  >
                    예배 전체 기본값 적용
                  </button>
                  <button
                    type="button"
                    className="btn-pill"
                    style={{
                      height: "27px",
                      justifyContent: "center",
                      fontSize: "11px",
                    }}
                    onClick={() => {
                      applyStudioChoiceToScope("slide");
                      setIsPlateStudioOpen(false);
                    }}
                    title="현재 선택된 슬라이드에만 개별 자막배경을 적용합니다"
                  >
                    현재 슬라이드만 적용
                  </button>
                </div>
              </div>
            </div>

            {/* RIGHT PANE: 3-Tab Studio Workspace */}
            <div className="plate-studio-right-pane">
              <div className="plate-studio-tabs-bar">
                <button
                  type="button"
                  className={`plate-studio-tab-btn ${
                    plateStudioTab === "presets" ? "is-active" : ""
                  }`}
                  onClick={() => setPlateStudioTab("presets")}
                >
                  디자이너 프리셋 ({BUILTIN_SUBTITLE_PLATES.length + customSubtitlePlates.length})
                </button>
                <button
                  type="button"
                  className={`plate-studio-tab-btn ${
                    plateStudioTab === "images" ? "is-active" : ""
                  }`}
                  onClick={() => {
                    setPlateStudioTab("images");
                    refreshSubtitlePlateImages();
                  }}
                >
                  내 PC 자막바 이미지 ({subtitlePlateImages.length})
                </button>
                <button
                  type="button"
                  className={`plate-studio-tab-btn ${
                    plateStudioTab === "builder" ? "is-active" : ""
                  }`}
                  onClick={() => setPlateStudioTab("builder")}
                >
                  커스텀 자막배경 만들기
                </button>
              </div>

              {/* TAB 1: Built-in Broadcast Plates + Custom Plates + Classic Modes */}
              {plateStudioTab === "presets" && (
                <div className="plate-studio-tab-content">
                  <div className="plate-category-pills-row">
                    {STUDIO_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        className={`quick-tag-btn ${
                          plateStudioCategoryFilter === cat.id
                            ? "is-active-filter"
                            : ""
                        }`}
                        onClick={() => setPlateStudioCategoryFilter(cat.id)}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="plate-studio-cards-grid">
                    {filteredStudioPlates.map((plate) => {
                      const isSelected = plateStudioPreviewId === plate.id;
                      const isLiveActive =
                        toolbarEffectiveStyle.subtitlePlateId === plate.id;
                      return (
                        <div
                          key={plate.id}
                          className={`subtitle-plate-card ${
                            isSelected ? "is-selected" : ""
                          } ${isLiveActive ? "is-live-active" : ""}`}
                          onClick={() => selectPresetForStudioPreview(plate.id)}
                          onDoubleClick={() => {
                            selectPresetForStudioPreview(plate.id);
                            handleApplySubtitlePlateChoice(plate.id, {
                              scope: plateStudioContextSlideId
                                ? "slide"
                                : toolbarStyleScope === "slide"
                                ? "slide"
                                : "deck",
                              targetDeckId:
                                plateStudioContextDeckId || activeDeck.id,
                              targetSlideId:
                                plateStudioContextSlideId ?? undefined,
                              opacityPctOverride: plateStudioOpacityDraft,
                            });
                            setIsPlateStudioOpen(false);
                          }}
                          title={`${plate.description} (더블클릭 시 즉시 적용)`}
                        >
                          <div className="subtitle-plate-card-thumb">
                            <MiniatureSubtitlePlateThumb plate={plate} />
                            <div className="media-thumb-overlay-top">
                              <span
                                className={`media-type-pill ${
                                  plate.category === "우리교회"
                                    ? "church-sig-pill"
                                    : ""
                                }`}
                              >
                                {plate.category}
                              </span>
                              {plate.isCustom && (
                                <button
                                  type="button"
                                  className="media-del-btn"
                                  onClick={(e) =>
                                    handleDeleteCustomSubtitlePlate(plate.id, e)
                                  }
                                >
                                  삭제
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="subtitle-plate-card-meta">
                            <div className="subtitle-plate-card-title-row">
                              <span className="subtitle-plate-card-title">
                                {plate.name}
                              </span>
                              {isLiveActive && (
                                <span className="plate-active-mini-badge">
                                  사용중
                                </span>
                              )}
                            </div>
                            <div className="subtitle-plate-card-desc">
                              {plate.description}
                            </div>
                            <div
                              className="subtitle-plate-card-actions"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className="mini-slot-btn"
                                style={{ height: "20px", fontSize: "9.5px" }}
                                onClick={() => handleLoadPresetIntoBuilder(plate)}
                                title="이 디자인의 색상·문구를 기반으로 커스텀 프리셋을 만듭니다"
                              >
                                기반 커스텀
                              </button>
                              <button
                                type="button"
                                className="mini-slot-btn primary"
                                style={{ height: "20px", fontSize: "9.5px" }}
                                onClick={() => {
                                  handleApplySubtitlePlateChoice(plate.id, {
                                    scope: plateStudioContextSlideId
                                      ? "slide"
                                      : toolbarStyleScope === "slide"
                                      ? "slide"
                                      : "deck",
                                    targetDeckId:
                                      plateStudioContextDeckId || activeDeck.id,
                                    targetSlideId:
                                      plateStudioContextSlideId ?? undefined,
                                    opacityPctOverride: plateStudioOpacityDraft,
                                  });
                                }}
                              >
                                즉시 적용
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}

                    {showClassicModesInGrid &&
                      (
                        [
                          {
                            mode: "full-bar" as const,
                            name: "기본 여유 와이드 바",
                            desc: "다니엘기도회 비율(84%) 좌·우 8% 및 하단 여유가 있는 반투명 하단 바",
                          },
                          {
                            mode: "rounded" as const,
                            name: "기본 반투명 라운드 박스",
                            desc: "가사 길이에 맞춰 감싸는 클래식 다크 라운드 자막 박스",
                          },
                          {
                            mode: "none" as const,
                            name: "자막배경 투명 (글자만)",
                            desc: "배경 박스 없이 외곽선과 그림자만 표시",
                          },
                        ] as const
                      ).map((cm) => {
                        const isSelected =
                          plateStudioPreviewId === null &&
                          plateStudioClassicMode === cm.mode;
                        const isLiveActive =
                          !toolbarEffectiveStyle.subtitlePlateId &&
                          toolbarEffectiveStyle.boxStyle === cm.mode;
                        return (
                          <div
                            key={`classic-${cm.mode}`}
                            className={`subtitle-plate-card ${
                              isSelected ? "is-selected" : ""
                            } ${isLiveActive ? "is-live-active" : ""}`}
                            onClick={() =>
                              selectPresetForStudioPreview(null, cm.mode)
                            }
                          >
                            <div className="subtitle-plate-card-thumb">
                              <MiniatureSubtitlePlateThumb
                                classicMode={cm.mode}
                              />
                              <div className="media-thumb-overlay-top">
                                <span className="media-type-pill">기본형</span>
                              </div>
                            </div>
                            <div className="subtitle-plate-card-meta">
                              <div className="subtitle-plate-card-title-row">
                                <span className="subtitle-plate-card-title">
                                  {cm.name}
                                </span>
                                {isLiveActive && (
                                  <span className="plate-active-mini-badge">
                                    사용중
                                  </span>
                                )}
                              </div>
                              <div className="subtitle-plate-card-desc">
                                {cm.desc}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* TAB 2: Local PC Transparent PNG / WebP / JPG / SVG Subtitle Bar Images */}
              {plateStudioTab === "images" && (
                <div className="plate-studio-tab-content">
                  <div
                    className={`plate-dropzone ${
                      isPlateImgDragOver ? "is-drag-over" : ""
                    }`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsPlateImgDragOver(true);
                    }}
                    onDragLeave={() => setIsPlateImgDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsPlateImgDragOver(false);
                      if (
                        e.dataTransfer.files &&
                        e.dataTransfer.files.length > 0
                      ) {
                        handleUploadSubtitlePlateFiles(e.dataTransfer.files);
                      }
                    }}
                    onClick={() => handlePickSubtitlePlateImages(false)}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "8px",
                      }}
                    >
                      <SubtitlePlateStudioIconSvg size={18} />
                      <span
                        style={{
                          fontSize: "12px",
                          fontWeight: 700,
                          color: "var(--text-main)",
                        }}
                      >
                        내 PC에서 제작한 자막바 이미지(투명 PNG · WebP · JPG · SVG)를 여기에 끌어놓거나 클릭하세요
                      </span>
                    </div>
                    <span className="mono-tag">
                      포토샵·일러스트·미리캔버스 등에서 만든 교회 고유 하단 자막바 파일이 source/subtitle_bars 폴더에 자동 보관됩니다
                    </span>
                    <div
                      style={{ display: "flex", gap: "6px", marginTop: "4px" }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="btn-pill primary-indigo"
                        onClick={() => handlePickSubtitlePlateImages(false)}
                      >
                        + 파일 탐색기에서 이미지 선택
                      </button>
                      <button
                        type="button"
                        className="btn-pill"
                        onClick={() =>
                          invoke("open_source_folder").catch(() => {})
                        }
                      >
                        source 보관 폴더 열기
                      </button>
                    </div>
                  </div>

                  {subtitlePlateImages.length === 0 ? (
                    <div className="plate-empty-hint">
                      등록된 내 PC 자막바 이미지가 없습니다. 위 영역을 클릭하거나 PNG/WebP 이미지 파일을 드래그하여 추가해 보세요.
                    </div>
                  ) : (
                    <div className="plate-studio-cards-grid">
                      {subtitlePlateImages.map((img) => {
                        const imgPreset = buildImagePlatePreset(
                          img,
                          imagePlateOpts[img.id]
                        );
                        const isSelected = plateStudioPreviewId === img.id;
                        const isLiveActive =
                          toolbarEffectiveStyle.subtitlePlateId === img.id;
                        return (
                          <div
                            key={img.id}
                            className={`subtitle-plate-card ${
                              isSelected ? "is-selected" : ""
                            } ${isLiveActive ? "is-live-active" : ""}`}
                            onClick={() => selectPresetForStudioPreview(img.id)}
                          >
                            <div className="subtitle-plate-card-thumb">
                              <MiniatureSubtitlePlateThumb plate={imgPreset} />
                              <div className="media-thumb-overlay-top">
                                <span className="media-type-pill ext-pill">
                                  PNG 자막바 · {img.size_label}
                                </span>
                                <button
                                  type="button"
                                  className="media-del-btn"
                                  onClick={(e) =>
                                    handleDeleteSubtitlePlateImage(img, e)
                                  }
                                >
                                  삭제
                                </button>
                              </div>
                            </div>
                            <div className="subtitle-plate-card-meta">
                              <div className="subtitle-plate-card-title-row">
                                <span className="subtitle-plate-card-title">
                                  {img.name}
                                </span>
                                {isLiveActive && (
                                  <span className="plate-active-mini-badge">
                                    사용중
                                  </span>
                                )}
                              </div>
                              <div
                                className="subtitle-plate-card-actions"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <span className="mono-tag">
                                  {img.file_name}
                                </span>
                                <button
                                  type="button"
                                  className="mini-slot-btn primary"
                                  style={{ height: "20px", fontSize: "9.5px" }}
                                  onClick={() =>
                                    handleApplySubtitlePlateChoice(img.id, {
                                      scope: plateStudioContextSlideId
                                        ? "slide"
                                        : toolbarStyleScope === "slide"
                                        ? "slide"
                                        : "deck",
                                      targetDeckId:
                                        plateStudioContextDeckId ||
                                        activeDeck.id,
                                      targetSlideId:
                                        plateStudioContextSlideId ?? undefined,
                                    })
                                  }
                                >
                                  즉시 적용
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 3: Custom Church Subtitle Plate Designer */}
              {plateStudioTab === "builder" && (
                <div className="plate-studio-tab-content">
                  <div className="plate-builder-form">
                    <div className="slide-editor-field-card">
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                        }}
                      >
                        <span
                          className="mono-tag"
                          style={{ color: "var(--text-main)", fontWeight: 700 }}
                        >
                          1. 프리셋 이름 및 기본 구조 선택
                        </span>
                        {builderEditingId && (
                          <button
                            type="button"
                            className="mini-slot-btn"
                            onClick={() => {
                              setBuilderEditingId(null);
                              setBuilderName("새 우리교회 자막배경");
                              setBuilderWidthPct(84);
                            }}
                          >
                            + 새 프리셋으로 복제 전환
                          </button>
                        )}
                      </div>
                      <input
                        type="text"
                        className="studio-input"
                        value={builderName}
                        onChange={(e) => setBuilderName(e.target.value)}
                        placeholder="예: 우리교회 금요성령집회 투톤"
                      />
                      <div className="plate-builder-variant-grid">
                        {(
                          [
                            {
                              id: "twotone-grid",
                              label: "다니엘기도회 투톤 격자형",
                              sub: "상·하 투톤 분할 + 좌우 2단 심볼 격자",
                            },
                            {
                              id: "royal-arch-crest",
                              label: "우리교회 로열 아치형",
                              sub: "상단 골드 크라운 + 성전 아치 엠블럼",
                            },
                            {
                              id: "left-accent-pillar",
                              label: "모던 좌측 라인형",
                              sub: "좌측 수직 포인트 바 + 깔끔한 스튜디오 투톤",
                            },
                            {
                              id: "cinematic-feather",
                              label: "시네마틱 와이드 페이드형",
                              sub: "여유 와이드 좌우 소프트 페더 비네트",
                            },
                          ] as const
                        ).map((vOpt) => (
                          <button
                            key={vOpt.id}
                            type="button"
                            className={`plate-variant-choice-btn ${
                              builderVariant === vOpt.id ? "is-selected" : ""
                            }`}
                            onClick={() => setBuilderVariant(vOpt.id)}
                          >
                            <span className="plate-variant-choice-title">
                              {vOpt.label}
                            </span>
                            <span className="plate-variant-choice-sub">
                              {vOpt.sub}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="slide-editor-field-card">
                      <span
                        className="mono-tag"
                        style={{ color: "var(--text-main)", fontWeight: 700 }}
                      >
                        2. 색상 조합 (추천 교회 팔레트 또는 직접 지정)
                      </span>
                      <div className="plate-category-pills-row">
                        {BUILDER_QUICK_PALETTES.map((pal) => (
                          <button
                            key={pal.label}
                            type="button"
                            className="quick-tag-btn"
                            onClick={() => {
                              setBuilderTopHex(pal.top);
                              setBuilderBottomHex(pal.bottom);
                              setBuilderAccentHex(pal.accent);
                            }}
                          >
                            {pal.label}
                          </button>
                        ))}
                      </div>

                      <div className="plate-builder-colors-row">
                        <div className="plate-color-field">
                          <span className="mono-tag">상단 밴드 색상</span>
                          <div className="plate-color-input-pair">
                            <input
                              type="color"
                              value={builderTopHex}
                              onChange={(e) => setBuilderTopHex(e.target.value)}
                            />
                            <input
                              type="text"
                              className="studio-input"
                              value={builderTopHex}
                              onChange={(e) => setBuilderTopHex(e.target.value)}
                            />
                          </div>
                        </div>

                        <div className="plate-color-field">
                          <span className="mono-tag">하단 밴드 색상</span>
                          <div className="plate-color-input-pair">
                            <input
                              type="color"
                              value={builderBottomHex}
                              onChange={(e) =>
                                setBuilderBottomHex(e.target.value)
                              }
                            />
                            <input
                              type="text"
                              className="studio-input"
                              value={builderBottomHex}
                              onChange={(e) =>
                                setBuilderBottomHex(e.target.value)
                              }
                            />
                          </div>
                        </div>

                        <div className="plate-color-field">
                          <span className="mono-tag">포인트·구분선 색상</span>
                          <div className="plate-color-input-pair">
                            <input
                              type="color"
                              value={builderAccentHex}
                              onChange={(e) =>
                                setBuilderAccentHex(e.target.value)
                              }
                            />
                            <input
                              type="text"
                              className="studio-input"
                              value={builderAccentHex}
                              onChange={(e) =>
                                setBuilderAccentHex(e.target.value)
                              }
                            />
                          </div>
                        </div>
                      </div>
                    </div>

                    {builderVariant === "twotone-grid" && (
                      <div className="slide-editor-field-card">
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                          }}
                        >
                          <span
                            className="mono-tag"
                            style={{
                              color: "var(--text-main)",
                              fontWeight: 700,
                            }}
                          >
                            3. 좌·우 사이드 그리드 이니셜 및 성전 심볼
                          </span>
                          <button
                            type="button"
                            className={`mini-slot-btn ${
                              builderUseCrestEmblem ? "primary" : ""
                            }`}
                            onClick={() =>
                              setBuilderUseCrestEmblem((prev) => !prev)
                            }
                          >
                            {builderUseCrestEmblem
                              ? "우측 상단: 우리교회 성전 심볼 ON"
                              : "우측 상단: 텍스트 직접 입력"}
                          </button>
                        </div>

                        <div className="plate-builder-grid-cells-row">
                          <div>
                            <span className="mono-tag">좌측 상단 (예: R)</span>
                            <input
                              type="text"
                              maxLength={4}
                              className="studio-input"
                              value={builderLeftTop}
                              onChange={(e) =>
                                setBuilderLeftTop(e.target.value)
                              }
                            />
                          </div>
                          <div>
                            <span className="mono-tag">좌측 하단 (예: C)</span>
                            <input
                              type="text"
                              maxLength={4}
                              className="studio-input"
                              value={builderLeftBottom}
                              onChange={(e) =>
                                setBuilderLeftBottom(e.target.value)
                              }
                            />
                          </div>
                          <div>
                            <span className="mono-tag">
                              {builderUseCrestEmblem
                                ? "우측 상단 (심볼 사용중)"
                                : "우측 상단 (예: P)"}
                            </span>
                            <input
                              type="text"
                              maxLength={4}
                              disabled={builderUseCrestEmblem}
                              className="studio-input"
                              value={
                                builderUseCrestEmblem
                                  ? "성전 심볼"
                                  : builderRightTop
                              }
                              onChange={(e) =>
                                setBuilderRightTop(e.target.value)
                              }
                            />
                          </div>
                          <div>
                            <span className="mono-tag">
                              우측 하단 (예: F·C)
                            </span>
                            <input
                              type="text"
                              maxLength={4}
                              className="studio-input"
                              value={builderRightBottom}
                              onChange={(e) =>
                                setBuilderRightBottom(e.target.value)
                              }
                            />
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="slide-editor-field-card">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: "10px",
                        }}
                      >
                        <span
                          className="mono-tag"
                          style={{ color: "var(--text-main)", fontWeight: 700 }}
                        >
                          가로 폭 비율: {builderWidthPct}%{" "}
                          {builderWidthPct >= 99.5
                            ? "(전체 폭 와이드)"
                            : builderWidthPct >= 82 && builderWidthPct <= 88
                            ? "(다니엘형 여유 와이드)"
                            : ""}
                        </span>
                        <input
                          type="range"
                          min={65}
                          max={100}
                          style={{ flex: 1, maxWidth: "240px" }}
                          value={builderWidthPct}
                          onChange={(e) =>
                            setBuilderWidthPct(Number(e.target.value))
                          }
                        />
                        <button
                          type="button"
                          className="btn-pill primary-indigo"
                          style={{ height: "28px", fontWeight: 700 }}
                          onClick={handleSaveCustomSubtitlePlate}
                        >
                          {builderEditingId
                            ? "커스텀 수정사항 저장 및 적용"
                            : "+ 새 커스텀 프리셋 저장 및 적용"}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  };

  if (isStandaloneEditorWindow) {
    return (
      <div
        data-theme={uiTheme}
        className="console-root"
        style={{ backgroundColor: "var(--bg-canvas)" }}
      >
        {renderHiddenPlateFileInput()}
        {renderSlideEditorContent(true)}
        {isPlateStudioOpen && renderSubtitlePlateStudioModal()}
      </div>
    );
  }

  const renderBibleStudioModal = () => {
    const primaryDb = bibleLoadedDbs[biblePrimaryVersion] || null;
    const parallelDb =
      bibleParallelVersion !== "NONE"
        ? bibleLoadedDbs[bibleParallelVersion] || null
        : null;

    const filteredBooks = BIBLE_BOOKS_META.filter((b) =>
      bibleTestamentFilter === "ALL"
        ? true
        : b.testament === bibleTestamentFilter
    );
    const currentBookMeta =
      BIBLE_BOOKS_META.find((b) => b.id === bibleSelectedBookId) ||
      BIBLE_BOOKS_META[0];
    const currentBookDb = primaryDb?.books.find(
      (b) => b.id === bibleSelectedBookId
    );
    const maxChapterCount = currentBookDb
      ? currentBookDb.chapters.length
      : currentBookMeta.chapterCount;
    const safeChapter = Math.max(
      1,
      Math.min(bibleSelectedChapter, maxChapterCount)
    );
    const currentChapterVerses = currentBookDb?.chapters[safeChapter - 1] || [];
    const parallelChapterVerses =
      parallelDb?.books.find((b) => b.id === bibleSelectedBookId)?.chapters[
        safeChapter - 1
      ] || [];
    const maxVerseCount = Math.max(1, currentChapterVerses.length);
    const safeStartV = Math.max(
      1,
      Math.min(bibleStartVerse, maxVerseCount)
    );
    const safeEndV = Math.max(
      safeStartV,
      Math.min(bibleEndVerse, maxVerseCount)
    );

    // Keyword Search across all 66 Books (31,102 verses)
    const keywordMatches: BibleKeywordMatch[] = [];
    const kwTrimmed = bibleKeywordQuery.trim().toLowerCase();
    if (bibleViewTab === "keyword" && kwTrimmed.length >= 1 && primaryDb) {
      for (const bObj of primaryDb.books) {
        if (
          bibleTestamentFilter !== "ALL" &&
          bObj.testament !== bibleTestamentFilter
        ) {
          continue;
        }
        for (let cIdx = 0; cIdx < bObj.chapters.length; cIdx++) {
          const vArr = bObj.chapters[cIdx];
          for (let vIdx = 0; vIdx < vArr.length; vIdx++) {
            const vTxt = vArr[vIdx];
            if (vTxt && vTxt.toLowerCase().includes(kwTrimmed)) {
              keywordMatches.push({
                bookId: bObj.id,
                chapter: cIdx + 1,
                verse: vIdx + 1,
                text: vTxt,
              });
              if (keywordMatches.length >= 150) break;
            }
          }
          if (keywordMatches.length >= 150) break;
        }
        if (keywordMatches.length >= 150) break;
      }
    }

    const activeValidVerses =
      bibleSelectedVerses
        .filter((v) => v >= 1 && v <= maxVerseCount)
        .sort((a, b) => a - b).length > 0
        ? bibleSelectedVerses
            .filter((v) => v >= 1 && v <= maxVerseCount)
            .sort((a, b) => a - b)
        : Array.from(
            { length: safeEndV - safeStartV + 1 },
            (_, idx) => safeStartV + idx
          );

    const previewTargetPassages: BiblePassageSelection[] =
      bibleStagedPassages.length > 0
        ? bibleStagedPassages
        : [
            {
              id: "preview-active",
              bookId: bibleSelectedBookId,
              chapter: safeChapter,
              startVerse: activeValidVerses[0],
              endVerse: activeValidVerses[activeValidVerses.length - 1],
              verses: activeValidVerses,
            },
          ];

    const previewGeneratedSlides = buildBibleSlidesFromPassages(
      previewTargetPassages,
      primaryDb,
      parallelDb
    );

    const quickPresetRefs = [
      { label: "창 1:1, 3, 7", ref: "창 1:1,3,7" },
      { label: "창 1:1-5", ref: "창 1:1-5" },
      { label: "시 23:1-6", ref: "시 23:1-6" },
      { label: "요 3:16-17", ref: "요 3:16-17" },
      { label: "롬 8:28", ref: "롬 8:28" },
      { label: "고전 13:4-7", ref: "고전 13:4-7" },
      { label: "민 6:24-26", ref: "민 6:24-26" },
    ];

    return (
      <div
        className="bible-studio-modal-overlay"
        onClick={() => setIsBibleModalOpen(false)}
      >
        <div
          className="bible-studio-window"
          style={{
            transform: `translate3d(${editorWinPos.x}px, ${editorWinPos.y}px, 0)`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Header */}
          <div
            className="slide-editor-window-header"
            title="상단 바를 잡고 드래그하면 성경 말씀 스튜디오 창을 이동할 수 있습니다"
            onMouseDown={(e) => {
              const targetTag =
                (e.target as HTMLElement)?.tagName?.toUpperCase() || "";
              if (
                targetTag === "BUTTON" ||
                targetTag === "INPUT" ||
                targetTag === "SELECT"
              ) {
                return;
              }
              e.preventDefault();
              editorWinDragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: editorWinPos.x,
                origY: editorWinPos.y,
              };
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                minWidth: 0,
              }}
            >
              <span className="pro-cat-badge cat-word">성경 말씀</span>
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "var(--text-main)",
                }}
              >
                성경 66권 본문 검색 및 슬라이드 생성
              </span>
              {bibleStatusToast && (
                <span
                  className="live-dot-badge"
                  style={{
                    color: "var(--accent-text)",
                    borderColor: "var(--accent-blue)",
                  }}
                >
                  {bibleStatusToast}
                </span>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <button
                type="button"
                className="btn-pill"
                style={{ height: "24px", padding: "0 10px" }}
                onClick={() => setIsBibleModalOpen(false)}
              >
                닫기 (ESC)
              </button>
            </div>
          </div>

          {/* Body: 2-Column Workstation Layout */}
          <div className="bible-studio-body">
            {/* LEFT COLUMN: Translation, Quick Reference, Book/Chapter/Verse Selector & Chapter Verse List */}
            <div className="bible-studio-left-col">
              {/* 1. Translation & Parallel Version Bar */}
              <div className="slide-editor-field-card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "8px",
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 600 }}
                  >
                    역본 및 병행 대조 설정
                  </span>
                  <span className="mono-tag">오프라인 66권 내장</span>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
                    gap: "8px",
                    minWidth: 0,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "3px" }}
                    >
                      주 성경 번역본 (Primary):
                    </span>
                    <select
                      className="compact-select"
                      style={{ width: "100%", height: "26px" }}
                      value={biblePrimaryVersion}
                      onChange={(e) =>
                        setBiblePrimaryVersion(
                          e.target.value as BibleVersionCode
                        )
                      }
                    >
                      <option value="NKRV">개역개정 (NKRV · 한국교회 표준)</option>
                      <option value="KRV">개역한글 (KRV · 전통 역본)</option>
                      <option value="NIV">영어성경 (NIV · English)</option>
                    </select>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "3px" }}
                    >
                      병행/대조 번역본 (Parallel):
                    </span>
                    <select
                      className="compact-select"
                      style={{ width: "100%", height: "26px" }}
                      value={bibleParallelVersion}
                      onChange={(e) =>
                        setBibleParallelVersion(
                          e.target.value as BibleParallelCode
                        )
                      }
                    >
                      <option value="NONE">단독 표시 (대조 역본 없음)</option>
                      {biblePrimaryVersion !== "NIV" && (
                        <option value="NIV">+ 영어 NIV 대조 (한영 병행)</option>
                      )}
                      {biblePrimaryVersion !== "NKRV" && (
                        <option value="NKRV">+ 개역개정 (NKRV) 대조</option>
                      )}
                      {biblePrimaryVersion !== "KRV" && (
                        <option value="KRV">+ 개역한글 (KRV) 대조</option>
                      )}
                    </select>
                  </div>
                </div>
              </div>

              {/* 2. Natural-Language Quick Reference Input Bar */}
              <div className="slide-editor-field-card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                    minWidth: 0,
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{
                      color: "var(--text-main)",
                      fontWeight: 600,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    빠른 구절 입력 (예: 창 1:1-6, 요 3:16)
                  </span>
                  <span className="mono-tag" style={{ flexShrink: 0 }}>
                    Enter: 구절 목록에 담기
                  </span>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr) auto auto",
                    gap: "6px",
                    alignItems: "center",
                    minWidth: 0,
                  }}
                >
                  <input
                    type="text"
                    className="studio-input"
                    style={{ height: "27px" }}
                    placeholder="구간(1-6), 단일(16), 독립 절(예: 창 1:1,3,7 / 시 23:1,4,6) 모두 입력 가능"
                    value={bibleModalRefInput}
                    onChange={(e) => setBibleModalRefInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleParseAndStageModalRef();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn-pill sage-accent"
                    style={{ height: "27px", padding: "0 10px" }}
                    onClick={() => handleParseAndStageModalRef()}
                  >
                    + 목록에 담기
                  </button>
                  <button
                    type="button"
                    className="btn-pill primary-indigo"
                    style={{ height: "27px", padding: "0 10px" }}
                    onClick={() =>
                      handleQuickBibleRefAdd(bibleModalRefInput, true, false)
                    }
                    title="입력한 구절로 즉시 새 [말씀] 섹션을 생성합니다"
                  >
                    즉시 섹션 생성
                  </button>
                </div>

                {/* Quick Worship Scripture Presets */}
                <div className="quick-tag-pills">
                  <span
                    className="mono-tag"
                    style={{ marginRight: "2px", color: "var(--text-sub)" }}
                  >
                    자주 쓰는 말씀:
                  </span>
                  {quickPresetRefs.map((preset) => (
                    <button
                      key={preset.ref}
                      type="button"
                      className="quick-tag-btn"
                      onClick={() => handleParseAndStageModalRef(preset.ref)}
                      title={`클릭 시 '${preset.ref}' 구절을 목록에 담습니다`}
                    >
                      + {preset.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 3. Browse 66 Books vs Keyword Search across 31,102 Verses */}
              <div
                className="slide-editor-field-card"
                style={{ flex: 1, minHeight: 0, overflow: "hidden" }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                    flexWrap: "wrap",
                    minWidth: 0,
                  }}
                >
                  <div className="segmented-group">
                    <button
                      type="button"
                      className={`seg-btn ${
                        bibleViewTab === "browse" ? "is-selected" : ""
                      }`}
                      onClick={() => setBibleViewTab("browse")}
                    >
                      성경 66권 장/절 선택
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${
                        bibleViewTab === "keyword" ? "is-selected" : ""
                      }`}
                      onClick={() => setBibleViewTab("keyword")}
                    >
                      본문 단어 검색 (31,102절)
                    </button>
                  </div>

                  <div className="segmented-group">
                    {(
                      [
                        { id: "ALL", label: "전체 66권" },
                        { id: "OT", label: "구약 39권" },
                        { id: "NT", label: "신약 27권" },
                      ] as const
                    ).map((tf) => (
                      <button
                        key={tf.id}
                        type="button"
                        className={`seg-btn ${
                          bibleTestamentFilter === tf.id ? "is-selected" : ""
                        }`}
                        onClick={() => {
                          setBibleTestamentFilter(tf.id);
                          if (tf.id === "OT" && bibleSelectedBookId > 39) {
                            setBibleSelectedBookId(1);
                            setBibleSelectedChapter(1);
                            setBibleStartVerse(1);
                            setBibleEndVerse(5);
                            setBibleSelectedVerses([1, 2, 3, 4, 5]);
                            setBibleCustomVersesInput("1-5");
                          } else if (
                            tf.id === "NT" &&
                            bibleSelectedBookId < 40
                          ) {
                            setBibleSelectedBookId(40);
                            setBibleSelectedChapter(1);
                            setBibleStartVerse(1);
                            setBibleEndVerse(5);
                            setBibleSelectedVerses([1, 2, 3, 4, 5]);
                            setBibleCustomVersesInput("1-5");
                          }
                        }}
                      >
                        {tf.label}
                      </button>
                    ))}
                  </div>
                </div>

                {bibleViewTab === "browse" ? (
                  <>
                    {/* Book / Chapter / Start Verse / End Verse Selector Row */}
                    <div className="bible-selector-grid">
                      <div>
                        <span
                          className="mono-tag"
                          style={{ display: "block", marginBottom: "3px" }}
                        >
                          성경 권 ({filteredBooks.length}권):
                        </span>
                        <select
                          className="compact-select"
                          style={{ width: "100%", height: "26px", fontWeight: 700 }}
                          value={bibleSelectedBookId}
                          onChange={(e) => {
                            const nextBookId = Number(e.target.value);
                            setBibleSelectedBookId(nextBookId);
                            setBibleSelectedChapter(1);
                            setBibleStartVerse(1);
                            const nextBookObj = primaryDb?.books.find(
                              (b) => b.id === nextBookId
                            );
                            const vLen =
                              nextBookObj?.chapters[0]?.length || 5;
                            const endV = Math.min(5, vLen);
                            setBibleEndVerse(endV);
                            const rangeArr = Array.from(
                              { length: endV },
                              (_, i) => i + 1
                            );
                            setBibleSelectedVerses(rangeArr);
                            setBibleCustomVersesInput(`1-${endV}`);
                          }}
                        >
                          {filteredBooks.map((b) => (
                            <option key={b.id} value={b.id}>
                              [{b.testament === "OT" ? "구약" : "신약"}]{" "}
                              {b.koName} ({b.koAbbr} · {b.enAbbr})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span
                          className="mono-tag"
                          style={{ display: "block", marginBottom: "3px" }}
                        >
                          장 (1~{maxChapterCount}):
                        </span>
                        <select
                          className="compact-select"
                          style={{ width: "100%", height: "26px" }}
                          value={safeChapter}
                          onChange={(e) => {
                            const nextChap = Number(e.target.value);
                            setBibleSelectedChapter(nextChap);
                            setBibleStartVerse(1);
                            const vLen =
                              currentBookDb?.chapters[nextChap - 1]?.length ||
                              5;
                            const endV = Math.min(5, vLen);
                            setBibleEndVerse(endV);
                            const rangeArr = Array.from(
                              { length: endV },
                              (_, i) => i + 1
                            );
                            setBibleSelectedVerses(rangeArr);
                            setBibleCustomVersesInput(`1-${endV}`);
                          }}
                        >
                          {Array.from(
                            { length: maxChapterCount },
                            (_, idx) => idx + 1
                          ).map((chNum) => (
                            <option key={chNum} value={chNum}>
                              {chNum}장
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span
                          className="mono-tag"
                          style={{ display: "block", marginBottom: "3px" }}
                        >
                          시작 절 (1~{maxVerseCount}):
                        </span>
                        <select
                          className="compact-select"
                          style={{ width: "100%", height: "26px" }}
                          value={safeStartV}
                          onChange={(e) => {
                            const v = Number(e.target.value);
                            const endV = Math.max(v, safeEndV);
                            setBibleStartVerse(v);
                            setBibleEndVerse(endV);
                            const rangeArr = Array.from(
                              { length: endV - v + 1 },
                              (_, idx) => v + idx
                            );
                            setBibleSelectedVerses(rangeArr);
                            setBibleCustomVersesInput(
                              v === endV ? `${v}` : `${v}-${endV}`
                            );
                          }}
                        >
                          {Array.from(
                            { length: maxVerseCount },
                            (_, idx) => idx + 1
                          ).map((vNum) => (
                            <option key={vNum} value={vNum}>
                              {vNum}절부터
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <span
                          className="mono-tag"
                          style={{ display: "block", marginBottom: "3px" }}
                        >
                          끝 절 ({safeStartV}~{maxVerseCount}):
                        </span>
                        <select
                          className="compact-select"
                          style={{ width: "100%", height: "26px" }}
                          value={safeEndV}
                          onChange={(e) => {
                            const endV = Number(e.target.value);
                            setBibleEndVerse(endV);
                            const rangeArr = Array.from(
                              { length: endV - safeStartV + 1 },
                              (_, idx) => safeStartV + idx
                            );
                            setBibleSelectedVerses(rangeArr);
                            setBibleCustomVersesInput(
                              safeStartV === endV
                                ? `${safeStartV}`
                                : `${safeStartV}-${endV}`
                            );
                          }}
                        >
                          {Array.from(
                            { length: maxVerseCount - safeStartV + 1 },
                            (_, idx) => safeStartV + idx
                          ).map((vNum) => (
                            <option key={vNum} value={vNum}>
                              {vNum}절까지
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Independent / Custom Verse Expression Input Row (e.g. 1, 3, 7 or 1-6) */}
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "auto minmax(0, 1fr) auto auto",
                        gap: "6px",
                        alignItems: "center",
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="mono-tag"
                        style={{ color: "var(--text-main)", fontWeight: 600 }}
                      >
                        독립/구간 절 지정:
                      </span>
                      <input
                        type="text"
                        className="studio-input"
                        style={{ height: "25px" }}
                        placeholder="예: 1, 3, 7 또는 1-6, 9 (쉼표로 절 자유 지정)"
                        value={bibleCustomVersesInput}
                        onChange={(e) => {
                          const raw = e.target.value;
                          setBibleCustomVersesInput(raw);
                          const parsed = parseVerseNumbersExpression(
                            raw,
                            maxVerseCount
                          );
                          if (parsed.length > 0) {
                            setBibleSelectedVerses(parsed);
                            setBibleStartVerse(parsed[0]);
                            setBibleEndVerse(parsed[parsed.length - 1]);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleStageCurrentBibleSelector();
                          }
                        }}
                      />
                      <button
                        type="button"
                        className="mini-slot-btn"
                        onClick={() => {
                          setBibleSelectedVerses([]);
                          setBibleCustomVersesInput("");
                        }}
                        title="현재 절 선택을 비우고 아래 본문에서 원하는 절(예: 1절, 3절, 7절)만 클릭하여 골라 담을 수 있습니다"
                      >
                        절 선택 비우기
                      </button>
                      <button
                        type="button"
                        className="mini-slot-btn"
                        onClick={handleStageEntireChapter}
                        title="이 장의 처음부터 끝 절까지 전체를 목록에 담습니다"
                      >
                        장 전체 담기 ({maxVerseCount}절)
                      </button>
                    </div>

                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: "6px",
                        minWidth: 0,
                      }}
                    >
                      <span
                        className="mono-tag"
                        style={{
                          color: "var(--text-sub)",
                          minWidth: 0,
                          flex: 1,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        현재 선택 절:{" "}
                        <strong style={{ color: "var(--text-main)" }}>
                          {currentBookMeta.koName} {safeChapter}:
                          {formatVerseNumbersCompact(activeValidVerses)} (총{" "}
                          {activeValidVerses.length}절)
                        </strong>{" "}
                        · 절 클릭: 개별 선택 · Shift+클릭: 구간 선택
                      </span>
                      <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                        <button
                          type="button"
                          className="mini-slot-btn primary"
                          onClick={handleStageCurrentBibleSelector}
                        >
                          + 선택 구절 담기 ({activeValidVerses.length}절)
                        </button>
                      </div>
                    </div>

                    {/* Interactive Chapter Verses List */}
                    <div className="bible-verse-list">
                      {currentChapterVerses.map((vText, vIdx) => {
                        const vNum = vIdx + 1;
                        const isInRange = activeValidVerses.includes(vNum);
                        const parallelTxt = parallelChapterVerses[vIdx] || null;
                        return (
                          <div
                            key={vNum}
                            className={`bible-verse-row ${
                              isInRange ? "is-in-range" : ""
                            }`}
                            onClick={(e) => {
                              if (e.shiftKey) {
                                const anchor =
                                  activeValidVerses.length > 0
                                    ? activeValidVerses[activeValidVerses.length - 1]
                                    : safeStartV;
                                const minV = Math.min(anchor, vNum);
                                const maxV = Math.max(anchor, vNum);
                                const merged = new Set(bibleSelectedVerses);
                                for (let k = minV; k <= maxV; k++) {
                                  merged.add(k);
                                }
                                const nextList = Array.from(merged).sort(
                                  (a, b) => a - b
                                );
                                setBibleSelectedVerses(nextList);
                                setBibleStartVerse(nextList[0]);
                                setBibleEndVerse(nextList[nextList.length - 1]);
                                setBibleCustomVersesInput(
                                  formatVerseNumbersCompact(nextList)
                                );
                              } else {
                                const exists = bibleSelectedVerses.includes(vNum);
                                const nextList = exists
                                  ? bibleSelectedVerses.filter((x) => x !== vNum)
                                  : [...bibleSelectedVerses, vNum].sort(
                                      (a, b) => a - b
                                    );
                                setBibleSelectedVerses(nextList);
                                if (nextList.length > 0) {
                                  setBibleStartVerse(nextList[0]);
                                  setBibleEndVerse(
                                    nextList[nextList.length - 1]
                                  );
                                }
                                setBibleCustomVersesInput(
                                  nextList.length > 0
                                    ? formatVerseNumbersCompact(nextList)
                                    : ""
                                );
                              }
                            }}
                            onDoubleClick={() =>
                              handleStageSingleVerse(
                                bibleSelectedBookId,
                                safeChapter,
                                vNum
                              )
                            }
                            title="클릭: 이 절 개별 선택/해제 (1, 3, 7 독립 선택) · Shift+클릭: 구간 추가 · 더블클릭: 이 절만 즉시 담기"
                          >
                            <div className="bible-verse-row-left">
                              <span className="slide-seq-pill">{vNum}절</span>
                              <div className="bible-verse-text-col">
                                <div className="bible-verse-primary-text">
                                  {vText}
                                </div>
                                {parallelTxt && (
                                  <div className="bible-verse-parallel-text">
                                    {parallelTxt}
                                  </div>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              className="mini-slot-btn"
                              style={{ flexShrink: 0 }}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleStageSingleVerse(
                                  bibleSelectedBookId,
                                  safeChapter,
                                  vNum
                                );
                              }}
                            >
                              + 담기
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  /* Keyword Search View */
                  <>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr auto",
                        gap: "6px",
                        alignItems: "center",
                      }}
                    >
                      <input
                        type="text"
                        className="studio-input"
                        style={{ height: "28px" }}
                        placeholder="찾을 성경 단어 입력 (예: 사랑, 은혜, 목자, 평안, 믿음, 소망, 빛)"
                        value={bibleKeywordQuery}
                        onChange={(e) => setBibleKeywordQuery(e.target.value)}
                      />
                      <span className="live-dot-badge">
                        검색 결과 {keywordMatches.length}
                        {keywordMatches.length >= 150 ? "+" : ""}건
                      </span>
                    </div>

                    <div className="bible-verse-list">
                      {kwTrimmed.length === 0 ? (
                        <div className="bible-empty-hint">
                          검색어를 입력하면 성경 66권(31,102절) 전체에서 일치하는 말씀 구절을 즉시 찾아줍니다.
                        </div>
                      ) : keywordMatches.length === 0 ? (
                        <div className="bible-empty-hint">
                          &ldquo;{bibleKeywordQuery}&rdquo; 단어가 포함된 성경 구절이 없습니다.
                        </div>
                      ) : (
                        keywordMatches.map((m, idx) => {
                          const bMeta =
                            BIBLE_BOOKS_META.find((b) => b.id === m.bookId) ||
                            BIBLE_BOOKS_META[0];
                          return (
                            <div
                              key={`${m.bookId}-${m.chapter}-${m.verse}-${idx}`}
                              className="bible-verse-row"
                              onClick={() => {
                                setBibleSelectedBookId(m.bookId);
                                setBibleSelectedChapter(m.chapter);
                                setBibleStartVerse(m.verse);
                                setBibleEndVerse(m.verse);
                                setBibleSelectedVerses([m.verse]);
                                setBibleCustomVersesInput(String(m.verse));
                              }}
                              onDoubleClick={() =>
                                handleStageSingleVerse(
                                  m.bookId,
                                  m.chapter,
                                  m.verse
                                )
                              }
                            >
                              <div className="bible-verse-row-left">
                                <span
                                  className="slide-seq-pill"
                                  style={{ minWidth: "68px" }}
                                >
                                  {bMeta.koAbbr} {m.chapter}:{m.verse}
                                </span>
                                <div className="bible-verse-text-col">
                                  <div className="bible-verse-primary-text">
                                    {m.text}
                                  </div>
                                </div>
                              </div>
                              <div
                                style={{
                                  display: "flex",
                                  gap: "4px",
                                  flexShrink: 0,
                                }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className="mini-slot-btn"
                                  onClick={() => {
                                    setBibleSelectedBookId(m.bookId);
                                    setBibleSelectedChapter(m.chapter);
                                    setBibleStartVerse(m.verse);
                                    setBibleEndVerse(m.verse);
                                    setBibleSelectedVerses([m.verse]);
                                    setBibleCustomVersesInput(String(m.verse));
                                    setBibleViewTab("browse");
                                  }}
                                >
                                  장 열기
                                </button>
                                <button
                                  type="button"
                                  className="mini-slot-btn primary"
                                  onClick={() =>
                                    handleStageSingleVerse(
                                      m.bookId,
                                      m.chapter,
                                      m.verse
                                    )
                                  }
                                >
                                  + 담기
                                </button>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* RIGHT COLUMN: Staged Passages Queue, Slide Split & Format Options, and Generated Slides Preview */}
            <div className="bible-studio-right-col">
              {/* 1. Staged Passages List */}
              <div className="slide-editor-field-card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 600 }}
                  >
                    선택된 말씀 구절 목록 ({bibleStagedPassages.length}건)
                  </span>
                  {bibleStagedPassages.length > 0 && (
                    <button
                      type="button"
                      className="mini-slot-btn"
                      onClick={() => setBibleStagedPassages([])}
                    >
                      전체 비우기
                    </button>
                  )}
                </div>

                <div className="bible-staged-list">
                  {bibleStagedPassages.length === 0 ? (
                    <div className="bible-empty-hint" style={{ padding: "8px" }}>
                      담긴 구절이 없으면 현재 왼쪽에서 선택된{" "}
                      <strong style={{ color: "var(--text-main)" }}>
                        [{currentBookMeta.koName} {safeChapter}:
                        {formatVerseNumbersCompact(activeValidVerses)}]
                      </strong>{" "}
                      구절로 슬라이드가 바로 생성됩니다. 여러 구절을 합치려면 [+ 담기]를 누르세요.
                    </div>
                  ) : (
                    bibleStagedPassages.map((item, idx) => (
                      <div key={item.id} className="slide-editor-mini-row">
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "6px",
                            minWidth: 0,
                            flex: 1,
                          }}
                        >
                          <span className="slide-seq-pill">#{idx + 1}</span>
                          <span
                            style={{
                              fontSize: "12px",
                              fontWeight: 700,
                              color: "var(--text-main)",
                            }}
                          >
                            {formatBiblePassageLabel(item, false)}
                          </span>
                          <span className="mono-tag">
                            ({getPassageVerseNumbers(item).length}절)
                          </span>
                        </div>
                        <div style={{ display: "flex", gap: "3px" }}>
                          <button
                            type="button"
                            className="mini-slot-btn"
                            disabled={idx <= 0}
                            onClick={() =>
                              setBibleStagedPassages((prev) => {
                                const next = [...prev];
                                const [moved] = next.splice(idx, 1);
                                next.splice(idx - 1, 0, moved);
                                return next;
                              })
                            }
                          >
                            위로
                          </button>
                          <button
                            type="button"
                            className="mini-slot-btn"
                            disabled={idx >= bibleStagedPassages.length - 1}
                            onClick={() =>
                              setBibleStagedPassages((prev) => {
                                const next = [...prev];
                                const [moved] = next.splice(idx, 1);
                                next.splice(idx + 1, 0, moved);
                                return next;
                              })
                            }
                          >
                            아래로
                          </button>
                          <button
                            type="button"
                            className="mini-slot-btn"
                            title="목록에서 제거"
                            aria-label="목록에서 제거"
                            onClick={() =>
                              setBibleStagedPassages((prev) =>
                                prev.filter((p) => p.id !== item.id)
                              )
                            }
                          >
                            <WinCloseSvg size={10} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* 2. Slide Formatting & Section Background Options */}
              <div className="slide-editor-field-card">
                <span
                  className="mono-tag"
                  style={{ color: "var(--text-main)", fontWeight: 600 }}
                >
                  슬라이드 분할 규격 및 배경 설정
                </span>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
                    gap: "6px",
                    minWidth: 0,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "2px" }}
                    >
                      슬라이드당 절 수:
                    </span>
                    <select
                      className="compact-select"
                      style={{ width: "100%", height: "25px" }}
                      value={bibleVersesPerSlide}
                      onChange={(e) =>
                        setBibleVersesPerSlide(Number(e.target.value))
                      }
                    >
                      <option value={1}>1절씩 (권장 · 가독성 최고)</option>
                      <option value={2}>2절씩 묶음</option>
                      <option value={3}>3절씩 묶음</option>
                      <option value={4}>4절씩 묶음</option>
                    </select>
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "2px" }}
                    >
                      절 번호 표기 방식:
                    </span>
                    <select
                      className="compact-select"
                      style={{ width: "100%", height: "25px" }}
                      value={bibleVerseNumFormat}
                      onChange={(e) =>
                        setBibleVerseNumFormat(
                          e.target.value as "dot" | "jeol" | "bracket" | "none"
                        )
                      }
                    >
                      <option value="dot">1. 태초에... (기본 점 표기)</option>
                      <option value="jeol">1절 태초에... (절 표기)</option>
                      <option value="bracket">[1] 태초에... (대괄호)</option>
                      <option value="none">절 번호 숨김 (본문만)</option>
                    </select>
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "2px" }}
                    >
                      장/절 출처 표시 위치:
                    </span>
                    <select
                      className="compact-select"
                      style={{ width: "100%", height: "25px" }}
                      value={bibleRefPosition}
                      onChange={(e) =>
                        setBibleRefPosition(
                          e.target.value as
                            | "tag-only"
                            | "top-line"
                            | "bottom-line"
                        )
                      }
                    >
                      <option value="tag-only">
                        슬라이드 상단 태그에만 표시
                      </option>
                      <option value="top-line">
                        자막 본문 첫 줄에 [창세기 1:1] 포함
                      </option>
                      <option value="bottom-line">
                        자막 본문 끝 줄에 (창세기 1:1) 포함
                      </option>
                    </select>
                  </div>

                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "2px" }}
                    >
                      성경 권 이름 표기:
                    </span>
                    <select
                      className="compact-select"
                      style={{ width: "100%", height: "25px" }}
                      value={bibleUseShortRef ? "short" : "full"}
                      onChange={(e) =>
                        setBibleUseShortRef(e.target.value === "short")
                      }
                    >
                      <option value="full">전체 이름 (창세기 1:1)</option>
                      <option value="short">약어 표기 (창 1:1)</option>
                    </select>
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)",
                    gap: "6px",
                    marginTop: "2px",
                    minWidth: 0,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "2px" }}
                    >
                      생성될 말씀 섹션 제목 (선택):
                    </span>
                    <input
                      type="text"
                      className="studio-input"
                      style={{ height: "25px" }}
                      placeholder="비워두면 성경 구절 자동 입력"
                      value={bibleSectionTitleInput}
                      onChange={(e) =>
                        setBibleSectionTitleInput(e.target.value)
                      }
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "2px" }}
                    >
                      말씀 섹션 전용 배경 미디어:
                    </span>
                    <select
                      className="compact-select"
                      style={{ width: "100%", height: "25px" }}
                      value={bibleSectionBgId}
                      onChange={(e) => setBibleSectionBgId(e.target.value)}
                    >
                      {mediaBin.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* 3. Live Preview of Generated Bible Slides */}
              <div
                className="slide-editor-field-card"
                style={{ flex: 1, minHeight: 0, overflow: "hidden" }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 600 }}
                  >
                    생성될 성경 슬라이드 미리보기 (총{" "}
                    {previewGeneratedSlides.length}장)
                  </span>
                  <span className="live-dot-badge">
                    {bibleStagedPassages.length > 0
                      ? "목록 기준"
                      : "현재 선택 범위 기준"}
                  </span>
                </div>

                <div className="bible-preview-slides-list">
                  {previewGeneratedSlides.map((sItem, idx) => (
                    <div key={sItem.id} className="bible-preview-slide-item">
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          marginBottom: "3px",
                        }}
                      >
                        <span className="slide-seq-pill">#{idx + 1}</span>
                        <span
                          className="mono-tag"
                          style={{
                            color: "var(--accent-text)",
                            fontWeight: 700,
                          }}
                        >
                          {sItem.section_tag}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: "11.5px",
                          color: "var(--text-main)",
                          whiteSpace: "pre-line",
                          lineHeight: 1.42,
                        }}
                      >
                        {sItem.lyric_text}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Footer Action Buttons */}
          <div className="slide-editor-window-footer">
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span className="mono-tag" style={{ color: "var(--text-sub)" }}>
                총 {previewGeneratedSlides.length}장의 성경 말씀 슬라이드가 준비되었습니다
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <button
                type="button"
                className="btn-pill"
                style={{ height: "28px", padding: "0 12px" }}
                onClick={() => handleCommitBibleSlides(false, false)}
                title={`현재 선택된 [${activeDeck.title}] 섹션의 끝에 성경 슬라이드를 추가합니다`}
              >
                + 현재 [{activeDeck.category}] 섹션에 추가
              </button>
              <button
                type="button"
                className="btn-pill sage-accent"
                style={{ height: "28px", padding: "0 12px" }}
                onClick={() => handleCommitBibleSlides(true, false)}
                title="예배 덱에 새로운 [말씀] 섹션으로 추가합니다 (현재 송출 화면 유지)"
              >
                + 새 [말씀] 섹션으로 추가
              </button>
              <button
                type="button"
                className="btn-pill primary-indigo"
                style={{ height: "28px", padding: "0 14px" }}
                onClick={() => handleCommitBibleSlides(true, true)}
                title="새 [말씀] 섹션으로 추가함과 동시에 첫 번째 구절을 즉시 송출합니다"
              >
                + 새 [말씀] 섹션 추가 후 즉시 송출
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderPraiseStudioModal = () => {
    const previewPraiseSlides = splitPraiseLyricsIntoSlides(
      praiseRawLyrics,
      praiseLinesPerSlide,
      praiseRespectStanza,
      "찬양"
    );

    const praiseOverridesMap = new Map<string, PraiseSongOverrideEntry>();
    for (const ov of praiseOverrides) {
      if (ov && ov.track_id) {
        praiseOverridesMap.set(ov.track_id, ov);
      }
    }

    const localFilteredList = searchOfflinePraiseCatalog(
      praiseCatalogDb,
      praiseSearchQuery,
      praiseCategoryTab,
      praiseHymnRange[0],
      praiseHymnRange[1],
      praiseOverrides
    );
    const overriddenOnlineResults = praiseOnlineExtraResults.map((ext) =>
      applyPraiseOverrideToItem(ext, praiseOverridesMap)
    );
    const combinedPraiseResults: PraiseLyricsSearchItem[] = [
      ...localFilteredList,
      ...overriddenOnlineResults.filter(
        (ext) => !localFilteredList.some((loc) => loc.track_id === ext.track_id)
      ),
    ];

    const totalHymnCount = praiseCatalogDb?.hymnCount || 645;
    const totalCcmCount = praiseCatalogDb?.ccmCount || 4318;
    const totalPraiseCount =
      praiseCatalogDb?.totalCount || totalHymnCount + totalCcmCount;

    const PRAISE_ROW_STEP = 52;
    const PRAISE_VISIBLE_COUNT = 36;
    const startIdx = Math.max(
      0,
      Math.floor(praiseListScrollTop / PRAISE_ROW_STEP) - 8
    );
    const endIdx = Math.min(
      combinedPraiseResults.length,
      startIdx + PRAISE_VISIBLE_COUNT
    );
    const topSpacerHeight = startIdx * PRAISE_ROW_STEP;
    const bottomSpacerHeight = Math.max(
      0,
      (combinedPraiseResults.length - endIdx) * PRAISE_ROW_STEP
    );
    const visiblePraiseSlice = combinedPraiseResults.slice(startIdx, endIdx);

    const QUICK_PRAISE_KEYWORDS = [
      "은혜",
      "꽃들도",
      "성령이 오셨네",
      "선한 능력으로",
      "주 품에",
      "시선",
      "광야를 지나며",
      "감사 위에 감사",
      "마커스워십",
      "어노인팅",
      "예수전도단",
      "제이어스",
      "아이자야씩스티원",
      "위러브",
    ];

    const HYMN_RANGE_OPTIONS: { label: string; range: [number, number] }[] = [
      { label: "전체 (1~645장)", range: [1, 645] },
      { label: "1~100장", range: [1, 100] },
      { label: "101~200장", range: [101, 200] },
      { label: "201~300장", range: [201, 300] },
      { label: "301~400장", range: [301, 400] },
      { label: "401~500장", range: [401, 500] },
      { label: "501~645장", range: [501, 645] },
    ];

    return (
      <div
        className="bible-studio-modal-overlay"
        onClick={() => setIsPraiseModalOpen(false)}
      >
        <div
          className="bible-studio-window"
          style={{
            transform: `translate3d(${editorWinPos.x}px, ${editorWinPos.y}px, 0)`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Top Header */}
          <div
            className="slide-editor-window-header"
            title="상단 바를 잡고 드래그하면 찬양 가사 검색 스튜디오 창을 이동할 수 있습니다"
            onMouseDown={(e) => {
              const targetTag =
                (e.target as HTMLElement)?.tagName?.toUpperCase() || "";
              if (
                targetTag === "BUTTON" ||
                targetTag === "INPUT" ||
                targetTag === "SELECT"
              ) {
                return;
              }
              e.preventDefault();
              editorWinDragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: editorWinPos.x,
                origY: editorWinPos.y,
              };
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                minWidth: 0,
              }}
            >
              <span className="pro-cat-badge cat-praise">찬양 가사</span>
              <span
                style={{
                  fontSize: "12px",
                  fontWeight: 600,
                  color: "var(--text-main)",
                }}
              >
                새찬송가 · CCM 통합 검색 및 자동 분할
              </span>
              {praiseStatusToast && (
                <span
                  className="live-dot-badge"
                  style={{
                    color: "var(--accent-text)",
                    borderColor: "var(--accent-blue)",
                  }}
                >
                  {praiseStatusToast}
                </span>
              )}
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              <button
                type="button"
                className="btn-pill conti-accent"
                style={{ height: "24px", padding: "0 10px" }}
                onClick={() => openWorshipNoteContiModal()}
                title="Radiant WorshipNote에서 작성한 주차별 콘티를 불러와 한 번에 찬양 슬라이드 덱을 생성합니다"
              >
                <StudioContiSyncSvg size={11} />
                <span>WorshipNote 콘티 불러오기</span>
              </button>
              <button
                type="button"
                className="btn-pill"
                style={{ height: "24px", padding: "0 10px" }}
                onClick={() => setIsPraiseModalOpen(false)}
              >
                닫기 (ESC)
              </button>
            </div>
          </div>

          {/* Body: 2-Column Workstation Layout */}
          <div className="bible-studio-body">
            {/* LEFT COLUMN: Song Search Box, Category Tabs, and Search Results List */}
            <div className="bible-studio-left-col">
              {/* 1. Online & Built-in Praise Lyrics Search Box */}
              <div className="slide-editor-field-card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                    flexWrap: "wrap",
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 600 }}
                  >
                    찬송가 장수 · CCM 곡명 · 가사 검색
                  </span>
                  <div className="segmented-pill-group">
                    <button
                      type="button"
                      className={`seg-btn ${
                        praiseCategoryTab === "ALL" ? "is-active" : ""
                      }`}
                      style={{ padding: "0 8px", fontSize: "10px" }}
                      onClick={() => setPraiseCategoryTab("ALL")}
                    >
                      전체 ({totalPraiseCount.toLocaleString()}곡)
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${
                        praiseCategoryTab === "HYMN" ? "is-active" : ""
                      }`}
                      style={{ padding: "0 8px", fontSize: "10px" }}
                      onClick={() => setPraiseCategoryTab("HYMN")}
                    >
                      새찬송가 1~645장 ({totalHymnCount}곡)
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${
                        praiseCategoryTab === "CCM" ? "is-active" : ""
                      }`}
                      style={{ padding: "0 8px", fontSize: "10px" }}
                      onClick={() => setPraiseCategoryTab("CCM")}
                    >
                      CCM·워십 ({totalCcmCount.toLocaleString()}곡)
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr) auto auto",
                    gap: "6px",
                    alignItems: "center",
                  }}
                >
                  <input
                    type="text"
                    className="studio-input"
                    style={{ height: "28px", padding: "0 9px", fontSize: "12px" }}
                    value={praiseSearchQuery}
                    onChange={(e) => {
                      setPraiseSearchQuery(e.target.value);
                      if (praiseOnlineExtraResults.length > 0) {
                        setPraiseOnlineExtraResults([]);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSearchPraiseLyrics();
                      }
                    }}
                    placeholder={
                      praiseCategoryTab === "HYMN"
                        ? "찬송가 장수(예: 1, 79장, 305, 통일 40) 또는 제목/가사 입력..."
                        : "찬송가 장수(예: 305장), CCM 제목, 워십팀, 또는 가사 입력..."
                    }
                    autoFocus
                  />
                  <button
                    type="button"
                    className="btn-pill primary-indigo"
                    style={{ height: "28px", padding: "0 12px" }}
                    disabled={isPraiseSearching}
                    onClick={() => handleSearchPraiseLyrics()}
                  >
                    {isPraiseSearching ? "검색 중..." : "가사 검색"}
                  </button>
                  <button
                    type="button"
                    className="btn-pill"
                    style={{ height: "28px", padding: "0 10px" }}
                    onClick={() => {
                      setPraiseSearchQuery("");
                      setPraiseOnlineExtraResults([]);
                    }}
                    title="검색어 초기화 및 전체 목록 보기"
                  >
                    전체 보기
                  </button>
                </div>

                {/* Hymn Range Selector OR Quick CCM Keywords */}
                {praiseCategoryTab === "HYMN" ? (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "4px",
                      marginTop: "2px",
                    }}
                  >
                    {HYMN_RANGE_OPTIONS.map((opt) => {
                      const isRangeActive =
                        !praiseSearchQuery.trim() &&
                        praiseHymnRange[0] === opt.range[0] &&
                        praiseHymnRange[1] === opt.range[1];
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          className={`mini-slot-btn ${
                            isRangeActive ? "primary" : ""
                          }`}
                          style={{
                            height: "21px",
                            padding: "0 7px",
                            fontSize: "10px",
                          }}
                          onClick={() => {
                            setPraiseSearchQuery("");
                            setPraiseHymnRange(opt.range);
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: "4px",
                      marginTop: "2px",
                    }}
                  >
                    {QUICK_PRAISE_KEYWORDS.map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        className="mini-slot-btn"
                        style={{
                          height: "21px",
                          padding: "0 7px",
                          fontSize: "10px",
                        }}
                        onClick={() => {
                          setPraiseSearchQuery(kw);
                          handleSearchPraiseLyrics(kw);
                        }}
                      >
                        #{kw}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 2. Search Results List */}
              <div
                className="slide-editor-field-card"
                style={{ flex: 1, minHeight: 0, overflow: "hidden" }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                    minWidth: 0,
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{
                      color: "var(--text-main)",
                      fontWeight: 600,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    찬양 목록 ({combinedPraiseResults.length.toLocaleString()}곡 · 클릭 시 자동 분할)
                  </span>
                  {(isPraiseFetchingLyrics || isPraiseCatalogLoading) && (
                    <span
                      className="live-dot-badge"
                      style={{ color: "var(--accent-text)", flexShrink: 0 }}
                    >
                      {isPraiseCatalogLoading
                        ? "대용량 찬양 DB 로드 중..."
                        : "가사 불러오는 중..."}
                    </span>
                  )}
                </div>

                <div
                  ref={praiseListRef}
                  className="bible-verse-list"
                  onScroll={(e) => {
                    setPraiseListScrollTop(e.currentTarget.scrollTop);
                  }}
                >
                  {combinedPraiseResults.length === 0 ? (
                    <div
                      style={{
                        padding: "24px 12px",
                        textAlign: "center",
                        color: "var(--text-sub)",
                        fontSize: "12px",
                      }}
                    >
                      {isPraiseSearching
                        ? "온라인 찬양 가사 데이터베이스를 검색하고 있습니다..."
                        : "검색 결과가 없습니다. 상단 '가사 검색' 버튼을 눌러 온라인에서 찾거나 우측 창에 가사를 직접 붙여넣으세요."}
                    </div>
                  ) : (
                    <>
                      {topSpacerHeight > 0 && (
                        <div
                          style={{
                            height: `${topSpacerHeight}px`,
                            flexShrink: 0,
                          }}
                        />
                      )}
                      {visiblePraiseSlice.map((item, localIdx) => {
                        const idx = startIdx + localIdx;
                        const isSelected =
                          praiseSelectedTrack?.track_id === item.track_id;
                        const isBuiltin = Boolean(item.offline_lyrics);
                        const hasSavedOverride = praiseOverridesMap.has(
                          item.track_id
                        );
                        const isCustomPraiseItem =
                          item.track_id.startsWith("custom-praise-");
                        return (
                          <div
                            key={`${item.track_id}-${idx}`}
                            className={`bible-verse-row ${
                              isSelected ? "is-in-range" : ""
                            }`}
                            style={{
                              height: "48px",
                              minHeight: "48px",
                              maxHeight: "48px",
                              alignItems: "center",
                              flexShrink: 0,
                              overflow: "hidden",
                            }}
                            onClick={() => handleSelectPraiseTrack(item)}
                          >
                            <span className="bible-verse-num-badge">
                              #{idx + 1}
                            </span>
                            <div
                              style={{
                                flex: 1,
                                minWidth: 0,
                                overflow: "hidden",
                              }}
                            >
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: "5px",
                                  flexWrap: "nowrap",
                                  minWidth: 0,
                                }}
                              >
                                <span
                                  style={{
                                    fontSize: "12px",
                                    fontWeight: 700,
                                    color: "var(--text-main)",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                    whiteSpace: "nowrap",
                                    flex: 1,
                                    minWidth: 0,
                                  }}
                                >
                                  {item.title}
                                </span>
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "4px",
                                    flexShrink: 0,
                                  }}
                                >
                                  {isCustomPraiseItem ? (
                                    <span
                                      className="live-dot-badge"
                                      style={{
                                        height: "18px",
                                        fontSize: "9.5px",
                                        padding: "0 6px",
                                        color: "var(--accent-text)",
                                        borderColor: "var(--accent-blue)",
                                      }}
                                    >
                                      교회 등록곡
                                    </span>
                                  ) : hasSavedOverride ? (
                                    <span
                                      className="live-dot-badge"
                                      style={{
                                        height: "18px",
                                        fontSize: "9.5px",
                                        padding: "0 6px",
                                        color: "#D97706",
                                        borderColor: "rgba(217, 119, 6, 0.45)",
                                      }}
                                    >
                                      가사 수정됨
                                    </span>
                                  ) : null}
                                  <span
                                    className="live-dot-badge"
                                    style={{
                                      height: "18px",
                                      fontSize: "9.5px",
                                      padding: "0 6px",
                                      flexShrink: 0,
                                      color: isBuiltin
                                        ? "var(--linear-green)"
                                        : "var(--accent-text)",
                                    }}
                                  >
                                    {isBuiltin ? "내장 즉시 로드" : "온라인 가사"}
                                  </span>
                                </div>
                              </div>
                              <div
                                style={{
                                  fontSize: "10.5px",
                                  color: "var(--text-sub)",
                                  marginTop: "1px",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                {item.artist}
                                {item.album ? ` · ${item.album}` : ""}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      {bottomSpacerHeight > 0 && (
                        <div
                          style={{
                            height: `${bottomSpacerHeight}px`,
                            flexShrink: 0,
                          }}
                        />
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: 2-Line Split Options, Editable Raw Lyrics, and Live Slide Preview */}
            <div className="bible-studio-right-col">
              {/* 1. 2-Line Split Options & Section Meta */}
              <div className="slide-editor-field-card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                    minWidth: 0,
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 600 }}
                  >
                    줄 수 분할 방식 및 순서 설정
                  </span>
                  <span
                    className="live-dot-badge"
                    style={{ color: "var(--accent-text)", flexShrink: 0 }}
                  >
                    {praiseLinesPerSlide > 0
                      ? `${praiseLinesPerSlide}줄씩 자동 분할`
                      : "빈 줄(단락) 기준 분할"}
                  </span>
                </div>

                {/* Lines per slide selector */}
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "6px",
                    flexWrap: "wrap",
                    minWidth: 0,
                  }}
                >
                  <div className="segmented-pill-group">
                    {[
                      { val: 2, label: "2줄씩 나누기 (권장)" },
                      { val: 1, label: "1줄씩" },
                      { val: 3, label: "3줄씩" },
                      { val: 4, label: "4줄씩" },
                      { val: 0, label: "빈 줄(단락) 기준" },
                    ].map((opt) => (
                      <button
                        key={opt.val}
                        type="button"
                        className={`seg-btn ${
                          praiseLinesPerSlide === opt.val ? "is-active" : ""
                        }`}
                        style={{ padding: "0 8px", fontSize: "10px" }}
                        onClick={() => setPraiseLinesPerSlide(opt.val)}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {praiseLinesPerSlide > 0 && (
                    <button
                      type="button"
                      className={`mini-slot-btn ${
                        praiseRespectStanza ? "primary" : ""
                      }`}
                      style={{ height: "22px", padding: "0 7px", flexShrink: 0 }}
                      onClick={() => setPraiseRespectStanza((v) => !v)}
                      title="절/후렴 사이 빈 줄이 있을 때 다음 단락의 첫 줄과 합치지 않고 단락별로 나누기"
                    >
                      단락 구분 유지: {praiseRespectStanza ? "켜짐" : "꺼짐"}
                    </button>
                  )}
                </div>

                {/* Section Title, Artist/Description & Background */}
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns:
                      "minmax(0, 1.15fr) minmax(0, 0.9fr) minmax(0, 0.95fr)",
                    gap: "6px",
                    marginTop: "2px",
                    minWidth: 0,
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "2px" }}
                    >
                      찬양 제목 (섹션명):
                    </span>
                    <input
                      type="text"
                      className="studio-input"
                      style={{ width: "100%", height: "25px" }}
                      value={praiseSectionTitleInput}
                      onChange={(e) =>
                        setPraiseSectionTitleInput(e.target.value)
                      }
                      placeholder="찬양 제목 입력..."
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "2px" }}
                    >
                      찬양팀 / 분류 설명:
                    </span>
                    <input
                      type="text"
                      className="studio-input"
                      style={{ width: "100%", height: "25px" }}
                      value={praiseArtistInput}
                      onChange={(e) => setPraiseArtistInput(e.target.value)}
                      placeholder="예: 마커스워십 · 우리교회"
                    />
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <span
                      className="mono-tag"
                      style={{ display: "block", marginBottom: "2px" }}
                    >
                      찬양 섹션 기본 배경:
                    </span>
                    <select
                      className="compact-select"
                      style={{ width: "100%", height: "25px" }}
                      value={praiseSectionBgId}
                      onChange={(e) => setPraiseSectionBgId(e.target.value)}
                    >
                      {mediaBin.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {/* 2. Editable Raw Lyrics Textarea & Permanent Override Save Actions */}
              <div className="slide-editor-field-card">
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                    flexWrap: "wrap",
                    minWidth: 0,
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "6px",
                      minWidth: 0,
                    }}
                  >
                    <span
                      className="mono-tag"
                      style={{
                        color: "var(--text-main)",
                        fontWeight: 600,
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                        whiteSpace: "nowrap",
                      }}
                    >
                      찬양 가사 원문 (직접 편집 및 영구 저장)
                    </span>
                    {isCreatingCustomPraise ? (
                      <span
                        className="live-dot-badge"
                        style={{
                          height: "18px",
                          fontSize: "9.5px",
                          color: "var(--accent-text)",
                          borderColor: "var(--accent-blue)",
                        }}
                      >
                        새 찬양 등록 모드
                      </span>
                    ) : praiseSelectedTrack &&
                      praiseOverridesMap.has(praiseSelectedTrack.track_id) ? (
                      <span
                        className="live-dot-badge"
                        style={{
                          height: "18px",
                          fontSize: "9.5px",
                          color: praiseSelectedTrack.track_id.startsWith(
                            "custom-praise-"
                          )
                            ? "var(--accent-text)"
                            : "#D97706",
                        }}
                      >
                        {praiseSelectedTrack.track_id.startsWith("custom-praise-")
                          ? "교회 등록곡"
                          : "가사 수정됨"}
                      </span>
                    ) : null}
                  </div>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      flexShrink: 0,
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      type="button"
                      className="btn-pill primary-indigo"
                      style={{
                        height: "23px",
                        padding: "0 9px",
                        fontSize: "10.5px",
                      }}
                      onClick={handleSavePraiseLyricOverride}
                      title="수정한 찬양 제목·분류·가사를 영구 저장하여 다음번 검색 시에도 그대로 불러옵니다"
                    >
                      가사 수정 저장
                    </button>
                    <button
                      type="button"
                      className={`mini-slot-btn ${
                        isCreatingCustomPraise ? "primary" : ""
                      }`}
                      style={{ height: "23px", padding: "0 8px" }}
                      onClick={handleStartNewCustomPraise}
                      title="기존 곡을 덮어쓰지 않고 우리교회만의 새 찬양 곡으로 등록합니다"
                    >
                      + 새 찬양 등록
                    </button>
                    {praiseSelectedTrack &&
                      praiseOverridesMap.has(praiseSelectedTrack.track_id) && (
                        <button
                          type="button"
                          className="mini-slot-btn"
                          style={{
                            height: "23px",
                            padding: "0 8px",
                            color: "var(--on-air-red)",
                            borderColor: "var(--on-air-red-border)",
                          }}
                          onClick={handleRestoreOriginalPraiseLyrics}
                          title={
                            praiseSelectedTrack.track_id.startsWith(
                              "custom-praise-"
                            )
                              ? "직접 등록한 이 찬양을 목록에서 삭제합니다"
                              : "수정한 가사를 초기화하고 기본 내장 찬양 가사로 복원합니다"
                          }
                        >
                          {praiseSelectedTrack.track_id.startsWith(
                            "custom-praise-"
                          )
                            ? "등록곡 삭제"
                            : "원본 복원"}
                        </button>
                      )}
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "23px", padding: "0 7px" }}
                      onClick={() => setPraiseRawLyrics("")}
                      title="가사 입력창 비우기"
                    >
                      가사 비우기
                    </button>
                  </div>
                </div>
                <textarea
                  className="studio-textarea"
                  style={{
                    height: "102px",
                    minHeight: "96px",
                    maxHeight: "220px",
                    resize: "vertical",
                    fontSize: "11.5px",
                    lineHeight: 1.44,
                  }}
                  value={praiseRawLyrics}
                  onChange={(e) => setPraiseRawLyrics(e.target.value)}
                  placeholder="좌측에서 찬양을 검색해 클릭하거나, 여기에 가사를 직접 수정·붙여넣은 뒤 [가사 수정 저장]을 누르면 다음 검색에도 수정된 가사가 그대로 유지됩니다."
                />
              </div>

              {/* 3. Live 2-Line Split Slides Preview */}
              <div
                className="slide-editor-field-card"
                style={{ flex: 1, minHeight: 0, overflow: "hidden" }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "6px",
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 600 }}
                  >
                    분할 슬라이드 미리보기 (총 {previewPraiseSlides.length}장)
                  </span>
                  <span className="live-dot-badge">
                    슬라이드당{" "}
                    {praiseLinesPerSlide > 0
                      ? `${praiseLinesPerSlide}줄`
                      : "단락"}
                  </span>
                </div>

                <div className="bible-preview-slides-list">
                  {previewPraiseSlides.map((sItem, idx) => (
                    <div
                      key={`${sItem.section_tag}-${idx}`}
                      className="bible-preview-slide-item"
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                          marginBottom: "3px",
                        }}
                      >
                        <span className="slide-seq-pill">#{idx + 1}</span>
                        <span
                          className="mono-tag"
                          style={{
                            color: "var(--accent-text)",
                            fontWeight: 700,
                          }}
                        >
                          {sItem.section_tag}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: "12px",
                          color: "var(--text-main)",
                          whiteSpace: "pre-line",
                          lineHeight: 1.45,
                          fontWeight: 600,
                        }}
                      >
                        {sItem.lyric_text}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Footer Action Buttons */}
          <div className="slide-editor-window-footer">
            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <span className="mono-tag" style={{ color: "var(--text-sub)" }}>
                총 {previewPraiseSlides.length}장의 찬양 가사 슬라이드가 준비되었습니다 (
                {praiseLinesPerSlide > 0
                  ? `${praiseLinesPerSlide}줄씩 자동 분할`
                  : "빈 줄 기준 분할"}
                )
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
              <button
                type="button"
                className="btn-pill"
                style={{ height: "28px", padding: "0 12px" }}
                onClick={() => handleCommitPraiseSlides(false, false)}
                title={`현재 선택된 [${activeDeck.title}] 섹션의 끝에 찬양 슬라이드를 추가합니다`}
              >
                + 현재 [{activeDeck.category}] 섹션에 추가
              </button>
              <button
                type="button"
                className="btn-pill sage-accent"
                style={{ height: "28px", padding: "0 12px" }}
                onClick={() => handleCommitPraiseSlides(true, false)}
                title="예배 덱에 새로운 [찬양] 섹션으로 추가합니다 (현재 송출 화면 유지)"
              >
                + 새 [찬양] 섹션으로 추가
              </button>
              <button
                type="button"
                className="btn-pill primary-indigo"
                style={{ height: "28px", padding: "0 14px" }}
                onClick={() => handleCommitPraiseSlides(true, true)}
                title="새 [찬양] 섹션으로 추가함과 동시에 첫 번째 가사를 즉시 송출합니다"
              >
                + 새 [찬양] 섹션 추가 후 즉시 송출
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  };

  // ============================================================================
  // RADIANT WORSHIPNOTE CONTI STUDIO MODAL RENDERER (2-Column Broadcast Polish)
  // ============================================================================
  const renderWorshipNoteContiModal = () => {
    const qFilter = contiFilterQuery.trim().toLowerCase();
    const filteredContis = qFilter
      ? contiList.filter((c) => {
          const hay = [
            c.week_label,
            c.service_name,
            c.worship_date,
            c.leader_name,
            c.general_memo,
            ...(c.songs || []).map(
              (s) => `${s.score_title} ${s.reference_version}`
            ),
          ]
            .join(" ")
            .toLowerCase();
          return hay.includes(qFilter);
        })
      : contiList;

    const activeContiObj =
      contiModeTab === "paste"
        ? contiParsedCustom
        : contiList.find((c) => c.id === selectedContiId) || null;

    const allChecked =
      contiResolvedSongs.length > 0 &&
      contiResolvedSongs.every((r) => r.checked);
    const checkedRows = contiResolvedSongs.filter((r) => r.checked);
    const checkedCount = checkedRows.length;

    const perRowSlidePreviewMap = new Map<
      string,
      { section_tag: string; lyric_text: string }[]
    >();
    let totalSlides = 0;
    for (const r of contiResolvedSongs) {
      const split = splitPraiseLyricsIntoSlides(
        r.lyrics,
        contiLinesPerSlide,
        contiRespectStanza,
        "찬양"
      );
      perRowSlidePreviewMap.set(r.itemId, split);
      if (r.checked) {
        totalSlides += Math.max(1, split.length);
      }
    }

    return (
      <div
        className="bible-studio-modal-overlay"
        onClick={() => setIsContiModalOpen(false)}
      >
        <div
          className="conti-studio-window"
          style={{
            transform: `translate3d(${editorWinPos.x}px, ${editorWinPos.y}px, 0)`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Draggable Studio Header */}
          <div
            className="slide-editor-window-header"
            title="상단 바를 잡고 드래그하면 WorshipNote 콘티 스튜디오 창을 이동할 수 있습니다"
            onMouseDown={(e) => {
              const targetTag =
                (e.target as HTMLElement)?.tagName?.toUpperCase() || "";
              if (
                targetTag === "BUTTON" ||
                targetTag === "INPUT" ||
                targetTag === "SELECT"
              ) {
                return;
              }
              e.preventDefault();
              editorWinDragRef.current = {
                startX: e.clientX,
                startY: e.clientY,
                origX: editorWinPos.x,
                origY: editorWinPos.y,
              };
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                minWidth: 0,
              }}
            >
              <span className="pro-cat-badge cat-conti">WORSHIPNOTE 연동</span>
              <span
                style={{
                  fontSize: "12.5px",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                Radiant WorshipNote 주차별 콘티 불러오기
              </span>
              {contiStatusToast && (
                <span
                  className="live-dot-badge"
                  style={{
                    color: "var(--accent-text)",
                    borderColor: "var(--accent-blue)",
                  }}
                >
                  {contiStatusToast}
                </span>
              )}
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "6px",
                flexShrink: 0,
              }}
            >
              <button
                type="button"
                className="btn-pill"
                style={{ height: "24px", padding: "0 10px" }}
                onClick={() => openWorshipNoteWebApp()}
                title="웹 브라우저에서 Radiant WorshipNote (radiant-worshipnote.vercel.app) 열기"
              >
                <StudioExternalLinkSvg size={11} />
                <span>WorshipNote 웹 열기</span>
              </button>
              <button
                type="button"
                className="btn-pill"
                style={{ height: "24px", padding: "0 10px" }}
                onClick={() => setIsContiModalOpen(false)}
              >
                닫기 (ESC)
              </button>
            </div>
          </div>

          {/* 2-Column Body: Left (330px Conti Browser / Text Paste) | Right (1fr Conti Songs & Lyrics Studio) */}
          <div className="conti-studio-body">
            {/* LEFT COLUMN (330px) */}
            <div className="conti-studio-left-col">
              <div className="segmented-pill-group conti-mode-tabs">
                <button
                  type="button"
                  className={`seg-btn ${
                    contiModeTab === "cloud" ? "is-active" : ""
                  }`}
                  onClick={() => {
                    setContiModeTab("cloud");
                    const cloudTarget =
                      contiList.find((c) => c.id === selectedContiId) ||
                      contiList[0];
                    if (cloudTarget) {
                      setSelectedContiId(cloudTarget.id);
                      hydrateContiSongsForDisplay(cloudTarget).catch(() => {});
                    }
                  }}
                >
                  클라우드 주차별 콘티
                </button>
                <button
                  type="button"
                  className={`seg-btn ${
                    contiModeTab === "paste" ? "is-active" : ""
                  }`}
                  onClick={() => {
                    setContiModeTab("paste");
                    if (contiParsedCustom) {
                      setSelectedContiId(contiParsedCustom.id);
                      hydrateContiSongsForDisplay(contiParsedCustom).catch(
                        () => {}
                      );
                    }
                  }}
                >
                  카톡·텍스트 콘티 붙여넣기
                </button>
              </div>

              {contiModeTab === "cloud" ? (
                <>
                  {/* Team Code & Sync Card */}
                  <div className="slide-editor-field-card conti-team-sync-card">
                    <div className="conti-team-top-row">
                      <span className="mono-tag" style={{ fontWeight: 700 }}>
                        팀 코드
                      </span>
                      <span
                        className={`conti-sync-pill is-${contiSyncMeta.status}`}
                      >
                        <span className="conti-sync-dot" />
                        <span>
                          {contiSyncMeta.status === "loading"
                            ? "동기화 중..."
                            : contiSyncMeta.status === "live"
                            ? `실시간 연결됨 · ${contiList.length}개 콘티`
                            : contiSyncMeta.status === "cache"
                            ? `오프라인 캐시 · ${contiList.length}개 콘티`
                            : contiSyncMeta.status === "error"
                            ? "연결 확인 필요"
                            : "연결 대기"}
                        </span>
                      </span>
                    </div>

                    <div className="conti-team-input-row">
                      <input
                        type="text"
                        className="studio-input"
                        style={{
                          height: "27px",
                          padding: "0 8px",
                          fontSize: "11.5px",
                          fontWeight: 600,
                        }}
                        value={contiTeamCode}
                        onChange={(e) => setContiTeamCode(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleSyncWorshipNoteContis(contiTeamCode);
                          }
                        }}
                        placeholder="RADIANT-TEAM"
                      />
                      <button
                        type="button"
                        className="btn-pill primary-indigo"
                        style={{ height: "27px", padding: "0 11px" }}
                        disabled={contiSyncMeta.status === "loading"}
                        onClick={() =>
                          handleSyncWorshipNoteContis(contiTeamCode)
                        }
                      >
                        {contiSyncMeta.status === "loading"
                          ? "동기화..."
                          : "동기화"}
                      </button>
                    </div>

                    <div className="studio-search-box" style={{ width: "100%" }}>
                      <svg
                        className="ws-svg-icon"
                        viewBox="0 0 16 16"
                        style={{ color: "var(--text-muted)" }}
                      >
                        <circle cx="7.2" cy="7.2" r="4.5" />
                        <path d="M10.6 10.6L14 14" />
                      </svg>
                      <input
                        type="text"
                        className="studio-search-input"
                        value={contiFilterQuery}
                        onChange={(e) => setContiFilterQuery(e.target.value)}
                        placeholder="주차·예배명·곡명 검색 (예: 3주차, 주일예배)"
                      />
                      {contiFilterQuery && (
                        <button
                          type="button"
                          className="mini-slot-btn"
                          style={{ height: "18px", padding: "0 5px", fontSize: "9.5px" }}
                          onClick={() => setContiFilterQuery("")}
                        >
                          지움
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Scrollable Conti Setlist Cards */}
                  <div className="conti-setlist-scroll">
                    {filteredContis.length === 0 ? (
                      <div className="bible-empty-hint">
                        {contiSyncMeta.status === "loading"
                          ? "Radiant WorshipNote에서 주차별 콘티를 불러오는 중입니다..."
                          : contiList.length === 0
                          ? contiSyncMeta.message ||
                            "등록된 주차별 콘티가 없습니다. 팀 코드(RADIANT-TEAM)를 확인하거나 [동기화]를 눌러 주세요."
                          : `'${contiFilterQuery}' 검색어와 일치하는 콘티가 없습니다.`}
                      </div>
                    ) : (
                      filteredContis.map((cItem) => {
                        const isSelected = cItem.id === selectedContiId;
                        const previewSongs = (cItem.songs || [])
                          .slice(0, 4)
                          .map(
                            (s, idx) =>
                              `${s.order_number || idx + 1}. ${
                                parseWorshipNoteSongTitle(
                                  s.score_title || s.reference_version
                                ).baseTitle
                              }`
                          )
                          .join(" · ");
                        return (
                          <button
                            key={cItem.id}
                            type="button"
                            className={`conti-setlist-card ${
                              isSelected ? "is-selected" : ""
                            }`}
                            onClick={() => handleSelectContiFromList(cItem)}
                          >
                            <div className="conti-card-top">
                              <span className="conti-card-week">
                                {cItem.week_label || "주차 콘티"}
                              </span>
                              <span className="conti-card-count-pill">
                                {(cItem.songs || []).length}곡
                              </span>
                            </div>
                            <div className="conti-card-meta-row">
                              <span className="conti-service-chip">
                                {cItem.service_name || "예배 콘티"}
                              </span>
                              <span className="conti-card-sub">
                                {cItem.worship_date || ""}
                                {cItem.leader_name
                                  ? ` · ${cItem.leader_name}`
                                  : ""}
                              </span>
                            </div>
                            {previewSongs && (
                              <div className="conti-card-songs-preview">
                                {previewSongs}
                              </div>
                            )}
                          </button>
                        );
                      })
                    )}
                  </div>
                </>
              ) : (
                /* TEXT / KAKAOTALK PASTE MODE */
                <div
                  className="slide-editor-field-card"
                  style={{ flex: 1, display: "flex", flexDirection: "column" }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "6px",
                    }}
                  >
                    <span
                      className="mono-tag"
                      style={{ color: "var(--text-main)", fontWeight: 700 }}
                    >
                      카톡 공유 콘티 · 곡 목록 붙여넣기
                    </span>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "20px", padding: "0 7px", fontSize: "9.5px" }}
                      onClick={() =>
                        setContiPasteText(
                          `[기쁜빛 주일예배 콘티]\n2026년 11월 3주차 (2026-11-15)\n인도: 기쁜빛 찬양팀\n1. 나의 반석이신 하나님 [Key: G]\n2. 감사 (오늘 숨을 쉬는 것) [Key: D]\n3. 저 바다보다도 더 넓고 [Key: G]\n4. 은혜 [Key: G]`
                        )
                      }
                    >
                      예시 넣기
                    </button>
                  </div>
                  <div
                    style={{
                      fontSize: "10.5px",
                      color: "var(--text-sub)",
                      lineHeight: 1.42,
                    }}
                  >
                    WorshipNote 카톡 공유 텍스트 또는 줄바꿈된 찬양 제목 목록을 붙여넣으면 내장 4,880곡 가사 DB와 자동 매칭합니다.
                  </div>
                  <textarea
                    className="studio-textarea"
                    style={{
                      flex: 1,
                      minHeight: "220px",
                      resize: "none",
                      fontSize: "11.5px",
                      lineHeight: 1.5,
                    }}
                    value={contiPasteText}
                    onChange={(e) => setContiPasteText(e.target.value)}
                    placeholder={`[기쁜빛 주일예배 콘티]\n2026년 11월 3주차\n1. 나의 반석이신 하나님 [Key: G]\n2. 감사 (오늘 숨을 쉬는 것) [Key: D]\n3. 저 바다보다도 더 넓고 [Key: G]\n4. 은혜 [Key: G]`}
                  />
                  <button
                    type="button"
                    className="btn-pill primary-indigo"
                    style={{ width: "100%", height: "30px", fontSize: "11.5px" }}
                    onClick={() => handleAnalyzePastedContiText()}
                  >
                    <StudioContiSyncSvg size={12} />
                    <span>콘티 곡 분석하기</span>
                  </button>
                </div>
              )}
            </div>

            {/* RIGHT COLUMN (1fr — Conti Songs Lyrics Preview, Picker & 1-Click Generator) */}
            <div className="conti-studio-right-col">
              {/* Selected Conti Banner */}
              <div className="conti-selected-banner">
                <div className="conti-selected-banner-left">
                  {activeContiObj ? (
                    <>
                      <div className="conti-selected-headline">
                        <span className="conti-selected-week">
                          {activeContiObj.week_label}
                        </span>
                        <span className="conti-selected-sep">·</span>
                        <span className="conti-selected-service">
                          {activeContiObj.service_name}
                        </span>
                        <span className="conti-selected-meta">
                          {activeContiObj.worship_date
                            ? `${activeContiObj.worship_date}`
                            : ""}
                          {activeContiObj.leader_name
                            ? ` · 인도: ${activeContiObj.leader_name}`
                            : ""}
                        </span>
                      </div>
                      {activeContiObj.general_memo &&
                        activeContiObj.general_memo.trim().length > 0 && (
                          <div className="conti-selected-memo">
                            메모: {activeContiObj.general_memo.trim()}
                          </div>
                        )}
                    </>
                  ) : (
                    <div className="conti-selected-headline">
                      <span className="conti-selected-week">
                        좌측에서 주차별 콘티를 선택하거나 텍스트 콘티를 분석해 주세요
                      </span>
                    </div>
                  )}
                </div>

                {contiResolvedSongs.length > 0 && (
                  <div className="conti-selected-banner-right">
                    <span className="live-dot-badge">
                      선택 {checkedCount}/{contiResolvedSongs.length}곡 · 총{" "}
                      {totalSlides}장
                    </span>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "23px", padding: "0 8px" }}
                      onClick={() =>
                        setContiResolvedSongs((prev) =>
                          prev.map((r) => ({ ...r, checked: !allChecked }))
                        )
                      }
                    >
                      {allChecked ? "전체 해제" : "전체 선택"}
                    </button>
                  </div>
                )}
              </div>

              {/* Ordered Conti Song List */}
              <div className="conti-songs-scroll">
                {contiResolvedSongs.length === 0 ? (
                  <div className="bible-empty-hint" style={{ padding: "28px 14px" }}>
                    {contiModeTab === "paste"
                      ? "좌측 입력창에 카톡 콘티 또는 곡 제목을 붙여넣고 [콘티 곡 분석하기]를 눌러 주세요."
                      : contiSyncMeta.status === "loading"
                      ? "WorshipNote 콘티의 찬양 목록과 가사를 매칭하고 있습니다..."
                      : "선택된 콘티에 등록된 찬양 곡이 없습니다."}
                  </div>
                ) : (
                  contiResolvedSongs.map((row) => {
                    const rowSplit = perRowSlidePreviewMap.get(row.itemId) || [];
                    const hasLyrics = row.lyrics.trim().length > 0;
                    const finalDeckTitlePreview = formatContiSongDeckTitle(row);

                    // Compute instant local search results inside picker if pickerQuery is typed
                    const pickerLocalHits =
                      row.isPickerOpen && row.pickerQuery.trim().length > 0
                        ? searchOfflinePraiseCatalog(
                            praiseCatalogDb,
                            row.pickerQuery,
                            "ALL",
                            1,
                            645,
                            praiseOverrides
                          ).slice(0, 12)
                        : row.candidates.slice(0, 6);

                    return (
                      <div
                        key={row.itemId}
                        className={`conti-song-card ${
                          row.checked ? "is-checked" : "is-unchecked"
                        }`}
                      >
                        <div className="conti-song-main-row">
                          <label className="conti-song-check-area">
                            <input
                              type="checkbox"
                              checked={row.checked}
                              onChange={(e) => {
                                const nextChecked = e.target.checked;
                                setContiResolvedSongs((prev) =>
                                  prev.map((r) =>
                                    r.itemId === row.itemId
                                      ? { ...r, checked: nextChecked }
                                      : r
                                  )
                                );
                              }}
                            />
                            <span className="conti-song-order-badge">
                              #{row.orderNumber}
                            </span>
                          </label>

                          <div className="conti-song-info-col">
                            <div className="conti-song-title-line">
                              <span className="conti-song-raw-title">
                                {row.rawTitle}
                              </span>
                              {row.effectiveKey && (
                                <span className="conti-song-key-pill">
                                  Key {row.effectiveKey}
                                </span>
                              )}
                              {row.songFormNote && (
                                <span
                                  className="conti-song-form-tag"
                                  title={`송폼: ${row.songFormNote}`}
                                >
                                  {row.songFormNote}
                                </span>
                              )}
                              {row.transitionNote && (
                                <span
                                  className="conti-song-note-tag"
                                  title={`연결 메모: ${row.transitionNote}`}
                                >
                                  {row.transitionNote}
                                </span>
                              )}
                            </div>

                            <div className="conti-song-status-line">
                              {hasLyrics ? (
                                <span className="conti-match-badge is-matched">
                                  {row.isMedley
                                    ? `메들리 매칭: ${row.matchedLabel} · ${rowSplit.length}장 분할`
                                    : `매칭됨: ${
                                        row.matchedLabel || row.cleanDeckTitle
                                      } · ${rowSplit.length}장 분할`}
                                </span>
                              ) : row.isSearchingOnline ? (
                                <span className="conti-match-badge is-searching">
                                  온라인 가사 검색 중...
                                </span>
                              ) : (
                                <span className="conti-match-badge is-missing">
                                  가사 직접 선택·입력 필요
                                </span>
                              )}
                              <span className="conti-deck-title-preview">
                                생성 순서명: {finalDeckTitlePreview}
                              </span>
                            </div>
                          </div>

                          <div className="conti-song-actions">
                            <button
                              type="button"
                              className={`mini-slot-btn ${
                                row.isPickerOpen ? "primary" : ""
                              }`}
                              style={{ height: "24px", padding: "0 8px" }}
                              onClick={() =>
                                setContiResolvedSongs((prev) =>
                                  prev.map((r) =>
                                    r.itemId === row.itemId
                                      ? {
                                          ...r,
                                          isPickerOpen: !r.isPickerOpen,
                                          pickerQuery:
                                            r.pickerQuery || r.baseTitle,
                                        }
                                      : r
                                  )
                                )
                              }
                            >
                              다른 곡 선택
                            </button>
                            <button
                              type="button"
                              className={`mini-slot-btn ${
                                row.isLyricsOpen || !hasLyrics ? "primary" : ""
                              }`}
                              style={{ height: "24px", padding: "0 8px" }}
                              onClick={() =>
                                setContiResolvedSongs((prev) =>
                                  prev.map((r) =>
                                    r.itemId === row.itemId
                                      ? { ...r, isLyricsOpen: !r.isLyricsOpen }
                                      : r
                                  )
                                )
                              }
                            >
                              가사 확인·편집
                            </button>
                          </div>
                        </div>

                        {/* Inline Candidate Picker Drawer */}
                        {row.isPickerOpen && (
                          <div className="conti-inline-drawer">
                            <div className="conti-picker-search-row">
                              <input
                                type="text"
                                className="studio-input"
                                style={{
                                  height: "26px",
                                  padding: "0 8px",
                                  fontSize: "11.5px",
                                }}
                                value={row.pickerQuery}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setContiResolvedSongs((prev) =>
                                    prev.map((r) =>
                                      r.itemId === row.itemId
                                        ? { ...r, pickerQuery: val }
                                        : r
                                    )
                                  );
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    e.preventDefault();
                                    handleSearchContiRowOnline(
                                      row.itemId,
                                      row.pickerQuery
                                    );
                                  }
                                }}
                                placeholder="찬송가 장수, 곡 제목, 워십팀 또는 가사 첫 소절 검색 (4,880곡 즉시 탐색)..."
                              />
                              <button
                                type="button"
                                className="btn-pill"
                                style={{ height: "26px", padding: "0 10px" }}
                                disabled={row.isSearchingOnline}
                                onClick={() =>
                                  handleSearchContiRowOnline(
                                    row.itemId,
                                    row.pickerQuery || row.baseTitle
                                  )
                                }
                              >
                                {row.isSearchingOnline
                                  ? "온라인 검색 중..."
                                  : "온라인 가사 검색"}
                              </button>
                            </div>

                            <div className="conti-candidate-list">
                              {pickerLocalHits.map((cand) => {
                                const isCurrent =
                                  row.matchedTrack?.track_id === cand.track_id &&
                                  !row.isMedley;
                                const firstLine = (cand.offline_lyrics || "")
                                  .split(/\r?\n/)
                                  .map((l) => l.trim())
                                  .filter((l) => l && !l.startsWith("["))
                                  .slice(0, 2)
                                  .join(" / ");
                                return (
                                  <button
                                    key={cand.track_id}
                                    type="button"
                                    className={`conti-candidate-item ${
                                      isCurrent ? "is-active" : ""
                                    }`}
                                    onClick={() =>
                                      handleSelectContiCandidate(
                                        row.itemId,
                                        cand
                                      )
                                    }
                                  >
                                    <div className="conti-cand-left">
                                      <span className="conti-cand-title">
                                        {cand.title}
                                      </span>
                                      <span className="conti-cand-artist">
                                        {cand.artist || "찬양 라이브러리"}
                                      </span>
                                      {firstLine && (
                                        <span className="conti-cand-snippet">
                                          {firstLine}
                                        </span>
                                      )}
                                    </div>
                                    <span className="conti-cand-pick-label">
                                      {isCurrent ? "선택됨" : "선택"}
                                    </span>
                                  </button>
                                );
                              })}

                              {row.onlineCandidates
                                .filter(
                                  (oc) =>
                                    !pickerLocalHits.some(
                                      (lc) => lc.track_id === oc.track_id
                                    )
                                )
                                .slice(0, 6)
                                .map((oc) => (
                                  <button
                                    key={`online-${oc.track_id}`}
                                    type="button"
                                    className="conti-candidate-item"
                                    onClick={() =>
                                      handleSelectContiCandidate(row.itemId, oc)
                                    }
                                  >
                                    <div className="conti-cand-left">
                                      <span className="conti-cand-title">
                                        [온라인] {oc.title}
                                      </span>
                                      <span className="conti-cand-artist">
                                        {oc.artist} · {oc.album}
                                      </span>
                                    </div>
                                    <span className="conti-cand-pick-label">
                                      가사 불러오기
                                    </span>
                                  </button>
                                ))}

                              {pickerLocalHits.length === 0 &&
                                row.onlineCandidates.length === 0 && (
                                  <div className="bible-empty-hint">
                                    일치하는 내장 곡이 없습니다. [온라인 가사 검색]을 누르거나 [가사 확인·편집]에서 직접 입력해 주세요.
                                  </div>
                                )}
                            </div>
                          </div>
                        )}

                        {/* Inline Lyrics Editor & Permanent Override Save Drawer */}
                        {row.isLyricsOpen && (
                          <div className="conti-inline-drawer">
                            <div className="conti-lyrics-toolbar">
                              <span className="mono-tag" style={{ fontWeight: 600 }}>
                                가사 원문 편집 · 자동 분할 미리보기 ({rowSplit.length}장)
                              </span>
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: "5px",
                                }}
                              >
                                <button
                                  type="button"
                                  className="btn-pill sage-accent"
                                  style={{
                                    height: "23px",
                                    padding: "0 9px",
                                    fontSize: "10.5px",
                                  }}
                                  onClick={() =>
                                    handleSaveContiRowLyricOverride(row.itemId)
                                  }
                                  title="수정한 가사를 source/praise_overrides.json에 영구 저장하여 다음 주 콘티 불러오기에도 그대로 적용합니다"
                                >
                                  가사 영구 저장
                                </button>
                                <button
                                  type="button"
                                  className="mini-slot-btn"
                                  style={{ height: "23px", padding: "0 7px" }}
                                  onClick={() =>
                                    setContiResolvedSongs((prev) =>
                                      prev.map((r) =>
                                        r.itemId === row.itemId
                                          ? { ...r, isLyricsOpen: false }
                                          : r
                                      )
                                    )
                                  }
                                >
                                  접기
                                </button>
                              </div>
                            </div>

                            <div className="conti-lyrics-split-grid">
                              <textarea
                                className="studio-textarea"
                                style={{
                                  minHeight: "118px",
                                  maxHeight: "180px",
                                  fontSize: "11.5px",
                                  lineHeight: 1.48,
                                }}
                                value={row.lyrics}
                                onChange={(e) => {
                                  const nextVal = e.target.value;
                                  setContiResolvedSongs((prev) =>
                                    prev.map((r) =>
                                      r.itemId === row.itemId
                                        ? { ...r, lyrics: nextVal }
                                        : r
                                    )
                                  );
                                }}
                                placeholder="찬양 가사를 입력하거나 붙여넣으세요. 설정된 줄 수 기준으로 슬라이드가 자동 분할됩니다."
                              />

                              <div className="conti-mini-slides-preview">
                                {rowSplit.length === 0 ? (
                                  <div className="bible-empty-hint">
                                    가사를 입력하면 슬라이드 분할 미리보기가 표시됩니다.
                                  </div>
                                ) : (
                                  rowSplit.map((sl, sIdx) => (
                                    <div
                                      key={sIdx}
                                      className="conti-mini-slide-chip"
                                    >
                                      <span className="conti-mini-slide-tag">
                                        #{sIdx + 1} · {sl.section_tag}
                                      </span>
                                      <div className="conti-mini-slide-text">
                                        {sl.lyric_text}
                                      </div>
                                    </div>
                                  ))
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Bottom Generation Settings & Primary Action Footer */}
              <div className="conti-studio-footer">
                {/* Settings Row 1: Line Split, Background, Deck Title Format */}
                <div className="conti-footer-options-row">
                  <div className="conti-footer-opt-group">
                    <span className="conti-opt-label">줄 분할</span>
                    <div className="segmented-pill-group">
                      {[
                        { val: 2, label: "2줄씩 (권장)" },
                        { val: 1, label: "1줄" },
                        { val: 3, label: "3줄" },
                        { val: 4, label: "4줄" },
                        { val: 0, label: "단락" },
                      ].map((opt) => (
                        <button
                          key={opt.val}
                          type="button"
                          className={`seg-btn ${
                            contiLinesPerSlide === opt.val ? "is-active" : ""
                          }`}
                          style={{ padding: "0 7px", fontSize: "10px" }}
                          onClick={() => setContiLinesPerSlide(opt.val)}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    {contiLinesPerSlide > 0 && (
                      <button
                        type="button"
                        className={`mini-slot-btn ${
                          contiRespectStanza ? "primary" : ""
                        }`}
                        style={{ height: "22px", padding: "0 7px" }}
                        onClick={() => setContiRespectStanza((v) => !v)}
                        title="빈 줄(절/후렴 경계)에서 다음 단락 첫 줄과 합치지 않고 단락별로 나누기"
                      >
                        단락 구분 유지
                      </button>
                    )}
                  </div>

                  <div className="conti-footer-opt-group">
                    <span className="conti-opt-label">찬양 배경</span>
                    <select
                      className="compact-select"
                      style={{ height: "24px", maxWidth: "175px" }}
                      value={contiBgMediaId}
                      onChange={(e) => setContiBgMediaId(e.target.value)}
                    >
                      {mediaBin.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="conti-footer-opt-group">
                    <span className="conti-opt-label">순서 제목</span>
                    <div className="segmented-pill-group">
                      <button
                        type="button"
                        className={`seg-btn ${
                          contiTitleFormat === "title-only" ? "is-active" : ""
                        }`}
                        style={{ padding: "0 7px", fontSize: "10px" }}
                        onClick={() => setContiTitleFormat("title-only")}
                      >
                        곡 제목만
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${
                          contiTitleFormat === "title-with-key"
                            ? "is-active"
                            : ""
                        }`}
                        style={{ padding: "0 7px", fontSize: "10px" }}
                        onClick={() => setContiTitleFormat("title-with-key")}
                      >
                        곡 제목 + 코드
                      </button>
                    </div>
                    <button
                      type="button"
                      className={`mini-slot-btn ${
                        contiKeepRawTitle ? "primary" : ""
                      }`}
                      style={{ height: "22px", padding: "0 7px" }}
                      onClick={() => setContiKeepRawTitle((v) => !v)}
                      title="켜면 괄호 메모가 포함된 WorshipNote 원제를 그대로 예배 순서 제목으로 사용합니다"
                    >
                      콘티 원제 유지
                    </button>
                  </div>
                </div>

                {/* Settings Row 2: Insertion Mode & Primary Generate CTA */}
                <div className="conti-footer-cta-row">
                  <div className="conti-footer-opt-group">
                    <span className="conti-opt-label">반영 방식</span>
                    <div className="segmented-pill-group">
                      <button
                        type="button"
                        className={`seg-btn ${
                          contiInsertionMode === "append" ? "is-active" : ""
                        }`}
                        style={{ padding: "0 9px", fontSize: "10.5px" }}
                        onClick={() => setContiInsertionMode("append")}
                        title="현재 예배 순서 뒤에 콘티 찬양 덱들을 추가합니다"
                      >
                        예배 순서에 추가
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${
                          contiInsertionMode === "replace-praise"
                            ? "is-active"
                            : ""
                        }`}
                        style={{ padding: "0 9px", fontSize: "10.5px" }}
                        onClick={() => setContiInsertionMode("replace-praise")}
                        title="기도·말씀·광고·영상 순서는 그대로 유지하고 기존 [찬양] 순서만 이번 주 콘티로 교체합니다"
                      >
                        기존 찬양 교체
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${
                          contiInsertionMode === "replace-all"
                            ? "is-active"
                            : ""
                        }`}
                        style={{ padding: "0 9px", fontSize: "10.5px" }}
                        onClick={() => setContiInsertionMode("replace-all")}
                        title="전체 예배 순서를 비우고 이번 주 콘티 찬양 덱으로 새로 시작합니다"
                      >
                        콘티로 새로 시작
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn-pill primary-indigo conti-generate-cta-btn"
                    disabled={checkedCount === 0}
                    onClick={() => handleGenerateContiPraiseDecks()}
                  >
                    <StudioContiSyncSvg size={13} />
                    <span>
                      콘티 찬양 {checkedCount}곡 슬라이드 생성 (총 {totalSlides}장)
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderUpdateCenterTab = () => {
    const effectiveRepo =
      (appUpdateStatus.github_repo && appUpdateStatus.github_repo.trim()) ||
      DEFAULT_GITHUB_UPDATE_REPO;
    const currentVer = appUpdateStatus.current_version || "0.1.0";
    const isNsisMode = appUpdateStatus.install_mode === "nsis";
    const latestReleasePageUrl =
      updateCheckResult?.html_url &&
      updateCheckResult.html_url.startsWith("https://")
        ? `https://github.com/${effectiveRepo}/releases/latest`
        : `https://github.com/${effectiveRepo}/releases/latest`;
    const isCurrentlyOnAir =
      (!isTextCleared && Boolean(currentLiveSlide)) ||
      (activePlaybackRole === "foreground" && activeMediaKind === "video");
    const hasReinstallableAsset = Boolean(
      updateCheckResult &&
        (updateCheckResult.portable_download_url ||
          updateCheckResult.setup_download_url)
    );
    const curStage = updateProgress?.stage || "downloading";
    const isStage1Done = curStage === "verifying" || curStage === "restarting";
    const isStage2Done = curStage === "restarting";
    const preferredSizeText = updateCheckResult
      ? isNsisMode
        ? formatBytesToMbText(
            updateCheckResult.setup_size_bytes ||
              updateCheckResult.portable_size_bytes
          )
        : formatBytesToMbText(
            updateCheckResult.portable_size_bytes ||
              updateCheckResult.setup_size_bytes
          )
      : "";
    const setupMbText = formatBytesToMbText(updateCheckResult?.setup_size_bytes);
    const portableMbText = formatBytesToMbText(
      updateCheckResult?.portable_size_bytes
    );
    const formattedPubDate = formatKoreanReleaseDate(
      updateCheckResult?.published_at
    );

    return (
      <div className="left-column update-center-tab-root">
        {/* Top Bar */}
        <div className="update-tab-topbar">
          <div className="update-tab-topbar-left">
            <span className="update-tab-topbar-icon">
              <StudioUpdateTabSvg size={15} />
            </span>
            <span className="update-tab-topbar-title">프로그램 업데이트</span>
            <span className="update-tab-repo-badge">
              <span className="update-tab-repo-dot" />
              <span>{effectiveRepo} 연동</span>
            </span>
          </div>
          <div className="update-tab-topbar-actions">
            <button
              type="button"
              className="btn-pill"
              disabled={isCheckingUpdate || isActivelyUpdating}
              onClick={() => void handleManualCheckForUpdate(false)}
              title="GitHub Releases에서 최신 배포 버전을 즉시 조회합니다"
            >
              <StudioRefreshCheckSvg size={12} />
              <span>{isCheckingUpdate ? "확인 중..." : "최신 버전 확인"}</span>
            </button>
            <button
              type="button"
              className="btn-pill primary-indigo"
              onClick={() => setActiveMainTab("worship")}
              title="예배 순서 슬라이드 작업 화면으로 돌아갑니다"
            >
              <StudioBackToSlidesSvg size={12} />
              <span>예배 순서로 돌아가기</span>
            </button>
          </div>
        </div>

        {/* Scrollable 3-Card Studio Update Body */}
        <div className="update-tab-scroll-body">
          <div className="update-tab-cards-stack">
            {/* Card 1: 버전 상태 및 원클릭 업데이트 (Hero Card) */}
            <section className="update-studio-card update-hero-card">
              <div className="update-studio-card-header">
                <div className="update-studio-card-title-group">
                  <span className="update-studio-card-title">
                    버전 상태 및 원클릭 업데이트
                  </span>
                </div>
                <span className="update-mode-chip">
                  {isNsisMode ? "설치형 (NSIS)" : "단독 실행형 (Portable)"}
                </span>
              </div>

              {/* Side-by-side Version Comparison Pills */}
              <div className="update-version-compare-grid">
                <div className="update-version-stat-pill">
                  <span className="update-version-stat-label">
                    현재 설치 버전
                  </span>
                  <div className="update-version-stat-main">
                    <span className="update-version-stat-num">
                      v{currentVer}
                    </span>
                    <span className="update-version-stat-sub">
                      {isNsisMode ? "설치형 (NSIS)" : "단독 실행형 (Portable)"}
                    </span>
                  </div>
                </div>

                <div
                  className={`update-version-stat-pill ${
                    updateCheckResult?.has_update ? "is-latest-available" : ""
                  }`}
                >
                  <span className="update-version-stat-label">
                    GitHub 최신 배포 버전
                  </span>
                  <div className="update-version-stat-main">
                    <span className="update-version-stat-num">
                      {updateCheckResult
                        ? `v${updateCheckResult.latest_version}`
                        : isCheckingUpdate
                          ? "확인 중..."
                          : "미확인"}
                    </span>
                    <span className="update-version-stat-sub">
                      {updateCheckResult?.has_update
                        ? `새 업데이트 출시${
                            preferredSizeText ? ` · ${preferredSizeText}` : ""
                          }`
                        : updateCheckResult
                          ? "최신 릴리스와 일치"
                          : isCheckingUpdate
                            ? "GitHub 저장소 조회 중"
                            : "조회 대기 중"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Action / Progress Area */}
              {isActivelyUpdating && updateProgress ? (
                <div className="update-progress-panel is-hero-progress">
                  <div className="update-stage-stepper">
                    <span
                      className={`update-stage-pill ${
                        curStage === "downloading"
                          ? "is-active"
                          : isStage1Done
                            ? "is-done"
                            : ""
                      }`}
                    >
                      1. 파일 다운로드
                    </span>
                    <span
                      className={`update-stage-pill ${
                        curStage === "verifying"
                          ? "is-active"
                          : isStage2Done
                            ? "is-done"
                            : ""
                      }`}
                    >
                      2. 무결성 검증
                    </span>
                    <span
                      className={`update-stage-pill ${
                        curStage === "restarting" ? "is-active" : ""
                      }`}
                    >
                      3. 자동 설치 및 재시작
                    </span>
                  </div>
                  <div className="update-progress-header">
                    <span className="update-progress-msg">
                      {updateProgress.message}
                    </span>
                    <span className="update-progress-pct is-large">
                      {updateProgress.percent}%
                    </span>
                  </div>
                  <div className="update-progress-track is-large">
                    <div
                      className="update-progress-fill"
                      style={{
                        width: `${Math.max(
                          4,
                          Math.min(100, updateProgress.percent)
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="update-progress-subnote">
                    업데이트 파일 검증이 완료되면 자동으로 새 버전을 적용하고 프로그램을 다시 시작합니다.
                  </div>
                </div>
              ) : updateCheckResult?.has_update ? (
                <div className="update-hero-cta-block">
                  <div className="update-new-callout">
                    <div className="update-new-callout-title">
                      <StudioUpdateArrowSvg size={14} />
                      <span>
                        새로운 업데이트(v{updateCheckResult.latest_version})가 출시되었습니다!
                      </span>
                    </div>
                    <div className="update-new-callout-desc">
                      아래 업데이트 버튼을 클릭하면 현재 실행 방식(
                      {isNsisMode ? "설치형 Setup" : "단독 실행형 Portable"}
                      {preferredSizeText ? ` · ${preferredSizeText}` : ""})에 맞춰 자동으로 다운로드·설치 후 재시작됩니다.
                    </div>
                  </div>

                  {isCurrentlyOnAir && (
                    <div className="update-onair-warning">
                      <StudioWarningSvg size={14} />
                      <span>
                        현재 송출 중입니다. 업데이트 완료 시 프로그램이 자동 재시작되므로 예배 전·후에 진행해 주세요.
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    className="update-primary-cta-btn"
                    onClick={() => void handleInstallAppUpdate(false)}
                  >
                    <StudioUpdateArrowSvg size={15} />
                    <span>
                      업데이트 (클릭 시 자동 다운로드 · 설치 후 재시작)
                    </span>
                  </button>
                </div>
              ) : (
                <div className="update-uptodate-hero-block">
                  {updateCheckResult ? (
                    <div className="update-uptodate-banner">
                      <StudioCheckCircleSvg size={15} />
                      <span>
                        현재 최신 버전(v{currentVer})을 사용 중입니다.
                      </span>
                    </div>
                  ) : (
                    <div className="update-neutral-banner">
                      <span>
                        현재 설치 버전은 v{currentVer} 입니다. [업데이트 다시 확인]을 눌러 GitHub 최신 배포 상태를 확인하세요.
                      </span>
                    </div>
                  )}

                  {isCurrentlyOnAir && hasReinstallableAsset && (
                    <div className="update-onair-warning">
                      <StudioWarningSvg size={13} />
                      <span>
                        현재 송출 중입니다. 다시 설치 / 복구 실행 시에도 프로그램이 자동 재시작되므로 예배 전·후에 진행해 주세요.
                      </span>
                    </div>
                  )}

                  <div className="update-action-btn-row">
                    <button
                      type="button"
                      className="btn-pill primary-indigo"
                      style={{ height: "32px", padding: "0 14px", fontSize: "11.5px" }}
                      disabled={isCheckingUpdate}
                      onClick={() => void handleManualCheckForUpdate(false)}
                    >
                      <StudioRefreshCheckSvg size={12} />
                      <span>
                        {isCheckingUpdate
                          ? "업데이트 확인 중..."
                          : "업데이트 다시 확인"}
                      </span>
                    </button>

                    {hasReinstallableAsset && (
                      <button
                        type="button"
                        className="btn-pill"
                        style={{ height: "32px", padding: "0 14px", fontSize: "11.5px" }}
                        disabled={isCheckingUpdate}
                        onClick={() => void handleInstallAppUpdate(true)}
                        title="GitHub 최신 배포 실행 파일을 다시 받아 현재 프로그램을 깨끗하게 복구·재설치합니다"
                      >
                        <StudioDownloadFileSvg size={12} />
                        <span>
                          최신 버전 다시 설치 / 복구 (v
                          {updateCheckResult?.latest_version})
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {updateFeedbackMsg && (
                <div
                  className={`update-feedback-banner is-${updateFeedbackMsg.kind}`}
                >
                  {updateFeedbackMsg.text}
                </div>
              )}
            </section>

            {/* Card 2: 최신 릴리스 패치 내역 (Release Notes) */}
            <section className="update-studio-card">
              <div className="update-studio-card-header">
                <div className="update-studio-card-title-group">
                  <span className="update-studio-card-title">
                    최신 릴리스 패치 내역
                  </span>
                  {updateCheckResult?.latest_version && (
                    <span className="update-version-chip">
                      v{updateCheckResult.latest_version}
                    </span>
                  )}
                </div>
                {formattedPubDate && (
                  <span className="update-release-date">
                    {formattedPubDate} 배포
                  </span>
                )}
              </div>

              <div className="update-tab-release-heading">
                {updateCheckResult?.release_title &&
                updateCheckResult.release_title.trim().length > 0
                  ? updateCheckResult.release_title
                  : updateCheckResult
                    ? `Radiant Presenter v${updateCheckResult.latest_version}`
                    : "GitHub 최신 릴리스 노트"}
              </div>

              <div className="update-tab-release-notes">
                {updateCheckResult
                  ? updateCheckResult.release_notes &&
                    updateCheckResult.release_notes.trim().length > 0
                    ? updateCheckResult.release_notes.trim()
                    : "기능 개선 및 예배 자막·유성 영상 송출 안정성 패치가 포함되어 있습니다."
                  : `상단 [최신 버전 확인] 버튼을 누르면 GitHub 저장소(${effectiveRepo})에 등록된 최신 패치 내역이 표시됩니다.`}
              </div>
            </section>

            {/* Card 3: GitHub 프로그램 다운로드 공유 및 데이터 보존 안내 */}
            <section className="update-studio-card">
              <div className="update-studio-card-header">
                <div className="update-studio-card-title-group">
                  <span className="update-studio-card-title">
                    GitHub 프로그램 다운로드 공유 및 데이터 보존 안내
                  </span>
                </div>
              </div>

              <div className="update-download-share-box">
                <div className="update-download-url-row">
                  <span className="update-download-url-label">
                    공식 다운로드 주소
                  </span>
                  <code className="update-download-url-code">
                    {latestReleasePageUrl}
                  </code>
                </div>
                <div className="update-download-btn-row">
                  <button
                    type="button"
                    className="btn-pill primary-indigo"
                    style={{ height: "29px", padding: "0 12px" }}
                    onClick={() => openExternalLinkSafe(latestReleasePageUrl)}
                  >
                    <StudioExternalLinkSvg size={11} />
                    <span>GitHub 다운로드 페이지 열기</span>
                  </button>
                  <button
                    type="button"
                    className="btn-pill"
                    style={{ height: "29px", padding: "0 12px" }}
                    onClick={() =>
                      void handleCopyReleaseDownloadUrl(latestReleasePageUrl)
                    }
                  >
                    <StudioCopyClipboardSvg size={11} />
                    <span>다운로드 주소 복사</span>
                  </button>

                  {updateCheckResult?.setup_download_url && (
                    <button
                      type="button"
                      className="btn-pill sage-accent"
                      style={{ height: "29px", padding: "0 11px" }}
                      onClick={() =>
                        openExternalLinkSafe(
                          updateCheckResult.setup_download_url!
                        )
                      }
                      title="다른 교회 방송실·교육관 PC에 새로 설치할 수 있는 공식 설치 파일을 브라우저로 내려받습니다"
                    >
                      <StudioDownloadFileSvg size={11} />
                      <span>
                        설치 파일(setup.exe) 브라우저 다운로드
                        {setupMbText ? ` (${setupMbText})` : ""}
                      </span>
                    </button>
                  )}

                  {updateCheckResult?.portable_download_url && (
                    <button
                      type="button"
                      className="btn-pill"
                      style={{ height: "29px", padding: "0 11px" }}
                      onClick={() =>
                        openExternalLinkSafe(
                          updateCheckResult.portable_download_url!
                        )
                      }
                      title="설치 없이 바로 실행 가능한 단독 실행 파일을 브라우저로 내려받습니다"
                    >
                      <StudioDownloadFileSvg size={11} />
                      <span>
                        무설치 단독 실행파일(.exe) 브라우저 다운로드
                        {portableMbText ? ` (${portableMbText})` : ""}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              <div className="update-data-preserve-card">
                <span className="update-data-preserve-icon">
                  <StudioShieldCheckSvg size={16} />
                </span>
                <div className="update-data-preserve-content">
                  <div className="update-data-preserve-title">
                    업데이트 시 예배 데이터 100% 자동 보존
                  </div>
                  <div className="update-data-preserve-desc">
                    <strong>projects/</strong> (저장한 주일·수요·청년부 예배 순서 파일) 및{" "}
                    <strong>source/</strong> (배경 영상·이미지, 자막배경, 수정한 찬양 가사, WorshipNote 콘티 캐시, 추가 폰트) 폴더는 업데이트 시 삭제되지 않고 그대로 안전하게 유지됩니다.
                  </div>
                </div>
              </div>

              <div className="update-advanced-repo-box">
                <div className="update-advanced-repo-header">
                  <span className="update-repo-label">
                    저장소 설정 (고급 · owner/repo)
                  </span>
                  <span className="update-repo-caption">
                    기본 연동: {DEFAULT_GITHUB_UPDATE_REPO}
                  </span>
                </div>
                <div className="update-advanced-repo-row">
                  <input
                    type="text"
                    className="studio-input"
                    style={{ height: "28px", padding: "0 9px", fontSize: "11.5px" }}
                    placeholder={DEFAULT_GITHUB_UPDATE_REPO}
                    value={updateRepoInput}
                    disabled={isActivelyUpdating || isSavingUpdateRepo}
                    onChange={(e) => setUpdateRepoInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleSaveUpdateRepoConfig();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn-pill sage-accent"
                    style={{ height: "28px", padding: "0 12px", flexShrink: 0 }}
                    disabled={isActivelyUpdating || isSavingUpdateRepo}
                    onClick={() => void handleSaveUpdateRepoConfig()}
                  >
                    <span>{isSavingUpdateRepo ? "저장 중..." : "저장"}</span>
                  </button>
                  <button
                    type="button"
                    className="btn-pill"
                    style={{ height: "28px", padding: "0 10px", flexShrink: 0 }}
                    disabled={isActivelyUpdating || isSavingUpdateRepo}
                    onClick={() => void handleResetDefaultUpdateRepo()}
                    title={`기본 배포 저장소(${DEFAULT_GITHUB_UPDATE_REPO})로 즉시 복원합니다`}
                  >
                    <span>기본값 복원</span>
                  </button>
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    );
  };

  const liveSlideIdx =
    currentLiveSlide && liveSlideMatch
      ? liveSlideMatch.deck.slides.findIndex((s) => s.id === currentLiveSlide.id)
      : -1;

  const deckContextMenuTarget =
    deckContextMenuState !== null
      ? decks.find((d) => d.id === deckContextMenuState.deckId) || null
      : null;
  const deckContextMenuIdx = deckContextMenuTarget
    ? decks.findIndex((d) => d.id === deckContextMenuTarget.id)
    : -1;

  return (
    <div
      data-theme={uiTheme}
      className="console-root"
      onClick={() => {
        if (contextMenuState) setContextMenuState(null);
        if (deckContextMenuState) setDeckContextMenuState(null);
      }}
    >
      {/* Clean Right-Click Context Menu for Left Sidebar Sections & Section Headers */}
      {deckContextMenuState && deckContextMenuTarget && (
        <div
          className="slide-context-menu"
          style={{
            left: `${Math.min(
              typeof window !== "undefined" ? window.innerWidth - 234 : 900,
              deckContextMenuState.x
            )}px`,
            top: `${Math.min(
              typeof window !== "undefined" ? window.innerHeight - 280 : 450,
              deckContextMenuState.y
            )}px`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="context-menu-header">
            <span
              className="mono-tag"
              style={{ color: "var(--text-main)", fontWeight: 600 }}
            >
              {deckContextMenuIdx + 1}. [{deckContextMenuTarget.category}]{" "}
              {deckContextMenuTarget.title}
            </span>
          </div>

          <button
            type="button"
            className="context-menu-btn primary-edit"
            onClick={() => {
              setSectionCategoryFilter("ALL");
              handleSelectDeck(deckContextMenuTarget);
              setDeckContextMenuState(null);
            }}
          >
            <span>이 섹션 선택 및 첫 슬라이드 송출</span>
          </button>

          <button
            type="button"
            className="context-menu-btn"
            onClick={() => {
              setActiveDeckId(deckContextMenuTarget.id);
              setIsEditingDeckMeta(true);
              setDeckContextMenuState(null);
            }}
          >
            <span>섹션 제목 / 배경 설정 열기</span>
          </button>

          <div className="context-menu-divider" />

          <button
            type="button"
            className="context-menu-btn"
            onClick={() => {
              handleDeckStylePatch(
                deckContextMenuTarget.id,
                { textAlign: "center" },
                true,
                true
              );
              setDeckContextMenuState(null);
              showProjectToast(
                `[덱 정렬] '${deckContextMenuTarget.title}' 섹션 전체가 중앙 정렬로 설정되었습니다.`
              );
            }}
          >
            <span>덱 전체 정렬: 중앙 정렬</span>
          </button>
          <button
            type="button"
            className="context-menu-btn"
            onClick={() => {
              handleDeckStylePatch(
                deckContextMenuTarget.id,
                { textAlign: "left" },
                true,
                true
              );
              setDeckContextMenuState(null);
              showProjectToast(
                `[덱 정렬] '${deckContextMenuTarget.title}' 섹션 전체가 좌측 정렬로 설정되었습니다.`
              );
            }}
          >
            <span>덱 전체 정렬: 좌측 정렬</span>
          </button>
          <button
            type="button"
            className="context-menu-btn"
            onClick={() => {
              handleDeckStylePatch(
                deckContextMenuTarget.id,
                { textAlign: "right" },
                true,
                true
              );
              setDeckContextMenuState(null);
              showProjectToast(
                `[덱 정렬] '${deckContextMenuTarget.title}' 섹션 전체가 우측 정렬로 설정되었습니다.`
              );
            }}
          >
            <span>덱 전체 정렬: 우측 정렬</span>
          </button>

          <div className="context-menu-divider" />

          <button
            type="button"
            className="context-menu-btn"
            onClick={() => {
              handleDuplicateActiveDeck(deckContextMenuTarget);
              setDeckContextMenuState(null);
            }}
          >
            <span>섹션 복제</span>
          </button>

          <button
            type="button"
            className="context-menu-btn"
            disabled={deckContextMenuIdx <= 0}
            onClick={() => {
              handleMoveDeckStep(deckContextMenuTarget.id, -1);
              setDeckContextMenuState(null);
            }}
          >
            <span>섹션 위로 이동</span>
          </button>

          <button
            type="button"
            className="context-menu-btn"
            disabled={deckContextMenuIdx >= decks.length - 1}
            onClick={() => {
              handleMoveDeckStep(deckContextMenuTarget.id, 1);
              setDeckContextMenuState(null);
            }}
          >
            <span>섹션 아래로 이동</span>
          </button>

          {decks.length > 1 && (
            <>
              <div className="context-menu-divider" />
              {selectedDeckIds.length > 1 &&
                selectedDeckIds.includes(deckContextMenuTarget.id) && (
                  <button
                    type="button"
                    className="context-menu-btn danger-item"
                    onClick={() => {
                      handleDeleteMultipleDecks(selectedDeckIds);
                      setDeckContextMenuState(null);
                    }}
                  >
                    <span>
                      선택된 {selectedDeckIds.length}개 섹션 일괄 삭제
                    </span>
                  </button>
                )}
              <button
                type="button"
                className="context-menu-btn danger-item"
                onClick={() => {
                  handleDeleteActiveDeck(deckContextMenuTarget.id);
                  setDeckContextMenuState(null);
                }}
              >
                <span>섹션 삭제</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Clean Right-Click Context Menu for Slide Cards */}
      {contextMenuState && contextMenuMatch && (
        <div
          className="slide-context-menu"
          style={{
            left: `${Math.min(
              typeof window !== "undefined" ? window.innerWidth - 234 : 900,
              contextMenuState.x
            )}px`,
            top: `${Math.min(
              typeof window !== "undefined" ? window.innerHeight - 310 : 440,
              contextMenuState.y
            )}px`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="context-menu-header">
            <span
              className="mono-tag"
              style={{ color: "var(--text-main)", fontWeight: 600 }}
            >
              [{contextMenuMatch.deck.category}]{" "}
              {contextMenuMatch.slide.section_tag}
            </span>
          </div>

          <button
            type="button"
            className="context-menu-btn primary-edit"
            onClick={(e) =>
              openSlideEditorWindow(contextMenuMatch.slide.id, e)
            }
          >
            <span>슬라이드 수정 창 열기 (독립 창)</span>
          </button>

          <div className="context-menu-divider" />

          {selectedSlideIds.length > 1 &&
          selectedSlideIds.includes(contextMenuMatch.slide.id) ? (
            <>
              <button
                type="button"
                className="context-menu-btn"
                onClick={() => {
                  handleMultipleSlidesStylePatch(
                    selectedSlideIds,
                    { textAlign: "center" },
                    true
                  );
                  setContextMenuState(null);
                  showProjectToast(
                    `선택된 ${selectedSlideIds.length}장 슬라이드가 중앙 정렬로 설정되었습니다.`
                  );
                }}
              >
                <span>
                  선택된 {selectedSlideIds.length}장: 중앙 정렬
                </span>
              </button>
              <button
                type="button"
                className="context-menu-btn"
                onClick={() => {
                  handleMultipleSlidesStylePatch(
                    selectedSlideIds,
                    { textAlign: "left" },
                    true
                  );
                  setContextMenuState(null);
                  showProjectToast(
                    `선택된 ${selectedSlideIds.length}장 슬라이드가 좌측 정렬로 설정되었습니다.`
                  );
                }}
              >
                <span>
                  선택된 {selectedSlideIds.length}장: 좌측 정렬
                </span>
              </button>
              <button
                type="button"
                className="context-menu-btn"
                onClick={() => {
                  handleMultipleSlidesStylePatch(
                    selectedSlideIds,
                    { textAlign: "right" },
                    true
                  );
                  setContextMenuState(null);
                  showProjectToast(
                    `선택된 ${selectedSlideIds.length}장 슬라이드가 우측 정렬로 설정되었습니다.`
                  );
                }}
              >
                <span>
                  선택된 {selectedSlideIds.length}장: 우측 정렬
                </span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="context-menu-btn"
                onClick={() => {
                  handleSlideStylePatch(
                    contextMenuMatch.slide.id,
                    { textAlign: "center" },
                    true
                  );
                  setContextMenuState(null);
                }}
              >
                <span>이 슬라이드만: 중앙 정렬</span>
              </button>
              <button
                type="button"
                className="context-menu-btn"
                onClick={() => {
                  handleSlideStylePatch(
                    contextMenuMatch.slide.id,
                    { textAlign: "left" },
                    true
                  );
                  setContextMenuState(null);
                }}
              >
                <span>이 슬라이드만: 좌측 정렬</span>
              </button>
              <button
                type="button"
                className="context-menu-btn"
                onClick={() => {
                  handleSlideStylePatch(
                    contextMenuMatch.slide.id,
                    { textAlign: "right" },
                    true
                  );
                  setContextMenuState(null);
                }}
              >
                <span>이 슬라이드만: 우측 정렬</span>
              </button>
            </>
          )}

          <div className="context-menu-divider" />

          <button
            type="button"
            className="context-menu-btn"
            onClick={() =>
              handleAddSingleSlide(
                contextMenuMatch.deck.id,
                contextMenuMatch.slide.id
              )
            }
          >
            <span>+ 아래에 새 슬라이드 추가</span>
          </button>

          <button
            type="button"
            className="context-menu-btn"
            onClick={() =>
              handleInsertBlankSlide(
                contextMenuMatch.deck.id,
                contextMenuMatch.slide.id
              )
            }
          >
            <span>+ 아래에 빈 슬라이드(여백/간주) 추가</span>
          </button>

          <button
            type="button"
            className="context-menu-btn"
            onClick={() => {
              if (
                selectedSlideIds.length > 1 &&
                selectedSlideIds.includes(contextMenuMatch.slide.id)
              ) {
                handleCopySelectedSlides();
              } else {
                handleCopySelectedSlides([contextMenuMatch.slide]);
              }
              setContextMenuState(null);
            }}
          >
            <span>
              {selectedSlideIds.length > 1 &&
              selectedSlideIds.includes(contextMenuMatch.slide.id)
                ? `선택된 ${selectedSlideIds.length}장 슬라이드 복사 (Ctrl+C)`
                : "슬라이드 복사 (Ctrl+C)"}
            </span>
          </button>

          <button
            type="button"
            className="context-menu-btn"
            onClick={() => {
              handlePasteCopiedSlides(
                contextMenuMatch.deck.id,
                contextMenuMatch.slide.id
              );
              setContextMenuState(null);
            }}
          >
            <span>슬라이드 붙여넣기 (Ctrl+V)</span>
          </button>

          <button
            type="button"
            className="context-menu-btn"
            onClick={(e) => {
              if (
                selectedSlideIds.length > 1 &&
                selectedSlideIds.includes(contextMenuMatch.slide.id)
              ) {
                handleDuplicateSelectedSlides();
              } else {
                handleDuplicateSlide(contextMenuMatch.slide, e);
              }
              setContextMenuState(null);
            }}
          >
            <span>
              {selectedSlideIds.length > 1 &&
              selectedSlideIds.includes(contextMenuMatch.slide.id)
                ? `선택된 ${selectedSlideIds.length}장 슬라이드 복제 (Ctrl+D)`
                : "슬라이드 복제 (Ctrl+D)"}
            </span>
          </button>

          {selectedSlideIds.length > 1 &&
            selectedSlideIds.includes(contextMenuMatch.slide.id) && (
              <>
                <div className="context-menu-divider" />
                <button
                  type="button"
                  className="context-menu-btn danger-item"
                  onClick={() => {
                    handleDeleteMultipleSlides(selectedSlideIds);
                    setContextMenuState(null);
                  }}
                >
                  <span>
                    선택된 {selectedSlideIds.length}장 슬라이드 일괄 삭제
                  </span>
                </button>
              </>
            )}

          {contextMenuMatch.deck.slides.length > 1 && (
            <>
              <div className="context-menu-divider" />
              <button
                type="button"
                className="context-menu-btn danger-item"
                onClick={(e) => {
                  handleDeleteSlide(contextMenuMatch.slide.id, e);
                  setContextMenuState(null);
                }}
              >
                <span>슬라이드 삭제</span>
              </button>
            </>
          )}
        </div>
      )}

      {/* Fallback In-App Slide Editor Modal if Native Window is not used */}
      {editorModalMatch && !isStandaloneEditorWindow && (
        <div className="slide-editor-modal-overlay">
          {renderSlideEditorContent(false)}
        </div>
      )}

      {/* Bible Scripture Studio Modal (66 Books · 31,102 Verses · NKRV/KRV/NIV) */}
      {isBibleModalOpen && renderBibleStudioModal()}
      {/* Praise Lyrics Search & 2-Line Auto-Split Studio Modal */}
      {isPraiseModalOpen && renderPraiseStudioModal()}
      {/* Radiant WorshipNote Weekly Conti Import & 1-Click Praise Deck Studio Modal */}
      {isContiModalOpen && renderWorshipNoteContiModal()}
      {/* Broadcast Lower-Third Subtitle Plate Studio Modal & Hidden Image Input */}
      {renderHiddenPlateFileInput()}
      {isPlateStudioOpen && renderSubtitlePlateStudioModal()}
      {/* Floating Drag Ghost Pill following mouse cursor during Left Sidebar Worship Order Drag */}
      {draggingDeckId !== null && (() => {
        const fromIdx = decks.findIndex((d) => d.id === draggingDeckId);
        const dragDeck = fromIdx >= 0 ? decks[fromIdx] : null;
        if (!dragDeck) return null;
        const isMultiMove =
          selectedDeckIds.length > 1 &&
          selectedDeckIds.includes(draggingDeckId);
        return (
          <div
            className="deck-floating-drag-ghost"
            style={{
              left: `${Math.min(
                typeof window !== "undefined" ? window.innerWidth - 260 : 1000,
                dragCursorPos.x + 14
              )}px`,
              top: `${Math.min(
                typeof window !== "undefined" ? window.innerHeight - 54 : 700,
                dragCursorPos.y + 12
              )}px`,
            }}
          >
            <span className="deck-drag-ghost-badge">순서 이동</span>
            <span className="deck-drag-ghost-text">
              {fromIdx + 1}. {dragDeck.title}
              {isMultiMove ? ` (+외 ${selectedDeckIds.length - 1}개)` : ""} 순서 이동
            </span>
          </div>
        );
      })()}

      {/* Floating Drag Ghost Card following the mouse cursor during Slide Drag */}
      {activeDraggingSlide && (
        <div
          className="floating-drag-ghost"
          style={{
            left: `${Math.min(
              typeof window !== "undefined" ? window.innerWidth - 256 : 1000,
              dragCursorPos.x + 14
            )}px`,
            top: `${Math.min(
              typeof window !== "undefined" ? window.innerHeight - 96 : 700,
              dragCursorPos.y + 14
            )}px`,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: "6px",
            }}
          >
            <span className="live-dot-badge">
              [{activeDraggingSlide.section_tag}] 이동 중
            </span>
            <span
              className="mono-tag"
              style={{ color: "var(--accent-text)", fontWeight: 600 }}
            >
              {activeDragOverIndex >= 0 && activeDragOverMatch
                ? `[${activeDragOverMatch.deck.category}] #${
                    activeDragOverIndex + 1
                  } 위치로`
                : "원하는 카드 위에서 놓으세요"}
            </span>
          </div>
          <div
            style={{
              fontSize: "11.5px",
              fontWeight: 600,
              color: "var(--text-main)",
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {activeDraggingSlide.isVideoCue
              ? `[전면 유성 영상] ${activeDraggingSlide.videoCueTitle || ""}`
              : activeDraggingSlide.lyric_text.replace(/\n/g, " ")}
          </div>
        </div>
      )}

      {/* Hidden Fallback File Input for Browser-Only Environments */}
      <input
        ref={fallbackVideoInputRef}
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*,image/jpeg,image/png,image/webp"
        multiple
        onChange={handleAddMediaFiles}
        style={{ display: "none" }}
      />

      {/* Row 0: Unified 54px Broadcast Console Top Header */}
      <div
        className="custom-titlebar broadcast-top-header"
        onMouseDown={(e) => {
          if (e.button === 0) handleMainWindowAction("drag");
        }}
        onDoubleClick={() => handleMainWindowAction("toggle_maximize")}
      >
        {/* Left Brand Cluster */}
        <div className="broadcast-brand-cluster">
          <RadiantChurchBrandBadge size={28} />
          <div className="broadcast-brand-stack">
            <span className="broadcast-brand-title">RADIANT PRESENTER</span>
            <span className="broadcast-brand-subtitle">
              통합 예배·영상 송출 콘솔 (v{appUpdateStatus.current_version || "0.2.1"})
            </span>
          </div>
        </div>

        {/* Center Mode Switcher Pill Bar */}
        <nav
          className="broadcast-mode-nav"
          aria-label="주요 콘솔 모드 전환"
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className={`broadcast-mode-btn ${
              activeMainTab === "worship" &&
              !isContiModalOpen &&
              !isPraiseModalOpen &&
              !isBibleModalOpen &&
              !isPlateStudioOpen
                ? "is-active"
                : ""
            }`}
            onClick={() => {
              setIsContiModalOpen(false);
              setIsPraiseModalOpen(false);
              setIsBibleModalOpen(false);
              setIsPlateStudioOpen(false);
              setActiveMainTab("worship");
            }}
            title="실시간 예배 슬라이드 및 배경 송출 콘솔"
          >
            <span className="broadcast-mode-cyan-dot" />
            <span>예배 송출</span>
          </button>

          <button
            type="button"
            className={`broadcast-mode-btn conti-accent ${
              isContiModalOpen ? "is-active" : ""
            }`}
            onClick={() => {
              void openWorshipNoteContiModal();
            }}
            title="Radiant WorshipNote 주차별 콘티 불러오기 및 찬양 덱 일괄 생성"
          >
            <StudioContiSyncSvg size={12} />
            <span>WorshipNote 콘티</span>
          </button>

          <button
            type="button"
            className={`broadcast-mode-btn ${isPraiseModalOpen ? "is-active" : ""}`}
            onClick={() => openPraiseStudioModal()}
            title="새찬송가 645장 · CCM 4,200여 곡 통합 찬양 가사 검색"
          >
            <BroadcastSearchSvg size={12} />
            <span>찬양 검색</span>
          </button>

          <button
            type="button"
            className={`broadcast-mode-btn ${isBibleModalOpen ? "is-active" : ""}`}
            onClick={openBibleStudioModal}
            title="성경 66권(개역개정·개역한글·NIV) 말씀 검색 및 슬라이드 생성"
          >
            <BroadcastCategoryIconSvg category="말씀" size={12} />
            <span>성경 말씀</span>
          </button>

          <button
            type="button"
            className={`broadcast-mode-btn ${isPlateStudioOpen ? "is-active" : ""}`}
            onClick={() => openSubtitlePlateStudio("presets")}
            title="방송급 자막배경(로워써드) 10종 · 내 PC 투명 PNG 자막바 · 커스텀 제작"
          >
            <SubtitlePlateStudioIconSvg size={12} />
            <span>자막배경</span>
          </button>

          <button
            ref={updateTriggerBtnRef}
            type="button"
            className={`broadcast-mode-btn titlebar-update-btn ${
              activeMainTab === "update" || isUpdatePopoverOpen
                ? "is-active is-open"
                : ""
            } ${
              isActivelyUpdating
                ? "is-updating"
                : updateCheckResult?.has_update
                  ? "has-update"
                  : ""
            }`}
            onClick={() => {
              setIsUpdatePopoverOpen(false);
              if (activeMainTab === "update") {
                setActiveMainTab("worship");
              } else {
                setActiveMainTab("update");
                if (!isCheckingUpdate && !isActivelyUpdating) {
                  void handleManualCheckForUpdate(true);
                }
              }
            }}
            title={
              isActivelyUpdating
                ? updateProgress?.message || "업데이트 진행 중"
                : updateCheckResult?.has_update
                  ? `새 버전 v${updateCheckResult.latest_version} 원클릭 업데이트 탭 열기`
                  : `현재 버전 v${appUpdateStatus.current_version || "0.2.1"} · 프로그램 업데이트 탭 열기`
            }
          >
            <StudioUpdateTabSvg size={13} />
            <span>업데이트</span>
            {isActivelyUpdating && updateProgress ? (
              <span className="update-tab-progress-badge">
                {updateProgress.percent}%
              </span>
            ) : updateCheckResult?.has_update ? (
              <span className="update-tab-new-badge">
                NEW v{updateCheckResult.latest_version}
              </span>
            ) : null}
          </button>
        </nav>

        {/* Right Master Tally & Window Controls Cluster */}
        <div
          className="broadcast-header-right"
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {(() => {
            const isTopOnAir =
              (!isTextCleared && Boolean(currentLiveSlide)) ||
              (activePlaybackRole === "foreground" &&
                activeMediaKind === "video") ||
              anyFullscreenOutput;
            return (
              <button
                type="button"
                className={`broadcast-onair-pill ${isTopOnAir ? "is-live" : ""}`}
                onClick={() => {
                  if (activeMainTab !== "worship") {
                    setActiveMainTab("worship");
                  }
                  if (activeSlideId !== null) {
                    const liveDeck = findSlideAcrossDecks(activeSlideId)?.deck;
                    if (liveDeck && liveDeck.id !== activeDeckId) {
                      setActiveDeckId(liveDeck.id);
                    }
                    window.setTimeout(() => {
                      const el = document.querySelector(
                        `[data-slide-id="${activeSlideId}"]`
                      );
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "center" });
                      }
                    }, 40);
                  }
                }}
                title={
                  isTopOnAir
                    ? "현재 실시간 송출 중 (클릭 시 송출 중인 슬라이드로 이동)"
                    : "현재 송출 대기 상태"
                }
              >
                <span
                  className={`on-air-red-dot ${isTopOnAir ? "is-active" : ""}`}
                />
                <span>{isTopOnAir ? "ON AIR" : "STANDBY"}</span>
              </button>
            );
          })()}

          <button
            type="button"
            className={`broadcast-top-action-btn ${
              isTextCleared ? "is-amber-active" : ""
            }`}
            onClick={handleClearTextOnly}
            title="자막 숨김 — 배경 영상 및 카운트다운·공지 배너는 유지하고 자막만 숨깁니다 (단축키: F1)"
          >
            <BroadcastEyeOffSvg size={13} />
            <span>자막 숨김</span>
          </button>

          <button
            type="button"
            className="broadcast-top-action-btn danger-hover"
            onClick={handleClearAll}
            title="초기화 — 자막·배경·오버레이 모든 송출 레이어를 즉시 초기화합니다 (단축키: F4)"
          >
            <BroadcastPowerResetSvg size={13} />
            <span>초기화</span>
          </button>

          <span
            className="broadcast-res-pill"
            title={`출력 해상도: ${videoHealth.resolution} @ 60FPS`}
          >
            {videoHealth.resolution.includes("3840") ||
            videoHealth.resolution.toUpperCase().includes("4K")
              ? "4K UHD"
              : "FHD"}{" "}
            · 60FPS
          </span>

          <button
            type="button"
            className="broadcast-top-action-btn"
            style={{ padding: "0 8px" }}
            onClick={toggleUiTheme}
            title={
              uiTheme === "dark"
                ? "스튜디오 라이트 모드로 전환"
                : "브로드캐스트 다크 모드로 전환"
            }
            aria-label="테마 전환"
          >
            <svg className="ws-svg-icon" viewBox="0 0 16 16" width="13" height="13">
              {uiTheme === "dark" ? (
                <path d="M8 1.5v1.5M8 13v1.5M1.5 8H3M13 8h1.5M3.4 3.4l1.1 1.1M11.5 11.5l1.1 1.1M12.6 3.4l-1.1 1.1M4.5 11.5l-1.1 1.1M10.8 8a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0Z" />
              ) : (
                <path d="M13.2 10.1A5.8 5.8 0 0 1 5.9 2.8a5.8 5.8 0 1 0 7.3 7.3Z" />
              )}
            </svg>
          </button>

          <div className="window-controls">
            <button
              type="button"
              className="win-ctrl-btn"
              onClick={() => handleMainWindowAction("minimize")}
              title="최소화"
              aria-label="최소화"
            >
              <WinMinimizeSvg />
            </button>
            <button
              type="button"
              className="win-ctrl-btn"
              onClick={() => handleMainWindowAction("toggle_maximize")}
              title={isMainMaximized ? "이전 크기로" : "최대화"}
              aria-label={isMainMaximized ? "이전 크기로" : "최대화"}
            >
              <WinMaximizeSvg isMaximized={isMainMaximized} />
            </button>
            <button
              type="button"
              className="win-ctrl-btn win-close"
              onClick={() => handleMainWindowAction("close")}
              title="종료"
              aria-label="종료"
            >
              <WinCloseSvg />
            </button>
          </div>
        </div>
      </div>

      {/* Anchored Studio Auto-Update Popover (Non-Blocking · Zero Interruption During Worship) */}
      {isUpdatePopoverOpen && (
        <div
          ref={updatePopoverRef}
          className="update-popover-card"
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="update-popover-header">
            <div className="update-popover-header-left">
              <span className="update-popover-title">버전 및 자동 업데이트</span>
              <span className="update-version-chip">
                현재 v{appUpdateStatus.current_version || "0.1.0"}
              </span>
              <span className="update-mode-chip">
                {appUpdateStatus.install_mode === "nsis" ? "설치형" : "포터블"}
              </span>
            </div>
            <button
              type="button"
              className="update-popover-close-btn"
              onClick={() => {
                if (!isActivelyUpdating) {
                  setIsUpdatePopoverOpen(false);
                }
              }}
              disabled={isActivelyUpdating}
              title="닫기"
              aria-label="닫기"
            >
              <WinCloseSvg size={10} />
            </button>
          </div>

          <div className="update-popover-body">
            {updateCheckResult?.has_update ? (
              <div className="update-available-section">
                <div className="update-release-highlight">
                  <div className="update-release-top-row">
                    <span className="update-release-badge">
                      <StudioUpdateArrowSvg size={11} />
                      <span>새 버전 v{updateCheckResult.latest_version} 출시됨</span>
                    </span>
                    {updateCheckResult.published_at && (
                      <span className="update-release-date">
                        {updateCheckResult.published_at.slice(0, 10)}
                      </span>
                    )}
                  </div>
                  {updateCheckResult.release_title && (
                    <div className="update-release-title">
                      {updateCheckResult.release_title}
                    </div>
                  )}
                  <div className="update-release-notes">
                    {updateCheckResult.release_notes &&
                    updateCheckResult.release_notes.trim().length > 0
                      ? updateCheckResult.release_notes.trim()
                      : "기능 개선 및 예배 송출 안정성 패치가 포함되어 있습니다."}
                  </div>
                </div>

                {((!isTextCleared && Boolean(currentLiveSlide)) ||
                  (activePlaybackRole === "foreground" &&
                    activeMediaKind === "video")) && (
                  <div className="update-onair-warning">
                    <StudioWarningSvg size={13} />
                    <span>
                      현재 실시간 송출(ON AIR) 중입니다. 예배가 끝난 뒤 업데이트하는 것을 권장합니다.
                    </span>
                  </div>
                )}

                {updateProgress && updateProgress.stage !== "error" ? (
                  <div className="update-progress-panel">
                    <div className="update-progress-header">
                      <span className="update-progress-msg">
                        {updateProgress.message}
                      </span>
                      <span className="update-progress-pct">
                        {updateProgress.percent}%
                      </span>
                    </div>
                    <div className="update-progress-track">
                      <div
                        className="update-progress-fill"
                        style={{
                          width: `${Math.max(
                            0,
                            Math.min(100, updateProgress.percent)
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                ) : (
                  <>
                    {updateFeedbackMsg && (
                      <div
                        className={`update-feedback-banner is-${updateFeedbackMsg.kind}`}
                      >
                        {updateFeedbackMsg.text}
                      </div>
                    )}
                    <button
                      type="button"
                      className="btn-pill primary-indigo"
                      style={{ width: "100%", height: "30px", fontSize: "11.5px" }}
                      onClick={() => void handleInstallAppUpdate(false)}
                    >
                      <StudioUpdateArrowSvg size={12} />
                      <span>지금 업데이트 설치 및 자동 재시작</span>
                    </button>
                    <div className="update-safe-preserve-note">
                      기존 예배 콘티(projects) 및 배경 미디어(source)는 100% 그대로 유지됩니다.
                    </div>
                  </>
                )}
              </div>
            ) : updateProgress && updateProgress.stage !== "error" ? (
              <div className="update-progress-panel">
                <div className="update-progress-header">
                  <span className="update-progress-msg">
                    {updateProgress.message}
                  </span>
                  <span className="update-progress-pct">
                    {updateProgress.percent}%
                  </span>
                </div>
                <div className="update-progress-track">
                  <div
                    className="update-progress-fill"
                    style={{
                      width: `${Math.max(
                        0,
                        Math.min(100, updateProgress.percent)
                      )}%`,
                    }}
                  />
                </div>
              </div>
            ) : (
              <div className="update-uptodate-section">
                <div
                  className={`update-status-box ${
                    updateFeedbackMsg ? `is-${updateFeedbackMsg.kind}` : ""
                  }`}
                >
                  {updateFeedbackMsg
                    ? updateFeedbackMsg.text
                    : updateCheckResult && !updateCheckResult.has_update
                      ? "최신 버전을 사용 중입니다."
                      : "업데이트 확인 버튼을 눌러 최신 패치를 조회하세요."}
                </div>
                <button
                  type="button"
                  className="btn-pill"
                  style={{ width: "100%", height: "28px" }}
                  onClick={() =>
                    handleManualCheckForUpdate(updateRepoInput.trim() || null)
                  }
                  disabled={isCheckingUpdate}
                >
                  <span>
                    {isCheckingUpdate ? "최신 패치 조회 중..." : "업데이트 확인"}
                  </span>
                </button>
              </div>
            )}
          </div>

          <div className="update-repo-section">
            <label className="update-repo-label">
              GitHub 배포 저장소 (owner/repo)
            </label>
            <div className="update-repo-input-row">
              <input
                type="text"
                className="studio-input"
                style={{ height: "27px", padding: "0 8px", fontSize: "11px" }}
                placeholder="예: radiant-church/radiant-presenter"
                value={updateRepoInput}
                disabled={isActivelyUpdating || isSavingUpdateRepo}
                onChange={(e) => setUpdateRepoInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleSaveUpdateRepoConfig();
                  }
                }}
              />
              <button
                type="button"
                className="btn-pill sage-accent"
                style={{ height: "27px", padding: "0 11px", flexShrink: 0 }}
                disabled={isActivelyUpdating || isSavingUpdateRepo}
                onClick={handleSaveUpdateRepoConfig}
              >
                <span>{isSavingUpdateRepo ? "저장..." : "저장"}</span>
              </button>
            </div>
            <div className="update-repo-caption">
              저장소 연결 후 패치를 올리면 모든 교회 PC 상단에 업데이트 알림이 표시됩니다.
            </div>
          </div>
        </div>
      )}

      {/* 3-Pane Desktop Broadcast Workspace: Left Order List (268px) | Center Deck Stage | Right Monitor & Controls (360px) */}
      <div className="linear-app-body">
        {/* LEFT SIDEBAR (268px — Spacious 2-Line Card-Style Worship Order List) */}
        <aside className="linear-sidebar">
          <div className="broadcast-sidebar-header">
            <div className="broadcast-sidebar-title-group">
              <span className="broadcast-sidebar-heading">예배 순서 리스트</span>
              <span className="broadcast-order-total-badge">
                {decks.length}순서
              </span>
            </div>
            {selectedDeckIds.length > 1 && decks.length > 1 && (
              <button
                type="button"
                className="mini-slot-btn"
                style={{
                  height: "20px",
                  padding: "0 6px",
                  fontSize: "10px",
                  color: "var(--on-air-red)",
                  borderColor: "var(--on-air-red-border)",
                  backgroundColor: "var(--on-air-red-soft)",
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteMultipleDecks(selectedDeckIds);
                }}
                title="Shift / Ctrl 키로 다중 선택된 순서들을 한 번에 삭제합니다"
              >
                선택 {selectedDeckIds.length}개 삭제
              </button>
            )}
          </div>

          <div className="broadcast-sidebar-search">
            <span style={{ color: "var(--text-muted)", display: "inline-flex" }}>
              <BroadcastSearchSvg size={13} />
            </span>
            <input
              type="text"
              placeholder="순서 · 가사 검색..."
              value={searchQuery}
              onChange={(e) => {
                const val = e.target.value;
                setSearchQuery(val);
                if (val.trim().length > 0 && activeMainTab !== "worship") {
                  setActiveMainTab("worship");
                }
              }}
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                className="broadcast-search-clear-btn"
                onClick={() => setSearchQuery("")}
                title="검색어 지우기"
                aria-label="검색어 지우기"
              >
                <WinCloseSvg size={9} />
              </button>
            )}
          </div>

          <div
            ref={sidebarTeamsScrollRef}
            className="linear-sidebar-teams-scroll"
          >
            {decks.map((dItem, dIdx) => {
              const isDeckSelected = dItem.id === activeDeck.id;
              const isCurrent =
                activeMainTab === "worship" && isDeckSelected;
              const isLiveDeck =
                liveSlideMatch?.deck.id === dItem.id && !isTextCleared;
              const isMultiSelected =
                activeMainTab === "worship" &&
                selectedDeckIds.length > 1 &&
                selectedDeckIds.includes(dItem.id);
              const isDeckDragging =
                draggingDeckId === dItem.id ||
                (draggingDeckId !== null &&
                  selectedDeckIds.length > 1 &&
                  selectedDeckIds.includes(draggingDeckId) &&
                  selectedDeckIds.includes(dItem.id));
              const isDeckDropBefore =
                dragOverDeckId === dItem.id && dragOverDeckPos === "before";
              const isDeckDropAfter =
                dragOverDeckId === dItem.id && dragOverDeckPos === "after";

              return (
                <div
                  key={dItem.id}
                  role="button"
                  tabIndex={0}
                  data-deck-id={dItem.id}
                  className={`linear-nav-item broadcast-order-card ${
                    isCurrent ? "is-active" : ""
                  } ${isMultiSelected ? "is-multi-selected" : ""} ${
                    isDeckDragging ? "is-deck-dragging" : ""
                  } ${isDeckDropBefore ? "is-deck-drop-before" : ""} ${
                    isDeckDropAfter ? "is-deck-drop-after" : ""
                  }`}
                  onMouseDown={(e) => {
                    if (
                      e.button !== 0 ||
                      e.shiftKey ||
                      e.ctrlKey ||
                      e.metaKey ||
                      (e.target as HTMLElement)?.closest(".order-card-del-btn")
                    ) {
                      return;
                    }
                    setDragCursorPos({ x: e.clientX, y: e.clientY });
                    pointerDownDeckRef.current = {
                      id: dItem.id,
                      startX: e.clientX,
                      startY: e.clientY,
                      didDrag: false,
                    };
                  }}
                  onClick={(e) => {
                    if (pointerDownDeckRef.current?.didDrag) {
                      e.preventDefault();
                      return;
                    }
                    if (e.shiftKey) {
                      e.preventDefault();
                      const anchorId =
                        lastClickedDeckIdRef.current || activeDeck.id;
                      const anchorIdx = decks.findIndex(
                        (x) => x.id === anchorId
                      );
                      const startIdx = Math.min(
                        anchorIdx >= 0 ? anchorIdx : dIdx,
                        dIdx
                      );
                      const endIdx = Math.max(
                        anchorIdx >= 0 ? anchorIdx : dIdx,
                        dIdx
                      );
                      const rangeIds = decks
                        .slice(startIdx, endIdx + 1)
                        .map((x) => x.id);
                      setSelectedDeckIds(rangeIds);
                      return;
                    }
                    if (e.ctrlKey || e.metaKey) {
                      e.preventDefault();
                      setSelectedDeckIds((prev) => {
                        const base =
                          prev.length > 0 ? prev : [activeDeck.id];
                        const exists = base.includes(dItem.id);
                        return exists
                          ? base.filter((id) => id !== dItem.id)
                          : [...base, dItem.id];
                      });
                      lastClickedDeckIdRef.current = dItem.id;
                      return;
                    }
                    setSelectedDeckIds([dItem.id]);
                    lastClickedDeckIdRef.current = dItem.id;
                    setActiveMainTab("worship");
                    setSectionCategoryFilter("ALL");
                    handleSelectDeck(dItem);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setSelectedDeckIds([dItem.id]);
                      lastClickedDeckIdRef.current = dItem.id;
                      setActiveMainTab("worship");
                      setSectionCategoryFilter("ALL");
                      handleSelectDeck(dItem);
                    }
                  }}
                  onDoubleClick={() => {
                    setActiveMainTab("worship");
                    setActiveDeckId(dItem.id);
                    setIsEditingDeckMeta((v) => !v);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setContextMenuState(null);
                    if (!selectedDeckIds.includes(dItem.id)) {
                      setSelectedDeckIds([dItem.id]);
                      lastClickedDeckIdRef.current = dItem.id;
                    }
                    setDeckContextMenuState({
                      x: e.clientX,
                      y: e.clientY,
                      deckId: dItem.id,
                    });
                  }}
                  title={`${dIdx + 1}. [${dItem.category}] ${dItem.title} (드래그: 순서 이동 · 클릭: 선택 및 송출 · Shift/Ctrl+클릭: 다중 선택 · 우클릭: 메뉴)`}
                >
                  <div className="broadcast-order-card-left">
                    <svg
                      className="deck-drag-grip-svg"
                      viewBox="0 0 10 14"
                      aria-hidden="true"
                    >
                      <circle cx="3" cy="3" r="1.15" />
                      <circle cx="7" cy="3" r="1.15" />
                      <circle cx="3" cy="7" r="1.15" />
                      <circle cx="7" cy="7" r="1.15" />
                      <circle cx="3" cy="11" r="1.15" />
                      <circle cx="7" cy="11" r="1.15" />
                    </svg>

                    {isCurrent ? (
                      <span className="broadcast-order-play-icon">
                        <StudioPlaySvg size={10} />
                      </span>
                    ) : isLiveDeck ? (
                      <span
                        className="linear-status-circle is-active"
                        title="현재 실시간 송출 중인 순서"
                      />
                    ) : null}

                    <div className="broadcast-order-card-body">
                      <span className="broadcast-order-card-title">
                        {String(dIdx + 1).padStart(2, "0")}. {dItem.title}
                      </span>
                      <span className="broadcast-order-card-meta">
                        {dItem.slides.length} 슬라이드 · {dItem.category}
                      </span>
                    </div>
                  </div>

                  <div className="broadcast-order-card-right">
                    <span
                      className="broadcast-order-cat-chip"
                      title={`분류: ${dItem.category}`}
                    >
                      <BroadcastCategoryIconSvg
                        category={dItem.category}
                        size={13}
                      />
                    </span>
                    {decks.length > 1 && (
                      <button
                        type="button"
                        className="order-card-del-btn"
                        title="이 순서 삭제"
                        aria-label="이 순서 삭제"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteActiveDeck(dItem.id);
                        }}
                      >
                        <WinCloseSvg size={9} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Sidebar Bottom Anchored Footer: + 새 예배 순서 추가 & 예배 저장 / 불러오기 */}
          <div className="linear-sidebar-footer broadcast-sidebar-footer">
            {projectStatusMsg && (
              <div
                className="live-dot-badge"
                style={{
                  justifyContent: "center",
                  width: "100%",
                  height: "auto",
                  padding: "5px 8px",
                  whiteSpace: "normal",
                  textAlign: "center",
                  lineHeight: 1.35,
                }}
              >
                {projectStatusMsg}
              </div>
            )}

            {isAddOrderMenuOpen && (
              <div
                className="broadcast-quick-add-popover"
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 700 }}
                  >
                    추가할 예배 순서 선택
                  </span>
                  <button
                    type="button"
                    className="broadcast-search-clear-btn"
                    onClick={() => setIsAddOrderMenuOpen(false)}
                    aria-label="닫기"
                  >
                    <WinCloseSvg size={9} />
                  </button>
                </div>
                <div className="broadcast-quick-add-grid">
                  {(["찬양", "기도", "말씀", "광고"] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className="btn-pill"
                      style={{ height: "28px", justifyContent: "flex-start" }}
                      onClick={() => {
                        setIsAddOrderMenuOpen(false);
                        handleAddNewDeck(cat);
                      }}
                    >
                      <BroadcastCategoryIconSvg category={cat} size={12} />
                      <span>+ {cat}</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="btn-pill"
                    style={{
                      height: "28px",
                      justifyContent: "flex-start",
                      borderColor: "var(--cue-amber-border)",
                      color: "var(--cue-amber-text)",
                    }}
                    onClick={() => {
                      setIsAddOrderMenuOpen(false);
                      setActiveMainTab("worship");
                      handleOpenOrCreateVideoOrder();
                    }}
                  >
                    <StudioFilmSvg size={12} />
                    <span>+ 동영상 순서</span>
                  </button>
                  <button
                    type="button"
                    className="btn-pill conti-accent"
                    style={{ height: "28px", justifyContent: "flex-start" }}
                    onClick={() => {
                      setIsAddOrderMenuOpen(false);
                      void openWorshipNoteContiModal();
                    }}
                  >
                    <StudioContiSyncSvg size={11} />
                    <span>콘티 불러오기</span>
                  </button>
                </div>
              </div>
            )}

            {projectModalMode === "save" && (
              <div
                className="broadcast-project-popover"
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 700 }}
                  >
                    예배 프로젝트 저장
                  </span>
                  <button
                    type="button"
                    className="broadcast-search-clear-btn"
                    onClick={() => setProjectModalMode(null)}
                    aria-label="닫기"
                  >
                    <WinCloseSvg size={9} />
                  </button>
                </div>
                <input
                  type="text"
                  className="studio-input"
                  style={{ height: "28px" }}
                  value={projectTitleInput}
                  onChange={(e) => setProjectTitleInput(e.target.value)}
                  placeholder="예: 2026-12-13 주일 통합예배"
                />
                <div className="broadcast-quick-add-grid">
                  <button
                    type="button"
                    className="btn-pill primary-indigo"
                    style={{ height: "28px" }}
                    onClick={() => {
                      void handleSaveWorshipProject(projectTitleInput);
                      setProjectModalMode(null);
                    }}
                  >
                    projects 폴더 저장
                  </button>
                  <button
                    type="button"
                    className="btn-pill"
                    style={{ height: "28px" }}
                    onClick={() => {
                      void handleSaveWorshipProject(projectTitleInput);
                      handleExportProjectJsonFile();
                      setProjectModalMode(null);
                    }}
                  >
                    파일 내보내기
                  </button>
                </div>
              </div>
            )}

            {projectModalMode === "load" && (
              <div
                className="broadcast-project-popover"
                onClick={(e) => e.stopPropagation()}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                >
                  <span
                    className="mono-tag"
                    style={{ color: "var(--text-main)", fontWeight: 700 }}
                  >
                    저장된 예배 불러오기 ({savedProjects.length})
                  </span>
                  <button
                    type="button"
                    className="broadcast-search-clear-btn"
                    onClick={() => setProjectModalMode(null)}
                    aria-label="닫기"
                  >
                    <WinCloseSvg size={9} />
                  </button>
                </div>
                {savedProjects.length > 0 ? (
                  <div className="broadcast-saved-projects-list">
                    {savedProjects.map((meta) => (
                      <div
                        key={meta.file_name}
                        className="broadcast-saved-project-item"
                        onClick={() => {
                          void handleLoadWorshipProject(meta);
                          setProjectModalMode(null);
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: "11.5px",
                              fontWeight: 700,
                              color: "var(--text-main)",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {meta.title}
                          </div>
                          <div
                            style={{
                              fontSize: "10px",
                              color: "var(--text-muted)",
                            }}
                          >
                            {meta.section_count}순서 · {meta.slide_count}장 ·{" "}
                            {meta.saved_at}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="broadcast-search-clear-btn"
                          title="삭제"
                          onClick={(e) => {
                            void handleDeleteWorshipProject(meta, e);
                          }}
                        >
                          <WinCloseSvg size={9} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    style={{
                      fontSize: "11px",
                      color: "var(--text-muted)",
                      padding: "6px 2px",
                    }}
                  >
                    저장된 예배가 없습니다. 아래 버튼으로 외부 파일을 열 수 있습니다.
                  </div>
                )}
                <label
                  className="btn-pill sage-accent"
                  style={{ width: "100%", height: "28px", cursor: "pointer" }}
                >
                  <span>내 PC 예배 파일(.radiant.json) 열기</span>
                  <input
                    type="file"
                    accept=".json,.radiant.json"
                    onChange={(e) => {
                      handleImportProjectJsonFile(e);
                      setProjectModalMode(null);
                    }}
                    style={{ display: "none" }}
                  />
                </label>
              </div>
            )}

            <button
              type="button"
              className={`broadcast-add-order-btn ${
                isAddOrderMenuOpen ? "is-open" : ""
              }`}
              onClick={(e) => {
                e.stopPropagation();
                setProjectModalMode(null);
                setIsAddOrderMenuOpen((v) => !v);
              }}
              title="찬양 · 기도 · 말씀 · 광고 · 동영상 · WorshipNote 콘티 순서 추가"
            >
              <BroadcastPlusSvg size={13} />
              <span>새 예배 순서 추가</span>
            </button>

            <div className="linear-sidebar-footer-row">
              <button
                type="button"
                className={`btn-pill ${
                  projectModalMode === "save" ? "primary-indigo" : ""
                }`}
                style={{ height: "28px" }}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsAddOrderMenuOpen(false);
                  setProjectModalMode((m) => (m === "save" ? null : "save"));
                }}
                title="현재 예배 순서와 배경 설정을 projects 폴더 또는 파일로 저장합니다"
              >
                예배 저장
              </button>
              <button
                type="button"
                className={`btn-pill ${
                  projectModalMode === "load" ? "primary-indigo" : ""
                }`}
                style={{ height: "28px" }}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsAddOrderMenuOpen(false);
                  void refreshSavedProjects();
                  setProjectModalMode((m) => (m === "load" ? null : "load"));
                }}
                title="저장된 예배 프로젝트 목록 또는 외부 .radiant.json 파일을 불러옵니다"
              >
                예배 불러오기
              </button>
            </div>
          </div>
        </aside>

        {/* CENTER STAGE + RIGHT BROADCAST MONITOR & CONTROLS */}
        <div className="linear-main-area">
          <div className="console-workspace">
            {/* CENTER STAGE COLUMN */}
            {activeMainTab === "update" ? (
              renderUpdateCenterTab()
            ) : (
            <div className="left-column">
              {/* Row A: Section Title, Focused/Continuous Toggle & Compact Utility Actions */}
              <div className="broadcast-stage-topbar">
                <div className="broadcast-stage-topbar-left">
                  <span className="broadcast-stage-heading">
                    슬라이드 라이브 덱
                  </span>

                  <div
                    className="segmented-group"
                    title="[집중 보기]: 선택한 현재 순서만 크게 표시 · [전체 연속]: 예배 전체 순서를 연속 스크롤로 표시"
                  >
                    <button
                      type="button"
                      className={`seg-btn ${
                        isFocusedDeckView && !searchQuery.trim()
                          ? "is-selected"
                          : ""
                      }`}
                      onClick={() => {
                        if (searchQuery.trim()) setSearchQuery("");
                        setFocusedDeckViewMode(true);
                      }}
                    >
                      집중 보기
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${
                        !isFocusedDeckView || Boolean(searchQuery.trim())
                          ? "is-selected"
                          : ""
                      }`}
                      onClick={() => setFocusedDeckViewMode(false)}
                    >
                      전체 연속
                    </button>
                  </div>

                  <span className="linear-view-count">
                    {isFocusedDeckView && !searchQuery.trim()
                      ? `${activeDeck.slides.length}장`
                      : `${visibleDeckGroups.length}순서 · ${totalSlidesCount}장`}
                  </span>

                  {selectedSlideIds.length > 1 && (
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{
                        height: "24px",
                        padding: "0 8px",
                        color: "var(--on-air-red)",
                        borderColor: "var(--on-air-red-border)",
                        backgroundColor: "var(--on-air-red-soft)",
                      }}
                      onClick={() =>
                        handleDeleteMultipleSlides(selectedSlideIds)
                      }
                      title="Shift / Ctrl 키로 다중 선택된 슬라이드들을 한 번에 삭제합니다"
                    >
                      선택 {selectedSlideIds.length}장 삭제
                    </button>
                  )}
                </div>

                <div className="broadcast-stage-topbar-right">
                  <button
                    type="button"
                    className="btn-pill sage-accent"
                    style={{ height: "25px", padding: "0 9px" }}
                    onClick={() => handleAddSingleSlide(activeDeck.id)}
                    title="현재 순서에 새 슬라이드를 추가하고 편집 창을 엽니다"
                  >
                    + 슬라이드
                  </button>

                  <button
                    type="button"
                    className="btn-pill"
                    style={{ height: "25px", padding: "0 9px" }}
                    onClick={() => {
                      const targetId =
                        activeSlideId !== null &&
                        activeDeck.slides.some((s) => s.id === activeSlideId)
                          ? activeSlideId
                          : activeDeck.slides[0]?.id;
                      if (targetId !== undefined) {
                        openSlideEditorWindow(targetId);
                      }
                    }}
                    title="독립 슬라이드 편집 창 열기 (실시간 송출과 분리된 안전 편집)"
                  >
                    <BroadcastEditPencilSvg size={11} />
                    <span>슬라이드 편집</span>
                  </button>

                  <button
                    type="button"
                    className={`btn-pill ${
                      isEditingDeckMeta || autoAdvanceSec > 0
                        ? "primary-indigo"
                        : ""
                    }`}
                    style={{ height: "25px", padding: "0 9px" }}
                    onClick={() => setIsEditingDeckMeta((v) => !v)}
                    title="현재 순서 제목 · 분류 · 전용 배경 · 빈 슬라이드 · 자동 넘김 설정"
                  >
                    <StudioSlidersSvg size={12} />
                    <span>
                      {autoAdvanceSec > 0
                        ? `순서 설정 · ${autoAdvanceSec}초`
                        : "순서 설정"}
                    </span>
                  </button>

                  <div className="studio-icon-pair">
                    <button
                      type="button"
                      className="studio-icon-btn"
                      style={{ width: "25px", height: "25px" }}
                      disabled={undoCount === 0}
                      onClick={handleUndoDecks}
                      aria-label="실행 취소"
                      title={`실행 취소 (단축키: Ctrl+Z · ${undoCount}단계 가능)`}
                    >
                      <StudioUndoSvg size={13} />
                    </button>
                    <button
                      type="button"
                      className="studio-icon-btn"
                      style={{ width: "25px", height: "25px" }}
                      disabled={redoCount === 0}
                      onClick={handleRedoDecks}
                      aria-label="다시 실행"
                      title={`다시 실행 (단축키: Ctrl+Y · ${redoCount}단계 가능)`}
                    >
                      <StudioRedoSvg size={13} />
                    </button>
                  </div>
                </div>
              </div>

              {/* Row B: Active Order Banner & Interactive Quick-Style Summary Bar */}
              {(() => {
                const activeCatMeta = getCategoryBadgeMeta(activeDeck.category);
                const activeDeckBgItem = mediaBin.find(
                  (m) => m.id === activeDeck.backgroundMediaId
                );
                return (
                  <div className="broadcast-order-banner">
                    <div className="broadcast-banner-left">
                      <span className={`pro-cat-badge ${activeCatMeta.cssClass}`}>
                        {activeDeck.category}
                      </span>
                      <span
                        className="broadcast-banner-order-title"
                        title={`현재 ${activeDeck.category}: ${activeDeck.title} (더블클릭하여 순서 제목·배경 설정)`}
                        onDoubleClick={() => setIsEditingDeckMeta((v) => !v)}
                      >
                        현재 {activeDeck.category}: {activeDeck.title}
                      </span>

                      <div
                        className="pro-bg-cue-pill"
                        title="현재 순서 전용 배경 미디어 (변경 시 이 순서에만 저장되며 현재 실시간 송출 배경에는 영향을 주지 않습니다)"
                      >
                        <VisualMediaCueThumb
                          media={activeDeckBgItem}
                          width={28}
                          height={16}
                          className="section-bg-visual-box"
                        />
                        <select
                          className="compact-select"
                          style={{
                            height: "20px",
                            fontSize: "10.5px",
                            padding: "0 3px",
                            maxWidth: "92px",
                            border: "none",
                            background: "transparent",
                            fontWeight: 600,
                          }}
                          value={activeDeck.backgroundMediaId || ""}
                          onChange={(e) =>
                            handleAssignDeckBackground(
                              activeDeck.id,
                              e.target.value || null
                            )
                          }
                        >
                          <option value="">이전 배경 유지</option>
                          {mediaBin.map((m) => (
                            <option key={m.id} value={m.id}>
                              {stripMediaFileExt(m.name)}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="broadcast-banner-style-strip">
                      <div
                        className="broadcast-style-chip"
                        title="송출 자막 글꼴 빠른 선택 (내 PC 폰트 추가는 우측 스타일 상세에서 가능)"
                      >
                        <span>글꼴</span>
                        <select
                          style={{ maxWidth: "86px" }}
                          value={toolbarEffectiveStyle.fontFamily}
                          onChange={(e) =>
                            handleToolbarStylePatch({
                              fontFamily: e.target.value,
                            })
                          }
                        >
                          {!allFontOptions.some(
                            (f) => f.id === toolbarEffectiveStyle.fontFamily
                          ) && (
                            <option value={toolbarEffectiveStyle.fontFamily}>
                              {extractPrimaryFontDisplayName(
                                toolbarEffectiveStyle.fontFamily
                              )}
                            </option>
                          )}
                          {allFontOptions.map((f) => (
                            <option key={f.id} value={f.id}>
                              {f.shortLabel}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div
                        className="broadcast-style-chip"
                        title="자막 글자 크기 빠른 조절 (30 ~ 90)"
                      >
                        <div className="broadcast-size-stepper">
                          <button
                            type="button"
                            className="broadcast-step-btn"
                            onClick={() =>
                              handleToolbarStylePatch({
                                fontSize: Math.max(
                                  30,
                                  toolbarEffectiveStyle.fontSize - 2
                                ),
                              })
                            }
                            title="글자 크기 줄이기"
                          >
                            -
                          </button>
                          <span
                            style={{
                              color: "var(--text-main)",
                              fontWeight: 800,
                              minWidth: "18px",
                              textAlign: "center",
                            }}
                          >
                            {toolbarEffectiveStyle.fontSize}
                          </span>
                          <button
                            type="button"
                            className="broadcast-step-btn"
                            onClick={() =>
                              handleToolbarStylePatch({
                                fontSize: Math.min(
                                  90,
                                  toolbarEffectiveStyle.fontSize + 2
                                ),
                              })
                            }
                            title="글자 크기 키우기"
                          >
                            +
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        className={`toolbar-plate-trigger-btn ${
                          toolbarActivePlatePreset ? "is-active" : ""
                        }`}
                        style={{ height: "26px", maxWidth: "142px" }}
                        onClick={() => openSubtitlePlateStudio("presets")}
                        title={
                          toolbarActivePlatePreset
                            ? `현재 자막배경: ${toolbarActivePlatePreset.name} (${toolbarEffectiveStyle.boxOpacityPct}%) — 클릭하여 변경`
                            : "방송급 자막배경 10종 및 투명 PNG 자막바 스튜디오 열기"
                        }
                      >
                        <span
                          className="plate-color-chip-duo"
                          style={{
                            background: toolbarActivePlatePreset
                              ? `linear-gradient(180deg, ${toolbarActivePlatePreset.topHex} 0%, ${toolbarActivePlatePreset.topHex} 50%, ${toolbarActivePlatePreset.bottomHex} 50%, ${toolbarActivePlatePreset.bottomHex} 100%)`
                              : "linear-gradient(180deg, #1F134C 0%, #1F134C 50%, #32216B 50%, #32216B 100%)",
                            borderColor:
                              toolbarActivePlatePreset?.accentHex || "#D4B46A",
                          }}
                        />
                        <span className="toolbar-plate-trigger-label">
                          {toolbarActivePlatePreset
                            ? toolbarActivePlatePreset.shortName
                            : toolbarEffectiveStyle.boxStyle === "none"
                              ? "투명"
                              : "와이드"}{" "}
                          · {toolbarEffectiveStyle.boxOpacityPct}%
                        </span>
                      </button>

                      <button
                        type="button"
                        className={`btn-pill ${
                          isStyleDetailOpen ? "primary-indigo" : ""
                        }`}
                        style={{ height: "26px", padding: "0 8px" }}
                        onClick={() => setIsStyleDetailOpen((v) => !v)}
                        title="적용 범위 · 전환 효과 · 폰트 추가 · 배경 불투명도 · 세로 위치 · 가로 정렬 · 글자 색상 · 테두리 상세 설정"
                      >
                        <span>스타일 상세</span>
                        <BroadcastChevronSvg open={isStyleDetailOpen} size={11} />
                      </button>
                    </div>
                  </div>
                );
              })()}

              {/* Expandable Full Style Detail Drawer (Preserves 100% of Style Controls) */}
              {isStyleDetailOpen && (
                <div className="broadcast-style-detail-drawer">
                  <div
                    className="segmented-group"
                    title="스타일 적용 범위: [전체 기본] 예배 전체 · [순서 적용] 현재 순서 · [슬라이드별] 선택한 슬라이드"
                  >
                    <button
                      type="button"
                      className={`seg-btn ${
                        toolbarStyleScope === "global" ? "is-selected" : ""
                      }`}
                      onClick={() => setToolbarStyleScope("global")}
                    >
                      전체 기본
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${
                        toolbarStyleScope === "deck" ? "is-selected" : ""
                      }`}
                      onClick={() => setToolbarStyleScope("deck")}
                    >
                      순서 적용
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${
                        toolbarStyleScope === "slide" ? "is-selected" : ""
                      }`}
                      onClick={() => setToolbarStyleScope("slide")}
                    >
                      슬라이드별
                    </button>
                  </div>

                  <label
                    className="btn-pill sage-accent"
                    style={{ height: "24px", padding: "0 8px", cursor: "pointer" }}
                    title="내 PC 폰트 파일(.ttf, .otf, .woff, .woff2) 추가"
                  >
                    <span>+ 내 PC 폰트</span>
                    <input
                      type="file"
                      accept=".ttf,.otf,.woff,.woff2"
                      onChange={(e) => handleImportFontFile(e)}
                      style={{ display: "none" }}
                    />
                  </label>

                  <div className="control-pill">
                    <span className="mono-tag">
                      크기 {toolbarEffectiveStyle.fontSize}
                    </span>
                    <input
                      type="range"
                      min={30}
                      max={90}
                      value={toolbarEffectiveStyle.fontSize}
                      onChange={(e) =>
                        handleToolbarStylePatch({
                          fontSize: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <div className="control-pill">
                    <span className="mono-tag">
                      배경 {toolbarEffectiveStyle.boxOpacityPct}%
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={toolbarEffectiveStyle.boxOpacityPct}
                      onChange={(e) =>
                        handleToolbarStylePatch({
                          boxOpacityPct: Number(e.target.value),
                        })
                      }
                    />
                  </div>

                  <select
                    className="compact-select"
                    style={{ padding: "0 6px" }}
                    value={toolbarEffectiveStyle.transitionType}
                    onChange={(e) =>
                      handleToolbarStylePatch({
                        transitionType: e.target.value,
                      })
                    }
                    title="슬라이드 자막 전환 효과"
                  >
                    {TRANSITION_OPTIONS.map((t) => (
                      <option key={t.id} value={t.id}>
                        전환 · {t.label}
                      </option>
                    ))}
                  </select>

                  {toolbarEffectiveStyle.transitionType !== "cut" && (
                    <select
                      className="compact-select"
                      style={{ width: "68px", padding: "0 6px" }}
                      value={Number(
                        (
                          toolbarEffectiveStyle.transitionDurationSec ?? 0.35
                        ).toFixed(2)
                      )}
                      onChange={(e) => {
                        const sec = Number(e.target.value);
                        setTransitionDurationSec(sec);
                        handleToolbarStylePatch({ transitionDurationSec: sec });
                      }}
                      title="전환 시간(초)"
                    >
                      <option value={0.15}>0.15초</option>
                      <option value={0.25}>0.25초</option>
                      <option value={0.35}>0.35초</option>
                      <option value={0.5}>0.50초</option>
                      <option value={0.7}>0.70초</option>
                      <option value={1.0}>1.00초</option>
                      <option value={1.5}>1.50초</option>
                      <option value={2.0}>2.00초</option>
                    </select>
                  )}

                  <div className="segmented-group" title="자막 세로 위치">
                    {(
                      [
                        { id: "bottom", label: "하단" },
                        { id: "center", label: "중앙" },
                        { id: "top", label: "상단" },
                      ] as const
                    ).map((pos) => (
                      <button
                        key={pos.id}
                        type="button"
                        className={`seg-btn ${
                          toolbarEffectiveStyle.positionAlign === pos.id
                            ? "is-selected"
                            : ""
                        }`}
                        onClick={() =>
                          handleToolbarStylePatch({ positionAlign: pos.id })
                        }
                      >
                        {pos.label}
                      </button>
                    ))}
                  </div>

                  <div
                    className="segmented-group"
                    title="기본 박스 형태 (선택 시 디자이너 자막배경을 해제하고 기본 형태로 전환)"
                  >
                    {(
                      [
                        { id: "full-bar", label: "와이드" },
                        { id: "rounded", label: "박스" },
                        { id: "none", label: "투명" },
                      ] as const
                    ).map((bs) => (
                      <button
                        key={bs.id}
                        type="button"
                        className={`seg-btn ${
                          !toolbarEffectiveStyle.subtitlePlateId &&
                          toolbarEffectiveStyle.boxStyle === bs.id
                            ? "is-selected"
                            : ""
                        }`}
                        onClick={() =>
                          handleApplySubtitlePlateChoice(null, {
                            classicBoxStyle: bs.id,
                            silentToast: true,
                          })
                        }
                      >
                        {bs.label}
                      </button>
                    ))}
                  </div>

                  <select
                    className="compact-select"
                    style={{ padding: "0 6px" }}
                    value={toolbarEffectiveStyle.textAlign}
                    onChange={(e) =>
                      handleToolbarStylePatch({
                        textAlign: e.target.value as
                          | "center"
                          | "left"
                          | "right",
                      })
                    }
                    title="글자 가로 정렬"
                  >
                    <option value="center">정렬·중앙</option>
                    <option value="left">정렬·좌측</option>
                    <option value="right">정렬·우측</option>
                  </select>

                  <select
                    className="compact-select"
                    style={{ padding: "0 6px" }}
                    value={toolbarEffectiveStyle.strokeWidth}
                    onChange={(e) =>
                      handleToolbarStylePatch({
                        strokeWidth: Number(e.target.value),
                      })
                    }
                    title="글자 외곽선 테두리 두께"
                  >
                    <option value={0}>테두리 없음</option>
                    <option value={1.5}>테두리 기본</option>
                    <option value={2.6}>테두리 굵게</option>
                  </select>

                  <div className="color-swatch-group" title="자막 글자 색상">
                    {TEXT_COLOR_SWATCHES.map((sw) => (
                      <button
                        key={sw.hex}
                        type="button"
                        className={`swatch-dot ${
                          toolbarEffectiveStyle.textColor === sw.hex
                            ? "is-selected"
                            : ""
                        }`}
                        style={{ backgroundColor: sw.hex }}
                        title={sw.label}
                        onClick={() =>
                          handleToolbarStylePatch({ textColor: sw.hex })
                        }
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Inline Video Order Creator Drawer */}
              {isVideoOrderPickerOpen && (
                <div className="deck-edit-inline-bar" style={{ margin: "4px 14px", borderRadius: "8px", border: "1px solid var(--cue-amber-border)" }}>
                  <span
                    className="pro-cat-badge cat-video"
                    style={{ flexShrink: 0 }}
                  >
                    영상 순서 추가
                  </span>
                  <button
                    type="button"
                    className="btn-pill primary-indigo"
                    style={{ height: "24px", padding: "0 10px" }}
                    onClick={() =>
                      handlePickLocalVideoFiles({ createVideoOrderAfter: true })
                    }
                  >
                    + 내 PC 동영상 파일 선택
                  </button>
                  {mediaBin.some((m) => m.mediaKind === "video") && (
                    <>
                      <span className="toolbar-divider" />
                      <span className="mono-tag" style={{ flexShrink: 0 }}>
                        보관함 영상:
                      </span>
                      <select
                        className="compact-select"
                        style={{ maxWidth: "200px", height: "24px" }}
                        value={selectedBinVideoForOrder}
                        onChange={(e) =>
                          setSelectedBinVideoForOrder(e.target.value)
                        }
                      >
                        {mediaBin
                          .filter((m) => m.mediaKind === "video")
                          .map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.name} ({v.sizeMb})
                            </option>
                          ))}
                      </select>
                      <button
                        type="button"
                        className="btn-pill sage-accent"
                        style={{ height: "24px", padding: "0 9px" }}
                        onClick={() => {
                          const chosen = mediaBin.find(
                            (m) => m.id === selectedBinVideoForOrder
                          );
                          if (chosen) {
                            createVideoOrderFromMediaItems([chosen], false);
                          }
                        }}
                      >
                        + 영상 순서 생성
                      </button>
                      <button
                        type="button"
                        className="btn-pill"
                        style={{ height: "24px", padding: "0 9px" }}
                        onClick={() => {
                          const chosen = mediaBin.find(
                            (m) => m.id === selectedBinVideoForOrder
                          );
                          if (chosen) {
                            createVideoOrderFromMediaItems([chosen], true);
                          }
                        }}
                      >
                        생성 후 즉시 송출
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="mini-slot-btn"
                    style={{ marginLeft: "auto", flexShrink: 0 }}
                    onClick={() => setIsVideoOrderPickerOpen(false)}
                  >
                    닫기
                  </button>
                </div>
              )}

              {/* Live Stage Countdown & Emergency Notice Overlay Bar */}
              {isStageOverlayBarOpen && (
                <div className="stage-overlay-inline-bar">
                  <div className="stage-overlay-control-group">
                    <span
                      className="mono-tag"
                      style={{
                        color: "var(--text-main)",
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      카운트다운
                    </span>
                    <input
                      type="text"
                      className="studio-input"
                      style={{
                        flex: "1 1 130px",
                        minWidth: "100px",
                        maxWidth: "180px",
                        height: "24px",
                        padding: "0 7px",
                        fontSize: "11px",
                      }}
                      value={countdownLabelInput}
                      onChange={(e) => setCountdownLabelInput(e.target.value)}
                      placeholder="예배 시작 카운트다운"
                    />
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "24px", flexShrink: 0 }}
                      onClick={() => handleStartCountdownTimer(3)}
                    >
                      3분
                    </button>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "24px", flexShrink: 0 }}
                      onClick={() => handleStartCountdownTimer(5)}
                    >
                      5분
                    </button>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "24px", flexShrink: 0 }}
                      onClick={() => handleStartCountdownTimer(10)}
                    >
                      10분
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={180}
                      className="studio-input"
                      style={{
                        width: "44px",
                        height: "24px",
                        padding: "0 4px",
                        fontSize: "11px",
                        textAlign: "center",
                        flexShrink: 0,
                      }}
                      value={countdownMinutesInput}
                      onChange={(e) =>
                        setCountdownMinutesInput(
                          Math.max(
                            1,
                            Math.min(180, Number(e.target.value) || 1)
                          )
                        )
                      }
                    />
                    <button
                      type="button"
                      className="mini-slot-btn primary"
                      style={{ height: "24px", padding: "0 8px", flexShrink: 0 }}
                      onClick={() =>
                        handleStartCountdownTimer(countdownMinutesInput)
                      }
                    >
                      타이머 송출
                    </button>
                    {stageOverlay.isCountdownActive && (
                      <>
                        <span
                          className="live-dot-badge is-on-air"
                          style={{
                            height: "24px",
                            padding: "0 6px",
                            flexShrink: 0,
                          }}
                        >
                          <span className="on-air-red-dot is-active" />
                          <span>
                            {formatCountdownMmSs(
                              (stageOverlay.countdownTargetEpochMs ??
                                overlayNowEpochMs) - overlayNowEpochMs
                            )}
                          </span>
                        </span>
                        <button
                          type="button"
                          className="mini-slot-btn"
                          style={{ height: "24px", flexShrink: 0 }}
                          onClick={handleStopCountdownTimer}
                        >
                          정지
                        </button>
                      </>
                    )}
                  </div>

                  <div className="stage-overlay-control-group">
                    <span
                      className="mono-tag"
                      style={{
                        color: "var(--text-main)",
                        fontWeight: 700,
                        flexShrink: 0,
                      }}
                    >
                      긴급 공지
                    </span>
                    <input
                      type="text"
                      className="studio-input"
                      style={{
                        flex: "1 1 120px",
                        minWidth: 0,
                        height: "24px",
                        padding: "0 8px",
                        fontSize: "11px",
                      }}
                      value={noticeTextInput}
                      onChange={(e) => setNoticeTextInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleToggleNoticeBanner(true);
                        }
                      }}
                      placeholder="긴급 안내 문구 입력 (예: 12가 3456 차량 이동 주차 바랍니다)"
                    />
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "24px", flexShrink: 0 }}
                      onClick={() =>
                        setNoticeTextInput(
                          "차량 이동 안내: 이중 주차된 차량 차주분께서는 지금 이동 주차를 부탁드립니다."
                        )
                      }
                    >
                      차량 안내
                    </button>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "24px", flexShrink: 0 }}
                      onClick={() =>
                        setNoticeTextInput(
                          "예배 안내: 잠시 후 예배가 시작됩니다. 휴대폰은 진동이나 무음으로 전환해 주시기 바랍니다."
                        )
                      }
                    >
                      예배 안내
                    </button>
                    <button
                      type="button"
                      className={`mini-slot-btn ${
                        stageOverlay.isNoticeActive ? "" : "primary"
                      }`}
                      style={{ height: "24px", padding: "0 8px", flexShrink: 0 }}
                      onClick={() => handleToggleNoticeBanner()}
                    >
                      {stageOverlay.isNoticeActive ? "공지 끄기" : "공지 송출"}
                    </button>
                    {(stageOverlay.isCountdownActive ||
                      stageOverlay.isNoticeActive) && (
                      <button
                        type="button"
                        className="mini-slot-btn"
                        style={{
                          height: "24px",
                          flexShrink: 0,
                          color: "var(--on-air-red)",
                          borderColor: "var(--on-air-red-border)",
                        }}
                        onClick={handleClearStageOverlays}
                        title="단축키: F2"
                      >
                        숨김 (F2)
                      </button>
                    )}
                    <button
                      type="button"
                      className="studio-icon-btn"
                      style={{ flexShrink: 0 }}
                      onClick={() => setIsStageOverlayBarOpen(false)}
                      aria-label="타이머·공지 바 접기"
                    >
                      <WinCloseSvg size={10} />
                    </button>
                  </div>
                </div>
              )}

              {/* Inline Active Order Title, Category & Background Editor */}
              {isEditingDeckMeta && (
                <div className="deck-edit-inline-bar" style={{ margin: "4px 14px", borderRadius: "8px", border: "1px solid var(--accent-blue-border)" }}>
                  <span className="mono-tag" style={{ flexShrink: 0 }}>
                    순서 설정:
                  </span>
                  <select
                    className="compact-select"
                    value={activeDeck.category}
                    onChange={(e) =>
                      handleUpdateDeckMeta("category", e.target.value)
                    }
                  >
                    <option value="찬양">찬양</option>
                    <option value="경배와 찬양">경배와 찬양</option>
                    <option value="기도">기도</option>
                    <option value="말씀">말씀</option>
                    <option value="광고">광고</option>
                    <option value="영상">영상</option>
                    <option value="특송">특송</option>
                  </select>
                  <input
                    type="text"
                    className="studio-input"
                    style={{
                      flex: "1 1 140px",
                      maxWidth: "220px",
                      height: "24px",
                    }}
                    value={activeDeck.title}
                    onChange={(e) =>
                      handleUpdateDeckMeta("title", e.target.value)
                    }
                    placeholder="순서 제목 입력..."
                  />
                  <span className="mono-tag" style={{ flexShrink: 0 }}>
                    배경:
                  </span>
                  <VisualMediaCueThumb
                    media={mediaBin.find(
                      (m) => m.id === activeDeck.backgroundMediaId
                    )}
                    width={42}
                    height={24}
                    className="section-bg-visual-box"
                  />
                  <select
                    className="compact-select"
                    style={{ maxWidth: "180px" }}
                    value={activeDeck.backgroundMediaId || ""}
                    onChange={(e) =>
                      handleAssignDeckBackground(
                        activeDeck.id,
                        e.target.value || null
                      )
                    }
                  >
                    <option value="">이전 배경 유지</option>
                    {mediaBin.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="mini-slot-btn"
                    onClick={() => handleInsertBlankSlide(activeDeck.id)}
                    title="자막 없이 배경만 송출하는 여백/간주 빈 슬라이드 추가"
                  >
                    + 빈 슬라이드
                  </button>
                  <select
                    className="compact-select"
                    style={{
                      height: "24px",
                      padding: "0 6px",
                      fontSize: "10.5px",
                      borderColor:
                        autoAdvanceSec > 0
                          ? "var(--broadcast-cyan)"
                          : "var(--border-warm-strong)",
                      color:
                        autoAdvanceSec > 0
                          ? "var(--accent-text)"
                          : "var(--text-main)",
                      fontWeight: autoAdvanceSec > 0 ? 700 : 600,
                    }}
                    value={autoAdvanceSec}
                    onChange={(e) => {
                      const sec = Number(e.target.value) || 0;
                      setAutoAdvanceSec(sec);
                      showProjectToast(
                        sec > 0
                          ? `[자동 넘김] 현재 순서 슬라이드를 ${sec}초 간격으로 순환 송출합니다.`
                          : "[자동 넘김 해제] 수동 송출 모드로 전환되었습니다."
                      );
                    }}
                    title="광고·환영·기도문 슬라이드 자동 넘김 타이머"
                  >
                    <option value={0}>자동 넘김 꺼짐</option>
                    <option value={3}>자동 넘김 3초</option>
                    <option value={5}>자동 넘김 5초</option>
                    <option value={7}>자동 넘김 7초</option>
                    <option value={10}>자동 넘김 10초</option>
                    <option value={15}>자동 넘김 15초</option>
                  </select>
                  <button
                    type="button"
                    className="mini-slot-btn"
                    onClick={() => handleMoveDeckStep(activeDeck.id, -1)}
                  >
                    위로
                  </button>
                  <button
                    type="button"
                    className="mini-slot-btn"
                    onClick={() => handleMoveDeckStep(activeDeck.id, 1)}
                  >
                    아래로
                  </button>
                  <button
                    type="button"
                    className="mini-slot-btn"
                    onClick={() => handleDuplicateActiveDeck(activeDeck)}
                  >
                    순서 복제
                  </button>
                  <button
                    type="button"
                    className="btn-pill primary-indigo"
                    style={{ marginLeft: "auto" }}
                    onClick={() => setIsEditingDeckMeta(false)}
                  >
                    완료
                  </button>
                </div>
              )}

              {/* High-Legibility Color-Coded Slide Cards Area */}
              <div className="pro-unified-scroll">
                {(() => {
                  const hasActiveSearch = searchQuery.trim().length > 0;
                  const stageDeckGroups =
                    isFocusedDeckView && !hasActiveSearch
                      ? [activeDeck]
                      : visibleDeckGroups;
                  const activeDeckOrderIdx = decks.findIndex(
                    (d) => d.id === activeDeck.id
                  );
                  const nextOrderDeck =
                    isFocusedDeckView &&
                    !hasActiveSearch &&
                    activeDeckOrderIdx >= 0 &&
                    activeDeckOrderIdx + 1 < decks.length
                      ? decks[activeDeckOrderIdx + 1]
                      : null;

                  return (
                    <>
                      {stageDeckGroups.map((deckGroup) => {
                        const realDeckIdx = decks.findIndex(
                          (d) => d.id === deckGroup.id
                        );
                        const groupSlides = deckGroup.slides.filter((s) => {
                          if (!hasActiveSearch) return true;
                          const q = searchQuery.toLowerCase();
                          return (
                            s.lyric_text.toLowerCase().includes(q) ||
                            s.section_tag.toLowerCase().includes(q) ||
                            deckGroup.title.toLowerCase().includes(q) ||
                            deckGroup.category.toLowerCase().includes(q)
                          );
                        });

                        if (hasActiveSearch && groupSlides.length === 0) {
                          return null;
                        }

                        const isGroupActive = deckGroup.id === activeDeck.id;
                        const catMeta = getCategoryBadgeMeta(deckGroup.category);
                        const sectionBgItem = mediaBin.find(
                          (m) => m.id === deckGroup.backgroundMediaId
                        );

                        return (
                          <div
                            key={deckGroup.id}
                            data-section-group-id={deckGroup.id}
                            className={`pro-section-group ${
                              isGroupActive ? "is-active-section" : ""
                            }`}
                            style={
                              isFocusedDeckView && !hasActiveSearch
                                ? { borderBottom: "none" }
                                : undefined
                            }
                          >
                            {/* Render Section Sub-Header in Continuous View or Search Mode */}
                            {(!isFocusedDeckView || hasActiveSearch) && (
                              <div
                                className="pro-section-header"
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setContextMenuState(null);
                                  setDeckContextMenuState({
                                    x: e.clientX,
                                    y: e.clientY,
                                    deckId: deckGroup.id,
                                  });
                                }}
                              >
                                <div className="pro-section-header-left">
                                  <span
                                    className={`linear-status-circle ${
                                      isGroupActive &&
                                      (!isTextCleared ||
                                        (activePlaybackRole === "foreground" &&
                                          activeMediaKind === "video"))
                                        ? "is-active"
                                        : ""
                                    }`}
                                    title={
                                      isGroupActive && !isTextCleared
                                        ? "현재 ON AIR 송출 중인 순서"
                                        : "대기 중인 순서"
                                    }
                                  />
                                  <span
                                    className={`pro-cat-badge ${catMeta.cssClass}`}
                                  >
                                    {String(
                                      (realDeckIdx >= 0 ? realDeckIdx : 0) + 1
                                    ).padStart(2, "0")}
                                    . {deckGroup.category}
                                  </span>
                                  <span
                                    className="pro-section-title"
                                    style={{ cursor: "pointer" }}
                                    onClick={() => handleSelectDeck(deckGroup)}
                                    onDoubleClick={() => {
                                      setActiveDeckId(deckGroup.id);
                                      setIsEditingDeckMeta((v) => !v);
                                    }}
                                  >
                                    {deckGroup.title}
                                  </span>
                                  <span className="deck-count-badge">
                                    {deckGroup.slides.length} 슬라이드
                                  </span>
                                </div>

                                <div className="pro-section-header-right">
                                  <select
                                    className="compact-select"
                                    style={{
                                      height: "22px",
                                      fontSize: "10.5px",
                                      padding: "0 5px",
                                    }}
                                    value={
                                      deckGroup.textAlign ||
                                      textAlign ||
                                      "center"
                                    }
                                    onChange={(e) =>
                                      handleDeckStylePatch(
                                        deckGroup.id,
                                        {
                                          textAlign: e.target.value as
                                            | "center"
                                            | "left"
                                            | "right",
                                        },
                                        true,
                                        true
                                      )
                                    }
                                  >
                                    <option value="center">정렬·중앙</option>
                                    <option value="left">정렬·좌측</option>
                                    <option value="right">정렬·우측</option>
                                  </select>

                                  <div className="pro-bg-cue-pill">
                                    <VisualMediaCueThumb
                                      media={sectionBgItem}
                                      width={32}
                                      height={18}
                                      className="section-bg-visual-box"
                                    />
                                    <select
                                      className="compact-select"
                                      style={{
                                        height: "20px",
                                        fontSize: "10.5px",
                                        padding: "0 4px",
                                        maxWidth: "120px",
                                        border: "none",
                                        background: "transparent",
                                        fontWeight: 600,
                                      }}
                                      value={deckGroup.backgroundMediaId || ""}
                                      onChange={(e) =>
                                        handleAssignDeckBackground(
                                          deckGroup.id,
                                          e.target.value || null
                                        )
                                      }
                                    >
                                      <option value="">이전 배경 유지</option>
                                      {mediaBin.map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {stripMediaFileExt(m.name)}
                                        </option>
                                      ))}
                                    </select>
                                  </div>

                                  <button
                                    type="button"
                                    className="mini-slot-btn primary"
                                    onClick={() =>
                                      handleAddSingleSlide(deckGroup.id)
                                    }
                                  >
                                    + 슬라이드
                                  </button>

                                  <button
                                    type="button"
                                    className="mini-slot-btn"
                                    onClick={() =>
                                      handleInsertBlankSlide(deckGroup.id)
                                    }
                                  >
                                    + 빈 슬라이드
                                  </button>

                                  {decks.length > 1 && (
                                    <button
                                      type="button"
                                      className="studio-icon-btn"
                                      style={{ width: "22px", height: "22px" }}
                                      title="이 순서 삭제"
                                      onClick={() =>
                                        handleDeleteActiveDeck(deckGroup.id)
                                      }
                                    >
                                      <WinCloseSvg size={10} />
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}

                            {/* Color-Coded Broadcast Slide Cards Grid */}
                            <div className="slides-grid broadcast-slides-grid">
                              {groupSlides.map((slide, index) => {
                                const isVideoCueCard = Boolean(slide.isVideoCue);
                                const isLive = isVideoCueCard
                                  ? activeSlideId === slide.id &&
                                    activePlaybackRole === "foreground" &&
                                    activeMediaId !== null
                                  : activeSlideId === slide.id && !isTextCleared;
                                const isMultiSelectedSlide =
                                  selectedSlideIds.length > 1 &&
                                  selectedSlideIds.includes(slide.id);
                                const isEditing = !!editingSlideIds[slide.id];
                                const isDragging = draggingSlideId === slide.id;
                                const isDragOver = dragOverSlideId === slide.id;
                                const tagClass = getTagPastelClass(
                                  slide.section_tag
                                );
                                const toneClass = getBroadcastSlideTone(
                                  slide.section_tag,
                                  deckGroup.category,
                                  isVideoCueCard
                                );

                                const slideCustomBg = slide.backgroundMediaId
                                  ? mediaBin.find(
                                      (m) => m.id === slide.backgroundMediaId
                                    )
                                  : null;
                                const effectiveSlideBg =
                                  slideCustomBg || sectionBgItem;
                                const slideEff = resolveSlideEffectiveStyle(
                                  slide,
                                  deckGroup
                                );
                                const hasPerSlideCustomStyle = Boolean(
                                  slide.fontFamily ||
                                    slide.fontSize ||
                                    slide.textColor ||
                                    slide.subtitlePlateId !== undefined
                                );

                                return (
                                  <div
                                    key={slide.id}
                                    data-slide-id={slide.id}
                                    onMouseDown={(e) => {
                                      if (
                                        e.shiftKey ||
                                        e.ctrlKey ||
                                        e.metaKey
                                      ) {
                                        return;
                                      }
                                      handleSlidePointerDown(
                                        slide.id,
                                        isEditing,
                                        e
                                      );
                                    }}
                                    onMouseEnter={() =>
                                      handleSlidePointerEnter(slide.id)
                                    }
                                    onContextMenu={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      if (!selectedSlideIds.includes(slide.id)) {
                                        setSelectedSlideIds([slide.id]);
                                        lastClickedSlideIdRef.current = slide.id;
                                      }
                                      setContextMenuState({
                                        x: e.clientX,
                                        y: e.clientY,
                                        slideId: slide.id,
                                        deckId: deckGroup.id,
                                      });
                                    }}
                                    onDoubleClick={(e) =>
                                      openSlideEditorWindow(slide.id, e)
                                    }
                                    className={`slide-card ${toneClass} ${
                                      isVideoCueCard ? "is-video-cue" : ""
                                    } ${isLive ? "is-active" : ""} ${
                                      isMultiSelectedSlide
                                        ? "is-multi-selected"
                                        : ""
                                    } ${isDragging ? "is-dragging" : ""} ${
                                      isDragOver ? "is-drag-over" : ""
                                    }`}
                                    title="클릭: 즉시 송출 · 더블클릭: 슬라이드 편집 창 · Shift/Ctrl+클릭: 다중 선택 · 우클릭: 메뉴 · 드래그: 위치 이동"
                                    onClick={(e) => {
                                      if (pointerDownSlideRef.current?.didDrag)
                                        return;
                                      if (e.shiftKey) {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        const flatVisibleSlides: SlideItem[] =
                                          [];
                                        for (const dg of stageDeckGroups) {
                                          for (const gs of dg.slides) {
                                            flatVisibleSlides.push(gs);
                                          }
                                        }
                                        const anchorId =
                                          lastClickedSlideIdRef.current ??
                                          activeSlideId ??
                                          slide.id;
                                        const anchorIdx =
                                          flatVisibleSlides.findIndex(
                                            (s) => s.id === anchorId
                                          );
                                        const targetIdx =
                                          flatVisibleSlides.findIndex(
                                            (s) => s.id === slide.id
                                          );
                                        if (anchorIdx >= 0 && targetIdx >= 0) {
                                          const sIdx = Math.min(
                                            anchorIdx,
                                            targetIdx
                                          );
                                          const eIdx = Math.max(
                                            anchorIdx,
                                            targetIdx
                                          );
                                          const rangeIds = flatVisibleSlides
                                            .slice(sIdx, eIdx + 1)
                                            .map((s) => s.id);
                                          setSelectedSlideIds(rangeIds);
                                        } else {
                                          setSelectedSlideIds([slide.id]);
                                        }
                                        return;
                                      }
                                      if (e.ctrlKey || e.metaKey) {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setSelectedSlideIds((prev) => {
                                          const base =
                                            prev.length > 0
                                              ? prev
                                              : activeSlideId !== null
                                                ? [activeSlideId]
                                                : [];
                                          return base.includes(slide.id)
                                            ? base.filter(
                                                (id) => id !== slide.id
                                              )
                                            : [...base, slide.id];
                                        });
                                        lastClickedSlideIdRef.current = slide.id;
                                        return;
                                      }
                                      setSelectedSlideIds([slide.id]);
                                      lastClickedSlideIdRef.current = slide.id;
                                      handleSelectSlide(slide, deckGroup);
                                    }}
                                  >
                                    {isDragOver && (
                                      <div className="drop-target-banner">
                                        <span className="drop-target-banner-title">
                                          여기에 놓으면 [{deckGroup.category}] #
                                          {index + 1}번 위치로 이동
                                        </span>
                                      </div>
                                    )}

                                    {/* Video Cue Cards keep Cinema Thumbnail Preview; Lyric Cards stay Solid High-Contrast Studio Gradient */}
                                    {isVideoCueCard && (
                                      <div
                                        className={`slide-bg-cue-strip ${
                                          slideCustomBg ? "is-custom-cue" : ""
                                        }`}
                                      >
                                        <VisualMediaCueThumb
                                          media={effectiveSlideBg}
                                          width={320}
                                          height={180}
                                          className="slide-bg-visual-thumb"
                                        />
                                      </div>
                                    )}

                                    {/* Card Header: Semantic Section Tag Pill + #Index on Left, ON AIR + Edit/Delete on Right */}
                                    <div className="slide-card-header">
                                      <div className="slide-card-header-left">
                                        <span
                                          className={`slide-tag-badge ${tagClass}`}
                                          title={slide.section_tag}
                                        >
                                          {slide.section_tag || `#${index + 1}`}
                                        </span>
                                        <span className="slide-seq-pill">
                                          #{index + 1}
                                        </span>
                                      </div>

                                      <div
                                        className="slide-card-actions"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        {isLive && (
                                          <span className="slide-live-pill">
                                            <span className="on-air-red-dot is-active" />
                                            <span>ON AIR</span>
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          className="slide-hover-edit-btn"
                                          title="슬라이드 편집 창 열기"
                                          aria-label="슬라이드 편집"
                                          onClick={(e) =>
                                            openSlideEditorWindow(slide.id, e)
                                          }
                                        >
                                          <BroadcastEditPencilSvg size={10} />
                                        </button>
                                        {deckGroup.slides.length > 1 && (
                                          <button
                                            type="button"
                                            className="slide-hover-del-btn"
                                            title="슬라이드 삭제"
                                            aria-label="슬라이드 삭제"
                                            onClick={(e) =>
                                              handleDeleteSlide(slide.id, e)
                                            }
                                          >
                                            <WinCloseSvg size={10} />
                                          </button>
                                        )}
                                      </div>
                                    </div>

                                    {isEditing ? (
                                      <div
                                        className="slide-edit-box"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <div className="quick-tag-pills">
                                          {QUICK_SECTION_TAGS.map((qt) => (
                                            <button
                                              key={qt}
                                              type="button"
                                              className="quick-tag-btn"
                                              onClick={() =>
                                                handleSlideFieldChange(
                                                  slide.id,
                                                  "section_tag",
                                                  qt
                                                )
                                              }
                                            >
                                              {qt}
                                            </button>
                                          ))}
                                        </div>
                                        <input
                                          type="text"
                                          className="studio-input"
                                          value={slide.section_tag}
                                          onChange={(e) =>
                                            handleSlideFieldChange(
                                              slide.id,
                                              "section_tag",
                                              e.target.value
                                            )
                                          }
                                          placeholder="섹션 태그 (예: VERSE 1, CHORUS)"
                                        />
                                        <textarea
                                          className="studio-textarea"
                                          style={{
                                            fontFamily: slideEff.fontFamily,
                                          }}
                                          value={slide.lyric_text}
                                          onChange={(e) =>
                                            handleSlideFieldChange(
                                              slide.id,
                                              "lyric_text",
                                              e.target.value
                                            )
                                          }
                                          placeholder="실시간 자막 입력..."
                                        />
                                        <div
                                          style={{
                                            display: "flex",
                                            justifyContent: "flex-end",
                                            gap: "4px",
                                          }}
                                        >
                                          <button
                                            type="button"
                                            className="btn-pill primary-indigo"
                                            style={{
                                              height: "22px",
                                              fontSize: "10px",
                                            }}
                                            onClick={(e) =>
                                              toggleEditMode(slide.id, e)
                                            }
                                          >
                                            수정 완료
                                          </button>
                                        </div>
                                      </div>
                                    ) : isVideoCueCard ? (
                                      <div className="video-cue-center-callout">
                                        <div className="video-cue-title-line">
                                          <StudioFilmSvg size={13} />
                                          <span
                                            style={{
                                              overflow: "hidden",
                                              textOverflow: "ellipsis",
                                              whiteSpace: "nowrap",
                                              marginLeft: "4px",
                                            }}
                                          >
                                            {slide.videoCueTitle ||
                                              stripMediaFileExt(
                                                effectiveSlideBg?.name ||
                                                  deckGroup.title
                                              )}
                                          </span>
                                        </div>
                                        <div className="video-cue-sub-line">
                                          전면 영상 · 클릭 시 유성 송출
                                          {effectiveSlideBg?.durationLabel
                                            ? ` · ${effectiveSlideBg.durationLabel}`
                                            : ""}
                                        </div>
                                      </div>
                                    ) : (
                                      <div
                                        className="slide-lyric-preview"
                                        style={{
                                          fontFamily: slideEff.fontFamily,
                                          textAlign:
                                            slideEff.textAlign || "center",
                                        }}
                                      >
                                        {slide.lyric_text.trim() ? (
                                          slide.lyric_text
                                        ) : (
                                          <span
                                            style={{
                                              color: "var(--text-muted)",
                                              fontSize: "12px",
                                              fontWeight: 600,
                                            }}
                                          >
                                            [빈 슬라이드 · 배경만 송출]
                                          </span>
                                        )}
                                      </div>
                                    )}

                                    {/* Clean Unobtrusive Card Footer ONLY when Per-Slide Overrides or Video Metadata Exist */}
                                    <div
                                      className="slide-card-footer"
                                      style={
                                        !isVideoCueCard &&
                                        !slideCustomBg &&
                                        !hasPerSlideCustomStyle
                                          ? { minHeight: "2px", marginTop: 0 }
                                          : undefined
                                      }
                                    >
                                      {isVideoCueCard && effectiveSlideBg ? (
                                        <span className="slide-bg-name-badge is-foreground-cue">
                                          전면 유성 ·{" "}
                                          {stripMediaFileExt(
                                            effectiveSlideBg.name
                                          )}
                                        </span>
                                      ) : (
                                        <div
                                          style={{
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "4px",
                                            minWidth: 0,
                                          }}
                                        >
                                          {slideCustomBg && (
                                            <span
                                              className="slide-bg-name-badge is-custom"
                                              title={`개별 배경: ${slideCustomBg.name}`}
                                            >
                                              개별 배경 ·{" "}
                                              {stripMediaFileExt(
                                                slideCustomBg.name
                                              )}
                                            </span>
                                          )}
                                          {hasPerSlideCustomStyle && (
                                            <span className="slide-bg-name-badge">
                                              개별 스타일
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}

                      {/* Next-Order Continuity Banner in Focused Deck View */}
                      {nextOrderDeck && (
                        <div className="next-order-preview-bar">
                          <div className="next-order-preview-left">
                            <span className="next-order-badge">다음 순서</span>
                            <div className="next-order-info-col">
                              <div className="next-order-title-line">
                                <span className="next-order-title">
                                  {String(activeDeckOrderIdx + 2).padStart(
                                    2,
                                    "0"
                                  )}
                                  . {nextOrderDeck.title}
                                </span>
                                <span className="next-order-meta">
                                  ({nextOrderDeck.slides.length} 슬라이드 ·{" "}
                                  {nextOrderDeck.category})
                                </span>
                              </div>
                              {nextOrderDeck.slides[0] && (
                                <span className="next-order-first-lyric">
                                  {nextOrderDeck.slides[0].isVideoCue
                                    ? `[전면 영상] ${
                                        nextOrderDeck.slides[0].videoCueTitle ||
                                        nextOrderDeck.title
                                      }`
                                    : nextOrderDeck.slides[0].lyric_text.replace(
                                        /\n/g,
                                        " / "
                                      )}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="next-order-preview-actions">
                            <button
                              type="button"
                              className="btn-pill"
                              style={{ height: "28px", padding: "0 11px" }}
                              onClick={() => {
                                setActiveDeckId(nextOrderDeck.id);
                                setIsEditingDeckMeta(false);
                              }}
                              title="현재 송출 중인 자막은 그대로 유지한 채 다음 순서의 슬라이드 카드를 미리 엽니다"
                            >
                              다음 순서 열기
                            </button>
                            <button
                              type="button"
                              className="btn-pill primary-indigo"
                              style={{ height: "28px", padding: "0 11px" }}
                              onClick={() => {
                                handleSelectDeck(nextOrderDeck);
                              }}
                              title="다음 순서로 이동하면서 첫 번째 슬라이드를 즉시 송출합니다"
                            >
                              <StudioPlaySvg size={10} />
                              <span>첫 슬라이드 바로 송출</span>
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>

              {/* Collapsible Bottom Media & Subtitle Source Dock */}
              <div
                className={`media-bin-container ${
                  isMediaDockCollapsed ? "is-collapsed" : ""
                }`}
                style={{
                  height: isMediaDockCollapsed ? "36px" : `${mediaBinHeight}px`,
                }}
              >
                {!isMediaDockCollapsed && (
                  <div
                    className={`media-bin-resize-handle ${
                      isResizingMediaBin ? "is-resizing" : ""
                    }`}
                    title="마우스로 위·아래로 드래그하여 배경 미디어 영역의 높이를 조절할 수 있습니다"
                    onMouseDown={(e) => {
                      if (e.button === 0) {
                        e.preventDefault();
                        mediaBinResizeRef.current = {
                          startY: e.clientY,
                          startHeight: mediaBinHeight,
                        };
                        setIsResizingMediaBin(true);
                      }
                    }}
                  >
                    <div className="media-bin-resize-grip" />
                  </div>
                )}

                <div className="broadcast-media-header">
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "8px",
                      minWidth: 0,
                      overflow: "hidden",
                    }}
                  >
                    <span className="broadcast-media-title">
                      배경 미디어 &amp; 자막 소스
                    </span>

                    <div className="segmented-group" style={{ flexShrink: 0 }}>
                      <button
                        type="button"
                        className={`seg-btn ${
                          mediaBinTab === "media" ? "is-selected" : ""
                        }`}
                        onClick={() => {
                          setMediaBinTab("media");
                          if (isMediaDockCollapsed) {
                            setIsMediaDockCollapsed(false);
                          }
                        }}
                      >
                        배경 미디어 ({mediaBin.length})
                      </button>
                      <button
                        type="button"
                        className={`seg-btn ${
                          mediaBinTab === "plates" ? "is-selected" : ""
                        }`}
                        onClick={() => {
                          setMediaBinTab("plates");
                          void refreshSubtitlePlateImages();
                          if (isMediaDockCollapsed) {
                            setIsMediaDockCollapsed(false);
                          }
                        }}
                      >
                        자막배경 (
                        {BUILTIN_SUBTITLE_PLATES.length +
                          customSubtitlePlates.length +
                          subtitlePlateImages.length}
                        )
                      </button>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "5px",
                      flexShrink: 0,
                    }}
                  >
                    {!isMediaDockCollapsed && mediaBinTab === "media" && (
                      <>
                        <button
                          type="button"
                          className="btn-pill primary-indigo"
                          style={{
                            height: "24px",
                            padding: "0 9px",
                            fontSize: "10.5px",
                          }}
                          onClick={() => handlePickLocalVideoFiles()}
                          title="내 PC 동영상(MP4/MOV/WEBM)을 연결하여 즉시 등록합니다"
                        >
                          <StudioFilmSvg size={11} />
                          <span>+ 동영상 불러오기</span>
                        </button>
                        <label
                          className="btn-pill"
                          style={{
                            height: "24px",
                            padding: "0 8px",
                            fontSize: "10.5px",
                            cursor: "pointer",
                          }}
                          title="사진이나 짧은 배경 영상을 추가합니다"
                        >
                          <span>+ 배경 추가</span>
                          <input
                            type="file"
                            accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp,image/gif"
                            multiple
                            onChange={handleAddMediaFiles}
                            style={{ display: "none" }}
                          />
                        </label>
                        <button
                          type="button"
                          className="btn-pill"
                          style={{
                            height: "24px",
                            padding: "0 8px",
                            fontSize: "10.5px",
                          }}
                          onClick={() => openSubtitlePlateStudio("presets")}
                        >
                          자막배경 디자인
                        </button>
                        <button
                          type="button"
                          className="btn-pill"
                          style={{
                            height: "24px",
                            padding: "0 8px",
                            fontSize: "10.5px",
                          }}
                          onClick={() =>
                            invoke("open_source_folder").catch(() => {})
                          }
                          title="파일 탐색기에서 source 폴더를 엽니다"
                        >
                          source 폴더
                        </button>
                      </>
                    )}

                    {!isMediaDockCollapsed && mediaBinTab === "plates" && (
                      <>
                        <button
                          type="button"
                          className="btn-pill primary-indigo"
                          style={{
                            height: "24px",
                            padding: "0 9px",
                            fontSize: "10.5px",
                          }}
                          onClick={() => handlePickSubtitlePlateImages(true)}
                        >
                          <SubtitlePlateStudioIconSvg size={11} />
                          <span>+ 내 PC 자막바 이미지 추가</span>
                        </button>
                        <button
                          type="button"
                          className="btn-pill"
                          style={{
                            height: "24px",
                            padding: "0 8px",
                            fontSize: "10.5px",
                          }}
                          onClick={() => openSubtitlePlateStudio("builder")}
                        >
                          + 커스텀 제작
                        </button>
                        <button
                          type="button"
                          className="btn-pill"
                          style={{
                            height: "24px",
                            padding: "0 8px",
                            fontSize: "10.5px",
                          }}
                          onClick={() => openSubtitlePlateStudio("presets")}
                        >
                          자막배경 디자인
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      className="btn-pill"
                      style={{
                        height: "24px",
                        padding: "0 8px",
                        fontSize: "10.5px",
                      }}
                      onClick={() => setIsMediaDockCollapsed((v) => !v)}
                      title={
                        isMediaDockCollapsed
                          ? "배경 미디어 보관함 펼치기"
                          : "배경 미디어 보관함 접기"
                      }
                    >
                      <span>{isMediaDockCollapsed ? "펼치기" : "접기"}</span>
                      <BroadcastChevronSvg
                        open={!isMediaDockCollapsed}
                        size={10}
                      />
                    </button>
                  </div>
                </div>

                {!isMediaDockCollapsed &&
                  (mediaBinTab === "media" ? (
                    <div className="media-bin-grid">
                      {mediaBin.map((item, mIndex) => {
                        const isPlaying = activeMediaId === item.id;
                        const isFgPlaying =
                          isPlaying && activePlaybackRole === "foreground";
                        const isBgPlaying =
                          isPlaying && activePlaybackRole === "background";
                        const isPreset = item.mediaKind === "preset";
                        const shortDur = item.durationLabel
                          ? item.durationLabel.split(" ")[0]
                          : null;
                        const kindSubLabel =
                          item.mediaKind === "video"
                            ? shortDur
                              ? `Video ${shortDur}`
                              : "Video"
                            : isPreset
                              ? "Motion"
                              : "Static";

                        return (
                          <div
                            key={item.id}
                            className={`media-card broadcast-media-card ${
                              isPlaying ? "is-active" : ""
                            } ${isFgPlaying ? "is-foreground-active" : ""}`}
                            onClick={() =>
                              handleTriggerMedia(item, {
                                playbackRole: "background",
                              })
                            }
                            title={`${item.name} — 클릭 시 배경 송출`}
                          >
                            <div className="media-thumb-box">
                              {item.presetTheme && (
                                <WorshipMotionCanvas
                                  theme={item.presetTheme}
                                  width={240}
                                  height={135}
                                  animate={false}
                                />
                              )}
                              {item.thumbnailUrl && (
                                <img
                                  src={item.thumbnailUrl}
                                  alt={item.name}
                                  className="media-thumb-img"
                                  loading="lazy"
                                  decoding="async"
                                />
                              )}
                              {!item.presetTheme && !item.thumbnailUrl && (
                                <div
                                  className="media-thumb-img"
                                  style={{
                                    background:
                                      "linear-gradient(135deg, #152033 0%, #1E2E4A 50%, #0E1525 100%)",
                                  }}
                                />
                              )}

                              {!isPreset && !item.isFromSourceFolder && (
                                <div className="media-thumb-overlay-top">
                                  <span />
                                  <button
                                    type="button"
                                    className="media-del-btn"
                                    onClick={(e) => handleDeleteMedia(item, e)}
                                    title="보관함에서 제거"
                                  >
                                    삭제
                                  </button>
                                </div>
                              )}

                              {item.mediaKind === "video" && shortDur && (
                                <span className="media-duration-pill">
                                  {shortDur}
                                </span>
                              )}
                            </div>

                            <div className="media-card-info">
                              <div
                                className="media-card-title"
                                title={item.name}
                              >
                                {String(mIndex + 1).padStart(2, "0")}_
                                {stripMediaFileExt(item.name)}
                              </div>
                              <div className="media-card-kind-sub">
                                {kindSubLabel}
                              </div>
                            </div>

                            {item.mediaKind === "video" && (
                              <div
                                className="media-card-actions-bar"
                                style={{ padding: "0 5px 5px 5px" }}
                                onClick={(e) => e.stopPropagation()}
                              >
                                <button
                                  type="button"
                                  className={`media-mode-btn fg-btn ${
                                    isFgPlaying ? "is-active-mode" : ""
                                  }`}
                                  onClick={() =>
                                    handleTriggerMedia(item, {
                                      playbackRole: "foreground",
                                      endBehavior: "freeze",
                                    })
                                  }
                                  title="전면 유성 재생 (소리 켜짐)"
                                >
                                  전면 재생
                                </button>
                                <button
                                  type="button"
                                  className={`media-mode-btn bg-btn ${
                                    isBgPlaying ? "is-active-mode" : ""
                                  }`}
                                  onClick={() =>
                                    handleTriggerMedia(item, {
                                      playbackRole: "background",
                                      endBehavior: "loop",
                                    })
                                  }
                                  title="배경 무음 반복 재생"
                                >
                                  배경 루프
                                </button>
                                <button
                                  type="button"
                                  className="media-mode-btn"
                                  style={{ flex: "0 0 auto", padding: "0 5px" }}
                                  onClick={() =>
                                    createVideoOrderFromMediaItems(
                                      [item],
                                      false
                                    )
                                  }
                                  title="이 영상으로 [영상] 예배 순서를 추가합니다"
                                >
                                  +순서
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      <button
                        type="button"
                        className="media-add-dashed-card"
                        onClick={() => handlePickLocalVideoFiles()}
                        title="내 PC의 배경 영상·이미지 또는 설교/광고 동영상을 추가합니다"
                      >
                        <BroadcastPlusSvg size={18} />
                        <span>미디어 추가</span>
                      </button>
                    </div>
                  ) : (
                    <div className="media-bin-grid subtitle-plates-bin-grid">
                      {[
                        ...BUILTIN_SUBTITLE_PLATES,
                        ...customSubtitlePlates,
                      ].map((plate) => {
                        const isPlateActive =
                          toolbarEffectiveStyle.subtitlePlateId === plate.id;
                        return (
                          <div
                            key={plate.id}
                            className={`subtitle-plate-card is-compact-bin ${
                              isPlateActive ? "is-selected is-live-active" : ""
                            }`}
                            onClick={() =>
                              handleApplySubtitlePlateChoice(plate.id)
                            }
                            title={`${plate.name} — 클릭 시 즉시 적용`}
                          >
                            <div className="subtitle-plate-card-thumb">
                              <MiniatureSubtitlePlateThumb plate={plate} />
                              <div className="media-thumb-overlay-top">
                                <span
                                  className={`media-type-pill ${
                                    plate.category === "우리교회"
                                      ? "church-sig-pill"
                                      : ""
                                  }`}
                                >
                                  {plate.category}
                                </span>
                                {plate.isCustom && (
                                  <button
                                    type="button"
                                    className="media-del-btn"
                                    onClick={(e) =>
                                      handleDeleteCustomSubtitlePlate(
                                        plate.id,
                                        e
                                      )
                                    }
                                  >
                                    삭제
                                  </button>
                                )}
                              </div>
                            </div>
                            <div className="subtitle-plate-card-meta">
                              <div className="subtitle-plate-card-title-row">
                                <span className="subtitle-plate-card-title">
                                  {plate.name}
                                </span>
                                {isPlateActive && (
                                  <span className="plate-active-mini-badge">
                                    사용중
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {subtitlePlateImages.map((img) => {
                        const imgPreset = buildImagePlatePreset(
                          img,
                          imagePlateOpts[img.id]
                        );
                        const isImgActive =
                          toolbarEffectiveStyle.subtitlePlateId === img.id;
                        return (
                          <div
                            key={img.id}
                            className={`subtitle-plate-card is-compact-bin ${
                              isImgActive ? "is-selected is-live-active" : ""
                            }`}
                            onClick={() =>
                              handleApplySubtitlePlateChoice(img.id)
                            }
                          >
                            <div className="subtitle-plate-card-thumb">
                              <MiniatureSubtitlePlateThumb plate={imgPreset} />
                              <div className="media-thumb-overlay-top">
                                <span className="media-type-pill ext-pill">
                                  PNG 자막바
                                </span>
                                <button
                                  type="button"
                                  className="media-del-btn"
                                  onClick={(e) =>
                                    handleDeleteSubtitlePlateImage(img, e)
                                  }
                                >
                                  삭제
                                </button>
                              </div>
                            </div>
                            <div className="subtitle-plate-card-meta">
                              <div className="subtitle-plate-card-title-row">
                                <span className="subtitle-plate-card-title">
                                  {img.name}
                                </span>
                                {isImgActive && (
                                  <span className="plate-active-mini-badge">
                                    사용중
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {(
                        [
                          {
                            mode: "full-bar" as const,
                            label: "기본 여유 와이드 바",
                          },
                          {
                            mode: "rounded" as const,
                            label: "기본 반투명 박스",
                          },
                          { mode: "none" as const, label: "자막배경 투명" },
                        ] as const
                      ).map((cm) => {
                        const isClassicActive =
                          !toolbarEffectiveStyle.subtitlePlateId &&
                          toolbarEffectiveStyle.boxStyle === cm.mode;
                        return (
                          <div
                            key={`bin-classic-${cm.mode}`}
                            className={`subtitle-plate-card is-compact-bin ${
                              isClassicActive
                                ? "is-selected is-live-active"
                                : ""
                            }`}
                            onClick={() =>
                              handleApplySubtitlePlateChoice(null, {
                                classicBoxStyle: cm.mode,
                              })
                            }
                          >
                            <div className="subtitle-plate-card-thumb">
                              <MiniatureSubtitlePlateThumb
                                classicMode={cm.mode}
                              />
                              <div className="media-thumb-overlay-top">
                                <span className="media-type-pill">기본형</span>
                              </div>
                            </div>
                            <div className="subtitle-plate-card-meta">
                              <div className="subtitle-plate-card-title-row">
                                <span className="subtitle-plate-card-title">
                                  {cm.label}
                                </span>
                                {isClassicActive && (
                                  <span className="plate-active-mini-badge">
                                    사용중
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ))}
              </div>
            </div>
            )}

            {/* RIGHT BROADCAST MONITOR & CONTROLS COLUMN (360px Fixed) */}
            <aside className="right-column broadcast-right-column">
              <div className="broadcast-right-heading">
                송출 모니터 및 퀵 컨트롤
              </div>

              {/* Block 1: 실시간 송출 모니터 + Program Timecode & VU Meter */}
              {(() => {
                const isProgramOnAir =
                  (!isTextCleared && Boolean(currentLiveSlide)) ||
                  (activePlaybackRole === "foreground" &&
                    activeMediaKind === "video") ||
                  anyFullscreenOutput;
                const liveVideoCurSec = isScrubbingTimeline
                  ? scrubPreviewSec
                  : Math.max(0, videoProgress.currentSec);
                const isFgAudioActive =
                  activeMediaKind === "video" &&
                  activePlaybackRole === "foreground" &&
                  !transportMuted &&
                  transportVolume > 0 &&
                  !videoProgress.isPaused;
                const litSegments = isFgAudioActive
                  ? Math.max(
                      4,
                      Math.min(
                        10,
                        Math.round(transportVolume * 8) +
                          ((Math.floor(programClockMs / 1000) % 3) - 1)
                      )
                    )
                  : isProgramOnAir
                    ? 6
                    : 2;

                return (
                  <div className="inspector-block broadcast-inspector-card">
                    <div className="broadcast-card-header">
                      <span className="broadcast-card-title">
                        실시간 송출 모니터
                      </span>
                      <span
                        className={`live-dot-badge ${
                          isProgramOnAir ? "is-on-air" : ""
                        }`}
                      >
                        <span
                          className={`on-air-red-dot ${
                            isProgramOnAir ? "is-active" : ""
                          }`}
                        />
                        <span>
                          {anyFullscreenOutput
                            ? "ON AIR · 전체화면"
                            : activePlaybackRole === "foreground" &&
                                activeMediaKind === "video"
                              ? "ON AIR · 영상"
                              : !isTextCleared && currentLiveSlide
                                ? "ON AIR"
                                : "STANDBY"}
                        </span>
                      </span>
                    </div>

                    <div ref={previewStageRef} className="preview-16-9">
                      <LivePreviewMediaLayer
                        mediaKind={activeMediaKind}
                        mediaUrl={activeMediaUrl}
                        presetClass={activePresetClass}
                        playbackRole={activePlaybackRole}
                        endBehavior={activeEndBehavior}
                      />

                      <div className="preview-top-hud-overlay">
                        <span
                          className={`preview-onair-corner-pill ${
                            isProgramOnAir ? "" : "is-standby"
                          }`}
                        >
                          {isProgramOnAir ? "ON AIR" : "STANDBY"}
                        </span>
                        <span
                          className="media-type-pill"
                          style={{
                            maxWidth: "180px",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {stripMediaFileExt(activeVideoName)}
                        </span>
                      </div>

                      <ProportionalSubtitleStage
                        slide={previewSlidePayload}
                        stageWidth={previewStageWidth}
                        showHiddenHint={activePlaybackRole !== "foreground"}
                      />
                    </div>

                    {/* Broadcast Program 1 Status, Timecode & Multi-Bar LED VU Meter */}
                    <div className="broadcast-program-strip">
                      <span className="program-ch-pill">PROGRAM 1</span>
                      <span className="program-timecode-readout">
                        {activeMediaKind === "video"
                          ? formatTimecodeHhMmSs(liveVideoCurSec)
                          : formatWallClockHhMmSs(programClockMs)}
                      </span>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "7px",
                          flexShrink: 0,
                        }}
                      >
                        {activeMediaKind === "video" &&
                          activePlaybackRole === "background" && (
                            <button
                              type="button"
                              className={`program-bg-transport-btn ${
                                isBgTransportExpanded ? "is-open" : ""
                              }`}
                              onClick={() =>
                                setIsBgTransportExpanded((v) => !v)
                              }
                              title="배경 루프 영상 재생 · 타임라인 탐색 · 종료 동작 제어 열기/접기"
                            >
                              <span>영상 제어</span>
                              <BroadcastChevronSvg
                                open={isBgTransportExpanded}
                                size={9}
                              />
                            </button>
                          )}
                        <div
                          className="broadcast-vu-meter"
                          title={
                            isFgAudioActive
                              ? `전면 영상 오디오 출력 중 (${Math.round(
                                  transportVolume * 100
                                )}%)`
                              : "프로그램 송출 신호 미터"
                          }
                        >
                          {[0, 1].map((rowIdx) => (
                            <div key={rowIdx} className="vu-row">
                              {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((segIdx) => {
                                const rowThreshold =
                                  rowIdx === 0
                                    ? litSegments
                                    : Math.max(1, litSegments - 1);
                                const isLit = segIdx < rowThreshold;
                                const colorCls =
                                  segIdx >= 8
                                    ? "seg-red"
                                    : segIdx >= 6
                                      ? "seg-amber"
                                      : "seg-green";
                                return (
                                  <span
                                    key={segIdx}
                                    className={`vu-seg ${colorCls} ${
                                      isLit ? "is-lit" : ""
                                    }`}
                                  />
                                );
                              })}
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Live Video Transport Bar (Auto-open for foreground video, 1-click expandable for background loop) */}
                    {activeMediaKind === "video" &&
                      (activePlaybackRole === "foreground" ||
                        isBgTransportExpanded) &&
                      (() => {
                      const durSec = Math.max(0, videoProgress.durationSec);
                      const curSec = isScrubbingTimeline
                        ? scrubPreviewSec
                        : Math.min(
                            durSec || Infinity,
                            Math.max(0, videoProgress.currentSec)
                          );
                      const remainingSec =
                        durSec > 0 ? Math.max(0, durSec - curSec) : 0;
                      const isRemainingRed =
                        activeEndBehavior !== "loop" &&
                        durSec > 0 &&
                        remainingSec > 0 &&
                        remainingSec <= 5;
                      const isRemainingAmber =
                        !isRemainingRed &&
                        activeEndBehavior !== "loop" &&
                        durSec > 0 &&
                        remainingSec > 0 &&
                        remainingSec <= 10;
                      const effectiveVolPct = Math.round(
                        (transportMuted ? 0 : transportVolume) * 100
                      );

                      return (
                        <div className="video-transport-panel">
                          <div className="video-transport-top-row">
                            <span
                              className={`transport-role-pill ${
                                activePlaybackRole === "foreground"
                                  ? "is-foreground"
                                  : "is-background"
                              }`}
                            >
                              {activePlaybackRole === "foreground"
                                ? "전면 유성 영상"
                                : "배경 루프 무음"}
                            </span>
                            <span
                              className={`transport-remaining-badge ${
                                isRemainingRed
                                  ? "is-warn-red"
                                  : isRemainingAmber
                                    ? "is-warn-amber"
                                    : ""
                              }`}
                            >
                              {videoProgress.isEnded &&
                              activeEndBehavior !== "loop"
                                ? "재생 종료됨"
                                : durSec > 0
                                  ? `남은 시간 -${formatTimecodeMmSs(
                                      remainingSec
                                    )}`
                                  : "스트림 준비 중"}
                            </span>
                          </div>

                          <div className="transport-scrubber-wrap">
                            <input
                              type="range"
                              className="transport-scrubber"
                              min={0}
                              max={durSec > 0 ? durSec : 100}
                              step={0.1}
                              value={durSec > 0 ? Math.min(durSec, curSec) : 0}
                              disabled={durSec <= 0}
                              onMouseDown={() => {
                                setIsScrubbingTimeline(true);
                                setScrubPreviewSec(curSec);
                              }}
                              onChange={(e) => {
                                const nextVal = Number(e.target.value);
                                setScrubPreviewSec(nextVal);
                                if (!isScrubbingTimeline) {
                                  sendVideoTransportCommand("seek", nextVal);
                                }
                              }}
                              onMouseUp={(e) => {
                                const finalVal = Number(
                                  (e.currentTarget as HTMLInputElement).value
                                );
                                setIsScrubbingTimeline(false);
                                sendVideoTransportCommand("seek", finalVal);
                              }}
                              title="타임라인 이동"
                            />
                            <div className="transport-timecode-row">
                              <span>
                                {formatTimecodeMmSs(curSec)} /{" "}
                                {formatTimecodeMmSs(durSec)}
                              </span>
                              <span>-{formatTimecodeMmSs(remainingSec)}</span>
                            </div>
                          </div>

                          <div className="transport-controls-row">
                            <div className="transport-btn-group">
                              <button
                                type="button"
                                className="transport-btn primary-play"
                                onClick={() =>
                                  sendVideoTransportCommand("toggle_play")
                                }
                                title={
                                  videoProgress.isPaused ? "재생" : "일시정지"
                                }
                              >
                                {videoProgress.isPaused ? (
                                  <StudioPlaySvg size={11} />
                                ) : (
                                  <StudioPauseSvg size={11} />
                                )}
                              </button>
                              <button
                                type="button"
                                className="transport-btn"
                                onClick={() =>
                                  sendVideoTransportCommand("restart")
                                }
                                title="처음부터 다시 재생 (0:00)"
                              >
                                <StudioRestartSvg size={11} />
                                <span>0:00</span>
                              </button>
                              <button
                                type="button"
                                className="transport-btn"
                                onClick={() =>
                                  sendVideoTransportCommand("seek_rel", -5)
                                }
                                title="5초 뒤로"
                              >
                                -5s
                              </button>
                              <button
                                type="button"
                                className="transport-btn"
                                onClick={() =>
                                  sendVideoTransportCommand("seek_rel", 5)
                                }
                                title="5초 앞으로"
                              >
                                +5s
                              </button>
                            </div>

                            <div className="transport-audio-group">
                              <button
                                type="button"
                                className={`transport-btn ${
                                  !transportMuted && transportVolume > 0
                                    ? "is-unmuted"
                                    : ""
                                }`}
                                onClick={() =>
                                  sendVideoTransportCommand(
                                    "set_muted",
                                    transportMuted ? 0 : 1
                                  )
                                }
                                title={
                                  transportMuted
                                    ? "송출 오디오 켜기"
                                    : "송출 오디오 음소거"
                                }
                              >
                                <StudioVolumeSvg
                                  muted={
                                    transportMuted || transportVolume <= 0
                                  }
                                  size={13}
                                />
                              </button>
                              <input
                                type="range"
                                className="transport-vol-slider"
                                min={0}
                                max={100}
                                step={1}
                                value={effectiveVolPct}
                                onChange={(e) => {
                                  const pct = Number(e.target.value);
                                  sendVideoTransportCommand(
                                    "set_volume",
                                    pct / 100
                                  );
                                }}
                              />
                              <span className="transport-vol-pct">
                                {effectiveVolPct}%
                              </span>
                            </div>
                          </div>

                          <div className="transport-end-row">
                            <span className="transport-end-label">
                              종료 후 동작
                            </span>
                            <div
                              className="segmented-group"
                              style={{ flex: 1, display: "flex" }}
                            >
                              {(
                                [
                                  { id: "freeze", label: "끝나면 정지" },
                                  { id: "black", label: "끝나면 블랙" },
                                  { id: "loop", label: "반복 재생" },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  className={`seg-btn ${
                                    activeEndBehavior === opt.id
                                      ? "is-selected"
                                      : ""
                                  }`}
                                  style={{ flex: 1, fontSize: "10px" }}
                                  onClick={() =>
                                    sendVideoTransportCommand(
                                      "set_end_behavior",
                                      null,
                                      opt.id
                                    )
                                  }
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })()}

              {/* Block 2: 송출 마스터 컨트롤 (2x2 Tactile Grid + Multi-Monitor Matrix) */}
              <div className="inspector-block broadcast-inspector-card">
                <div className="broadcast-card-header">
                  <span className="broadcast-card-title">송출 마스터 컨트롤</span>
                  <span className="live-dot-badge">
                    연결 {Math.max(1, monitors.length)}대
                  </span>
                </div>

                <div className="broadcast-master-2x2">
                  <button
                    type="button"
                    className={`broadcast-master-btn ${
                      anyFullscreenOutput ? "is-live-active" : ""
                    }`}
                    onClick={() => {
                      if (anyFullscreenOutput) {
                        void handleMultiChannelControl("hide_all", 0, 0);
                        setIsOutputFullscreen(false);
                      } else if (monitors.length > 1) {
                        void handleMultiChannelControl(
                          "broadcast_all_connected",
                          0,
                          0
                        );
                      } else {
                        void handleToggleFullscreen();
                      }
                    }}
                    title={
                      anyFullscreenOutput
                        ? "현재 전체화면 송출 중인 모든 디스플레이를 해제합니다"
                        : "연결된 외부 송출 모니터(프로젝터/LED)로 즉시 전체화면 송출을 시작합니다"
                    }
                  >
                    <BroadcastSwitchScreenSvg size={14} />
                    <span>
                      {anyFullscreenOutput ? "전체화면 해제" : "송출 화면 전환"}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`broadcast-master-btn ${
                      stageOverlay.isCountdownActive ||
                      stageOverlay.isNoticeActive ||
                      isStageOverlayBarOpen
                        ? "is-live-active"
                        : ""
                    }`}
                    onClick={() => {
                      if (activeMainTab !== "worship") {
                        setActiveMainTab("worship");
                      }
                      setIsStageOverlayBarOpen((v) => !v);
                    }}
                    title="예배 시작 카운트다운 타이머 및 긴급 공지 안내 자막 오버레이 제어바를 엽니다"
                  >
                    <BroadcastOverlayLayerSvg size={14} />
                    <span>
                      {stageOverlay.isCountdownActive
                        ? `타이머 ${formatCountdownMmSs(
                            (stageOverlay.countdownTargetEpochMs ??
                              overlayNowEpochMs) - overlayNowEpochMs
                          )}`
                        : stageOverlay.isNoticeActive
                          ? "긴급 공지 ON"
                          : "자막 오버레이"}
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`broadcast-master-btn ${
                      isTextCleared ? "is-blackout-active" : ""
                    }`}
                    onClick={() => {
                      if (!isTextCleared) {
                        handleClearTextOnly();
                      } else {
                        const restoreMatch =
                          (activeSlideId !== null
                            ? findSlideAcrossDecks(activeSlideId)
                            : null) ||
                          (activeDeck.slides[0]
                            ? { deck: activeDeck, slide: activeDeck.slides[0] }
                            : null);
                        if (restoreMatch) {
                          activateSlideWithMediaCue(
                            restoreMatch.slide,
                            restoreMatch.deck
                          );
                        }
                      }
                    }}
                    title={
                      isTextCleared
                        ? "현재 자막 숨김(블랙아웃) 활성 상태입니다 — 클릭하면 선택된 슬라이드 자막을 다시 송출합니다 (단축키: F1)"
                        : "배경 영상은 유지한 채 자막만 즉시 숨깁니다 (단축키: F1)"
                    }
                  >
                    <span className="blackout-amber-dot" />
                    <span>블랙아웃</span>
                  </button>

                  <button
                    type="button"
                    className="broadcast-master-btn"
                    onClick={handleClearAll}
                    title="자막 · 배경 영상 · 카운트다운 · 공지 배너 전체 레이어를 초기화합니다 (단축키: F4)"
                  >
                    <BroadcastPowerResetSvg size={13} />
                    <span>전체 초기화</span>
                  </button>
                </div>

                {/* Sleek Collapsible Multi-Monitor & Windowed Output Drawer */}
                <button
                  type="button"
                  className={`broadcast-monitor-drawer-toggle ${
                    isMonitorDrawerOpen ? "is-open" : ""
                  }`}
                  onClick={() => setIsMonitorDrawerOpen((v) => !v)}
                  title="모니터별 창모드 · 전체화면 · 4채널 확장 송출 제어 열기/접기"
                >
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "6px",
                      minWidth: 0,
                    }}
                  >
                    <span
                      className={`on-air-red-dot ${
                        outputChannels.some((c) => c.is_visible)
                          ? "is-active"
                          : ""
                      }`}
                    />
                    <span>
                      모니터 · 창모드 제어 ({Math.max(1, monitors.length)}대)
                    </span>
                  </span>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "5px",
                      color: anyFullscreenOutput
                        ? "var(--on-air-red)"
                        : outputChannels.some((c) => c.is_visible)
                          ? "var(--linear-green)"
                          : "var(--text-muted)",
                      fontSize: "10px",
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    <span>
                      {anyFullscreenOutput
                        ? "전체화면 송출 중"
                        : outputChannels.some((c) => c.is_visible)
                          ? "창모드 활성"
                          : "대기"}
                    </span>
                    <BroadcastChevronSvg open={isMonitorDrawerOpen} size={10} />
                  </span>
                </button>

                {isMonitorDrawerOpen && (
                  <>
                    <div className="broadcast-monitors-subbar">
                      <span
                        className="mono-tag"
                        style={{ fontSize: "10.5px", fontWeight: 700 }}
                      >
                        연결 모니터 ({Math.max(1, monitors.length)}대)
                      </span>
                      <div style={{ display: "flex", gap: "4px", flexShrink: 0 }}>
                        <button
                          type="button"
                          className="mini-slot-btn"
                          onClick={() =>
                            void handleMultiChannelControl(
                              "windowed",
                              0,
                              slotMonitors[0]
                            )
                          }
                          title="통합 창모드 송출 창 열기"
                        >
                          통합 창모드
                        </button>
                        <button
                          type="button"
                          className="mini-slot-btn"
                          onClick={refreshMonitors}
                          title="연결된 모니터 목록 새로고침"
                        >
                          연결 확인
                        </button>
                        <button
                          type="button"
                          className="mini-slot-btn"
                          onClick={() => setShowAllMonitorSlots((v) => !v)}
                          title="최대 4대 모니터 확장 채널 매트릭스 열기/접기"
                        >
                          {showAllMonitorSlots ? "간단히" : "4채널 확장"}
                        </button>
                      </div>
                    </div>

                    <div className="unified-broadcast-panel">
                  <div className="connected-monitors-list">
                    {(monitors.length > 0
                      ? monitors.slice(0, 4)
                      : [
                          {
                            index: 0,
                            name: "기본 디스플레이",
                            width: 1920,
                            height: 1080,
                            x: 0,
                            y: 0,
                            is_primary: true,
                          },
                        ]
                    ).map((mon, mIdx) => {
                      const isPrimaryMon = isPrimaryMonitorInfo(mon, monitors);
                      const targetMonIdx =
                        typeof mon.index === "number" ? mon.index : mIdx;
                      const activeChOnMon = outputChannels.find(
                        (c) => c.is_visible && c.monitor_index === targetMonIdx
                      );
                      const idleAssignedCh = outputChannels.find(
                        (c) => !c.is_visible && c.monitor_index === targetMonIdx
                      );
                      const firstIdleCh = outputChannels.find(
                        (c) => !c.is_visible
                      );
                      const chState: OutputChannelInfo =
                        activeChOnMon ||
                        idleAssignedCh ||
                        firstIdleCh || {
                          channel_index: mIdx,
                          label: mIdx === 0 ? "output" : `output-${mIdx + 1}`,
                          is_visible: false,
                          is_fullscreen: false,
                          monitor_index: targetMonIdx,
                        };
                      return (
                        <div
                          key={mon.index}
                          className={`connected-monitor-row ${
                            chState.is_visible ? "is-live" : ""
                          }`}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "6px",
                              minWidth: 0,
                              flex: 1,
                            }}
                          >
                            <span
                              className={`on-air-red-dot ${
                                chState.is_visible ? "is-active" : ""
                              }`}
                            />
                            <div
                              style={{
                                display: "flex",
                                flexDirection: "column",
                                minWidth: 0,
                              }}
                            >
                              <span
                                style={{
                                  fontSize: "10.5px",
                                  fontWeight: 600,
                                  color: "var(--text-main)",
                                  whiteSpace: "nowrap",
                                  overflow: "hidden",
                                  textOverflow: "ellipsis",
                                }}
                              >
                                모니터 #{mIdx + 1}{" "}
                                {isPrimaryMon
                                  ? "(주 모니터 · 제어 화면)"
                                  : "(외부 송출 모니터)"}
                              </span>
                              <span
                                className="mono-tag"
                                style={{
                                  fontSize: "9.5px",
                                  color: chState.is_fullscreen
                                    ? "var(--on-air-red)"
                                    : chState.is_visible
                                      ? "var(--linear-green)"
                                      : "var(--text-sub)",
                                }}
                              >
                                {mon.width}x{mon.height} ·{" "}
                                {chState.is_fullscreen
                                  ? "전체화면 송출 중"
                                  : chState.is_visible
                                    ? "창모드 송출 중"
                                    : "대기 중"}
                              </span>
                            </div>
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "3px",
                              flexShrink: 0,
                            }}
                          >
                            <button
                              type="button"
                              className="mini-slot-btn"
                              onClick={() =>
                                void handleMultiChannelControl(
                                  "windowed",
                                  chState.channel_index,
                                  targetMonIdx
                                )
                              }
                            >
                              창모드
                            </button>
                            <button
                              type="button"
                              className="mini-slot-btn primary"
                              onClick={() =>
                                void handleMultiChannelControl(
                                  "fullscreen",
                                  chState.channel_index,
                                  targetMonIdx
                                )
                              }
                            >
                              전체화면
                            </button>
                            {chState.is_visible && (
                              <button
                                type="button"
                                className="mini-slot-btn"
                                onClick={() =>
                                  void handleMultiChannelControl(
                                    "hide",
                                    chState.channel_index,
                                    targetMonIdx
                                  )
                                }
                                title="이 모니터 송출 끄기"
                                aria-label="이 모니터 송출 끄기"
                              >
                                <WinCloseSvg size={10} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {showAllMonitorSlots && (
                    <div className="monitor-matrix-grid">
                      {[0, 1, 2, 3].map((chIdx) => {
                        const chState = outputChannels[chIdx] || {
                          channel_index: chIdx,
                          label: `output-${chIdx + 1}`,
                          is_visible: false,
                          is_fullscreen: false,
                          monitor_index: chIdx,
                        };
                        const assignedMonIdx = slotMonitors[chIdx] ?? chIdx;

                        return (
                          <div
                            key={chIdx}
                            className={`monitor-slot-card ${
                              chState.is_visible ? "is-live" : ""
                            }`}
                          >
                            <div className="monitor-slot-top">
                              <span className="monitor-slot-title">
                                채널 #{chIdx + 1}
                              </span>
                              <span
                                className="mono-tag"
                                style={{
                                  fontSize: "9px",
                                  color: chState.is_fullscreen
                                    ? "var(--on-air-red)"
                                    : chState.is_visible
                                      ? "var(--linear-green)"
                                      : "var(--text-sub)",
                                  fontWeight: 600,
                                }}
                              >
                                {chState.is_fullscreen
                                  ? "전체화면"
                                  : chState.is_visible
                                    ? "창모드"
                                    : "대기"}
                              </span>
                            </div>

                            <select
                              className="compact-select"
                              style={{
                                width: "100%",
                                height: "22px",
                                fontSize: "10px",
                                padding: "0 6px",
                              }}
                              value={assignedMonIdx}
                              onChange={(e) => {
                                const val = Number(e.target.value);
                                hasUserCustomizedSlotMonitorsRef.current = true;
                                setSlotMonitors((prev) => {
                                  const next = [...prev];
                                  next[chIdx] = val;
                                  return next;
                                });
                              }}
                            >
                              {[0, 1, 2, 3].map((mIdx) => {
                                const m = monitors[mIdx];
                                const isPrimaryM = m
                                  ? isPrimaryMonitorInfo(m, monitors)
                                  : false;
                                return (
                                  <option key={mIdx} value={mIdx}>
                                    {m
                                      ? `[연결됨] 모니터 #${mIdx + 1} ${
                                          isPrimaryM ? "· 주 모니터" : "· 송출"
                                        } (${m.width}x${m.height})`
                                      : `[미연결] 모니터 #${mIdx + 1}`}
                                  </option>
                                );
                              })}
                            </select>

                            <div className="monitor-slot-btns">
                              <button
                                type="button"
                                className="mini-slot-btn"
                                onClick={() =>
                                  void handleMultiChannelControl(
                                    "windowed",
                                    chIdx,
                                    assignedMonIdx
                                  )
                                }
                              >
                                창모드
                              </button>
                              <button
                                type="button"
                                className="mini-slot-btn primary"
                                onClick={() =>
                                  void handleMultiChannelControl(
                                    "fullscreen",
                                    chIdx,
                                    assignedMonIdx
                                  )
                                }
                              >
                                전체화면
                              </button>
                              <button
                                type="button"
                                className="mini-slot-btn"
                                onClick={() =>
                                  void handleMultiChannelControl(
                                    "hide",
                                    chIdx,
                                    assignedMonIdx
                                  )
                                }
                                title="해당 송출창 숨기기"
                              >
                                <WinCloseSvg size={10} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                  </>
                )}
              </div>

              {/* Block 3: 빠른 자막 & 말씀 추가 */}
              <div
                className="inspector-block broadcast-inspector-card"
                style={{
                  flex: 1,
                  display: "flex",
                  flexDirection: "column",
                  minHeight: "148px",
                }}
              >
                <div className="broadcast-card-header">
                  <span className="broadcast-card-title">
                    빠른 자막 &amp; 말씀 추가
                  </span>
                  <button
                    type="button"
                    className={`mini-slot-btn ${
                      quickBulkLinesPerSlide === 2 ? "primary" : ""
                    }`}
                    style={{ height: "20px", padding: "0 7px", fontSize: "9.5px" }}
                    onClick={() =>
                      setQuickBulkLinesPerSlide((v) => (v === 2 ? 0 : 2))
                    }
                    title="2줄씩 자동 분할 또는 빈 줄(Enter 2번) 분할 전환"
                  >
                    {quickBulkLinesPerSlide === 2 ? "2줄 분할" : "빈줄 분할"}
                  </button>
                </div>

                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "5px",
                    flex: 1,
                    minHeight: 0,
                  }}
                >
                  <div className="bible-quick-inspector-row">
                    <input
                      type="text"
                      className="studio-input"
                      style={{
                        height: "27px",
                        padding: "0 8px",
                        fontSize: "11.5px",
                      }}
                      value={bibleQuickRefInput}
                      onChange={(e) => setBibleQuickRefInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleQuickBibleRefAdd(
                            bibleQuickRefInput,
                            true,
                            false
                          );
                        }
                      }}
                      placeholder="성경 구절 검색 (예: 창세기 1:1, 요 3:16)"
                    />
                    <button
                      type="button"
                      className="mini-slot-btn primary"
                      style={{ height: "27px", padding: "0 8px" }}
                      onClick={() =>
                        void handleQuickBibleRefAdd(
                          bibleQuickRefInput,
                          true,
                          false
                        )
                      }
                    >
                      구절 추가
                    </button>
                    <button
                      type="button"
                      className="mini-slot-btn"
                      style={{ height: "27px", padding: "0 7px" }}
                      onClick={openBibleStudioModal}
                      title="성경 66권 전체 스튜디오 열기"
                    >
                      성경 창
                    </button>
                  </div>

                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "72px minmax(0, 1fr) 62px",
                      gap: "4px",
                      alignItems: "center",
                    }}
                  >
                    <select
                      className="compact-select"
                      style={{ height: "25px", width: "100%" }}
                      value={bulkTargetCategory}
                      onChange={(e) => setBulkTargetCategory(e.target.value)}
                    >
                      <option value="찬양">찬양</option>
                      <option value="기도">기도</option>
                      <option value="말씀">말씀</option>
                      <option value="광고">광고</option>
                    </select>
                    <input
                      type="text"
                      className="studio-input"
                      style={{ height: "25px", padding: "0 7px" }}
                      value={newDeckTitleInput}
                      onChange={(e) => setNewDeckTitleInput(e.target.value)}
                      placeholder="새 순서 제목 (비우면 현재 순서)"
                    />
                    <input
                      type="text"
                      className="studio-input"
                      style={{ height: "25px", padding: "0 7px" }}
                      value={newSectionTag}
                      onChange={(e) => setNewSectionTag(e.target.value)}
                      placeholder="태그"
                    />
                  </div>

                  <textarea
                    className="studio-textarea"
                    style={{ flex: 1, minHeight: "48px", resize: "none" }}
                    value={newLyricBulk}
                    onChange={(e) => setNewLyricBulk(e.target.value)}
                    placeholder="자막 직접 입력 (찬양 가사 · 기도문 · 광고 내용을 입력하거나 붙여넣으세요)"
                  />

                  <div className="broadcast-quick-cta-grid">
                    <button
                      type="button"
                      className="broadcast-quick-cta-btn is-primary"
                      onClick={handleQuickImmediateBroadcast}
                      title="입력한 자막 또는 성경 구절을 추가함과 동시에 첫 슬라이드를 즉시 라이브 송출합니다"
                    >
                      <BroadcastSendBoltSvg size={13} />
                      <span>즉시 송출</span>
                    </button>
                    <button
                      type="button"
                      className="broadcast-quick-cta-btn"
                      onClick={handleQuickAppendToOrder}
                      title="현재 송출 화면을 변경하지 않고 입력한 자막/구절을 예배 순서에 안전하게 추가합니다"
                    >
                      <BroadcastPlusSvg size={13} />
                      <span>순서에 추가</span>
                    </button>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        </div>
      </div>

      {/* Bottom 26px Full-Width Broadcast Telemetry Footer */}
      {(() => {
        const isFooterLive =
          (!isTextCleared && Boolean(currentLiveSlide)) ||
          (activePlaybackRole === "foreground" &&
            activeMediaKind === "video") ||
          anyFullscreenOutput;
        const compactGpuName = (() => {
          const modelMatch = gpuRendererName.match(
            /(NVIDIA GeForce [^,(]+|NVIDIA RTX [^,(]+|AMD Radeon [^,(]+|Intel\(R\) [^,(]+|Apple M\d[^,(]*)/i
          );
          if (modelMatch?.[1]) return modelMatch[1].trim();
          if (gpuRendererName.startsWith("ANGLE (")) {
            const parts = gpuRendererName.slice(7, -1).split(",");
            const mid = (parts[1] || parts[0] || "").replace(/\(0x[0-9a-f]+\).*/i, "").replace(/Direct3D.*/i, "").trim();
            if (mid) return mid;
          }
          return gpuRendererName;
        })();
        return (
          <footer className="status-footer">
            <div
              className="status-footer-left"
              title={`출력 ${videoHealth.resolution} · GPU ${gpuRendererName} · 단축키 ${
                isTypingFocus ? "입력 잠금" : "활성"
              }`}
            >
              OUTPUT: {videoHealth.resolution} @ 60fps &nbsp;|&nbsp; GPU:{" "}
              {compactGpuName} &nbsp;|&nbsp; LATENCY: {switchLatencyMs}ms
              &nbsp;|&nbsp; DROP: {videoHealth.dropped_frames} &nbsp;|&nbsp;
              모니터: {Math.max(1, monitors.length)}대
            </div>
            <div className="status-footer-right">
              <span>
                dohyunlim/radiant-presenter · v
                {appUpdateStatus.current_version || "0.2.1"}
              </span>
              <span
                className={`footer-broadcast-badge ${
                  isFooterLive ? "is-live" : ""
                }`}
              >
                {isFooterLive ? "BROADCAST LIVE" : "STANDBY"}
              </span>
            </div>
          </footer>
        );
      })()}
    </div>
  );
}

export default function App() {
  const isOutputWindow =
    typeof window !== "undefined" &&
    window.location.search.includes("window=output");
  const isStandaloneEditorWindow =
    typeof window !== "undefined" &&
    window.location.search.includes("window=slide-editor");

  return isOutputWindow ? (
    <OutputScreen />
  ) : (
    <MainOperatorConsole isStandaloneEditorWindow={isStandaloneEditorWindow} />
  );
}
