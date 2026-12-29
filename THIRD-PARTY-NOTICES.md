# Third-party notices

This project embeds provider and model brand marks as inline SVG strings in `client.js`, and adapts the provider/model brand-resolution design from [`prgrmrwy/dsh-sidebar-session-provider-icon`](https://github.com/prgrmrwy/dsh-sidebar-session-provider-icon).

The embedded SVG files are unmodified copies of the upstream assets redistributed by that reference project. Its third-party notice is reproduced below; its `src/client/assets/` paths describe the original files, whose markup is embedded in `client.js` here. In this implementation, both the model-vendor corner (`-sub`) and gateway-transit corner (`-via`) suffix their SVG ids to avoid collisions. The plugin uses a different optional React rendering path for DSH session rows rather than copying the reference's standalone DOM-injection runtime.

## Reference project license

The brand-resolution logic is adapted from the MIT-licensed reference project:

```
MIT License

Copyright (c) 2026 ohmydsh contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

# Third-party notices

This package redistributes brand icon files. The copyright in those files is held by their
upstream projects, and both upstreams license them under the MIT License. The MIT License
requires the copyright notice and the permission notice to travel with every copy, so both are
reproduced in full below. Nothing in this file grants any right in the trademarks or brand
names concerned — see [Trademarks](#trademarks) at the end.

## Brand SVG assets from `@lobehub/icons-static-svg@1.94.0`

21 of the 23 files in `src/client/assets/` are unmodified copies of icons published in
[`@lobehub/icons-static-svg@1.94.0`](https://www.npmjs.com/package/@lobehub/icons-static-svg)
([lobehub/lobe-icons](https://github.com/lobehub/lobe-icons)). The upstream URL and SHA-256
checksum of every copy are recorded file by file in
the reference project's `src/client/assets/README.md` (not shipped here).

```
MIT License

Copyright (c) 2023 LobeHub

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## `src/client/assets/opencode.svg`

An unmodified copy of `packages/ui/src/assets/icons/provider/opencode.svg` from
[`anomalyco/opencode`](https://github.com/anomalyco/opencode) at commit
`5e75e5e9901f0d178f425bfb47f1bd46cbe78a59`.

```
MIT License

Copyright (c) 2025 opencode

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## `src/client/assets/magpie.svg`

An unmodified copy of `internal/provider/magpie.svg` from
[`yetone/magpie`](https://github.com/yetone/magpie) at commit
`ba1dc7f975666e50308ef7bf8173c8a8e91c553b`.

```
MIT License

Copyright (c) 2026 yetone

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## `workbuddy` brand mark

The embedded WorkBuddy icon is the unmodified `icons/dsh-connect-workbuddy-128.png` from [`dsh-connect-workbuddy@5.43.4`](https://github.com/dingminhua/dsh-connect-workbuddy). It is embedded as a base64 `image/png` inside a small SVG wrapper so it uses the same 14px/10px sizing pipeline as the other marks. This project is not affiliated with or endorsed by WorkBuddy; the mark is used only to identify a session's actual selected provider.

```
MIT License

Copyright (c) 2026 LaoDing

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Rendering notes

The files on disk are byte-for-byte copies of the upstream SVGs, checksummed in
`src/client/assets/README.md`. Everything below happens in the browser at render time and is
recorded here because it changes what is displayed:

- The injected `<svg>` root element receives `width`, `height`, `aria-hidden` and
  `style="display:block;color:currentColor"`; `width`, `height` and `style` attributes already
  present on the root are dropped. For the 12 files that carry their own brand colours this has
  no visual effect. For the 10 single-colour marks drawn with `currentColor`
  (`anthropic`, `grok`, `hermes`, `kimi`, `longcat`, `mimo`, `openai`, `opencode`, `pi`, `trae`)
  the mark is painted in the host theme's foreground colour instead of black or white.
- `magpie.svg` carries no `fill` at all (magpie's own pages colour it with CSS
  `fill: currentColor`), so SVG would paint it black and it would vanish on a dark theme. For
  this file only, the injected root additionally receives `fill="currentColor"`, giving it the
  host theme's foreground colour like the single-colour marks above.
- For the corner (model) instance of a composite badge, `id` attributes and `url(#…)` references
  are suffixed with `-sub`, so two copies of the same file on one page cannot resolve each
  other's gradient or clip-path definitions.

No path data, colour value, aspect ratio or viewBox is rewritten.

## Trademarks

All brand names and logos are the trademarks or registered trademarks of their respective
owners. They are used here only to identify the provider route or model that the user has
actually selected in DeepSeek Harness. Their use does not imply any affiliation with,
sponsorship of, or endorsement by any brand owner, and no brand owner has reviewed or approved
this plugin. The plugin's own name and its own icon contain no third-party brand.

Brand art is resolved from a single table in `src/client/logos.ts` and a single asset directory,
so a brand can be removed or replaced in one commit if an owner asks.
