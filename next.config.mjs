export default {
  ...(process.env.MANTIS_STANDALONE === '1' && { output: 'standalone' }),
  serverExternalPackages: ['pdfkit'],
  outputFileTracingIncludes: {'/tournaments/*/pdf': ['./assets/fonts/**/*', './node_modules/pdfkit/js/data/**/*']},
}
