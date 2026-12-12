module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  cacheDirectory: '<rootDir>/.jest-cache',
  testMatch: ['**/test/**/*.spec.ts'],
  moduleNameMapper: {
    '^@fitness/common$': '<rootDir>/../../packages/common/src'
  }
};
