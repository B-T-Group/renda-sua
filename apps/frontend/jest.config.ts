export default {
  displayName: '@rendasua/frontend',
  preset: '../../jest.preset.js',
  transform: {
    '^(?!.*\\.(js|jsx|ts|tsx|css|json)$)': '@nx/react/plugins/jest',
    '^.+\\.[tj]sx?$': ['babel-jest', { presets: ['@nx/react/babel'] }],
  },
  // graphql-request is ESM-only; transpile it for Jest.
  transformIgnorePatterns: ['/node_modules/(?!graphql-request/)'],
  moduleFileExtensions: ['ts', 'tsx', 'js', 'jsx'],
  setupFilesAfterEnv: ['<rootDir>/src/test-setup.ts'],
  testEnvironmentOptions: {
    url: 'https://localhost/',
  },
  coverageDirectory: 'test-output/jest/coverage',
};
