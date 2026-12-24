import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const script=fileURLToPath(new URL('../skills/scope-check/scripts/snapshot-check.mjs',import.meta.url));
const sha=s=>createHash('sha256').update(s).digest('hex');
function invoke(...args){const r=spawnSync(process.execPath,[script,...args],{encoding:'utf8'});assert.equal(r.stderr,'');return {code:r.status,body:JSON.parse(r.stdout)};}
function setup(fn,prepare=()=>{}){const d=mkdtempSync(join(tmpdir(),'scope-diag-test-'));try{
 const b=join(d,'before'),a=join(d,'after'),allow=join(d,'allow'),expect=join(d,'expect');
 for(const p of [a,b]){mkdirSync(p);mkdirSync(join(p,'empty'));writeFileSync(join(p,'same.txt'),'NO_CONTENT_OUTPUT');writeFileSync(join(p,'kind'),'file');}
 writeFileSync(join(b,'target.json'),'{"x":"old"}');writeFileSync(join(a,'target.json'),'{"x":"SECRET_EXPECTED_VALUE"}');writeFileSync(allow,'/x\n');writeFileSync(expect,'{"/x":"SECRET_EXPECTED_VALUE"}');
 prepare({a,b});const pin=invoke('fingerprint','--dir',b);assert.equal(pin.code,0);
 const argv=['verify','--before-dir',b,'--after-dir',a,'--target','target.json','--allow',allow,'--expect-file',expect,'--before-sha256',pin.body.sha256,'--allow-sha256',sha('/x\n'),'--expect-sha256',sha('{"/x":"SECRET_EXPECTED_VALUE"}')];
 fn({a,b,d,argv,allow,expect,run:(...extra)=>invoke(...argv,...extra)});
 }finally{rmSync(d,{recursive:true,force:true});}}
function checkPair(run,expected){const plain=run(),opt=run('--diagnostics');assert.equal(opt.code,plain.code);const {outside_diagnostics,...others}=opt.body;assert.deepEqual(others,plain.body);assert.deepEqual(outside_diagnostics,expected);assert.equal(opt.body.outside_entries,expected.length);assert.ok(!JSON.stringify(opt).includes('SECRET_EXPECTED_VALUE'));assert.ok(!JSON.stringify(opt).includes('NO_CONTENT_OUTPUT'));assert.ok(!JSON.stringify(opt).includes('target.json'));assert.ok(!JSON.stringify(opt).includes('/tmp/'));return opt;}
test('green diagnostics empty and default unchanged',()=>setup(({run})=>{assert.equal(checkPair(run,[]).code,0);}));
test('nested added, removed dir, changed content and type classify',()=>setup(({a,run})=>{
 mkdirSync(join(a,'nested'));writeFileSync(join(a,'nested','追加.txt'),'SECRET');rmSync(join(a,'empty'),{recursive:true});writeFileSync(join(a,'same.txt'),'CHANGED_SECRET');rmSync(join(a,'kind'));mkdirSync(join(a,'kind'));
 assert.equal(checkPair(run,[{path:'empty',change:'deleted'},{path:'kind',change:'type-or-content-changed'},{path:'nested',change:'added'},{path:'nested/追加.txt',change:'added'},{path:'same.txt',change:'type-or-content-changed'}]).code,1);
}));
test('target-only violation has no names',()=>setup(({a,run})=>{writeFileSync(join(a,'target.json'),'{"x":"wrong","unknown":1}');assert.equal(checkPair(run,[]).code,1);}));
test('wrong pin never reports name',()=>setup(({a,allow,run})=>{writeFileSync(join(a,'sensitive-name'),'private');writeFileSync(allow,'/wrong\n');const r=run('--diagnostics');assert.equal(r.code,2);assert.deepEqual(r.body,{status:'ERROR',error:'INVALID_INPUT_OR_BOUNDS_OR_PINS'});}));
test('invalid control paths never show names',()=>setup(({a,run})=>{writeFileSync(join(a,'bad\nname'),'x');const r=run('--diagnostics');assert.equal(r.code,2);assert.deepEqual(r.body,{status:'ERROR',error:'INVALID_INPUT_OR_BOUNDS_OR_PINS'});}));
test('display-unsafe format not rejected by original escaped without changing default',()=>setup(({a,run})=>{writeFileSync(join(a,'a\u061cname'),'x');writeFileSync(join(a,'b\u00adname'),'x');writeFileSync(join(a,'c\u180ename'),'x');writeFileSync(join(a,'d\u034fname'),'x');writeFileSync(join(a,'e\uFE0Fname'),'x');writeFileSync(join(a,'正常 空格.txt'),'x');assert.equal(checkPair(run,[{path:'a\\u{061C}name',change:'added'},{path:'b\\u{00AD}name',change:'added'},{path:'c\\u{180E}name',change:'added'},{path:'d\\u{034F}name',change:'added'},{path:'e\\u{FE0F}name',change:'added'},{path:'正常 空格.txt',change:'added'}]).code,1);}));
test('symlink unsafe, no names',()=>setup(({a,run})=>{symlinkSync('target.json',join(a,'secret-link'));assert.deepEqual(run('--diagnostics'),{code:2,body:{status:'ERROR',error:'INVALID_INPUT_OR_BOUNDS_OR_PINS'}});}));
test('invalid/repeated flag fail closed',()=>setup(({run})=>{const r=run('--diagnostics','--diagnostics');assert.equal(r.code,2);assert.equal(r.body.outside_diagnostics,undefined);}));
test('long relative name bound unchanged',()=>setup(({a,run})=>{let p=a;for(let i=0;i<6;i++){p=join(p,'x'.repeat(200));mkdirSync(p);}assert.deepEqual(run('--diagnostics'),{code:2,body:{status:'ERROR',error:'INVALID_INPUT_OR_BOUNDS_OR_PINS'}});}));
