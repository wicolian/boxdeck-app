# boxdeck web client

Base tag `v0.1.18-nightly.20261223.6701`. Only the web client ships. Keep the official server and its authentication, the native apps, shared contracts and the desktop bridge unchanged.

## Scene

`apps/web/deps/boxdeck-mind.zip` is a git archive of [the scene](https://github.com/wicolian/boxdeck/commit/29b2daaae80b75aa6e051a9669c5ae3e1dbd1912). The web build serves the four files unchanged. Rebuild the archive in that repository with

```sh
git archive --format=zip 29b2daaae80b75aa6e051a9669c5ae3e1dbd1912 mind/mind-scene.js mind/mind-shapes.js mind/vendor/three.js mind/vendor/three-LICENSE.txt > boxdeck-mind.zip
```
