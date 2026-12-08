# GitHub source control

VBACODE talks to GitHub through a personal access token (PAT) and the local `git` executable. The token and all GitHub API calls stay in the Electron main process; the renderer only receives the account summary and repository metadata.

## Connect

1. Create a token at <https://github.com/settings/tokens>. A classic token needs `repo` and `read:user`; a fine-grained token needs repository contents read/write for the repositories you want to use.
2. Open **Extensions → Features → GitHub → Install**, then the **Source Control** icon.
3. Paste the token and connect. The token is encrypted with the OS keychain when Electron reports encryption available.

## What works

- Account summary and repository list (open any repository on GitHub).
- Detect whether the current project folder is inside a Git work tree.
- Show branch, ahead/behind counts, remote URL, changed files and the last six commits.
- `git add -A` + commit with a message.
- Push the current branch to the GitHub `origin` using the stored token.

## What is intentionally not automatic

- VBACODE does not rewrite your Git identity. If `git commit` reports a missing `user.name`/`user.email`, set it in Git and retry.
- VBACODE does not force-push, reset, or discard changes.
- Committing stages **all** changes in the repository, the same as `git add -A` on the command line.
- Only GitHub HTTPS/SSH `origin` remotes are accepted for push. Authentication uses a short-lived authenticated URL and all command output is sanitised before it reaches the UI.
- The token is never written to settings JSON, logs or localStorage.

## Typical flow

1. Open a `.xlsm`/`.xlam` project that lives inside a Git repository, or initialise one with `git init` and add a GitHub remote.
2. Review **Changes**.
3. Write a commit message and choose **Commit all** or **Commit & push**.
4. Use GitHub itself for pull requests, reviews and releases.

The integration is deliberately small: it is change tracking and publishing from the editor, not a replacement for a full Git client.
