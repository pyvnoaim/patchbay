#!/bin/sh
# Installs patchbay on a Mac, or puts the newest version over the one that is there:
#   curl -fsSL https://github.com/pyvnoaim/patchbay/raw/main/install.sh | sh
#
# Why it exists: the builds aren't notarized, so macOS refuses one a browser downloaded until
# Open Anyway. curl doesn't mark its downloads, which also means macOS checks nothing here. So
# this does: the same signature, against the same key, as the app's own updater.
#
# PATCHBAY_FROM and PATCHBAY_TO are for CI, which installs a draft that has no public address.
set -eu

# The key from `plugins.updater.pubkey` in tauri.conf.json. CI's install job fails if they part.
KEY=RWS+K4FZAdIJB97egE3bQaS0D+/lchmdt9IfIa3f2ew8ooK4SRyxWYSl

die() {
  echo "patchbay: $*" >&2
  exit 1
}

# signed <file> <signature>. That is Ed25519 over the file's BLAKE2b hash, and the openssl a Mac
# ships knows neither, while its perl has big numbers. Only public values go through here, so it
# needn't run in constant time.
signed() {
  /usr/bin/perl -MMath::BigInt -MDigest::SHA=sha512 -MMIME::Base64 -e '
    use strict;
    sub slurp { open(my $f, "<:raw", $_[0]) or die "$_[0]: $!\n"; local $/; <$f> }

    # One block of BLAKE2b, unrolled into a sub: a loop over the rounds takes a minute, not seconds.
    my @iv = unpack "q>8", pack "H*", "6a09e667f3bcc908bb67ae8584caa73b3c6ef372fe94f82ba54ff53a5f1d36f1"
      . "510e527fade682d19b05688c2b3e6c1f1f83d9abfb41bd6b5be0cd19137e2179";
    my @order = qw(0123456789abcdef ea489fd61c02b753 b8c052fdae367194 7931dcbe265a40f8
      905724afe1bc683d 2c6a0b834d75fe19 c51fed4a0763928b db7ec13950f4862a 6fe9b308c2d714a5
      a2847615fb9e3cd0 0123456789abcdef ea489fd61c02b753);
    my $rounds = "";
    for my $o (@order) {
      my @m = map { "\$m" . hex } split //, $o;
      for (qw(048c 159d 26ae 37bf 05af 16bc 278d 349e)) {
        my ($a, $b, $c, $d) = map { "\$v" . hex } split //;
        for ([$d, 32, $b, 24], [$d, 16, $b, 63]) {
          my ($x, $r, $y, $s) = @$_;
          $rounds .= "$a += $b + " . shift(@m) . "; $x ^= $a;"
            . "$x = ($x >> $r & " . ((1 << 64 - $r) - 1) . ") | $x << " . (64 - $r) . ";"
            . "$c += $x; $y ^= $c;"
            . "$y = ($y >> $s & " . ((1 << 64 - $s) - 1) . ") | $y << " . (64 - $s) . ";";
        }
      }
    }
    my $names = sub { join ",", map { "\$$_[0]$_" } 0 .. 15 };
    my $block = eval "sub { use integer; my (\$h, \$in, \$n, \$last) = \@_;"
      . "my (" . $names->("m") . ") = unpack q(q<16), \$in;"
      . "my (" . $names->("v") . ") = (\@\$h, \@iv); \$v12 ^= \$n; \$v14 = ~\$v14 if \$last; $rounds"
      . join("", map { "\$h->[$_] ^= \$v$_ ^ \$v" . ($_ + 8) . ";" } 0 .. 7) . "}" or die $@;
    sub blake2b {
      my $data = shift;
      my @h = @iv;
      $h[0] ^= 0x01010040;
      my ($at, $len) = (0, length $data);
      for (; $at + 128 < $len; $at += 128) { $block->(\@h, substr($data, $at, 128), $at + 128, 0) }
      $block->(\@h, pack("a128", substr($data, $at)), $len, 1);
      pack "q<8", @h;
    }

    # Ed25519, RFC 8032 section 5.1.7. Points are (X, Y, Z, T).
    my $two = Math::BigInt->new(2);
    my $p = $two->copy->bpow(255) - 19;
    my $L = $two->copy->bpow(252) + Math::BigInt->new("27742317777372353535851937790883648493");
    sub inv { $_[0]->copy->bmodpow($p - 2, $p) }
    my $d = (-121665 * inv(Math::BigInt->new(121666))) % $p;
    sub num { Math::BigInt->new("0x" . unpack "H*", scalar reverse $_[0]) }
    sub add {
      my ($P, $Q) = @_;
      my $a = ($P->[1] - $P->[0]) * ($Q->[1] - $Q->[0]) % $p;
      my $b = ($P->[1] + $P->[0]) * ($Q->[1] + $Q->[0]) % $p;
      my $c = $P->[3] * $Q->[3] % $p * $d * 2 % $p;
      my $z = $P->[2] * $Q->[2] * 2 % $p;
      my ($e, $f, $g, $h) = ($b - $a, $z - $c, $z + $c, $b + $a);
      [$e * $f % $p, $g * $h % $p, $f * $g % $p, $e * $h % $p];
    }
    sub mul {
      my ($n, $P) = @_;
      my $R = [map { Math::BigInt->new($_) } 0, 1, 1, 0];
      for (split //, substr $n->as_bin, 2) { $R = add($R, $R); $R = add($R, $P) if $_ }
      $R;
    }
    sub point {
      my $y = num($_[0]);
      my $sign = $y >> 255;
      $y = $y % $two->copy->bpow(255);
      die "bad point\n" if $y >= $p;
      my $x2 = ($y * $y - 1) * inv(($d * $y * $y + 1) % $p) % $p;
      my $x = $x2->copy->bmodpow(($p + 3) / 8, $p);
      $x = $x * $two->copy->bmodpow(($p - 1) / 4, $p) % $p if ($x * $x - $x2) % $p != 0;
      die "bad point\n" if ($x * $x - $x2) % $p != 0;
      $x = $p - $x if $x % 2 != $sign;
      [$x, $y, Math::BigInt->new(1), $x * $y % $p];
    }
    sub verify {
      my ($pk, $msg, $sig) = @_;
      my ($R, $S) = (substr($sig, 0, 32), num(substr $sig, 32));
      return 0 if $S >= $L;
      my $A = point($pk);
      $A = [$p - $A->[0], $A->[1], $A->[2], $p - $A->[3]];
      my $B = point("\x58" . "\x66" x 31);
      my $P = add(mul($S, $B), mul(num(sha512($R . $pk . $msg)) % $L, $A));
      my $z = inv($P->[2]);
      my ($x, $y) = ($P->[0] * $z % $p, $P->[1] * $z % $p);
      $y += $two->copy->bpow(255) if $x % 2 == 1;
      num($R) == $y;
    }

    my ($file, $sigfile, $key) = @ARGV;
    my $k = decode_base64($key);
    my $s = decode_base64((split /\n/, decode_base64(slurp($sigfile)))[1]);
    # "ED" is the hashed kind, the only one the app is signed with; then whose key it was.
    die "not a signature\n" unless length $s == 74 && substr($s, 0, 2) eq "ED";
    die "signed with another key\n" unless substr($s, 2, 8) eq substr($k, 2, 8);
    exit(verify(substr($k, 10), blake2b(slurp($file)), substr($s, 10)) ? 0 : 1);
  ' "$1" "$2" "$KEY"
}

# All of it in a function, called on the last line: a download cut off halfway runs nothing.
main() {
  [ "$(uname -s)" = Darwin ] || die "this installs the Mac app. Windows and Linux: https://github.com/pyvnoaim/patchbay#install"
  # Not `uname -m`: in a shell under Rosetta that says Intel.
  if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ]; then arch=aarch64; else arch=x64; fi
  from=${PATCHBAY_FROM:-https://github.com/pyvnoaim/patchbay/releases/latest/download}
  to=${PATCHBAY_TO:-/Applications}
  # Someone without admin rights can't write to /Applications.
  [ -w "$to" ] || { to=$HOME/Applications && mkdir -p "$to"; }
  app=$to/patchbay.app
  # Replacing it under a running copy would break the open sessions.
  if pgrep -f "^$app/Contents/MacOS/" >/dev/null; then die "patchbay is open. Quit it, then run this again"; fi

  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  echo "Downloading patchbay"
  curl -fsSL -o "$tmp/app.tar.gz" "$from/patchbay_$arch.app.tar.gz" || die "the download failed"
  curl -fsSL -o "$tmp/app.sig" "$from/patchbay_$arch.app.tar.gz.sig" || die "the download failed"
  echo "Checking its signature"
  signed "$tmp/app.tar.gz" "$tmp/app.sig" || die "the signature doesn't match, nothing was installed"
  tar -xzf "$tmp/app.tar.gz" -C "$tmp"
  codesign --verify --deep --strict "$tmp/patchbay.app" || die "the app is damaged, nothing was installed"

  if [ -e "$app" ]; then mv "$app" "$tmp/old.app"; fi
  if ! mv "$tmp/patchbay.app" "$app"; then
    if [ -e "$tmp/old.app" ]; then mv "$tmp/old.app" "$app"; fi
    die "couldn't write to $to"
  fi
  echo "Installed: $app"
  [ -n "${PATCHBAY_TO:-}" ] || open "$app"
}

main
