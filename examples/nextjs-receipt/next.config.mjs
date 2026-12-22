/** @type {import('next').NextConfig} */
export default {
  // Leaves Jukto out of the bundle, so that it finds its WebAssembly files.
  serverExternalPackages: ['@jukto/core'],
  // Fonts are read at run time; tell Next.js to deploy them.
  outputFileTracingIncludes: { '/receipt': ['./fonts/*'] },
};
