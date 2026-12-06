// ============================================================================
//  ThaiTiming.java  ·  Java 21
//
//  Thai is written without spaces between words, so a speech bubble cannot
//  be typed out letter-by-letter (dangling vowels and tone marks look broken)
//  and a voice cannot be timed without knowing where the words are.
//
//  This tool uses the JDK's dictionary-based Thai BreakIterator to cut each
//  line of dialogue into words, estimates syllables, and turns the Thai tone
//  marks (่ ้ ๊ ๋) into a pitch contour for the "beep" voices synthesised in Go.
//
//  input : dialogue.tsv   (id, speaker, emotion, t, hold, text)
//  output: dialogue_timing.json  (words with reveal times, syllable blips)
// ============================================================================
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.text.BreakIterator;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

public final class ThaiTiming {

    record Blip(double t, double d, double p0, double p1, double v) {}
    record Word(String text, double t) {}

    private static final Locale THAI = Locale.forLanguageTag("th-TH");

    static boolean isThai(int cp) { return cp >= 0x0E00 && cp <= 0x0E7F; }

    /** Combining marks above/below the line do not take horizontal space. */
    static boolean isCombining(int cp) {
        return cp == 0x0E31 || (cp >= 0x0E34 && cp <= 0x0E3A) || (cp >= 0x0E47 && cp <= 0x0E4E);
    }

    static int visibleLength(String w) {
        return (int) w.codePoints().filter(cp -> !isCombining(cp)).count();
    }

    /** Rough syllable count: Thai ≈ base letters / 2.6, Latin = vowel groups. */
    static int syllables(String w) {
        if (w.codePoints().anyMatch(ThaiTiming::isThai)) {
            return Math.max(1, (int) Math.round(visibleLength(w) / 2.6));
        }
        int n = 0;
        boolean inVowel = false;
        for (char c : w.toLowerCase(Locale.ROOT).toCharArray()) {
            boolean v = "aeiouy".indexOf(c) >= 0;
            if (v && !inVowel) n++;
            inVowel = v;
        }
        return Math.max(1, n);
    }

    /** Pitch contour (semitones) from the tone mark of a Thai word. */
    static double[] toneContour(String w) {
        if (w.indexOf('่') >= 0) return new double[] {-2.5, -3.5};   // mai ek: low
        if (w.indexOf('้') >= 0) return new double[] { 3.0, -3.0};   // mai tho: falling
        if (w.indexOf('๊') >= 0) return new double[] { 4.0,  4.5};   // mai tri: high
        if (w.indexOf('๋') >= 0) return new double[] {-2.0,  4.0};   // mai chattawa: rising
        return new double[] {0.0, 0.0};                                     // mid / common
    }

    static String esc(String s) {
        StringBuilder b = new StringBuilder();
        for (char c : s.toCharArray()) {
            switch (c) {
                case '"' -> b.append("\\\"");
                case '\\' -> b.append("\\\\");
                case '\n' -> b.append("\\n");
                default -> b.append(c);
            }
        }
        return b.toString();
    }

