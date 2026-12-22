/* Compile the actual Windows launcher with file, dialog and HTTP adapters.
   All input is local. This tests launcher logic, not the Windows OS. */
#include <assert.h>
#include <stdio.h>
#include <stdlib.h>
#include <stdarg.h>
#include <sys/stat.h>
#include <string.h>
#include <unistd.h>
#include <openssl/sha.h>
#include "../native/windows.c"

static int prompts,warnings,requests,choice,ctrl,cancel,fail_index=-1,corrupt_index=-1;
static unsigned request_index;
static char server[128],url[400];
static FILE *source;
static const char *narrow(const WCHAR *s){
    static char buf[4][1024];
    static unsigned k;
    char *t=buf[k++%4];
    unsigned i=0;
    for(;s[i];i++){assert(i<1023);t[i]=s[i]=='\\'?'/':(char)s[i];}
    t[i]=0;return t;
}
int wsprintfW(WCHAR *out,const WCHAR *fmt,...){
    va_list ap;va_start(ap,fmt);
    int i=0;
    while(*fmt){
        if(*fmt!='%'){out[i++]=*fmt++;continue;}
        fmt++;
        if(*fmt=='s'){
            const WCHAR *p=va_arg(ap,const WCHAR*);
            while(*p)out[i++]=*p++;
        }else if(*fmt=='S'){
            const char *p=va_arg(ap,const char*);
            while(*p)out[i++]=*p++;
        }else{
            assert(*fmt=='u');
            char buf[16];snprintf(buf,sizeof buf,"%u",va_arg(ap,unsigned));
            for(char *p=buf;*p;p++)out[i++]=*p;
        }
        fmt++;
    }
    va_end(ap);out[i]=0;return i;
}
int SHGetFolderPathW(HANDLE h,int id,HANDLE token,DWORD flags,WCHAR *out){
    assert(id==28);wsprintfW(out,L"data");return 0;
}
int CreateDirectoryW(const WCHAR *name,void *opts){return !mkdir(narrow(name),0700);}
int GetTempFileNameW(const WCHAR *dir,const WCHAR *prefix,DWORD id,WCHAR *out){
    wsprintfW(out,L"%s\\temporary",dir);return 1;
}
HANDLE CreateFileW(const WCHAR *name,DWORD access,DWORD share,void *security,DWORD mode,DWORD attributes,HANDLE tpl){
    FILE *f=fopen(narrow(name),mode==OPEN_EXISTING?"rb":"wb");return f?(HANDLE)f:invalid;
}
int SetFilePointerEx(HANDLE h,long long offset,long long *pos,DWORD method){
    assert(method==FROM_END);return !fseek(h,offset,SEEK_END);
}
int ReadFile(HANDLE h,void *buf,DWORD n,DWORD *got,void *o){*got=fread(buf,1,n,h);return !ferror(h);}
int WriteFile(HANDLE h,const void *buf,DWORD n,DWORD *got,void *o){*got=fwrite(buf,1,n,h);return !ferror(h);}
int CloseHandle(HANDLE h){return !fclose(h);}
int MoveFileExW(const WCHAR *a,const WCHAR *b,DWORD flags){
    const char *from=narrow(a);return !rename(from,narrow(b));
}
int DeleteFileW(const WCHAR *p){return !unlink(narrow(p));}
DWORD GetFileAttributesW(const WCHAR *p){return access(narrow(p),F_OK)?0xffffffffu:0;}
int GetFileSizeEx(HANDLE h,long long *size){
    struct stat s;if(fstat(fileno(h),&s))return 0;*size=s.st_size;return 1;
}
void *VirtualAlloc(void *p,unsigned long long n,DWORD flags,DWORD prot){return malloc(n);}
int VirtualFree(void *p,unsigned long long n,DWORD flags){free(p);return 1;}
int CryptHashCertificate2(const WCHAR *algorithm,DWORD flags,void *param,const unsigned char *data,
                          DWORD n,unsigned char *hash,DWORD *len){
    assert(!strcmp(narrow(algorithm),"SHA256")&&*len==32);return SHA256(data,n,hash)!=NULL;
}
int MessageBoxW(HANDLE window,const WCHAR *text,const WCHAR *title,DWORD flags){
    if(flags==0x24){prompts++;return choice;}
    assert(flags==0x30);warnings++;return 1;
}
short GetAsyncKeyState(int key){assert(key==0x11);return ctrl?-32768:0;}
DWORD GetLastError(void){return 12007;}
int CoInitializeEx(void *p,DWORD flags){return 0;}
void CoUninitialize(void){}
static int start_ui(Dialog *p,HANDLE parent,void *child,DWORD flags,void *reserved){return 0;}
static int stop_ui(Dialog *p){return 0;}
static DWORD release_ui(Dialog *p){return 0;}
static int title_ui(Dialog *p,const WCHAR *s){return 0;}
static int line_ui(Dialog *p,DWORD row,const WCHAR *s,int compact,void *reserved){return 0;}
static int cancelled_ui(Dialog *p){return cancel;}
static int progress_ui(Dialog *p,DWORD n,DWORD total){assert(n<=total);return 0;}
int CoCreateInstance(const void *cls,void *outer,DWORD flags,const void *iid,void **result){
    static const struct ProgressMethods methods={
        .release=release_ui,.start=start_ui,.stop=stop_ui,.title=title_ui,
        .line=line_ui,.cancelled=cancelled_ui,.progress=progress_ui
    };
    static Dialog d={&methods};*result=&d;return 0;
}
HANDLE WinHttpOpen(const WCHAR *agent,DWORD type,const WCHAR *proxy,const WCHAR *bypass,DWORD flags){
    assert(prompts&&choice==6);return (HANDLE)1;
}
int WinHttpSetTimeouts(HANDLE h,int a,int b,int c,int d){return 1;}
HANDLE WinHttpConnect(HANDLE h,const WCHAR *hostname,unsigned short port,DWORD reserved){
    assert(port==443);strcpy(server,narrow(hostname));return (HANDLE)2;
}
HANDLE WinHttpOpenRequest(HANDLE h,const WCHAR *verb,const WCHAR *resource,const WCHAR *version,
                          const WCHAR *ref,const WCHAR **types,DWORD flags){
    assert(flags==0x00800000u&&!strcmp(narrow(verb),"GET"));
    snprintf(url,sizeof url,"https://%s%s",server,narrow(resource));
    for(unsigned i=0;i<VOICE_COUNT;i++){
        if(strcmp(url,voice_files[i].first)&&strcmp(url,voice_files[i].second))continue;
        requests++;request_index=i;
        if(!strcmp(server,"unpkg.com"))return NULL; // first source blocked
        source=fopen(voice_files[i].name,"rb");assert(source);return (HANDLE)3;
    }
    abort();
}
int WinHttpSendRequest(HANDLE h,const WCHAR *headers,DWORD n,void *body,DWORD size,DWORD total,unsigned long long id){
    assert(!body&&!size&&!total);return 1;
}
int WinHttpReceiveResponse(HANDLE h,void *reserved){return 1;}
int WinHttpQueryHeaders(HANDLE h,DWORD query,const WCHAR *name,void *buf,DWORD *size,DWORD *index){
    assert(query==(19|0x20000000u));*(DWORD*)buf=((int)request_index==fail_index)?503:200;return 1;
}
int WinHttpReadData(HANDLE h,void *buf,DWORD n,DWORD *got){
    int corrupt=(int)request_index==corrupt_index&&!ftell(source);
    *got=fread(buf,1,n,source);
    if(corrupt&&*got)((unsigned char*)buf)[0]^=1;
    return !ferror(source);
}
int WinHttpCloseHandle(HANDLE h){if(h==(HANDLE)3){fclose(source);source=NULL;}return 1;}

