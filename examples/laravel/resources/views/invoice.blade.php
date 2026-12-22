@php
    $bangla = fn (int $n) => strtr(number_format($n), array_combine(range(0, 9), mb_str_split('০১২৩৪৫৬৭৮৯')));
@endphp
<html lang="bn">
<head>
    <meta charset="utf-8">
    <title>চালান {{ $number }}</title>
    <style>
        body { font-family: Bangla, Latin; font-size: 12pt; line-height: 1.5 }
        table { width: 100%; border-collapse: collapse }
        td, th { padding: 6pt; border-bottom: 1px solid #ccc; text-align: left; font-weight: normal }
        .amount { text-align: right }
    </style>
</head>
<body>
    <h2>চালান {{ $number }}</h2>
    <p>প্রাপক: {{ $customer }}</p>
    <table>
        <tr><th>বিবরণ</th><th class="amount">মূল্য</th></tr>
        @foreach ($items as $item)
            <tr><td>{{ $item['name'] }}</td><td class="amount">৳ {{ $bangla($item['amount']) }}</td></tr>
        @endforeach
        <tr><td>সর্বমোট</td><td class="amount">৳ {{ $bangla(array_sum(array_column($items, 'amount'))) }}</td></tr>
    </table>
</body>
</html>
