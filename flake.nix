{
  description = "Pinned toolchain for utxowear development, verification, and deployment";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixpkgs-unstable";
    git-hooks = {
      url = "github:cachix/git-hooks.nix";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs =
    {
      nixpkgs,
      git-hooks,
      ...
    }:
    let
      supportedSystems = [
        "aarch64-darwin"
        "x86_64-linux"
        "aarch64-linux"
      ];
      forAllSystems =
        f:
        nixpkgs.lib.genAttrs supportedSystems (
          system:
          let
            pkgs = nixpkgs.legacyPackages.${system};
            preCommit = git-hooks.lib.${system}.run {
              src = ./.;
              hooks = {
                nixfmt.enable = true;
                check-merge-conflicts.enable = true;
                oxfmt = {
                  enable = true;
                  package = pkgs.oxfmt;
                };
                oxlint = {
                  enable = true;
                  package = pkgs.oxlint;
                };
              };
            };
          in
          f {
            inherit
              system
              pkgs
              preCommit
              ;
          }
        );
    in
    {
      checks = forAllSystems (
        { preCommit, ... }: {
          pre-commit-check = preCommit;
        }
      );

      devShells = forAllSystems (
        { pkgs, preCommit, ... }:
        {
          default = pkgs.mkShellNoCC {
            packages = [
              pkgs.bun
              # Vitest requires Node.js 22.13 or later for node:sqlite.
              pkgs.nodejs_24
              pkgs.oxlint
              pkgs.oxfmt
              pkgs.opentofu
            ]
            ++ preCommit.enabledPackages;
            shellHook = preCommit.shellHook;
          };
        }
      );
    };
}
