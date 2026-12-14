{
  deps,
  lib,
  mkNodeApp,
  node,
  pnpm,
  src,
  turbo,
}:
mkNodeApp {
  pname = "vicinae_extension";
  inherit
    deps
    pnpm
    src
    ;
  packageManager = "pnpm";
  nodejs = node;
  nativeBuildInputs = [ turbo ];
  preBuild = ''
    export HOME="$TMPDIR/home"
    mkdir -p "$HOME"
  '';
  buildCommand = "turbo build --filter=audio-player";
  installPhase = ''
    runHook preInstall
    mkdir -p $out/share/vicinae/extensions/vicinae-extension-audio-player-0
    cp -a $HOME/.local/share/vicinae/extensions/audio-player/. $out/share/vicinae/extensions/vicinae-extension-audio-player-0/
    runHook postInstall
  '';
}
