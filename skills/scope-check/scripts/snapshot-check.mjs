import {lstatSync,openSync,closeSync,readSync,fstatSync,constants,opendirSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname,parse,join,relative,isAbsolute,sep} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const MAX_ENTRIES=200, MAX_FILE=1048576, MAX_TOTAL=16777216;
const sha=b=>createHash('sha256').update(b).digest('hex');
const fail=()=>{throw Error('invalid');};
const stat=p=>lstatSync(p,{bigint:true});
const same=(a,b)=>['dev','ino','mode','nlink','size','mtimeNs','ctimeNs'].every(k=>a[k]===b[k]);
function absolute(input){
 if(!input||/[\u0000-\u001f\u007f]/u.test(input)||input.split(/[\\/]/).some(n=>n==='..'||n.toLowerCase()==='.git'))fail();
 const p=resolve(input);let cur=p;
 for(;;){const s=stat(cur);if(s.isSymbolicLink())fail();const par=dirname(cur);if(par===cur)break;cur=par;}
 return p;
}
function ordinary(s,type){
 if(type==='file'&&(!s.isFile()||s.nlink!==1n||s.size>BigInt(MAX_FILE)))fail();
 if(type==='dir'&&!s.isDirectory())fail();
}
function component(n){
 if(n==='.'||n==='..'||n.toLowerCase()==='.git'||n.normalize('NFC')!==n||/[\u0000-\u001f\u007f-\u009f\\/:*?"<>|\u200b-\u200f\u2028-\u202e\u2060-\u206f\uFEFF]/u.test(n)||/[. ]$/u.test(n)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(n))fail();
}
function inside(parent,child){const r=relative(parent,child);return r===''||(!isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+sep));}
function list(root){
 const rootStat=stat(root);ordinary(rootStat,'dir');const entries=new Map();let total=0;
 function walk(p,prefix,depth){
  if(depth>32)fail();
  const dir=opendirSync(p);try{for(;;){const ent=dir.readSync();if(!ent)break;const name=ent.name;component(name);const rel=prefix?prefix+'/'+name:name;if(rel.length>1024||entries.size>=MAX_ENTRIES)fail();
   const abs=join(p,name),s=stat(abs);const type=s.isDirectory()?'dir':'file';ordinary(s,type);
   if(type==='file'){total+=Number(s.size);if(total>MAX_TOTAL)fail();}
   entries.set(rel,{type,s,abs});if(type==='dir')walk(abs,rel,depth+1);
  }}finally{dir.closeSync();}
 }
 walk(root,'',0);
 return {rootStat,entries,total};
}
function read(p,st){
 ordinary(st,'file');const fd=openSync(p,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
 try{const a=fstatSync(fd,{bigint:true});ordinary(a,'file');if(!same(a,st))fail();
 const buf=Buffer.alloc(Number(a.size)+1);let n=0;
 while(n<buf.length){const k=readSync(fd,buf,n,buf.length-n,n);if(!k)break;n+=k;}
 const b=fstatSync(fd,{bigint:true}),c=stat(p);if(!same(a,b)||!same(a,c)||n!==Number(a.size))fail();
 return buf.subarray(0,n);
 }finally{closeSync(fd);}
}
function scan(root,target,pre){
 const records=[];let targetBytes;for(const key of [...pre.entries.keys()].sort()){
 const info=pre.entries.get(key);let h=null;if(info.type==='file'){const b=read(info.abs,info.s);h=sha(b);if(key===target)targetBytes=b;}
 records.push([key,info.type,h]);}
 const end=list(root);if(!same(pre.rootStat,end.rootStat)||end.entries.size!==pre.entries.size)fail();
 for(const [k,a]of pre.entries){const b=end.entries.get(k);if(!b||a.type!==b.type||!same(a.s,b.s))fail();}
 return {records,sha256:sha(JSON.stringify(records)),files:records.filter(x=>x[1]==='file').length,entries:records.length,targetBytes};
}
function args(keys,argv){if(argv.length!==keys.length*2)fail();const m=new Map;for(let i=0;i<argv.length;i+=2){if(!keys.includes(argv[i])||m.has(argv[i])||!argv[i+1]||argv[i+1].startsWith('--'))fail();m.set(argv[i],argv[i+1]);}return m;}
function hex(s){if(!/^[a-fA-F0-9]{64}$/.test(s))fail();return s.toLowerCase();}
function targetName(s){if(!s||s.length>1024||!s.endsWith('.json')||s.startsWith('/'))fail();for(const n of s.split('/')){if(!n)fail();component(n);}return s;}
function pin(a,b){if(sha(a)!==hex(b))fail();}
function run(argv){
 if(argv[0]==='fingerprint'){
  const a=args(['--dir'],argv.slice(1));const root=absolute(a.get('--dir'));if(root===parse(root).root)fail();
  const o=scan(root,null,list(root));return [0,{status:'PASS',sha256:o.sha256,files:o.files,entries:o.entries}];
 }
 if(argv[0]!=='verify')fail();
 const diagnostics=argv.at(-1)==='--diagnostics';if(diagnostics)argv=argv.slice(0,-1);
 const a=args(['--before-dir','--after-dir','--target','--allow','--expect-file','--before-sha256','--allow-sha256','--expect-sha256'],argv.slice(1));
 const before=absolute(a.get('--before-dir')),after=absolute(a.get('--after-dir')),target=targetName(a.get('--target'));
 if(before===parse(before).root||after===parse(after).root||inside(before,after)||inside(after,before))fail();
 const ap=absolute(a.get('--allow')),ep=absolute(a.get('--expect-file'));
 if(ap===ep||[ap,ep].some(p=>inside(before,p)||inside(after,p)))fail();
 const bp=list(before),fp=list(after),as=stat(ap),es=stat(ep);ordinary(as,'file');ordinary(es,'file');
 if(!bp.entries.has(target)||bp.entries.get(target).type!=='file'||!fp.entries.has(target)||fp.entries.get(target).type!=='file')fail();
 const ab=read(ap,as),eb=read(ep,es);pin(ab,a.get('--allow-sha256'));pin(eb,a.get('--expect-sha256'));
 const b=scan(before,target,bp),f=scan(after,target,fp);if(b.sha256!==hex(a.get('--before-sha256')))fail();
 const bm=new Map(b.records.map(x=>[x[0],JSON.stringify(x.slice(1))])),fm=new Map(f.records.map(x=>[x[0],JSON.stringify(x.slice(1))]));
 let outside=0;const outsideDiagnostics=[];for(const name of [...new Set([...bm.keys(),...fm.keys()])].sort())if(name!==target&&bm.get(name)!==fm.get(name)){
  outside++;
  if(diagnostics){
   // Static, bounded snapshot names only. Never report target paths/fields,
   // content, hashes or absolute paths. Escape display-unsafe code points.
   // Existing path rules disallow a literal backslash, making display escapes
   // unambiguous for accepted Unicode paths without changing old validation.
   const display=name.replace(/[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\uFFFD]/gu,ch=>'\\u{'+ch.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')+'}');
   outsideDiagnostics.push({path:display,change:!bm.has(name)?'added':!fm.has(name)?'deleted':'type-or-content-changed'});
  }
 }
 // Use private temporary copies of the exact hashed bytes, never reread source files in the child.
 const tmp=mkdtempSync(join(tmpdir(),'scope-check-'));let child;
 try{const paths=['before','after','allow','expect'].map(n=>join(tmp,n));[b.targetBytes,f.targetBytes,ab,eb].forEach((buf,i)=>writeFileSync(paths[i],buf,{flag:'wx',mode:0o600}));
 child=spawnSync(process.execPath,[fileURLToPath(new URL('./cli.mjs',import.meta.url)),'--before',paths[0],'--after',paths[1],'--allow',paths[2],'--expect-file',paths[3]],{encoding:'utf8',maxBuffer:3000000,timeout:10000});
 }finally{rmSync(tmp,{recursive:true,force:true});}
 if(child.error||![0,1,2].includes(child.status))fail();
 const r=JSON.parse(child.stdout);if(child.status===2||Object.keys(r).length===0)fail();
 const result={status:outside||child.status===1?'VIOLATION':'PASS',outside_entries:outside,field_outside:r.outside,expectation_failed:r.expectation_failed,target_no_changes:r.no_changes,snapshot_no_changes:b.sha256===f.sha256,target_status:r.status};
 if(diagnostics)result.outside_diagnostics=outsideDiagnostics;
 return [outside||child.status===1?1:0,result];
}
try{const [code,out]=run(process.argv.slice(2));console.log(JSON.stringify(out));process.exitCode=code;}catch{console.log(JSON.stringify({status:'ERROR',error:'INVALID_INPUT_OR_BOUNDS_OR_PINS'}));process.exitCode=2;}
