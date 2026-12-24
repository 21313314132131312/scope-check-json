#!/usr/bin/env python3
"""Synthetic subprocess CLI cases; no external inputs."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile

SCRIPT = Path(__file__).with_name("jsonc_exact.py").resolve()
BASE = b'{/* header */\r\n  "a.b":1, // value\r\n  "other":"// not a comment",\r\n}'
UPDATE = BASE.replace(b'":1,', b'":2,', 1)
tests = []


def case(label, before, after, token, expected, key="a.b", changed=None):
    tests.append((label, before, after, token, key, expected, changed))


case("exact edit", BASE, UPDATE, b"2", 0, changed=1)
case("literal dot key with LF approval", BASE, UPDATE, b"2\n", 0, changed=1)
case("already equal", BASE, BASE, b"1\n", 0, changed=0)
case("unchanged but approval differs", BASE, BASE, b"2", 1)
case("other numeric spelling", BASE, UPDATE.replace(b'":2,', b'":2.0,'), b"2", 1)
case("changed comment", BASE, UPDATE.replace(b"header", b"edited"), b"2", 1)
case("changed line endings", BASE, UPDATE.replace(b"\r\n", b"\n"), b"2", 1)
case("changed whitespace", BASE, UPDATE.replace(b'":2,', b'": 2,'), b"2", 1)
case("changed other value", BASE, UPDATE.replace(b"not a comment", b"changed"), b"2", 1)
case("changed key spelling", BASE, UPDATE.replace(b"a.b", b"a\\u002eb"), b"2", 1)
case("changed order", b'{"a.b":1,"z":true}', b'{"z":true,"a.b":2}', b"2", 1)
case("added key", BASE, UPDATE.replace(b"/* header */", b'"new":false, /* header */'), b"2", 1)
case("removed key", b'{"a.b":1,"z":true}', b'{"a.b":2}', b"2", 1)
case("removed trailing comma", BASE, UPDATE.replace(b'",\r\n}', b'"\r\n}'), b"2", 1)
case("token file leading whitespace", BASE, UPDATE, b" 2", 2)
case("token file extra LF", BASE, UPDATE, b"2\n\n", 2)
case("token file CRLF", BASE, UPDATE, b"2\r\n", 2)
case("token file trailing space", BASE, UPDATE, b"2 ", 2)
case("token file comment", BASE, UPDATE, b"2/*x*/", 2)
case("token file object", BASE, UPDATE, b"{}", 2)
case("token file array", BASE, UPDATE, b"[]", 2)
case("token file bad number", BASE, UPDATE, b"01", 2)
case("token file invalid literal", BASE, UPDATE, b"NaN", 2)
case("token file bad escape", BASE, UPDATE, b'"\\q"', 2)
case("token file BOM", BASE, UPDATE, b"\xef\xbb\xbf2", 2)
case("token file malformed utf8", BASE, UPDATE, b'"\xff"', 2)
case("token file unpaired surrogate", BASE, UPDATE, b'"\\uD800"', 2)
case("nested before", b'{"a.b":{} }', UPDATE, b"2", 2)
case("nested after", BASE, b'{"a.b":[]}', b"2", 2)
case("duplicate exact", b'{"a.b":1,"a.b":2}', UPDATE, b"2", 2)
case("duplicate escaped", b'{"a.b":1,"a\\u002eb":2}', UPDATE, b"2", 2)
case("duplicate after", BASE, b'{"a.b":2,"a.b":3}', b"2", 2)
case("malformed string", b'{"a.b":"\\x"}', UPDATE, b"2", 2)
case("raw control in string", b'{"a.b":"a\tb"}', UPDATE, b"2", 2)
case("bad comment", b'{"a.b":1} /*oops', UPDATE, b"2", 2)
case("double trailing comma", b'{"a.b":1,,}', UPDATE, b"2", 2)
case("leading comma", b'{,"a.b":1}', UPDATE, b"2", 2)
case("extra root", b'{"a.b":1}{}', UPDATE, b"2", 2)
case("root array", b'[]', UPDATE, b"2", 2)
case("BOM before", b"\xef\xbb\xbf"+BASE, UPDATE, b"2", 2)
case("BOM after", BASE, b"\xef\xbb\xbf"+UPDATE, b"2", 2)
case("invalid UTF8 comment", b'{"a.b":1} //\xff', UPDATE, b"2", 2)
case("missing key", BASE, UPDATE, b"2", 2, key="not found")
case("Unicode raw key", '{"键.名":false}'.encode(), '{"键.名":null}'.encode(), b"null", 0, key="键.名", changed=1)
case("escaped literal key", b'{"a\\u002eb":false}', b'{"a\\u002eb":true}', b"true", 0, changed=1)
case("surrogate pair key", b'{"\\uD83D\\uDE00":null}', b'{"\\uD83D\\uDE00":1}', b"1", 0, key="😀", changed=1)
case("empty literal key", b'{"":0}', b'{"":1}', b"1", 0, key="", changed=1)
case("comment marker within strings", b'{"a.b":"abc//"}', b'{"a.b":"/*abc*/"}', b'"/*abc*/"', 0, changed=1)
case("escape slash and quote", b'{"a.b":"x"}', b'{"a.b":"\\\\\\\""}', b'"\\\\\\\""', 0, changed=1)
case("exact exponent spelling", BASE, BASE.replace(b'":1,', b'":-2.3E+4,'), b"-2.3E+4", 0, changed=1)
case("bare CR line comment", b'{//x\r"a.b":1}', b'{//x\r"a.b":2}', b"2", 0, changed=1)
case("comments at all boundaries", b'/*a*/{/*b*/"a.b"/*c*/:/*d*/1/*e*/,/*f*/}/*g*/', b'/*a*/{/*b*/"a.b"/*c*/:/*d*/2/*e*/,/*f*/}/*g*/', b'2', 0, changed=1)
case("zero edit empty string", b'{"a.b":""}', b'{"a.b":""}', b'""', 0, changed=0)
boundary = b'{"a.b":1}' + b" "*(65536-len(b'{"a.b":1}'))
case("limit exactly", boundary, boundary.replace(b":1",b":2",1), b"2", 0, changed=1)
case("limit exceeded before", boundary+b" ", UPDATE, b"2", 2)
case("limit exceeded after", BASE, boundary+b" ", b"2", 2)
case("limit exceeded token", BASE, UPDATE, b'"'+b"x"*65535+b'"', 2)
case("candidate would exceed limit", boundary, boundary, b"11", 2)


def run_cli(before, after, token, key):
    return subprocess.run([sys.executable, str(SCRIPT), "--before", str(before),
        "--after", str(after), "--key", key, "--expected-token-file", str(token)],
        capture_output=True, check=False, timeout=3)


def check(result, expected, changed=None):
    assert result.returncode == expected, (result.returncode, result.stdout, result.stderr)
    assert result.stderr == b"", result.stderr
    status = {0: "PASS", 1: "DIFFERENT", 2: "ERROR"}[expected]
    target = {"status": status}
    if expected == 0:
        target["changed_tokens"] = changed
    assert json.loads(result.stdout) == target, result.stdout


if __name__ == "__main__":
    total = 0
    with tempfile.TemporaryDirectory(prefix="jsonc-exact-selftest-", dir=SCRIPT.parent) as td:
        d = Path(td)
        b, a, t = [d / name for name in ("before", "after", "token")]
        for label, before, after, token, key, expected, changed in tests:
            b.write_bytes(before); a.write_bytes(after); t.write_bytes(token)
            try:
                check(run_cli(b, a, t, key), expected, changed)
            except AssertionError as e:
                raise AssertionError(label) from e
            assert (b.read_bytes(),a.read_bytes(),t.read_bytes()) == (before,after,token)
            total += 1
        b.write_bytes(BASE); a.write_bytes(UPDATE); t.write_bytes(b"2")
        for path in (b, a, t):
            link = d / "link"
            link.symlink_to(path)
            check(run_cli(link if path == b else b, link if path == a else a,
                          link if path == t else t, "a.b"),2)
            link.unlink()
            total += 1
        parent = d / "alias"
        parent.symlink_to(d, target_is_directory=True)
        check(run_cli(parent/"before",a,t,"a.b"),2); total += 1
        check(run_cli(d/"missing",a,t,"a.b"),2); total += 1
        check(run_cli(d,a,t,"a.b"),2); total += 1
        import os
        fifo = d/"fifo"
        os.mkfifo(fifo)
        check(run_cli(fifo,a,t,"a.b"),2); total += 1
        bad = subprocess.run([sys.executable,str(SCRIPT),"--bogus"],capture_output=True)
        check(bad,2); total += 1
    print(f"{total}/{total} CLI cases PASS")
