(function (root) {
    const defaults = { historySource: 'static', historyManifest: '/data/manifest.json' };
    root.APP_CONFIG = { ...defaults, ...root.APP_CONFIG };
    root.historyCityForPoint = function(point) {
        return point&&point.lat>=24.95&&point.lat<=25.25&&point.lng>=121.45&&point.lng<=121.68?'TPE':'KHH';
    };
    root.loadHistoricalRecords = async function (city='KHH') {
        if (root.APP_CONFIG.historySource === 'api' && city === 'KHH') {
            const response = await fetch(`${API_BASE_URL}/api/accidents`, { signal: AbortSignal.timeout(35000) });
            if (!response.ok) throw new Error(`事故資料讀取失敗 (${response.status})`);
            const records=await response.json();
            return { records, metadata: { city:'KHH',version: 'legacy-api', period: null,quality:root.HistoryQuality.inspect(records) } };
        }
        const manifestResponse = await fetch(root.APP_CONFIG.historyManifest, { cache: 'no-cache', signal: AbortSignal.timeout(10000) });
        if (!manifestResponse.ok) throw new Error('歷史資料版本讀取失敗，請重新整理。');
        const manifest = await manifestResponse.json();
        const metadata=city==='TPE'?manifest.additionalDatasets?.find(d=>d.city==='TPE'):{...manifest,city:'KHH'};
        if (!metadata||metadata.schemaVersion !== 1 || !(city==='TPE'?/^taipei-[0-9]{8}-[a-f0-9]{12}\.json$/:/^kaohsiung-[0-9]{8}-[a-f0-9]{12}\.json$/).test(metadata.file)) throw new Error('歷史資料版本不支援。');
        const url = new URL(metadata.file, new URL(root.APP_CONFIG.historyManifest, location.href));
        const response = await fetch(url, { signal: AbortSignal.timeout(city==='TPE'?45000:10000) });
        if (!response.ok) throw new Error('歷史資料檔案讀取失敗，請重新整理。');
        const body = await response.text();
        const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
        const hash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
        const value = JSON.parse(body),records=metadata.encoding==='tdx-columns-v1'?root.HistoryCodec.decode(value):value;
        if (hash !== metadata.sha256 || !Array.isArray(records) || records.length !== metadata.count) throw new Error('歷史資料版本不一致，請重新整理。');
        const quality = root.HistoryQuality.inspect(records);
        if (quality.invalidCoordinates || quality.unknownTypes) throw new Error('歷史資料座標或事故分類未通過品質檢查。');
        if (metadata.quality && Object.keys(quality).some(key=>quality[key]!==metadata.quality[key])) throw new Error('歷史資料品質摘要不一致。');
        metadata.quality = quality;
        return { records, metadata };
    };
    root.loadAllHistoricalRecords = async function () {
        const sources = await Promise.all(['KHH','TPE'].map(city=>root.loadHistoricalRecords(city)));
        return {records:sources.flatMap(source=>source.records),metadata:{datasets:sources.map(source=>source.metadata),excludedCoordinates:sources.reduce((count,source)=>count+(source.metadata.excludedCoordinates||0),0)}};
    };
})(window);
