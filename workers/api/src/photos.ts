import {HttpError, limitedBody, reportBody, type Database} from './index';

export interface ImageStore {
    put(key: string, value: ArrayBuffer | Uint8Array): Promise<void>;
    get(key: string, type: 'arrayBuffer'): Promise<ArrayBuffer | null>;
}
export const imageKey = /^[0-9a-f-]{36}-[0-9a-f]{64}\.jpg$/;
export async function hash(bytes: Uint8Array): Promise<string> {
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as BufferSource)), b=>b.toString(16).padStart(2,'0')).join('');
}

export async function saveMultipart(request: Request, store: Database, images: ImageStore,userId:string,protect?:(body:ReturnType<typeof reportBody>)=>Promise<string>) {
    const bytes = await limitedBody(request, 600 * 1024);
    let form: FormData;
    try { form = await new Response(bytes as BodyInit, {headers:{'Content-Type':request.headers.get('Content-Type')!}}).formData(); }
    catch { throw new HttpError(400, 'invalid_report_request'); }
    let value: unknown;
    try { value = JSON.parse(String(form.get('report'))); } catch { throw new HttpError(400, 'invalid_report_request'); }
    const body = reportBody(value);
    if (body.imageUrl) throw new HttpError(400, 'use_binary_photo');
    const key = form.get('requestKey');
    if (typeof key !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(key)) throw new HttpError(400, 'invalid_request_key');
    const file = form.get('photo');
    let photo: Uint8Array | null = null;
    if (file != null) {
        if (typeof file === 'string' || file.type !== 'image/jpeg') throw new HttpError(400, 'invalid_image');
        if (file.size > 512 * 1024) throw new HttpError(413, 'photo_too_large');
        photo = new Uint8Array(await file.arrayBuffer());
        if (photo.length < 4 || photo[0] !== 255 || photo[1] !== 216 || photo[2] !== 255 || photo.at(-2) !== 255 || photo.at(-1) !== 217) throw new HttpError(400, 'invalid_image');
    }
    const photoHash = photo ? await hash(photo) : '';
    const digest = await hash(new TextEncoder().encode(userId+JSON.stringify(body)+photoHash));
    const existing = await store.query('SELECT id, request_hash, user_id FROM auth_reports WHERE request_key = $1', [key]);
    if (existing.length) {
        if (existing[0].request_hash !== digest||existing[0].user_id!==userId) throw new HttpError(409, 'request_key_conflict');
        if((await store.query("SELECT report_id FROM report_moderation WHERE report_id=$1 AND status='resolved'",[existing[0].id])).length)throw new HttpError(409,'report_already_resolved');
        return {status:body.type==='其他'?'pending':'success', id:existing[0].id, replayed:true};
    }
    const reference = photo ? `kv:${key}-${photoHash}.jpg` : '';
    const dedupe=protect?await protect(body):null;
    if (photo) {
        try { await images.put(reference.slice(3), photo); }
        catch { throw new HttpError(503,'image_storage_unavailable'); }
    }
    // An ambiguous database timeout may have committed. Keep the image for retry/reconciliation.
    const rows = await store.query('INSERT INTO auth_reports (accident_type, location_name, situation, description, photo_key, latitude, longitude, request_key, request_hash, image_url, user_id,dedupe_key) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,\'\',$10,$11) ON CONFLICT (request_key) DO UPDATE SET request_key = EXCLUDED.request_key WHERE auth_reports.request_hash = EXCLUDED.request_hash AND auth_reports.user_id = EXCLUDED.user_id RETURNING id',
        [body.type,body.location,body.situation,body.description,reference,body.latitude,body.longitude,key,digest,userId,dedupe]);
    if (!rows.length) throw new HttpError(409, 'request_key_conflict');
    if (!Number.isInteger(rows[0].id) || Number(rows[0].id) <= 0) throw new HttpError(503, 'report_not_saved');
    if((await store.query("SELECT report_id FROM report_moderation WHERE report_id=$1 AND status='resolved'",[rows[0].id])).length)throw new HttpError(409,'report_already_resolved');
    return {status:body.type==='其他'?'pending':'success', id:rows[0].id};
}
