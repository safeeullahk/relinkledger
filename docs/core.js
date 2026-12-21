/* RelinkLedger core — original implementation, no dependencies. */
(function(root){
'use strict';
const BLOCK=1024*1024, MAX_FILES=10000, MAX_REFS=5000, MAX_CANDIDATES=200, FORMAT='relinkledger-v1';
const parts=p=>p.replace(/\\/g,'/').split('/').filter(Boolean);
const fold=s=>s.normalize('NFC').toLowerCase();
const base=p=>parts(p).at(-1)||'';
function decodePath(raw){
  if(typeof raw!=='string'||!raw.trim())throw Error('Empty media location');
  if(!/^file:\/\//i.test(raw))throw Error('Only absolute file URLs are supported');
  const u=new URL(raw);if(u.search||u.hash||u.username||u.password||u.port)throw Error('Unsupported file URL');
  const p=decodeURIComponent(u.pathname);if(!p||p.endsWith('/')||/[\u0000-\u001f]/.test(p))throw Error('Invalid media path');
  const normalized=p.replace(/\\/g,'/');return u.hostname && u.hostname!=='localhost' ? '//'+u.hostname+normalized : normalized.replace(/^\/(?=[A-Za-z]:\/)/,'');
}
function parseXML(raw){
  if(raw.length>20*1024*1024)throw Error('XML exceeds 20 MiB');
  // Only the harmless doctype names exported by the editors are permitted. Never resolve entities.
  raw=raw.replace(/<!DOCTYPE\s+(?:xmeml|fcpxml)\s*>/gi,'');
  if(/<!DOCTYPE|<!ENTITY/i.test(raw))throw Error('External or custom XML entities are not supported.');
  const doc=new DOMParser().parseFromString(raw,'application/xml');
  if(doc.querySelector('parsererror'))throw Error('Invalid XML. Export a new XML from your editor.');
  const kind=doc.documentElement.localName, refs=new Map(), warnings=[];
  function add(rawPath,name){try{let path=decodePath(rawPath);if(!refs.has(path))refs.set(path,{path,name:name||base(path),fingerprint:null});}catch(e){warnings.push(`${name||'Media reference'}: ${e.message}`);}}
  if(kind==='xmeml'){
    const files=[...doc.querySelectorAll('file')], known=new Set();
    for(const file of files){const path=[...file.children].find(x=>x.localName==='pathurl')?.textContent?.trim(); if(path){const id=file.getAttribute('id');if(id)known.add(id);add(path,file.querySelector('name')?.textContent);}}
    const unknown=new Set();for(const file of files){if(![...file.children].some(x=>x.localName==='pathurl')){const id=file.getAttribute('id');if(!id||!known.has(id))unknown.add(id||file.querySelector('name')?.textContent||'(unnamed)');}}
    for(const id of unknown)warnings.push(`Unresolved XML file reference: ${id}`);
  } else if(kind==='fcpxml'){
    for(const asset of doc.querySelectorAll('asset')){const name=asset.getAttribute('name')||asset.getAttribute('id')||'Asset';let originals=[...asset.children].filter(x=>x.localName==='media-rep'&&x.getAttribute('kind')==='original-media');
      if(originals.length)for(const rep of originals)add(rep.getAttribute('src'),name);else if(asset.hasAttribute('src'))add(asset.getAttribute('src'),name);else warnings.push(`${name}: no original-media URL (proxy or offline asset)`);}
  }else throw Error('Unsupported XML root. Export Final Cut Pro XML (xmeml) or FCPXML.');
  if(!refs.size)throw Error('No supported original media URLs found. Export XML while media is linked.');
  if(refs.size>MAX_REFS)throw Error(`Too many references (limit ${MAX_REFS}). Export smaller sequences.`);
  return {format:kind,refs:[...refs.values()],warnings:warnings.slice(0,500),warningCount:warnings.length};
}
function makePaths(files){
  if(files.length>MAX_FILES)throw Error(`Folder exceeds ${MAX_FILES.toLocaleString()} files. Select a smaller media folder.`);
  return Array.from(files,(file,i)=>({id:String(i),path:file.webkitRelativePath||file.name,size:file.size,file}));
}
function suffixScore(a,b,caseSensitive=false){const x=parts(a),y=parts(b);let n=0;while(n<x.length&&n<y.length&&(caseSensitive?x[x.length-1-n]===y[y.length-1-n]:fold(x[x.length-1-n])===fold(y[y.length-1-n]))){n++;}return n;}
async function fingerprint(file){
  if(!globalThis.crypto?.subtle)throw Error('File fingerprinting requires HTTPS or a supported offline browser.');
  const size=file.size;if(!Number.isSafeInteger(size)||size<0)throw Error('Unsupported file size');
  const full=size<=3*BLOCK, ranges=full?[[0,size]]:[[0,BLOCK],[Math.floor((size-BLOCK)/2),Math.floor((size-BLOCK)/2)+BLOCK],[size-BLOCK,size]];
  const header=new TextEncoder().encode(`RelinkLedger-v1|${size}|${full?'full':'sampled'}|`);
  const chunks=await Promise.all(ranges.map(([start,end])=>file.slice(start,end).arrayBuffer()));
  const combined=new Uint8Array(header.length+chunks.reduce((n,b)=>n+b.byteLength,0));combined.set(header);let offset=header.length;for(const c of chunks){combined.set(new Uint8Array(c),offset);offset+=c.byteLength;}
  const digest=await crypto.subtle.digest('SHA-256',combined);return {size,mode:full?'full':'sampled',sha256:[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')};
}
const equalFingerprint=(a,b)=>!!a&&!!b&&a.size===b.size&&a.mode===b.mode&&a.sha256===b.sha256;
function validFingerprint(f){return f&&Number.isSafeInteger(f.size)&&f.size>=0&&f.mode===(f.size<=3*BLOCK?'full':'sampled')&&/^[0-9a-f]{64}$/.test(f.sha256);}
function readLedger(raw){
  let obj;try{obj=JSON.parse(raw);}catch{throw Error('Invalid JSON ledger.');}
  if(obj?.format!==FORMAT||!Array.isArray(obj.refs)||!obj.refs.length||obj.refs.length>MAX_REFS)throw Error('Unsupported or empty RelinkLedger manifest.');
  const seen=new Set();const refs=obj.refs.map(r=>{
    if(typeof r?.path!=='string'||!r.path||r.path.length>8192||!base(r.path)||/[\u0000-\u001f]/.test(r.path)||seen.has(r.path))throw Error('Invalid or duplicate media path in ledger.');seen.add(r.path);
    if(r.fingerprint!=null&&!validFingerprint(r.fingerprint))throw Error('Invalid fingerprint in ledger.');
    return {path:r.path,name:typeof r.name==='string'?r.name:base(r.path),fingerprint:r.fingerprint?{size:r.fingerprint.size,mode:r.fingerprint.mode,sha256:r.fingerprint.sha256}:null};
  });
  const warnings=Array.isArray(obj.warnings)?obj.warnings.filter(x=>typeof x==='string').slice(0,500):[];return {format:'ledger',refs,warnings,warningCount:Number.isInteger(obj.warningCount)&&obj.warningCount>=warnings.length?obj.warningCount:warnings.length};
}
function buildIndex(entries){const names=new Map(), sizes=new Map();for(const e of entries){const fn=fold(base(e.path));if(!names.has(fn))names.set(fn,[]);names.get(fn).push(e);if(!sizes.has(e.size))sizes.set(e.size,[]);sizes.get(e.size).push(e);}return {names,sizes};}
async function audit(refs,entries,{onProgress=()=>{},signal,matchRenamed=true}={}){
  const {names,sizes}=buildIndex(entries);const cache=new Map(), rows=[];
  async function getHash(e){if(!cache.has(e.id))cache.set(e.id,fingerprint(e.file).catch(()=>null));return cache.get(e.id);}
  for(let i=0;i<refs.length;i++){
    if(signal?.aborted)throw Error('Audit cancelled.');const ref=refs[i], named=names.get(fold(base(ref.path)))||[];
    const pool=ref.fingerprint&&matchRenamed?Array.from(new Map([...named,...(sizes.get(ref.fingerprint.size)||[])].map(e=>[e.id,e])).values()):named;
    const large=pool.length>MAX_CANDIDATES;
    let candidates=(large?pool.slice(0,MAX_CANDIDATES):pool).map(e=>({entry:e,score:suffixScore(ref.path,e.path),exact:suffixScore(ref.path,e.path,true),match:null})).sort((a,b)=>b.score-a.score||b.exact-a.exact||a.entry.path.localeCompare(b.entry.path));
    let status,selected='',reason='';
    if(ref.fingerprint){
      if(large){status='review';reason=`${pool.length} candidate files exceed the ${MAX_CANDIDATES}-file limit. Narrow your folder.`;candidates=candidates.slice(0,MAX_CANDIDATES);}
      else{
        let unreadable=false;for(const c of candidates){if(signal?.aborted)throw Error('Audit cancelled.');if(c.entry.size!==ref.fingerprint.size){c.match=false;continue;}let f=await getHash(c.entry);c.match=f?equalFingerprint(f,ref.fingerprint):null;if(!f)unreadable=true;}
        candidates.sort((a,b)=>Number(b.match===true)-Number(a.match===true)||b.score-a.score||b.exact-a.exact||a.entry.path.localeCompare(b.entry.path));
        const matches=candidates.filter(c=>c.match===true);
        if(unreadable){status='review';reason='Some same-size files could not be read. No automatic confidence verdict.';}
        else if(matches.length===1){status=ref.fingerprint.mode==='full'?'full':'sampled';selected=matches[0].entry.id;reason=ref.fingerprint.mode==='full'?'One candidate has matching full-file content.':'One candidate matches the sampled blocks and file size.';if(fold(base(matches[0].entry.path))!==fold(base(ref.path)))reason+=' Filename changed.';}
        else if(matches.length>1){status='ambiguous';reason=`${matches.length} files match the fingerprint. Pick the intended copy.`;}
        else if(named.length){status='mismatch';reason='Same-name candidates exist, but no fingerprint matched.';}
        else {status='missing';reason=matchRenamed?'No name or content match in the selected folder.':'No matching filename in the selected folder.';}
      }
    } else if(large){status='review';reason=`${pool.length} same-name files. Narrow your folder.`;candidates=candidates.slice(0,MAX_CANDIDATES);}
    else if(!candidates.length){status='missing';reason='No file has this basename in the selected folder.';}
    else if(candidates.length===1){const c=candidates[0];status='unverified';selected=c.entry.id;reason=c.score>=2?'One candidate shares the filename and folder suffix.':'One candidate shares the filename only.';}
    else {status='ambiguous';let c=candidates[0];if(c.score>=2&&c.score>candidates[1].score){selected=c.entry.id;reason='Multiple same-name files. A unique longer folder suffix suggests this candidate.';}else reason='Multiple same-name files. No unique folder suffix.';}
    rows.push({ref,status,reason,candidates,selected});onProgress(i+1,refs.length);if(i%40===0)await new Promise(res=>setTimeout(res,0));
  }
  // Distinct original paths should not silently map to one destination file.
  const use=new Map();for(const row of rows)if(row.selected){if(!use.has(row.selected))use.set(row.selected,[]);use.get(row.selected).push(row);}
  for(const group of use.values())if(group.length>1)for(const row of group){row.status='ambiguous';row.reason+=' The same destination file is suggested for multiple original paths.';row.selected='';}
  return rows;
}
function toCSV(rows){const cell=v=>{let s=String(v??'');if(/^[\s\uFEFF]*[=+\-@\t\r\n]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};return [['source_path','status','selected_destination','candidate_count','evidence'],...rows.map(r=>[r.ref.path,r.status,r.candidates.find(c=>c.entry.id===r.selected)?.entry.path||'',r.candidates.length,r.reason])].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';}
function serializeLedger(refs,warnings=[],warningCount=warnings.length){return JSON.stringify({format:FORMAT,refs,warnings,warningCount},null,2);}
const api={BLOCK,MAX_FILES,MAX_REFS,MAX_CANDIDATES,base,fold,decodePath,parseXML,makePaths,suffixScore,fingerprint,equalFingerprint,readLedger,audit,toCSV,serializeLedger};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.RelinkCore=api;
})(globalThis);
