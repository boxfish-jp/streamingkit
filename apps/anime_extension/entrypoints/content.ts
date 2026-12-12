import type { MediaInfoMessage } from "kit_models";
import {
  SCRIPT_SETTINGS_KEY,
  type ScriptSetting,
} from "~/models/script_setting";

const CHECK_INTERVAL = 100;
const MISSING_VIDEO_TICKS = 20;
const ENDED_TICKS = 5;

let intervalId: ReturnType<typeof setInterval> | null = null;
let lastSent: AnimeVideoInfo | null = null;
let hasSyncedOnce = false;

const SITE_NAME = (() => {
  const hostname = window.location.hostname;
  if (hostname === "video.unext.jp") return "u-next";
  if (hostname === "www.youtube.com") return "youtube";
  if (hostname === "www.nicovideo.jp") return "nicovideo";
  return null;
})();

interface AnimeVideoInfo {
  title: string;
  episode: string;
  progressSeconds: number;
  durationSeconds: number;
  playbackStatus: "Playing" | "Paused";
}

const extractAnimeInfo = (video: HTMLVideoElement): AnimeVideoInfo | null => {
  const playbackStatus = video.paused ? "Paused" : "Playing";

  if (SITE_NAME === "u-next") {
    const h2 = document.querySelector("h2");
    const h3 = document.querySelector("h3");
    if (!h2 || !h3) return null;
    const title = h2.textContent?.trim() ?? "";
    const episode = h3.textContent?.trim() ?? "";
    const progressSeconds = Math.floor(video.currentTime);
    const durationSeconds = video.duration;
    if (!title || Number.isNaN(durationSeconds)) return null;
    return { title, episode, progressSeconds, durationSeconds, playbackStatus };
  }

  if (SITE_NAME === "youtube") {
    const title = document.title.replace(/ - YouTube$/, "");
    const progressSeconds = Math.floor(video.currentTime);
    const durationSeconds = video.duration;
    if (!title || Number.isNaN(durationSeconds)) return null;
    return {
      title,
      episode: "",
      progressSeconds,
      durationSeconds,
      playbackStatus,
    };
  }

  if (SITE_NAME === "nicovideo") {
    const title = document.title.replace(/ - ニコニコ動画$/, "");
    const progressSeconds = Math.floor(video.currentTime);
    const durationSeconds = video.duration;
    if (!title || Number.isNaN(durationSeconds)) return null;
    return {
      title,
      episode: "",
      progressSeconds,
      durationSeconds,
      playbackStatus,
    };
  }

  return null;
};

const hasChanged = (info: AnimeVideoInfo): boolean =>
  !lastSent ||
  info.title !== lastSent.title ||
  info.episode !== lastSent.episode ||
  info.progressSeconds !== lastSent.progressSeconds ||
  info.playbackStatus !== lastSent.playbackStatus;

const STOPPED_MEDIA_INFO: MediaInfoMessage = {
  type: "mediaInfo",
  kind: "anime",
  title: "",
  episode: "",
  progressSeconds: 0,
  durationSeconds: 0,
  artist: "",
  album: "",
  artworkUrl: "",
  uri: "",
  playbackStatus: "Stopped",
};

const sendStopped = () => {
  if (!lastSent) return;
  lastSent = null;
  chrome.runtime.sendMessage(STOPPED_MEDIA_INFO).catch(() => {});
};

const startWatching = () => {
  if (intervalId !== null) return;

  let missingVideoTicks = 0;
  let endedTicks = 0;

  intervalId = setInterval(() => {
    const video = document.querySelector<HTMLVideoElement>("video");
    if (!video) {
      missingVideoTicks += 1;
      endedTicks = 0;
      if (missingVideoTicks >= MISSING_VIDEO_TICKS) sendStopped();
      return;
    }
    missingVideoTicks = 0;

    if (video.ended) {
      endedTicks += 1;
      if (endedTicks >= ENDED_TICKS) sendStopped();
      return;
    }
    endedTicks = 0;

    const info = extractAnimeInfo(video);
    if (!info || !hasChanged(info)) return;

    lastSent = info;

    chrome.runtime.sendMessage({
      type: "mediaInfo",
      kind: "anime",
      ...info,
      artist: "",
      album: "",
      artworkUrl: "",
      uri: "",
    } as MediaInfoMessage);
  }, CHECK_INTERVAL);
};

const stopWatching = () => {
  if (intervalId !== null) {
    clearInterval(intervalId);
    intervalId = null;
  }
  sendStopped();
};

const syncState = async () => {
  if (!SITE_NAME) return;

  const settingsResult = await chrome.storage.local.get(SCRIPT_SETTINGS_KEY);
  const settings =
    (settingsResult[SCRIPT_SETTINGS_KEY] as ScriptSetting[]) ?? [];
  const setting = settings.find((s) => s.name === SITE_NAME);

  if (setting?.enabled) {
    if (hasSyncedOnce || !setting.defaultOff) {
      startWatching();
    } else {
      stopWatching();
    }
  } else {
    stopWatching();
  }

  hasSyncedOnce = true;
};

export default defineContentScript({
  matches: [
    "*://video.unext.jp/play/*",
    "*://www.youtube.com/watch*",
    "*://www.nicovideo.jp/watch/*",
  ],
  async main() {
    if (!SITE_NAME) return;
    window.addEventListener("pagehide", sendStopped);
    chrome.storage.onChanged.addListener(async (_, area) => {
      if (area !== "local") return;
      await syncState();
    });
    await syncState();
  },
});
