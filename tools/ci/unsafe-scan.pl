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
# Every other file: .rs and .toml files only, after stripping a `//` comment (`#` in TOML) that
# has no quote character before it on its line (so a string or a lifetime before a trailing
# comment makes the comment count as code; that fails closed). Rules there:
#   unsafe, allow-unsafe  as above
#   include        (.rs) as above. It stays banned in every crate, not only the shim: include!
#                  resolves where a macro is called, so a macro_rules! macro exported from another
#                  crate could otherwise carry an un-scanned file into the shim.
#   path-attr      (.rs) `path =` inside an attribute: #[path = ...], #![path ...],
#                  cfg_attr(..., path = ...). Plain `let path = ...` is fine there.
# Prose such as "unsafe to retry" or "include" in a comment is fine outside the shim.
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
