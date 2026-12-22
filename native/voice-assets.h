/* Versioned assets shared by the desktop launchers. The Windows downloader
   verifies the exact sizes and SHA-256 values before accepting any file. */
#define UNPKG "https://unpkg.com/"
#define JSDELIVR "https://cdn.jsdelivr.net/npm/"
#define PHONEMIZER "@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize"
#define ORTDIST "onnxruntime-web@1.18.0/dist/"
#define CDNJS "https://cdnjs.cloudflare.com/ajax/libs/onnxruntime-web/1.18.0/"
#define HF "https://huggingface.co/rhasspy/piper-voices/"
#define REV "v1.0.0/"
#define SIWIS "fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx"
#define THORSTEN "de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx"

typedef struct {
    const char *name, *first, *second;
    long min_bytes;
    const char *signature;
    unsigned bytes;
    const char *sha256;
} VoiceAsset;
static const VoiceAsset voice_files[]={
    {"phonemes",UNPKG PHONEMIZER ".js",JSDELIVR PHONEMIZER ".js",100000,NULL,
        120714,"fef0c2fc442d24fdef5c7c7cc37d5da2314407640fe11ab1bfe347c723dff19b"},
    {"wasm",UNPKG PHONEMIZER ".wasm",JSDELIVR PHONEMIZER ".wasm",600000,"\0asm",
        635212,"b777cd107a91d2bcc6a1ea46f2c26a662a7407394fe84589198aeaa83dd7a9d6"},
    {"dictionary",UNPKG PHONEMIZER ".data",JSDELIVR PHONEMIZER ".data",17000000,NULL,
        18077249,"29f1025eb23a5b5c192cd14a6efbce4509402ff265405072ee6f7d1a09b78f8c"},
    {"ort",CDNJS "ort.wasm.min.js",JSDELIVR ORTDIST "ort.wasm.min.js",20000,NULL,
        142930,"90533a3fd7006df7f897c0d63c468996da5c8e430e39964d92ebe586c4996614"},
    {"engine",CDNJS "ort-wasm-simd.wasm",JSDELIVR ORTDIST "ort-wasm-simd.wasm",5000000,"\0asm",
        10595041,"f533b5f21790563d7556c611c3835ac65848ee326da2689aac54ed7d9cc8c6a4"},
    {"fr",HF "resolve/" REV SIWIS "?download=true",HF "resolve/" REV SIWIS,63201294,NULL,
        63201294,"641d1ab097da2b81128c076810edb052b385decc8be3381814802a64a73baf99"},
    {"frConfig",HF "raw/" REV SIWIS ".json",HF "resolve/" REV SIWIS ".json",4000,"{",
        4875,"39479916c2db192b5ac9764daddd0c744d83e023ad890c6976c0633ae4df8959"},
    {"de",HF "resolve/" REV THORSTEN "?download=true",HF "resolve/" REV THORSTEN,63201294,NULL,
        63201294,"7e64762d8e5118bb578f2eea6207e1a35a8e0c30595010b666f983fc87bb7819"},
    {"deConfig",HF "raw/" REV THORSTEN ".json",HF "resolve/" REV THORSTEN ".json",4000,"{",
        4819,"974adee790533adb273a1ac88f49027d2a1b8f0f2cf4905954a4791e79264e85"}
};
#define VOICE_COUNT (sizeof voice_files / sizeof *voice_files)

static unsigned voice_base64(const unsigned char *in,unsigned n,char *out){
    const char *abc="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    unsigned k=0;
    for(unsigned j=0;j<n;j+=3){
        unsigned a=in[j],b=j+1<n?in[j+1]:0,c=j+2<n?in[j+2]:0;
        out[k++]=abc[a>>2];out[k++]=abc[((a&3)<<4)|(b>>4)];
        out[k++]=j+1<n?abc[((b&15)<<2)|(c>>6)]:'=';
        out[k++]=j+2<n?abc[c&63]:'=';
    }
    return k;
}
