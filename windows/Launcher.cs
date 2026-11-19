using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using Microsoft.Win32;
using System.Text;
using System.Threading;
using System.Windows.Forms;

internal static class Launcher {
    internal const string InstanceName = @"Local\Mantis20Desktop";
    [STAThread]
    static void Main(string[] args) {
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
        Application.EnableVisualStyles();
        bool exit = args.Length == 1 && args[0] == "--exit";
        using (var open = new EventWaitHandle(false, EventResetMode.AutoReset, InstanceName + ".Open"))
        using (var close = new EventWaitHandle(false, EventResetMode.AutoReset, InstanceName + ".Exit"))
        using (var instance = new Mutex(false, InstanceName)) {
            bool first;
            try { first = instance.WaitOne(0); }
            catch (AbandonedMutexException) { first = true; }
            if (!first) { (exit ? close : open).Set(); return; }
            try {
                if (exit) return;
                string profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Mantis 2.0");
                Directory.CreateDirectory(profile);
                using (var profileLock = File.Open(Path.Combine(profile, "session.lock"), FileMode.OpenOrCreate, FileAccess.Write, FileShare.None))
                using (var app = new Tray(profile, open, close)) Application.Run(app);
            } catch (Exception error) {
                string log = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Mantis 2.0", "log", "avvio.log");
                if (File.Exists(log)) File.AppendAllText(log, error.ToString() + Environment.NewLine);
                MessageBox.Show(error.Message, "Avvio di Mantis 2.0", MessageBoxButtons.OK, MessageBoxIcon.Error);
            } finally { instance.ReleaseMutex(); }
        }
    }
}

internal sealed class Tray : ApplicationContext {
    readonly Process server = new Process();
    readonly NotifyIcon tray = new NotifyIcon();
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    readonly string logPath;
    readonly object logLock = new object();
    volatile string url, failure;
    bool opened, closing, disposed;
    DateTime stopRequested;

    internal Tray(string profile, EventWaitHandle open, EventWaitHandle close) {
        string root = AppDomain.CurrentDomain.BaseDirectory;
        Directory.CreateDirectory(Path.Combine(profile, "log"));
        logPath = Path.Combine(profile, "log", "avvio.log");
        File.WriteAllText(logPath, DateTime.Now.ToString("s") + Environment.NewLine);
        tray.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        tray.Text = "Mantis 2.0 – avvio in corso";
        tray.ContextMenuStrip = new ContextMenuStrip();
        tray.ContextMenuStrip.Items.Add("Apri Mantis", null, (s,e) => Open());
        tray.ContextMenuStrip.Items.Add("Esci", null, (s,e) => Stop());
        tray.DoubleClick += (s,e) => Open();
        server.StartInfo = new ProcessStartInfo(Path.Combine(root, "node.exe"), "start.mjs") {
            WorkingDirectory = root, UseShellExecute = false, CreateNoWindow = true,
            RedirectStandardInput = true, RedirectStandardOutput = true, RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8, StandardErrorEncoding = Encoding.UTF8
        };
        server.OutputDataReceived += (s,e) => Output(e.Data);
        server.ErrorDataReceived += (s,e) => Output(e.Data);
        server.Start();
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();
        tray.Visible = true;
        timer.Interval = 200;
        timer.Tick += (s,e) => {
            if (server.HasExited) {
                timer.Stop();
                Output("Server terminato. Chiusura di Mantis.");
                if (!closing)
                    MessageBox.Show((failure ?? "Il server locale si è arrestato.") + "\n\nLog: " + logPath,
                        "Mantis 2.0", MessageBoxButtons.OK, MessageBoxIcon.Error);
                ExitThread();
                return;
            }
            if (close.WaitOne(0)) Stop();
            if (closing && url != null && DateTime.UtcNow - stopRequested > TimeSpan.FromSeconds(15) && !server.HasExited) {
                Output("Arresto del server dopo il timeout di chiusura.");
                server.Kill();
            }
            bool reopen = open.WaitOne(0);
            if (!closing && url != null && (!opened || reopen)) {
                opened = true;
                tray.Text = "Mantis 2.0";
                Open();
            }
        };
        timer.Start();
    }

