# mitmproxy Studio

Studio is a local editor for mitmproxy rules. Build rules with guided editors, preview sample transformations with Python, test saved configurations against synthetic HTTP exchanges, and export standard mitmproxy YAML. The optional Studio addon supports JSON Pointer rules, capture-group body replacements, and live deployment.

## Quick start

Use Python 3.12+ (the installed mitmproxy release may require a newer Python).

**Linux / macOS:**

```sh
chmod +x start.sh
./start.sh
```

**Windows PowerShell:**

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\start.ps1
```

The launchers create `.venv` and install the requirements if missing. Open http://127.0.0.1:8765. The proxy itself is not started by these launchers.

Alternatively, install only the offline editing tools:

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server.py
```

On Windows substitute `.venv\Scripts\python.exe`. You can also use `./start.sh --offline` or `.\start.ps1 -Offline` to install the offline dependencies through the launcher. Install `requirements-proxy.txt` to enable upstream filter parsing and synthetic-flow filter evaluation. Without mitmproxy, runs with unevaluated filters produce an incomplete result.

## Docker

```sh
docker compose up -d --build
# Optional local testing proxy on 127.0.0.1:8080:
docker compose --profile proxy up -d --build
```

The image runs as a non-root user. Published ports are bound to loopback. The optional proxy and Studio share a named runtime volume. Proxy certificates are stored in a separate named volume. Trust the CA only in test environments where HTTPS interception is authorized. The optional container uses mitmdump, so interactive breakpoint options may not be available. Docker build and runtime were not tested in the development environment.

For remote Linux deployments, run Studio on the same host as the bridge and use SSH forwarding:

```sh
ssh -L 8765:127.0.0.1:8765 user@proxy-host
```

Studio is not an authenticated public web service. Do not expose it directly on a LAN or the internet. `--bind 0.0.0.0` is provided only for trusted, isolated containers with loopback-published ports.

## Workflow

1. **Body replacements:** select **Add rule**, enter your test API hostname, and choose JSON scalar, literal text, or Python regex. The default example flips `"is_special": false` to `true`, including when the key and value are separated by spaces or tabs. Use **Sample test** to check input, **Save rule** to commit it, and **Export YAML** for native configuration.
2. **Example library:** search 100 runnable recipes covering JSON scalars, headers, URL transformations, JSON Pointer, HTTP error fixtures, and regex patterns. A recipe opens the editor with a sample and an editable draft.
3. **Regex laboratory:** generate patterns from ten guided recipes, type custom Python regex, choose byte or Unicode mode, and inspect highlighted matches, capture groups, and transformed text. Find candidate full-string patterns from positive and negative samples. **Regex reference** links to runnable examples for common syntax.
4. **Nested filters:** compose nested AND/OR/NOT groups and transfer them into a rule. The installed mitmproxy parser is used for validation when available. Quoted regex backslashes are escaped so pyparsing preserves them.
5. **HTTP playground:** simulate saved rules using a synthetic method, URL, status, headers and request/response body. View a trace, result and heuristic conflict checks. No traffic is sent. The JSON field picker can generate a precise JSON Pointer rule from a response value. This is a modeled pipeline, not the actual proxy runtime; streaming, mapped file contents, connections, other addons and some hook ordering are not emulated.
6. **Compare JSON:** paste before/after JSON to produce a batch of rules for modified existing values. Structural additions and deletions are not automatically modeled. Native field-name regex is not nesting-aware; choose precise addon rules for nested paths.
7. **All options / YAML:** import and edit arbitrary native options. The renderer uses ruamel.yaml to retain unchanged comments where possible; it verifies resulting data against the configuration and falls back to value-preserving YAML if needed. Exact formatting, moved comments and aliases are not guaranteed. Non-rule options are not comprehensively validated against all installed addon schemas.
8. **Profiles & history:** save named browser-local project snapshots, load or delete profiles, inspect revision history and addon metrics, and explicitly request rollback when the current snapshot was acknowledged. Export a project JSON to back up your profiles individually.
9. **HTTP test cases:** save a synthetic exchange with a response assertion and run the entire suite from **HTTP playground**. Assertions support JSON equality, exact body text, and HTTP status. JSON object key order is irrelevant, array order matters, and booleans are distinct from numbers. A case shows **Incomplete** when the model cannot evaluate a rule or produce the asserted response. Cases are included in the project JSON and named profiles.

