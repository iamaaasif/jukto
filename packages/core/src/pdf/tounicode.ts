/** UTF-16BE as upper-case hexadecimal, the form PDF text strings use. */
export function utf16Hex(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) out += text.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0');
  return out;
}

export const cidHex = (cid: number): string => cid.toString(16).toUpperCase().padStart(4, '0');

/** A CMap allows at most this many mappings in one block (ISO 32000-1, 9.10.3). */
const BLOCK = 100;

/** Builds the ToUnicode CMap of a Type0 font (ISO 32000-1, 9.10.3). */
export function toUnicodeCMap(entries: readonly (readonly [cid: number, text: string])[]): string {
  let blocks = '';
  for (let i = 0; i < entries.length; i += BLOCK) {
    const block = entries.slice(i, i + BLOCK);
    const lines = block.map(([cid, text]) => `<${cidHex(cid)}> <${utf16Hex(text)}>`).join('\n');
    blocks += `${block.length} beginbfchar\n${lines}\nendbfchar\n`;
  }
  return `/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def
/CMapType 2 def
1 begincodespacerange
<0000> <FFFF>
endcodespacerange
${blocks}endcmap
CMapName currentdict /CMap defineresource pop
end
end
`;
}
