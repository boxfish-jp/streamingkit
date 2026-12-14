/// <reference types="@vicinae/api">

/*
 * This file is auto-generated from the extension's manifest.
 * Do not modify manually. Instead, update the `package.json` file.
 */

type ExtensionPreferences = {
  /** 音量を下げるキー - h / ctrl+h のように修飾キーとキーを + でつなぐ */
  "key-volume-down"?: string;

  /** 音量を上げるキー - h / ctrl+h のように修飾キーとキーを + でつなぐ */
  "key-volume-up"?: string;

  /** ミュート切替のキー - h / ctrl+h のように修飾キーとキーを + でつなぐ */
  "key-mute"?: string;

  /** リセットのキー - h / ctrl+h のように修飾キーとキーを + でつなぐ */
  "key-reset"?: string;

  /** 音量の数字入力のキー - h / ctrl+h のように修飾キーとキーを + でつなぐ */
  "key-input"?: string;

  /** 出力先一覧のキー - tab / shift+tab のように修飾キーとキーを + でつなぐ */
  "key-device"?: string;

  /** CLIコマンド - 再生設定を更新するcliコマンド */
  "cli-command"?: string;

  /** 再生状態ファイル - playback.json のパス（~ でホームに展開する） */
  "state-file"?: string;
};

declare type Preferences = ExtensionPreferences;

declare namespace Preferences {
  /** Command: Audio Player */
  export type Channels = Omit<ExtensionPreferences, never> & {};
}

declare namespace ToolPreferences {}

declare namespace Arguments {
  /** Command: Audio Player */
  export type Channels = {};
}
