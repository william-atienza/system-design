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
# Every other file: `unsafe` and `allow-unsafe` in .rs and .toml files only, after stripping a
# `//` comment (`#` in TOML) that has no quote character before it on its line. Prose such as
# "unsafe to retry" in a comment, `let path = ...` and doc text saying "include" are fine there.
# Every file: binary  a NUL byte or invalid UTF-8 (rustc reads such a file; a text scan cannot).
use strict;
use warnings;
use Encode qw(decode FB_CROAK);

for my $file (@ARGV) {
    open my $fh, '<:raw', $file or die "cannot read $file: $!";
    my $bytes = do { local $/; <$fh> };
    close $fh;
    $bytes = '' unless defined $bytes;
    if ($bytes =~ /\0/ || !eval { decode('UTF-8', my $copy = $bytes, FB_CROAK); 1 }) {
        print "$file:1:binary: NUL byte or invalid UTF-8\n";
        next;
    }
    my @shim = split ' ', ($ENV{SHIM_DIRS} // '');
    my $strict = grep { index($file, "$_/") == 0 } @shim;
    my $is_rs = $file =~ /\.rs$/;
    next unless $strict || $is_rs || $file =~ /\.toml$/;
    my @lines = split /\n/, $bytes, -1;
    my $text = $bytes;
    unless ($strict) {
        my $marker = $is_rs ? '//' : '#';
        for my $line (@lines) {
            my $at = index $line, $marker;
            $line = substr $line, 0, $at if $at >= 0 && substr($line, 0, $at) !~ /["']/;
        }
        $text = join "\n", @lines;
    }
    my @rules = (
        [ 'unsafe',       qr/(?<![A-Za-z0-9_])unsafe(?![A-Za-z0-9_])/ ],
        [ 'allow-unsafe', qr/(?<![A-Za-z0-9_])(?:allow|expect)\s*\([^)]*unsafe_code/ ],
    );
    push @rules,
      [ 'include',   qr/(?<![A-Za-z0-9_])include(?![A-Za-z0-9_])/ ],
      [ 'path-attr', qr/(?<![A-Za-z0-9_])path\s*=(?![=>])/ ]
      if $strict && $is_rs;
    for my $rule (@rules) {
        my ($name, $re) = @$rule;
        while ($text =~ /$re/g) {
            my $line = 1 + (() = substr($text, 0, $-[0]) =~ /\n/g);
            print "$file:$line:$name: $lines[$line - 1]\n";
        }
    }
}
