<p align="center">
  <img src="images/nodeviz-banner.png" alt="NodeViz" width="449">
</p>

<p align="center">
  <b>A visual canvas for dbt™ projects: your models as a living flowchart, right next to your SQL.</b>
</p>

<p align="center">
  <a href="https://marketplace.visualstudio.com/items?itemName=nodeviz.nodeviz"><img src="https://img.shields.io/badge/VS%20Code%20Marketplace-Install%20NodeViz-4F9BFF?logo=visualstudiocode&logoColor=white" alt="Install NodeViz from the VS Code Marketplace"></a>
  <img src="https://img.shields.io/badge/status-preview-A97BFF" alt="Preview">
  <a href="LICENSE.md"><img src="https://img.shields.io/badge/license-MIT-FF9F43" alt="MIT license"></a>
</p>

NodeViz is a VS Code extension that draws every model, seed and source in your dbt project on a canvas. Click around to see lineage, sketch new models as boxes that become `.sql` files, run dbt on any box, and find out exactly where a column disappears.

![NodeViz next to a SQL file in VS Code](images/hero.png)

The canvas needs no dbt run: it reads `ref()` and `source()` straight from your files and updates every time you save.

---

## See how everything connects

Click any box to light up everything it depends on and everything that depends on it. The box for the file you have open always glows, so you never lose your place.

![Clicking boxes highlights their lineage](images/lineage.gif)

Select a model, then enable **Hide unrelated** to show only its lineage. Set **Upstream** and **Downstream** independently: `1` shows direct neighbours, `2` includes the next level, and `0` excludes that direction. Leave a depth field empty for all levels. These limits also apply to highlighting. Search still finds hidden models; press Enter to focus a new selection. Clear the selection with Esc to show the full graph. Turn on **Rearrange on update** (off by default) to lay out only the visible models and fit them to the canvas whenever the selection, depth, graph or flow direction changes; together with **Hide unrelated** this gives a compact view of just that lineage. Turn it off to see your saved layout again. Filtering and automatic rearrangement do not change model files or the saved layout.

## Sketch a model, get the file

Right-click the canvas to add a box, drag from one box to another to connect them, and choose **Create file**. NodeViz writes the `.sql` file with one import CTE per upstream model, ready for you to fill in.

Drag **from the model you read from, to the model you are building**: the arrow points at the model that reads. A new box moves next to its first input, and NodeViz asks before a connection that looks backwards, with a button to swap it.

![Sketching a new model and creating its file](images/sketch.gif)

Dragging a connection onto a model that already has a file adds the `ref()` to the top of that file. You are asked first, in plain words: "`fct_orders.sql` will read from `stg_payments`."

## Run dbt from the canvas

Right-click a box and choose **dbt build**, **run**, **test** or **compile**: it runs that model and everything upstream of it (`--select +model`), just as you would type it. The **▶** button in the tool bar runs a command on the whole project, including `seed`, `snapshot`, `docs generate`, `deps`, `debug` and `clean`.

![Running dbt build on a box from its menu](images/run.gif)

Commands go to a normal VS Code terminal called *NodeViz*, so you see dbt's own output and can stop it with Ctrl+C. Unsaved files are saved first.

## Find where a column disappears

Right-click a box, choose **Trace column…** and pick a column. NodeViz shows which models still have it, and marks with ✕ the exact connection where it is dropped.

![Tracing where the region column stops](images/trace.gif)

