export default {
  ...(process.env.MANTIS_STANDALONE === '1' && { output: 'standalone' }),
  experimental: { serverActions: { bodySizeLimit: '6mb' } },
  serverExternalPackages: ['pdfkit'],
  outputFileTracingIncludes: {'/tournaments/*/pdf': ['./assets/fonts/**/*', './node_modules/pdfkit/js/data/**/*']},
}