    public static void main(String[] args) throws IOException {
        if (args.length < 2) {
            System.err.println("usage: ThaiTiming dialogue.tsv dialogue_timing.json");
            System.exit(2);
        }
        List<String> lines = Files.readAllLines(Path.of(args[0]), StandardCharsets.UTF_8);
        StringBuilder out = new StringBuilder("[\n");
        int words = 0, blips = 0, n = 0;

        for (String line : lines) {
            if (line.isBlank()) continue;
            String[] f = line.split("\t", 6);
            String id = f[0], speaker = f[1], emotion = f[2], text = f[5];
            double t0 = Double.parseDouble(f[3]), hold = Double.parseDouble(f[4]);
            boolean bug = speaker.equals("bug");
            double syl = bug ? 0.115 : 0.155;              // seconds per syllable
            double base = bug ? 9.0 : 0.0;                 // the bug squeaks an octave-ish up
            boolean shout = text.contains("!");
            boolean question = text.trim().endsWith("?");

            BreakIterator it = BreakIterator.getWordInstance(THAI);
            it.setText(text);
            List<String> raw = new ArrayList<>();
            for (int s = it.first(), e = it.next(); e != BreakIterator.DONE; s = e, e = it.next()) {
                String w = text.substring(s, e);
                // a silenced letter (consonant + thanthakhat ์) belongs to the previous word:
                // "ฟีเจอ|ร์ต่างหาก" → "ฟีเจอร์|ต่างหาก"
                if (!raw.isEmpty() && w.length() >= 2 && w.charAt(1) == '์') {
                    raw.set(raw.size() - 1, raw.get(raw.size() - 1) + w.substring(0, 2));
                    w = w.substring(2);
                    if (w.isEmpty()) continue;
                }
                raw.add(w);
            }
            List<Word> ws = new ArrayList<>();
            List<Blip> bs = new ArrayList<>();
            double t = t0;
            for (String w : raw) {
                ws.add(new Word(w, t));
                if (w.isBlank()) { t += 0.07; continue; }
                if (w.chars().allMatch(c -> ".…".indexOf(c) >= 0)) { t += 0.12 * w.length(); continue; }
                if (w.chars().allMatch(c -> "!?,".indexOf(c) >= 0)) { t += 0.06; continue; }
                if (w.chars().allMatch(c -> "ๆ".indexOf(c) >= 0)) {   // mai yamok: repeat the last word
                    Blip last = bs.isEmpty() ? null : bs.get(bs.size() - 1);
                    if (last != null) bs.add(new Blip(t, last.d(), last.p0() + 1, last.p1() + 1, last.v()));
                    t += syl;
                    continue;
                }
                int k = syllables(w);
                double[] tone = toneContour(w);
                for (int i = 0; i < k; i++) {
                    double wobble = ((i * 7 + w.length() * 3) % 5 - 2) * 0.6;   // natural jitter
                    double p0 = base + tone[0] + wobble + (shout ? 2.0 : 0.0);
                    double p1 = base + tone[1] + wobble + (shout ? 2.0 : 0.0);
                    double d = syl * (0.78 + 0.08 * ((i + k) % 3));
                    bs.add(new Blip(t, d, p0, p1, shout ? 1.0 : 0.8));
                    t += syl;
                }
                words++;
            }
            if (question && !bs.isEmpty()) {           // rising question intonation
                Blip last = bs.remove(bs.size() - 1);
                bs.add(new Blip(last.t(), last.d() * 1.4, last.p0(), last.p1() + 5, last.v()));
            }
            blips += bs.size();
            double end = Math.max(t, t0 + 0.35);

            out.append(n++ == 0 ? "" : ",\n");
            out.append(String.format(Locale.ROOT,
                "  {\"id\": %s, \"speaker\": \"%s\", \"emotion\": \"%s\", \"t\": %.3f, \"end\": %.3f, \"hold\": %.2f, \"text\": \"%s\",\n",
                id, speaker, emotion, t0, end, hold, esc(text)));
            out.append("   \"words\": [");
            for (int i = 0; i < ws.size(); i++) {
                out.append(String.format(Locale.ROOT, "%s{\"w\": \"%s\", \"t\": %.3f}", i == 0 ? "" : ", ",
                    esc(ws.get(i).text()), ws.get(i).t()));
            }
            out.append("],\n   \"blips\": [");
            for (int i = 0; i < bs.size(); i++) {
                Blip b = bs.get(i);
                out.append(String.format(Locale.ROOT, "%s[%.3f, %.3f, %.2f, %.2f, %.2f]", i == 0 ? "" : ", ",
                    b.t(), b.d(), b.p0(), b.p1(), b.v()));
            }
            out.append("]}");
        }
        out.append("\n]\n");
        Files.writeString(Path.of(args[1]), out.toString(), StandardCharsets.UTF_8);
        System.err.printf(Locale.ROOT, "[java] Thai segmentation: %d lines, %d words, %d voice blips%n", n, words, blips);
    }
}
