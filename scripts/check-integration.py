"""Run the browser checks with a new, disposable offline backend. Never reuse workstation data."""

from contextlib import contextmanager
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import tempfile
import time
from urllib.error import URLError
from urllib.request import urlopen

WEB = Path(__file__).resolve().parents[1]
BACKEND = Path(os.environ.get("ROBOT_SKILLS_BACKEND", WEB.parent / "backend")).resolve()


def port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


@contextmanager
def service(command, cwd, env, probe):
    process = subprocess.Popen(command, cwd=cwd, env=env, stdout=subprocess.DEVNULL)
    try:
        for _ in range(120):
            if process.poll() is not None:
                raise RuntimeError(f"{command[0]} exited before startup")
            try:
                with urlopen(probe, timeout=1) as response:
                    if probe.endswith("/health"):
                        status = json.load(response)
                        assert status["mode"] == "offline" and status["version"] == "0.4.0"
                        if not status["worker_running"]:
                            time.sleep(0.25)
                            continue
                    break
            except URLError:
                time.sleep(0.25)
        else:
            raise TimeoutError(probe)
        yield
    finally:
        if process.poll() is None:
            process.terminate()
            process.wait(timeout=20)


def check(name):
    api_port, web_port = port(), port()
    while web_port == api_port:
        web_port = port()
    api = f"http://127.0.0.1:{api_port}"
    web = f"http://127.0.0.1:{web_port}"
    cli = BACKEND / ".venv/bin/robot-skills"
    vite = WEB / "node_modules/.bin/vite"
    backend = [cli, "serve", "--port", str(api_port)]
    frontend = [vite, "--mode", "api", "--host", "127.0.0.1", "--port", str(web_port), "--strictPort"]
    with tempfile.TemporaryDirectory(prefix="robot-skills-web-") as tmp:
        isolated = dict(
            HOME=tmp, TMPDIR=tmp, LANG="C.UTF-8", PATH=f"{cli.parent}:/usr/bin:/bin",
            ROBOT_SKILLS_R1_MODE="off", ROBOT_SKILLS_ORIGINS=web,
            ROBOT_SKILLS_DATA_DIR=tmp + "/data", CUDA_VISIBLE_DEVICES="", OPENBLAS_NUM_THREADS="1",
            PYTHONDONTWRITEBYTECODE="1", UIPC_PYTHON=tmp + "/no-solver",
        )
        # Optional C11 check. Keep the cloth solver missing and the physical device mode off.
        if name == "plans" and os.environ.get("CHECK_ISAAC") == "1":
            isolated.update(ISAACSIM_ROOT=os.environ.get("ISAACSIM_ROOT", str(Path.home() / "isaacsim")),
                            PAPER_ROOT=os.environ.get("PAPER_ROOT", str(Path.home() / "work/study/paper")))
            isolated.pop("CUDA_VISIBLE_DEVICES")
        env = dict(os.environ, WEB_URL=web, VITE_API_BASE=api + "/api/v1",
                   NUMPY_PYTHON=str(cli.parent / "python"), DEMO_TRAJECTORY=str(BACKEND / "contracts/examples/demo.r1traj"))
        with service(backend, BACKEND, isolated, api + "/health"), service(frontend, WEB, env, web):
            with urlopen(api + "/openapi.json", timeout=10) as response:
                schema = json.load(response)
            assert schema == json.loads((BACKEND / "contracts/openapi.json").read_text())
            assert schema["components"]["schemas"]["Event"] == json.loads(
                (BACKEND / "contracts/run-event.schema.json").read_text()
            )
            subprocess.run(["node", f"scripts/test-{name}.mjs"], cwd=WEB, env=env, check=True)


if __name__ == "__main__":
    for name in sys.argv[1:] or ["import-contracts", "library", "plans", "runs"]:
        check(name)
