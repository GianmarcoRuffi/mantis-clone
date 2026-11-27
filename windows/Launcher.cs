using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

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
                using (var window = new DesktopWindow(profile, open, close)) Application.Run(window);
            } catch (Exception error) {
                string log = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Mantis 2.0", "log", "avvio.log");
                if (File.Exists(log)) File.AppendAllText(log, error.ToString() + Environment.NewLine);
                MessageBox.Show(error.Message, "Avvio di Mantis 2.0", MessageBoxButtons.OK, MessageBoxIcon.Error);
            } finally { instance.ReleaseMutex(); }
        }
    }
}

internal sealed class DesktopWindow : Form {
    readonly Process server = new Process();
    readonly WebView2 webView = new WebView2();
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer();
    readonly EventWaitHandle open;
    readonly EventWaitHandle close;
    readonly string profile;
    readonly string logPath;
    readonly object logLock = new object();
    volatile string url, failure;
    bool closing, disposed;
    DateTime stopRequested;

    internal DesktopWindow(string profile, EventWaitHandle open, EventWaitHandle close) {
        this.profile = profile;
        this.open = open;
        this.close = close;
        Directory.CreateDirectory(Path.Combine(profile, "log"));
        logPath = Path.Combine(profile, "log", "avvio.log");
        File.WriteAllText(logPath, DateTime.Now.ToString("s") + Environment.NewLine);

        Text = "Mantis 2.0";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        Width = 1180;
        Height = 760;
        StartPosition = FormStartPosition.CenterScreen;
        MinimumSize = new Size(800, 600);
        Controls.Add(webView);
        webView.Dock = DockStyle.Fill;

        string root = AppDomain.CurrentDomain.BaseDirectory;
        server.StartInfo = new ProcessStartInfo(Path.Combine(root, "node.exe"), "start.mjs") {
            WorkingDirectory = root,
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardInput = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
            StandardOutputEncoding = Encoding.UTF8,
            StandardErrorEncoding = Encoding.UTF8
        };
        server.OutputDataReceived += (s, e) => Output(e.Data);
        server.ErrorDataReceived += (s, e) => Output(e.Data);
        server.Start();
        server.BeginOutputReadLine();
        server.BeginErrorReadLine();

        Load += async (s, e) => await InitializeWebView();
        FormClosing += DesktopWindow_FormClosing;
        timer.Interval = 200;
        timer.Tick += TimerTick;
        timer.Start();
    }

    async Task InitializeWebView() {
        try {
            string userData = Path.Combine(profile, "webview2");
            Directory.CreateDirectory(userData);
            var environment = await CoreWebView2Environment.CreateAsync(null, userData, null);
            await webView.EnsureCoreWebView2Async(environment);
            webView.CoreWebView2.NewWindowRequested += (s, e) => e.Handled = true;
            webView.CoreWebView2.NavigationStarting += NavigationStarting;
        } catch (Exception error) {
            Output("MANTIS_ERROR " + error.Message);
            failure = error.Message;
            ShowFailure("WebView2 non disponibile: " + error.Message);
        }
    }

    void NavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs e) {
        Uri destination;
        if (!Uri.TryCreate(e.Uri, UriKind.Absolute, out destination) ||
            !String.Equals(destination.Scheme, "http", StringComparison.OrdinalIgnoreCase) ||
            !String.Equals(destination.Host, "127.0.0.1", StringComparison.OrdinalIgnoreCase)) {
            e.Cancel = true;
        }
    }

    void Output(string line) {
        if (line == null) return;
        lock (logLock) File.AppendAllText(logPath, line + Environment.NewLine, Encoding.UTF8);
        const string prefix = "MANTIS_READY ";
        if (line.StartsWith(prefix, StringComparison.Ordinal)) {
            Uri value;
            if (Uri.TryCreate(line.Substring(prefix.Length), UriKind.Absolute, out value) &&
                value.Scheme == "http" && value.Host == "127.0.0.1") {
                url = value.AbsoluteUri;
                if (IsHandleCreated && webView.InvokeRequired)
                    BeginInvoke(new Action(NavigateReady));
                else
                    NavigateReady();
            }
        }
        if (line.StartsWith("MANTIS_ERROR ", StringComparison.Ordinal)) {
            failure = line.Substring(13);
            if (IsHandleCreated) BeginInvoke(new Action(() => ShowFailure(failure)));
        }
    }

    void NavigateReady() {
        if (!closing && url != null && webView.CoreWebView2 != null)
            webView.CoreWebView2.Navigate(url);
    }

    void TimerTick(object sender, EventArgs e) {
        if (server.HasExited) {
            timer.Stop();
            closing = true;
            Output("Server terminato. Chiusura di Mantis.");
            if (!closing && failure != null) ShowFailure(failure);
            if (IsHandleCreated) BeginInvoke(new Action(CloseAfterServerExit));
            return;
        }

        if (close.WaitOne(0)) Stop();
        if (closing && DateTime.UtcNow - stopRequested > TimeSpan.FromSeconds(15) && !server.HasExited)
            server.Kill();

        if (open.WaitOne(0) && !closing) {
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            BringToFront();
            Activate();
        }
    }

    void DesktopWindow_FormClosing(object sender, FormClosingEventArgs e) {
        if (!closing) {
            e.Cancel = true;
            Stop();
        }
    }

    void Stop() {
        if (closing) return;
        closing = true;
        stopRequested = DateTime.UtcNow;
        Text = "Mantis 2.0 – chiusura";
        Output("Chiusura richiesta dal launcher.");
        try {
            server.StandardInput.WriteLine("exit");
            server.StandardInput.Close();
        } catch (IOException) { /* The server already closed the pipe. */ }
    }

    void CloseAfterServerExit() {
        timer.Stop();
        Close();
    }

    void ShowFailure(string message) {
        MessageBox.Show(message + "\n\nLog: " + logPath, "Mantis 2.0", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    protected override void Dispose(bool disposing) {
        if (disposing && !disposed) {
            disposed = true;
            timer.Dispose();
            webView.Dispose();
            if (!server.HasExited) {
                try { server.StandardInput.WriteLine("exit"); } catch (IOException) { }
            }
            server.Dispose();
        }
        base.Dispose(disposing);
    }
}
