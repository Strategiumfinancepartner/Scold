using System;
using System.Globalization;
using System.Speech.Recognition;
using System.Speech.Synthesis;
using System.Text;
using System.Threading;

internal static class FluffyVoice
{
    private static readonly object OutputLock = new object();

    private static string Quote(string value)
    {
        StringBuilder result = new StringBuilder("\"");
        foreach (char ch in value ?? "")
        {
            if (ch == '\\' || ch == '"') result.Append('\\').Append(ch);
            else if (ch < 32) result.Append("\\u").Append(((int)ch).ToString("x4"));
            else result.Append(ch);
        }
        return result.Append('"').ToString();
    }

    private static void Emit(string type, string text)
    {
        lock (OutputLock)
        {
            Console.WriteLine("{\"type\":" + Quote(type) + ",\"text\":" + Quote(text) + ",\"message\":" + Quote(text) + "}");
            Console.Out.Flush();
        }
    }

    private static void EmitResult(RecognitionResult result, bool rejected = false)
    {
        StringBuilder alternatives = new StringBuilder("[");
        int count = 0;
        foreach (RecognizedPhrase phrase in result.Alternates)
        {
            if (count >= 3) break;
            if (count++ > 0) alternatives.Append(",");
            alternatives.Append(Quote(phrase.Text));
        }
        alternatives.Append("]");
        lock (OutputLock)
        {
            Console.WriteLine("{\"type\":\"final\",\"text\":" + Quote(result.Text) +
                ",\"confidence\":" + (rejected ? 0 : result.Confidence).ToString("0.000", CultureInfo.InvariantCulture) +
                ",\"alternatives\":" + alternatives + "}");
            Console.Out.Flush();
        }
    }

    private static int Main(string[] args)
    {
        Console.OutputEncoding = new UTF8Encoding(false);
        Console.InputEncoding = new UTF8Encoding(false);
        try
        {
            if (args.Length > 0 && args[0] == "--speak")
            {
                string text = Console.In.ReadToEnd();
                if (text.Length > 8000) text = text.Substring(0, 8000);
                using (SpeechSynthesizer speaker = new SpeechSynthesizer())
                {
                    speaker.SetOutputToDefaultAudioDevice();
                    speaker.Speak(text);
                }
                return 0;
            }
            // Speech as a WAV file in base64, for the microphone of a meeting page.
            if (args.Length > 0 && args[0] == "--wav")
            {
                string text = Console.In.ReadToEnd();
                if (text.Length > 2000) text = text.Substring(0, 2000);
                using (SpeechSynthesizer speaker = new SpeechSynthesizer())
                using (System.IO.MemoryStream sound = new System.IO.MemoryStream())
                {
                    string wanted = args.Length > 1 ? args[1] : "";
                    if (wanted.Length > 0)
                        foreach (InstalledVoice voice in speaker.GetInstalledVoices())
                            if (voice.Enabled && voice.VoiceInfo.Culture.TwoLetterISOLanguageName == wanted) { speaker.SelectVoice(voice.VoiceInfo.Name); break; }
                    speaker.SetOutputToWaveStream(sound);
                    speaker.Speak(text);
                    speaker.SetOutputToNull();
                    Console.WriteLine(Convert.ToBase64String(sound.ToArray()));
                }
                return 0;
            }
            if (args.Length > 0 && args[0] == "--languages")
            {
                foreach (RecognizerInfo item in SpeechRecognitionEngine.InstalledRecognizers())
                    Emit("language", item.Culture.Name);
                return 0;
            }
            string language = args.Length > 0 ? args[0] : "en-US";
            string prefix = language.Split('-')[0];
            RecognizerInfo selected = null;
            foreach (RecognizerInfo item in SpeechRecognitionEngine.InstalledRecognizers())
            {
                if (String.Equals(item.Culture.Name, language, StringComparison.OrdinalIgnoreCase)) { selected = item; break; }
                if (selected == null && String.Equals(item.Culture.TwoLetterISOLanguageName, prefix, StringComparison.OrdinalIgnoreCase)) selected = item;
            }
            if (selected == null) { Emit("fatal", "No matching Windows speech recognition language is installed."); return 1; }
            using (ManualResetEvent finished = new ManualResetEvent(false))
            using (SpeechRecognitionEngine recognizer = new SpeechRecognitionEngine(selected))
            {
                recognizer.LoadGrammar(new DictationGrammar());
                recognizer.MaxAlternates = 3;
                recognizer.SetInputToDefaultAudioDevice();
                recognizer.SpeechHypothesized += delegate(object sender, SpeechHypothesizedEventArgs e) { if (e.Result != null) Emit("partial", e.Result.Text); };
                recognizer.SpeechRecognized += delegate(object sender, SpeechRecognizedEventArgs e) { if (e.Result != null) EmitResult(e.Result); };
                recognizer.SpeechRecognitionRejected += delegate(object sender, SpeechRecognitionRejectedEventArgs e) {
                    if (e.Result != null && !String.IsNullOrWhiteSpace(e.Result.Text) && e.Result.Confidence >= 0.30f)
                        EmitResult(e.Result, true);
                };
                recognizer.RecognizeCompleted += delegate(object sender, RecognizeCompletedEventArgs e) {
                    if (e.Error != null) Emit("error", e.Error.Message);
                    finished.Set();
                };
                recognizer.RecognizeAsync(RecognizeMode.Multiple);
                Emit("ready", selected.Culture.Name);
                finished.WaitOne();
            }
            return 0;
        }
        catch (Exception error)
        {
            Emit("error", error.Message);
            return 1;
        }
    }
}
