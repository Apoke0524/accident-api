(function(root) {
    function coordinate(value, limit) {
        if(!['number','string'].includes(typeof value) || String(value).trim() === '') return null;
        const number = Number(value);
        return Number.isFinite(number) && Math.abs(number) <= limit ? number : null;
    }
    function inspect(records) {
        if(!Array.isArray(records) || !records.length) throw Error('歷史資料為空或格式錯誤');
        const quality = {records:records.length, invalidCoordinates:0, outsidePilot:0, unknownTypes:0,
            missingDates:0, missingEventIds:0, exactDuplicateRows:0};
        const signatures = new Set();
        for(const row of records) {
            if(!row || typeof row !== 'object') throw Error('歷史紀錄格式錯誤');
            const lat = coordinate(row.lat,90), lng = coordinate(row.lng,180);
            if(lat === null || lng === null) quality.invalidCoordinates++;
            else if(row.city==='TPE' ? lat<24.95||lat>25.25||lng<121.45||lng>121.68 : lat<22.45 || lat>23.5 || lng<120.15 || lng>121.05) quality.outsidePilot++;
            if(!['A1','A2'].includes(row.type)) quality.unknownTypes++;
            if(!row.occurredAt) quality.missingDates++;
            if(!row.eventId) quality.missingEventIds++;
            const signature = JSON.stringify([row.type,lat,lng,row.site||'',row.weather||'',row.occurredAt||null,row.eventId||null]);
            if(signatures.has(signature)) quality.exactDuplicateRows++; else signatures.add(signature);
        }
        return quality;
    }
    root.HistoryQuality = {inspect,coordinate};
    if(typeof module === 'object' && module.exports) module.exports = root.HistoryQuality;
})(typeof window === 'object' ? window : globalThis);
