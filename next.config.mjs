export default {
  serverExternalPackages: ['pdfkit'],
  outputFileTracingIncludes: {'/tournaments/*/pdf': ['./assets/fonts/**/*', './node_modules/pdfkit/js/data/**/*']},
}