    void Output(string line) {
        if (line == null) return;
        lock (logLock) File.AppendAllText(logPath, line + Environment.NewLine, Encoding.UTF8);
        const string prefix = "MANTIS_READY ";
        if (line.StartsWith(prefix, StringComparison.Ordinal)) {
            Uri value;
            if (Uri.TryCreate(line.Substring(prefix.Length), UriKind.Absolute, out value) &&
                value.Scheme == "http" && value.Host == "127.0.0.1") url = value.AbsoluteUri;
        }
        if (line.StartsWith("MANTIS_ERROR ", StringComparison.Ordinal)) failure = line.Substring(13);
    }

    [DllImport("shlwapi.dll", CharSet = CharSet.Unicode)]
    static extern int AssocQueryString(uint flags, uint kind, string association, string verb,
                                       StringBuilder result, ref uint length);

    static bool DefaultIsInternetExplorer() {
        const string choice = @"HKEY_CURRENT_USER\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice";
        string id = Registry.GetValue(choice, "ProgId", "") as string;
        if (!String.IsNullOrEmpty(id) && id.StartsWith("IE.HTTP", StringComparison.OrdinalIgnoreCase)) return true;
        var result = new StringBuilder(1024);
        uint length = (uint)result.Capacity;
        // ASSOCF_IS_PROTOCOL, ASSOCSTR_EXECUTABLE: resolve the user's HTTP handler.
        if (AssocQueryString(0x1000, 2, "http", "open", result, ref length) == 0)
            return String.Equals(Path.GetFileName(result.ToString()), "iexplore.exe", StringComparison.OrdinalIgnoreCase);
        string legacy = Registry.GetValue(@"HKEY_CLASSES_ROOT\http\shell\open\command", "", "") as string;
        return legacy != null && legacy.IndexOf("iexplore.exe", StringComparison.OrdinalIgnoreCase) >= 0;
    }

    static string InstalledEdge() {
        foreach (var folder in new[] { Environment.SpecialFolder.ProgramFilesX86, Environment.SpecialFolder.ProgramFiles,
                                       Environment.SpecialFolder.LocalApplicationData }) {
            string exe = Path.Combine(Environment.GetFolderPath(folder), "Microsoft", "Edge", "Application", "msedge.exe");
            if (File.Exists(exe)) return exe;
        }
        return null;
    }

    void Open() {
        if (closing || url == null) return;
        string target = url;
        ThreadPool.QueueUserWorkItem(delegate {
            try {
                if (DefaultIsInternetExplorer()) {
                    string edge = InstalledEdge();
                    if (edge == null) {
                        MessageBox.Show("Apri questo indirizzo con Edge, Firefox o Chrome:\n" + target, "Mantis 2.0");
                        return;
                    }
                    Output("Apertura con Microsoft Edge perché HTTP è associato a Internet Explorer.");
                    Process.Start(new ProcessStartInfo(edge, "--no-first-run " + target) { UseShellExecute = false });
                } else {
                    Process.Start(new ProcessStartInfo(target) { UseShellExecute = true });
                }
            }
            catch { Output("Apri nel browser: " + target); }
        });
        tray.ShowBalloonTip(3000, "Mantis 2.0", "Indirizzo locale: " + target, ToolTipIcon.Info);
    }
    void Stop() {
        if (closing) return;
        closing = true;
        tray.Text = "Mantis 2.0 – chiusura";
        stopRequested = DateTime.UtcNow;
        Output("Chiusura richiesta dal launcher.");
        try {
            server.StandardInput.WriteLine("exit");
            server.StandardInput.Close();
        } catch (IOException) { /* The server already closed the pipe. */ }
    }
    protected override void Dispose(bool disposing) {
        if (disposing && !disposed) {
            disposed = true;
            timer.Dispose();
            tray.Visible = false;
            tray.ContextMenuStrip.Dispose();
            tray.Dispose();
            server.Dispose();
        }
        base.Dispose(disposing);
    }
}
