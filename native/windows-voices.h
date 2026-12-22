/* Optional first-run setup for the small Windows package. Only versioned,
   constant HTTPS URLs are requested, never card content or user input. */
#ifndef NULL
#define NULL ((void *)0)
#endif
#include "voice-assets.h"

extern HANDLE WinHttpOpen(const WCHAR*,DWORD,const WCHAR*,const WCHAR*,DWORD);
extern int WinHttpSetTimeouts(HANDLE,int,int,int,int);
extern HANDLE WinHttpConnect(HANDLE,const WCHAR*,unsigned short,DWORD);
extern HANDLE WinHttpOpenRequest(HANDLE,const WCHAR*,const WCHAR*,const WCHAR*,const WCHAR*,const WCHAR**,DWORD);
extern int WinHttpSendRequest(HANDLE,const WCHAR*,DWORD,void*,DWORD,DWORD,unsigned long long);
extern int WinHttpReceiveResponse(HANDLE,void*);
extern int WinHttpQueryHeaders(HANDLE,DWORD,const WCHAR*,void*,DWORD*,DWORD*);
extern int WinHttpReadData(HANDLE,void*,DWORD,DWORD*);
extern int WinHttpCloseHandle(HANDLE);
extern int CryptHashCertificate2(const WCHAR*,DWORD,void*,const unsigned char*,DWORD,unsigned char*,DWORD*);
extern DWORD GetLastError(void);
extern short GetAsyncKeyState(int);
extern int GetFileSizeEx(HANDLE,long long*);
extern DWORD GetFileAttributesW(const WCHAR*);
extern void *VirtualAlloc(void*,unsigned long long,DWORD,DWORD);
extern int VirtualFree(void*,unsigned long long,DWORD);
extern int wsprintfW(WCHAR*,const WCHAR*,...);

// The shell's IProgressDialog runs its own UI thread while WinHTTP reads.
typedef struct ProgressDialog Dialog;
struct ProgressMethods {
    void *query,*add;
    DWORD (*release)(Dialog*);
    int (*start)(Dialog*,HANDLE,void*,DWORD,void*);
    int (*stop)(Dialog*);
    int (*title)(Dialog*,const WCHAR*);
    void *animation;
    int (*cancelled)(Dialog*);
    int (*progress)(Dialog*,DWORD,DWORD);
    void *progress64;
    int (*line)(Dialog*,DWORD,const WCHAR*,int,void*);
};
struct ProgressDialog { const struct ProgressMethods *v; };
// Only these two shell identifiers are needed from the Windows SDK.
static const DWORD CLSID_ProgressDialog[]={0xf8383852,0x11d1fcd3,0x6000b9a6,0xd45bdf97};
static const DWORD IID_IProgressDialog[]={0xebbc7c04,0x11d2315e,0x60002fb6,0xd45bdf97};
extern int CoInitializeEx(void*,DWORD);
extern int CoCreateInstance(const void*,void*,DWORD,const void*,void**);
extern void CoUninitialize(void);
static Dialog *progress;
static int com_ready;
static void start_progress(void){
    com_ready=CoInitializeEx(NULL,2)>=0;
    if(!com_ready || CoCreateInstance(CLSID_ProgressDialog,NULL,1,IID_IProgressDialog,(void**)&progress)<0)return;
    progress->v->title(progress,L"Verso · Offline-Stimmen");
    progress->v->start(progress,NULL,NULL,0,NULL);
}
static void stop_progress(void){
    if(progress){
        progress->v->stop(progress);
        progress->v->release(progress);
        progress=NULL;
    }
    if(com_ready)CoUninitialize();
    com_ready=0;
}

static WCHAR voice_dir[260],voice_path[260],partial[260];
static unsigned char *packs[VOICE_COUNT];
static char encoded[65536];

static int matches(const VoiceAsset *asset,const unsigned char *data){
    unsigned char hash[32];
    DWORD size=sizeof hash;
    if(!CryptHashCertificate2(L"SHA256",0,NULL,data,asset->bytes,hash,&size)||size!=32)return 0;
    const char *digits="0123456789abcdef";
    for(unsigned i=0;i<32;i++){
        if(asset->sha256[2*i]!=digits[hash[i]>>4] || asset->sha256[2*i+1]!=digits[hash[i]&15])return 0;
    }
    return 1;
}
static int read_cached(const VoiceAsset *asset,unsigned char *data){
    HANDLE f=CreateFileW(voice_path,0x80000000u,1,NULL,OPEN_EXISTING,0,NULL);
    if(f==invalid)return 0;
    long long length;
    int ok=GetFileSizeEx(f,&length)&&length==asset->bytes&&read_exact(f,data,asset->bytes);
    CloseHandle(f);
    return ok&&matches(asset,data);
}
static int store_cached(const VoiceAsset *asset,const unsigned char *data){
    if(!GetTempFileNameW(voice_dir,L"mot",0,partial))return 0;
    HANDLE f=CreateFileW(partial,0x40000000u,0,NULL,TRUNCATE_EXISTING,0,NULL);
    if(f!=invalid){
        int ok=write_exact(f,data,asset->bytes);
        if(CloseHandle(f)&&ok&&MoveFileExW(partial,voice_path,REPLACE))return 1;
    }
    DeleteFileW(partial);
    return 0;
}

