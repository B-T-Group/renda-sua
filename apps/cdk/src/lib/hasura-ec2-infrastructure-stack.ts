import * as cdk from 'aws-cdk-lib';
import * as ec2 from 'aws-cdk-lib/aws-ec2';
import * as elbv2 from 'aws-cdk-lib/aws-elasticloadbalancingv2';
import * as targets from 'aws-cdk-lib/aws-elasticloadbalancingv2-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as route53targets from 'aws-cdk-lib/aws-route53-targets';
import { Construct } from 'constructs';

// Runs on first boot for new instances. Existing instances receive the same
// setup through SSM because cloud-init does not rerun user data on restart.
export const HASURA_SWAP_SETUP: string[] = [
  '(',
  '  set -eu',
  '  exec 9>/run/hasura-swap.lock',
  '  flock 9',
  '  if [ -L /swapfile ]; then',
  '    echo "Refusing to use symlink /swapfile" >&2',
  '    exit 1',
  '  fi',
  '  if [ ! -e /swapfile ]; then',
  '    rm -f /swapfile.tmp',
  '    (umask 077; fallocate -l 2G /swapfile.tmp)',
  '    chmod 600 /swapfile.tmp',
  '    mkswap /swapfile.tmp',
  '    mv -f /swapfile.tmp /swapfile',
  '  fi',
  '  if [ "$(stat -c %s /swapfile)" != "2147483648" ]; then',
  '    echo "Unexpected /swapfile size; expected 2 GiB" >&2',
  '    exit 1',
  '  fi',
  '  chown root:root /swapfile',
  '  chmod 600 /swapfile',
  '  if ! swapon --noheadings --show=NAME | grep -x /swapfile >/dev/null; then',
  '    swapon /swapfile',
  '  fi',
  "  if ! awk '$1 == \"/swapfile\" { found=1 } END { exit !found }' /etc/fstab; then",
  '    if [ -s /etc/fstab ] && [ -n "$(tail -c 1 /etc/fstab)" ]; then',
  '      echo >> /etc/fstab',
  '    fi',
  "    echo '/swapfile none swap sw 0 0' >> /etc/fstab",
  '  fi',
  "  echo 'vm.swappiness=10' > /etc/sysctl.d/99-hasura-swap.conf",
  '  sysctl -p /etc/sysctl.d/99-hasura-swap.conf',
  '  systemctl daemon-reload',
  ') || echo "WARNING: Hasura swap setup failed" >&2',
];

export interface HasuraEc2EnvironmentStackProps extends cdk.StackProps {
  readonly environment: 'dev' | 'prod';
  readonly domainName: string;
  /** Comma-separated origins (with scheme) for HASURA_GRAPHQL_CORS_DOMAIN. */
  readonly graphqlCorsDomain: string;
  readonly hostedZoneDomain: string;
  readonly dbSecretArn: string;
  readonly adminSecretArn: string;
  readonly jwtSecretArn: string;
  readonly acmCertificateArn: string; // Required: AWS Certificate Manager certificate ARN for HTTPS
  readonly letsEncryptEmail?: string; // Optional: Email for Let's Encrypt (no longer used)
  readonly sshCidr?: string;
  readonly instanceType?: string;
  readonly hasuraImage?: string;
}

