{
  description = "配信ツール";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
    nix-node-build = {
      url = "github:boxfish-jp/nix-node-build";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    {
      self,
      nixpkgs,
      flake-utils,
      nix-node-build,
      ...
    }:
    flake-utils.lib.eachDefaultSystem (
      system:
      let
        pkgs = import nixpkgs { inherit system; };
        pnpm = pkgs.pnpm_11;
        node = pkgs.nodejs_24;
        version = "v1.0.21";
        desktopSrc = fetchTarball {
          url = "https://github.com/boxfish-jp/streamingkit/releases/download/${version}/app-ubuntu-latest.tar.gz";
          sha256 = "sha256:1p9zzw78g3clq7xfw5az7iqijca0jil287zdgny0j386qjh8n354";
        };
        src = pkgs.fetchFromGitHub {
          owner = "boxfish-jp";
          repo = "streamingkit";
          rev = version;
          hash = "sha256-xmbe3J1E9sRHFYxJolQzAmczM2BYQIaTjuWXFbWrPXY=";
        };
        depsHash = "sha256-15Sw3rg5fTVeLUmZpC5FORtsgK33/Y/d4rU+f4WXN1s=";
        deps = nix-node-build.lib.mkNodeDeps {
          inherit
            depsHash
            pkgs
            pnpm
            src
            ;
          packageManager = "pnpm";
        };
        checkDepsHash = "sha256-15Sw3rg5fTVeLUmZpC5FORtsgK33/Y/d4rU+f4WXN1s=";
        checkSrc = ./.;
        checkDeps = nix-node-build.lib.mkNodeDeps {
          inherit
            pkgs
            pnpm
            ;
          depsHash = checkDepsHash;
          src = checkSrc;
          packageManager = "pnpm";
        };
        biomePatch = pkgs.lib.optionalString pkgs.stdenv.isLinux ''
          biome_bin=$(find node_modules/.pnpm -path '*/@biomejs/cli-linux-*/biome' -type f -print -quit)
          if [ -n "$biome_bin" ]; then
            patchelf \
              --set-interpreter "${pkgs.stdenv.cc.bintools.dynamicLinker}" \
              --set-rpath "${pkgs.glibc}/lib" \
              "$biome_bin"
          fi
        '';
        wxtPrepare = ''
          if [ ! -d apps/anime_extension/.wxt ]; then
            pnpm turbo run build --filter=anime_extension^...
            (
              cd apps/anime_extension
              CI=1 ./node_modules/.bin/wxt prepare
            )
          fi
        '';
        mkNodeApp = args: nix-node-build.lib.mkNodeApp ({ inherit pkgs; } // args);
        mkApp =
          file:
          pkgs.callPackage file {
            inherit
              deps
              mkNodeApp
              node
              pnpm
              src
              version
              ;
          };
        mkCheck =
          name: command: extraArgs:
          pkgs.callPackage ./nix/check.nix (
            {
              inherit
                command
                mkNodeApp
                name
                node
                pnpm
                ;
              deps = checkDeps;
              src = checkSrc;
            }
            // extraArgs
          );
      in
      let
        checks = {
          lint = mkCheck "lint" "pnpm lint" {
            preBuild = biomePatch;
            nativeBuildInputs = pkgs.lib.optional pkgs.stdenv.isLinux pkgs.patchelf;
          };
          typecheck = mkCheck "typecheck" "pnpm typecheck" {
            preBuild = wxtPrepare;
          };
          test = mkCheck "test" "pnpm test" { };
          build = mkCheck "build" "pnpm build" {
            preBuild = wxtPrepare;
          };
        };
      in
      {
        packages.default = self.packages.${system}.cli;
        formatter = pkgs.nixfmt-tree;
        packages.cli = mkApp ./nix/cli.nix;
        packages.desktop = pkgs.callPackage ./nix/desktop.nix {
          inherit
            version
            desktopSrc
            ;
        };
        packages.hub = mkApp ./nix/hub.nix;
        packages.voicevox_connector = mkApp ./nix/voicevox_connector.nix;
        packages.stream_orchestrator = mkApp ./nix/stream_orchestrator.nix;
        inherit checks;
        apps = {
          lint = {
            type = "app";
            program = "${checks.lint}/bin/lint";
            meta = {
              description = "biome で lint とフォーマットを検査する";
            };
          };
          typecheck = {
            type = "app";
            program = "${checks.typecheck}/bin/typecheck";
            meta = {
              description = "TypeScript の型検査を実行する";
            };
          };
          test = {
            type = "app";
            program = "${checks.test}/bin/test";
            meta = {
              description = "テストを実行する";
            };
          };
          build = {
            type = "app";
            program = "${checks.build}/bin/build";
            meta = {
              description = "全パッケージをビルドして検証する";
            };
          };
        };
        devShells.default = pkgs.callPackage ./nix/devshell.nix {
          inherit pnpm node;
        };
      }
    )
    // {
      homeManagerModules = import ./nix/home-modules.nix { inherit self; };
    };
}
