(function(root) {
    let previous = null;
    let capability = null;
    async function mode(baseUrl) {
        if (!capability) capability = fetch(`${baseUrl}/api/capabilities`, {signal:AbortSignal.timeout(12000)})
            .then(async response=>{
                if (response.status === 404) return 'base64';
                if (!response.ok) throw new Error('暫時無法確認通報服務，請稍後重試。');
                return (await response.json()).photoUpload;
            }).catch(error=>{capability=null; throw error;});
        return capability;
    }
    root.ReportTransport = {
        reset() {previous=null;},
        async send(baseUrl, payload, prepared) {
            const upload = await mode(baseUrl);
            let body, headers;
            if (upload === 'multipart') {
                const data = {...payload, imageUrl:''};
                delete data.timestamp;
                const signature = JSON.stringify(data)+(prepared ? prepared.dataUrl : '');
                if (!previous || previous.signature !== signature) previous={signature,key:crypto.randomUUID()};
                body=new FormData();
                body.set('requestKey',previous.key);
                body.set('report',JSON.stringify(data));
                if (prepared) body.set('photo',prepared.blob,'photo.jpg');
            } else if (upload === 'base64') {
                body=JSON.stringify(payload); headers={'Content-Type':'application/json'};
            } else throw new Error('不支援的通報服務版本。');
            return fetch(`${baseUrl}/api/reports`,{method:'POST',body,headers,signal:AbortSignal.timeout(25000)});
        }
    };
})(window);
