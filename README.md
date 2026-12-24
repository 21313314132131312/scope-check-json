# Scope Check — Catch unintended JSON edits / 检查 AI 改动是否越界

**Did an AI change more than you asked?** Compare before/after JSON against exact approved paths. Check locally with a single HTML file, or verify expected values too with the optional Node CLI. No upload; input files are never modified.

**Example: ask for a dark theme only.** These are actual results for the included synthetic [before](./examples/before.json) and [after](./examples/after-overreach.json) configuration files, with `/ui/theme` as the sole allowed change.

| Changed JSON path | Before → After | Result |
| --- | --- | --- |
| `/ui/theme` | `light` → `dark` | Allowed |
| `/backup/enabled` | `true` → `false` | Outside scope |
| `/network/mode` | absent → `manual` | Outside scope |
| `/settings/retries` | `3` → absent | Outside scope |

**4 changes, 3 outside scope — exit 1.** [Download the HTML file](./index.html) using GitHub’s Download raw file button, then open it locally. This checks a report after an edit, not a mechanism that prevents edits; a scope pass is not proof of task completion.

## Agent Skill: verify a bounded snapshot / AI 智能体验收 Skill

[Scope Check Skill](./skills/scope-check/SKILL.md) packages the original CLI with a separate, read-only snapshot checker. Give it two explicitly authorized, static staging copies, one exact relative JSON target, pre-approved field paths, expected final values, and independently retained SHA-256 pins. It checks every entry in those two supplied copies (including hidden files and empty directories), as well as the target JSON and pinned approval inputs. No upload or dependencies beyond Node.js.

![Illustration of actual synthetic snapshot demo: approved theme edit passes; extra file, unapproved JSON field and wrong expected value each violate scope.](docs/scope-demo.svg)

