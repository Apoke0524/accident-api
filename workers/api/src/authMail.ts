import {HttpError,type Database} from './index';
import {consumeLimit} from './auth';
import {Buffer} from 'node:buffer';

export interface AuthMailEnv { AUTH_MAIL_ENABLED?:string; AUTH_MAIL_AUTHORIZED_UNTIL?:string; GMAIL_CLIENT_ID?:string; GMAIL_CLIENT_SECRET?:string; GMAIL_REFRESH_TOKEN?:string }
export const mailSender='accidentapi.notify@gmail.com';
export function authMailBudget(now=Date.now()){
    // Taiwan calendar months are UTC+8. A fixed window longer than any month
    // prevents the shared limiter from resetting this month's bucket early.
    return {key:'auth-mail-month:'+new Date(now+8*3600*1000).toISOString().slice(0,7),rule:{window:32*86400,max:1500}};
}
export function authMailEnabled(env:AuthMailEnv){
    // Testing grants expire after seven days. Hide unavailable mail actions at
    // the configured cutoff; production grants can omit this optional limit.
    const cutoff=env.AUTH_MAIL_AUTHORIZED_UNTIL;
    return env.AUTH_MAIL_ENABLED==='1'&&Boolean(env.GMAIL_CLIENT_ID&&env.GMAIL_CLIENT_SECRET&&env.GMAIL_REFRESH_TOKEN)&&(!cutoff||Date.parse(cutoff)>Date.now());
}
export async function tokenIdentifier(token:string){
    const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
    return 'email-confirm:'+Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
function binaryBase64(value:Uint8Array){return Buffer.from(value.buffer,value.byteOffset,value.byteLength).toString('base64');}
function encoded(text:string){return binaryBase64(new TextEncoder().encode(text));}
export function mailContent(to:string,kind:'verify'|'reset'|'signup-code',url:string){
    if(to.length>254||! /^[^\s<>\r\n@]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(to))throw new HttpError(400,'invalid_email');
    if(kind==='signup-code'&&!/^[0-9]{6}$/.test(url))throw new HttpError(400,'invalid_signup_code');
    const subject=kind==='signup-code'?'你的註冊驗證碼 · 高雄機車安全預警':kind==='verify'?'確認你的 Email · 高雄機車安全預警':'重設你的密碼 · 高雄機車安全預警';
    const body=kind==='signup-code'?`你的註冊驗證碼是：${url}\n\n請回到註冊畫面輸入這 6 位數字。10 分鐘內有效，最多可嘗試 5 次；驗證成功才會建立帳號。請勿將驗證碼告訴他人。\n\n若不是你提出的要求，請忽略此信。`:kind==='verify'?`請開啟以下連結，並在畫面按「確認 Email」。連結 30 分鐘內有效。\n\n${url}\n\n若不是你提出的要求，請忽略此信。`:`請開啟以下連結設定新密碼。連結 15 分鐘內有效且只能使用一次。完成後所有裝置會登出，請使用新密碼重新登入。\n\n${url}\n\n此功能僅適用 Email／密碼帳號；Google 帳號請使用 Google 登入。若不是你提出的要求，請忽略此信。`;
    const mime=`From: ${mailSender}\r\nTo: ${to}\r\nSubject: =?UTF-8?B?${encoded(subject)}?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${encoded(body).match(/.{1,76}/g)!.join('\r\n')}`;
    return encoded(mime).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
// Only the server receives OAuth secrets. Fixed endpoints; no redirects, logs or automatic retries.
export async function sendAuthMail(env:AuthMailEnv,store:Database,to:string,kind:'verify'|'reset'|'signup-code',url:string,send:typeof fetch=fetch){
    if(!authMailEnabled(env))throw new HttpError(503,'auth_mail_not_configured');
    const raw=mailContent(to,kind,url);
    await sendGmail(env,store,raw,send);
}
export async function sendReportMail(env:AuthMailEnv,store:Database,to:string,pdf:Uint8Array,send:typeof fetch=fetch){
    mailContent(to,'verify','');
    if(pdf.length>8*1024*1024||new TextDecoder().decode(pdf.subarray(0,8))!=='%PDF-1.7')throw new HttpError(400,'invalid_report_pdf');
    const boundary='report-'+crypto.randomUUID();
    const body='附件是你在 App 中要求寄送的私人騎乘報告，包含事件位置，不附完整 GPS 軌跡。AI 建議可能有誤，僅供騎乘後參考。若未收到附件，仍可回到 App 下載。';
    const mime=`From: ${mailSender}\r\nTo: ${to}\r\nSubject: =?UTF-8?B?${encoded('你的騎乘報告 · 高雄機車安全預警')}?=\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="${boundary}"\r\n\r\n--${boundary}\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n${encoded(body).match(/.{1,76}/g)!.join('\r\n')}\r\n--${boundary}\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename="riding-report.pdf"\r\nContent-Transfer-Encoding: base64\r\n\r\n${binaryBase64(pdf).match(/.{1,76}/g)!.join('\r\n')}\r\n--${boundary}--\r\n`;
    await sendGmail(env,store,encoded(mime).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),send);
}
async function sendGmail(env:AuthMailEnv,store:Database,raw:string,send:typeof fetch){
    if(!authMailEnabled(env))throw new HttpError(503,'auth_mail_not_configured');
    const budget=authMailBudget();
    if(!(await consumeLimit(store,budget.key,budget.rule)).allowed)throw new HttpError(429,'auth_mail_quota');
    try{
        const refresh=await send('https://oauth2.googleapis.com/token',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:env.GMAIL_CLIENT_ID!,client_secret:env.GMAIL_CLIENT_SECRET!,refresh_token:env.GMAIL_REFRESH_TOKEN!,grant_type:'refresh_token'})});
        if(!refresh.ok)throw Error();
        const data=await refresh.json() as {access_token?:string;token_type?:string};
        if(typeof data.access_token!=='string'||!data.access_token||data.token_type?.toLowerCase()!=='bearer')throw Error();
        const response=await send('https://gmail.googleapis.com/gmail/v1/users/'+encodeURIComponent(mailSender)+'/messages/send',{method:'POST',redirect:'manual',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+data.access_token,'Content-Type':'application/json'},body:JSON.stringify({raw})});
        if(!response.ok)throw Error();
        // Do not retain the message identifier or provider response.
        await response.body?.cancel();
    }catch{throw new HttpError(503,'auth_mail_unavailable');}
}
