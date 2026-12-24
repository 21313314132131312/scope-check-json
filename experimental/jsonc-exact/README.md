# Experimental JSONC exact-token checker / JSONC 原样保留实验

Some editors, including [VS Code](https://code.visualstudio.com/docs/languages/json), allow comments in configuration files. A [developer request](https://github.com/anthropics/claude-code/issues/83190) illustrates interest in preserving comments. This is not a reproduced bug or a fix for any editor or agent.

The existing Scope Check intentionally accepts strict JSON. In a synthetic example, stripping a standalone comment before comparing the resulting JSON made an approved theme change pass despite losing the original note. That normalization is **not** a proof of source-preserving edits.

This optional, independent command checks that **one explicitly approved top-level scalar token** changes and every other byte remains identical. It is not a general JSONC parser, editor, authorization gate, live repository safety tool, or security sandbox.

## Try the fictional example

On trusted Linux with Python 3.10+ (tested on Python 3.12), change to this directory in the extracted repository. The two input files and exact scalar token must be approved and retained independently before editing.

```sh
printf '{\n  // original note\n  "theme":"light",\n  "spacing":2,\n}\n' > before.jsonc
printf '{\n  // original note\n  "theme":"dark",\n  "spacing":2,\n}\n' > after.jsonc
printf '"dark"\n' > approved-token.txt
python3 -B jsonc_exact.py --before before.jsonc --after after.jsonc --key theme --expected-token-file approved-token.txt
```

Expected result: `{"status":"PASS","changed_tokens":1}` (exit 0). Remove or alter the note in the fictional after file and rerun: `{"status":"DIFFERENT"}` (exit 1). Invalid or unsupported input: `{"status":"ERROR"}` (exit 2). When the original already has the exact approved token, an identical after file may pass with `changed_tokens:0`; that is not proof an edit occurred.

## Contract and limits

- Trusted static UTF-8 files up to 64 KiB each. One object containing scalar values (string, number, boolean, null), with quoted keys, line and block comments, and an optional single trailing comma. No nested objects or arrays, duplicate decoded keys, invalid escape sequences, unpaired surrogates, BOM or extra roots. Number and string token spellings are exact, not semantically normalized.
- Supply one literal decoded top-level key (for example `workbench.colorTheme`, not a JSON Pointer). Approval token must be a single exact JSON scalar, optionally with one terminal LF; CRLF and other surrounding whitespace are refused. For external files use absolute paths rather than `../` paths.
- The candidate must exactly match the original source bytes with just the approved scalar token replaced. Other comments, key spelling, whitespace, line endings, order, and punctuation must remain byte-for-byte unchanged. It is intentionally stricter than ordinary semantic comparison.
- This is a read-only local experiment, not protection against malicious or concurrently changing files. Rejects symlinks and non-regular files; Linux/POSIX support only. Independently retain the approved source, token, key and hash values outside the candidate. This script does **not** authenticate those approvals or enforce permissions, and does not prove other files or effects are unchanged. The command line may expose the key and paths to local observers. Never use secrets, live account permissions or customer files in an example; do not upload or publish raw results or source data.

## Verification

`python3 -B selftest.py` runs 66 original fictional CLI checks without third-party dependencies. In addition, a separate reviewer independently froze and executed 28 checks (6 pass, 7 difference, 15 invalid), 28/28 matched expected exit codes and inputs remained unchanged. These are bounded tests of this exact tool, not findings about VS Code, Claude Code or all JSONC files. A further four local checks reproduced comment loss rejection, preserved bytes acceptance, invalid CRLF approval rejection, and approved no-op acceptance. No real customer use or Windows/macOS validation.

中文：仅适用于可信静态小型单层 JSONC 文件、一个预先批准的顶层标量。严格按原字节比较，其他注释/空白/顺序/标点不允许变化。它不认证审批、不检查其他文件、不是安全沙箱。不要用于真实权限/密钥等敏感配置。原有Scope Check仍只支持严格JSON。
