# Invoice with plain PHP and dompdf

```sh
composer install
php invoice.php > invoice.pdf
```

Needs PHP's FFI extension and the packages `libharfbuzz0b` and
`libharfbuzz-subset0` (names in Debian and Ubuntu). Without them, start a
server with `npx @jukto/server` and run
`JUKTO_SERVER=http://127.0.0.1:8787 php invoice.php > invoice.pdf`.
