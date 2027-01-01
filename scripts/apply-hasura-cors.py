#!/usr/bin/env python3
"""Add the Rendasua app origins to an existing Hasura EC2 instance through SSM.

Cloud-init runs user data only on first boot, and Docker restart does not reload
an env file. This script recreates the same container image and preserves every
existing origin. It backs up the env file and restores the old container on failure.

Usage (from the repository root, with AWS credentials for account 235680477887):
  python3 scripts/apply-hasura-cors.py dev --dry-run
  python3 scripts/apply-hasura-cors.py dev
  python3 scripts/apply-hasura-cors.py prod --confirm-prod   # only with approval
"""
import argparse
import json
import subprocess
import sys
import tempfile
import time

ACCOUNT = "235680477887"
REGION = "ca-central-1"
STACKS = {
    "dev": ("HasuraEc2InfrastructureDev", "HasuraDevInstanceId"),
    "prod": ("HasuraEc2InfrastructureProd", "HasuraProdInstanceId"),
}

REMOTE = r'''import fcntl
import http.client
import json
import os
import signal
import sys
import tempfile
import time
import subprocess

ENV_FILE = "/opt/hasura/.env"
KEY = "HASURA_GRAPHQL_CORS_DOMAIN"
BACKUPS = "/opt/hasura"
NGINX_FILE = "/etc/nginx/sites-available/hasura"
LOCK = "/run/hasura-cors.lock"
TARGETS = {
    "dev": {
        "host": "hasura-dev.rendasua.com",
        "add": ["https://dev-app.rendasua.com"],
    },
    "prod": {
        "host": "hasura.rendasua.com",
        "add": ["https://www.rendasua.com", "https://app.rendasua.com"],
    },
}

def run(*args, check=True):
    p = subprocess.run(list(args), capture_output=True, text=True)
    if check and p.returncode:
        # Do not print docker output: it may contain sensitive configuration.
        raise RuntimeError("Command failed: " + " ".join(args[:2]))
    return p

def inspect(name):
    return json.loads(run("docker", "inspect", name).stdout)[0]

def parse_env(lines):
    result = {}
    for line in lines:
        text = line.decode("utf-8").rstrip("\r\n")
        if text and not text.startswith("#") and "=" in text:
            k, v = text.split("=", 1)
            result[k] = v
    return result

def write_atomic(data, st):
    directory = os.path.dirname(ENV_FILE)
    fd, tmp = tempfile.mkstemp(prefix=".env-cors-", dir=directory)
    try:
        with os.fdopen(fd, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
            os.fchown(f.fileno(), st.st_uid, st.st_gid)
            os.fchmod(f.fileno(), st.st_mode & 0o777)
        os.replace(tmp, ENV_FILE)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)

def request(method, path, headers=None):
    conn = http.client.HTTPConnection("127.0.0.1", 8080, timeout=3)
    try:
        conn.request(method, path, headers=headers or {})
        r = conn.getresponse()
        r.read()
        return r.status, r.getheader("Access-Control-Allow-Origin")
    finally:
        conn.close()

def wait_healthy():
    deadline = time.time() + 90
    while time.time() < deadline:
        try:
            if request("GET", "/healthz")[0] == 200:
                return
        except Exception:
            pass
        time.sleep(2)
    raise RuntimeError("Hasura did not become healthy")

def verify(origins):
    wait_healthy()
    for origin in origins:
        status, allowed = request("OPTIONS", "/v1/graphql", {
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        })
        if status >= 400 or allowed not in (origin, "*"):
            raise RuntimeError("CORS preflight failed for a configured origin")

def verify_host(expected):
    with open(NGINX_FILE) as f:
        hosts = []
        for line in f:
            parts = line.strip().split()
            if len(parts) == 2 and parts[0] == "server_name":
                hosts.append(parts[1].rstrip(";"))
    if hosts != [expected]:
        raise RuntimeError("Host does not match the requested Hasura environment")

def comparable(config, key):
    value = config.get(key)
    if value is None or value is False or value in ("", [], {}):
        return None
    return value

def container_exists(name):
    return run("docker", "container", "inspect", name, check=False).returncode == 0

def main(environment, dry_run=False):
    target = TARGETS[environment]
    verify_host(target["host"])
    lock = open(LOCK, "w")
    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)

    if os.path.islink(ENV_FILE):
        raise RuntimeError("Refusing to edit a symlink env file")
    st = os.stat(ENV_FILE)
    with open(ENV_FILE, "rb") as f:
        original = f.read()
    lines = original.splitlines(keepends=True)
    prefix = (KEY + "=").encode()
    matches = [i for i, line in enumerate(lines) if line.startswith(prefix)]
    if len(matches) != 1:
        raise RuntimeError("Expected exactly one CORS entry")
    index = matches[0]
    env = parse_env(lines)
    current = env[KEY]
    if not current or any(c in current for c in ["'", '"']):
        raise RuntimeError("Unexpected CORS entry format")
    origins = current.split(",")
    desired = list(origins)
    for origin in target["add"]:
        if origin not in desired:
            desired.append(origin)

    old = inspect("hasura")
    old_id = old["Id"]
    running_env = dict(e.split("=", 1) for e in old["Config"]["Env"] if "=" in e)
    if not old["State"]["Running"]:
        raise RuntimeError("Hasura container is not running")
    if any(running_env.get(k) != v for k, v in env.items()):
        raise RuntimeError("Env file and running container differ; refusing to change")

    host = old["HostConfig"]
    image = json.loads(run("docker", "image", "inspect", old["Image"]).stdout)[0]
    image_config = image["Config"]
    image_env = dict(e.split("=", 1) for e in image_config.get("Env") or [] if "=" in e)
    extra = [k for k, v in running_env.items() if k not in env and image_env.get(k) != v]
    policy = host["RestartPolicy"]
    restart = policy["Name"]
    if policy.get("MaximumRetryCount"):
        restart += ":" + str(policy["MaximumRetryCount"])

    # Recreate only the standard container produced by the Hasura CDK stack.
    expected_ports = {"8080/tcp": [{"HostIp": "127.0.0.1", "HostPort": "8080"}]}
    defaults = {
        "LogConfig", "NetworkMode", "PortBindings", "RestartPolicy", "ConsoleSize",
        "CgroupnsMode", "IpcMode", "ShmSize", "Runtime", "MaskedPaths", "ReadonlyPaths",
    }
    custom = [k for k, v in host.items() if k not in defaults and v not in (None, False, 0, "", [], {})]
    networks = list((old.get("NetworkSettings", {}).get("Networks") or {}).keys())
    if (
        extra or custom or old.get("Mounts")
        or host["PortBindings"] != expected_ports
        or host["NetworkMode"] != "bridge"
        or networks not in ([], ["bridge"])
        or host["LogConfig"] != {"Type": "json-file", "Config": {}}
        or host.get("Runtime") not in (None, "", "runc")
        or host.get("IpcMode") not in (None, "", "private", "shareable")
        or host.get("ShmSize") not in (None, 0, 67108864)
        or host.get("CgroupnsMode") not in (None, "", "private", "host")
        or any(comparable(old["Config"], k) != comparable(image_config, k) for k in ("Cmd", "Entrypoint", "User", "WorkingDir", "Labels", "Healthcheck", "Tty", "OpenStdin"))
    ):
        raise RuntimeError("Unexpected custom Hasura container settings; refusing to recreate")

    print("Current CORS: " + current, flush=True)
    if dry_run:
        print("Desired CORS: " + ",".join(desired), flush=True)
        print("Dry run: no changes made.", flush=True)
        return
    if desired == origins:
        verify(desired)
        print("All requested origins are already active; no restart needed.", flush=True)
        return

    tag = time.strftime("%Y%m%d%H%M%S", time.gmtime())
    suffix = tag + "-" + str(os.getpid())
    backup = os.path.join(BACKUPS, ".env.backup-cors-" + suffix)
    previous = "hasura-before-cors-" + suffix
    if container_exists(previous):
        raise RuntimeError("Backup container name already exists")

    fd = os.open(backup, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(original)
        f.flush()
        os.fsync(f.fileno())
    print("Backup: " + backup, flush=True)

    newline = b"\r\n" if lines[index].endswith(b"\r\n") else (b"\n" if lines[index].endswith(b"\n") else b"")
    lines[index] = prefix + ",".join(desired).encode() + newline
    updated = b"".join(lines)

    def interrupted(signum, frame):
        raise RuntimeError("Interrupted by signal " + str(signum))

    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(sig, interrupted)

    try:
        write_atomic(updated, st)
        run("docker", "stop", "-t", "20", old_id)
        run("docker", "update", "--restart=no", old_id)
        run("docker", "rename", old_id, previous)
        run(
            "docker", "run", "-d", "--pull", "never", "--name", "hasura",
            "--restart", restart or "no", "--env-file", ENV_FILE,
            "-p", "127.0.0.1:8080:8080", old["Image"],
        )
        verify(desired)
        new_env = dict(e.split("=", 1) for e in inspect("hasura")["Config"]["Env"] if "=" in e)
        expected = dict(running_env)
        expected[KEY] = ",".join(desired)
        if new_env != expected:
            raise RuntimeError("Unexpected environment difference in new container")
    except BaseException:
        for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
            signal.signal(sig, signal.SIG_IGN)
        print("Update failed; restoring previous configuration.", file=sys.stderr, flush=True)
        errors = []

        def attempt(fn, *args):
            try:
                fn(*args)
            except Exception as e:
                errors.append(type(e).__name__)

        attempt(write_atomic, original, st)
        try:
            old_now = inspect(old_id)
            if old_now["Name"].lstrip("/") != "hasura":
                run("docker", "rm", "-f", "hasura", check=False)
                run("docker", "rename", old_id, "hasura")
            run("docker", "update", "--restart=" + (restart or "no"), old_id)
            run("docker", "start", old_id)
            wait_healthy()
        except Exception as e:
            errors.append(type(e).__name__)
        if errors:
            print("Rollback needs attention; backup: " + backup, file=sys.stderr)
        else:
            print("Previous Hasura container restored and healthy.", file=sys.stderr)
        raise

    for sig in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP):
        signal.signal(sig, signal.SIG_IGN)
    removed = run("docker", "rm", old_id, check=False)
    if removed.returncode:
        print("Warning: could not remove stopped previous container " + previous, file=sys.stderr)
    print("Active CORS: " + ",".join(desired), flush=True)

'''

