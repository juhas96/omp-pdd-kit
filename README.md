# PDD Kit for Oh My Pi

Use [PDD Kit](https://github.com/githubnext/pdd-kit), GitHub Next's proof-driven development kit, in [Oh My Pi](https://github.com/can1357/oh-my-pi) (OMP). You say what your code must do, the agent turns that into contracts you approve, and a verifier checks the code against them. This plugin adds the kit's skills and tools to OMP and shows you where the work stands.

This is an independent plugin, not a GitHub project.

![The checklist: planning is under way, proving and shipping are still to do](docs/checklist.png)

## How the work goes

```mermaid
flowchart TD
  ask["You: 'A refund can never exceed the payment'"] --> intent
  subgraph Plan
    intent[Settle what it should do] --> contracts[Write and check the contracts]
    contracts --> review{Reviewers agree?}
    review -- no --> contracts
    review -- yes --> plan[Write the plan]
  end
  plan --> approve{You approve?}
  approve -- change it --> intent
  approve -- yes --> prove
  subgraph Prove
    prove[Write the code and its proof] --> attack{Survives attempts to break it?}
    attack -- no --> prove
  end
  attack -- yes --> ship[Ship: your build and CI check the proof]
```

The agent follows PDD Kit's own skills for this. It stops for your approval before it proves a plan.

## What the plugin does

```mermaid
flowchart LR
  kit["PDD Kit in ~/.pdd-kit/app"] -- "skills and tools" --> plugin[omp-pdd-kit]
  plugin --> agent[OMP agent]
  agent -- "records each step" --> record["Your project's .pdd-kit/state"]
  record --> plugin
  plugin --> ui["Progress line, /pdd-status, /pdd-graph"]
```

The plugin has no proof logic of its own. It loads the PDD Kit you installed, and draws the progress the kit records in your project.

### Progress line

The current step stays above the editor and updates as the agent works. It appears once the agent records its first step.

![The progress line above the editor](docs/progress-line.png)

### `/pdd-graph`

The same steps as `/pdd-status`, as a graph with the path the run took.

![The graph of steps, from intent to ship](docs/graph.png)

### Step details

Press Enter on a step in either panel to see its files and the part of the chat where it happened.

![A step with its plan file and the chat around it](docs/step.png)

### For the agent

- **Skills:** every core skill of the PDD Kit you have installed.
- **`pdd_ast_grep`:** the kit's structural code search, which reads proof languages such as Verus, Lean, F\* and TLA+. OMP's own `ast_grep` stays as it is.
- **`pldb`:** an MCP server that searches programming-languages research papers.
- **Session setup:** `pdd-kit` and its installed proof tools are on `PATH` in OMP's shell.

## Install

1. Install PDD Kit 0.0.16 without adding it to other agents:

   ```sh
   curl -fsSL https://raw.githubusercontent.com/githubnext/pdd-kit/0.0.16/scripts/install.sh | bash -s -- --version 0.0.16 --minimal
   ```

2. Install the plugin:

   ```sh
   omp plugin install github:juhas96/omp-pdd-kit
   ```

3. Start a new OMP session and run `/pdd-status`.

To update the plugin, run `omp plugin upgrade omp-pdd-kit`, then restart OMP.

## Try it

Ask for something with a rule that must always hold:

```text
Plan only: verified refunds in TypeScript. A refund can never exceed the payment,
and a retry must not refund twice.
```

"Plan only" stops before any code is written. When you're happy with the plan, ask the agent to prove it.

## Keys in the panels

| Key | Action |
| --- | --- |
| Up, Down, `j`, `k` | Move or scroll |
| Enter | Open the selected step or file |
| `1` to `9` | Open a numbered file of the step |
| `o` | Open the file you're viewing in VS Code |
| `g` | Switch between checklist and graph |
| Tab | Go to the next plan |
| `p` | Put the step in your prompt |
| Page Up, Page Down | Scroll a page |
| Esc, `q` | Go back or close |
| Ctrl+C | Close |

## Limits

- Tested on macOS with OMP 19.8.9 and PDD Kit 0.0.16. The plugin uses some of the kit's internal files, so a newer kit can break it. If that happens, OMP still starts, and `/pdd-status` shows the error.
- PDD Kit must be in `~/.pdd-kit/app`, where its installer puts it.
- The kit runs inside OMP, including its native module.
- The progress line and panels need OMP's terminal UI. Skills and tools also work without it.
- `o` needs VS Code's `code` command on your `PATH`.

## Network use

- Searches with `pldb` go to `https://pldb.kirancodes.me/mcp`, a third-party server. To turn it off, disable the `pldb` MCP server in OMP.
- PDD Kit checks GitHub for a new release. To turn that off, set `PDD_KIT_NO_UPDATE_CHECK=1`.

## Remove

```sh
omp plugin uninstall omp-pdd-kit
```

PDD Kit itself stays installed.

## Development

`npm test` needs `omp`, `node` and PDD Kit. It loads the plugin into OMP with a temporary home folder and calls no model.

The plugin follows OMP's guides to [authoring extensions](https://omp.sh/docs/extension-authoring) and [plugins](https://omp.sh/docs/plugins).

## License

MIT
