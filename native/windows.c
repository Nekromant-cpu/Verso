/* Save Verso's HTML and optional offline voices under Local AppData,
   then open the page with the user's default HTML viewer. */
#include "package.h"
typedef unsigned short WCHAR;
typedef unsigned int DWORD;
typedef void *HANDLE;
extern void ExitProcess(DWORD) __attribute__((noreturn));
extern int MessageBoxW(HANDLE,const WCHAR*,const WCHAR*,DWORD);
extern DWORD GetModuleFileNameW(HANDLE,WCHAR*,DWORD);
extern HANDLE CreateFileW(const WCHAR*,DWORD,DWORD,void*,DWORD,DWORD,HANDLE);
extern int ReadFile(HANDLE,void*,DWORD,DWORD*,void*);
extern int WriteFile(HANDLE,const void*,DWORD,DWORD*,void*);
extern int SetFilePointerEx(HANDLE,long long,long long*,DWORD);
extern int CloseHandle(HANDLE);
extern int SHGetFolderPathW(HANDLE,int,HANDLE,DWORD,WCHAR*);
extern int CreateDirectoryW(const WCHAR*,void*);
extern int GetTempFileNameW(const WCHAR*,const WCHAR*,DWORD,WCHAR*);
extern int MoveFileExW(const WCHAR*,const WCHAR*,DWORD);
extern int DeleteFileW(const WCHAR*);
extern long long ShellExecuteW(HANDLE,const WCHAR*,const WCHAR*,const WCHAR*,const WCHAR*,int);

static WCHAR program[32768], path[512], temp[260],folder[260];
static unsigned char chunk[65536];
static struct Package pkg;
static const HANDLE invalid=(HANDLE)-1;
enum {OPEN_EXISTING=3, TRUNCATE_EXISTING=5, FROM_END=2, REPLACE=1, LOCAL_APP_DATA=28};
static int read_exact(HANDLE input,void *buffer,DWORD n){
    DWORD got;
    return ReadFile(input,buffer,n,&got,0)&&got==n;
}
static int write_exact(HANDLE output,const void *buffer,DWORD n){
    DWORD written;
    return WriteFile(output,buffer,n,&written,0)&&written==n;
}
#include "windows-voices.h"

static int copy_html(HANDLE input,HANDLE output){
    DWORD remaining=pkg.length;
    while(remaining){
        DWORD n=remaining>sizeof chunk?sizeof chunk:remaining;
        if(!read_exact(input,chunk,n))return 0;
        DWORD skip=0;
        if(remaining==pkg.length){
            if(chunk[0]!='<'||chunk[1]!='!'||chunk[2]!='D')return 0;
            if(!add_voices(output,folder,&skip,n))return 0;
        }
        if(!write_exact(output,chunk+skip,n-skip))return 0;
        remaining-=n;
    }
    return 1;
}
static int unpack(HANDLE input){
    if(!SetFilePointerEx(input,-64,0,FROM_END)||!read_exact(input,&pkg,sizeof pkg)||!valid(&pkg))return 0;
    if(!SetFilePointerEx(input,-64LL-pkg.length,0,FROM_END))return 0;
    if(SHGetFolderPathW(0,LOCAL_APP_DATA,0,0,path)<0)return 0;
    int pos=0;
    while(path[pos])pos++;
    if(pos>185)return 0;
    for(int i=0;L"\\Verso"[i];i++)path[pos++]=L"\\Verso"[i];
    for(int i=0;i<=pos;i++)folder[i]=path[i];
    CreateDirectoryW(path,0);
    if(!GetTempFileNameW(path,L"mot",0,temp))return 0;
    path[pos++]='\\';
    for(int i=0;pkg.id[i];i++)path[pos++]=pkg.id[i];
    for(int i=0;L".html"[i];i++)path[pos++]=L".html"[i];
    HANDLE out=CreateFileW(temp,0x40000000u,0,0,TRUNCATE_EXISTING,0,0);
    int ok=0;
    if(out!=invalid){
        ok=copy_html(input,out);
        if(!CloseHandle(out))ok=0;
    }
    if(ok&&MoveFileExW(temp,path,REPLACE))return 1;
    DeleteFileW(temp);
    return 0;
}
void start(void){
    DWORD len=GetModuleFileNameW(0,program,32768);
    int ok=0;
    if(len && len<32768){
        HANDLE input=CreateFileW(program,0x80000000u,7,0,OPEN_EXISTING,0,0);
        if(input!=invalid){ok=unpack(input);CloseHandle(input);}
    }
    if(ok && ShellExecuteW(0,L"open",path,0,0,1)>32)ExitProcess(0);
    MessageBoxW(0,ok?L"Bitte lege einen Standardbrowser für HTML-Dateien fest.":L"Verso konnte die Karten nicht öffnen. Prüfe die Datei und den freien Speicherplatz.",L"Verso",16);
    ExitProcess(1);
}
