# Third-party notices

Verso's original source and artwork are released under GPL-3.0-only. The following bundled components retain their own licenses.

| Component | Origin | License |
| --- | --- | --- |
| Adwaita Sans | [GNOME Adwaita Fonts](https://gitlab.gnome.org/GNOME/adwaita-fonts) | [SIL Open Font License 1.1](assets/AdwaitaSans-LICENSE.txt) |
| qrcode-generator 1.4.4 | [Kazuhiko Arase](https://github.com/kazuhikoarase/qrcode-generator) | [MIT](assets/qrcode-LICENSE.txt) |
| jsQR 1.4.0 | [cozmo](https://github.com/cozmo/jsQR) | [Apache 2.0](assets/jsQR-LICENSE.txt) |

The two QR libraries run locally. Their distributed JavaScript is included unmodified. The web build embeds their license texts. The Paris illustration was made with an image generator for this project. The project includes the [prompt](assets/Illustration.md). The Verso mark is drawn in [SVG](assets/verso.svg).

## Optional speech downloads

The repository and default application do not ship speech models, phonemizer binaries or the ONNX runtime. The user can choose to download them for offline use. The downloads have separate terms. Check the linked sources before redistributing a voice-enabled bundle.

- [Piper voices, version 1.0.0](https://huggingface.co/rhasspy/piper-voices/tree/v1.0.0) with [SIWIS](https://datashare.ed.ac.uk/handle/10283/2353) (French dataset, CC BY 4.0, University of Edinburgh) and [Thorsten](https://github.com/thorstenMueller/Thorsten-Voice) (German dataset, CC0).
- [Piper phonemization with eSpeak NG](https://www.npmjs.com/package/@diffusionstudio/piper-wasm/v/1.0.0).
- [ONNX Runtime Web 1.18.0](https://github.com/microsoft/onnxruntime/tree/v1.18.0/js/web).
