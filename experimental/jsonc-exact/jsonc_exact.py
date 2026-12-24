#!/usr/bin/env python3
"""Experimental preview: byte-exact approval check for a small JSONC subset."""
import json
import os
import re
import stat
import sys

LIMIT = 64 * 1024
WS = b" \t\r\n"
NUM = re.compile(rb"-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?")
OPTS = {"--before", "--after", "--key", "--expected-token-file"}


class Invalid(Exception):
    pass


def read_file(path):
    # Linux/POSIX: no symlinks anywhere in the supplied path, and no FIFO reads.
    # A fixed descriptor anchors each directory traversal.
    parts = path.split("/")
    if not path or not parts[-1] or ".." in parts:
        raise Invalid()
    if not hasattr(os, "O_NOFOLLOW") or not hasattr(os, "O_DIRECTORY"):
        raise Invalid()
    directory_flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open("/" if path.startswith("/") else ".", directory_flags)
    try:
        for part in parts[:-1]:
            if not part or part == ".":
                continue
            new_fd = os.open(part, directory_flags, dir_fd=fd)
            os.close(fd)
            fd = new_fd
        final = os.open(parts[-1], os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK,
                        dir_fd=fd)
        try:
            info = os.fstat(final)
            if not stat.S_ISREG(info.st_mode) or info.st_size > LIMIT:
                raise Invalid()
            chunks = []
            total = 0
            while total <= LIMIT:
                chunk = os.read(final, LIMIT + 1 - total)
                if not chunk:
                    break
                chunks.append(chunk)
                total += len(chunk)
            if total > LIMIT:
                raise Invalid()
            return b"".join(chunks)
        finally:
            os.close(final)
    finally:
        os.close(fd)


class Parser:
    def __init__(self, raw):
        raw.decode("utf-8", errors="strict")
        if raw.startswith(b"\xef\xbb\xbf"):
            raise Invalid()
        self.raw = raw
        self.i = 0

    def trivia(self):
        raw = self.raw
        while self.i < len(raw):
            if raw[self.i] in WS:
                self.i += 1
            elif raw.startswith(b"//", self.i):
                self.i += 2
                while self.i < len(raw) and raw[self.i] not in b"\r\n":
                    self.i += 1
            elif raw.startswith(b"/*", self.i):
                end = raw.find(b"*/", self.i + 2)
                if end == -1:
                    raise Invalid()
                self.i = end + 2
            else:
                break

    def take(self, symbol):
        if self.raw.startswith(symbol, self.i):
            self.i += len(symbol)
            return True
        return False

    def require(self, symbol):
        if not self.take(symbol):
            raise Invalid()

    def string(self):
        start = self.i
        self.require(b'"')
        while self.i < len(self.raw):
            byte = self.raw[self.i]
            self.i += 1
            if byte == 34:
                value = json.loads(self.raw[start:self.i].decode("utf-8"))
                # Reject unpaired escaped UTF-16 surrogates to avoid ambiguous keys.
                if any(0xD800 <= ord(c) <= 0xDFFF for c in value):
                    raise Invalid()
                return value
            if byte == 92:
                if self.i == len(self.raw):
                    raise Invalid()
                self.i += 1
            elif byte < 32:
                raise Invalid()
        raise Invalid()

    def scalar(self):
        start = self.i
        if self.raw.startswith(b'"', self.i):
            self.string()
        else:
            literal = any(self.take(s) for s in (b"true", b"false", b"null"))
            if not literal:
                match = NUM.match(self.raw, self.i)
                if not match:
                    raise Invalid()
                self.i = match.end()
        return (start, self.i)

    def object(self):
        spans = {}
        self.trivia()
        self.require(b"{")
        self.trivia()
        if not self.take(b"}"):
            while True:
                key = self.string()
                if key in spans:
                    raise Invalid()
                self.trivia()
                self.require(b":")
                self.trivia()
                spans[key] = self.scalar()
                self.trivia()
                if self.take(b"}"):
                    break
                self.require(b",")
                self.trivia()
                if self.take(b"}"):
                    break
        self.trivia()
        if self.i != len(self.raw):
            raise Invalid()
        return spans


def expected_token(raw):
    # Exactly one scalar, optionally followed by exactly one LF.
    if raw.endswith(b"\n"):
        raw = raw[:-1]
    p = Parser(raw)
    p.scalar()
    if p.i != len(raw):
        raise Invalid()
    return raw


def parse_args(argv):
    if len(argv) != 8:
        raise Invalid()
    opts = {}
    for index in range(0, 8, 2):
        opt, value = argv[index:index + 2]
        if opt not in OPTS or opt in opts:
            raise Invalid()
        opts[opt] = value
    if set(opts) != OPTS:
        raise Invalid()
    return opts


def main(argv):
    status, code, count = "ERROR", 2, None
    try:
        opts = parse_args(argv)
        before = read_file(opts["--before"])
        after = read_file(opts["--after"])
        token = expected_token(read_file(opts["--expected-token-file"]))
        spans = Parser(before).object()
        Parser(after).object()
        key = opts["--key"]
        if key not in spans:
            raise Invalid()
        start, end = spans[key]
        candidate = before[:start] + token + before[end:]
        if len(candidate) > LIMIT:
            raise Invalid()
        if after == candidate:
            status, code, count = "PASS", 0, int(before[start:end] != token)
        else:
            status, code = "DIFFERENT", 1
    except (Invalid, OSError, ValueError, UnicodeError):
        pass
    result = {"status": status}
    if count is not None:
        result["changed_tokens"] = count
    print(json.dumps(result, separators=(",", ":")))
    return code


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
