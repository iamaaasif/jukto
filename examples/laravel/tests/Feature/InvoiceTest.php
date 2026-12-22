<?php

namespace Tests\Feature;

use Illuminate\Support\Facades\Log;
use Tests\TestCase;

class InvoiceTest extends TestCase
{
    public function test_the_invoice_is_drawn_by_jukto(): void
    {
        // Jukto warns when a character is in none of the fonts.
        $log = Log::spy();
        $response = $this->get('/invoices/INV-7');
        $log->shouldNotHaveReceived('warning');
        $response->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $pdf = $response->getContent();
        // A font tagged with six letters is a subset; the name is the one inside the file.
        $this->assertMatchesRegularExpression('~/BaseFont /[A-Z]{6}\+NotoSansBengali-Regular~', $pdf);
        if ($path = getenv('JUKTO_KEEP_PDF')) {
            file_put_contents($path, $pdf);
        }
    }
}
