# Bangla PDFs in Laravel

For an application that uses
[barryvdh/laravel-dompdf](https://github.com/barryvdh/laravel-dompdf). The
files here have the same paths as in your project.

1. `composer require barryvdh/laravel-dompdf jukto/dompdf`
2. Copy `config/jukto.php` and `app/Providers/JuktoServiceProvider.php`, and
   add the provider to `bootstrap/providers.php`.
3. Put your fonts into `resources/fonts`.
4. In `config/dompdf.php` (`php artisan vendor:publish --provider="Barryvdh\DomPDF\ServiceProvider"`),
   set the backend:

   <!-- snippet: entry -->

   ```php
   'pdf_backend' => \Jukto\Dompdf\JuktoCanvas::class,
   ```

5. Use the names of the fonts in your views: `font-family: Bangla, Latin`.

## With or without FFI

PHP's FFI is the fastest way. It needs `ffi.enable=true` in `php.ini` and, in
Debian and Ubuntu, the packages `libharfbuzz0b` and `libharfbuzz-subset0`.

On hosts without FFI, run `npx @jukto/server` next to PHP and set
`JUKTO_SERVER=http://127.0.0.1:8787` in `.env`. With the default
`JUKTO_SHAPER=auto` nothing else changes.
