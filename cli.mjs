const LIMIT={chars:200000,depth:32,nodes:20000,paths:1000,changes:10000,numeric:256,pointer:2048,output:500000};
function parseStrict(s){if(typeof s!=='string'||s.length>LIMIT.chars)throw Error('Input too large / 输入过长');let i=0,n=0;const bad=()=>{throw Error('Invalid JSON near character '+i+' / JSON 无效');};function ws(){while(i<s.length&&' \t\r\n'.includes(s[i]))i++;}function str(){let a=i++;while(i<s.length){let c=s[i++];if(c==='"'){let v;try{v=JSON.parse(s.slice(a,i));}catch(e){bad();}return v;}if(c==='\\'){if(i>=s.length)bad();i++;}else if(c.charCodeAt(0)<32)bad();}bad();}function val(d){ws();if(d>LIMIT.depth||++n>LIMIT.nodes)throw Error('Too deep or complex / 深度或节点超限');let c=s[i];if(c==='{'){i++;let m=new Map;ws();if(s[i]==='}'){i++;return {t:'obj',v:m};}for(;;){ws();if(s[i]!=='"')bad();let k=str();if(m.has(k))throw Error('Duplicate key / 重复键');if(/[\u0000-\u001f\u007f]/.test(k))throw Error('Control character in key / 键含控制字符');ws();if(s[i++]!==':')bad();m.set(k,val(d+1));ws();let end=s[i++];if(end==='}')return {t:'obj',v:m};if(end!==',')bad();}}if(c==='['){i++;let v=[];ws();if(s[i]===']'){i++;return {t:'arr',v};}for(;;){v.push(val(d+1));ws();let end=s[i++];if(end===']')return {t:'arr',v};if(end!==',')bad();}}if(c==='"')return {t:'str',v:str()};for(const [lit,v] of [['true',true],['false',false],['null',null]])if(s.startsWith(lit,i)){i+=lit.length;return {t:lit==='null'?'null':'bool',v};}if(c==='-'||(c>='0'&&c<='9')){let a=i;if(s[i]==='-')i++;if(s[i]==='0')i++;else{if(!(s[i]>='1'&&s[i]<='9'))bad();while(s[i]>='0'&&s[i]<='9')i++;}if(s[i]==='.'){i++;if(!(s[i]>='0'&&s[i]<='9'))bad();while(s[i]>='0'&&s[i]<='9')i++;}if(s[i]==='e'||s[i]==='E'){i++;if(s[i]==='+'||s[i]==='-')i++;if(!(s[i]>='0'&&s[i]<='9'))bad();while(s[i]>='0'&&s[i]<='9')i++;}let v=s.slice(a,i);if(v.length>LIMIT.numeric)throw Error('Numeric token too long / 数字过长');return {t:'num',v};}bad();}const result=val(0);ws();if(i!==s.length)bad();if(result.t!=='obj')throw Error('Top level must be an object / 顶层必须为对象');return result;}
function allowPaths(s){if(typeof s!=='string'||s.length>LIMIT.chars)throw Error('Allowlist too long / 白名单过长');let a=new Set;for(let p of s.split(/\r?\n/)){if(p==='')continue;if(p.length>LIMIT.pointer||!p.startsWith('/')||/~(?![01])/.test(p)||/[\u0000-\u001f\u007f]/.test(p))throw Error('Invalid or oversized JSON Pointer / 无效或超长指针');a.add(p);if(a.size>LIMIT.paths)throw Error('Too many paths / 路径过多');}return a;}
const escapeKey=k=>k.replace(/~/g,'~0').replace(/\//g,'~1');
function same(a,b){if(a.t!==b.t)return false;if(a.t==='obj'){if(a.v.size!==b.v.size)return false;for(let [k,v]of a.v)if(!b.v.has(k)||!same(v,b.v.get(k)))return false;return true;}if(a.t==='arr'){return a.v.length===b.v.length&&a.v.every((v,j)=>same(v,b.v[j]));}return a.v===b.v;}
function compare(before,after,allow){let out=[],total=0;function add(p,kind){total+=p.length;if(out.length>=LIMIT.changes||total>LIMIT.output)throw Error('Too many or oversized changes / 变更数量或输出体积超限');out.push({pointer:p,kind,allowed:allow.has(p)});}function walk(a,b,p){for(const k of [...new Set([...a.v.keys(),...b.v.keys()])].sort()){let q=p+'/'+escapeKey(k);if(q.length>LIMIT.pointer)throw Error('Pointer too long / 变更路径超长');let x=a.v.get(k),y=b.v.get(k);if(!a.v.has(k))add(q,'ADDED');else if(!b.v.has(k))add(q,'REMOVED');else if(x.t!==y.t)add(q,'TYPE_CHANGED');else if(x.t==='obj')walk(x,y,q);else if(!same(x,y))add(q,x.t==='arr'?'ARRAY_CHANGED':'VALUE_CHANGED');}}walk(before,after,'');return out;}
function check(a,b,p){return compare(parseStrict(a),parseStrict(b),allowPaths(p));}
function verifyExpectations(after,allow,source,changes){
 const expected=parseStrict(source).v;
 if(!expected.size||expected.size>LIMIT.paths)throw Error('Invalid expectation count');
 const validated=allowPaths([...expected.keys()].join('\n'));
 if(validated.size!==expected.size)throw Error('Invalid expectation pointer');
 let total=changes.reduce((n,c)=>n+c.pointer.length,0),out=[];
 for(const pointer of [...expected.keys()].sort()){
  if(!validated.has(pointer)||!allow.has(pointer))throw Error('Invalid expectation scope');
  total+=pointer.length;if(total>LIMIT.output)throw Error('Output bounds');
  let actual=after;
  for(const key of pointer.slice(1).split('/').map(k=>k.replace(/~1/g,'/').replace(/~0/g,'~'))){
   if(actual?.t==='arr')throw Error('Array traversal not supported');
   if(actual?.t!=='obj'){actual=undefined;break;}
   actual=actual.v.get(key);
  }
  out.push({pointer,matched:actual!==undefined&&same(actual,expected.get(pointer))});
 }
 return out;
}

import {lstatSync,openSync,fstatSync,readSync,closeSync,constants,writeFileSync} from 'node:fs';
import {TextDecoder} from 'node:util';
const MAX_BYTES=800000;
const decoder=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true});
function regular(st){return st.isFile()&&!st.isSymbolicLink()&&st.size<=BigInt(MAX_BYTES);}
function unchanged(a,b){return a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.mtimeNs===b.mtimeNs&&a.ctimeNs===b.ctimeNs;}
function boundedRead(filepath){
 const start=lstatSync(filepath,{bigint:true});if(!regular(start))throw Error('input');
 let fd;try{
  fd=openSync(filepath,constants.O_RDONLY|(constants.O_NOFOLLOW??0)|(constants.O_NONBLOCK??0));
  const opened=fstatSync(fd,{bigint:true});if(!regular(opened)||!unchanged(start,opened))throw Error('input');
  const buf=Buffer.alloc(MAX_BYTES+1);let off=0;
  while(off<buf.length){const got=readSync(fd,buf,off,buf.length-off,off);if(got===0)break;off+=got;}
  const end=fstatSync(fd,{bigint:true}),last=lstatSync(filepath,{bigint:true});
  if(off>MAX_BYTES||BigInt(off)!==opened.size||!regular(end)||!regular(last)||!unchanged(opened,end)||!unchanged(opened,last))throw Error('input');
  const s=decoder.decode(buf.subarray(0,off));if(s.startsWith('\ufeff')||s.length>LIMIT.chars)throw Error('input');return s;
 }finally{if(fd!==undefined)closeSync(fd);}
}
function usage(){return {code:2,result:{status:'ERROR',error:'USAGE',usage:'node cli.mjs --before FILE --after FILE --allow FILE'}};}
function main(args){
 if(args.length!==6&&args.length!==8)return usage();
 const parsed=new Map;for(let i=0;i<args.length;i+=2){const key=args[i],file=args[i+1];if(!['--before','--after','--allow','--expect-file'].includes(key)||parsed.has(key)||!file||file.startsWith('--'))return usage();parsed.set(key,file);}
 if(!['--before','--after','--allow'].every(k=>parsed.has(k))||parsed.size!==(parsed.has('--expect-file')?4:3))return usage();
 const texts=[];for(const [key,name] of [['--before','before'],['--after','after'],['--allow','allowlist'],...(parsed.has('--expect-file')?[['--expect-file','expectations']]:[])]){try{texts.push(boundedRead(parsed.get(key)));}catch{return {code:2,result:{status:'ERROR',error:'INPUT_READ_OR_BOUNDS',input:name}};}}
 try{
 if(parsed.has('--expect-file')){
  const before=parseStrict(texts[0]),after=parseStrict(texts[1]),allow=allowPaths(texts[2]),changes=compare(before,after,allow),expectations=verifyExpectations(after,allow,texts[3],changes),outside=changes.reduce((n,c)=>n+Number(!c.allowed),0),expectation_failed=expectations.reduce((n,e)=>n+Number(!e.matched),0);
  return {code:outside||expectation_failed?1:0,result:{status:outside?'OUTSIDE':expectation_failed?'EXPECTATION_FAILED':'PASS',total:changes.length,outside,no_changes:changes.length===0,changes,expectation_total:expectations.length,expectation_failed,expectations}};
 }
 const changes=check(...texts),outside=changes.reduce((n,c)=>n+Number(!c.allowed),0);
 return {code:outside?1:0,result:{status:outside?'OUTSIDE':'PASS',total:changes.length,outside,no_changes:changes.length===0,changes}};
 }catch{return {code:2,result:{status:'ERROR',error:'INVALID_JSON_POINTER_OR_BOUNDS'}};}
}
const outcome=main(process.argv.slice(2));
try{writeFileSync(1,JSON.stringify(outcome.result).replace(/[\u200b-\u200f\u2028-\u202e\u2060-\u206f\uFEFF]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'))+'\n');process.exitCode=outcome.code;}catch{process.exitCode=2;}
