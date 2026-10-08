import {HttpError,type Database} from './index';

export const resolutionThreshold=3;
export async function isModerator(store:Database,userId:string) {
    return (await store.query('SELECT user_id FROM report_moderators WHERE user_id=$1',[userId])).length>0;
}
export async function reportState(store:Database,id:number,userId:string) {
    const rows=await store.query(`SELECT COALESCE(m.status,'active') AS status,COALESCE(m.vote_count,0) AS "resolutionVotes",
        EXISTS(SELECT 1 FROM report_resolution_votes v WHERE v.report_id=r.id AND v.round=m.round AND v.user_id=$2) AS "hasVoted"
        FROM report_catalog r LEFT JOIN report_moderation m ON m.report_id=r.id WHERE r.id=$1`,[id,userId]);
    if(!rows.length)throw new HttpError(404,'report_not_found');
    return {...rows[0],resolutionThreshold};
}
async function ensureState(store:Database,id:number) {
    const rows=await store.query(`INSERT INTO report_moderation(report_id) SELECT id FROM report_catalog WHERE id=$1
        ON CONFLICT(report_id) DO NOTHING RETURNING report_id`,[id]);
    if(!rows.length&&!(await store.query('SELECT id FROM report_catalog WHERE id=$1',[id])).length)throw new HttpError(404,'report_not_found');
}
export async function voteResolved(store:Database,id:number,userId:string) {
    await ensureState(store,id);
    // Unique vote + counter + archive + audit commit together. The row update serializes
    // concurrent voters; counting a SELECT snapshot here would lose concurrent votes.
    await store.query(`WITH voted AS (
        INSERT INTO report_resolution_votes(report_id,round,user_id)
        SELECT report_id,round,$2 FROM report_moderation WHERE report_id=$1 AND status='active'
        ON CONFLICT DO NOTHING RETURNING report_id,round
    ), changed AS (
        UPDATE report_moderation m SET vote_count=m.vote_count+1,
            status=CASE WHEN m.vote_count+1 >= $3 THEN 'resolved' ELSE 'active' END,updated_at=now()
        FROM voted v WHERE m.report_id=v.report_id AND m.round=v.round AND m.status='active'
        RETURNING m.report_id,m.round,m.status
    ) INSERT INTO report_moderation_events(report_id,round,action,actor_id)
      SELECT report_id,round,'community_resolved',$2 FROM changed WHERE status='resolved'`,[id,userId,resolutionThreshold]);
    return reportState(store,id,userId);
}
export async function changeReportState(store:Database,id:number,userId:string,action:'owner_resolved'|'moderator_resolved'|'moderator_restored',reason='') {
    if(action==='owner_resolved') {
        const rows=await store.query('SELECT user_id FROM report_catalog WHERE id=$1',[id]);
        if(!rows.length)throw new HttpError(404,'report_not_found');
        if(rows[0].user_id!==userId)throw new HttpError(403,'report_not_owned');
    } else if(!await isModerator(store,userId))throw new HttpError(403,'moderator_required');
    await ensureState(store,id);
    const restoring=action==='moderator_restored';
    await store.query(`WITH changed AS (
        UPDATE report_moderation SET status=$2,round=round+CASE WHEN $3 THEN 1 ELSE 0 END,
            vote_count=CASE WHEN $3 THEN 0 ELSE vote_count END,updated_at=now()
        WHERE report_id=$1 AND status <> $2 RETURNING report_id,round
    ) INSERT INTO report_moderation_events(report_id,round,action,actor_id,reason)
      SELECT report_id,round,$4,$5,$6 FROM changed`,[id,restoring?'active':'resolved',restoring,action,userId,reason]);
    return reportState(store,id,userId);
}
