// Spike: HarfBuzz (harfbuzzjs) shaping -> pdf-lib low-level Type0/CIDFontType2 + ToUnicode + ActualText
import fs from 'node:fs';
import { createRequire } from 'node:module';
const deps = process.argv[2];
const require = createRequire(deps + '/package.json');
const hb = await import(deps + '/node_modules/harfbuzzjs/dist/index.mjs');
const { PDFDocument, PDFName, PDFHexString, PDFNumber } = require('pdf-lib');
const [fontPath, linesPath, outPdf] = process.argv.slice(3);
const fontBytes = new Uint8Array(fs.readFileSync(fontPath));
const lines = JSON.parse(fs.readFileSync(linesPath, 'utf8'));

// 1. shape
const face = new hb.Face(new hb.Blob(fontBytes)); const font = new hb.Font(face); const upem = face.upem;
const shaped = lines.map(text => {
  const buf = new hb.Buffer(); buf.addText(text); buf.guessSegmentProperties(); hb.shape(font, buf);
  const infos = buf.getGlyphInfos(), pos = buf.getGlyphPositions();
  return { text, glyphs: infos.map((g, i) => ({ gid: g.codepoint, cluster: g.cluster, ...pos[i] })) };
});
const gids = new Set([0]); shaped.forEach(l => l.glyphs.forEach(g => gids.add(g.gid)));

// 2. subset with retained glyph ids (raw exports of harfbuzz-subset.wasm)
const { instance } = await WebAssembly.instantiate(fs.readFileSync(deps + '/node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm'), {});
const ex = instance.exports; ex._initialize?.();
const mem = () => new Uint8Array(ex.memory.buffer);
const fptr = ex.malloc(fontBytes.length); mem().set(fontBytes, fptr);
const blob = ex.hb_blob_create(fptr, fontBytes.length, 2, 0, 0);
const sface = ex.hb_face_create(blob, 0);
const input = ex.hb_subset_input_create_or_fail();
const gset = ex.hb_subset_input_glyph_set(input); for (const g of gids) ex.hb_set_add(gset, g);
ex.hb_subset_input_set_flags(input, 0x2 /* RETAIN_GIDS */);
const out = ex.hb_subset_or_fail(sface, input);
const oblob = ex.hb_face_reference_blob(out);
const lenPtr = ex.malloc(4); const dptr = ex.hb_blob_get_data(oblob, lenPtr);
const olen = new Uint32Array(ex.memory.buffer, lenPtr, 1)[0];
const subset = mem().slice(dptr, dptr + olen);
console.log('font bytes', fontBytes.length, 'subset bytes', subset.length, 'glyphs', gids.size);

