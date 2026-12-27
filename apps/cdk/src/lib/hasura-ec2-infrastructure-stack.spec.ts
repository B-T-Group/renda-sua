import * as fs from 'fs';
import * as path from 'path';
import { execFileSync } from 'child_process';
import * as cdk from 'aws-cdk-lib';
import { Template } from 'aws-cdk-lib/assertions';
import {
  HASURA_SWAP_SETUP,
  HasuraEc2EnvironmentStack,
} from './hasura-ec2-infrastructure-stack';

const context = JSON.parse(
  fs.readFileSync(path.join(__dirname, '../../cdk.context.json'), 'utf8')
);

describe.each(['dev', 'prod'] as const)('Hasura EC2 %s', (environment) => {
  function synth(instanceType?: string): Template {
    const app = new cdk.App({ context });
    const stack = new HasuraEc2EnvironmentStack(app, 'HasuraTest', {
      env: { account: '235680477887', region: 'ca-central-1' },
      environment,
      domainName: 'hasura.rendasua.com',
      graphqlCorsDomain: 'https://rendasua.com',
      hostedZoneDomain: 'rendasua.com',
      dbSecretArn: 'arn:aws:secretsmanager:ca-central-1:235680477887:secret:db',
      adminSecretArn:
        'arn:aws:secretsmanager:ca-central-1:235680477887:secret:admin',
      jwtSecretArn:
        'arn:aws:secretsmanager:ca-central-1:235680477887:secret:jwt',
      acmCertificateArn:
        'arn:aws:acm:ca-central-1:235680477887:certificate/00000000-0000-0000-0000-000000000000',
      instanceType,
    });
    return Template.fromStack(stack);
  }

  function instance(template: Template) {
    const entries = Object.entries(
      template.findResources('AWS::EC2::Instance')
    );
    expect(entries).toHaveLength(1);
    return entries[0];
  }

  it('uses t4g.medium and preserves the existing instance logical ID', () => {
    const [id, resource] = instance(synth());
    const expected =
      environment === 'dev'
        ? 'HasuraDevHasuraEC2Instance'
        : 'HasuraProdHasuraEC2Instance';
    expect(id).toMatch(new RegExp('^' + expected + '[A-F0-9]{8}$'));
    expect(resource.Properties.InstanceType).toBe('t4g.medium');
    expect(resource.Properties.BlockDeviceMappings[0].Ebs.VolumeSize).toBe(24);
  });

  it('allows an explicit instance type override', () => {
    const [, resource] = instance(synth('t4g.large'));
    expect(resource.Properties.InstanceType).toBe('t4g.large');
  });

  it('configures persistent swap before starting Hasura', () => {
    const [, resource] = instance(synth());
    const encoded = resource.Properties.UserData['Fn::Base64'];
    const userData =
      typeof encoded === 'string'
        ? encoded
        : (encoded['Fn::Join'][1] as unknown[])
            .filter((part) => typeof part === 'string')
            .join('');
    const swap = HASURA_SWAP_SETUP.join('\n');
    expect(userData).toContain(swap);
    expect(userData.indexOf(swap)).toBeLessThan(
      userData.indexOf('docker run -d --name hasura')
    );
    expect(userData).toContain('fallocate -l 2G /swapfile.tmp');
    expect(userData).toContain('/swapfile none swap sw 0 0');
    expect(userData).toContain('vm.swappiness=10');
    expect(userData).not.toContain('swapoff');
    expect(() =>
      execFileSync('bash', ['-n'], {
        input: ['#!/bin/bash', 'set -uo pipefail', swap].join('\n'),
      })
    ).not.toThrow();
  });
});
