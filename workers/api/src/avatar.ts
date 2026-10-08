import {HttpError,limitedBody,type Database} from './index';
import {hash,type ImageStore} from './photos';

// Accept only small raster JPEGs. Canvas exports omit EXIF/location metadata.
export function avatarDimensions(bytes:Uint8Array) {
    if(bytes.length<12||bytes[0]!==255||bytes[1]!==216||bytes.at(-2)!==255||bytes.at(-1)!==217)throw new HttpError(400,'invalid_avatar');
    let pos=2,width=0,height=0;
    while(pos<bytes.length-2){
        if(bytes[pos++]!==255)throw new HttpError(400,'invalid_avatar');
        const marker=bytes[pos++];
        if(marker===0xda){if(!width||!height)throw new HttpError(400,'invalid_avatar');return {width,height};}
        if(pos+2>bytes.length)throw new HttpError(400,'invalid_avatar');
        const length=(bytes[pos]<<8)|bytes[pos+1];
        if(length<2||pos+length>bytes.length)throw new HttpError(400,'invalid_avatar');
        // Chromium canvas JPEGs include an ICC color profile in APP2, but no EXIF.
        if(marker===0xe2){
            const signature=new TextDecoder().decode(bytes.slice(pos+2,pos+14));
            if(length<16||signature!=='ICC_PROFILE\0')throw new HttpError(400,'avatar_metadata_not_allowed');
        }else if((marker>=0xe1&&marker<=0xef)||marker===0xfe)throw new HttpError(400,'avatar_metadata_not_allowed');
        if(marker===0xc0||marker===0xc2){
            if(length<8)throw new HttpError(400,'invalid_avatar');
            height=(bytes[pos+3]<<8)|bytes[pos+4];width=(bytes[pos+5]<<8)|bytes[pos+6];
            if(!width||!height||width>512||height>512)throw new HttpError(400,'invalid_avatar');
        }
        pos+=length;
    }
    throw new HttpError(400,'invalid_avatar');
}

export async function storeAvatar(request:Request,db:Database,images:ImageStore,userId:string){
    if(request.headers.get('Content-Type')!=='image/jpeg')throw new HttpError(400,'invalid_avatar');
    const bytes=await limitedBody(request,96*1024);avatarDimensions(bytes);
    const key=`avatars/${await hash(new TextEncoder().encode(userId))}/${await hash(bytes)}.jpg`;
    try{await images.put(key,bytes);}catch{throw new HttpError(503,'image_storage_unavailable');}
    // Immutable keys keep the previous avatar intact on a failed or uncertain DB write; retries reuse the same key.
    const rows=await db.query(`INSERT INTO rider_profile(user_id,avatar_key,avatar_updated_at) VALUES($1,$2,now())
        ON CONFLICT(user_id) DO UPDATE SET avatar_key=EXCLUDED.avatar_key,avatar_updated_at=now(),updated_at=now()
        RETURNING avatar_updated_at::text AS version`,[userId,key]);
    if(!rows.length)throw new HttpError(503,'avatar_not_saved');
    return {hasAvatar:true,avatarVersion:rows[0].version};
}
