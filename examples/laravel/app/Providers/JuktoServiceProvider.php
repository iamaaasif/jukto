<?php

namespace App\Providers;

use Illuminate\Support\Facades\Log;
use Illuminate\Support\ServiceProvider;
use Jukto\Dompdf\Jukto;

class JuktoServiceProvider extends ServiceProvider
{
    public function boot(): void
    {
        // Runs before laravel-dompdf creates a PDF, and only once per process.
        $this->app->beforeResolving('dompdf.wrapper', fn () => $this->configure());
    }

    private bool $configured = false;

    private function configure(): void
    {
        if ($this->configured) {
            return;
        }
        $this->configured = true;
        Jukto::configure([
            'shaper' => config('jukto.shaper'),
            'server' => config('jukto.server'),
            'token' => config('jukto.token'),
            'fonts' => config('jukto.fonts'),
            'onWarning' => fn (string $message) => Log::warning($message),
        ]);
    }
}
