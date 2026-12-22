<?php

// The parts of WordPress and WooCommerce that the recipe in
// docs/guide/woocommerce.md calls, so that it can run in a test.

define('ABSPATH', __DIR__);
$filters = [];

function add_filter(string $name, callable $callback, int $priority = 10, int $arguments = 1): void
{
    $GLOBALS['filters'][$name] = [$callback, $arguments];
}

function esc_html(mixed $text): string
{
    return htmlspecialchars((string) $text, ENT_QUOTES);
}

function get_temp_dir(): string
{
    return sys_get_temp_dir();
}

function trailingslashit(string $path): string
{
    return rtrim($path, '/') . '/';
}

function wp_generate_password(int $length, bool $special = true): string
{
    return substr(bin2hex(random_bytes($length)), 0, $length);
}

function wp_delete_file(string $file): void
{
    unlink($file);
}

class WC_Order_Item_Product
{
    public function __construct(private string $name, private int $quantity, public float $total)
    {
    }

    public function get_name(): string
    {
        return $this->name;
    }

    public function get_quantity(): int
    {
        return $this->quantity;
    }
}

class WC_Order
{
    /** @return list<WC_Order_Item_Product> */
    public function get_items(): array
    {
        return [new WC_Order_Item_Product('জামদানি শাড়ি', 2, 8500), new WC_Order_Item_Product('মধু & <b>চা</b>', 1, 650.5)];
    }

    public function get_line_total(WC_Order_Item_Product $item, bool $tax): float
    {
        return $item->total;
    }

    public function get_order_number(): string
    {
        return '1042';
    }

    public function get_formatted_billing_full_name(): string
    {
        return 'মোঃ আব্দুল্লাহ <script>';
    }

    public function get_total(): string
    {
        return '9150.50';
    }
}

function try_the_plugin(): void
{
    [$callback, $arguments] = $GLOBALS['filters']['woocommerce_email_attachments'];
    assert($arguments === 3);
    if ($callback(['terms.pdf'], 'new_order', new WC_Order()) !== ['terms.pdf']) {
        throw new Exception('other emails must not change');
    }
    [$first, $file] = $callback(['terms.pdf'], 'customer_completed_order', new WC_Order());
    copy($file, 'invoice.pdf');
    $text = (string) shell_exec('pdftotext -layout invoice.pdf -');
    foreach (['চালান #1042', 'জামদানি শাড়ি × 2', '৳ ৯,১৫০.৫০', 'মধু & <b>চা</b>', 'মোঃ আব্দুল্লাহ <script>'] as $wanted) {
        if (! str_contains($text, $wanted)) {
            throw new Exception("\"$wanted\" is not in the invoice:\n$text");
        }
    }
}
