#!/usr/bin/env perl
# Token scan for tools/ci/check-unsafe.sh (P0-50). Usage: unsafe-scan.pl FILE...
# Prints "<file>:<line>:<rule>: <text>" for every hit; the caller decides what the allow-list
# excuses. The compiler is the real control (every crate but the shim forbids unsafe code); this
# scan is a cheap guard and fails closed. Nothing is stripped: comments and strings count as code.
#
# Rules:
#   unsafe         the `unsafe` token anywhere (any file type)
#   allow-unsafe   allow(...unsafe_code...) or expect(...), across line breaks (any file type)
#   include        the identifier `include` in a .rs file, whatever follows it: include!(),
#                  include![], include!{}, `include !`, a `use ... include as x` rename
#   path-attr      `path =` (not `==` or `=>`) in a .rs file, anywhere: #[path], cfg_attr(..., path),
#                  a macro that builds the attribute. A variable named `path` must be renamed.
#   binary         a file that holds a NUL byte or is not valid UTF-8 (rustc reads such a file,
#                  but a text scan cannot be trusted on it)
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
    my @lines = split /\n/, $bytes, -1;
    my @rules = (
        [ 'unsafe',       qr/(?<![A-Za-z0-9_])unsafe(?![A-Za-z0-9_])/ ],
        [ 'allow-unsafe', qr/(?<![A-Za-z0-9_])(?:allow|expect)\s*\([^)]*unsafe_code/ ],
    );
    push @rules,
      [ 'include',   qr/(?<![A-Za-z0-9_])include(?![A-Za-z0-9_])/ ],
      [ 'path-attr', qr/(?<![A-Za-z0-9_])path\s*=(?![=>])/ ]
      if $file =~ /\.rs$/;
    for my $rule (@rules) {
        my ($name, $re) = @$rule;
        while ($bytes =~ /$re/g) {
            my $line = 1 + (() = substr($bytes, 0, $-[0]) =~ /\n/g);
            print "$file:$line:$name: $lines[$line - 1]\n";
        }
    }
}