def aws(*args):
    p = subprocess.run(
        ["aws", "--region", REGION, *args, "--output", "json"],
        capture_output=True, text=True,
    )
    if p.returncode:
        raise SystemExit(p.stderr.strip() or "AWS command failed")
    return json.loads(p.stdout) if p.stdout.strip() else {}

def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("environment", choices=sorted(STACKS))
    parser.add_argument("--dry-run", action="store_true", help="Validate and print the change without applying it")
    parser.add_argument("--confirm-prod", action="store_true", help="Required to change production")
    args = parser.parse_args()
    if args.environment == "prod" and not args.dry_run and not args.confirm_prod:
        parser.error("production requires --confirm-prod after approval")

    if aws("sts", "get-caller-identity").get("Account") != ACCOUNT:
        raise SystemExit("Wrong AWS account")
    stack, output = STACKS[args.environment]
    outputs = aws("cloudformation", "describe-stacks", "--stack-name", stack)["Stacks"][0].get("Outputs", [])
    ids = [o["OutputValue"] for o in outputs if o["OutputKey"] == output]
    if len(ids) != 1:
        raise SystemExit("Could not find the Hasura instance in the stack outputs")
    instance = ids[0]
    tags = aws("ec2", "describe-instances", "--instance-ids", instance)["Reservations"][0]["Instances"][0].get("Tags", [])
    if not any(t["Key"] == "aws:cloudformation:stack-name" and t["Value"] == stack for t in tags):
        raise SystemExit("Instance does not belong to the expected Hasura stack")

    payload = (
        "import sys\n"
        + "sys.argv = ['apply-hasura-cors', " + repr(args.environment) + ", " + repr("dry-run" if args.dry_run else "apply") + "]\n"
    )
    command = "python3 - <<'HASURA_CORS_PY'\n" + REMOTE + "\n" + payload + "main(sys.argv[1], sys.argv[2] == 'dry-run')\nHASURA_CORS_PY\n"
    with tempfile.NamedTemporaryFile("w", suffix=".json") as f:
        json.dump({"commands": [command], "executionTimeout": ["600"]}, f)
        f.flush()
        sent = aws(
            "ssm", "send-command", "--instance-ids", instance,
            "--document-name", "AWS-RunShellScript",
            "--comment", "Update Hasura CORS for " + args.environment,
            "--parameters", "file://" + f.name,
        )
    cid = sent["Command"]["CommandId"]
    print("SSM command " + cid + " on " + instance + " (" + args.environment + ")", flush=True)
    deadline = time.time() + 660
    while time.time() < deadline:
        time.sleep(2)
        p = subprocess.run(
            ["aws", "--region", REGION, "ssm", "get-command-invocation",
             "--command-id", cid, "--instance-id", instance, "--output", "json"],
            capture_output=True, text=True,
        )
        if p.returncode:
            if "InvocationDoesNotExist" in p.stderr:
                continue
            raise SystemExit(p.stderr.strip())
        inv = json.loads(p.stdout)
        if inv["Status"] in ("Pending", "InProgress", "Delayed", "Cancelling"):
            continue
        sys.stdout.write(inv.get("StandardOutputContent", ""))
        sys.stderr.write(inv.get("StandardErrorContent", ""))
        print("SSM status: " + inv["Status"])
        return 0 if inv["Status"] == "Success" else 1
    raise SystemExit("Timed out waiting for SSM command " + cid)

if __name__ == "__main__":
    sys.exit(main())
