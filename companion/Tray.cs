using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;

[assembly:System.Reflection.AssemblyTitle("brine companion")]
[assembly:System.Reflection.AssemblyVersion("1.0.1.0")]

internal sealed class Tray : ApplicationContext {
    const string Title = "brine companion";
    static readonly string Root = AppDomain.CurrentDomain.BaseDirectory;
    static readonly string State = Path.Combine(Environment.GetEnvironmentVariable("LOCALAPPDATA"),"brine","companion");
    static readonly string Config = Path.Combine(State,"settings.json");
    static readonly JavaScriptSerializer Json = new JavaScriptSerializer();
    sealed class Settings {
        public string[] folders = new string[0];
        public bool codex = false;
        public int contextConsent = 0;
    }
    readonly Settings settings;
    readonly NotifyIcon icon = new NotifyIcon();
    readonly ToolStripMenuItem status = new ToolStripMenuItem("Starting…");
    readonly ToolStripMenuItem codex = new ToolStripMenuItem("Use Codex for commands and questions");
    readonly ToolStripMenuItem custom = new ToolStripMenuItem("Custom packs");
    readonly System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer { Interval=500 };
    readonly EventWaitHandle stop;
    Process host;
    volatile string latest;

    [STAThread]
    static int Main(string[] args) {
        Application.EnableVisualStyles();
        // A disposable installer check must never stop the player's installed copy.
        string instance;
        using(var hash=SHA256.Create()){
            instance=@"Local\BrinePackCompanion-"+BitConverter.ToString(
                hash.ComputeHash(Encoding.UTF8.GetBytes(Root.ToUpperInvariant())));
        }
        bool first;
        using(var mutex=new Mutex(true,instance,out first))
        using(var done=new EventWaitHandle(false,EventResetMode.AutoReset,instance+"-Stop")){
            if(args.Contains("--stop")){
                if(first)return 0;
                done.Set();
                try{return mutex.WaitOne(15000)?0:1;}catch(AbandonedMutexException){return 0;}
            }
            if(!first){
                if(!args.Contains("--login"))MessageBox.Show("brine is already running. Look for its icon by the clock.",Title);
                return 0;
            }
            try{
                Directory.CreateDirectory(State);
                using(var tray=new Tray(done))Application.Run(tray);
                return 0;
            }catch(Exception e){
                MessageBox.Show("Could not start brine. "+e.Message,Title);
                return 1;
            }finally{mutex.ReleaseMutex();}
        }
    }

    Tray(EventWaitHandle done) {
        stop=done;
        settings=File.Exists(Config)?Json.Deserialize<Settings>(File.ReadAllText(Config)):new Settings();
        // An older opt-in covered questions only, without the player snapshot.
        if(settings.contextConsent!=1)settings.codex=false;
        var menu=new ContextMenuStrip();
        status.Enabled=false;
        menu.Items.Add(status);
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Open client jars",null,(s,e)=>Open("Clients"));
        menu.Items.Add("Add a pack folder…",null,Add);
        menu.Items.Add(custom);
        menu.Items.Add(codex);
        codex.Click+=ToggleCodex;
        menu.Items.Add("How to play",null,(s,e)=>Open("Getting started.txt"));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Restart listener",null,(s,e)=>Restart());
        menu.Items.Add("Quit brine",null,(s,e)=>ExitThread());
        icon.ContextMenuStrip=menu;
        icon.Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        icon.Text=Title;
        icon.DoubleClick+=(s,e)=>Open("Getting started.txt");
        icon.Visible=true;
        timer.Tick+=(s,e)=>{
            if(stop.WaitOne(0)){ExitThread();return;}
            status.Text=host==null || host.HasExited?"Stopped. Choose Restart listener":latest;
            icon.Text=Title+" • "+status.Text;
        };
        Restart();
        timer.Start();
    }

