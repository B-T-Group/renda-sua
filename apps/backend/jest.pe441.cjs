const fs=require('fs');
module.exports={
 displayName:'@rendasua/backend',
 preset:'../../jest.preset.js',
 rootDir:__dirname,
 testEnvironment:'node',
 transform:{'^.+\.[tj]s$':['@swc/jest',JSON.parse(fs.readFileSync(__dirname+'/.spec.swcrc','utf8'))]},
 transformIgnorePatterns:['node_modules/(?!(graphql-request)/)'],
 moduleFileExtensions:['ts','js','html','json'],
 setupFilesAfterEnv:['<rootDir>/test-setup.ts']
};
