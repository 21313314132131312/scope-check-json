---
name: scope-check
description: Verify an externally approved, exact JSON edit inside two small, static, staged snapshots. Use when a user authorizes a bounded configuration or translation edit and needs to detect extra file changes, changed approval files, and wrong expected values.
---

# Scope check

This is a local verification gate, not an editor or permission mechanism. Use only trusted, static, expressly authorized staged snapshots, never a live checkout, repository root, or full filesystem. Do not put secrets or customer data into the snapshots or approval files. Obtain the target relative JSON path, exact allowed JSON Pointers (one per line), expected result JSON, and all approved pins from an external trusted reviewer. Never infer or approve them yourself.

1. Stage two independent small directory copies. Before changes, run:
   `node scripts/snapshot-check.mjs fingerprint --dir BEFORE`
   Provide the SHA-256 to the reviewer for retention outside both snapshots. It covers sorted exact relative names, entry types and file-byte hashes, including hidden files and empty directories.
2. The reviewer separately approves the exact bytes of the allowlist and expectation file. Obtain their SHA-256 using `sha256sum ALLOW EXPECT` or PowerShell `Get-FileHash ALLOW,EXPECT -Algorithm SHA256`. Keep those files and their trusted pins outside both snapshots. The reviewer specifies the exact relative target path. An expectation file is a JSON object keyed by exact JSON Pointer: see the example below.
3. Run from this skill directory with the externally retained pins (do not regenerate them from candidate materials):
   ```
   node scripts/snapshot-check.mjs verify --before-dir BEFORE --after-dir AFTER --target config/settings.json --allow ALLOW --expect-file EXPECT --before-sha256 BEFORE_PIN --allow-sha256 ALLOW_PIN --expect-sha256 EXPECT_PIN
   ```
   Exit 0 = both checks pass; exit 1 = outside-target file change, outside-policy field change or unmatched expectation; exit 2 = invalid, tampered or unsupported input. Never treat a failed or unexecuted check as pass. Report `outside_entries` (changed, added or deleted non-target files AND directories), `target_no_changes` (no semantic changes to target JSON), and `snapshot_no_changes` (all entry names, types and file bytes identical). For example, adding an unrelated file can produce target_no_changes=true but snapshot_no_changes=false and exit 1. Formatting-only edits to the target can produce the same flags but exit 0 if expectations pass. Do not claim a semantic edit occurred when target_no_changes=true.
4. Summarize counts and limitations to the requester. Filenames and JSON Pointers themselves can be sensitive; do not disclose them without authorization. Do not auto-approve, publish, apply, or modify inputs.

The snapshot tool uses Node.js 18+ and the bundled exact JSON checker. Each snapshot allows at most 200 entries, 1 MiB per file, 16 MiB aggregate; the JSON checker has stricter input/complexity limits. Links, hardlinks, special files, unsafe names and nested roots are rejected. It checks the target's semantics and exact bytes of every other file, not security, content correctness, file modes, or live Git state. No network. Temporary private copies are deleted normally. Mutation detection is best-effort, not race-safe: do not run with concurrent writers or untrusted filesystem/processes.

Example: allowlist `/version`, expectation file `{"/version":2}` requires the exact final numeric value 2. Expectations must be nonempty and name approved pointers; array traversal is not supported by the bundled checker. 
