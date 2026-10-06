const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function buildSnapshot(input, capturedAt) {
    if (!Array.isArray(input) || !input.length) throw new Error('Expected a nonempty accident array');
    const records = input.map(row => {
        const lat = Number(row.lat), lng = Number(row.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
            throw new Error('Invalid coordinate; export aborted without replacing the manifest');
        }
        return { type: String(row.type || 'A2'), lat, lng, site: String(row.site || ''), weather: String(row.weather || '') };
    });
    const body = JSON.stringify(records);
    const digest = crypto.createHash('sha256').update(body).digest('hex');
    const version = `${capturedAt.slice(0, 10).replaceAll('-', '')}-${digest.slice(0, 12)}`;
    return { body, manifest: { schemaVersion: 1, version, file: `kaohsiung-${version}.json`, sha256: digest,
        capturedAt, period: null, count: records.length,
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
