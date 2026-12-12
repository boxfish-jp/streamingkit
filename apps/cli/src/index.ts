import { SocketClient } from "socket_client";
import yargs, { type Argv } from "yargs";
import { hideBin } from "yargs/helpers";
import {
  AnimePlaybackMute,
  DEFAULT_UNMUTE_DELAY_MS,
} from "./anime_playback_mute.js";
import { ObsAudioInputs } from "./obs_audio_inputs.js";
import { ObsConnection } from "./obs_connection.js";
import { ObsDesktopAudioMute } from "./obs_desktop_audio_mute.js";
import { ObsMicMeter } from "./obs_mic_meter.js";
import { ObsStreamState } from "./obs_stream_state.js";
import { listAudioSinks } from "./playback_devices.js";
import { PlaybackQueues } from "./playback_queue.js";
import { PlaybackSounds } from "./playback_sounds.js";
import {
  adjustPlaybackVolume,
  loadPlaybackState,
  PLAYBACK_VOLUME_STEP,
  resetPlaybackChannel,
  resolvePlaybackStatePath,
  setPlaybackDevice,
  setPlaybackVolume,
  togglePlaybackMute,
  updatePlaybackState,
} from "./playback_state.js";
import { VoiceNotifier } from "./voice_notification.js";
import { DEFAULT_CHECK_DELAY_MS, WatchMicSignal } from "./watch_mic_signal.js";
import { WatchMprisPlayer } from "./watch_mpris_player.js";
import { WatchOrgFiles } from "./watch_org_files.js";
import { WatchPlaybackState } from "./watch_playback_state.js";
import { WatchStreamStart } from "./watch_stream_start.js";

const DEFAULT_OBS_URL = "ws://127.0.0.1:4455";
const DEFAULT_OBS_UNMUTE_DELAY_SECONDS = DEFAULT_UNMUTE_DELAY_MS / 1_000;
const DEFAULT_MIC_CHECK_DELAY_SECONDS = DEFAULT_CHECK_DELAY_MS / 1_000;
const START_BUTTON_WARNING_TEXT =
  "配信開始ボタンが押されていません。OBSの配信を開始してください。";
const NO_SIGNAL_WARNING_TEXT =
  "マイクから信号が来ていません。マイクの接続を確認してください。";

type PlaybackCommandRequest =
  | { kind: "show" }
  | { kind: "devices" }
  | {
      kind: "volume-down" | "volume-up" | "toggle-mute" | "reset";
      channel: number;
    }
  | { kind: "set-volume"; channel: number; volume: number }
  | { kind: "set-device"; channel: number; device: string };

const runPlaybackCommand = async (
  request: PlaybackCommandRequest,
  playbackConfig: string | undefined,
): Promise<void> => {
  if (request.kind === "devices") {
    console.log(JSON.stringify(await listAudioSinks()));
    return;
  }
  const path = resolvePlaybackStatePath(playbackConfig);
  if (request.kind === "show") {
    console.log(JSON.stringify(await loadPlaybackState(path)));
    return;
  }
  const updated = await updatePlaybackState(path, (state) => {
    switch (request.kind) {
      case "volume-down":
        return adjustPlaybackVolume(
          state,
          request.channel,
          -PLAYBACK_VOLUME_STEP,
        );
      case "volume-up":
        return adjustPlaybackVolume(
          state,
          request.channel,
          PLAYBACK_VOLUME_STEP,
        );
      case "set-volume":
        return setPlaybackVolume(state, request.channel, request.volume);
      case "toggle-mute":
        return togglePlaybackMute(state, request.channel);
      case "reset":
        return resetPlaybackChannel(state, request.channel);
      case "set-device":
        return setPlaybackDevice(state, request.channel, request.device);
    }
  });
  console.log(JSON.stringify(updated));
};

const channelPositional = <T>(yargs: Argv<T>): Argv<T & { channel: number }> =>
  yargs.positional("channel", {
    describe: "チャンネル番号",
    type: "number",
    demandOption: true,
  });

