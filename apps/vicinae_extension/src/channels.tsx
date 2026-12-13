import {
  Action,
  ActionPanel,
  Color,
  getPreferenceValues,
  Icon,
  Keyboard,
  List,
  showToast,
  Toast,
  useNavigation,
} from "@vicinae/api";
import { useEffect, useState } from "react";
import { runPlaybackCliJson } from "./cli.js";
import {
  findDuplicateKeyBindings,
  type KeyBinding,
  parseKeyBinding,
} from "./key_binding.js";
import {
  type AudioSink,
  defaultPlaybackChannels,
  expandHome,
  loadPlaybackChannels,
  type PlaybackChannel,
} from "./playback_state.js";

interface Preferences {
  "key-volume-down": string;
  "key-volume-up": string;
  "key-mute": string;
  "key-reset": string;
  "key-input": string;
  "key-device": string;
  "cli-command": string;
  "state-file": string;
}

const errorMessageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const shortcutOf = (binding: KeyBinding): Keyboard.Shortcut | undefined =>
  binding.kind === "shortcut" ? binding.shortcut : undefined;

interface DeviceListViewProps {
  cliCommand: string;
  playbackConfigPath: string;
  channel: number;
  currentDevice: string;
  onApplied: () => Promise<void>;
}

function DeviceListView(props: DeviceListViewProps) {
  const { pop } = useNavigation();
  const [sinks, setSinks] = useState<AudioSink[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = async (): Promise<void> => {
    setFailed(false);
    try {
      setSinks(
        await runPlaybackCliJson<AudioSink[]>(
          props.cliCommand,
          ["playback", "devices"],
          props.playbackConfigPath,
        ),
      );
    } catch {
      setSinks(null);
      setFailed(true);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const apply = async (sink: AudioSink): Promise<void> => {
    try {
      await runPlaybackCliJson<PlaybackChannel>(
        props.cliCommand,
        ["playback", "set-device", String(props.channel), sink.name],
        props.playbackConfigPath,
      );
      await showToast({
        style: Toast.Style.Success,
        title: `${sink.description}に設定しました`,
      });
      await props.onApplied();
      pop();
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "失敗しました",
        message: errorMessageOf(error),
      });
    }
  };

  if (failed) {
    return (
      <List>
        <List.EmptyView
          title="出力先を取得できませんでした"
          description="cliコマンドを確認してください"
          icon={Icon.Warning}
          actions={
            <ActionPanel>
              <Action title="再試行" onAction={() => void load()} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  const defaultRow: AudioSink = {
    name: "default",
    description: "既定の出力先",
    isDefault: false,
  };
  const rows = sinks ? [defaultRow, ...sinks] : [];

  return (
    <List navigationTitle="出力先を選択" isLoading={sinks === null}>
      {rows.map((sink) => {
        const isCurrent =
          props.currentDevice === "default"
            ? sink.name === "default"
            : sink.name === props.currentDevice;
        return (
          <List.Item
            key={sink.name}
            id={sink.name}
            title={sink.description}
            subtitle={sink.name}
            accessories={
              isCurrent ? [{ tag: { value: "現在", color: Color.Green } }] : []
            }
            actions={
              <ActionPanel>
                <Action
                  title="この出力先に設定"
                  onAction={() => void apply(sink)}
                />
              </ActionPanel>
            }
          />
        );
      })}
    </List>
  );
}

export default function ChannelsCommand() {
  const preferences = getPreferenceValues<Preferences>();
  const bindings = {
    volumeDown: parseKeyBinding(preferences["key-volume-down"], "h"),
    volumeUp: parseKeyBinding(preferences["key-volume-up"], "l"),
    mute: parseKeyBinding(preferences["key-mute"], "m"),
    reset: parseKeyBinding(preferences["key-reset"], "r"),
    input: parseKeyBinding(preferences["key-input"], "i"),
    device: parseKeyBinding(preferences["key-device"], "tab"),
  };
  const cliCommand = preferences["cli-command"]?.trim() || "cli";
  const statePath = expandHome(
    preferences["state-file"] || "~/.config/livestream_kit/playback.json",
  );

  const [channels, setChannels] = useState<PlaybackChannel[]>(() =>
    defaultPlaybackChannels(),
  );
  const [selectedChannel, setSelectedChannel] = useState(0);
  const [searchText, setSearchText] = useState("");
  const [inputChannel, setInputChannel] = useState<number | null>(null);
  const inputMode = inputChannel !== null;
  const { push } = useNavigation();

  useEffect(() => {
    const duplicates = findDuplicateKeyBindings([
      { label: "音量を下げる", binding: bindings.volumeDown },
      { label: "音量を上げる", binding: bindings.volumeUp },
      { label: "ミュート切替", binding: bindings.mute },
      { label: "リセット", binding: bindings.reset },
      { label: "音量を直接入力", binding: bindings.input },
      { label: "出力先を変更", binding: bindings.device },
    ]);
    if (duplicates.length > 0) {
      void showToast({
        style: Toast.Style.Failure,
        title: "同じキーが複数アクションに設定されています",
        message: duplicates.join(" / "),
      });
    }
  }, []);

  const reload = async (): Promise<void> => {
    setChannels(await loadPlaybackChannels(statePath));
  };

  useEffect(() => {
    void loadPlaybackChannels(statePath).then(setChannels);
  }, [statePath]);

  const runChannelAction = async (
    channel: number,
    args: string[],
    titleOf: (channel: PlaybackChannel) => string,
  ): Promise<void> => {
    try {
      const updated = await runPlaybackCliJson<PlaybackChannel>(
        cliCommand,
        ["playback", ...args, String(channel)],
        statePath,
      );
      await reload();
      await showToast({
        style: Toast.Style.Success,
        title: titleOf(updated),
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "失敗しました",
        message: errorMessageOf(error),
      });
    }
  };

  const volumeDown = (channel: number): Promise<void> =>
    runChannelAction(
      channel,
      ["volume-down"],
      (updated) => `音量 ${updated.volume}`,
    );
  const volumeUp = (channel: number): Promise<void> =>
    runChannelAction(
      channel,
      ["volume-up"],
      (updated) => `音量 ${updated.volume}`,
    );
  const toggleMute = (channel: number): Promise<void> =>
    runChannelAction(channel, ["toggle-mute"], (updated) =>
      updated.muted ? "ミュートしました" : "ミュート解除しました",
    );
  const resetChannel = (channel: number): Promise<void> =>
    runChannelAction(channel, ["reset"], () => "リセットしました");

  const openDeviceList = (channel: number, currentDevice: string): void => {
    push(
      <DeviceListView
        cliCommand={cliCommand}
        playbackConfigPath={statePath}
        channel={channel}
        currentDevice={currentDevice}
        onApplied={reload}
      />,
    );
  };

  const startInput = (channel: number): void => {
    setSearchText("");
    setInputChannel(channel);
  };

  const cancelInput = (): void => {
    setInputChannel(null);
    setSearchText("");
  };

  const confirmInput = async (): Promise<void> => {
    if (inputChannel === null || !searchText) return;
    try {
      const updated = await runPlaybackCliJson<PlaybackChannel>(
        cliCommand,
        ["playback", "set-volume", String(inputChannel), searchText],
        statePath,
      );
      setInputChannel(null);
      setSearchText("");
      await reload();
      await showToast({
        style: Toast.Style.Success,
        title: `音量 ${updated.volume}`,
      });
    } catch (error) {
      await showToast({
        style: Toast.Style.Failure,
        title: "失敗しました",
        message: errorMessageOf(error),
      });
    }
  };

  const searchActions: {
    binding: KeyBinding;
    run: (channel: number) => void;
  }[] = [
    {
      binding: bindings.volumeDown,
      run: (channel) => void volumeDown(channel),
    },
    { binding: bindings.volumeUp, run: (channel) => void volumeUp(channel) },
    { binding: bindings.mute, run: (channel) => void toggleMute(channel) },
    { binding: bindings.reset, run: (channel) => void resetChannel(channel) },
    {
      binding: bindings.input,
      run: (channel) => startInput(channel),
    },
    {
      binding: bindings.device,
      run: (channel) => {
        const current = channels.find((item) => item.channel === channel);
        openDeviceList(channel, current?.device ?? "default");
      },
    },
  ];

  const handleSearchTextChange = (text: string): void => {
    if (inputMode) {
      const digits = text.replace(/[^0-9]/g, "").slice(0, 3);
      setSearchText(digits);
      if (digits === "") setInputChannel(null);
      return;
    }
    const lastChar = text.slice(-1).toLowerCase();
    const matched = searchActions.find(
      (action) =>
        action.binding.kind === "search" && action.binding.char === lastChar,
    );
    if (matched) {
      setSearchText("");
      matched.run(selectedChannel);
      return;
    }
    setSearchText(text);
  };

  const isShiftTabDeviceBinding =
    bindings.device.kind === "shortcut" &&
    bindings.device.shortcut.key === "tab" &&
    bindings.device.shortcut.modifiers.length === 1 &&
    bindings.device.shortcut.modifiers[0] === "shift";

  return (
    <List
      filtering={false}
      searchText={searchText}
      onSearchTextChange={handleSearchTextChange}
      onSelectionChange={(id) => {
        const channel = Number(id);
        if (Number.isInteger(channel)) setSelectedChannel(channel);
      }}
      searchBarPlaceholder={
        inputMode ? "音量を入力 (0-200) Enterで確定" : "チャンネルを選択"
      }
      navigationTitle={
        inputChannel !== null ? `音量入力中: ${inputChannel}` : undefined
      }
    >
      {channels.map((channel) => (
        <List.Item
          key={channel.channel}
          id={String(channel.channel)}
          title={String(channel.channel)}
          subtitle={`音量 ${channel.volume}`}
          accessories={[
            { text: channel.device },
            {
              tag: {
                value: channel.muted ? "MUTE" : "UNMUTE",
                color: channel.muted ? Color.Red : Color.SecondaryText,
              },
            },
          ]}
          actions={
            <ActionPanel>
              {inputMode ? (
                <>
                  <Action
                    title="音量を確定"
                    onAction={() => void confirmInput()}
                  />
                  <Action title="入力を取消" onAction={cancelInput} />
                </>
              ) : (
                <>
                  <Action.Push
                    title="出力先を変更"
                    shortcut={shortcutOf(bindings.device)}
                    target={
                      <DeviceListView
                        cliCommand={cliCommand}
                        playbackConfigPath={statePath}
                        channel={channel.channel}
                        currentDevice={channel.device}
                        onApplied={reload}
                      />
                    }
                  />
                  {!isShiftTabDeviceBinding ? (
                    <Action.Push
                      title="出力先を変更"
                      shortcut={{ key: "tab", modifiers: ["shift"] }}
                      target={
                        <DeviceListView
                          cliCommand={cliCommand}
                          playbackConfigPath={statePath}
                          channel={channel.channel}
                          currentDevice={channel.device}
                          onApplied={reload}
                        />
                      }
                    />
                  ) : null}
                  <Action
                    title="音量を下げる"
                    shortcut={shortcutOf(bindings.volumeDown)}
                    onAction={() => void volumeDown(channel.channel)}
                  />
                  <Action
                    title="音量を上げる"
                    shortcut={shortcutOf(bindings.volumeUp)}
                    onAction={() => void volumeUp(channel.channel)}
                  />
                  <Action
                    title="ミュート切替"
                    shortcut={shortcutOf(bindings.mute)}
                    onAction={() => void toggleMute(channel.channel)}
                  />
                  <Action
                    title="音量を直接入力"
                    shortcut={shortcutOf(bindings.input)}
                    onAction={() => startInput(channel.channel)}
                  />
                  <Action
                    title="リセット"
                    shortcut={shortcutOf(bindings.reset)}
                    onAction={() => void resetChannel(channel.channel)}
                  />
                  <Action
                    title="更新"
                    shortcut={Keyboard.Shortcut.Common.Refresh}
                    onAction={() => void reload()}
                  />
                </>
              )}
            </ActionPanel>
          }
        />
      ))}
    </List>
  );
}