enum {SUCCESS,NETWORK,HTTP_ERROR,BAD_DATA,CANCELLED,DISK_ERROR,MEMORY_ERROR};
static DWORD error_code;
static WCHAR host[80];
static int download_file(HANDLE session,const char *url,const VoiceAsset *asset,
                         unsigned char *data,DWORD completed,DWORD total){
    WCHAR resource[256];
    // Only the literal https:// URLs in voice-assets.h reach this function.
    unsigned i=0;
    url+=8;
    while(url[i] && url[i]!='/' && i<79){host[i]=url[i];i++;}
    if(url[i]!='/')return BAD_DATA;
    host[i]=0;url+=i;
    for(i=0;url[i]&&i<255;i++)resource[i]=url[i];
    if(url[i])return BAD_DATA;
    resource[i]=0;
    if(progress)progress->v->line(progress,2,host,0,NULL);
    int status=NETWORK;
    HANDLE connection=WinHttpConnect(session,host,443,0),request=NULL;
    if(!connection)goto done;
    request=WinHttpOpenRequest(connection,L"GET",resource,NULL,NULL,NULL,0x00800000u); // HTTPS
    if(!request || !WinHttpSendRequest(request,NULL,0,NULL,0,0,0) || !WinHttpReceiveResponse(request,NULL))goto done;
    DWORD code=0,size=sizeof code;
    if(!WinHttpQueryHeaders(request,19|0x20000000u,NULL,&code,&size,NULL))goto done;
    if(code!=200){status=HTTP_ERROR;error_code=code;goto done;}
    DWORD bytes=0;
    for(;;){
        if(progress && progress->v->cancelled(progress)){status=CANCELLED;goto done;}
        DWORD got,left=asset->bytes+1-bytes;
        if(!WinHttpReadData(request,data+bytes,left<65536?left:65536,&got))goto done;
        if(!got)break;
        bytes+=got;
        if(bytes>asset->bytes){status=BAD_DATA;goto done;}
        if(progress)progress->v->progress(progress,completed+bytes,total);
    }
    status=bytes==asset->bytes&&matches(asset,data)?SUCCESS:BAD_DATA;
done:
    if(status==NETWORK)error_code=GetLastError();
    if(request)WinHttpCloseHandle(request);
    if(connection)WinHttpCloseHandle(connection);
    return status;
}
static void explain_failure(unsigned index,int status){
    static WCHAR msg[720],reason[220];
    if(status==HTTP_ERROR)wsprintfW(reason,L"%s antwortet mit HTTP %u.",host,error_code);
    else if(status==NETWORK)wsprintfW(reason,L"Verbindung zu %s fehlgeschlagen (Windows-Fehler %u).",host,error_code);
    else if(status==BAD_DATA)wsprintfW(reason,L"Die Datei von %s ist unvollständig oder weicht von der erwarteten Version ab.",host);
    else if(status==MEMORY_ERROR)wsprintfW(reason,L"Zu wenig Arbeitsspeicher.");
    else wsprintfW(reason,L"Speichern fehlgeschlagen. Prüfe den freien Speicherplatz.");
    wsprintfW(msg,L"Datei %u von %u konnte nicht geladen werden.\n%s\n\nBereits geladene Dateien bleiben erhalten. Öffne die EXE erneut, um fortzufahren. Alternativ kannst du die Ausgabe mit beiden Stimmen verwenden.",index+1,(unsigned)VOICE_COUNT,reason);
    MessageBoxW(NULL,msg,L"Verso · Offline-Stimmen",0x30);
}
static int prepare_packs(const WCHAR *folder){
    static WCHAR skip[260];
    // unpack() limits the parent directory to 191 characters.
    wsprintfW(voice_dir,L"%s\\piper-v1",folder);
    wsprintfW(skip,L"%s\\skip",voice_dir);
    DWORD total=0,completed=0;
    for(unsigned j=0;j<VOICE_COUNT;j++)total+=voice_files[j].bytes;
    HANDLE session=NULL;
    int result=SUCCESS;
    unsigned i;
    for(i=0;i<VOICE_COUNT;i++){
        const VoiceAsset *a=&voice_files[i];
        wsprintfW(voice_path,L"%s\\%S",voice_dir,a->name);
        packs[i]=VirtualAlloc(NULL,a->bytes+1,0x3000,4); // reserve and commit read/write memory
        if(!packs[i]){result=MEMORY_ERROR;break;}
        if(read_cached(a,packs[i])){completed+=a->bytes;continue;}
        if(!session){
            if(GetFileAttributesW(skip)!=0xffffffffu && !(GetAsyncKeyState(0x11)&0x8000))return 0;
            int choice=MessageBoxW(NULL,
                L"Französisch und Deutsch für die Offline-Aussprache einrichten?\n\n"
                L"Verso lädt einmalig ca. 160 MB von Hugging Face, UNPKG, cdnjs und ggf. jsDelivr. Kartentexte bleiben auf deinem Gerät.\n\n"
                L"Mit „Nein“ öffnet sich die App ohne Download. Halte beim nächsten Öffnen die Strg-Taste gedrückt, um die Stimmen später zu laden.",
                L"Verso · Stimmen laden",0x24);
            CreateDirectoryW(voice_dir,NULL);
            if(choice!=6){
                if(choice==7){
                    HANDLE mark=CreateFileW(skip,0x40000000u,0,NULL,2,0,NULL);
                    if(mark!=invalid)CloseHandle(mark);
                }
                return 0;
            }
            DeleteFileW(skip);
            start_progress();
            session=WinHttpOpen(L"Verso/1.0",4,NULL,NULL,0); // automatic proxy configuration
            if(!session){error_code=GetLastError();result=NETWORK;break;}
            WinHttpSetTimeouts(session,15000,15000,30000,30000);
        }
        if(progress){
            WCHAR line[96];
            wsprintfW(line,L"Datei %u von %u · %s",i+1,(unsigned)VOICE_COUNT,
                i<5?L"Sprachausgabe":i<7?L"Französisch":L"Deutsch");
            progress->v->line(progress,1,line,0,NULL);
        }
        for(unsigned attempt=0;attempt<2;attempt++){
            if(progress&&progress->v->cancelled(progress)){result=CANCELLED;break;}
            result=download_file(session,attempt?a->second:a->first,a,packs[i],completed,total);
            if(result==SUCCESS||result==CANCELLED)break;
        }
        if(result!=SUCCESS)break;
        if(!store_cached(a,packs[i])){result=DISK_ERROR;break;}
        completed+=a->bytes;
    }
    if(session)WinHttpCloseHandle(session);
    stop_progress();
    if(result!=SUCCESS&&result!=CANCELLED)explain_failure(i,result);
    return result==SUCCESS;
}

