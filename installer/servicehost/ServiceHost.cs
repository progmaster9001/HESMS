// HHESMS service host: runs one program (the API's node.exe, or Caddy) as a Windows service, the
// way NSSM did in the manual setup - restarting it if it stops on its own, writing what it prints
// to a log file that starts afresh past 10 MB, and taking it down with the service.
//
// Registered by the installer (installer/setup/Install-HHESMS.ps1), one service per program:
//
//   sc.exe create HHESMS-API binPath= "\"C:\HHESMS\runtime\HHESMS.ServiceHost.exe\" \"C:\HHESMS\config\api.service\""
//
// The .service file is plain "key=value" lines:
//
//   Name=HHESMS-API
//   Exe=C:\HHESMS\runtime\node\node.exe
//   Args=src\server.js
//   WorkDir=C:\HHESMS\backend
//   Log=C:\HHESMS\logs\api.log
//   Env.XDG_DATA_HOME=C:\HHESMS\caddy\data      (any number of Env.<NAME>=<value> lines)
//
// For trying it out without installing a service:  HHESMS.ServiceHost.exe <file.service> --console
//
// Built with the C# compiler that comes with Windows (.NET Framework 4.8, C# 5) - see
// installer/build.ps1 - so the server needs nothing extra installed to run it.
using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.ServiceProcess;
using System.Text;
using System.Threading;

namespace Hhesms.ServiceHost
{
    class HostConfig
    {
        public string Name = "HHESMS";
        public string Exe;
        public string Args = "";
        public string WorkDir;
        public string Log;
        public long LogMaxBytes = 10L * 1024 * 1024;
        public int LogKeep = 5;
        public Dictionary<string, string> Env = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);

        public static HostConfig Load(string path)
        {
            var config = new HostConfig();
            foreach (var raw in File.ReadAllLines(path, Encoding.UTF8))
            {
                var line = raw.Trim();
                if (line.Length == 0 || line.StartsWith("#") || line.StartsWith(";")) continue;
                var eq = line.IndexOf('=');
                if (eq <= 0) continue;
                var key = line.Substring(0, eq).Trim();
                var value = line.Substring(eq + 1).Trim();
                if (key.StartsWith("Env.", StringComparison.OrdinalIgnoreCase)) config.Env[key.Substring(4)] = value;
                else if (Eq(key, "Name")) config.Name = value;
                else if (Eq(key, "Exe")) config.Exe = value;
                else if (Eq(key, "Args")) config.Args = value;
                else if (Eq(key, "WorkDir")) config.WorkDir = value;
                else if (Eq(key, "Log")) config.Log = value;
                else if (Eq(key, "LogMaxMB")) config.LogMaxBytes = long.Parse(value) * 1024 * 1024;
                else if (Eq(key, "LogKeep")) config.LogKeep = int.Parse(value);
            }
            if (string.IsNullOrEmpty(config.Exe)) throw new InvalidDataException("No Exe= in " + path);
            if (string.IsNullOrEmpty(config.WorkDir)) config.WorkDir = Path.GetDirectoryName(config.Exe);
            if (string.IsNullOrEmpty(config.Log)) config.Log = Path.ChangeExtension(path, ".log");
            return config;
        }