Native `modify_body`, `modify_headers`, `map_remote`, `map_local`, `block_list`, `ignore_hosts`, `allow_hosts` and `intercept` remain available from V4. Arbitrary settings are available through YAML. Native body replacement is literal; capture references are not expanded. Capture-aware body rules and exact JSON paths are stored in the separate advanced-rule list and require the addon. They are not included in exported native YAML. Export the project JSON as well.

## Live bridge

In the same directory and Python environment:

```sh
.venv/bin/mitmweb -s "$PWD/studio_addon.py"
# or for headless use:
.venv/bin/mitmdump -s "$PWD/studio_addon.py"
```

For an existing proxy use `-s /absolute/path/to/studio_addon.py`. If the proxy and Studio run from different directories or containers, set `STUDIO_RUNTIME` to the same trusted shared directory in both processes. Use one bridge per runtime directory. The bridge polls the desired snapshot and writes heartbeat, acknowledgment, last error, rollback baseline and metrics. The latest published snapshot is reapplied on bridge restart.

- Publish only after reviewing the YAML and saving the current draft. The local API requires the session token, loopback Host, a fresh bridge heartbeat and the expected latest revision. Pending revisions cannot be overwritten by another publish.
- Native options listed in the published snapshot are replaced. Missing keys remain untouched; an explicit empty list clears a rule category. All advanced rules are replaced by the published advanced list.
- Each publication is written atomically to the desired snapshot and recorded under `.studio-runtime/revisions/`. The history records *published* revisions, not proof that each was applied. Acknowledgment appears separately.
- Rollback creates a new revision restoring the live option values and advanced rules captured just before the most recent acknowledged snapshot. It does not undo unrelated external changes; inspect the proxy state if it restarted or was changed elsewhere. Archive history is retained on disk until manually removed while Studio and the proxy are stopped.
- Metrics count advanced-addon rule hits, replacements, errors and total elapsed processing time since the last deployment. Native rule-level metrics and captured-traffic browsing are not implemented.
- Arbitrary regex can be computationally expensive. Preview subprocesses have a 4-second timeout and, on supported Unix systems, an address-space limit. Native and advanced live regex are **not** preempted by those preview limits. The conflict scanner is heuristic, not a proof of safety. Keep live rules scoped and test them against representative data.

## Testing

```sh
.venv/bin/python -m unittest -v test_studio test_v5 test_live
```

`test_live.py` starts a local HTTP origin, an isolated real mitmdump instance and Studio, publishes a scoped test rule, checks the response and rolls it back. It skips if mitmproxy is unavailable. It never uses an external upstream.

Optional browser regression:

```sh
.venv/bin/python -m pip install playwright
.venv/bin/python -m playwright install chromium
.venv/bin/python test_browser.py
```

Set `CHROMIUM_PATH` if using a system Chromium. Set `STUDIO_SCREENSHOT` to save a screenshot. The harness injects the served HTML into Chromium and forwards API calls to a real local Studio server via Playwright. Browser localStorage is emulated in this test; it does not verify actual browser storage persistence or direct localhost navigation.

The browser regression navigates to a real local Studio server by default and checks browser storage, downloads, the guided editor, the regex laboratory, the HTTP suite, and all 100 recipe previews. If browser-to-localhost traffic is unavailable, run `python test_browser.py --worker-routes` to exercise Chromium with real Python preview workers. That mode substitutes offline responses for deployment status and history. The live integration test requires mitmproxy, an available loopback connection, and the `mitmdump` executable.

## Architecture

- `index.html`, `studio.css`: document shell and responsive editor layout.
- `studio.js`, `workbench.js`: native editors, workspace storage, regex laboratory, HTTP fixtures and history. The browser loads these directly. No build step or external JavaScript dependency is required.
- `server.py`: loopback HTTP API, worker isolation, snapshot history and rollback publication.
- `studio_core.py`: native rule parsing, validation, transformation previews, advanced rules.
- `studio_v5.py`: regex lab, candidate generation, YAML round-trip, synthetic flow pipeline and audit.
- `studio_addon.py`: optional live bridge and precise body transformations.
- `test_studio.py`, `test_v5.py`, `test_live.py`, `test_browser.py`: regression and integration tests.

References: https://docs.mitmproxy.org/stable/concepts/filters/ · https://docs.mitmproxy.org/stable/concepts/options/ · https://docs.mitmproxy.org/stable/overview/features/