// 3. PDF objects
const pdf = await PDFDocument.create(); const ctx = pdf.context;
const page = pdf.addPage([420, 200]);
const scale = 1000 / upem;
// CID allocation: one CID per unique (gid, text) pair; first glyph of a cluster carries the cluster text, others ''
const cidOf = new Map(); const cidList = [{ gid: 0, text: '' }];
const u16 = (str) => [...str].map(ch => { const c = ch.codePointAt(0); if (c > 0xffff) { const v = c - 0x10000; return (0xd800 + (v >> 10)).toString(16).padStart(4,'0') + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4,'0'); } return c.toString(16).padStart(4,'0'); }).join('');
for (const l of shaped) {
  const bounds = [...new Set(l.glyphs.map(g => g.cluster))].sort((a, b) => a - b); const seen = new Set();
  for (const g of l.glyphs) {
    const i = bounds.indexOf(g.cluster); const end = bounds[i + 1] ?? l.text.length;
    const text = seen.has(g.cluster) ? '' : l.text.slice(g.cluster, end); seen.add(g.cluster);
    const key = g.gid + '|' + text; if (!cidOf.has(key)) { cidOf.set(key, cidList.length); cidList.push({ gid: g.gid, text }); }
    g.cid = cidOf.get(key);
  }
}
const widths = []; cidList.forEach((c, cid) => widths.push(cid, [Math.round(font.glyphHAdvance(c.gid) * scale)]));
const c2g = new Uint8Array(cidList.length * 2); cidList.forEach((c, i) => { c2g[2*i] = c.gid >> 8; c2g[2*i+1] = c.gid & 255; });
const entries = cidList.map((c, cid) => [cid, c.text]).filter(([cid, t]) => cid > 0 && t !== '');
const cmap = `/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${entries.length} beginbfchar\n${entries.map(([cid, t]) => `<${cid.toString(16).padStart(4,'0')}> <${u16(t)}>`).join('\n')}\nendbfchar\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`;
const head = face.referenceTable('head'); const dv = new DataView(head.buffer, head.byteOffset);
const bbox = [dv.getInt16(36), dv.getInt16(38), dv.getInt16(40), dv.getInt16(42)].map(v => Math.round(v * scale));
const fontFile = ctx.register(ctx.flateStream(subset, { Length1: subset.length }));
const desc = ctx.register(ctx.obj({ Type: 'FontDescriptor', FontName: 'JKTOAA+NotoSansBengali', Flags: 4, FontBBox: bbox, ItalicAngle: 0, Ascent: bbox[3], Descent: bbox[1], CapHeight: bbox[3], StemV: 80, FontFile2: fontFile }));
const cid = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'CIDFontType2', BaseFont: 'JKTOAA+NotoSansBengali', CIDSystemInfo: { Registry: PDFHexString.fromText('Adobe').constructor.of ? undefined : undefined }, FontDescriptor: desc, W: widths, CIDToGIDMap: ctx.register(ctx.flateStream(c2g)) }));
// CIDSystemInfo needs literal strings
const { PDFString } = require('pdf-lib');
ctx.lookup(cid).set(PDFName.of('CIDSystemInfo'), ctx.obj({ Registry: PDFString.of('Adobe'), Ordering: PDFString.of('Identity'), Supplement: 0 }));
const toUni = ctx.register(ctx.flateStream(cmap));
const type0 = ctx.register(ctx.obj({ Type: 'Font', Subtype: 'Type0', BaseFont: 'JKTOAA+NotoSansBengali', Encoding: 'Identity-H', DescendantFonts: [cid], ToUnicode: toUni }));
page.node.setFontDictionary(PDFName.of('F1'), type0);

// 4. content: one BT per line, TJ with adjustments, Ts for vertical mark offsets; ActualText kept for poppler/Acrobat
const size = 22, k = size / upem; let s = '';
const wOf = (cid) => Math.round(font.glyphHAdvance(cidList[cid].gid) * scale) * size / 1000;
lines.forEach((_, li) => {
  const l = shaped[li]; const x0 = 20, y0 = 200 - 40 - li * 40;
  const at = 'FEFF' + u16(l.text).toUpperCase();
  s += `/Span <</ActualText <${at}>>> BDC\nBT /F1 ${size} Tf 1 0 0 1 ${x0} ${y0} Tm\n`;
  let pen = 0, cur = 0, rise = 0, arr = [];
  const flush = () => { if (arr.length) { s += `[${arr.join(' ')}] TJ\n`; arr = []; } };
  for (const g of l.glyphs) {
    const tx = pen + g.xOffset * k, ty = g.yOffset * k;
    if (Math.abs(ty - rise) > 1e-6) { flush(); rise = ty; s += `${rise.toFixed(3)} Ts\n`; }
    const adj = (cur - tx) * 1000 / size; if (Math.abs(adj) > 0.01) arr.push(adj.toFixed(2));
    arr.push(`<${g.cid.toString(16).padStart(4,'0')}>`);
    cur = tx + wOf(g.cid); pen += g.xAdvance * k;
  }
  flush(); s += (rise ? '0 Ts\n' : '') + 'ET\nEMC\n';
});
page.node.addContentStream(ctx.register(ctx.flateStream(s)));
fs.writeFileSync(outPdf, await pdf.save());
console.log('wrote', outPdf);