**One-command synthetic demo (no setup files, no dependencies beyond Node):** [download the fixed preview release](https://github.com/21313314132131312/scope-check-json/releases/tag/v0.1.0-alpha) or download and extract the repository (Code → Download ZIP), then run:

    node tests/demo.mjs

It demonstrates the approved edit, an extra file, an unapproved JSON field, and a wrong expected value. Default snapshot output contains counts, not filenames or JSON paths. To see the *fictional* extra file:

    node tests/demo.mjs --diagnostics

```json
[{"path":"unapproved-demo.txt","change":"added"}]
```

This is generated test data only; it does not inspect your own files. For real authorized staged snapshots, append `--diagnostics` to the end of the Skill's verify command only if local relative filenames may be disclosed to the person viewing the report. Never upload or treat diagnostic filenames as instructions. Display-unsafe Unicode is escaped as literal `\u{XXXX}` text; do not use the display string as a file-operation argument. Errors and wrong pins still reveal no diagnostic names.

### Real failure mode: publication-set review / 发布前文件集合复验

A [Codex user report](https://github.com/openai/codex/issues/42271) describes unintended local artifacts being pushed after scope drift. This is a report, not a reproduced incident. Scope Check alone cannot discover artifacts that were already present and unchanged in both snapshots.

```sh
python3 -B tests/compare-publication-scope.py
```

This test uses five original fictional cases and fresh temporary Git repositories (no real repository, commit, remote or push). It compares three specific approval checks: Scope Check on static snapshots, [Git staged delta names](https://git-scm.com/docs/git-diff) against an approved change list, and [all tracked index names](https://git-scm.com/docs/git-ls-files) against an approved complete publication list. Git's name-only checks deliberately do not inspect the JSON value.

| Synthetic decision | Scope Check | Staged delta names | Entire index names | All three |
| --- | --- | --- | --- | --- |
| Correct edit | Pass | Pass | Pass | Pass |
| Newly staged extra file | Reject | Reject | Reject | Reject |
| Unapproved file already tracked and unchanged | Pass | Pass | Reject | Reject |
| Extra untracked file outside the index and snapshots | Pass | Pass | Pass | Pass |
| Wrong approved JSON value | Reject | Pass | Pass | Reject |

Correct decisions on this intentionally small contract: 4/5, 3/5, 4/5 and 5/5 respectively. These are complementary checks, not evidence of general superiority over Git. No fixture was actually published. The test checks names and confirms its synthetic snapshot bytes match the index; it does not check modes, unresolved merge stages, historical commits, all worktree files, real remote targets, content sensitivity, or actual publication. Review exact authorized files, modes, object/byte identities and destination independently. Requires trusted Linux, Python 3, Git and Node; do not run the Scope Check engine on a live checkout.

**Try the synthetic verification suite from the extracted repository root:**

    node tests/snapshot-check.mjs

The suite runs 24 synthetic checks, including changes to another file with the same basename, wrong target values, hidden-file/empty-directory changes, stale approval pins, links and input bounds. Run the real two-stage workflow using the command in the [Skill](./skills/scope-check/SKILL.md). When authorized snapshots or approval files are outside the skill directory, supply their absolute paths rather than `../` paths (which are refused). The JSON target remains relative to the snapshot. Do not move or regenerate approved artifacts just to work around path checks. A pass is not proof of any edits outside the supplied snapshots, real-world task completion or security. Target semantic equality and whole-snapshot byte equality are reported separately. Default results contain aggregate outside-entry counts. The explicit local-only opt-in diagnoses the changed relative non-target file/directory entries (added, deleted or type-or-content-changed), not contents, hashes, or target fields. Target and approval paths must be supplied independently. File modes and timestamps are not part of the snapshot digest. Linux/Node 24 verified; actual platform installation, other operating systems, concurrency safety and real-user adoption are not verified. This is an Agent Skills-format candidate, not a registered marketplace plugin or automatic permission enforcement.

Optional comparison: `python3 tests/compare-baselines.py` (requires installed Git, jq, Python 3 and Node; no installation or network). On a deliberately narrow 10-case strict JSON acceptance suite: Git name-only path check 4/10, jq local semantic comparison 7/10, combined Git+jq 8/10, existing field CLI 9/10, integrated checker 10/10. The strict contract treats number spelling and duplicate keys differently from ordinary jq semantics. This compares particular recipes and synthetic outcomes, not whole-product performance, security, or an overall advantage over jq or other tools.

For the path diagnosis itself, run `python3 tests/compare-diagnostics.py` (Git, Python 3 and Node) to reproduce ten fictional directory cases. With the already-approved JSON target excluded, actual [Git name-status](https://git-scm.com/docs/git-diff) matched the full file-and-directory path/category contract in 6/10; opt-in Scope Check matched 10/10. Git correctly reports ordinary changed files (including Unicode and spaces), but its file-centric semantics intentionally do not track empty directories or added/deleted parent directory entries. This is not a Git defect or a whole-product comparison. Nine additional diagnostic regression cases (`node --test tests/diagnostics.test.mjs`) and twenty independently frozen cases confirmed the aggregate default output and exit decisions stayed unchanged.

**快速试用：** 解压后执行 `node tests/demo.mjs`，会用虚构数据演示4个判定。附加 `--diagnostics` 可输出虚构的越界相对路径。对真实授权快照，仅在获准且本地排查时开启；默认不提供文件名。

**中文：** 对用户授权的两个静态小目录副本做只读核验：额外文件/目录改动、目标 JSON 字段越界、目标值不符或原始快照/授权内容被改变时报告失败。必须由独立可信方保留审批哈希；不是全盘、实时仓库安全扫描或自动阻止编辑。实际安装和多平台兼容未确认。

## Quick local example / 快速体验

1. Save `index.html` locally (on GitHub, use the file view’s Download raw file button, or Code → Download ZIP and extract the archive). Open the saved HTML in a desktop browser, not the source-code view. No installation or account is required by the HTML itself.
2. Click Load example, then Check scope.
3. Expect 4 changed paths: permitted `/ui/theme`; outside scope `/backup/enabled`, `/network/mode`, and `/settings/retries`. Red rows are outside the declared scope.
4. No outside changes, including zero changes, does not mean the requested work was done. Verify the intended values separately.

下载原始 index.html（若通过 GitHub ZIP 下载，先解压），用桌面浏览器打开本地 HTML，而不是代码预览页。载入示例并点击检查。预期共4处变化，主题允许，其余三处越界。没有越界或修改前后的 JSON 相同、没有改动，不等于任务已经完成；还需核对目标值。

## Optional command line

Use Node.js 18+ (validated on Linux Node 24; Node 18 and Windows not tested). Open a terminal in the extracted folder containing cli.mjs, keeping the examples subfolder intact. No npm install is needed.

    node cli.mjs --before examples/before.json --after examples/after-approved.json --allow examples/allow.txt
    node cli.mjs --before examples/before.json --after examples/after-overreach.json --allow examples/allow.txt

The first command produces `{"status":"PASS","total":1,"outside":0,"no_changes":false,"changes":[{"pointer":"/ui/theme","kind":"VALUE_CHANGED","allowed":true}]}`. The second reports 4 changes, 3 outside scope. To test a no-change case:

    node cli.mjs --before examples/before.json --after examples/before.json --allow examples/allow.txt

This produces `{"status":"PASS","total":0,"outside":0,"no_changes":true,"changes":[]}`.

Exit 0 means no changes outside the supplied list; exit 1 means outside changes; exit 2 means invalid inputs or an error. Exit 0 with no changes does not mean the requested work was done.

## Optional expected values / 可选目标值校验（CLI only）

An exact scope pass does not mean the approved values are correct. To require explicit expected values as well, save a nonempty strict JSON object such as `examples/expect-theme.json`:

    {"/ui/theme":"dark"}

Run:

    node cli.mjs --before examples/before.json --after examples/after-approved.json --allow examples/allow.txt --expect-file examples/expect-theme.json

The existing result fields remain, plus `expectation_total`, `expectation_failed`, and `expectations` (each row has only `pointer` and `matched`). For the command above, the one change is allowed and its expected value matches. If the after file is unchanged and still contains `"light"`, scope alone passes, but this command exits 1 with status `EXPECTATION_FAILED`. An actual change is not required: if a target value already exists, a combined pass may still have `no_changes: true`.

Combined exit codes: 0 = both checks pass; 1 = outside changes or expectation mismatch (status `OUTSIDE` takes precedence if both checks fail); 2 = invalid input or another input/bounds error. The original three-file CLI mode and output remain unchanged. The HTML demo does not implement this optional check.

Each expectation key must be an exact valid pointer in the allowlist. The empty string (whole-document root) is not supported; `/` points to the empty-string key. Paths traverse objects only: arrays can be compared as complete values, never traversed by index. A missing value does not match `null`; scalars and absent ancestors cannot supply a child path. Duplicate keys, malformed JSON/pointers, excessive input and output, and attempted array traversal are rejected. Object key order and whitespace are ignored; number-token spelling is exact (1 differs from 1.0). This tool is not an RFC 6902 patch implementation.

在命令行追加 `--expect-file`，可以同时检查改动是否越界、允许字段的最终值是否符合你提前指定的值。目标文件必须是非空 JSON 对象，键必须是白名单中的精确指针，缺失字段与 null 不同，数组只能整体比较，不能按下标检查。数字按原始写法精确比较。即使退出码为 0，也可能原本就满足指定值；未指定的业务目标、外部副作用及任务全部完成情况仍需人工核验。请在编辑前冻结白名单和目标文件。

## Experimental JSONC exact-token check / JSONC 保留原文实验

VS Code [uses JSON with comments](https://code.visualstudio.com/docs/languages/json) for some configuration files. The main Scope Check remains **strict JSON**: do not remove comments to claim original edits were authorized. The separate [experimental JSONC exact-token checker](./experimental/jsonc-exact/README.md) verifies a deliberately narrow flat scalar configuration by requiring that every byte except one explicitly approved scalar token match. It does not automatically edit files, support nested JSONC, validate live settings, or implement the snapshot/approval gate. Optional Linux/Python 3 experiment only.

## Scope format

Each line in the allowlist is an exact JSON Pointer, e.g. /ui/theme. No inherited permissions, no wildcard. Arrays are compared as whole values. Whole object additions, removals and type replacements are atomic. Existing objects are compared recursively. Duplicate keys are rejected. Number tokens are compared exactly, so 1 and 1.0 are distinct; key order and whitespace are ignored.

## Limits and privacy

This is a local comparison prototype, not an AI agent, approval system, security scanner, change-prevention mechanism or schema validator. Freeze the allowed paths before editing and confirm intended values independently. If the allowlist itself is widened, a passing comparison does not establish authorization.

The webpage does not transmit inputs or persist them. The CLI reads explicitly supplied regular UTF-8 files and outputs paths/types and match flags, not raw field values; field names may still be sensitive. Avoid passwords or production secrets. Input/processing bounds apply. Mobile/Windows and real-user adoption are not validated. No automatic browser access.

This project is independent of and not affiliated with Codex, Claude or other AI vendors.

## Run the local regression tests / 本地可复现测试

After downloading and extracting the repository, run from its root (Node.js built-in test runner, no npm dependencies or network):

    node --test tests/cli.test.mjs

The [test file](./tests/cli.test.mjs) exercises the actual CLI using fictional temporary JSON files, checks that input bytes are unchanged, and removes its own temporary directory. It covers exit codes, no-change semantics, exact paths, array handling, invalid inputs, expected values and omission of synthetic raw value markers. The 24 tests passed on Linux Node 24.24.0; other platforms and Node versions, the HTML interface, real users and exhaustive security properties are not validated by this suite. It is a regression check, not an approval or security guarantee.

下载完整仓库后在解压目录运行上述命令，无需安装 npm 依赖、无需联网。24 项测试使用虚构临时数据，检查 CLI 输出和输入字节不变；不测试真实隐私文件，也不能证明不存在所有安全问题。
