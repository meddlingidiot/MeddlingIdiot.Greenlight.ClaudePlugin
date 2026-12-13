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
  look up the builds, or ask to be told when one finishes and carry on from there.

## Things to try

- **"How are my builds?"** Claude looks them up: the light, what is running, and the latest
  results with links.
- **"Push this, and fix it if the build fails."** Claude pushes, asks to be told when the build
  finishes, and ends its turn. When the result comes in, the session picks up again by itself: a fix
  if it failed, a word if it passed.
- **"Why did the last build on main fail?"** Claude finds the failed build and its link, and can go
  from there to the logs with whatever else you have given it.
- **"Tell me whenever a docs build starts."** Claude keeps watching for builds with "docs" in their
  name, and says so each time one starts, until you ask it to stop.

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

## What it does on your PC

It reads what Greenlight already shows you: the light, and the names, results and links of your
builds. It holds no tokens, collects nothing for us, and makes no network requests of its own;
Greenlight does the talking to your build servers. Everything it does is listed here.

- **Reads and writes in `%USERPROFILE%\.greenlight\claude`.** Greenlight leaves its latest news
  there (`latest.json`, and `alive` while it runs), and only while a session keeps touching
  `wanted`, which the plugin does about once a minute.
- **Adds build news to your messages.** When builds have started or finished since your last
  message, up to eight lines about them (name, branch, result, link) go along with it as context
  for Claude. `/greenlight off` or `/greenlight only ...` limits this.
- **Can send a message to wake a session.** When Claude has asked, with the `watch_builds` tool, to
  be told about a build, the plugin submits a message in that session when it happens, so Claude
  carries on without you. Nothing else starts a turn. Claude Code asks your permission for
  `watch_builds` as for any tool.
- **Runs Greenlight's helper, if it is there.** When a session starts or stops waiting for you, the
  plugin runs `%USERPROFILE%\.greenlight\Greenlight.AgentHook.exe`, which Greenlight installs, and
  passes it the session's id and the word waiting or answered, never what was asked. It is for the
  crosswalk below. Without that file, nothing is run.
- **Remembers your choice** of which builds you hear about, in Claude Code's own storage for the plugin.
- **Adds two tools**, `builds` and `watch_builds`, and the `/greenlight` command.

Build and branch names reach Claude as part of your conversation, so they go wherever your
conversation goes. They come from your build servers: the plugin tells Claude to treat them as data.

## Every hook and call, for reviewers

The plugin is one hooks module, `hooks/register.tsx`, with the small stoplight drawn by
`hooks/lamp.tsx`. It fetches nothing from the network and takes instructions from nowhere.

**The prompt it submits.** When a build Claude asked about with `watch_builds` starts or finishes,
the plugin submits this text in that session, and nothing else:

```
You asked to be told about builds. From Greenlight:
- <project> / <pipeline> on <branch> passed (<link to the build>)
```

with one line for each matching build. The names, results and links come from Greenlight on this
PC. No part of the conversation goes into it.

**The program it starts.** Only `%USERPROFILE%\.greenlight\Greenlight.AgentHook.exe`, a helper
that the Greenlight app installs there, and only when that file exists. It is started with no
arguments, and given on its standard input one line of JSON: `GreenlightWaiting` or
`GreenlightAnswered`, the session's id, and the session's status word (such as `waiting` or
`idle`). That is what it sends, and the helper keeps it on this PC, where Greenlight's crosswalk
reads it. It needs the user's folder, so the path is built from `USERPROFILE` rather than written
as fixed text. The plugin starts no other program and runs no shell.

**The files it writes.** Only `%USERPROFILE%\.greenlight\claude\wanted`, containing `1`, about once
a minute: Greenlight reads it as a sign that a session wants news, and writes `latest.json` and
`alive` beside it only while it is touched. It edits no build, start-up, settings or instructions
file.

**What it reads.** Those Greenlight files, its own `assets/mascot-small.png`, the session's id and
status (busy, waiting or idle), and `USERPROFILE`. It never reads the conversation.

**Its hooks:**

- `session.start`: registers `/greenlight` and the two tools, opens the small pane, and starts
  reading Greenlight's files.
- `command.run`, for `/greenlight` only: answers that command.
- `prompt.submit`: adds the build news described above to your message as context, and changes
  nothing else in it.
- `tool.call` for `builds` and `tool.run` for `watch_builds`: these are the plugin's own two tools,
  answered by the plugin. `watch_builds` is answered after Claude Code's permission check, which
  the plugin leaves as it is. It makes no permission decision for any tool, and changes no
  permission mode.
- `session.state`: notes whether the session is waiting for you, for the helper above.
- `ui.render` and `ui.message`: draw the stoplight and the pane, and open the pane when the
  stoplight is pressed.

It calls no tool itself, runs no slash command, and hooks no network, MCP or program call.

**The tests.** `tests/` holds the test suite that `claude plugin test` runs. To drive the plugin
the way Claude Code does, the tests stand in for Claude Code: they answer file, process and
`USERPROFILE` calls, call the plugin's tools and run `/greenlight`. None of that code runs when the
plugin is installed.

## The crosswalk

Greenlight has an experimental crosswalk for your desktop that shows whether Claude is busy or done.
With this plugin it also flashes when Claude is waiting for you, at a permission prompt or a
question, and stops when you answer.

To try it, open Greenlight's About page, then Developer tools, and switch on Claude Code. Then add
Claude Code under Settings, AI Providers.

## Help

Questions and problems: [Greenlight support](https://meddlingidiot.com/greenlight/support), or
[an issue](https://github.com/meddlingidiot/MeddlingIdiot.Greenlight.ClaudePlugin/issues) here.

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
