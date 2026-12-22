<?php
[$_, $dir, $out] = $argv;
require $dir . '/vendor/autoload.php';
$lines = json_decode(file_get_contents(__DIR__ . '/lines.json'), true);
$font = $dir . '/NotoSansBengali.ttf';
// dompdf
$html = '<html><head><style>@font-face{font-family:nb;src:url("file://' . $font . '");} body{font-family:nb;font-size:22pt;margin:0} p{margin:0 0 8pt 14pt}</style></head><body>' . implode('', array_map(fn($l) => "<p>$l</p>", $lines)) . '</body></html>';
$opt = new Dompdf\Options(); $opt->setChroot([$dir]); $opt->setIsRemoteEnabled(false);
$d = new Dompdf\Dompdf($opt); $d->setPaper([0, 0, 420, 200]); $d->loadHtml($html); $d->render();
file_put_contents("$out/dompdf.pdf", $d->output());
// mPDF with OTL
try { $m = new Mpdf\Mpdf(['format' => [148, 71], 'margin_left' => 7, 'margin_top' => 5, 'tempDir' => sys_get_temp_dir(),
  'fontDir' => [$dir], 'fontdata' => ['nb' => ['R' => 'NotoSansBengali.ttf', 'useOTL' => 0xFF]], 'default_font' => 'nb']);
$m->WriteHTML('<div style="font-size:22pt">' . implode('<br>', $lines) . '</div>'); $m->Output("$out/mpdf.pdf", 'F'); echo "mpdf ok\n"; }
catch (Throwable $e) { echo 'mPDF failed: ', $e->getMessage(), "\n"; }
// FFI shaping smoke test
$hb = FFI::cdef('
typedef struct hb_blob_t hb_blob_t; typedef struct hb_face_t hb_face_t; typedef struct hb_font_t hb_font_t; typedef struct hb_buffer_t hb_buffer_t;
typedef struct { uint32_t codepoint; uint32_t mask; uint32_t cluster; uint32_t var1; uint32_t var2; } hb_glyph_info_t;
typedef struct { int32_t x_advance; int32_t y_advance; int32_t x_offset; int32_t y_offset; uint32_t var; } hb_glyph_position_t;
hb_blob_t* hb_blob_create_from_file(const char*); hb_face_t* hb_face_create(hb_blob_t*, unsigned int); hb_font_t* hb_font_create(hb_face_t*);
hb_buffer_t* hb_buffer_create(void); void hb_buffer_add_utf8(hb_buffer_t*, const char*, int, unsigned int, int); void hb_buffer_guess_segment_properties(hb_buffer_t*);
void hb_shape(hb_font_t*, hb_buffer_t*, const void*, unsigned int); hb_glyph_info_t* hb_buffer_get_glyph_infos(hb_buffer_t*, unsigned int*);
const char* hb_version_string(void);', 'libharfbuzz.so.0');
$f = $hb->hb_font_create($hb->hb_face_create($hb->hb_blob_create_from_file($font), 0));
$b = $hb->hb_buffer_create(); $t = 'ক্ষুদ্র'; $hb->hb_buffer_add_utf8($b, $t, strlen($t), 0, -1); $hb->hb_buffer_guess_segment_properties($b);
$hb->hb_shape($f, $b, null, 0); $n = FFI::new('unsigned int'); $inf = $hb->hb_buffer_get_glyph_infos($b, FFI::addr($n));
$g = []; for ($i = 0; $i < $n->cdata; $i++) $g[] = $inf[$i]->codepoint . '@' . $inf[$i]->cluster;
echo 'FFI HarfBuzz ', $hb->hb_version_string(), ' shaped ক্ষুদ্র into ', $n->cdata, ' glyphs: ', implode(' ', $g), "\n";
