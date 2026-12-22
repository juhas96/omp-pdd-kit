# PDD Kit for Oh My Pi

Use [PDD Kit](https://github.com/githubnext/pdd-kit), GitHub Next's proof-driven development kit, in [Oh My Pi](https://github.com/can1357/oh-my-pi) (OMP). This is an independent extension, not a GitHub project.

## What you get

- **Progress line:** the current verification step, above the editor.
- **`/pdd-status`:** the checklist of steps. Open a step to see the part of the chat where it happened.
- **`/pdd-graph`:** the same steps as a graph, with the path the run took.
- **Skills:** every core skill of the PDD Kit you have installed.
- **`pdd_ast_grep`:** the kit's structural code search, which reads proof languages such as Verus, Lean, F\* and TLA+. OMP's own `ast_grep` stays as it is.
- **`pldb`:** an MCP server that searches programming-languages research papers.
- **Session setup:** `pdd-kit` and its installed proof tools are on `PATH` in OMP's shell.

## Install

1. Install PDD Kit 0.0.16 without adding it to other agents:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/githubnext/pdd-kit/0.0.16/scripts/install.sh | bash -s -- --version 0.0.16 --minimal
   ```

2. Install the extension:

   ```sh
   omp plugin install github:juhas96/omp-pdd-kit
   ```

3. Start a new OMP session and run `/pdd-status`.

## Keys in the panels

| Key | Action |
| --- | --- |
| Up, Down, `j`, `k` | Move or scroll |
| Enter | Open the selected step |
| `1` to `9` | Open a numbered file of the step |
| `g` | Switch between checklist and graph |
| Tab | Go to the next plan |
| `p` | Put the step in your prompt |
| Page Up, Page Down | Scroll a page |
| Esc, `q` | Go back or close |
| Ctrl+C | Close |

## Limits

- Tested on macOS with OMP 19.8.9 and PDD Kit 0.0.16. The extension uses some of the kit's internal files, so a newer kit can break it. If that happens, OMP still starts, and `/pdd-status` shows the error.
- PDD Kit must be in `~/.pdd-kit/app`, where its installer puts it.
- The kit runs inside OMP, including its native module.
- You can't open a file in your editor from a panel, as you can in Pi.

## Network use

- Searches with `pldb` go to `https://pldb.kirancodes.me/mcp`, a third-party server. To turn it off, disable the `pldb` MCP server in OMP.
- PDD Kit checks GitHub for a new release. To turn that off, set `PDD_KIT_NO_UPDATE_CHECK=1`.

## Remove

```sh
omp plugin uninstall omp-pdd-kit
```

PDD Kit itself stays installed.

## Development

`npm test` needs `omp`, `node` and PDD Kit. It loads the extension into OMP with a temporary home folder and calls no model.

## License

MIT
