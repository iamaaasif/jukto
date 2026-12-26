# dompdf and Laravel

```sh
composer require jukto/dompdf
```

You need PHP 8.1 or later (64 bit), dompdf 3.1.1 or later, and one of two ways
to shape text:

- **FFI.** PHP calls the HarfBuzz library of your system. This is the fastest
  way.
- **A server.** For hosts without FFI: [`@jukto/server`](./server) runs next to
  PHP and answers over HTTP.

## Set up FFI

On Debian and Ubuntu:

```sh
apt install libharfbuzz0b libharfbuzz-subset0
```

PHP allows FFI on the command line, but not in web requests. Change that in
`php.ini`:

```ini
ffi.enable = true
```

With this setting, PHP code can call any library of the system. Do not use it
where people you do not trust can run PHP code; use the server there.

## A first document

```php
<?php

use Dompdf\Dompdf;
use Jukto\Dompdf\Jukto;
use Jukto\Dompdf\JuktoCanvas;

require 'vendor/autoload.php';

Jukto::configure(['fonts' => ['Bangla' => __DIR__ . '/NotoSansBengali-Regular.ttf']]);

$dompdf = new Dompdf(['pdfBackend' => JuktoCanvas::class]);
$dompdf->loadHtml('<p style="font-family: Bangla">ক্ষুদ্র উদ্যোক্তার চালান</p>', 'UTF-8');
$dompdf->render();
file_put_contents('invoice.pdf', $dompdf->output());
```

Fonts are ready to use; there is no need for `load_font.php` or `@font-face`.
If you do use `@font-face`, text that needs shaping is drawn by Jukto anyway.

## Settings

```php
<?php

use Jukto\Dompdf\Jukto;

require 'vendor/autoload.php';

Jukto::configure([
    // 'ffi', 'http', or 'auto' for the first that works.
    'shaper' => 'auto',
    'server' => 'http://127.0.0.1:8787',
    'token' => getenv('JUKTO_TOKEN') ?: null,
    'fonts' => [
        'Bangla' => [
            'normal' => __DIR__ . '/NotoSansBengali-Regular.ttf',
            'bold' => __DIR__ . '/NotoSerifBengali-Regular.ttf',
        ],
        'Latin' => __DIR__ . '/NotoSans-Regular.ttf',
    ],
    'language' => 'bn',
    'onWarning' => fn (string $message) => error_log($message),
]);
```

Call it once, before the first document. dompdf remembers fonts and the widths
of words until the process ends, so another file needs another family name. A
font given here replaces one of the same name that dompdf already knows.

Many Bangla fonts have no Latin letters. Name both families in your CSS:
`font-family: Bangla, Latin`.

## Laravel

Use [barryvdh/laravel-dompdf](https://github.com/barryvdh/laravel-dompdf) as
usual and set the backend in `config/dompdf.php`:

```php
<?php

return [
    'options' => [
        'pdf_backend' => \Jukto\Dompdf\JuktoCanvas::class,
    ],
];
```

Call `Jukto::configure()` in a service provider.
[examples/laravel](https://github.com/iamaaasif/jukto/tree/main/examples/laravel)
has the provider, a config file, a controller, a view and a test, for both FFI
and the server.