        static bool Eq(string a, string b) { return string.Equals(a, b, StringComparison.OrdinalIgnoreCase); }
    }

    /// <summary>A log file that's renamed to .1 (.2, ... up to LogKeep) once it passes LogMaxBytes.</summary>
    class RotatingLog : IDisposable
    {
        readonly HostConfig config;
        readonly object gate = new object();
        StreamWriter writer;

        public RotatingLog(HostConfig config)
        {
            this.config = config;
            Directory.CreateDirectory(Path.GetDirectoryName(config.Log));
            Open();
        }

        void Open()
        {
            var stream = new FileStream(config.Log, FileMode.Append, FileAccess.Write, FileShare.ReadWrite | FileShare.Delete);
            writer = new StreamWriter(stream, new UTF8Encoding(false)) { AutoFlush = true };
        }

        public void Write(string line)
        {
            if (line == null) return;
            lock (gate)
            {
                try
                {
                    if (writer.BaseStream.Length > config.LogMaxBytes) Rotate();
                    writer.WriteLine(line);
                }
                catch (IOException) { /* a full disk mustn't take the program down with it */ }
            }
        }

        public void Host(string message)
        {
            Write(DateTime.Now.ToString("yyyy-MM-ddTHH:mm:ss") + " [service] " + message);
        }

        void Rotate()
        {
            writer.Dispose();
            for (var i = config.LogKeep - 1; i >= 1; i--)
            {
                var from = config.Log + "." + i;
                var to = config.Log + "." + (i + 1);
                if (File.Exists(to)) File.Delete(to);
                if (File.Exists(from)) File.Move(from, to);
            }
            var first = config.Log + ".1";
            if (File.Exists(first)) File.Delete(first);
            File.Move(config.Log, first);
            Open();
        }

        public void Dispose() { lock (gate) { if (writer != null) writer.Dispose(); } }
    }

    /// <summary>
    /// A Windows job object that ends every process in it when the host itself ends, however it ends
    /// - so a crashed host never leaves node.exe holding port 5000 for the next start.
    /// </summary>
    static class KillOnCloseJob
    {
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)]
        static extern IntPtr CreateJobObject(IntPtr attributes, string name);

        [DllImport("kernel32.dll")]
        static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref ExtendedLimitInformation info, int length);

        [DllImport("kernel32.dll")]
        static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

        [StructLayout(LayoutKind.Sequential)]
        struct BasicLimitInformation
        {
            public long PerProcessUserTimeLimit;
            public long PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize;
            public UIntPtr MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass;
            public uint SchedulingClass;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct IoCounters
        {
            public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
            public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
        }

        [StructLayout(LayoutKind.Sequential)]
        struct ExtendedLimitInformation
        {
            public BasicLimitInformation BasicLimitInformation;
            public IoCounters IoInfo;
            public UIntPtr ProcessMemoryLimit;
            public UIntPtr JobMemoryLimit;
            public UIntPtr PeakProcessMemoryUsed;
            public UIntPtr PeakJobMemoryUsed;
        }

        const int ExtendedLimitInformationClass = 9;
        const uint KillOnJobClose = 0x2000;
        static IntPtr job = IntPtr.Zero;

        public static void Add(Process process)
        {
            if (job == IntPtr.Zero)
            {
                job = CreateJobObject(IntPtr.Zero, null);
                var info = new ExtendedLimitInformation();
                info.BasicLimitInformation.LimitFlags = KillOnJobClose;
                if (!SetInformationJobObject(job, ExtendedLimitInformationClass, ref info, Marshal.SizeOf(typeof(ExtendedLimitInformation))))
                    throw new Win32Exception();
            }
            AssignProcessToJobObject(job, process.Handle);
        }
    }

    /// <summary>Starts the program, and starts it again (after a pause that grows) whenever it stops on its own.</summary>
    class Runner
    {
        readonly HostConfig config;
        readonly RotatingLog log;
        readonly ManualResetEvent stopRequested = new ManualResetEvent(false);
        readonly object gate = new object();
        Process process;
        Thread thread;

        public Runner(HostConfig config, RotatingLog log)
        {
            this.config = config;
            this.log = log;
        }

        public void Start()
        {
            thread = new Thread(Loop) { IsBackground = true, Name = "runner" };
            thread.Start();
        }

        void Loop()
        {
            var delaySeconds = 2;
            while (!stopRequested.WaitOne(0))
            {
                var started = DateTime.UtcNow;
                int exitCode;
                try
                {
                    exitCode = RunOnce();
                }
                catch (Exception error)
                {
                    log.Host("Couldn't start " + config.Exe + ": " + error.Message);
                    exitCode = -1;
                }
                if (stopRequested.WaitOne(0)) break;

                // Ran a while before stopping: something went wrong once, so start again quickly.
                // Stopped straight away: probably a setting or the database - wait longer each time.
                if ((DateTime.UtcNow - started).TotalSeconds > 60) delaySeconds = 2;
                log.Host("Stopped on its own (exit code " + exitCode + "). Starting again in " + delaySeconds + " s.");
                if (stopRequested.WaitOne(TimeSpan.FromSeconds(delaySeconds))) break;
                delaySeconds = Math.Min(delaySeconds * 2, 60);
            }
        }

        int RunOnce()
        {
            var info = new ProcessStartInfo(config.Exe, config.Args)
            {
                WorkingDirectory = config.WorkDir,
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
                RedirectStandardInput = true,
                StandardOutputEncoding = Encoding.UTF8,
                StandardErrorEncoding = Encoding.UTF8,
            };
            foreach (var pair in config.Env) info.EnvironmentVariables[pair.Key] = pair.Value;

            var child = new Process { StartInfo = info };
            child.OutputDataReceived += (sender, e) => log.Write(e.Data);
            child.ErrorDataReceived += (sender, e) => log.Write(e.Data);
            lock (gate)
            {
                if (stopRequested.WaitOne(0)) return 0;
                child.Start();
                process = child;
            }
            try { KillOnCloseJob.Add(child); } catch (Exception error) { log.Host("Job object: " + error.Message); }
            log.Host("Started " + Path.GetFileName(config.Exe) + " " + config.Args + " (process " + child.Id + ").");
            child.BeginOutputReadLine();
            child.BeginErrorReadLine();
            child.WaitForExit();
            var code = child.ExitCode;
            lock (gate) { process = null; }
            child.Dispose();
            return code;
        }

        public void Stop()
        {
            stopRequested.Set();
            Process current;
            lock (gate) { current = process; }
            if (current != null)
            {
                try
                {
                    // Closing its input lets a program that watches for it finish cleanly; then it's ended.
                    current.StandardInput.Close();
                    if (!current.WaitForExit(8000)) current.Kill();
                    current.WaitForExit(10000);
                }
                catch (InvalidOperationException) { }
                catch (Win32Exception) { }
            }
            if (thread != null) thread.Join(15000);
            log.Host("Stopped.");
        }
    }

    class HostService : ServiceBase
    {
        readonly HostConfig config;
        RotatingLog log;
        Runner runner;

        public HostService(HostConfig config)
        {
            this.config = config;
            ServiceName = config.Name;
            CanStop = true;
            CanShutdown = true;
            AutoLog = true;
        }

        protected override void OnStart(string[] args)
        {
            log = new RotatingLog(config);
            runner = new Runner(config, log);
            runner.Start();
        }

        protected override void OnStop() { Shutdown(); }
        protected override void OnShutdown() { Shutdown(); }

        void Shutdown()
        {
            RequestAdditionalTime(20000);
            if (runner != null) runner.Stop();
            if (log != null) log.Dispose();
        }
    }

    static class Program
    {
        static int Main(string[] args)
        {
            if (args.Length == 0)
            {
                Console.Error.WriteLine("Usage: HHESMS.ServiceHost.exe <file.service> [--console]");
                return 2;
            }
            HostConfig config;
            try { config = HostConfig.Load(args[0]); }
            catch (Exception error)
            {
                Console.Error.WriteLine(error.Message);
                try { EventLog.WriteEntry("HHESMS", "Service host: " + error.Message, EventLogEntryType.Error); } catch { }
                return 1;
            }

            if (Array.IndexOf(args, "--console") >= 0)
            {
                using (var log = new RotatingLog(config))
                {
                    var runner = new Runner(config, log);
                    runner.Start();
                    Console.WriteLine("Running " + config.Name + " (log: " + config.Log + "). Press Enter to stop.");
                    Console.ReadLine();
                    runner.Stop();
                }
                return 0;
            }

            ServiceBase.Run(new HostService(config));
            return 0;
        }
    }
}
