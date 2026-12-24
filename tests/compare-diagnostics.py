"""Compare a scoped snapshot diagnostic contract with Git file name-status.
Synthetic temporary data only; Git, Node and Python 3 required.
Git tracks files, not empty directories: the difference is intentional.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
from hashlib import sha256
import json, shutil, subprocess, sys
ROOT=Path(__file__).resolve().parents[1]
CHECK=ROOT/'skills/scope-check/scripts/snapshot-check.mjs'
if len(sys.argv)==2: CHECK=Path(sys.argv[1]).resolve()
elif len(sys.argv)!=1: raise SystemExit("optional local checker path")
TARGET='config/settings.json'
def run(args,cwd):return subprocess.run(args,cwd=cwd,capture_output=True,timeout=20)
def h(p):return sha256(p.read_bytes()).hexdigest()
def write(p,text):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(text,encoding="utf8")
def change(p):
    write(p/'notes.txt','new fictional notes')
def nested(p):
    write(p/'new/deep/data.txt','fictional')
def empty(p):
    (p/'oldempty').rmdir();(p/'newempty').mkdir()
def kind(p):
    (p/'notes.txt').unlink();(p/'notes.txt').mkdir()
def deleted_dir(p):shutil.rmtree(p/'nested')
CASE=[
 ("no-outside",lambda p:None,[]),
 ("changed-file",change,[("notes.txt","type-or-content-changed")]),
 ("added-file",lambda p:write(p/'new.txt','fictional'),[("new.txt","added")]),
 ("deleted-file",lambda p:(p/'notes.txt').unlink(),[("notes.txt","deleted")]),
 ("added-nested",nested,[("new","added"),("new/deep","added"),("new/deep/data.txt","added")]),
 ("deleted-nested",deleted_dir,[("nested","deleted"),("nested/data.txt","deleted")]),
 ("file-to-empty-dir",kind,[("notes.txt","type-or-content-changed")]),
 ("empty-dirs",empty,[("newempty","added"),("oldempty","deleted")]),
 ("hidden-file",lambda p:write(p/'.hidden/data.txt','fictional changed'),[(".hidden/data.txt","type-or-content-changed")]),
 ("unicode-and-space",lambda p:write(p/'示例 名称.txt','fictional'),[("示例 名称.txt","added")]),
]
def snapshot(d):
    return {str(p.relative_to(d)):("dir",) if p.is_dir() else ("file",h(p)) for p in d.rglob("*")}
def main():
    score=[0,0]
    with TemporaryDirectory(prefix="scope-diagnostics-compare-") as tmp:
        root=Path(tmp).resolve()
        for index,(name,mutate,expected) in enumerate(CASE):
            c=root/str(index);b=c/'before';a=c/'after'
            write(b/TARGET,'{"theme":"light"}');write(b/'notes.txt','original fictional notes')
            write(b/'nested/data.txt','fictional');write(b/'.hidden/data.txt','fictional')
            (b/'oldempty').mkdir()
            shutil.copytree(b,a);write(a/TARGET,'{"theme":"dark"}');mutate(a)
            allow=c/'allow.txt';expect=c/'expect.json';write(allow,'/theme\n');write(expect,'{"/theme":"dark"}')
            p=run(['node',str(CHECK),'fingerprint','--dir',str(b)],c)
            assert p.returncode==0 and not p.stderr
            pin=json.loads(p.stdout)['sha256']
            args=['node',str(CHECK),'verify','--before-dir',str(b),'--after-dir',str(a),'--target',TARGET,'--allow',str(allow),'--expect-file',str(expect),'--before-sha256',pin,'--allow-sha256',h(allow),'--expect-sha256',h(expect)]
            snap=snapshot(c)
            old=run(args,c);new=run([*args,'--diagnostics'],c)
            assert old.returncode==new.returncode==(1 if expected else 0) and not old.stderr and not new.stderr
            od=json.loads(old.stdout);nd=json.loads(new.stdout);diag=nd.pop("outside_diagnostics")
            assert od==nd and 'outside_diagnostics' not in od and od["outside_entries"]==len(expected)
            scope={(x['path'],x['change']) for x in diag}
            # Git's actual name-status output uses NUL delimiters. Strip only known
            # fixture roots and the independently selected target; don't pretend
            # Git's file semantics include empty directory entries.
            g=run(['git','diff','--no-index','--name-status','-z','--no-renames','--no-ext-diff','--','before','after'],c)
            assert g.returncode in (0,1) and not g.stderr
            toks=g.stdout.decode('utf8').rstrip('\0').split('\0') if g.stdout else []
            assert len(toks)%2==0
            git=set()
            for status,path in zip(toks[::2],toks[1::2]):
                for prefix in ('before/','after/'):
                    if path.startswith(prefix):path=path[len(prefix):];break
                else:raise AssertionError("unexpected path form")
                if path!=TARGET:git.add((path,{'A':'added','D':'deleted','M':'type-or-content-changed','T':'type-or-content-changed'}.get(status,status)))
            correct=[git==set(expected),scope==set(expected)]
            score=[x+int(v) for x,v in zip(score,correct)]
            print(name,"git:",correct[0],"scope:",correct[1])
            assert snapshot(c)==snap
    print("Exact path + category, same bounded snapshot contract:", "Git",f"{score[0]}/{len(CASE)}","Scope",f"{score[1]}/{len(CASE)}")
    assert score==[6,10],score
if __name__=="__main__":main()
