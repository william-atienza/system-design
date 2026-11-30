#!/usr/bin/env perl
# Token scan for tools/ci/check-unsafe.sh (P0-50). Usage: unsafe-scan.pl FILE...
# Prints "<file>:<line>:<rule>: <text>" for every hit; the caller decides what the allow-list
# excuses. It fails closed: when in doubt a line counts as code.
#
# Rules (comments stripped first, see below):
#   unsafe         the `unsafe` token anywhere (any file type)
#   allow-unsafe   allow(...unsafe_code...) or expect(...), across line breaks (any file type)
#   include        the identifier `include` in a .rs file, whatever follows it: include!(),
#                  include![], include!{}, `include !`, a `use ... include as x` rename
#   path-attr      `path =` (not `==` or `=>`) in a .rs file, anywhere: #[path], cfg_attr(..., path),
#                  a macro that builds the attribute. A variable named `path` must be renamed.
# A file outside crates/ or a generated file can only be compiled in through include or path,
# and only a .rs file can be reached without them, so those two rules cover .rs files only.
#
# Comment stripping: `//` (`#` in TOML) and the rest of the line are removed only when no quote
# character comes before the marker on that line, so `"a//"; unsafe {}` is still seen. Block
# comments are not stripped: words inside them count.
use strict;
use warnings;

for my $file (@ARGV) {
    next if -B $file;    # binary files cannot be compiled in as source
    open my $fh, '<', $file or die "cannot read $file: $!";
    my $marker = $file =~ /\.toml$/ ? '#' : '//';
    my $is_rs  = $file =~ /\.rs$/;
    my @lines;
    while (my $line = <$fh>) {
        chomp $line;
        my $at = index $line, $marker;
        $line = substr $line, 0, $at if $at >= 0 && substr($line, 0, $at) !~ /["']/;
        push @lines, $line;
    }
    close $fh;
    my $text = join "\n", @lines;
    my @rules = (
        [ 'unsafe',       qr/(?<![A-Za-z0-9_])unsafe(?![A-Za-z0-9_])/ ],
        [ 'allow-unsafe', qr/(?<![A-Za-z0-9_])(?:allow|expect)\s*\([^)]*unsafe_code/ ],
    );
    push @rules,
      [ 'include',   qr/(?<![A-Za-z0-9_])include(?![A-Za-z0-9_])/ ],
      [ 'path-attr', qr/(?<![A-Za-z0-9_])path\s*=(?![=>])/ ]
      if $is_rs;
    for my $rule (@rules) {
        my ($name, $re) = @$rule;
        while ($text =~ /$re/g) {
            my $line = 1 + (() = substr($text, 0, $-[0]) =~ /\n/g);
            print "$file:$line:$name: $lines[$line - 1]\n";
        }
    }
}
