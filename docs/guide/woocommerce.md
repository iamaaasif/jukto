# WooCommerce invoices

This small plugin adds a Bangla PDF invoice to the email a customer gets when
an order is complete. Put it into `wp-content/plugins/bangla-invoice/`, with a
font next to it, and run `composer require jukto/dompdf` in that directory.

<!-- snippet: woocommerce -->

```php
<?php
/**
 * Plugin Name: Bangla invoice
 * Requires PHP: 8.1
 */

use Dompdf\Dompdf;
use Jukto\Dompdf\Jukto;
use Jukto\Dompdf\JuktoCanvas;

defined('ABSPATH') || exit;
require __DIR__ . '/vendor/autoload.php';

add_filter('woocommerce_email_attachments', function (array $files, $email, $order) {
    if ($email !== 'customer_completed_order' || ! $order instanceof WC_Order) {
        return $files;
    }
    // A name nobody can guess, and gone at the end of the request.
    $file = trailingslashit(get_temp_dir()) . 'invoice-' . wp_generate_password(24, false) . '.pdf';
    if (file_put_contents($file, bangla_invoice($order)) !== false) {
        $files[] = $file;
        register_shutdown_function(fn () => wp_delete_file($file));
    }
    return $files;
}, 10, 3);

function bangla_invoice(WC_Order $order): string
{
    Jukto::configure(['fonts' => [
        'Bangla' => __DIR__ . '/NotoSansBengali-Regular.ttf',
        'Latin' => __DIR__ . '/NotoSans-Regular.ttf',
    ]]);
    $digits = fn ($number) => strtr(
        number_format((float) $number, 2),
        array_combine(range(0, 9), mb_str_split('০১২৩৪৫৬৭৮৯')),
    );
    $rows = '';
    foreach ($order->get_items() as $item) {
        $rows .= sprintf(
            '<tr><td>%s × %s</td><td align="right">৳ %s</td></tr>',
            esc_html($item->get_name()),
            esc_html($item->get_quantity()),
            $digits($order->get_line_total($item, true)),
        );
    }
    $dompdf = new Dompdf(['pdfBackend' => JuktoCanvas::class]);
    $dompdf->loadHtml(sprintf(
        '<html lang="bn"><style>body { font-family: Bangla, Latin } table { width: 100%% } td { padding: 6pt 0 }</style>
        <h2>চালান #%s</h2><p>ক্রেতা: %s</p><table>%s<tr><td>সর্বমোট</td><td align="right">৳ %s</td></tr></table></html>',
        esc_html($order->get_order_number()),
        esc_html($order->get_formatted_billing_full_name()),
        $rows,
        $digits($order->get_total()),
    ), 'UTF-8');
    $dompdf->render();
    return $dompdf->output();
}
```

Names in orders come from customers, so everything goes through `esc_html()`.
Without it, a customer could put HTML into your invoice.

On shared hosting without FFI, add `'server'` and `'token'` to
`Jukto::configure()`; see [the server](./server).
