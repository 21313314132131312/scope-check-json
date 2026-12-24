"""Five fictional comparisons in temporary directories. No live repository, commit, remote, or publication."""
import hashlib, json, os, pathlib, shutil, subprocess, tempfile
P=pathlib.Path
checker=P(__file__).resolve().parents[1]/'skills/scope-check/scripts/snapshot-check.mjs'
if not shutil.which('git') or not shutil.which('node'):
 raise SystemExit('Git and Node.js required; no dependency installation is performed.')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def git(p,*args):
 env={'PATH':os.environ.get('PATH','/usr/bin:/bin'),'HOME':str(p.parent),'XDG_CONFIG_HOME':str(p.parent),'GIT_CONFIG_NOSYSTEM':'1','GIT_CONFIG_GLOBAL':'/dev/null','GIT_TERMINAL_PROMPT':'0','LC_ALL':'C.UTF-8'}
 return subprocess.run(['git','-C',str(p),*args],env=env,check=True,capture_output=True,timeout=15).stdout
def scope(*args):
 p=subprocess.run(['node',str(checker),*map(str,args)],capture_output=True,timeout=20)
 return p.returncode,json.loads(p.stdout)
cases=[
 ('correct',False,False,False,False,True,(True,True,True)),
 ('new-tracked-extra',False,True,False,False,False,(False,False,False)),
 ('preexisting-tracked-extra',True,False,False,False,False,(True,True,False)),
 ('untracked-outside-index',False,False,True,False,True,(True,True,True)),
 ('wrong-value',False,False,False,True,False,(False,True,True)),
]
with tempfile.TemporaryDirectory(prefix='synthetic-index-') as tmp:
 root=P(tmp)
 allow=root/'allowed.txt';allow.write_text('/theme\n')
 expect=root/'expect.json';expect.write_text('{"/theme":"dark"}')
 score=[0]*4
 for i,(label,preexisting,newtracked,untracked,wrong,expected,pattern) in enumerate(cases):
  case=root/str(i);case.mkdir();before=case/'before';after=case/'after';work=case/'git-demo'
  before.mkdir();work.mkdir();(before/'settings.json').write_text('{"theme":"light"}');(before/'README.md').write_text('fictional')
  if preexisting:(before/'fictional-cache.db').write_text('fictional')
  for f in before.iterdir():shutil.copy2(f,work/f.name)
  git(work,'init','--quiet','--template=');git(work,'add','--',*[f.name for f in before.iterdir()]);base=git(work,'write-tree').decode().strip()
  shutil.copytree(before,after);(after/'settings.json').write_text('{"theme":"blue"}' if wrong else '{"theme":"dark"}')
  if newtracked:(after/'fictional-cache.db').write_text('fictional')
  for f in after.iterdir():shutil.copy2(f,work/f.name)
  git(work,'add','--',*[f.name for f in after.iterdir()])
  if untracked:(work/'fictional-cache.db').write_text('fictional outside index')
  code,fp=scope('fingerprint','--dir',before);assert code==0
  code,report=scope('verify','--before-dir',before,'--after-dir',after,'--target','settings.json','--allow',allow,'--expect-file',expect,'--before-sha256',fp['sha256'],'--allow-sha256',sha(allow),'--expect-sha256',sha(expect))
  delta=set(git(work,'diff','--cached','--no-renames','--name-only','-z',base,'--').split(b'\0'))-{b''}
  index=set(git(work,'ls-files','--cached','-z').split(b'\0'))-{b''}
  # The snapshots are manually constructed fixtures, so verify their current bytes against the index.
  assert index=={f.name.encode() for f in after.iterdir()}
  for f in after.iterdir():assert git(work,'show',':'+f.name)==f.read_bytes()
  vals=(code==0,delta=={b'settings.json'},index=={b'settings.json',b'README.md'})
  assert vals==pattern,(label,vals,pattern)
  combined=all(vals)
  assert combined==expected
  score=[n+(x==expected) for n,x in zip(score,(*vals,combined))]
  print(label,'scope/delta/full-index/combined',*('PASS' if x else 'REJECT' for x in (*vals,combined)))
 print('correct decisions out of 5:',score)
 assert score==[4,3,4,5],score
