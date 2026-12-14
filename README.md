# livestream_kit
## なにこれ
このリポジトリは、[ふぐお](https://www.nicovideo.jp/user/98746932/live_programs)が配信中に使用している配信ツールです。

## 動画コマンドを追加したい方へ
`video`ディレクトリに使用したい動画のファイルを追加してください。
その動画のファイル名=コマンド名になります。  
その後、プルリクエストを送ってください。短めの動画だったら、多分マージします。  

## 使い方

### 1. VoicePeakのセットアップ
CLIで実行可能なVoicePeakのバイナリが入ったディレクトリを`./voicepeak/mountspace/Voicepeak/`に配置します。  
CLIが実行できるvoicepeakの実行ファイルが`./voicepeak/mountspace/Voicepeak/voicepeak`になるようにしてください。  

### 2. オーケストレーターのセットアップ
まず、以下のようにspotifyのAPIを使用するためのクレデンシャルを.envファイルに書き込んでください。  

```.env
SPOTIFY_CLIENT_ID=hogeID
SPOTIFY_CLIENT_SECRET=hogeSecret
SPOTIFY_REFRESH_TOKEN=hogeToken
```

.envはこのリポジトリのルートディレクトリに配置してください。  

次に、以下のコマンドでオーケストレーターとハブを起動します。

```bash
docker compose -f docker-compose..yml up orchestrator hub
```

### 3. 音声再生（CLI）とVicinae拡張（Audio Player）

#### CLI再生

音声の再生は `cli run` が行います。ハブから受け取った合成音声はCh0へ出力されます。エラーや接続情報はCh4へ出力されます。

ソースから実行する場合は `ffmpeg` とPipeWire（`pw-play` / `pw-dump`）が必要です。Nix経由では同梱されます。

#### 状態ファイルとCLI操作

チャンネルの音量・ミュート・出力先は再生状態ファイルに保存されます。既定は `~/.config/livestream_kit/playback.json` です。`--playback-config` を指定した場合はそちらが使われます。Nixのモジュールでは `programs.streaming-kit-cli.playbackStateFile` で指定できます。

ターミナルからも変更できます。

```bash
cli playback show
cli playback volume-up 0
cli playback toggle-mute 0
cli playback devices
cli playback set-device 0 <devicesのname>
```

- チャンネルは0から4です。
- 出力先は `cli playback devices` の出力にある `name` を指定します。
- Vicinae拡張から操作する場合は、拡張の設定にある再生状態ファイルのパスと揃えてください。

#### Vicinae拡張

Audio Player は Vicinae 拡張です。ルート検索で「Audio Player」を開きます。

基本操作は次のとおりです。キーは拡張の設定で変更できます。

- `h` / `l`: 音量を下げる / 上げる。ミュート中は解除されます。
- `m`: ミュートを切り替えます。
- `r`: 選択中チャンネルをリセットします。
- `i`: 音量を数字で入力します。
- `tab` またはEnter: 出力先一覧を開きます。

チャンネル選択の `j` / `k` は、Vicinae側のvimキーバインド設定（[Vicinaeの設定](https://docs.vicinae.com/config)）が有効なことが前提です。矢印キーでも移動できます。

開発ビルドは、依存を導入しVicinaeを起動した状態で実行します。

```bash
pnpm i
cd apps/vicinae_extension && pnpm dev
```

Nixでは `programs.streaming-kit-cli.enable` と併せて `programs.streaming-kit-cli.vicinaeExtension.enable` を有効にするとインストールされます。  

### 4. エフェクトページのセットアップ
以下のコマンドでhtmlファイルをビルドします。  

```bash
# 依存関係のインストール
pnpm i

pnpm effect build
```

ビルドされたhtmlファイルを配信ソフトのブラウザソース等で読み込みます。  

### 5. OBSのデスクトップ音声ミュート

OBS 28以降のWebSocketサーバーを使い、アニメ再生中だけデスクトップ音声をミュートします。

OBSの「ツール」→「WebSocketサーバー設定」でサーバーを有効にし、認証を無効にしてください。既定のポートは`4455`です。

```bash
cli run ~/dev http://192.168.68.11:8888
```

アニメの再生イベント（`mediaInfo` / `kind: "anime"` / `playbackStatus: "Playing"`）を受け取るとミュートし、最後のイベントから10秒経つと解除します。

ミュート・解除を適用すると、`instSynthesize`をCh4へ送って「ミュートしました」「ミュート解除しました」と読み上げます。

音声ソース名はOBSの`GetSpecialInputs`から自動検出するため、日本語の「デスクトップ音声」もそのまま使えます。カスタムの音声出力キャプチャを使う場合は`--obs-input`で名前を指定してください。

| オプション | 既定値 | 説明 |
| --- | --- | --- |
| `--obs` / `--no-obs` | 有効 | OBS連携の有効・無効 |
| `--obs-url` | `ws://127.0.0.1:4455` | OBS WebSocketのURL |
| `--obs-input` | 自動検出 | ミュートする音声ソース名 |
| `--obs-unmute-delay` | `10` | イベントが止まってから解除するまでの秒数 |

環境変数`OBS_WEBSOCKET_URL`と`OBS_AUDIO_INPUT`でも指定できます。

### 6. マイクの無信号監視

配信開始から2分後にOBSのマイク入力を確認し、音声信号が来ていない場合はCh4で警告します。

OBSの「配信開始」ボタンが押されていないのに、ニコニコ/YouTube側で配信開始を検知した場合は、15秒後に警告します。

マイク音声ソースは`GetSpecialInputs`から自動検出します。カスタムの音声入力を使う場合は`--obs-mic`で名前を指定してください。

| オプション | 既定値 | 説明 |
| --- | --- | --- |
| `--mic` / `--no-mic` | 有効 | マイク監視の有効・無効 |
| `--obs-mic` | 自動検出 | 監視するマイク音声ソース名 |
| `--mic-check-delay` | `120` | 配信開始から確認するまでの秒数 |

環境変数`OBS_MIC_INPUT`でも指定できます。

## システム図

![system](./docs/system.png)  

[細かい技術的詳細はここから](https://qiita.com/boxfish_jp/items/703f8dc2d4674bf6802b)

もし、なにか疑問等あれば、Issueやニコ生のコメント、TwitterのDM等でお知らせください。  
