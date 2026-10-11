"""Compile an OFL static TrueType font and Unicode metrics for private reports.
Usage: python build-report-font.py SOURCE.ttf OUTPUT_DIR
Requires fonttools. Source: google/fonts/ofl/notosanstc; include OFL.txt.
"""
import hashlib, io, json, pathlib, struct, sys, zlib
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

source, output = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
output.mkdir(parents=True, exist_ok=True)
font = TTFont(source)
if 'fvar' in font:
    font = instantiateVariableFont(font, {'wght': 400}, inplace=True)
# Modified font uses a new name rather than a reserved Noto name.
for key, value in [(1, 'RideReportSans'), (2, 'Regular'), (3, 'RideReportSans-Regular'), (4, 'RideReportSans Regular'), (6, 'RideReportSans-Regular')]:
    font['name'].setName(value, key, 3, 1, 0x409)
    font['name'].setName(value, key, 1, 0, 0)
cmap, units = font.getBestCmap(), font['head'].unitsPerEm
glyphs, widths = bytearray(), bytearray()
for code in range(65536):
    glyph = cmap.get(code)
    glyphs.extend(struct.pack('>H', font.getGlyphID(glyph) if glyph else 0))
    widths.extend(struct.pack('>H', round(font['hmtx'][glyph][0] * 1000 / units) if glyph else 1000))
data = io.BytesIO(); font.save(data); raw = data.getvalue()
compressed = zlib.compress(raw, 9)
(output / 'font.bin').write_bytes(raw)
(output / 'metrics.bin').write_bytes(glyphs + widths)
head = font['head']; hhea = font['hhea']
meta = dict(name='RideReportSans-Regular', length=len(raw), sha256=hashlib.sha256(raw).hexdigest(),
            sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(),
            ascent=round(hhea.ascent*1000/units), descent=round(hhea.descent*1000/units),
            bbox=[round(x*1000/units) for x in [head.xMin, head.yMin, head.xMax, head.yMax]])
(output / 'metadata.json').write_text(json.dumps(meta, indent=2)+'\n', encoding='utf-8')
print(json.dumps({'compressedFontBytes':len(compressed),'metricsBytes':len(glyphs+widths)}))
