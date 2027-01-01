using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Diagnostics;
using System.Text;
using System.Linq;
using System.Runtime.InteropServices;
using System.Speech.AudioFormat;
using System.Speech.Recognition;
using System.Speech.Synthesis;
using System.Threading;

namespace Brine.Voice
{
    // One bounded PCM buffer per deliberate press. The wave device is closed
    // before recognition starts. Local Whisper receives audio through an in-memory pipe.
    internal sealed class Microphone : IDisposable
    {
        private const int SampleRate = 16000;
        private const int Capacity = SampleRate * 2 * 30;
        [StructLayout(LayoutKind.Sequential, Pack=2)]
        private struct Format
        {
            public ushort tag, channels;
            public uint rate, bytesPerSecond;
            public ushort alignment, bits, extra;
        }
        [StructLayout(LayoutKind.Sequential)]
        private struct Header
        {
            public IntPtr data;
            public uint size, recorded;
            public IntPtr user;
            public uint flags, loops;
            public IntPtr next, reserved;
        }

        [DllImport("winmm")] private static extern uint waveInOpen(out IntPtr h, uint device, ref Format f, IntPtr callback, IntPtr instance, uint flags);
        [DllImport("winmm")] private static extern uint waveInPrepareHeader(IntPtr h, IntPtr header, uint size);
        [DllImport("winmm")] private static extern uint waveInAddBuffer(IntPtr h, IntPtr header, uint size);
        [DllImport("winmm")] private static extern uint waveInStart(IntPtr h);
        [DllImport("winmm")] private static extern uint waveInReset(IntPtr h);
        [DllImport("winmm")] private static extern uint waveInUnprepareHeader(IntPtr h, IntPtr header, uint size);
        [DllImport("winmm")] private static extern uint waveInClose(IntPtr h);

        private IntPtr device, data, header;
        private bool prepared;
        private readonly uint headerSize = (uint)Marshal.SizeOf(typeof(Header));
        private static void Check(uint code)
        {
            if (code != 0) throw new InvalidOperationException("Windows microphone returned code " + code + ". Check input device and microphone access.");
        }
        public Microphone()
        {
            try
            {
                var format = new Format {tag=1, channels=1, rate=SampleRate, bytesPerSecond=SampleRate*2, alignment=2, bits=16};
                Check(waveInOpen(out device, UInt32.MaxValue, ref format, IntPtr.Zero, IntPtr.Zero, 0));
                data = Marshal.AllocHGlobal(Capacity);
                header = Marshal.AllocHGlobal((int)headerSize);
                Marshal.StructureToPtr(new Header {data=data, size=Capacity}, header, false);
                Check(waveInPrepareHeader(device, header, headerSize));
                prepared = true;
                Check(waveInAddBuffer(device, header, headerSize));
                Check(waveInStart(device));
            }
            catch {Dispose(); throw;}
        }
        public byte[] Stop()
        {
            Check(waveInReset(device));
            var result = (Header)Marshal.PtrToStructure(header, typeof(Header));
            if (result.recorded > Capacity) throw new InvalidDataException("Invalid audio buffer length");
            var pcm = new byte[result.recorded];
            Marshal.Copy(data, pcm, 0, pcm.Length);
            return pcm;
        }
        public void Dispose()
        {
            if (device != IntPtr.Zero)
            {
                waveInReset(device);
                if (prepared) waveInUnprepareHeader(device, header, headerSize);
                waveInClose(device);
                device=IntPtr.Zero;
            }
            if (header!=IntPtr.Zero) {Marshal.FreeHGlobal(header); header=IntPtr.Zero;}
            if (data!=IntPtr.Zero) {Marshal.FreeHGlobal(data); data=IntPtr.Zero;}
        }
    }

