Put the licensed fonts here: `Bootzy.ttf`, `HelveticaWorld-Bold.otf`, and Archivo Expanded (or load it from Google Fonts).

## Archivo Expanded (self-hosted)

`Archivo-Expanded-700.woff2`, `-800.woff2`, `-900.woff2` are static instances of Archivo (width 125, weights 700/800/900), cut from the variable font in google/fonts (`ofl/archivo`) and subset to Latin. Licence: SIL Open Font License 1.1, see `Archivo-OFL.txt`. Copyright the Archivo Project Authors. The boards still load Archivo from Google Fonts; to use these files instead, declare `@font-face { font-family: "Archivo"; font-stretch: 125%; font-weight: 700; src: url(./fonts/Archivo-Expanded-700.woff2) format("woff2"); }` and repeat for 800 and 900.
