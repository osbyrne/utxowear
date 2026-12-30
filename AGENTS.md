## Version Control (Jujutsu)

Use `jj` (Jujutsu) instead of `git` for all version control operations in this repository.

- Do not run `git` commands directly unless a tool strictly requires git plumbing with no `jj` equivalent.
- If `.jj/` is not yet present in a fresh clone, initialize a colocated workspace first with `jj git init --colocate`.
- Pass `--no-pager` (or set `PAGER=cat`) for non-interactive output when inspecting history or diffs.
- Common equivalents:
  - Inspect state and history: `jj status`, `jj diff`, `jj log`
  - Record work: `jj describe -m "<message>"`, `jj new`, `jj commit -m "<message>"`
  - Reorganize changes: `jj squash`, `jj rebase`, `jj split`, `jj undo`
  - Sync with remote: `jj git fetch`, `jj bookmark set <branch> -r <rev>`, `jj git push --bookmark <branch>`

## Naming

Every name you choose, for files, scripts, directories, functions, variables, classes, commits, branches, anything, must use precise professional vocabulary. Choose the word a 1972 IBM engineer would write in a specification. No slang, no casual shorthand, no cute or clever names, no words borrowed from chat culture. This applies universally, not only to the one example that follows: a script that deploys dashboards is `deploy_dashboards.sh, not push_dashboards.sh. That is one illustration of the principle, not the extent of it.
