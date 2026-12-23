const path = require('path');

const pdfkitStandalone = path.join(
  path.dirname(require.resolve('pdfkit', { paths: [__dirname] })),
  'pdfkit.standalone.js',
);

module.exports = {
  moduleFileExtensions: ['js', 'json', 'ts'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: {
    '^.+\\.ts$': 'ts-jest',
  },
  moduleNameMapper: {
    '^pdfkit$': pdfkitStandalone,
  },
  collectCoverageFrom: ['src/**/*.(t|j)s'],
  coverageDirectory: './coverage',
  testEnvironment: 'node',
};
