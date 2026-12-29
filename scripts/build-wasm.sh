#!/usr/bin/env bash
# Rebuild the Rust module and embed it in src/lib/wasm/textfix.ts
# Needs: rustup target add wasm32-unknown-unknown
set -e
cd "$(dirname "$0")/.."
(cd rust/textfix && cargo build --release --target wasm32-unknown-unknown)
node -e '
const fs=require("fs"), f="src/lib/wasm/textfix.ts";
const b=fs.readFileSync("rust/textfix/target/wasm32-unknown-unknown/release/textfix.wasm").toString("base64");
fs.writeFileSync(f, fs.readFileSync(f,"utf8").replace(/const B64 = \x27[^\x27]*\x27;/, "const B64 = \x27"+b+"\x27;"));'