Column tracing uses [DAGtracer](https://github.com/alexD1990/DAGtracer) (`dgt`), an optional companion tool. Install it with `uv tool install git+https://github.com/alexD1990/DAGtracer`, then run **▶ → docs generate** once.

## And the things you would expect

- **Rename without breaking refs.** Rename a model on the canvas or in Explorer, and NodeViz offers to update every `ref()` to it.
- **Nothing is deleted by accident.** Removing a box only takes it off the canvas; your files stay. *Show removed boxes* brings them back.
- **Undo everything.** Ctrl+Z undoes moves, new boxes, connections and file edits, one step per press, and says what it undid. If you changed a file by hand since, it stops and tells you instead of overwriting your work.
- **Broken refs stand out.** A `ref()` to a model that does not exist shows as a red box, with quick fixes on its menu.
- **Your layout, your way.** Drag boxes anywhere, tidy up with one click, and switch between left-to-right and top-to-bottom flow.
- **Colours by folder.** `staging`, `intermediate` and `marts` get their usual colours; any other folder gets its own.

---

## Getting started

### What you need

- **VS Code 1.85 or newer.**
- **A dbt project**: a folder with a `dbt_project.yml`. To *see* the canvas, that is all. NodeViz draws it from your `ref()` and `source()` calls, so you do not need dbt installed, a database connection or a `target/` folder.

Everything else is optional. Each tool adds features, and NodeViz works without it:

| Installed | What you get |
| --- | --- |
| NodeViz only | The canvas, lineage, sketching models into `.sql` files, ref edits, renames, undo |
| + dbt-core and your adapter | The dbt commands: **▶** and **dbt build / run / test** on a box |
| + [DAGtracer](https://github.com/alexD1990/DAGtracer) | **Trace column…** (needs a built project: `dbt build` and `dbt docs generate`) |

Install them where VS Code runs your workspace. On WSL, Dev Containers or Remote SSH, that means inside that environment.

- **dbt:** dbt-core with the adapter for your warehouse, for example `pip install dbt-core dbt-databricks`. See [step 4](#4-tell-nodeviz-how-to-run-dbt-optional).
- **DAGtracer:** `uv tool install git+https://github.com/alexD1990/DAGtracer` (or `pipx install git+https://github.com/alexD1990/DAGtracer`). NodeViz finds `dgt` in `~/.local/bin` even when that folder is not on VS Code's `PATH`, and notices it when you come back to the canvas, so there is no need to reload.

### 1. Install NodeViz

1. Open the Extensions view (**Ctrl+Shift+X**, or **Cmd+Shift+X** on macOS).
2. Search for **NodeViz** and pick the one from publisher **nodeviz**.
3. Click **Install**. If you work in WSL or another remote, click **Install in WSL** (or the remote's name), so NodeViz runs next to your files.

From a terminal: `code --install-extension nodeviz.nodeviz`

### 2. Open your project

1. **File → Open Folder…** and choose the folder that holds `dbt_project.yml`, or a parent folder up to three levels above it (for example a repo with the project in `dbt/`).
2. The canvas opens as a tab beside your code.

If the canvas does not appear:

- Open it from the **NodeViz** button in the status bar, the NodeViz icon in the title bar of any `.sql` or `.yml` file, or the command palette: **NodeViz: Open Canvas**.
- More than one dbt project in the folder? Run **NodeViz: Choose dbt Project…**, or set `nodeviz.projectPath`.
- Added the dbt project *after* opening the folder (for example by copying it into a freshly cloned repo)? NodeViz notices the new `dbt_project.yml` and opens the canvas (or offers to, if `nodeviz.openOnStartup` is off). If it does not, run **NodeViz: Open Canvas**. NodeViz 0.3.0 needed **Developer: Reload Window** here.

### 3. Read the canvas

| You see | It means |
| --- | --- |
| Box colour | The folder: sources green, staging blue, intermediate purple, marts orange, seeds yellow. **Legend** (bottom left) lists them |
| Chip on a box | `source`, `seed`, or the materialization (`table`, `view`, `incremental`): from `config()` in the file, otherwise from the folder's `+materialized` in `dbt_project.yml` |
| Dot on the left / right | Left: what the box reads from. Right: what reads from it |
| Solid line | A real `ref()` or `source()` in a file. The arrowhead points at the model that reads |
| Dashed box, *no file yet* | A planned model you sketched; nothing on disk yet |
| Dashed line | A planned connection |
| Red box | A `ref()` to a model that does not exist (deleted or misspelt) |

- **Click** a box to highlight everything upstream and downstream. **Esc** clears it.
- **Double-click** a box to open its file. The box for the file you are editing lights up.
- **Ctrl+F** finds a model, **F** fits everything in view, the **minimap** (top right) moves around large projects.
- **Tidy up** in the tool bar lays everything out again, left to right.

### 4. Tell NodeViz how to run dbt (optional)

The **▶** button runs dbt by typing the command into a terminal called **NodeViz**, opened in your project folder, exactly as if you typed it. If `dbt debug` already works in a plain terminal in that folder, skip this step.

#### Install dbt in a virtual environment

If you do not have dbt yet, put it in its own virtual environment, **outside** your repo. One environment can serve several projects, and it never ends up in git or on the canvas.

```bash
python3 -m venv ~/.venvs/dbt
~/.venvs/dbt/bin/pip install dbt-databricks   # or dbt-snowflake, dbt-bigquery, dbt-postgres, dbt-duckdb …
~/.venvs/dbt/bin/dbt --version                # shows dbt-core and the adapter
```

The adapter package installs dbt-core with it. Then point NodeViz at that `dbt` with `nodeviz.dbt.executable` (below). NodeViz then uses it whether or not the environment is activated.

**Your own terminal is a different story.** It uses whichever `dbt` comes first on your `PATH`, which may be an older or broken install (a global pip, pyenv or Homebrew one). If the NodeViz terminal works and yours fails, or shows another version, check:

```bash
which dbt                          # which dbt this terminal finds
source ~/.venvs/dbt/bin/activate   # use the venv in this terminal
```

#### On Windows

NodeViz works in VS Code on Windows with the default PowerShell terminal. The steps are the same; only the commands differ. In PowerShell, in your project folder:

```powershell
python -m venv .venv
.venv\Scripts\pip install dbt-core dbt-duckdb   # or your adapter
.venv\Scripts\dbt --version
```

With the Python extension and `.venv` as the selected interpreter, every new terminal activates `.venv`, including the NodeViz one: NodeViz waits for that before typing, so plain `dbt` works and no setting is needed. Otherwise set `nodeviz.dbt.executable` to the full path, `C:\Users\you\my-project\.venv\Scripts\dbt.exe`. In the Settings editor, type it as is. In `settings.json`, double every backslash: `"C:\\Users\\you\\my-project\\.venv\\Scripts\\dbt.exe"`.

For **Trace column…**, install DAGtracer with uv (Git must be installed too):

```powershell
python -m pip install uv
python -m uv tool install git+https://github.com/alexD1990/DAGtracer
```

uv puts `dgt.exe` in `%USERPROFILE%\.local\bin`. NodeViz looks there itself, so click back on the canvas and *Trace column…* appears.

`nodeviz.dbt.envFile` works in PowerShell (same `KEY=VALUE` and `export` lines). In a **cmd** terminal it is not loaded; NodeViz says so. On WSL, follow the Linux steps above inside WSL.

#### NodeViz settings

Add settings to `.vscode/settings.json` **in the folder you opened** in VS Code (not in a subfolder: VS Code ignores `.vscode/` anywhere else):

```json
{
  "nodeviz.dbt.executable": "/home/you/.venvs/dbt/bin/dbt",
  "nodeviz.dbt.target": "dev",
  "nodeviz.dbt.envFile": "~/.dbt.env"
}
```

| Setting | Use it when |
| --- | --- |
| `nodeviz.dbt.executable` | dbt lives in a virtual environment, or the terminal finds the wrong `dbt`. Use the full path |
| `nodeviz.dbt.target` | You want a target other than the default in `profiles.yml` |
| `nodeviz.dbt.envFile` | Your `profiles.yml` reads credentials with `env_var()` |

The env file holds `KEY=VALUE` or `export KEY=VALUE` lines and stays **outside** your repo:

```bash
DATABRICKS_HOST=dbc-1234abcd-5678.cloud.databricks.com
DATABRICKS_HTTP_PATH=/sql/1.0/warehouses/abcdef1234567890
DATABRICKS_TOKEN=dapi...
```

NodeViz loads it once when it opens its terminal. After you change the file, close the **NodeViz** terminal (trash icon); the next command opens a fresh one.

Check the setup with **▶ → dbt debug**.

### 5. Run dbt

**Whole project:** click **▶** at the bottom of the tool bar. A typical first run on a new clone:

1. **deps** (if the project has a `packages.yml`)
2. **seed**
3. **build**
4. **docs generate** (needed for *Trace column…*)

**One model:** right-click its box. **dbt build**, **run**, **test** and **compile** run that model *and everything upstream of it* (`--select +model`), so you get a working result without building the whole project.

Unsaved files are saved before a command runs.

### 6. Sketch a new model

1. **Create a box.** Right-click an empty spot on the canvas → **Create new box**, and type the model name. NodeViz suggests a folder from the prefix (`stg_` → staging, `int_` → intermediate, `fct_` / `dim_` / `mart_` → marts). Change it later with **Change folder…**.
2. **Connect its inputs.** Drag **from the right-hand dot of each model the new one should read from**, and drop it on the new box. Arrows always run from the input to the model that reads it. Planned connections are dashed. With its first input, the new box moves next to it.
3. **Create the file.** Right-click the box → **Create file**. NodeViz writes the `.sql` file with one import CTE per input and a placeholder `select` at the end, and opens it. If the folder has one models `.yml`, the model is added there too.
4. **Write the logic.** Replace the placeholder `select` with your SQL and save. The box updates.
5. **Build it.** Right-click the box → **dbt build**.

**Connecting onto a model that already has a file** adds an import CTE to the top of *that* file, after a confirm dialog that says it in words: "`fct_orders.sql` will read from `mart_new`." If that is backwards, click **Swap direction**. NodeViz also asks when a connection looks backwards on its own, for example an existing model reading from a box that has no file yet.

**Undo** (**Ctrl+Z** on the canvas) reverts canvas actions one step at a time, including the file edits NodeViz made. It refuses if you have edited that file by hand since, so it never throws away your own work. **Ctrl+Shift+Z** redoes.

Removing a box never deletes a file. A box without a file is deleted; any other box is only hidden (**Show removed boxes** brings it back).

### Troubleshooting

| Problem | Fix |
| --- | --- |
| No canvas | Open the folder that holds `dbt_project.yml` (or a parent), then **NodeViz: Open Canvas** |
| ▶ runs the wrong dbt, or `command not found` | Set `nodeviz.dbt.executable` to the full path, in `.vscode/settings.json` of the opened folder |
| Windows: `dbt is not recognized` | dbt is in a `.venv` that is not active in the NodeViz terminal. Pick `.venv` as the Python interpreter, or set `nodeviz.dbt.executable` to `…\.venv\Scripts\dbt.exe`. Then close the **NodeViz** terminal |
| dbt works in the NodeViz terminal but fails in yours (an `ImportError`, or another version) | Your terminal finds another `dbt`. Run `which dbt`, then `source ~/.venvs/dbt/bin/activate` |
| `Env var required but not provided` | Set `nodeviz.dbt.envFile`, then close the **NodeViz** terminal so it reloads the file |
| `unable to infer all dependencies` | A stale parse cache: **▶ → clean**, then **▶ → deps** if you use packages, and run again |
| A connection points the wrong way | **Ctrl+Z** on the canvas, then drag from the model you read from to the model you are building (the arrow points at the reader) |
| No *Trace column…* in the menu | Install DAGtracer (`uv tool install git+https://github.com/alexD1990/DAGtracer`), then click back on the canvas: NodeViz looks for it again. Still missing? **NodeViz: Check Integrations** lists where it looked. Installed somewhere else? Set `nodeviz.integrations.dagtracer.executable` to the full path |
| Settings in `.vscode/settings.json` seem ignored | VS Code only reads `.vscode/` in the folder you opened. Opened a repo with the project in `dbt/`? Put the settings in the repo's `.vscode/`, not in `dbt/.vscode/` |
| `docs generate` on Databricks prints `RuntimeWarning`s about `table_owner` or `comment` | Harmless warnings from dbt's table library. Add `PYTHONWARNINGS=ignore::RuntimeWarning` to your env file to hide them |

## Reference

<details>
<summary><b>Keyboard and mouse</b></summary>

| Key | Action |
| --- | --- |
| Right-click | Menu for the box, connection or canvas under the pointer |
| Drag the right-hand dot onto a box | Connect |
| Click a box | Highlight lineage |
| Double-click a box | Open its file (or rename a box without a file) |
| Ctrl+Z / Ctrl+Shift+Z | Undo / redo |
| Delete | Delete a box without a file, or take any other box off the canvas (files are kept) |
| F | Fit to view |
| Ctrl+F, Enter | Find a model and jump to it |
| Esc | Clear a column trace or lineage highlight |
| Scroll / drag the background | Zoom / pan |

</details>

<details>
<summary><b>Settings</b></summary>

| Setting | Default | |
| --- | --- | --- |
| `nodeviz.openOnStartup` | `true` | Open the canvas next to your code when a dbt project opens. |
| `nodeviz.projectPath` | empty | Folder holding `dbt_project.yml`. Empty means find it automatically. |
| `nodeviz.confirmFileEdits` | `true` | Ask before adding or changing a `ref()` in an existing file. |
| `nodeviz.openCreatedFile` | `true` | Open the new file after *Create file*. |
| `nodeviz.addToModelsYml` | `true` | On *Create file*, add `- name: <model>` with an empty `description` to the folder's models `.yml` (for example `_marts__models.yml`). Only when the folder has exactly one `.yml` with a `models:` list; undo removes it again. |
| `nodeviz.dbt.executable` | `dbt` | The dbt command, or its full path. |
| `nodeviz.dbt.target` | empty | Added as `--target` to every dbt command. Empty uses the profile's default. |
| `nodeviz.dbt.envFile` | empty | A file of `KEY=VALUE` or `export` lines loaded once into the NodeViz terminal (bash, zsh, PowerShell; not cmd). |
| `nodeviz.integrations.dagtracer.enabled` | `true` | Offer column tracing when `dgt` is installed. |
| `nodeviz.integrations.dagtracer.executable` | `dgt` | The `dgt` command, or its full path. With the default, NodeViz also looks in `~/.local/bin` (where `uv tool install` and `pipx` put it). |
| `nodeviz.integrations.dagtracer.timeoutSeconds` | `120` | Stop a trace that takes longer than this. |

</details>

<details>
<summary><b>What a new file looks like</b></summary>

*Create file* writes one import CTE per upstream box, so the refs are in place and the rest is yours:

```sql
with

stg_customers as (
    select * from {{ ref('stg_customers') }}
),

int_orders_enriched as (
    select * from {{ ref('int_orders_enriched') }}
)

select * from stg_customers
```

New boxes go in the folder suggested by their name (`stg_` → staging, `int_` → intermediate, `fct_`/`dim_` → marts), and you can pick another.

If that folder has one models `.yml` (such as `_marts__models.yml`), the new model is added to it as `- name: <model>` with an empty `description:`, ready for you to fill in. Turn this off with `nodeviz.addToModelsYml`.

</details>

<details>
<summary><b>The <code>.nodeviz.json</code> file</b></summary>

Box positions, boxes without files, their connections, the flow direction and the boxes you took off the canvas are kept in `.nodeviz.json` next to `dbt_project.yml`. Commit it if your team should see the same layout and sketches, or add it to `.gitignore` if not. It is only written after you change something on the canvas.

Up to 0.3.0 this file was called `.dbtflow.json`, and settings were called `dbtFlow.*`. Both still work: NodeViz reads the old file and moves it to `.nodeviz.json` the first time you change something, and reads an old setting when the `nodeviz.*` one is not set.

</details>

<details>
<summary><b>How the project is read</b></summary>

NodeViz finds `dbt_project.yml` (up to three folders deep), reads `model-paths`, `seed-paths` and `snapshot-paths`, and draws every model from its `ref()` and `source()` calls. Seeds, snapshots and Python models are included. It does not run dbt or read `target/` to draw the canvas, so it works on a fresh clone and on models that do not compile yet. Use **Sync with files** (the top button in the tool bar) to read everything again and lay it out from scratch; Ctrl+Z puts your old layout back.

</details>

## Development

Plain JavaScript with no build step and no dependencies. Clone the repository, open it in VS Code and press **F5** (*Run → Start Debugging*) to start a window with NodeViz loaded from source.

```bash
npm test      # model, extension, dbt and integration tests (node --test)
```

`src/` holds the logic (parsing, layout, SQL edits, undo, dbt commands) with no VS Code imports, so it is tested directly. `extension.js` wires it to VS Code, and `media/` is the canvas. Optional tools such as DAGtracer plug in under `src/integrations/`.

The pictures in this README are recorded from the real canvas with `node scripts/readme-media/record.js` (needs Playwright with Chromium, and ffmpeg).

Contributions are welcome: new work goes to the `dev` branch. See [CONTRIBUTING.md](CONTRIBUTING.md) for how to run it, the branches, tests and what NodeViz promises its users.

---

<sub>dbt™ is a trademark of dbt Labs, Inc. NodeViz is not affiliated with or endorsed by dbt Labs.</sub>
