# Greenlight for Claude Code

Puts [Greenlight](https://meddlingidiot.com/greenlight)'s stoplight beside the chat in the Claude
desktop app, and tells your sessions when builds start and finish.

- **A small stoplight beside the message box** shows the same red, yellow or green as Greenlight
  itself, and breathes while something is building. Click it for the pane. Where space is tight it
  is three bare dots; with a side panel open there may be no room for it at all.
- **The pane** adds what is running and the latest results, with links. `/greenlight` opens it too,
  also in a terminal.
- **A toast** says when a build starts, passes or fails.
- **Claude knows too.** Your next message carries what changed since the last one, and Claude can
  look up the builds, or ask to be told when one finishes and carry on from there. Try "push this,
  and fix it if the build fails".

## Choosing what you hear about

News of every build is on to begin with. Type one of these in any session, and it goes for all of them,
the open ones too:

| | |
|---|---|
| `/greenlight off` | No toasts, and nothing added to your messages |
| `/greenlight only hourglass, docs` | Only builds with one of these in their project or pipeline name |
| `/greenlight on` | Every build again |

The light and the pane follow every build either way. If you asked Claude to tell you when a build
finishes, it still does. `/greenlight` on its own says when news is off or kept to some projects.

## What you need

- Windows, with [Greenlight](https://meddlingidiot.com/greenlight) 1.0.52 or newer running on the
  same PC. Its local API has to be on, which it is unless you switched it off (Settings, Local API).
- Claude Code 2.1.275 or newer.

## Installing

At the prompt of a Claude Code session in a terminal:

```
/plugin install greenlight --marketplace meddlingidiot/MeddlingIdiot.Greenlight.ClaudePlugin
```

Or from a shell:

```powershell
claude plugin install greenlight --marketplace meddlingidiot/MeddlingIdiot.Greenlight.ClaudePlugin
```

Or in the desktop app: click **+** next to the message box, then **Plugins**, **Add marketplace**
with `meddlingidiot/MeddlingIdiot.Greenlight.ClaudePlugin`, then **Add plugin**.

To remove it:

```powershell
claude plugin uninstall greenlight@meddlingidiot
```

## What it can see

It reads what Greenlight already shows you: the light, and the names, results and links of your
builds. It holds no tokens and contacts no server; Greenlight does the talking to your build servers.
Build and branch names reach Claude as part of your conversation.

Greenlight leaves its latest news for the plugin in `%USERPROFILE%\.greenlight\claude`, and only
while a Claude session with this plugin is open.

## The crosswalk

Greenlight has an experimental crosswalk for your desktop that shows whether Claude is busy or done.
With this plugin it also flashes when Claude is waiting for you, at a permission prompt or a
question, and stops when you answer. The plugin tells it a session's id and whether that session is
waiting, never what was asked.

To try it, open Greenlight's About page, then Developer tools, and switch on Claude Code. Then add
Claude Code under Settings, AI Providers.

## Working on it

It is TypeScript that Claude Code runs as it is, with no build step and nothing to install. To use
your own copy in every session, clone this repository and run this in its folder:

```powershell
claude plugin install greenlight --marketplace . --scope user
```

An edit then reaches new sessions by itself. For the open ones, raise `version` in
`.claude-plugin/plugin.json` and run this from any folder but your home folder. Sessions in the
desktop app switch over by themselves, and those in a terminal at `/reload-plugins`.

```powershell
claude plugin update greenlight@meddlingidiot --scope user
```

To check it:

```powershell
claude plugin validate .
```

```powershell
claude plugin test .
```

## License

[MIT](LICENSE)