export class HasuraEc2EnvironmentStack extends cdk.Stack {
  constructor(
    scope: Construct,
    id: string,
    props: HasuraEc2EnvironmentStackProps
  ) {
    super(scope, id, props);

    const namePrefix = `Hasura${props.environment === 'prod' ? 'Prod' : 'Dev'}`;
    const vpc = new ec2.Vpc(this, 'HasuraVpc', {
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        {
          name: 'public',
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
      ],
    });
    const zone = route53.HostedZone.fromLookup(this, 'HostedZone', {
      domainName: props.hostedZoneDomain,
    });

    // Create ALB security group (public-facing)
    const albSecurityGroup = new ec2.SecurityGroup(this, `${namePrefix}AlbSg`, {
      vpc,
      description: `Security group for ${namePrefix} ALB`,
      allowAllOutbound: true,
    });
    albSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), 'HTTP');
    albSecurityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(443), 'HTTPS');

    // Create EC2 security group (private backend)
    const ec2SecurityGroup = new ec2.SecurityGroup(this, `${namePrefix}Ec2Sg`, {
      vpc,
      description: `Security group for ${namePrefix} EC2 backend`,
      allowAllOutbound: true,
    });
    // Allow inbound from ALB on port 80 only
    ec2SecurityGroup.addIngressRule(
      ec2.Peer.securityGroupId(albSecurityGroup.securityGroupId),
      ec2.Port.tcp(80),
      'HTTP from ALB'
    );
    // Allow SSH if specified
    if (props.sshCidr) {
      ec2SecurityGroup.addIngressRule(
        ec2.Peer.ipv4(props.sshCidr),
        ec2.Port.tcp(22),
        'Restricted SSH'
      );
    }

    const role = this.createEc2Role(namePrefix, props);

    // Logical ID change forces new EC2 so user data re-runs (fixes not applied on in-place updates).
    const instance = new ec2.Instance(this, `${namePrefix}HasuraEC2Instance`, {
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      instanceType: new ec2.InstanceType(props.instanceType ?? 't4g.medium'),
      // Preserve existing instances, disks and private IPs; both changes restart in place.
      userDataCausesReplacement: false,
      machineImage: this.ubuntuArm64Image(),
      role,
      securityGroup: ec2SecurityGroup,
      blockDevices: [
        {
          deviceName: '/dev/sda1',
          // Double prior 12 GiB root — container logs previously filled the disk.
          volume: ec2.BlockDeviceVolume.ebs(24, {
            volumeType: ec2.EbsDeviceVolumeType.GP3,
            encrypted: true,
          }),
        },
      ],
    });

    instance.addUserData(
      ...this.renderUserData(props, props.hasuraImage ?? 'hasura/graphql-engine:v2.48.3')
    );

    // Create Application Load Balancer
    const alb = new elbv2.ApplicationLoadBalancer(this, `${namePrefix}Alb`, {
      vpc,
      internetFacing: true,
      securityGroup: albSecurityGroup,
    });

    // Create target group pointing to EC2 instance on port 80
    const targetGroup = new elbv2.ApplicationTargetGroup(this, `${namePrefix}Tg`, {
      vpc,
      port: 80,
      protocol: elbv2.ApplicationProtocol.HTTP,
      targets: [new targets.InstanceTarget(instance, 80)],
      healthCheck: {
        path: '/',
        healthyHttpCodes: '200,301,302',
        interval: cdk.Duration.seconds(30),
        timeout: cdk.Duration.seconds(5),
        healthyThresholdCount: 2,
        unhealthyThresholdCount: 3,
      },
    });

    // HTTP listener: redirect to HTTPS
    alb.addListener('HttpListener', {
      port: 80,
      protocol: elbv2.ApplicationProtocol.HTTP,
      defaultAction: elbv2.ListenerAction.redirect({
        protocol: 'HTTPS',
        port: '443',
        permanent: true,
      }),
    });

    // HTTPS listener: forward to target group with ACM certificate
    alb.addListener('HttpsListener', {
      port: 443,
      protocol: elbv2.ApplicationProtocol.HTTPS,
      certificates: [elbv2.ListenerCertificate.fromArn(props.acmCertificateArn)],
      defaultAction: elbv2.ListenerAction.forward([targetGroup]),
    });

    // Update Route53 to point to ALB instead of Elastic IP
    new route53.ARecord(this, `${namePrefix}DnsRecord`, {
      zone,
      recordName: this.recordNameForZone(props.domainName, zone.zoneName),
      target: route53.RecordTarget.fromAlias(new route53targets.LoadBalancerTarget(alb)),
      ttl: cdk.Duration.minutes(5),
    });

    new cdk.CfnOutput(this, `${namePrefix}PublicDomain`, {
      value: `https://${props.domainName}`,
      description: `Hasura ${props.environment} public URL`,
    });
    new cdk.CfnOutput(this, `${namePrefix}AlbDns`, {
      value: alb.loadBalancerDnsName,
      description: `Hasura ${props.environment} ALB DNS name`,
    });
    new cdk.CfnOutput(this, `${namePrefix}InstanceId`, {
      value: instance.instanceId,
      description: `Hasura ${props.environment} EC2 instance ID`,
    });
  }

  private createEc2Role(
    namePrefix: string,
    props: HasuraEc2EnvironmentStackProps
  ): iam.Role {
    const role = new iam.Role(this, `${namePrefix}Role`, {
      assumedBy: new iam.ServicePrincipal('ec2.amazonaws.com'),
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName(
          'AmazonSSMManagedInstanceCore'
        ),
      ],
    });

    role.addToPolicy(
      new iam.PolicyStatement({
        actions: ['secretsmanager:GetSecretValue', 'secretsmanager:DescribeSecret'],
        resources: [
          props.dbSecretArn,
          props.adminSecretArn,
          props.jwtSecretArn,
        ],
      })
    );
    return role;
  }

  private renderUserData(
    props: HasuraEc2EnvironmentStackProps,
    hasuraImage: string
  ): string[] {
    const isProd = props.environment === 'prod';
    const secretRegion = props.dbSecretArn.split(':')[3];
    
    return [
      '#!/bin/bash',
      'set -uo pipefail',
      ...HASURA_SWAP_SETUP,
      'apt-get update -y',
      'apt-get install -y docker.io nginx curl unzip',
      'if ! command -v aws >/dev/null 2>&1; then curl "https://awscli.amazonaws.com/awscli-exe-linux-aarch64.zip" -o "/tmp/awscliv2.zip"; unzip -q /tmp/awscliv2.zip -d /tmp; /tmp/aws/install --update; fi',
      'systemctl enable docker',
      'systemctl start docker',
      'mkdir -p /opt/hasura',
      `DB_URL="$(aws secretsmanager get-secret-value --secret-id '${props.dbSecretArn}' --query SecretString --output text --region '${secretRegion}')"`,
      `ADMIN_SECRET="$(aws secretsmanager get-secret-value --secret-id '${props.adminSecretArn}' --query SecretString --output text --region '${secretRegion}')"`,
      `JWT_SECRET="$(aws secretsmanager get-secret-value --secret-id '${props.jwtSecretArn}' --query SecretString --output text --region '${secretRegion}')"`,
      `JWT_ONE_LINE="$(printf '%s' "$JWT_SECRET" | python3 -c 'import json,sys; print(json.dumps(json.loads(sys.stdin.read())))')"`,
      'cat > /opt/hasura/.env <<EOF',
      'PG_DATABASE_URL=${DB_URL}',
      'HASURA_GRAPHQL_DATABASE_URL=${DB_URL}',
      'HASURA_GRAPHQL_METADATA_DATABASE_URL=${DB_URL}',
      'HASURA_GRAPHQL_ADMIN_SECRET=${ADMIN_SECRET}',
      'HASURA_GRAPHQL_UNAUTHORIZED_ROLE=anonymous',
      'HASURA_GRAPHQL_JWT_SECRET=${JWT_ONE_LINE}',
      'HASURA_GRAPHQL_ENABLE_CONSOLE=true',
      `HASURA_GRAPHQL_ENABLE_TELEMETRY=${isProd ? 'false' : 'true'}`,
      'HASURA_GRAPHQL_ENABLE_INTROSPECTION=true',
      'HASURA_GRAPHQL_ENABLE_SUBSCRIPTIONS=true',
      'HASURA_GRAPHQL_ENABLED_LOG_TYPES=startup,http-log,websocket-log,query-log',
      `HASURA_GRAPHQL_CORS_DOMAIN=${props.graphqlCorsDomain}`,
      'EOF',
      `docker pull ${hasuraImage}`,
      'docker rm -f hasura || true',
      'docker run -d --name hasura --restart unless-stopped --env-file /opt/hasura/.env -p 127.0.0.1:8080:8080 ' +
        hasuraImage,
      'cat > /etc/nginx/conf.d/hasura-ws-upgrade.conf <<\'ENDHASURAMAP\'',
      'map $http_upgrade $connection_upgrade {',
      '    default upgrade;',
      "    ''      close;",
      '}',
      'ENDHASURAMAP',
      'cat > /etc/nginx/sites-available/hasura <<EOF',
      'server {',
      '  listen 80;',
      `  server_name ${props.domainName};`,
      // Metadata apply (replace_metadata) posts ~150KB+ JSON; default nginx
      // buffering/body limits behind the ALB return 500 for larger POSTs.
      '  client_max_body_size 32m;',
      '  client_body_buffer_size 1m;',
      '  location / {',
      '    proxy_pass http://127.0.0.1:8080;',
      '    proxy_http_version 1.1;',
      '    proxy_set_header Host \\$host;',
      '    proxy_set_header X-Real-IP \\$remote_addr;',
      '    proxy_set_header X-Forwarded-For \\$proxy_add_x_forwarded_for;',
      '    proxy_set_header X-Forwarded-Proto \\$scheme;',
      '    proxy_set_header Upgrade \\$http_upgrade;',
      '    proxy_set_header Connection \\$connection_upgrade;',
      '    proxy_read_timeout 86400;',
      '    proxy_request_buffering off;',
      '  }',
      '}',
      'EOF',
      'ln -sf /etc/nginx/sites-available/hasura /etc/nginx/sites-enabled/hasura',
      'rm -f /etc/nginx/sites-enabled/default',
      'nginx -t',
      'systemctl restart nginx',
    ].filter(line => line !== ''); // Remove empty lines
  }

  private ubuntuArm64Image(): ec2.IMachineImage {
    return ec2.MachineImage.fromSsmParameter(
      '/aws/service/canonical/ubuntu/server/24.04/stable/current/arm64/hvm/ebs-gp3/ami-id',
      {
        os: ec2.OperatingSystemType.LINUX,
      }
    );
  }

  private recordNameForZone(fullDomain: string, zoneName: string): string {
    const normalizedDomain = fullDomain.replace(/\.$/, '');
    const normalizedZone = zoneName.replace(/\.$/, '');
    if (normalizedDomain === normalizedZone) {
      return '';
    }
    const suffix = `.${normalizedZone}`;
    if (normalizedDomain.endsWith(suffix)) {
      return normalizedDomain.slice(0, -suffix.length);
    }
    return normalizedDomain;
  }
}
