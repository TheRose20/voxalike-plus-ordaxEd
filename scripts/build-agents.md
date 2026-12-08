# Generated extension build — not the development source tree

Repository: https://github.com/TheRose20/voxalike-plus-ordaxEd

This archive is intended for installation. Its JavaScript includes concatenated
source fragments and embedded WASM models. Do not treat it as the source project.

## Before editing

1. Preserve this build and any custom modifications. Never overwrite an already
   modified build with upstream files without first identifying its changes.
2. Read `BUILD-INFO.json`: `commit` identifies the base revision; `dirty: true`
   means uncommitted changes were present, so the SHA alone cannot reproduce it.
   A `null` commit/dirty means Git information was unavailable, not a clean build.
3. Obtain the corresponding source tree from the repository or the author.
   Do not assume the latest `dev` matches this build. For dirty/custom builds,
   request the exact sources, including uncommitted changes.
4. Read `AGENTS.md` and `DEV.md` in the source repository, inspect Git status,
   branch and full commit SHA, and agree on a base before starting a task branch.
5. Edit the source files, run the documented checks, then rebuild with `build.sh`.
   Return reviewable sources (branch/PR, or source snapshot plus Git bundle)
   along with the installable build. A release ZIP alone is not a source handoff.

If source access or tools are unavailable, say so explicitly. Preserve the
original archive. Before editing generated files, explain the limitation and
agree on a recovery plan; provide a patch and a record of changed files.
Never claim a build or browser test passed unless it was actually run.

Do not send audio, settings or personal data to third-party services. The only
allowed external service request in the extension is a user-triggered GitHub
update check. Do not add dependencies or change recording/storage formats
without understanding source-project constraints.