    static void Open(string name){
        Process.Start(new ProcessStartInfo(Path.Combine(Root,name)){ UseShellExecute=true });
    }
    void Add(object sender,EventArgs args){
        using(var select=new FolderBrowserDialog { Description="Choose the trusted game folder containing mods", ShowNewFolderButton=false }){
            if(select.ShowDialog()!=DialogResult.OK)return;
            string path=select.SelectedPath;
            if(path.StartsWith(@"\\") || !Directory.Exists(Path.Combine(path,"mods"))){
                MessageBox.Show("Select a local game folder that contains a mods folder.",Title);return;
            }
            settings.folders=settings.folders.Concat(new[]{path}).Distinct(StringComparer.OrdinalIgnoreCase).ToArray();
            Restart();
        }
    }
    void ToggleCodex(object sender,EventArgs args){
        if(!settings.codex){
            if(MessageBox.Show("Use your own signed-in Codex CLI? Enabling this sends gameplay requests and context to Codex, including inventory, equipment, position, nearby targets and quest details. It uses your account allowance. Voice transcription stays on this PC.",Title,MessageBoxButtons.YesNo)!=DialogResult.Yes)return;
            var paths=(Environment.GetEnvironmentVariable("PATH")??"").Split(';').Select(p=>p.Trim().Trim('"'));
            if(!paths.Any(p=>Path.IsPathRooted(p) && File.Exists(Path.Combine(p,"codex.exe")))){
                MessageBox.Show("Install and sign in to the Codex CLI first. Restart brine when codex.exe is on your PATH. Local commands are still available.",Title);
                return;
            }
        }
        settings.codex=!settings.codex;
        settings.contextConsent=settings.codex?1:0;
        Restart();
    }
    void Restart(){
        CloseHost();
        codex.Checked=settings.codex;
        custom.DropDownItems.Clear();
        custom.Enabled=settings.folders.Length!=0;
        foreach(var path in settings.folders){
            custom.DropDownItems.Add("Forget "+path.Replace("&","&&"),null,(s,e)=>{
                settings.folders=settings.folders.Where(item=>item!=path).ToArray();
                Restart();
            });
        }
        File.WriteAllText(Config+".tmp",Json.Serialize(settings),new UTF8Encoding(false));
        if(File.Exists(Config))File.Replace(Config+".tmp",Config,null);
        else File.Move(Config+".tmp",Config);
        latest="Starting…";
        var start=new ProcessStartInfo(Path.Combine(Root,"node.exe"),"companion/desktop.mjs \""+Config+"\""){
            UseShellExecute=false,WorkingDirectory=Root,CreateNoWindow=true,
            RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true
        };
        foreach(var name in new[]{"NODE_OPTIONS","NODE_PATH","BRINE_HISTORY_DIR","BRINE_REVISION_FILE"})
            start.EnvironmentVariables.Remove(name);
        start.EnvironmentVariables["BRINE_VOICE_STATE"]=Path.Combine(State,"profiles");
        // Load the bundled campaign tools only, never inherited developer paths.
        start.EnvironmentVariables["QUEST_ATLAS_ROOT"]=Path.Combine(Root,"modules","quest-atlas");
        start.EnvironmentVariables["MODPACK_TOOLKIT_ROOT"]=Path.Combine(Root,"modules","modpack-toolkit");
        host=new Process{StartInfo=start};
        host.OutputDataReceived+=(s,e)=>{if(e.Data!=null && e.Data.Length<=42)latest=e.Data;};
        host.Start();
        host.BeginOutputReadLine();
        host.BeginErrorReadLine();
    }
    void CloseHost(){
        if(host==null)return;
        if(!host.HasExited){
            try{host.StandardInput.Close();}catch(IOException){}
            if(!host.WaitForExit(6000) && !host.HasExited)host.Kill();
        }
        host.Dispose();
        host=null;
    }
    protected override void ExitThreadCore(){
        timer.Stop();
        icon.Visible=false;
        CloseHost();
        icon.Dispose();
        base.ExitThreadCore();
    }
}
