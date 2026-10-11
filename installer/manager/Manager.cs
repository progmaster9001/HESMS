// HHESMS Server Manager: a window (and a tray icon) on the server PC for keeping an eye on HHESMS
// without the command line. It shows whether the three services are running and the app answers,
// starts / stops / restarts them, shows the logs as they grow, runs a backup on demand and lists the
// backups, and warns from the tray when something stops.
//
// Installed by HHESMS-Setup.exe to <install folder>\manager\, and reads that install's hhesms.ini,
// backend\.env (the port) and logs\. Runs as Administrator (app.manifest): controlling services and
// reading the install folder need it.
//
// Built with the C# compiler that comes with Windows (.NET Framework 4.8, C# 5) - see
// installer/build.ps1 - so the server needs nothing extra installed to run it.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using System.ServiceProcess;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Hhesms.Manager
{
    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            bool first;
            using (var mutex = new Mutex(true, "Global\\HHESMS-Server-Manager", out first))
            {
                if (!first)
                {
                    MessageBox.Show("HHESMS Server Manager is already open (look for its icon by the clock).", "HHESMS Server Manager",
                        MessageBoxButtons.OK, MessageBoxIcon.Information);
                    return;
                }
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                var startHidden = args.Contains("--tray");
                Application.Run(new ManagerForm(Install.Locate(), startHidden));
            }
        }
    }

    /// <summary>Where this install lives and what it was set up with (hhesms.ini, backend\.env).</summary>
    class Install
    {
        public string Root;
        public Dictionary<string, string> Ini = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        public int Port = 5000;

        public static Install Locate()
        {
            var install = new Install();
            // <root>\manager\HHESMS Manager.exe
            install.Root = Path.GetDirectoryName(Path.GetDirectoryName(Application.ExecutablePath));
            install.Reload();
            return install;
        }

        public void Reload()
        {
            Ini.Clear();
            var iniPath = Path.Combine(Root, "hhesms.ini");
            if (File.Exists(iniPath))
            {
                foreach (var line in File.ReadAllLines(iniPath, Encoding.UTF8))
                {
                    var eq = line.IndexOf('=');
                    if (eq > 0 && !line.StartsWith("[")) Ini[line.Substring(0, eq).Trim()] = line.Substring(eq + 1).Trim();
                }
            }
            var envPath = Path.Combine(Root, "backend", ".env");
            if (File.Exists(envPath))
            {
                foreach (var line in File.ReadAllLines(envPath))
                {
                    var trimmed = line.Trim();
                    int port;
                    if (trimmed.StartsWith("PORT=") && int.TryParse(trimmed.Substring(5).Trim('"', '\''), out port)) Port = port;
                    if (trimmed.StartsWith("CLIENT_URL=")) ClientUrl = trimmed.Substring(11).Split(',')[0].Trim().Trim('"', '\'').TrimEnd('/');
                }
            }
        }

        /// <summary>The first address the app accepts (backend\.env's CLIENT_URL), e.g. "https://192.168.1.200".</summary>
        public string ClientUrl = "";

        public string Get(string key)
        {
            string value;
            return Ini.TryGetValue(key, out value) ? value : "";
        }

        public string Logs { get { return Path.Combine(Root, "logs"); } }
        public string BackupDir { get { var dir = Get("BackupDir"); return dir.Length > 0 ? dir : @"D:\HHESMS-backups"; } }
        /// <summary>
        /// Where people open HHESMS: the install's address (hhesms.ini), else the first address the app
        /// accepts (.env). Never localhost - the web server only answers on the server's own address.
        /// Empty when neither is known.
        /// </summary>
        public string AppUrl
        {
            get
            {
                var address = Get("Address");
                if (address.Length > 0) return "https://" + address + "/";
                return ClientUrl.StartsWith("https://", StringComparison.OrdinalIgnoreCase) ? ClientUrl + "/" : "";
            }
        }
    }

    /// <summary>A small filled circle showing a status colour.</summary>
    class Dot : Control
    {
        Color color = Color.Gray;
        public Dot()
        {
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.SupportsTransparentBackColor | ControlStyles.UserPaint, true);
            BackColor = Color.Transparent;
            Size = new Size(14, 14);
        }
        public Color DotColor { get { return color; } set { color = value; Invalidate(); } }
        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            var d = Math.Min(Width, Height) - 2;
            using (var brush = new SolidBrush(color)) e.Graphics.FillEllipse(brush, 1, (Height - d) / 2, d, d);
        }
    }

    static class Palette
    {
        public static readonly Color Brand = Color.FromArgb(12, 166, 120);
        public static readonly Color BrandDark = Color.FromArgb(8, 127, 91);
        public static readonly Color Good = Color.FromArgb(47, 158, 68);
        public static readonly Color Bad = Color.FromArgb(224, 49, 49);
        public static readonly Color Busy = Color.FromArgb(240, 140, 0);
        public static readonly Color Off = Color.FromArgb(134, 142, 150);
        public static readonly Color Muted = Color.FromArgb(73, 80, 87);
    }

    /// <summary>One row of the Services box: dot, name, state, and Start / Stop / Restart.</summary>
    class ServiceRow
    {
        public string Name;
        public string Title;
        public Dot Dot = new Dot();
        public Label State = new Label { AutoSize = true, ForeColor = Palette.Muted };
        public Button Start = new Button { Text = "Start", AutoSize = true };
        public Button Stop = new Button { Text = "Stop", AutoSize = true };
        public Button Restart = new Button { Text = "Restart", AutoSize = true };
        public ServiceControllerStatus? Last;
        public bool Installed;
    }

    class ManagerForm : Form
    {
        readonly Install install;
        readonly bool startHidden;
        readonly List<ServiceRow> rows = new List<ServiceRow>();
        readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer { Interval = 3000 };
        readonly NotifyIcon tray = new NotifyIcon();
        bool exiting;
        bool busy;
        bool toldAboutTray;
        bool? lastHealthy;
        int healthChecking;

        Label overall;
        Label health;
        Label summary;
        Label infoVersion, infoAddress, infoFolder, infoMongo, infoDisk, infoBackup;
        ComboBox logChoice;
        CheckBox follow;
        TextBox logText;
        ListView backupList;
        Label backupLast;
        Button backupNow;
        TextBox backupOutput;
        Label tsStatus, tsCurrent;
        TextBox tsAddress, tsOutput;
        Button tsApply, tsOff, tsUseIp, tsUseName;
        string detectedIp, detectedName;
        string shownLogPath;
        long shownLogLength = -1;

        public ManagerForm(Install install, bool startHidden)
        {
            this.install = install;
            this.startHidden = startHidden;
            Text = "HHESMS Server Manager";
            Font = new Font("Segoe UI", 9F);
            AutoScaleMode = AutoScaleMode.Font;
            StartPosition = FormStartPosition.CenterScreen;
            ClientSize = new Size(860, 600);
            MinimumSize = new Size(760, 560);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

            rows.Add(new ServiceRow { Name = "MongoDB", Title = "Database (MongoDB)" });
            rows.Add(new ServiceRow { Name = "HHESMS-API", Title = "App server" });
            rows.Add(new ServiceRow { Name = "HHESMS-Web", Title = "Web server (Caddy)" });

            Controls.Add(BuildTabs());
            Controls.Add(BuildHeader());
            BuildTray();

            // The info box (addresses, disk space, last backup) every 30 seconds: the setup or the Remote
            // access tab may have changed it since.
            var ticks = 0;
            timer.Tick += delegate { RefreshAll(); if (++ticks % 10 == 0 && !busy) RefreshInfo(); };
            Load += delegate
            {
                RefreshAll();
                RefreshInfo();
                RefreshBackups();
                ShowLog();
                timer.Start();
            };
            Shown += delegate { if (startHidden) HideToTray(); };
        }

        /* ---------- layout ---------- */

        Control BuildHeader()
        {
            var header = new Panel { Dock = DockStyle.Top, Height = 74, BackColor = Palette.Brand, Padding = new Padding(18, 12, 18, 10) };
            header.Paint += (s, e) =>
            {
                using (var brush = new LinearGradientBrush(header.ClientRectangle, Palette.Brand, Palette.BrandDark, LinearGradientMode.Horizontal))
                    e.Graphics.FillRectangle(brush, header.ClientRectangle);
            };
            var title = new Label
            {
                Text = "HHESMS Server Manager",
                ForeColor = Color.White,
                BackColor = Color.Transparent,
                Font = new Font("Segoe UI Semibold", 14F),
                AutoSize = true,
                Location = new Point(18, 10),
            };
            summary = new Label { ForeColor = Color.FromArgb(220, 255, 240), BackColor = Color.Transparent, AutoSize = true, Location = new Point(20, 42) };
            overall = new Label
            {
                AutoSize = false,
                Size = new Size(190, 30),
                TextAlign = ContentAlignment.MiddleCenter,
                Font = new Font("Segoe UI Semibold", 10F),
                ForeColor = Color.White,
                BackColor = Palette.Off,
                Anchor = AnchorStyles.Top | AnchorStyles.Right,
                Text = "Checking...",
            };
            header.Controls.Add(title);
            header.Controls.Add(summary);
            header.Controls.Add(overall);
            header.Resize += delegate { overall.Location = new Point(header.ClientSize.Width - overall.Width - 18, 22); };
            return header;
        }

        Control BuildTabs()
        {
            var tabs = new TabControl { Dock = DockStyle.Fill, Padding = new Point(14, 5) };
            tabs.TabPages.Add(BuildOverview());
            tabs.TabPages.Add(BuildLogs());
            tabs.TabPages.Add(BuildBackups());
            tabs.TabPages.Add(BuildRemoteAccess());
            tabs.SelectedIndexChanged += delegate
            {
                if (tabs.SelectedIndex == 1) ShowLog();
                if (tabs.SelectedIndex == 2) RefreshBackups();
                if (tabs.SelectedIndex == 3) ShowRemoteAccess();
            };
            return tabs;
        }

        TabPage BuildOverview()
        {
            var page = new TabPage("Overview") { Padding = new Padding(14), BackColor = Color.White };
            var stack = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, AutoScroll = true };
            stack.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));

            var services = new GroupBox { Text = "Services", Dock = DockStyle.Fill, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(12, 8, 12, 10) };
            var grid = new TableLayoutPanel { Dock = DockStyle.Fill, AutoSize = true, ColumnCount = 6 };
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 26));
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 170));
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            grid.ColumnStyles.Add(new ColumnStyle(SizeType.AutoSize));
            foreach (var row in rows)
            {
                var r = row;
                var name = new Label { Text = r.Title, AutoSize = true, Font = new Font(Font, FontStyle.Bold), Anchor = AnchorStyles.Left };
                r.Dot.Anchor = AnchorStyles.Left;
                r.State.Anchor = AnchorStyles.Left;
                foreach (var b in new[] { r.Start, r.Stop, r.Restart }) { b.Margin = new Padding(4, 3, 0, 3); b.MinimumSize = new Size(78, 28); }
                r.Start.Click += delegate { RunControl("Starting " + r.Title, () => StartService(r.Name)); };
                r.Stop.Click += delegate
                {
                    if (Confirm("Stop " + r.Title + "? HHESMS won't be available until it's started again.")) RunControl("Stopping " + r.Title, () => StopService(r.Name));
                };
                r.Restart.Click += delegate { RunControl("Restarting " + r.Title, () => { StopService(r.Name); StartAll(); }); };
                grid.Controls.Add(r.Dot);
                grid.Controls.Add(name);
                grid.Controls.Add(r.State);
                grid.Controls.Add(r.Start);
                grid.Controls.Add(r.Stop);
                grid.Controls.Add(r.Restart);
            }
            services.Controls.Add(grid);

            health = new Label { AutoSize = true, Margin = new Padding(4, 10, 4, 4), Text = "App: checking..." };

            var actions = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Top, Margin = new Padding(0, 6, 0, 6) };
            actions.Controls.Add(MakeButton("Open HHESMS", delegate { OpenApp(); }, true));
            actions.Controls.Add(MakeButton("Restart everything", delegate
            {
                if (Confirm("Restart the database, app server and web server? HHESMS is unavailable for a minute.")) RunControl("Restarting everything", RestartAll);
            }, false));
            actions.Controls.Add(MakeButton("Install folder", delegate { OpenPath(install.Root); }, false));
            actions.Controls.Add(MakeButton("Certificate for devices", delegate
            {
                var cert = Path.Combine(install.Root, "certificate", "HHESMS-certificate.crt");
                if (File.Exists(cert)) Process.Start("explorer.exe", "/select,\"" + cert + "\"");
                else MessageBox.Show(this, "No certificate file yet (" + cert + ").", Text);
            }, false));

            var info = new GroupBox { Text = "This server", Dock = DockStyle.Fill, AutoSize = true, AutoSizeMode = AutoSizeMode.GrowAndShrink, Padding = new Padding(12, 8, 12, 10) };
            var infoGrid = new TableLayoutPanel { Dock = DockStyle.Fill, AutoSize = true, ColumnCount = 2 };
            infoGrid.ColumnStyles.Add(new ColumnStyle(SizeType.Absolute, 150));
            infoGrid.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));
            infoVersion = AddInfo(infoGrid, "HHESMS version");
            infoAddress = AddInfo(infoGrid, "Address");
            infoFolder = AddInfo(infoGrid, "Install folder");
            infoMongo = AddInfo(infoGrid, "MongoDB");
            infoDisk = AddInfo(infoGrid, "Free disk space");
            infoBackup = AddInfo(infoGrid, "Last backup");
            info.Controls.Add(infoGrid);

            stack.Controls.Add(services);
            stack.Controls.Add(health);
            stack.Controls.Add(actions);
            stack.Controls.Add(info);
            page.Controls.Add(stack);
            return page;
        }

        TabPage BuildLogs()
        {
            var page = new TabPage("Logs") { Padding = new Padding(10), BackColor = Color.White };
            var bar = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(0, 0, 0, 6) };
            logChoice = new ComboBox { DropDownStyle = ComboBoxStyle.DropDownList, Width = 230 };
            logChoice.Items.AddRange(new object[] { "App server (api.log)", "Web server (web.log)", "Setup (install.log)", "Backups (backup.log)" });
            logChoice.SelectedIndex = 0;
            logChoice.SelectedIndexChanged += delegate { shownLogLength = -1; ShowLog(); };
            follow = new CheckBox { Text = "Follow new lines", Checked = true, AutoSize = true, Margin = new Padding(12, 6, 3, 3) };
            bar.Controls.Add(logChoice);
            bar.Controls.Add(follow);
            bar.Controls.Add(MakeButton("Open in Notepad", delegate
            {
                var path = LogPath();
                if (File.Exists(path)) Process.Start("notepad.exe", "\"" + path + "\"");
            }, false));
            bar.Controls.Add(MakeButton("Logs folder", delegate { OpenPath(install.Logs); }, false));
            logText = new TextBox
            {
                Dock = DockStyle.Fill,
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Both,
                WordWrap = false,
                Font = new Font("Consolas", 9F),
                BackColor = Color.FromArgb(248, 249, 250),
            };
            page.Controls.Add(logText);
            page.Controls.Add(bar);
            return page;
        }

        TabPage BuildBackups()
        {
            var page = new TabPage("Backups") { Padding = new Padding(10), BackColor = Color.White };
            var top = new TableLayoutPanel { Dock = DockStyle.Top, AutoSize = true, ColumnCount = 1 };
            backupLast = new Label { AutoSize = true, Margin = new Padding(2, 2, 2, 6) };
            var bar = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Top };
            backupNow = MakeButton("Back up now", delegate { RunBackup(); }, true);
            bar.Controls.Add(backupNow);
            bar.Controls.Add(MakeButton("Backups folder", delegate { OpenPath(install.BackupDir); }, false));
            bar.Controls.Add(MakeButton("Refresh", delegate { RefreshBackups(); }, false));
            var note = new Label
            {
                AutoSize = true,
                MaximumSize = new Size(800, 0),
                ForeColor = Palette.Muted,
                Margin = new Padding(2, 6, 2, 6),
                Text = "Full backups (every record, plus every uploaded document and picture). The newest 4 are kept. " +
                       "Restoring one replaces everything in the database: see PRODUCTION.md 1.6.",
            };
            top.Controls.Add(backupLast);
            top.Controls.Add(bar);
            top.Controls.Add(note);

            backupList = new ListView { Dock = DockStyle.Fill, View = View.Details, FullRowSelect = true, HeaderStyle = ColumnHeaderStyle.Nonclickable };
            backupList.Columns.Add("Backup", 380);
            backupList.Columns.Add("Made", 160);
            backupList.Columns.Add("Size", 110, HorizontalAlignment.Right);
            backupOutput = new TextBox
            {
                Dock = DockStyle.Bottom,
                Height = 110,
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                Font = new Font("Consolas", 9F),
                Visible = false,
            };
            page.Controls.Add(backupList);
            page.Controls.Add(backupOutput);
            page.Controls.Add(top);
            return page;
        }

        static Label AddInfo(TableLayoutPanel grid, string caption)
        {
            grid.Controls.Add(new Label { Text = caption, AutoSize = true, ForeColor = Palette.Muted, Margin = new Padding(3, 4, 3, 4) });
            // Long values (a deep install folder) end in "..." instead of widening the window.
            var value = new Label { AutoSize = false, Dock = DockStyle.Fill, Height = 22, AutoEllipsis = true, Margin = new Padding(3, 4, 3, 0), Text = "-" };
            grid.Controls.Add(value);
            return value;
        }

        static Button MakeButton(string text, EventHandler onClick, bool primary)
        {
            var button = new Button { Text = text, AutoSize = true, MinimumSize = new Size(110, 30), Margin = new Padding(0, 3, 8, 3), Padding = new Padding(8, 0, 8, 0) };
            if (primary)
            {
                button.BackColor = Palette.Brand;
                button.ForeColor = Color.White;
                button.FlatStyle = FlatStyle.Flat;
                button.FlatAppearance.BorderSize = 0;
            }
            button.Click += onClick;
            return button;
        }

        void BuildTray()
        {
            tray.Icon = Icon ?? SystemIcons.Application;
            tray.Text = "HHESMS Server Manager";
            tray.Visible = true;
            var menu = new ContextMenuStrip();
            menu.Items.Add("Open Server Manager", null, delegate { ShowFromTray(); });
            menu.Items.Add("Open HHESMS", null, delegate { OpenApp(); });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Restart everything", null, delegate
            {
                ShowFromTray();
                if (Confirm("Restart the database, app server and web server? HHESMS is unavailable for a minute.")) RunControl("Restarting everything", RestartAll);
            });
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Exit", null, delegate { exiting = true; Close(); });
            tray.ContextMenuStrip = menu;
            tray.DoubleClick += delegate { ShowFromTray(); };
            tray.BalloonTipClicked += delegate { ShowFromTray(); };
        }

        /* ---------- window / tray ---------- */

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            // Closing the window keeps watching from the tray; Exit (tray menu) really quits.
            if (!exiting && e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                HideToTray();
                return;
            }
            tray.Visible = false;
            base.OnFormClosing(e);
        }

        void HideToTray()
        {
            Hide();
            if (!toldAboutTray)
            {
                toldAboutTray = true;
                tray.ShowBalloonTip(4000, "Still watching HHESMS", "The Server Manager keeps running here and warns you if something stops. Right-click for Exit.", ToolTipIcon.Info);
            }
        }

        void ShowFromTray()
        {
            Show();
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
        }

        /* ---------- status ---------- */

        void RefreshAll()
        {
            var problems = new List<string>();
            foreach (var row in rows)
            {
                ServiceControllerStatus? status = null;
                try
                {
                    using (var sc = new ServiceController(row.Name)) status = sc.Status;
                    row.Installed = true;
                }
                catch (InvalidOperationException) { row.Installed = false; }

                if (!row.Installed)
                {
                    row.Dot.DotColor = Palette.Off;
                    row.State.Text = "Not installed";
                    problems.Add(row.Title + " isn't installed");
                }
                else
                {
                    row.State.Text = Describe(status.Value);
                    row.Dot.DotColor = status == ServiceControllerStatus.Running ? Palette.Good
                        : status == ServiceControllerStatus.Stopped ? Palette.Bad : Palette.Busy;
                    if (status != ServiceControllerStatus.Running) problems.Add(row.Title + " is " + Describe(status.Value).ToLowerInvariant());
                    // Warn from the tray when a running service stops, unless this window is the one stopping it.
                    if (!busy && row.Last == ServiceControllerStatus.Running && status == ServiceControllerStatus.Stopped)
                        tray.ShowBalloonTip(8000, "HHESMS: " + row.Title + " stopped", "Open the Server Manager to start it again or look at its log.", ToolTipIcon.Warning);
                }
                row.Last = status;
                row.Start.Enabled = !busy && row.Installed && status == ServiceControllerStatus.Stopped;
                row.Stop.Enabled = !busy && row.Installed && status == ServiceControllerStatus.Running;
                row.Restart.Enabled = !busy && row.Installed && status == ServiceControllerStatus.Running;
            }

            if (busy)
            {
                SetOverall("Working...", Palette.Busy);
            }
            else if (problems.Count == 0 && lastHealthy == true)
            {
                SetOverall("All running", Palette.Good);
            }
            else if (problems.Count == 0 && lastHealthy == null)
            {
                SetOverall("Checking...", Palette.Off);
            }
            else
            {
                SetOverall("Needs attention", Palette.Bad);
            }
            tray.Text = Truncate("HHESMS: " + (problems.Count == 0 ? (lastHealthy == false ? "app not answering" : "all running") : problems[0]), 63);
            CheckHealth();
            if (follow != null && follow.Checked) ShowLog();
        }

        void SetOverall(string text, Color color)
        {
            overall.Text = text;
            overall.BackColor = color;
        }

        static string Describe(ServiceControllerStatus status)
        {
            switch (status)
            {
                case ServiceControllerStatus.Running: return "Running";
                case ServiceControllerStatus.Stopped: return "Stopped";
                case ServiceControllerStatus.StartPending: return "Starting";
                case ServiceControllerStatus.StopPending: return "Stopping";
                default: return status.ToString();
            }
        }

        /// <summary>Asks the app server's /api/health (from this PC, as Caddy does), off the window's thread.</summary>
        void CheckHealth()
        {
            if (Interlocked.Exchange(ref healthChecking, 1) == 1) return;
            var url = "http://127.0.0.1:" + install.Port + "/api/health";
            ThreadPool.QueueUserWorkItem(delegate
            {
                bool ok = false;
                string text;
                try
                {
                    var request = (HttpWebRequest)WebRequest.Create(url);
                    request.Timeout = 4000;
                    request.Proxy = null;
                    using (var response = (HttpWebResponse)request.GetResponse())
                    using (var reader = new StreamReader(response.GetResponseStream()))
                    {
                        var body = reader.ReadToEnd();
                        ok = body.Contains("\"connected\"");
                        text = ok ? "App: answering, database connected" : "App: answering, but the database isn't connected";
                    }
                }
                catch (WebException error)
                {
                    var response = error.Response as HttpWebResponse;
                    text = response != null && (int)response.StatusCode == 503
                        ? "App: answering, but it can't reach the database"
                        : "App: not answering (" + error.Status + ")";
                }
                catch (Exception error) { text = "App: not answering (" + error.Message + ")"; }
                try
                {
                    BeginInvoke((Action)delegate
                    {
                        lastHealthy = ok;
                        health.Text = text;
                        health.ForeColor = ok ? Palette.Good : Palette.Bad;
                    });
                }
                catch (InvalidOperationException) { }
                Interlocked.Exchange(ref healthChecking, 0);
            });
        }

        void RefreshInfo()
        {
            install.Reload();
            var version = install.Get("Version");
            infoVersion.Text = version.Length > 0 ? version : "-";
            var addresses = new[] { install.Get("Address"), install.Get("TailscaleAddress") }.Where(a => a.Length > 0).Select(a => "https://" + a);
            infoAddress.Text = string.Join("   ", addresses.ToArray());
            if (infoAddress.Text.Length == 0) infoAddress.Text = install.ClientUrl.Length > 0 ? install.ClientUrl : "-";
            infoFolder.Text = install.Root;
            infoMongo.Text = MongoVersion();
            try
            {
                var drive = new DriveInfo(Path.GetPathRoot(install.Root));
                var backupRoot = Path.GetPathRoot(install.BackupDir);
                var text = string.Format("{0}  {1:N1} GB free", drive.Name, drive.AvailableFreeSpace / 1073741824.0);
                if (!string.IsNullOrEmpty(backupRoot) && !string.Equals(backupRoot, drive.Name, StringComparison.OrdinalIgnoreCase) && Directory.Exists(backupRoot))
                {
                    var backups = new DriveInfo(backupRoot);
                    text += string.Format("   (backups) {0}  {1:N1} GB free", backups.Name, backups.AvailableFreeSpace / 1073741824.0);
                }
                infoDisk.Text = text;
            }
            catch (Exception) { infoDisk.Text = "-"; }
            infoBackup.Text = LastBackupLine();
            summary.Text = "Version " + infoVersion.Text + "   " + install.AppUrl;
        }

        static string MongoVersion()
        {
            try
            {
                using (var key = Registry.LocalMachine.OpenSubKey(@"SYSTEM\CurrentControlSet\Services\MongoDB"))
                {
                    if (key == null) return "Not installed";
                    var image = (key.GetValue("ImagePath") as string ?? "").Trim();
                    var exe = image.StartsWith("\"") ? image.Substring(1, image.IndexOf('"', 1) - 1) : image.Split(' ')[0];
                    var info = FileVersionInfo.GetVersionInfo(exe);
                    return (info.ProductVersion ?? info.FileVersion ?? "installed") + "   (" + Path.GetDirectoryName(exe) + ")";
                }
            }
            catch (Exception) { return "installed"; }
        }

        string LastBackupLine()
        {
            var log = Path.Combine(install.BackupDir, "backup.log");
            if (!File.Exists(log)) return "None yet";
            var last = ReadTail(log, 4096).Split('\n').Select(l => l.Trim()).Where(l => l.Length > 0).LastOrDefault();
            return last ?? "None yet";
        }

        /* ---------- logs ---------- */

        string LogPath()
        {
            switch (logChoice == null ? 0 : logChoice.SelectedIndex)
            {
                case 1: return Path.Combine(install.Logs, "web.log");
                case 2: return Path.Combine(install.Logs, "install.log");
                case 3: return Path.Combine(install.BackupDir, "backup.log");
                default: return Path.Combine(install.Logs, "api.log");
            }
        }

        void ShowLog()
        {
            if (logText == null) return;
            var path = LogPath();
            long length = File.Exists(path) ? new FileInfo(path).Length : -2;
            if (path == shownLogPath && length == shownLogLength) return;
            shownLogPath = path;
            shownLogLength = length;
            logText.Text = length == -2 ? "(" + path + " doesn't exist yet)" : ReadTail(path, 200 * 1024).Replace("\r\n", "\n").Replace("\n", "\r\n");
            logText.SelectionStart = logText.TextLength;
            logText.ScrollToCaret();
        }

        /// <summary>The last `bytes` of a file that another program is still writing to.</summary>
        static string ReadTail(string path, int bytes)
        {
            try
            {
                using (var stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
                {
                    var start = Math.Max(0, stream.Length - bytes);
                    stream.Seek(start, SeekOrigin.Begin);
                    using (var reader = new StreamReader(stream, Encoding.UTF8))
                    {
                        var text = reader.ReadToEnd();
                        if (start > 0)
                        {
                            var firstBreak = text.IndexOf('\n');
                            if (firstBreak >= 0) text = text.Substring(firstBreak + 1);
                        }
                        return text;
                    }
                }
            }
            catch (Exception error) { return "(Couldn't read " + path + ": " + error.Message + ")"; }
        }

        /* ---------- backups ---------- */

        void RefreshBackups()
        {
            if (backupList == null) return;
            backupList.Items.Clear();
            var dir = install.BackupDir;
            if (Directory.Exists(dir))
            {
                foreach (var file in new DirectoryInfo(dir).GetFiles("hhesms-*.archive.gz").OrderByDescending(f => f.Name))
                {
                    var item = new ListViewItem(file.Name);
                    item.SubItems.Add(file.LastWriteTime.ToString("yyyy-MM-dd HH:mm"));
                    item.SubItems.Add(FormatSize(file.Length));
                    backupList.Items.Add(item);
                }
            }
            var weekly = !string.Equals(install.Get("WeeklyBackup"), "False", StringComparison.OrdinalIgnoreCase);
            var day = install.Get("BackupDay").Length > 0 ? install.Get("BackupDay") : "Sunday";
            var time = install.Get("BackupTime").Length > 0 ? install.Get("BackupTime") : "02:00";
            backupLast.Text = "Backups folder: " + dir + "\r\n" +
                (weekly ? "Automatic: every " + day + " at " + time + " (if the PC is off then, at its next start)" : "Automatic: off - only Back up now") +
                "\r\nLast run: " + LastBackupLine();
            if (infoBackup != null) infoBackup.Text = LastBackupLine();
        }

        void RunBackup()
        {
            var script = Path.Combine(install.Root, "backend", "scripts", "backup-database.ps1");
            if (!File.Exists(script)) { MessageBox.Show(this, "The backup script isn't there: " + script, Text); return; }
            var arguments = "-NoProfile -ExecutionPolicy Bypass -File \"" + script + "\" -BackupDir \"" + install.BackupDir + "\"";
            if (install.Get("CopyDir").Length > 0) arguments += " -CopyDir \"" + install.Get("CopyDir") + "\"";
            if (install.Get("MongoDump").Length > 0) arguments += " -MongoDump \"" + install.Get("MongoDump") + "\"";

            backupNow.Enabled = false;
            backupNow.Text = "Backing up...";
            backupOutput.Visible = true;
            backupOutput.Text = "";
            var info = new ProcessStartInfo("powershell.exe", arguments)
            {
                UseShellExecute = false,
                CreateNoWindow = true,
                RedirectStandardOutput = true,
                RedirectStandardError = true,
            };
            var process = new Process { StartInfo = info, EnableRaisingEvents = true };
            DataReceivedEventHandler append = (s, e) =>
            {
                if (e.Data == null) return;
                try { BeginInvoke((Action)delegate { backupOutput.AppendText(e.Data + "\r\n"); }); } catch (InvalidOperationException) { }
            };
            process.OutputDataReceived += append;
            process.ErrorDataReceived += append;
            process.Exited += delegate
            {
                var code = process.ExitCode;
                try
                {
                    BeginInvoke((Action)delegate
                    {
                        backupNow.Enabled = true;
                        backupNow.Text = "Back up now";
                        RefreshBackups();
                        if (code != 0) MessageBox.Show(this, "The backup failed - see the lines below the list, and backup.log.", Text, MessageBoxButtons.OK, MessageBoxIcon.Error);
                    });
                }
                catch (InvalidOperationException) { }
            };
            process.Start();
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
        }

        static string FormatSize(long bytes)
        {
            if (bytes >= 1L << 30) return string.Format("{0:N2} GB", bytes / 1073741824.0);
            if (bytes >= 1L << 20) return string.Format("{0:N1} MB", bytes / 1048576.0);
            return string.Format("{0:N0} KB", bytes / 1024.0);
        }

        /* ---------- remote access (Tailscale) ---------- */

        TabPage BuildRemoteAccess()
        {
            var page = new TabPage("Remote access") { Padding = new Padding(14), BackColor = Color.White };
            var stack = new TableLayoutPanel { Dock = DockStyle.Top, AutoSize = true, ColumnCount = 1 };
            stack.ColumnStyles.Add(new ColumnStyle(SizeType.Percent, 100));

            var intro = new Label
            {
                AutoSize = true,
                MaximumSize = new Size(780, 0),
                Margin = new Padding(2, 0, 2, 10),
                Text = "Optional. Lets people use the system from outside the local network through Tailscale, a private network: " +
                       "only devices signed in to your Tailscale network can reach it, and nothing is opened to the internet. " +
                       "Install Tailscale on this PC and sign in first (PRODUCTION.md 5.1). The biometric devices and the " +
                       "local network address work the same either way.",
            };
            tsStatus = new Label { AutoSize = true, Margin = new Padding(2, 2, 2, 2), Text = "Tailscale on this PC: checking..." };
            tsCurrent = new Label { AutoSize = true, Margin = new Padding(2, 2, 2, 12), Font = new Font(Font, FontStyle.Bold) };

            var field = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Top, WrapContents = false };
            field.Controls.Add(new Label { Text = "Tailscale address or name:", AutoSize = true, Margin = new Padding(2, 8, 6, 3) });
            tsAddress = new TextBox { Width = 320, Margin = new Padding(0, 4, 8, 3) };
            field.Controls.Add(tsAddress);
            tsUseIp = MakeButton("Use its IP", delegate { if (detectedIp != null) tsAddress.Text = detectedIp; }, false);
            tsUseName = MakeButton("Use its name", delegate { if (detectedName != null) tsAddress.Text = detectedName; }, false);
            field.Controls.Add(tsUseIp);
            field.Controls.Add(tsUseName);

            var hint = new Label
            {
                AutoSize = true,
                MaximumSize = new Size(780, 0),
                ForeColor = Palette.Muted,
                Margin = new Padding(2, 4, 2, 10),
                Text = "The IP (100.x.y.z) is simplest; devices then need the certificate installed, as on the local network. " +
                       "The name (....ts.net) needs no certificate, once MagicDNS and HTTPS Certificates are on in Tailscale's " +
                       "admin console (PRODUCTION.md 5.2). Applying restarts the app and web servers (about half a minute).",
            };

            var bar = new FlowLayoutPanel { AutoSize = true, Dock = DockStyle.Top };
            tsApply = MakeButton("Apply", delegate { ApplyTailscale(tsAddress.Text.Trim()); }, true);
            tsOff = MakeButton("Turn off", delegate
            {
                if (Confirm("Turn off remote access? People outside the local network won't reach the system any more.")) ApplyTailscale("");
            }, false);
            bar.Controls.Add(tsApply);
            bar.Controls.Add(tsOff);

            stack.Controls.Add(intro);
            stack.Controls.Add(tsStatus);
            stack.Controls.Add(tsCurrent);
            stack.Controls.Add(field);
            stack.Controls.Add(hint);
            stack.Controls.Add(bar);

            tsOutput = new TextBox
            {
                Dock = DockStyle.Fill,
                Multiline = true,
                ReadOnly = true,
                ScrollBars = ScrollBars.Vertical,
                Font = new Font("Consolas", 9F),
                BackColor = Color.FromArgb(248, 249, 250),
                Visible = false,
            };
            page.Controls.Add(tsOutput);
            page.Controls.Add(stack);
            return page;
        }

        void ShowRemoteAccess()
        {
            install.Reload();
            var current = install.Get("TailscaleAddress");
            tsCurrent.Text = current.Length > 0 ? "On:  https://" + current : "Off: the system is only reachable on the local network.";
            tsCurrent.ForeColor = current.Length > 0 ? Palette.Good : Palette.Muted;
            if (tsAddress.Text.Length == 0) tsAddress.Text = current;
            tsOff.Enabled = !busy && current.Length > 0;
            tsApply.Enabled = !busy;
            DetectTailscale();
        }

        /// <summary>Whether Tailscale runs on this PC, and its address and name (off the window's thread).</summary>
        void DetectTailscale()
        {
            ThreadPool.QueueUserWorkItem(delegate
            {
                string ip = null, name = null, text;
                try
                {
                    foreach (var nic in NetworkInterface.GetAllNetworkInterfaces())
                    {
                        if (nic.OperationalStatus != OperationalStatus.Up) continue;
                        if (nic.Name.IndexOf("Tailscale", StringComparison.OrdinalIgnoreCase) < 0 &&
                            nic.Description.IndexOf("Tailscale", StringComparison.OrdinalIgnoreCase) < 0) continue;
                        foreach (var address in nic.GetIPProperties().UnicastAddresses)
                            if (address.Address.AddressFamily == AddressFamily.InterNetwork) ip = address.Address.ToString();
                    }
                }
                catch (Exception) { }

                var exe = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Tailscale", "tailscale.exe");
                var installed = File.Exists(exe);
                if (installed)
                {
                    try
                    {
                        var info = new ProcessStartInfo(exe, "status --json") { UseShellExecute = false, CreateNoWindow = true, RedirectStandardOutput = true };
                        using (var process = Process.Start(info))
                        {
                            var json = process.StandardOutput.ReadToEnd();
                            process.WaitForExit(5000);
                            var match = Regex.Match(json, "\"Self\"\\s*:\\s*\\{[^}]*?\"DNSName\"\\s*:\\s*\"([^\"]+)\"");
                            if (match.Success) name = match.Groups[1].Value.TrimEnd('.');
                            if (name != null && name.Length == 0) name = null;
                        }
                    }
                    catch (Exception) { }
                }

                if (ip != null) text = "Tailscale on this PC: connected - " + ip + (name != null ? "   (" + name + ")" : "");
                else if (installed) text = "Tailscale on this PC: installed, but not connected - open it and sign in.";
                else text = "Tailscale on this PC: not installed (tailscale.com/download, then PRODUCTION.md 5.1).";
                try
                {
                    BeginInvoke((Action)delegate
                    {
                        detectedIp = ip;
                        detectedName = name;
                        tsStatus.Text = text;
                        tsStatus.ForeColor = ip != null ? Palette.Good : Palette.Bad;
                        tsUseIp.Enabled = ip != null;
                        tsUseName.Enabled = name != null;
                    });
                }
                catch (InvalidOperationException) { }
            });
        }

        static readonly Regex HostName = new Regex(@"^(?=.{1,253}$)[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$");

        /// <summary>A plain IPv4 address or a host name (with any https:// or trailing / taken off), or null.</summary>
        static string CleanAddress(string text)
        {
            var value = text.Trim();
            if (value.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) value = value.Substring(8);
            else if (value.StartsWith("http://", StringComparison.OrdinalIgnoreCase)) value = value.Substring(7);
            value = value.TrimEnd('/');
            IPAddress ip;
            if (Regex.IsMatch(value, @"^[\d.]+$"))
                return IPAddress.TryParse(value, out ip) && value.Split('.').Length == 4 ? ip.ToString() : null; // digits only: must be a real IPv4
            if (IPAddress.TryParse(value, out ip)) return null; // IPv6 and the like: not used here
            return HostName.IsMatch(value) ? value.ToLowerInvariant() : null;
        }

        /// <summary>
        /// Sets (or, with "", removes) the Tailscale address: runs the installed setup script's database
        /// (CLIENT_URL in backend\.env), services (the Caddyfile, then a restart) and firewall steps with
        /// it, and only then records it in hhesms.ini. If a step fails, the previous address is put back.
        /// </summary>
        void ApplyTailscale(string typed)
        {
            if (busy) return;
            var address = typed.Length == 0 ? "" : CleanAddress(typed);
            if (address == null)
            {
                MessageBox.Show(this, "\"" + typed + "\" isn't an address: enter Tailscale's 100.x.y.z IP, or a name like hhesms-server.your-tailnet.ts.net.", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            install.Reload();
            if (address.Length > 0 && string.Equals(address, install.Get("Address"), StringComparison.OrdinalIgnoreCase))
            {
                MessageBox.Show(this, "That's this server's local network address already. Enter its Tailscale address.", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }
            if (address.Length > 0 && detectedIp == null &&
                !Confirm("Tailscale doesn't seem to be connected on this PC, so the firewall can't be opened for it yet. Apply anyway?"))
                return;

            var script = Path.Combine(install.Root, "installer", "Install-HHESMS.ps1");
            if (!File.Exists(script)) { MessageBox.Show(this, "The setup script isn't there: " + script, Text); return; }
            var previous = install.Get("TailscaleAddress");

            busy = true;
            RefreshAll();
            tsApply.Enabled = tsOff.Enabled = false;
            tsAddress.Text = address;
            tsOutput.Visible = true;
            tsOutput.Text = "";
            ThreadPool.QueueUserWorkItem(delegate
            {
                var ok = RunSteps(script, address);
                var restored = false;
                if (!ok)
                {
                    Post("\r\nPutting the previous setting back...");
                    restored = RunSteps(script, previous);
                }
                if (ok) WriteIni("TailscaleAddress", address);
                try
                {
                    BeginInvoke((Action)delegate
                    {
                        busy = false;
                        lastHealthy = null;
                        RefreshAll();
                        RefreshInfo();
                        ShowRemoteAccess();
                        if (ok)
                            MessageBox.Show(this, address.Length > 0
                                ? "Remote access is on: devices signed in to your Tailscale network can open https://" + address
                                : "Remote access is off.", Text, MessageBoxButtons.OK, MessageBoxIcon.Information);
                        else
                            MessageBox.Show(this, "That didn't work" + (restored ? ", so the previous setting was put back" : "") +
                                ". The lines below (and the Logs tab, Setup) say why.", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    });
                }
                catch (InvalidOperationException) { }
            });
        }

        void Post(string line)
        {
            try { BeginInvoke((Action)delegate { tsOutput.AppendText(line + "\r\n"); }); } catch (InvalidOperationException) { }
        }

        /// <summary>The installed setup script's steps that depend on the addresses, with this Tailscale address.</summary>
        bool RunSteps(string script, string tailscale)
        {
            var settings = Path.Combine(Path.GetTempPath(), "hhesms-remote-access-" + Guid.NewGuid().ToString("N") + ".json");
            var json = "{" +
                Json("InstallDir", install.Root) + "," + Json("SourceDir", install.Root) + ",\"Upgrade\":true," +
                Json("Address", install.Get("Address")) + "," + Json("TailscaleAddress", tailscale) + "," +
                Json("DeviceAddresses", install.Get("DeviceAddresses")) + "," + Json("BackupDir", install.Get("BackupDir")) + "," +
                Json("CopyDir", install.Get("CopyDir")) + ",\"WeeklyBackup\":" +
                (string.Equals(install.Get("WeeklyBackup"), "False", StringComparison.OrdinalIgnoreCase) ? "false" : "true") + "}";
            File.WriteAllText(settings, json, new UTF8Encoding(false));
            try
            {
                foreach (var step in new[] { "database", "services", "firewall" })
                {
                    var info = new ProcessStartInfo("powershell.exe",
                        "-NoProfile -ExecutionPolicy Bypass -File \"" + script + "\" -Settings \"" + settings + "\" -Step " + step)
                    {
                        UseShellExecute = false,
                        CreateNoWindow = true,
                        RedirectStandardOutput = true,
                        RedirectStandardError = true,
                    };
                    using (var process = new Process { StartInfo = info })
                    {
                        process.OutputDataReceived += (s, e) => { if (e.Data != null) Post(e.Data); };
                        process.ErrorDataReceived += (s, e) => { if (e.Data != null) Post(e.Data); };
                        process.Start();
                        process.BeginOutputReadLine();
                        process.BeginErrorReadLine();
                        process.WaitForExit();
                        if (process.ExitCode != 0) return false;
                    }
                }
                return true;
            }
            finally
            {
                try { File.Delete(settings); } catch (IOException) { }
            }
        }

        static string Json(string key, string value)
        {
            return "\"" + key + "\":\"" + (value ?? "").Replace("\\", "\\\\").Replace("\"", "\\\"") + "\"";
        }

        /// <summary>Sets one key=value line of hhesms.ini, keeping the others.</summary>
        void WriteIni(string key, string value)
        {
            var path = Path.Combine(install.Root, "hhesms.ini");
            var lines = File.Exists(path) ? new List<string>(File.ReadAllLines(path, Encoding.UTF8)) : new List<string> { "[HHESMS]" };
            var index = lines.FindIndex(l => l.StartsWith(key + "=", StringComparison.OrdinalIgnoreCase));
            if (index >= 0) lines[index] = key + "=" + value;
            else lines.Add(key + "=" + value);
            File.WriteAllText(path, string.Join("\r\n", lines.ToArray()), new UTF8Encoding(false));
        }

        /* ---------- controlling services ---------- */

        static readonly TimeSpan Wait = TimeSpan.FromSeconds(90);

        /// <summary>Runs a start/stop off the window's thread, with the buttons disabled meanwhile.</summary>
        void RunControl(string what, Action action)
        {
            if (busy) return;
            busy = true;
            RefreshAll();
            health.Text = what + "...";
            health.ForeColor = Palette.Busy;
            ThreadPool.QueueUserWorkItem(delegate
            {
                string error = null;
                try { action(); }
                catch (Exception e) { error = e.InnerException != null ? e.InnerException.Message : e.Message; }
                try
                {
                    BeginInvoke((Action)delegate
                    {
                        busy = false;
                        lastHealthy = null;
                        RefreshAll();
                        if (error != null) MessageBox.Show(this, what + " didn't finish: " + error + "\r\n\r\nThe Logs tab may say why.", Text, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                    });
                }
                catch (InvalidOperationException) { }
            });
        }

        static void StartService(string name)
        {
            using (var sc = new ServiceController(name))
            {
                if (sc.Status == ServiceControllerStatus.Running) return;
                if (sc.Status != ServiceControllerStatus.StartPending) sc.Start(); // Windows starts what it depends on first
                sc.WaitForStatus(ServiceControllerStatus.Running, Wait);
            }
        }

        static void StopService(string name)
        {
            using (var sc = new ServiceController(name))
            {
                // What depends on it goes first (the web server on the app server, which is on MongoDB).
                foreach (var dependent in sc.DependentServices) StopService(dependent.ServiceName);
                sc.Refresh();
                if (sc.Status == ServiceControllerStatus.Stopped) return;
                if (sc.Status != ServiceControllerStatus.StopPending) sc.Stop();
                sc.WaitForStatus(ServiceControllerStatus.Stopped, Wait);
            }
        }

        void StartAll()
        {
            foreach (var row in rows) if (row.Installed) StartService(row.Name);
        }

        void RestartAll()
        {
            StopService("MongoDB");
            StartAll();
        }

        /* ---------- small helpers ---------- */

        bool Confirm(string question)
        {
            return MessageBox.Show(this, question, Text, MessageBoxButtons.OKCancel, MessageBoxIcon.Question) == DialogResult.OK;
        }

        /// <summary>Opens HHESMS in the browser, at the install's address as it is now.</summary>
        void OpenApp()
        {
            install.Reload();
            var url = install.AppUrl;
            if (url.Length == 0)
                MessageBox.Show(this, "No server address is recorded yet (" + Path.Combine(install.Root, "hhesms.ini") + "). Run the setup to finish installing.", Text);
            else OpenUrl(url);
        }

        void OpenUrl(string url)
        {
            try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
            catch (Exception error) { MessageBox.Show(this, "Couldn't open " + url + ": " + error.Message, Text); }
        }

        void OpenPath(string path)
        {
            if (Directory.Exists(path)) Process.Start("explorer.exe", "\"" + path + "\"");
            else MessageBox.Show(this, path + " doesn't exist yet.", Text);
        }

        static string Truncate(string text, int max) { return text.Length <= max ? text : text.Substring(0, max - 1); }
    }
}
