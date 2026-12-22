<?php

namespace App\Http\Controllers;

use Barryvdh\DomPDF\Facade\Pdf;
use Illuminate\Http\Response;

class InvoiceController extends Controller
{
    public function show(string $number): Response
    {
        return Pdf::loadView('invoice', [
            'number' => $number,
            'customer' => 'ব্রহ্মপুত্র ট্রেডার্স, ময়মনসিংহ',
            'items' => [
                ['name' => 'বার্ষিক রক্ষণাবেক্ষণ চুক্তি', 'amount' => 24000],
                ['name' => 'সার্ভার স্থাপন ও কনফিগারেশন', 'amount' => 8500],
            ],
        ])->stream("invoice-$number.pdf");
    }
}
