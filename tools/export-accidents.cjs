const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const {inspect,coordinate} = require('../JS/historyQuality.js');

function buildSnapshot(input, capturedAt) {
    if (!Array.isArray(input) || !input.length) throw new Error('Expected a nonempty accident array');
    if (!/^\d{4}-\d{2}-\d{2}T/.test(capturedAt) || !Number.isFinite(Date.parse(capturedAt))) throw new Error('Invalid capture time');
    const records = input.map(row => {
        if(row.occurredAt || row.eventId || row.recordKey) throw new Error('Dated/identified records require the source adapter; legacy export must not discard provenance');
        const lat = coordinate(row.lat,90), lng = coordinate(row.lng,180);
        if (lat === null || lng === null) {
            throw new Error('Invalid coordinate; export aborted without replacing the manifest');
        }
        if (!['A1','A2'].includes(row.type)) throw new Error('Unknown accident class; export aborted');
        return { type: row.type, lat, lng, site: String(row.site || ''), weather: String(row.weather || '') };
    });
    const body = JSON.stringify(records);
    const digest = crypto.createHash('sha256').update(body).digest('hex');
    const version = `${capturedAt.slice(0, 10).replaceAll('-', '')}-${digest.slice(0, 12)}`;
    return { body, manifest: { schemaVersion: 1, version, file: `kaohsiung-${version}.json`, sha256: digest,
        capturedAt, period: null, count: records.length, countUnit:'raw-records', officialEventId:false, quality:inspect(records),
        source: 'https://accident-api-6js1.onrender.com/api/accidents',
        note: '原始 API 不提供事故日期或事件 ID；紀錄數不是獨立事故數，也不是事故機率。' } };
}

if (require.main === module) {
    const [inputPath, capturedAt] = process.argv.slice(2);
    if (!inputPath || !capturedAt || !Number.isFinite(Date.parse(capturedAt))) throw new Error('Usage: node tools/export-accidents.cjs SNAPSHOT.json CAPTURED_AT_ISO');
    const snapshot = buildSnapshot(JSON.parse(fs.readFileSync(inputPath, 'utf8').replace(/^\uFEFF/, '')), capturedAt);
    const directory = path.join(__dirname, '../data');
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(path.join(directory, snapshot.manifest.file), snapshot.body);
    fs.writeFileSync(path.join(directory, 'manifest.json'), JSON.stringify(snapshot.manifest, null, 2) + '\n');
    console.log(JSON.stringify({ version: snapshot.manifest.version, count: snapshot.manifest.count, bytes: Buffer.byteLength(snapshot.body) }));
}
module.exports = { buildSnapshot };
