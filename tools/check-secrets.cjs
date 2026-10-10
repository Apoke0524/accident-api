// Scan tracked and non-ignored new files, plus available branch commits, without printing matches.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'..');
const git=(args)=>execFileSync('git',args,{cwd:root,maxBuffer:128*1024*1024});
const patterns=[/postgres(?:ql)?:\/\/[^\s'"`/:]+:[^\s'"`@]+@/i,/\bgh[pousr]_[A-Za-z0-9]{25,}\b/,/\bgithub_pat_[A-Za-z0-9_]{30,}\b/,/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,/\bAKIA[A-Z0-9]{16}\b/,/\bGOCSPX-[A-Za-z0-9_-]{20,}\b/,/\bAIza[A-Za-z0-9_-]{35}\b/,/\bAQ\.[A-Za-z0-9_.-]{30,}\b/];
// Google OAuth refresh/access tokens must never enter a commit either.
patterns.push(/\b1\/\/[A-Za-z0-9_-]{30,}/,/\bya29\.[A-Za-z0-9_.-]{30,}/);
const findings=[];
function inspect(name,bytes,version){
 if(/(^|\/)(\.env(?:\..*)?|\.dev\.vars(?:\..*)?|password|client_secret[^/]*\.json)$/.test(name)&&!name.endsWith('.example'))findings.push({file:name,version,kind:'credential file'});
 if(bytes.includes(0))return;
 const text=bytes.toString().replace(/postgres(?:ql)?:\/\/USER:PASSWORD@HOST(?=[/:?])/gi,'EXAMPLE_URL:');
 for(let i=0;i<patterns.length;i++)if(patterns[i].test(text))findings.push({file:name,version,kind:'credential pattern '+i});
}
for(const file of git(['ls-files','--cached','--others','--exclude-standard','-z']).toString().split('\0').filter(Boolean))inspect(file,fs.readFileSync(path.join(root,file)),'working tree');
let range='HEAD';try{git(['rev-parse','--verify','origin/main']);range='origin/main..HEAD';}catch{}
const revisions=git(['rev-list',range]).toString().trim().split(/\r?\n/).filter(Boolean),seen=new Set();
for(const revision of revisions)for(const entry of git(['ls-tree','-r','-z',revision]).toString().split('\0').filter(Boolean)){
 const tab=entry.indexOf('\t'),[,type,oid]=entry.slice(0,tab).split(' '),file=entry.slice(tab+1);
 if(type!=='blob')continue;
 // Check sensitive filenames even when their contents were already scanned.
 if(seen.has(oid)){inspect(file,Buffer.alloc(0),revision.slice(0,7));continue;}
 seen.add(oid);inspect(file,git(['cat-file','blob',oid]),revision.slice(0,7));
}
console.log(JSON.stringify({commitsScanned:revisions.length,uniqueBlobsScanned:seen.size,findings}));
if(findings.length)process.exitCode=1;
