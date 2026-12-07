# Byte budget
Hard cap 102,400 B except root .git, including hidden and ignored files. Run node tools/verify-size.mjs --release and --strict-targets. Size formatting: replace each leading two-space level with a tab. Drop optional quotes only on scalar HTML attributes outside scripts, styles and SVG. [Rules](COMPETITION_RULES.md)

The checked-in HTML is the release. Run git archive --format=zip --output=<path> <release-commit> to reproduce the ZIP. Keep the archive and its hash manifest outside the measured tree. --strict-targets checks the original stretch figures.
