(function(root){
    const prefix='accident-bike-v1:';
    function clean(value){
        if(!value||typeof value!=='object'||typeof value.motorcycleBrand!=='string'||typeof value.motorcycleModel!=='string'||value.motorcycleBrand.length>60||value.motorcycleModel.length>60)return null;
        const age=value.motorcycleAge;
        if(age!==null&&(typeof age!=='number'||!Number.isFinite(age)||age<0||age>100))return null;
        const result={motorcycleBrand:value.motorcycleBrand,motorcycleModel:value.motorcycleModel,motorcycleAge:age};
        if(typeof value.fuelOptionId==='string'&&value.fuelOptionId.length<=100)result.fuelOptionId=value.fuelOptionId;
        if(value.fuelEconomyKmL===null||typeof value.fuelEconomyKmL==='number'&&Number.isFinite(value.fuelEconomyKmL)&&value.fuelEconomyKmL>=5&&value.fuelEconomyKmL<=150)result.fuelEconomyKmL=value.fuelEconomyKmL;
        return result;
    }
    root.BikePreferences={
        read(id){try{return id?clean(JSON.parse(root.localStorage.getItem(prefix+id))):null;}catch{return null;}},
        write(id,value){try{const bike=clean({...value,motorcycleAge:value.motorcycleAge??null});if(id&&bike)root.localStorage.setItem(prefix+id,JSON.stringify(bike));}catch{}}
    };
})(window);
