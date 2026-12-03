{
  command,
  deps,
  mkNodeApp,
  name,
  node,
  pnpm,
  src,
  preBuild ? "",
  nativeBuildInputs ? [ ],
}:
mkNodeApp {
  pname = "check-${name}";
  inherit
    deps
    nativeBuildInputs
    pnpm
    preBuild
    src
    ;
  nodejs = node;
  packageManager = "pnpm";
  buildCommand = command;
  installPhase = ''
    runHook preInstall
    mkdir -p $out/bin
    cat > $out/bin/${name} <<EOF
    #!/usr/bin/env bash
    set -euo pipefail
    echo "${name}: ok"
    EOF
    chmod +x $out/bin/${name}
    runHook postInstall
  '';
}