static void launch(const char *file,int expect_prompts,int expect_warnings,int expect_requests,const char *expected){
    prompts=warnings=requests=0;
    memset(path,0,sizeof path);
    FILE *f=fopen(file,"rb");assert(f&&unpack(f));fclose(f);
    assert(prompts==expect_prompts&&warnings==expect_warnings&&requests==expect_requests);
    assert(!strcmp(narrow(path),"data/Verso/motli-de-fr-1.html"));
    FILE *a=fopen(narrow(path),"rb"),*b=fopen(expected,"rb");
    assert(a&&b);
    unsigned char other[sizeof chunk];
    for(;;){
        size_t n=fread(chunk,1,sizeof chunk,a);
        assert(n==fread(other,1,sizeof other,b));
        if(memcmp(chunk,other,n)){
            unsigned j=0;while(chunk[j]==other[j])j++;
            fprintf(stderr,"Mismatch %s -> %s at byte %ld, actual %.15s, expected %.15s\n",
                file,expected,ftell(a)-(long)n+j,chunk+j,other+j);
            abort();
        }
        if(!n)break;
    }
    fclose(a);fclose(b);
}
int main(void){
    mkdir("data",0700);
    launch("full.exe",0,0,0,"full.html");
    assert(access("data/Verso/piper-v1",F_OK));
    choice=7;
    launch("small.exe",1,0,0,"small.html");
    launch("small.exe",0,0,0,"small.html");
    puts("PASS embedded version and declined setup make no requests");
    ctrl=1;choice=6;cancel=1;
    launch("small.exe",1,0,0,"small.html");
    ctrl=cancel=0;fail_index=1;
    launch("small.exe",1,1,4,"small.html");
    assert(!access("data/Verso/piper-v1/phonemes",F_OK));
    fail_index=-1;corrupt_index=3;
    launch("small.exe",1,1,6,"small.html");
    assert(access("data/Verso/piper-v1/ort",F_OK));
    puts("PASS cancel, blocked source, HTTP 503, rejected modified download, retained completed files");
    corrupt_index=-1;
    launch("small.exe",1,0,6,"full.html");
    launch("small.exe",0,0,0,"full.html");
    puts("PASS resumed setup and offline restart both give the exact bundled HTML");
    return 0;
}
