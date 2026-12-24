"""Direct wxauto login-state probe; never reads chats or sends messages."""
import contextlib
import importlib.metadata
import io
import json
from pathlib import Path
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]


def inspect_window_structure():
    """Only class/type metadata; no message text or contact/account names."""
    import psutil
    import win32gui
    import win32process
    from wxauto4 import uia
    from wxauto4.ui import WeChatMainWnd
    pids = {p.pid for p in psutil.process_iter(["name"])
            if (p.info["name"] or "").lower() == "weixin.exe"}
    handles = []

    def collect(hwnd, _):
        _, pid = win32process.GetWindowThreadProcessId(hwnd)
        if pid in pids and win32gui.IsWindowVisible(hwnd) and win32gui.GetClassName(hwnd) == WeChatMainWnd._win_cls_name:
            handles.append(hwnd)

    win32gui.EnumWindows(collect, None)
    result = []
    for hwnd in handles:
        entry = {"hwnd": hwnd, "expected_uia_class": WeChatMainWnd._ui_cls_name}
        try:
            control = uia.ControlFromHandle(hwnd)
            children = control.GetChildren()
            entry.update(actual_uia_class=control.ClassName, child_count=len(children),
                         children=[{"type": c.ControlTypeName, "class": c.ClassName}
                                   for c in children[:12]])
            with contextlib.redirect_stdout(io.StringIO()):
                main = WeChatMainWnd(hwnd=hwnd, resize=False)
                entry["explicit_handle_connected"] = main.exists()
        except Exception as error:
            entry["explicit_handle_error"] = str(error)
        result.append(entry)
    return result


def worker():
    report = {"package": "wxauto4", "connected": False, "online": None}
    stage = "import"
    started = time.monotonic()
    try:
        report["package_version"] = importlib.metadata.version("wxauto4")
        # Suppress the library's account/banner output. Do not record account names.
        with contextlib.redirect_stdout(io.StringIO()):
            from wxauto4 import WeChat, WxParam
            WxParam.ENABLE_FILE_LOGGER = False
            WxParam.TELEMETRY_ENABLED = False
            stage = "initialize_window"
            wx = WeChat(start_listener=False, debug=False, resize=False, ads=False)
            report["connected"] = True
            stage = "check_online"
            report["online"] = bool(wx.IsOnline())
        report["status"] = "online" if report["online"] else "offline_or_unrecognized"
    except Exception as error:
        report.update(status="error", stage=stage, error_type=type(error).__name__, error=str(error))
        if stage == "initialize_window":
            try:
                report["window_diagnostics"] = inspect_window_structure()
            except Exception as diagnostic_error:
                report["diagnostic_error"] = str(diagnostic_error)
    report["elapsed_seconds"] = round(time.monotonic() - started, 2)
    print(json.dumps(report, ensure_ascii=True), flush=True)


def main():
    try:
        result = subprocess.run(
            [sys.executable, str(Path(__file__).resolve()), "--worker"],
            cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace",
            timeout=45,
        )
        report = None
        for line in result.stdout.splitlines():
            try:
                value = json.loads(line)
                if isinstance(value, dict) and value.get("package") == "wxauto4":
                    report = value
            except json.JSONDecodeError:
                pass
        if report is None:
            report = {"status": "process_error", "exit_code": result.returncode,
                      "error": "Probe exited without a structured result; no chat data captured"}
    except subprocess.TimeoutExpired:
        report = {"status": "timeout", "timeout_seconds": 45, "online": None}
    report.update(checked_at=time.strftime("%Y-%m-%dT%H:%M:%S%z"),
                  messages_read=False, messages_sent=False, login_automated=False)
    (ROOT / ".local").mkdir(exist_ok=True)
    (ROOT / ".local" / "wxauto-login-check.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8"
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report.get("online") else 1


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if "--worker" in sys.argv:
        worker()
    else:
        raise SystemExit(main())
