const sharp=require('sharp');
const decodeHeic=require('heic-decode');
async function convertLegacy(bytes,mime) {
    if(bytes.length>20*1024*1024)throw Error('Legacy photo exceeds the 20MB input limit');
    let raw=null;
    if(['image/heic','image/heif'].includes(mime)) {
        raw=await decodeHeic({buffer:bytes});
        if(raw.width*raw.height>48000000)throw Error('Legacy photo exceeds pixel limit');
    }
    const source=()=>raw?sharp(Buffer.from(raw.data),{raw:{width:raw.width,height:raw.height,channels:4}}):sharp(bytes,{limitInputPixels:48000000}).rotate();
    let edge=1600;
    for(let attempt=0;attempt<4;attempt++) {
        const result=await source().resize({width:edge,height:edge,fit:'inside',withoutEnlargement:true}).flatten({background:'#fff'}).jpeg({quality:attempt?72:82}).toBuffer();
        if(result.length<=512*1024)return result;
        edge=Math.floor(edge*.75);
    }
    throw Error('Could not reduce legacy photo below 512KB');
}
module.exports={convertLegacy};
