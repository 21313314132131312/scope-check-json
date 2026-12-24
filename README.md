# Scope Check / 改动越界检查器

**Did an AI edit change more than you asked?**

Scope Check compares two strict JSON objects against a list of explicitly approved fields. It reports changed paths, whether each is within scope, and a process exit code for optional local automation. It never modifies the input files.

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

## Scope format

Each line in the allowlist is an exact JSON Pointer, e.g. /ui/theme. No inherited permissions, no wildcard. Arrays are compared as whole values. Whole object additions, removals and type replacements are atomic. Existing objects are compared recursively. Duplicate keys are rejected. Number tokens are compared exactly, so 1 and 1.0 are distinct; key order and whitespace are ignored.

## Limits and privacy

This is a local comparison prototype, not an AI agent, approval system, security scanner, change-prevention mechanism or schema validator. Freeze the allowed paths before editing and confirm intended values independently. If the allowlist itself is widened, a passing comparison does not establish authorization.

The webpage does not transmit inputs or persist them. The CLI reads explicitly supplied regular UTF-8 files and outputs paths/types, not raw field values; field names may still be sensitive. Avoid passwords or production secrets. Input/processing bounds apply. Mobile/Windows and real-user adoption are not validated. No automatic browser access.

This project is independent of and not affiliated with Codex, Claude or other AI vendors.
