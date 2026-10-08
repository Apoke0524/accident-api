(function(root){
    async function prepare(file){
        if(!['image/jpeg','image/png','image/webp'].includes(file.type))throw Error('請選擇 JPG、PNG 或 WebP 照片。');
        if(!file.size||file.size>10*1024*1024)throw Error('頭貼照片請小於 10 MB。');
        const url=URL.createObjectURL(file);
        try{
            const image=new Image();
            await new Promise((resolve,reject)=>{
                const timer=setTimeout(()=>{image.src='';reject(Error('照片讀取逾時，請重新選擇。'));},15000);
                image.onload=()=>{clearTimeout(timer);resolve();};image.onerror=()=>{clearTimeout(timer);reject(Error('無法讀取這張照片，請換一張。'));};image.src=url;
            });
            if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>48e6)throw Error('照片尺寸太大，請選擇較小的照片。');
            const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;
            const context=canvas.getContext('2d');if(!context)throw Error('目前瀏覽器無法處理照片。');
            context.fillStyle='#ffffff';context.fillRect(0,0,256,256);
            const side=Math.min(image.naturalWidth,image.naturalHeight);
            context.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,256,256);
            for(const quality of [.85,.65]){
                const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
                if(blob&&blob.size<=96*1024)return blob;
            }
            throw Error('照片處理失敗，請換一張。');
        }finally{URL.revokeObjectURL(url);}
    }
    root.AvatarProcessing={prepare};
})(window);
