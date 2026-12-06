# =============================================================================
#  subtitles.rb · Ruby — Thai and English subtitles for the film.
#  Takes the dialogue (SQL → Python → cues.json) and the syllable timing
#  Java worked out (dialogue_timing.json), and writes SubRip and WebVTT files
#  for both languages; ffmpeg muxes them into the MP4 as soft subtitles.
#
#  usage: ruby subtitles.rb <cues.json> <dialogue_timing.json> <timeline.json> <outdir>
# =============================================================================
require "json"

cues_path, timing_path, timeline_path, outdir = ARGV
abort "usage: ruby subtitles.rb cues.json dialogue_timing.json timeline.json outdir" unless outdir

dialogue = JSON.parse(File.read(cues_path))["dialogue"]
timing   = JSON.parse(File.read(timing_path)).to_h { |l| [l["id"], l] }
beats    = JSON.parse(File.read(timeline_path))["beats"]

Cue = Struct.new(:start, :stop, :th, :en, :who)

speaker = { "pinkhiao" => ["พิณเขียว", "Pin Khiao"], "bug" => ["บั๊ก", "Bug"] }

cues = dialogue.map do |d|
  t   = timing.fetch(d["id"], {})
  fin = [t.fetch("end", d["t"] + 1.0) + d["hold"] + 0.45, d["t"] + 1.3].max
  Cue.new(d["t"], fin, d["text_th"], d["text_en"], d["speaker"])
end

# a music caption for the phin solo, so the deaf audience knows what plays
cues << Cue.new(beats["s8_finale.play"], beats["s8_finale.rise"],
                "♪ ลายพิณอีสาน (ลายใหญ่) ♪", "♪ Isan phin melody (lai yai) ♪", nil)
cues.sort_by!(&:start)

# never overlap: a cue ends 80 ms before the next one starts
cues.each_cons(2) { |a, b| a.stop = [a.stop, b.start - 0.08].min }

def stamp(sec, sep)
  ms = (sec * 1000).round
  h, ms = ms.divmod(3_600_000)
  m, ms = ms.divmod(60_000)
  s, ms = ms.divmod(1000)
  format("%02d:%02d:%02d%s%03d", h, m, s, sep, ms)
end

def label(cue, lang, speaker)
  return "" if cue.who.nil?
  name = speaker[cue.who][lang == :th ? 0 : 1]
  cue.who == "bug" ? "(#{name}) " : ""
end

Dir.mkdir(outdir) unless Dir.exist?(outdir)
written = []
%i[th en].each do |lang|
  text = ->(c) { label(c, lang, speaker) + (lang == :th ? c.th : c.en) }

  srt = cues.each_with_index.map do |c, i|
    "#{i + 1}\n#{stamp(c.start, ',')} --> #{stamp(c.stop, ',')}\n#{text.(c)}\n"
  end.join("\n")
  File.write(File.join(outdir, "subs.#{lang}.srt"), srt)

  vtt = +"WEBVTT\nKind: captions\nLanguage: #{lang}\n\n"
  cues.each_with_index do |c, i|
    vtt << "#{i + 1}\n#{stamp(c.start, '.')} --> #{stamp(c.stop, '.')} line:85%\n#{text.(c)}\n\n"
  end
  File.write(File.join(outdir, "subs.#{lang}.vtt"), vtt)
  written << "subs.#{lang}.srt" << "subs.#{lang}.vtt"
end

warn "[rb] subtitles: #{cues.size} cues × 2 languages → #{written.join(', ')}"