    internal static class LocalSpeech
    {
        internal static SpeechAudioFormatInfo Format()
        {
            return new SpeechAudioFormatInfo(16000, AudioBitsPerSample.Sixteen, AudioChannel.Mono);
        }
        internal static SpeechRecognitionEngine Recognizer(string culture)
        {
            var info=SpeechRecognitionEngine.InstalledRecognizers().FirstOrDefault(
                r => String.IsNullOrEmpty(culture) || r.Culture.Name.Equals(culture, StringComparison.OrdinalIgnoreCase));
            if(info==null) throw new InvalidOperationException("Install a Windows desktop speech recognition language matching the configured culture.");
            var engine=new SpeechRecognitionEngine(info);
            try {engine.LoadGrammar(new DictationGrammar()); return engine;}
            catch {engine.Dispose(); throw;}
        }
        internal static SpeechSynthesizer Synthesizer(string voice)
        {
            var synth=new SpeechSynthesizer();
            try
            {
                if(!String.IsNullOrEmpty(voice)) synth.SelectVoice(voice);
                return synth;
            }
            catch {synth.Dispose(); throw;}
        }

        private static readonly string SpeechRoot=Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
            "brine","speech","whisper-b5907-small-en");
        private static readonly string WhisperExe=Path.Combine(SpeechRoot,"whisper-cli.exe");
        internal static bool UseWhisper(string culture)
        {
            var language=String.IsNullOrWhiteSpace(culture)?CultureInfo.CurrentUICulture.Name:culture;
            return (language=="en" || language.StartsWith("en-",StringComparison.OrdinalIgnoreCase))
                && File.Exists(WhisperExe) && File.Exists(Path.Combine(SpeechRoot,"small.en.bin"));
        }

        private static readonly string GpuRoot=SpeechRoot+"-cuda";
        [ThreadStatic] internal static string LastEngine;
        private static bool HasHeadroom()
        {
            var pref=Path.Combine(Path.GetDirectoryName(SpeechRoot),"backend.txt");
            if(!File.Exists(pref) || File.ReadAllText(pref).Trim()!="Balanced" ||
               !File.Exists(Path.Combine(GpuRoot,"whisper-cli.exe")) || !File.Exists(Path.Combine(GpuRoot,"small.en.bin")))return false;
            // Never guess which adapter Minecraft uses on a multi-GPU system.
            var info=new ProcessStartInfo(Path.Combine(Environment.SystemDirectory,"nvidia-smi.exe"),
                "--query-gpu=memory.free,utilization.gpu --format=csv,noheader,nounits"){
                CreateNoWindow=true,UseShellExecute=false,RedirectStandardOutput=true,RedirectStandardError=true
            };
            using(var probe=Process.Start(info)){
                var result=probe.StandardOutput.ReadToEndAsync();
                probe.BeginErrorReadLine();
                if(!probe.WaitForExit(1200)){probe.Kill();return false;}
                if(probe.ExitCode!=0)return false;
                return HasBudget(result.Result);
            }
        }

        internal static bool HasBudget(string report)
        {
            var parts=report.Trim().Split(',');
            int free,load;
            return parts.Length==2 && Int32.TryParse(parts[0],out free) && free>=2048 &&
                Int32.TryParse(parts[1],out load) && load>=0 && load<85;
        }

        // The CLI reads a 16 kHz mono WAV from stdin. No recording, network service
        // or game-supplied arguments. Never retry failed recognition as a different command.
        internal static string Whisper(byte[] pcm)
        {
            // Avoid feeding silence and accidental taps to a generative recognizer.
            LastEngine="silence";
            if(pcm.Length<8000)return "";
            int voiced=0;
            for(int i=0;i+1<pcm.Length;i+=2)
                if(Math.Abs((int)BitConverter.ToInt16(pcm,i))>=180 && ++voiced>=160)break;
            if(voiced<160)return "";
            try {
                using(var gate=new Mutex(false,@"Local\BrineWhisperGpu")){
                    bool acquired=false;
                    try {
                        try {acquired=gate.WaitOne(0);} catch(AbandonedMutexException){acquired=true;}
                        if(acquired && HasHeadroom())return Decode(pcm,true);
                    } finally {if(acquired)gate.ReleaseMutex();}
                }
            } catch(Exception) { /* Missing driver, incompatible CUDA or failed process. No result was sent. */ }
            return Decode(pcm,false);
        }

