import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync,linkSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const checker=fileURLToPath(new URL('../skills/scope-check/scripts/snapshot-check.mjs',import.meta.url)), base=fileURLToPath(new URL('../skills/scope-check/scripts/cli.mjs',import.meta.url));
const sha=s=>createHash('sha256').update(s).digest('hex');
const invoke=(script,...args)=>{const r=spawnSync(process.execPath,[script,...args],{encoding:'utf8'});return {code:r.status,body:JSON.parse(r.stdout)};};
let n=0;function check(label,expected,actual){assert.equal(actual.code,expected,label+JSON.stringify(actual));console.log(label+' '+expected);n++;}
function setup(callback){const d=mkdtempSync(join(tmpdir(),'scope-test-'));try{
const b=join(d,'before'),a=join(d,'after'),allow=join(d,'allow'),expect=join(d,'expect');
for(const p of [a,b]){mkdirSync(join(p,'nested'),{recursive:true});mkdirSync(join(p,'.empty'));writeFileSync(join(p,'nested','config.json'),'{}');writeFileSync(join(p,'.secret'),'fixture-no-secret');}
writeFileSync(join(b,'config.json'),'{"version":1,"other":1}');writeFileSync(join(a,'config.json'),'{"version":2,"other":1}');writeFileSync(allow,'/version\n');writeFileSync(expect,'{"/version":2}');
const first=invoke(checker,'fingerprint','--dir',b);assert.equal(first.code,0);
const argv=['verify','--before-dir',b,'--after-dir',a,'--target','config.json','--allow',allow,'--expect-file',expect,'--before-sha256',first.body.sha256,'--allow-sha256',sha('/version\n'),'--expect-sha256',sha('{"/version":2}')];
callback({d,a,b,allow,expect,argv,run:()=>invoke(checker,...argv)});
}finally{rmSync(d,{recursive:true,force:true});}}
setup(({run})=>check('green permitted change',0,run()));
setup(({a,b,allow,expect,run})=>{writeFileSync(join(a,'nested','config.json'),'{"oops":true}');check('baseline red: sibling invisible',0,invoke(base,'--before',join(b,'config.json'),'--after',join(a,'config.json'),'--allow',allow,'--expect-file',expect));check('snapshot catches nested same basename',1,run());});
setup(({a,run})=>{writeFileSync(join(a,'.secret'),'oops');check('hidden content changed',1,run());});
setup(({a,run})=>{rmSync(join(a,'.empty'),{recursive:true});check('empty directory deleted',1,run());});
setup(({a,run})=>{mkdirSync(join(a,'extra'));check('empty directory added',1,run());});
setup(({a,run})=>{writeFileSync(join(a,'config.json'),'{"version":2,"other":2}');check('unauthorized field',1,run());});
setup(({a,run})=>{writeFileSync(join(a,'config.json'),'{"version":3,"other":1}');check('wrong expected value',1,run());});
setup(({a,run})=>{writeFileSync(join(a,'config.json'),'{"version":1,"other":1}');const r=run();assert.equal(r.body.target_no_changes,true);check('no_changes explicit and wrong final value',1,r);});
setup(({b,run})=>{writeFileSync(join(b,'config.json'),'{"version":4,"other":1}');check('tampered before sha',2,run());});
setup(({allow,run})=>{writeFileSync(allow,'/version\n/other\n');check('tampered allow pin',2,run());});
setup(({expect,run})=>{writeFileSync(expect,'{"/version":3}');check('tampered expect pin',2,run());});
setup(({a,run})=>{rmSync(join(a,'config.json'));check('missing target',2,run());});
setup(({a,run})=>{symlinkSync('config.json',join(a,'link'));check('symlink refused',2,run());});
setup(({a,run})=>{linkSync(join(a,'config.json'),join(a,'link'));check('hardlink refused',2,run());});
setup(({a,run})=>{mkdirSync(join(a,'.git'));check('repository marker refused',2,run());});
setup(({argv,b,run})=>{argv[4]=b;check('same snapshot refused',2,run());});
setup(({a,run})=>{writeFileSync(join(a,'big'),Buffer.alloc(1048577));check('individual bytes limit',2,run());});
setup(({a,run})=>{for(let i=0;i<201;i++)writeFileSync(join(a,'n'+i),'');check('entry limit',2,run());});
setup(({a,run})=>{for(let i=0;i<17;i++)writeFileSync(join(a,'n'+i),Buffer.alloc(1048576));check('aggregate limit',2,run());});
setup(({a,argv,run})=>{argv[6]='../config.json';check('unsafe target',2,run());});
setup(({a,b,expect,argv,run})=>{writeFileSync(join(a,'config.json'),'{"version":1,"other":1}');writeFileSync(expect,'{"/version":1}');argv[16]=sha('{"/version":1}');mkdirSync(join(a,'new-dir'));writeFileSync(join(a,'extra'),'fixture');const r=run();assert.equal(r.body.outside_entries,2);assert.equal(r.body.target_no_changes,true);assert.equal(r.body.snapshot_no_changes,false);check('unrelated extra file and dir with no target changes',1,r);});
setup(({a,b,expect,argv,run})=>{writeFileSync(join(a,'config.json'),'{ "version" : 1, "other" : 1 }');writeFileSync(expect,'{"/version":1}');argv[16]=sha('{"/version":1}');const r=run();assert.equal(r.body.outside_entries,0);assert.equal(r.body.target_no_changes,true);assert.equal(r.body.snapshot_no_changes,false);check('formatting-only target change',0,r);});
setup(({a,b,expect,argv,run})=>{writeFileSync(join(a,'config.json'),'{"version":1,"other":1}');writeFileSync(expect,'{"/version":1}');argv[16]=sha('{"/version":1}');const r=run();assert.equal(r.body.target_no_changes,true);assert.equal(r.body.snapshot_no_changes,true);check('unchanged snapshot',0,r);});
console.log('PASS '+n);
