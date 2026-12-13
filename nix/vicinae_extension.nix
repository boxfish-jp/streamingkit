{
  deps,
  lib,
  mkNodeApp,
  node,
  pnpm,
  src,
  turbo,
  version,
}:
mkNodeApp {
  pname = "vicinae_extension";
  depsHash = "sha256-gvQYldJwzwpfcpLIO8JycGSbNbFBp1S/t4XhH+gu9E0=";
  inherit
    pnpm
    src
    version
    ;
  packageManager = "pnpm";
  nodejs = node;
  nativeBuildInputs = [ turbo ];
  preBuild = ''
    export HOME="$TMPDIR/home"
    mkdir -p "$HOME"
  '';
  buildCommand = "turbo build --filter=streaming-kit-playback";
  installPhase = ''
    runHook preInstall
    mkdir -p $out/share/vicinae/extensions/vicinae-extension-streaming-kit-playback-0
    cp -a $HOME/.local/share/vicinae/extensions/streaming-kit-playback/. $out/share/vicinae/extensions/vicinae-extension-streaming-kit-playback-0/
    runHook postInstall
  '';
}