        private static string Decode(byte[] pcm,bool gpu)
        {
            LastEngine=gpu?"whisper-small.en-cuda":"whisper-small.en-cpu";
            string root=gpu?GpuRoot:SpeechRoot;
            var start=new ProcessStartInfo(Path.Combine(root,"whisper-cli.exe"),
                "-m small.en.bin -l en "+(gpu?"-t 3 -fa":"-t 4 -ng")+" -bs 1 -bo 1 -nf -np -nt -otxt -of - -sns --prompt \"Minecraft. Brine, enchantments, Efficiency, enchanted golden apples, steak, health.\" -f -"){
                UseShellExecute=false,CreateNoWindow=true,WorkingDirectory=root,
                RedirectStandardInput=true,RedirectStandardOutput=true,RedirectStandardError=true,
                StandardOutputEncoding=Encoding.UTF8
            };
            if(gpu)start.EnvironmentVariables["CUDA_DEVICE_MAX_CONNECTIONS"]="1";
            using(var child=Process.Start(start))
            // Model loading can block the stdin write before WaitForExit starts.
            using(var watchdog=new Timer(_=>{
                try {if(!child.HasExited)child.Kill();}
                catch(InvalidOperationException) {}
                catch(System.ComponentModel.Win32Exception) {}
            },null,gpu?12000:25000,Timeout.Infinite))
            {
                try {child.PriorityClass=ProcessPriorityClass.BelowNormal;} catch(System.ComponentModel.Win32Exception) {}
                var result=child.StandardOutput.ReadToEndAsync();
                child.BeginErrorReadLine();
                try {
                    using(var stream=child.StandardInput.BaseStream)
                    using(var writer=new BinaryWriter(stream))
                    {
                        writer.Write(Encoding.ASCII.GetBytes("RIFF"));writer.Write(36+pcm.Length);
                        writer.Write(Encoding.ASCII.GetBytes("WAVEfmt "));writer.Write(16);
                        writer.Write((short)1);writer.Write((short)1);writer.Write(16000);writer.Write(32000);
                        writer.Write((short)2);writer.Write((short)16);
                        writer.Write(Encoding.ASCII.GetBytes("data"));writer.Write(pcm.Length);
                        writer.Write(pcm);
                    }
                    if(!child.WaitForExit(gpu?6000:20000))throw new TimeoutException("Local Whisper timed out.");
                    if(child.ExitCode!=0)throw new InvalidOperationException("Local Whisper failed. Check the speech installation.");
                    return String.Join(" ",result.Result.Split(new[]{'\r','\n'},StringSplitOptions.RemoveEmptyEntries)).Trim();
                } finally {if(!child.HasExited)child.Kill();}
            }
        }

        internal static string Transcribe(byte[] pcm, string culture)
        {
            if(pcm.Length<3200) return "";
            using(var audio=new MemoryStream())
            using(var engine=Recognizer(culture))
            using(var done=new ManualResetEvent(false))
            {
                audio.Write(pcm,0,pcm.Length);
                var silence=new byte[16000];
                audio.Write(silence,0,silence.Length);
                audio.Position=0;
                engine.SetInputToAudioStream(audio,Format());
                var phrases=new List<string>();
                Exception error=null;
                engine.SpeechRecognized+=(s,e)=>{
                    if(e.Result.Confidence>=0.50f && !String.IsNullOrWhiteSpace(e.Result.Text)) phrases.Add(e.Result.Text);
                };
                engine.RecognizeCompleted+=(s,e)=>{error=e.Error;done.Set();};
                engine.RecognizeAsync(RecognizeMode.Multiple);
                if(!done.WaitOne(20000))
                {
                    engine.RecognizeAsyncCancel();
                    done.WaitOne();
                    throw new TimeoutException("Windows dictation timed out.");
                }
                if(error!=null) throw error;
                return String.Join(" ",phrases);
            }
        }

        // The smoke test deliberately routes the synthesizer to memory and the
        // recognizer to that stream. Neither physical audio device is opened.
        internal static byte[] Sample(string voice,string phrase)
        {
            using(var pcm=new MemoryStream())
            using(var synth=Synthesizer(voice))
            {
                synth.SetOutputToAudioStream(pcm,Format());
                synth.Speak(phrase);
                return pcm.ToArray();
            }
        }
    }
}
