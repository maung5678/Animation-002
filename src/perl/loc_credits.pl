#!/usr/bin/env perl
# =============================================================================
#  loc_credits.pl  ·  Perl 5
#  Counts the real lines of code each language contributed to the film, for
#  the end credits.  Knows every comment syntax in the project — even that
#  in Brainfuck anything that is not one of the eight commands is a comment,
#  and that the HTML outside <?php ?> in a PHP template is HTML.
#
#  usage: loc_credits.pl <repo-root> > loc.json
# =============================================================================
use strict;
use warnings;
use File::Find;

my $root = shift // '.';

my %by_ext = (
    sql => 'SQL',        py   => 'Python',  ts  => 'TypeScript', js   => 'JavaScript',
    mjs => 'JavaScript', frag => 'GLSL',    vert => 'GLSL',      glsl => 'GLSL',
    css => 'CSS',        php  => 'PHP',     c   => 'C',          asm  => 'Assembly',
    bf  => 'Brainfuck',  cpp  => 'C++',     scm => 'Scheme',     hs   => 'Haskell',
    f90 => 'Fortran',    java => 'Java',    lua => 'Lua',        rs   => 'Rust',
    go  => 'Go',         rb   => 'Ruby',    pl  => 'Perl',       awk  => 'AWK',
    sh  => 'Bash',       cob  => 'COBOL',   html => 'HTML',
);

# line comment / block comment syntax per language
my %line = (
    SQL => qr{^--}, Python => qr{^#}, TypeScript => qr{^//}, JavaScript => qr{^//},
    GLSL => qr{^//}, PHP => qr{^(?://|#)}, C => qr{^//}, Assembly => qr{^;},
    'C++' => qr{^//}, Scheme => qr{^;}, Haskell => qr{^--}, Fortran => qr{^!},
    Java => qr{^//}, Lua => qr{^--}, Rust => qr{^//}, Go => qr{^//}, Ruby => qr{^#},
    Perl => qr{^#}, AWK => qr{^#}, Bash => qr{^#}, Make => qr{^#}, COBOL => qr{^\*>},
);
my %block = (
    TypeScript => [qr{/\*}, qr{\*/}], JavaScript => [qr{/\*}, qr{\*/}], GLSL => [qr{/\*}, qr{\*/}],
    CSS => [qr{/\*}, qr{\*/}], PHP => [qr{/\*}, qr{\*/}], C => [qr{/\*}, qr{\*/}],
    'C++' => [qr{/\*}, qr{\*/}], Java => [qr{/\*}, qr{\*/}], Rust => [qr{/\*}, qr{\*/}],
    Go => [qr{/\*}, qr{\*/}], Haskell => [qr{\{-}, qr{-\}}], Lua => [qr{--\[\[}, qr{\]\]}],
    HTML => [qr{<!--}, qr{-->}],
);

my (%stats, @files);
find({ no_chdir => 1, wanted => sub {
    return if $File::Find::dir =~ m{/(?:build|output|node_modules|target|\.git|reference|web/fonts)(?:/|$)};
    return unless -f $_;
    push @files, $_;
}}, $root);

for my $file (sort @files) {
    my ($base) = $file =~ m{([^/]+)$};
    my $lang = $base eq 'Makefile' ? 'Make' : do { my ($e) = $base =~ /\.([A-Za-z0-9]+)$/; $e ? $by_ext{lc $e} : undef };
    next unless $lang;
    open my $fh, '<:encoding(UTF-8)', $file or next;
    my @lines = <$fh>;
    close $fh;
    $stats{$lang}{files}++;

    my $in_block = 0;
    my $in_php = 0;
    for my $raw (@lines) {
        (my $l = $raw) =~ s/^\s+|\s+$//g;
        my $L = $lang;
        if ($lang eq 'PHP') {                       # template: HTML outside <?php ?>
            $in_php = 1 if $l =~ /<\?php/;
            $L = $in_php ? 'PHP' : 'HTML';
            $in_php = 0 if $l =~ /\?>\s*$/ && $l !~ /<\?php.*\?>.*<\?php/;
            $stats{HTML}{files} ||= 1 if $L eq 'HTML';
        }
        if ($l eq '') { $stats{$L}{blank}++; next }
        if ($lang eq 'Brainfuck') {
            if ($l =~ /[-+<>\[\].,]/) { $stats{$L}{code}++ } else { $stats{$L}{comment}++ }
            next;
        }
        if (my $b = $block{$L}) {
            if ($in_block) {
                $stats{$L}{comment}++;
                $in_block = 0 if $l =~ $b->[1];
                next;
            }
            if ($l =~ /^$b->[0]/) {
                $stats{$L}{comment}++;
                $in_block = 1 unless $l =~ /$b->[1]/;
                next;
            }
        }
        if ($line{$L} && $l =~ $line{$L}) { $stats{$L}{comment}++; next }
        $stats{$L}{code}++;
    }
}

my ($total_code, $total_files) = (0, 0);
my @rows;
for my $lang (sort { ($stats{$b}{code} // 0) <=> ($stats{$a}{code} // 0) } keys %stats) {
    my $s = $stats{$lang};
    $_ //= 0 for @{$s}{qw(files code comment blank)};
    $total_code += $s->{code};
    $total_files += $s->{files};
    push @rows, sprintf('  "%s": {"files": %d, "code": %d, "comment": %d, "blank": %d}',
                        $lang, @{$s}{qw(files code comment blank)});
}
print "{\n \"languages\": {\n", join(",\n", @rows), "\n },\n";
printf " \"total_code\": %d,\n \"total_files\": %d,\n \"language_count\": %d\n}\n",
       $total_code, $total_files, scalar keys %stats;
printf STDERR "[pl] credits: %d languages, %d files, %d lines of code\n",
       scalar(keys %stats), $total_files, $total_code;
