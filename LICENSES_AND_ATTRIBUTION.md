# Third-party attribution and licensing

The SFX library (`production/sfx-library/`) records source, license and proof for each sound in `catalog.json`. It currently holds only sounds synthesised for CAS Studio, with no third-party audio.

The source project `artemnovitckii/claude-animation-skills` declares an MIT License. If CAS copies or adapts source files from it, include the original copyright and permission notice in the distribution and identify modified files where practical.

GSAP, Three.js, Playwright, FFmpeg and HyperFrames each have their own licenses and distribution conditions. Review the exact version/license before bundling binaries or redistributing dependencies. This foundation package does not bundle their source or binaries.

`@cas/scene-runtime` bundles the decompressor of `brotli` 2.2.0 (https://github.com/devongovett/brotli.js, MIT License per its `package.json`), a JavaScript port of Google's Brotli, to read WOFF2 fonts. Include its license notice when distributing a build.
