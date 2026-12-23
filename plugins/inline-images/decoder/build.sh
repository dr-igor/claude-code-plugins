#!/bin/sh
set -eu
cd "$(dirname "$0")"
clang --target=wasm32-wasi -O2 -flto -DNDEBUG -DSTBI_ASSERT\(x\)= -idirafter "${STB_INCLUDE_ROOT:-/usr/include}" \
  -mexec-model=reactor -nostartfiles \
  -Wl,--no-entry -Wl,--strip-all -Wl,--lto-O2 -Wl,--max-memory=536870912 -Wl,-z,stack-size=262144 \
  decoder.c -o ../hooks/decoder.wasm
