# Transmission v1

Text is 1–255 UTF-8 bytes, with lone surrogates rejected. Decode strictly, preserving leading BOM and whitespace. Bitmap is 16×16, row-major, ink 1, first pixel MSB, 32 bytes. Codec 0 raw. Codec 1 emits a control of 128+length−3 then value for runs of 3–130. Emit 1–128 other bytes preceded by length−1. Auto prices full wire and prefers raw on ties.

For 1≤k≤n≤8 protect F R P payload CRC pad. F=2×kind+codec (text 0, bitmap 1), R raw length and P payload length. These are single bytes. CRC-32/ISO-HDLC is little-endian, reflected EDB88320, initial/final XOR FFFFFFFF, over A0 k n w F R P then raw bytes. Zero-pad to k rows of width w=ceil((7+P)/k). Record header: A0|(k−1), ((n−1)<<4)|id, w. Total **n(3+w) ≤100 B** or lower mission cap. Charge 3n headers + 3 fields + P + 4 CRC + kw−7−P pad + (n−k)w parity.

GF(256) modulo 0x11D. XOR adds. k systematic identity rows. Parity row i has inverse(i XOR j) at column j. Disjoint indices make each remaining square Cauchy minor invertible. Any k intact distinct rows suffice. Solve with pivots and verify extras. CRC detects accidental damage without authenticity or unknown-error correction. [Construction](https://web.eecs.utk.edu/~jplank/plank/papers/NCA-2006.pdf)

.100bytes is sorted concatenated survivor records, zero wrapper bytes. Import accepts any order. No shared header, source copy or sidecar. Reject duplicate, inconsistent, unsupported, oversized or malformed frames. Enforce exact lengths, minimal width, zero padding and bounded RLE. Accept alternate valid token splits. Bound reads to 100 B, output to 255 B.

Raw “A”, k=n=1: A0 00 08 00 01 01 41 45 81 36 8B. k=2,n=4 data [01,02] gives parity [7B,F5]. Packed 14 zero, four FF, 14 zero: 8B 00 81 FF 8B 00. At k=3,n=5 costs 40 B vs 80 raw.
