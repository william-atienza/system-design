#!/usr/bin/env perl
# Token scan for tools/ci/check-unsafe.sh (P0-50). Usage: SHIM_DIRS="dir..." unsafe-scan.pl FILE...
# Prints "<file>:<line>:<rule>: <text>" for every hit; the caller decides what the allow-list
# excuses. The compiler is the real control: every crate but the shim forbids unsafe code after
# macro expansion. So the scan is strict only where the compiler is not: in the shim crate.
#
# Shim crate files (under a directory in SHIM_DIRS, space-separated): nothing is stripped;
# comments and strings count as code. Rules:
#   unsafe         the `unsafe` token anywhere
#   allow-unsafe   allow(...unsafe_code...) or expect(...), across line breaks
#   include        (.rs) the identifier `include`, whatever follows it: include!(), include![],
#                  include!{}, `include !`, a `use ... include as x` rename
#   path-attr      (.rs) `path =` (not `==` or `=>`) anywhere: #[path], cfg_attr(..., path)
# Every other file: .rs and .toml files only, with nothing stripped either (a heuristic comment
# stripper was beaten by `/* // */ unsafe`, and rustc does not lint unsafe code that arrives through
# another crate's macro_rules!). Prose that needs the words writes "unsafety" or "un-safe" and
# "includes" or "pull in". Rules there:
#   unsafe, allow-unsafe, include   as above
#   path-attr      (.rs) `path =` inside an attribute: #[path = ...], #![path ...],
#                  cfg_attr(..., path = ...). Plain `let path = ...` is fine there.
# Every .rs file, and every file outside tests/ and fuzz/ directories: binary  a NUL byte or
# invalid UTF-8 (rustc reads such a file; a text scan cannot). Fixtures and fuzz corpora under
# tests/ or fuzz/ may be binary: with include! banned, no .rs file can compile them in.
use strict;
use warnings;
use Encode qw(decode FB_CROAK);

for my $file (@ARGV) {
    open my $fh, '<:raw', $file or die "cannot read $file: $!";
    my $bytes = do { local $/; <$fh> };
    close $fh;
    $bytes = '' unless defined $bytes;
    my $is_rs = $file =~ /\.rs$/;
    my $fixture = !$is_rs && $file =~ m{(?:^|/)(?:tests|fuzz)/};
    if (!$fixture && ($bytes =~ /\0/ || !eval { decode('UTF-8', my $copy = $bytes, FB_CROAK); 1 })) {
        print "$file:1:binary: NUL byte or invalid UTF-8\n";
        next;
    }
    my @shim = split ' ', ($ENV{SHIM_DIRS} // '');
    my $strict = grep { index($file, "$_/") == 0 } @shim;
    next unless $strict || $is_rs || $file =~ /\.toml$/;
    next if $fixture && !$strict;
    my @lines = split /\n/, $bytes, -1;
    my $text = $bytes;
    my @rules = (
        [ 'unsafe',       qr/(?<![A-Za-z0-9_])unsafe(?![A-Za-z0-9_])/ ],
        [ 'allow-unsafe', qr/(?<![A-Za-z0-9_])(?:allow|expect)\s*\([^)]*unsafe_code/ ],
    );
    if ($is_rs) {
        push @rules, [ 'include', qr/(?<![A-Za-z0-9_])include(?![A-Za-z0-9_])/ ];
        push @rules, $strict
          ? [ 'path-attr', qr/(?<![A-Za-z0-9_])path\s*=(?![=>])/ ]
          : [ 'path-attr', qr/(?:\#\s*!?\s*\[|cfg_attr\s*\()[^\]]*?(?<![A-Za-z0-9_])path\s*=(?![=>])/ ];
    }
    for my $rule (@rules) {
        my ($name, $re) = @$rule;
        while ($text =~ /$re/g) {
            my $line = 1 + (() = substr($text, 0, $-[0]) =~ /\n/g);
            print "$file:$line:$name: $lines[$line - 1]\n";
        }
    }
}