static int emit_packs(HANDLE out){
    const char open[]="<script type=\"application/octet-stream\" data-pack=\"";
    const char close[]="</script>\n";
    for(unsigned i=0;i<VOICE_COUNT;i++){
        const VoiceAsset *asset=&voice_files[i];
        unsigned n=0;
        while(asset->name[n])n++;
        if(!write_exact(out,open,sizeof open-1)||!write_exact(out,asset->name,n)||!write_exact(out,"\">",2))return 0;
        for(unsigned pos=0;pos<asset->bytes;){
            n=asset->bytes-pos;
            if(n>49152)n=49152; // divisible by three, so only the last block can have padding
            if(!write_exact(out,encoded,voice_base64(packs[i]+pos,n,encoded)))return 0;
            pos+=n;
        }
        if(!write_exact(out,close,sizeof close-1))return 0;
    }
    return 1;
}
static int add_voices(HANDLE out,const WCHAR *folder,unsigned *skip,DWORD size){
    const char marker[]="<!--verso-native-->",packed[]="<script type=\"application/octet-stream\" data-pack=";
    for(unsigned pos=0;pos+sizeof marker+sizeof packed-2<=size;pos++){
        unsigned j=0;
        while(marker[j]&&chunk[pos+j]==(unsigned char)marker[j])j++;
        if(marker[j])continue;
        pos+=j;
        j=0;
        while(packed[j]&&chunk[pos+j]==(unsigned char)packed[j])j++;
        if(!packed[j])return 1; // already bundled, no cache access or network
        int ok=1;
        if(prepare_packs(folder)){
            *skip=pos;
            ok=write_exact(out,chunk,pos)&&emit_packs(out);
        }
        for(unsigned k=0;k<VOICE_COUNT;k++){
            if(packs[k])VirtualFree(packs[k],0,0x8000);
            packs[k]=NULL;
        }
        return ok;
    }
    return 1;
}
