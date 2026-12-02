#!/bin/sh
# Baixa os 330 PNGs com canal alfa (versões "zoom") de draves.org/pix/kdn para source/.
set -e
cd "$(dirname "$0")/.."
mkdir -p source
curl -sL https://draves.org/pix/kdn/ \
  | grep -oE 'href="small/[^"]+"' \
  | sed 's/href="small\///; s/ copy.small.html"//' \
  | while IFS= read -r n; do
      f="source/$(printf %s "$n" | tr ' ' '_').png"
      [ -s "$f" ] && continue
      u="https://draves.org/pix/kdn/large/images/$(printf %s "$n" | sed 's/ /%20/g')%20copy.png"
      curl -sfL "$u" -o "$f" || echo "falhou: $n"
    done
ls source | wc -l
