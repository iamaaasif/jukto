<?php

// php invoice.php > invoice.pdf

declare(strict_types=1);

use Dompdf\Dompdf;
use Dompdf\Options;
use Jukto\Dompdf\Jukto;
use Jukto\Dompdf\JuktoCanvas;

require __DIR__ . '/vendor/autoload.php';

Jukto::configure([
    'fonts' => ['Bangla' => __DIR__ . '/fonts/NotoSansBengali-Regular.ttf'],
    // Used when PHP's FFI is not available: npx @jukto/server
    'server' => getenv('JUKTO_SERVER') ?: null,
    'token' => getenv('JUKTO_TOKEN') ?: null,
]);

$items = [
    ['name' => 'সুন্দরবনের খাঁটি মধু (৫০০ গ্রাম)', 'quantity' => 3, 'price' => 650],
    ['name' => 'রাজশাহীর সিল্ক পাঞ্জাবি', 'quantity' => 1, 'price' => 3200],
    ['name' => 'শ্রীমঙ্গলের চা, স্বচ্ছ মোড়ক', 'quantity' => 5, 'price' => 240],
];
$bangla = static fn (int $n): string => strtr(number_format($n), array_combine(range(0, 9), mb_str_split('০১২৩৪৫৬৭৮৯')));

$rows = '';
$total = 0;
foreach ($items as ['name' => $name, 'quantity' => $quantity, 'price' => $price]) {
    $total += $quantity * $price;
    $rows .= sprintf(
        '<tr><td>%s</td><td class="n">%s</td><td class="n">৳ %s</td></tr>',
        htmlspecialchars($name),
        $bangla($quantity),
        $bangla($quantity * $price),
    );
}

$dompdf = new Dompdf(new Options(['pdfBackend' => JuktoCanvas::class]));
$dompdf->loadHtml(<<<HTML
    <html lang="bn">
    <head>
      <meta charset="utf-8">
      <title>চালান</title>
      <style>
        body { font-family: Bangla; font-size: 12pt; line-height: 1.5 }
        h1 { color: #006a4e; font-size: 24pt; font-weight: normal; margin: 0 }
        table { width: 100%; border-collapse: collapse; margin-top: 20pt }
        th { background: #006a4e; color: white; font-weight: normal; text-align: left }
        th, td { padding: 6pt; border-bottom: 1px solid #ddd }
        .n { text-align: right }
      </style>
    </head>
    <body>
      <h1>চালান</h1>
      <p>ক্রেতা: মোঃ আব্দুল্লাহ, কুষ্টিয়া</p>
      <table>
        <tr><th>বিবরণ</th><th class="n">পরিমাণ</th><th class="n">মূল্য</th></tr>
        $rows
        <tr><td></td><td class="n">সর্বমোট</td><td class="n">৳ {$bangla($total)}</td></tr>
      </table>
    </body>
    </html>
    HTML, 'UTF-8');
$dompdf->setPaper('A4');
$dompdf->render();
echo $dompdf->output();
