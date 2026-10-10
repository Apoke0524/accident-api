import {HttpError} from './index';
import fuel from '../../../data/fuel-economy.json';

export function profileBody(value:unknown) {
    if(!value||typeof value!=='object'||Array.isArray(value))throw new HttpError(400,'invalid_profile');
    const body=value as Record<string,unknown>;
    const keys=['nickname','commuteOut','commuteBack','motorcycleBrand','motorcycleModel','motorcycleAge','fuelOptionId','fuelEconomyKmL'];
    if(Object.keys(body).some(key=>!keys.includes(key)))throw new HttpError(400,'invalid_profile');
    const text=(key:string,max:number)=>{
        if(typeof body[key]!=='string')throw new HttpError(400,'invalid_profile');
        const result=(body[key] as string).trim();
        if([...result].length>max||/[\u0000-\u001f\u007f]/.test(result))throw new HttpError(400,'invalid_profile');
        return result;
    };
    const nickname=text('nickname',30);
    if(!nickname)throw new HttpError(400,'invalid_profile');
    const commuteOut=text('commuteOut',5),commuteBack=text('commuteBack',5);
    if([commuteOut,commuteBack].some(time=>time!==''&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)))throw new HttpError(400,'invalid_profile');
    const motorcycleAge=body.motorcycleAge;
    if(motorcycleAge!==undefined&&motorcycleAge!==null&&(typeof motorcycleAge!=='number'||!Number.isFinite(motorcycleAge)||motorcycleAge<0||motorcycleAge>100||Math.abs(motorcycleAge*10-Math.round(motorcycleAge*10))>1e-8))throw new HttpError(400,'invalid_profile');
    const motorcycleBrand=text('motorcycleBrand',60),motorcycleModel=text('motorcycleModel',60);
    const fuelOptionId=body.fuelOptionId===undefined?undefined:text('fuelOptionId',100),fuelEconomyKmL=body.fuelEconomyKmL;
    if(fuelOptionId&&!fuel.entries.some(e=>e.id===fuelOptionId&&e.brand===motorcycleBrand&&e.compatibleModels.includes(motorcycleModel)))throw new HttpError(400,'invalid_profile');
    if(fuelEconomyKmL!==undefined&&fuelEconomyKmL!==null&&(typeof fuelEconomyKmL!=='number'||!Number.isFinite(fuelEconomyKmL)||fuelEconomyKmL<5||fuelEconomyKmL>150))throw new HttpError(400,'invalid_profile');
    if(!motorcycleBrand||!motorcycleModel){if(fuelOptionId||fuelEconomyKmL!=null)throw new HttpError(400,'invalid_profile');}
    return {nickname,commuteOut,commuteBack,motorcycleBrand,motorcycleModel,motorcycleAge: motorcycleAge as number|null|undefined,fuelOptionId,fuelEconomyKmL:fuelEconomyKmL as number|null|undefined};
}
