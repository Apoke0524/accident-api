const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../../..');
const output=path.resolve(__dirname,'../public-preview');
if(path.dirname(output)!==path.resolve(__dirname,'..')||path.basename(output)!=='public-preview')throw Error('Unexpected preview output path');
fs.rmSync(output,{recursive:true,force:true});
fs.mkdirSync(output,{recursive:true});
for(const name of ['style.css','JS','data','assets/motorcycles','assets/report-fonts','alert/audio','alert.png','my-moto.png']) {
    const source=path.join(root,name);
    if(fs.existsSync(source))fs.cpSync(source,path.join(output,name),{recursive:true});
}
const html=fs.readFileSync(path.join(root,'index.html'),'utf8').replace('<head>','<head><script>window.API_BASE_URL=location.origin;</script>');
fs.writeFileSync(path.join(output,'index.html'),html);
// Explicit public service/ownership files only; never copy a general repository directory.
for(const name of ['about.html','product.css','product.js','privacy.html','terms.html','public-info.css','googlea85fbbea7ac3e9f3.html','admin.html','government.css','government.js']) {
    fs.copyFileSync(path.join(root,'public-info',name),path.join(output,name));
}
fs.writeFileSync(path.join(output,'_headers'),'/data/manifest.json\n  Cache-Control: public, max-age=0, must-revalidate\n/data/taipei-*\n  Cache-Control: public, max-age=31536000, immutable\n/data/kaohsiung-*\n  Cache-Control: public, max-age=31536000, immutable\n/assets/motorcycles/*\n  Cache-Control: public, max-age=86400, stale-while-revalidate=604800\n');
// Only this allowlist of public assets is packaged; configuration, photos and test adapters stay local.
console.log('Public preview assets prepared');
