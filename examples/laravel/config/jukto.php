<?php

return [
    // 'ffi' uses the HarfBuzz library of the system, 'http' a server started
    // with `npx @jukto/server`, 'auto' the first of the two that works.
    'shaper' => env('JUKTO_SHAPER', 'auto'),
    'server' => env('JUKTO_SERVER'),
    'token' => env('JUKTO_TOKEN'),

    'fonts' => [
        'Bangla' => resource_path('fonts/NotoSansBengali-Regular.ttf'),
        // Many Bangla fonts have no Latin letters.
        'Latin' => resource_path('fonts/NotoSans-Regular.ttf'),
    ],
];
