#!/usr/bin/env python3
import contextlib
import copy
import importlib.util
import io
import json
import os
import signal
import subprocess
import tempfile
import unittest
from pathlib import Path

spec = importlib.util.spec_from_file_location(
    "apply_hasura_cors", Path(__file__).with_name("apply-hasura-cors.py")
)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)


class ApplyHasuraCorsTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        self.env = self.dir / ".env"
        self.original = b"SECRET_TEST=dummy\nHASURA_GRAPHQL_CORS_DOMAIN=https://dev.rendasua.com,http://localhost:4200\n"
        self.env.write_bytes(self.original)
        os.chmod(self.env, 0o640)
        nginx = self.dir / "nginx"
        nginx.write_text("server {\n    server_name hasura-dev.rendasua.com;\n}\n")
        self.ns = {"__name__": "remote_test"}
        exec(module.REMOTE, self.ns)
        self.containers = {
            "old": {
                "Id": "old",
                "Name": "/hasura",
                "Image": "sha256:image",
                "State": {"Running": True},
                "Mounts": [],
                "Config": {
                    "Env": self.original.decode().splitlines(),
                    "Cmd": ["serve"],
                    "Tty": False,
                },
                "HostConfig": {
                    "RestartPolicy": {"Name": "unless-stopped", "MaximumRetryCount": 0},
                    "PortBindings": {"8080/tcp": [{"HostIp": "127.0.0.1", "HostPort": "8080"}]},
                    "NetworkMode": "bridge",
                    "LogConfig": {"Type": "json-file", "Config": {}},
                },
                "NetworkSettings": {"Networks": {"bridge": {}}},
            }
        }
        self.fail_new = False
        self.mutations = []
        self.ns.update(
            ENV_FILE=str(self.env),
            BACKUPS=str(self.dir),
            NGINX_FILE=str(nginx),
            LOCK=str(self.dir / "lock"),
            run=self.run_docker,
            request=self.request,
        )
        self.handlers = {
            s: signal.getsignal(s)
            for s in (signal.SIGTERM, signal.SIGINT, signal.SIGHUP)
        }

    def tearDown(self):
        for s, handler in self.handlers.items():
            signal.signal(s, handler)
        self.tmp.cleanup()

    def find(self, name):
        for c in self.containers.values():
            if c["Id"] == name or c["Name"] == "/" + name:
                return c
        raise KeyError(name)

    def current(self):
        return self.find("hasura")

    def run_docker(self, *args, check=True):
        out = ""
        try:
            if args[1] == "inspect":
                out = json.dumps([self.find(args[2])])
            elif args[1:3] == ("container", "inspect"):
                self.find(args[3])
            elif args[1:3] == ("image", "inspect"):
                out = json.dumps([{"Config": {"Cmd": ["serve"], "Tty": None, "Env": []}}])
            else:
                self.mutations.append(args[1])
                action = args[1]
                if action == "stop":
                    self.find(args[-1])["State"]["Running"] = False
                elif action == "start":
                    self.find(args[-1])["State"]["Running"] = True
                elif action == "update":
                    policy = args[2].split("=", 1)[1]
                    self.find(args[-1])["HostConfig"]["RestartPolicy"]["Name"] = policy
                elif action == "rename":
                    self.find(args[2])["Name"] = "/" + args[3]
                elif action == "rm":
                    del self.containers[self.find(args[-1])["Id"]]
                elif action == "run":
                    c = copy.deepcopy(next(iter(self.containers.values())))
                    c.update(Id="new", Name="/hasura", State={"Running": True})
                    c["Image"] = args[-1]
                    c["Config"]["Env"] = self.env.read_text().splitlines()
                    c["HostConfig"]["RestartPolicy"]["Name"] = args[args.index("--restart") + 1]
                    self.containers["new"] = c
                else:
                    raise AssertionError(args)
            return subprocess.CompletedProcess(args, 0, out, "")
        except KeyError:
            if check:
                raise RuntimeError("mock docker command failed")
            return subprocess.CompletedProcess(args, 1, "", "")

    def request(self, method, path, headers=None):
        c = self.current()
        if not c["State"]["Running"]:
            raise RuntimeError("not running")
        if path == "/healthz":
            return 200, None
        env = dict(e.split("=", 1) for e in c["Config"]["Env"])
        origin = headers["Origin"]
        if c["Id"] == "new" and self.fail_new:
            return 500, None
        if origin in env[self.ns["KEY"]].split(","):
            return 204, origin
        return 500, None

    def apply(self, environment="dev", dry_run=False):
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            self.ns["main"](environment, dry_run)

    def test_preserves_origins_and_creates_private_backup(self):
        self.apply()
        self.assertEqual(
            self.env.read_bytes(),
            self.original.strip() + b",https://dev-app.rendasua.com\n",
        )
        backups = list(self.dir.glob(".env.backup-cors-*"))
        self.assertEqual(len(backups), 1)
        self.assertEqual(backups[0].read_bytes(), self.original)
        self.assertEqual(backups[0].stat().st_mode & 0o777, 0o600)
        self.assertEqual(self.env.stat().st_mode & 0o777, 0o640)
        self.assertEqual(list(self.containers), ["new"])
        self.assertEqual(self.current()["Image"], "sha256:image")
        self.assertEqual(self.current()["HostConfig"]["RestartPolicy"]["Name"], "unless-stopped")

        self.mutations.clear()
        self.apply()
        self.assertEqual(self.mutations, [])

    def test_dry_run_changes_nothing(self):
        self.apply(dry_run=True)
        self.assertEqual(self.env.read_bytes(), self.original)
        self.assertEqual(self.mutations, [])
        self.assertEqual(list(self.dir.glob(".env.backup-cors-*")), [])

    def test_failure_restores_original_container_and_env(self):
        self.fail_new = True
        with self.assertRaises(RuntimeError):
            self.apply()
        self.assertEqual(self.env.read_bytes(), self.original)
        self.assertEqual(list(self.containers), ["old"])
        self.assertEqual(self.current()["Name"], "/hasura")
        self.assertTrue(self.current()["State"]["Running"])
        self.assertEqual(self.current()["HostConfig"]["RestartPolicy"]["Name"], "unless-stopped")

    def test_wrong_environment_changes_nothing(self):
        with self.assertRaises(RuntimeError):
            self.apply("prod")
        self.assertEqual(self.env.read_bytes(), self.original)
        self.assertEqual(self.mutations, [])

    def test_production_adds_app_origin(self):
        Path(self.ns["NGINX_FILE"]).write_text("server_name hasura.rendasua.com;\n")
        self.apply("prod")
        self.assertTrue(
            self.env.read_bytes().endswith(
                b",https://www.rendasua.com,https://app.rendasua.com\n"
            )
        )


if __name__ == "__main__":
    unittest.main()