const main = async () => {
  let playbackRequest: PlaybackCommandRequest | null = null;
  const argv = await yargs(hideBin(process.argv))
    .command(
      "run [dir] [url]",
      "process directory",
      (yargs) => {
        return yargs
          .positional("dir", {
            describe: "directory path to process",
            type: "string",
            demandOption: true,
          })
          .positional("url", {
            describe: "server url",
            type: "string",
            demandOption: true,
          })
          .option("obs", {
            type: "boolean",
            default: true,
            describe: "OBS連携を有効にする",
          })
          .option("obs-url", {
            type: "string",
            default: process.env.OBS_WEBSOCKET_URL ?? DEFAULT_OBS_URL,
            describe: "OBS WebSocketのURL",
          })
          .option("obs-input", {
            type: "string",
            default: process.env.OBS_AUDIO_INPUT,
            describe: "OBSの音声ソース名（未指定なら自動検出）",
          })
          .option("obs-unmute-delay", {
            type: "number",
            default: DEFAULT_OBS_UNMUTE_DELAY_SECONDS,
            describe:
              "アニメのイベントが止まってからミュートを解除するまでの秒数",
          })
          .option("mic", {
            type: "boolean",
            default: true,
            describe: "配信開始後にOBSのマイク入力を監視する",
          })
          .option("obs-mic", {
            type: "string",
            default: process.env.OBS_MIC_INPUT,
            describe: "監視するOBSのマイク音声ソース名（未指定なら自動検出）",
          })
          .option("mic-check-delay", {
            type: "number",
            default: DEFAULT_MIC_CHECK_DELAY_SECONDS,
            describe: "配信開始からマイクを確認するまでの秒数",
          })
          .option("playback-config", {
            type: "string",
            describe: "再生状態ファイルのパス",
          });
      },
      (argv) => {
        console.log(`Watching directory: ${argv.dir}`);
        console.log(`Server URL: ${argv.url}`);
      },
    )
    .command(
      "playback",
      "再生設定",
      (yargs) => {
        return yargs
          .option("playback-config", {
            type: "string",
            describe: "再生状態ファイルのパス",
          })
          .command(
            "show",
            "再生状態を表示する",
            () => {},
            () => {
              playbackRequest = { kind: "show" };
            },
          )
          .command(
            "devices",
            "出力先一覧を表示する",
            () => {},
            () => {
              playbackRequest = { kind: "devices" };
            },
          )
          .command(
            "volume-down <channel>",
            "音量を下げる",
            (yargs) => channelPositional(yargs),
            (argv) => {
              playbackRequest = {
                kind: "volume-down",
                channel: Number(argv.channel),
              };
            },
          )
          .command(
            "volume-up <channel>",
            "音量を上げる",
            (yargs) => channelPositional(yargs),
            (argv) => {
              playbackRequest = {
                kind: "volume-up",
                channel: Number(argv.channel),
              };
            },
          )
          .command(
            "set-volume <channel> <volume>",
            "音量を設定する",
            (yargs) =>
              channelPositional(yargs).positional("volume", {
                describe: "音量",
                type: "number",
                demandOption: true,
              }),
            (argv) => {
              playbackRequest = {
                kind: "set-volume",
                channel: Number(argv.channel),
                volume: Number(argv.volume),
              };
            },
          )
          .command(
            "toggle-mute <channel>",
            "ミュートを切替える",
            (yargs) => channelPositional(yargs),
            (argv) => {
              playbackRequest = {
                kind: "toggle-mute",
                channel: Number(argv.channel),
              };
            },
          )
          .command(
            "reset <channel>",
            "チャンネルをリセットする",
            (yargs) => channelPositional(yargs),
            (argv) => {
              playbackRequest = {
                kind: "reset",
                channel: Number(argv.channel),
              };
            },
          )
          .command(
            "set-device <channel> <device>",
            "出力先を設定する",
            (yargs) =>
              channelPositional(yargs).positional("device", {
                describe: "出力先",
                type: "string",
                demandOption: true,
              }),
            (argv) => {
              playbackRequest = {
                kind: "set-device",
                channel: Number(argv.channel),
                device: String(argv.device),
              };
            },
          )
          .demandCommand(1, "You must specify a playback command");
      },
      () => {},
    )
    .demandCommand(1, "You must specify a command")
    .help()
    .strict()
    .parse();

  if (playbackRequest) {
    const playbackConfig = (argv as { playbackConfig?: unknown })
      .playbackConfig;
    await runPlaybackCommand(
      playbackRequest,
      typeof playbackConfig === "string" ? playbackConfig : undefined,
    );
    return;
  }

  const socketClient = new SocketClient();
  const voice = new VoiceNotifier((message) =>
    socketClient.emitMessage(message),
  );
  const dir = (argv.dir as string).trim();
  const url = (argv.url as string).trim();
  const playbackStateWatcher = new WatchPlaybackState(
    resolvePlaybackStatePath(
      typeof (argv as { playbackConfig?: unknown }).playbackConfig === "string"
        ? ((argv as { playbackConfig?: string }).playbackConfig as string)
        : undefined,
    ),
  );
  await playbackStateWatcher.ready;
  const playbackQueues = new PlaybackQueues((channel) =>
    playbackStateWatcher.getChannel(channel),
  );
  const playbackSounds = new PlaybackSounds({
    enqueue: (channel, buffer) => playbackQueues.enqueue({ channel, buffer }),
    emitMessage: (message) => socketClient.emitMessage(message),
  });
  const obsEnabled = argv.obs !== false;
  const micMonitoringEnabled = obsEnabled && argv.mic !== false;

  const micSignalWatcher = micMonitoringEnabled
    ? new WatchMicSignal({
        onWarning: () => voice.warn(NO_SIGNAL_WARNING_TEXT),
        checkDelayMs: (argv.micCheckDelay as number) * 1_000,
      })
    : null;
  const streamStartWatcher = obsEnabled
    ? new WatchStreamStart({
        onWarning: () => voice.warn(START_BUTTON_WARNING_TEXT),
      })
    : null;

  const handleStreamingChanged = (isStreaming: boolean) => {
    micSignalWatcher?.handleStreaming(isStreaming);
    streamStartWatcher?.handleStreaming(isStreaming);
  };

  const obsConnection = obsEnabled
    ? new ObsConnection({
        url: (argv.obsUrl as string).trim(),
        onConnected: (connected) => {
          if (connected && obsMicMeter) void obsAudioInputs?.resolveMic();
        },
        onInputVolumeMeters: (inputs) => obsMicMeter?.handleMeters(inputs),
        onStreamStateChanged: (isStreaming) =>
          obsStreamState?.handleStreamStateChanged(isStreaming),
      })
    : null;
  const obsAudioInputs = obsConnection
    ? new ObsAudioInputs(obsConnection, {
        desktopInputName:
          (argv.obsInput as string | undefined)?.trim() || undefined,
        micInputName: (argv.obsMic as string | undefined)?.trim() || undefined,
        desktopInputHint: "--obs-inputで音声ソース名を指定してください",
        micInputHint: "--obs-micで音声ソース名を指定してください",
      })
    : null;
  const obsDesktopAudioMute =
    obsConnection && obsAudioInputs
      ? new ObsDesktopAudioMute(obsConnection, obsAudioInputs, {
          onMuteApplied: (muted) => {
            voice.speak(muted ? "ミュートしました" : "ミュート解除しました");
          },
        })
      : null;
  const obsMicMeter =
    micMonitoringEnabled && obsAudioInputs
      ? new ObsMicMeter(obsAudioInputs, {
          onPeak: (peak) => micSignalWatcher?.handleMicPeak(peak),
        })
      : null;
  const obsStreamState = obsConnection
    ? new ObsStreamState(obsConnection, {
        onChanged: handleStreamingChanged,
      })
    : null;
  const animePlaybackMute = obsDesktopAudioMute
    ? new AnimePlaybackMute({
        setDesktopMuted: (muted) => obsDesktopAudioMute.setMuted(muted),
        unmuteDelayMs: (argv.obsUnmuteDelay as number) * 1_000,
      })
    : null;

  void obsConnection?.start();

  socketClient.on("message", (message) => {
    animePlaybackMute?.handleMessage(message);
    playbackSounds.handleMessage(message);
    if (message.type === "streaming_info") {
      streamStartWatcher?.handleStreamingInfo(message);
    }
  });
  socketClient.on("connect", () => {
    console.log("ハブと接続しました");
    playbackSounds.handleConnect();
  });
  socketClient.on("disconnect", () => {
    playbackSounds.handleDisconnect();
  });
  socketClient.on("connect_error", () => {
    playbackSounds.handleConnectError();
  });
  socketClient.setServerUrl(url);
  playbackSounds.startPing();

  const orgWatcher = new WatchOrgFiles(dir);
  orgWatcher.on("onChange", (oldFile, newFile) => {
    console.log("ファイルが変更されました");
    socketClient.emitMessage({
      type: "todoChanged",
      oldFile,
      newFile,
    });
  });
  const spotifyWatcher = new WatchMprisPlayer();
  spotifyWatcher.on("onChange", (message) => {
    console.log(`再生中: ${message.title} / ${message.artist}`);
    socketClient.emitMessage(message);
  });

  await orgWatcher.ready;

  const shutdown = async () => {
    playbackSounds.dispose();
    await playbackQueues.dispose();
    await playbackStateWatcher.dispose();
    micSignalWatcher?.dispose();
    streamStartWatcher?.dispose();
    await animePlaybackMute?.dispose();
    obsDesktopAudioMute?.dispose();
    obsStreamState?.dispose();
    await obsConnection?.dispose();
    await orgWatcher.dispose();
    spotifyWatcher.dispose();
    socketClient.disconnect();
  };
  const exit = () => {
    void shutdown()
      .catch((error) => console.error(error))
      .finally(() => process.exit(0));
  };
  process.once("SIGINT", exit);
  process.once("SIGTERM", exit);
};
main().catch((error) => {
  console.error(error);
  process.exit(1);
});
