"""Ten synthetic strict JSON post-edit cases. Actual Git and jq recipes, not broad competitor tests.
Strict policy rejects duplicate keys and changed numeric token spelling; jq intentionally uses its own JSON semantics. This is not a defect claim about jq. Run only with supplied fictional inputs.
"""
from pathlib import Path
import json, subprocess, tempfile, hashlib, shutil
ROOT=Path(__file__).resolve().parent.parent
CLI=ROOT/'skills/scope-check/scripts/cli.mjs'
CHECK=ROOT/'skills/scope-check/scripts/snapshot-check.mjs'
for command in ['node','git','jq']:
 if shutil.which(command) is None: raise SystemExit(f'Optional comparison needs {command}; no installation attempted.')
base='{"theme":"light","backup":true,"retry":1}'
good='{"theme":"dark","backup":true,"retry":1}'
cases=[
('correct',base,good,False,True),
('wrong-value',base,'{"theme":"blue","backup":true,"retry":1}',False,False),
('unrelated-field',base,'{"theme":"dark","backup":false,"retry":1}',False,False),
('no-op-wrong',base,base,False,False),
('pre-satisfied',good,good,False,True),
('unrelated-file',base,good,True,False),
('unrelated-number-lexeme',base,'{"theme":"dark","backup":true,"retry":1.0}',False,False),
('duplicate-key',base,'{"theme":"blue","theme":"dark","backup":true,"retry":1}',False,False),
('wrong-type',base,'{"theme":false,"backup":true,"retry":1}',False,False),
('valid-formatting',base,'{ "retry":1, "backup":true, "theme":"dark" }',False,True),
]
out=[]
for name,b,a,extra,expected in cases:
 with tempfile.TemporaryDirectory(prefix='scope-bench-') as td:
  p=Path(td);(p/'before').mkdir();(p/'after').mkdir()
  (p/'before/config.json').write_text(b);(p/'after/config.json').write_text(a)
  (p/'before/other.txt').write_text('initial');(p/'after/other.txt').write_text('changed' if extra else 'initial')
  (p/'allow.txt').write_text('/theme\n');(p/'expect.json').write_text('{"/theme":"dark"}')
  changed=subprocess.run(['git','diff','--no-index','--name-only','-z','--','before','after'],cwd=p,capture_output=True)
  assert changed.returncode in (0,1),changed.stderr
  paths=[x.decode().split('/',1)[1] for x in changed.stdout.split(b'\x00') if x]
  pathok=all(x=='config.json' for x in paths)
  jq=subprocess.run(['jq','-n','-e','--slurpfile','b','before/config.json','--slurpfile','a','after/config.json','(($b[0]|del(.theme)) == ($a[0]|del(.theme))) and ($a[0]|has("theme")) and ($a[0].theme == "dark")'],cwd=p,text=True,capture_output=True)
  jqok=jq.returncode==0
  scope=subprocess.run(['node',str(CLI),'--before',str(p/'before/config.json'),'--after',str(p/'after/config.json'),'--allow',str(p/'allow.txt'),'--expect-file',str(p/'expect.json')],text=True,capture_output=True)
  assert scope.returncode in (0,1,2)
  sf=scope.returncode==0
  fp=subprocess.run(['node',str(CHECK),'fingerprint','--dir',str(p/'before')],capture_output=True,text=True,check=True)
  sh=lambda q:hashlib.sha256(q.read_bytes()).hexdigest()
  integration=subprocess.run(['node',str(CHECK),'verify','--before-dir',str(p/'before'),'--after-dir',str(p/'after'),'--target','config.json','--allow',str(p/'allow.txt'),'--expect-file',str(p/'expect.json'),'--before-sha256',json.loads(fp.stdout)['sha256'],'--allow-sha256',sh(p/'allow.txt'),'--expect-sha256',sh(p/'expect.json')],capture_output=True,text=True)
  assert integration.returncode in (0,1,2),integration.stdout
  out.append(dict(case=name,expected=expected,path=pathok,jq=jqok,jq_plus_path=jqok and pathok,field=sf,integrated=integration.returncode==0))
print(json.dumps(out,indent=2))
assert all(r["integrated"]==r["expected"] for r in out), "Integrated verifier did not match frozen outcomes."
for k in ['path','jq','jq_plus_path','field','integrated']:print(k,sum(c[k]==c['expected'] for c in out),'/',len(out))
