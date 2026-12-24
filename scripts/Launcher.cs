using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;

internal static class Launcher
{
    static readonly string Root = Path.GetFullPath(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, ".."));

    static Dictionary<string, object> Metadata(string name)
    {
        var json = File.ReadAllText(Path.Combine(Root, ".local", name));
        return new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(json);
    }

    static StreamReader OpenLog(string path)
    {
        var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
        // Reattach without printing an entire long-running session.
        bool skipPartial = stream.Length > 16384;
        if (skipPartial) stream.Seek(-16384, SeekOrigin.End);
        var reader = new StreamReader(stream, Encoding.UTF8);
        if (skipPartial) reader.ReadLine();
        return reader;
    }

    static void ShowLogs(bool once)
    {
        var runtime = Metadata("runtime.json");
        int pid = (int)runtime["pid"];
        var info = File.Exists(Path.Combine(Root, ".local", "background.json")) ? Metadata("background.json") : null;
        if (info == null || (int)info["pid"] != pid)
        {
            Console.WriteLine("当前服务由其他方式启动，日志请查看原终端。");
            return;
        }
        using (var service = Process.GetProcessById(pid))
        using (var output = OpenLog((string)info["stdout"]))
        using (var errors = OpenLog((string)info["stderr"]))
        {
            Console.WriteLine("Bot Agent  |  PID {0}  |  关闭此窗口不影响后台服务", pid);
            do
            {
                bool stopped = service.HasExited;
                Console.Out.Write(output.ReadToEnd());
                Console.Error.Write(errors.ReadToEnd());
                if (once) return;
                if (stopped)
                {
                    Console.WriteLine("后台服务已退出。");
                    if (service.ExitCode != 0) throw new Exception("服务异常退出，退出码 " + service.ExitCode);
                    return;
                }
                Thread.Sleep(300);
            } while (true);
        }
    }

    static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        if (!Console.IsOutputRedirected) Console.Title = "Bot Agent | 实时日志";
        try
        {
            bool noBrowser = false, once = false;
            foreach (string arg in args)
            {
                if (arg.Equals("-NoBrowser", StringComparison.OrdinalIgnoreCase)) noBrowser = true;
                else if (arg.Equals("-Once", StringComparison.OrdinalIgnoreCase)) once = true;
                else throw new ArgumentException("支持的参数为 -NoBrowser 和 -Once。");
            }
            var script = Path.Combine(Root, "scripts", "launch-local.ps1");
            if (!File.Exists(script)) throw new FileNotFoundException("请在项目 dist 目录中运行此启动器。");
            Console.WriteLine("正在启动 Bot Agent …");
            var start = new ProcessStartInfo {
                FileName = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe"),
                Arguments = "-NoLogo -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File \"" +
                    script + "\"" + (noBrowser ? " -NoBrowser" : ""),
                WorkingDirectory = Root,
                UseShellExecute = false
            };
            using (var launcher = Process.Start(start))
            {
                launcher.WaitForExit();
                if (launcher.ExitCode != 0) throw new Exception("启动失败，请检查上方错误和 .local 日志。");
            }
            ShowLogs(once);
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            if (!Console.IsInputRedirected && !Console.IsOutputRedirected)
            {
                Console.WriteLine("按回车键退出。");
                Console.ReadLine();
            }
            return 1;
        }
    }
}
