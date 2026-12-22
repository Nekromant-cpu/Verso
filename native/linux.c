#define _POSIX_C_SOURCE 200809L
#include <elf.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/stat.h>
#include <errno.h>
#include <limits.h>
#include <fcntl.h>
#include "package.h"
#include "voices.h"

/* In the uncompressed AppDir the first files following the SquashFS
   superblock are the package description and Verso.html. Read them
   directly so that ordinary launches do not require FUSE or extraction tools. */
static int save_html(FILE *file,const struct Package *pkg,char path[PATH_MAX],int retry){
    const char *home=getenv("HOME");
    const char *base=getenv("XDG_DATA_HOME");
    if(!base||*base!='/')base=NULL;
    if(!base&&(!home||*home!='/'))return 0;
    char tmp[PATH_MAX];
    int n=snprintf(path,PATH_MAX,"%s%s",base?base:home,base?"/verso":"/.local/share/verso");
    if(n<=0||n>PATH_MAX-80)return 0;
    for(char *s=path+1;;s++){
        if(*s&&*s!='/')continue;
        char c=*s;*s=0;
        if(mkdir(path,0700)&&errno!=EEXIST)return 0;
        *s=c;if(!c)break;
    }
    char voices[PATH_MAX];
    strcpy(voices,path);strcat(voices,"/piper-v1");
    strcpy(tmp,path);strcat(tmp,"/verso-XXXXXX");
    strcat(path,"/");strcat(path,pkg->id);strcat(path,".html");
    int fd=mkstemp(tmp);
    if(fd<0)return 0;
    FILE *out=fdopen(fd,"wb");
    if(!out){close(fd);unlink(tmp);return 0;}
    unsigned char buffer[65537];
    unsigned remaining=pkg->length;
    while(remaining){
        unsigned amount=remaining>65536?65536:remaining;
        if(fread(buffer,1,amount,file)!=amount)break;
        if(remaining==pkg->length && memcmp(buffer,"<!DOCTYPE html>",15))break;
        unsigned skip=0;
        if(remaining==pkg->length){
            buffer[amount]=0;
            const char *marker="<!--verso-native-->";
            const char *slot=strstr((char*)buffer,marker);
            const char *packed="<script type=\"application/octet-stream\" data-pack=";
            if(slot && strncmp(slot+strlen(marker),packed,strlen(packed)) &&
               (!mkdir(voices,0700)||errno==EEXIST)){
                int previous=open(".",O_RDONLY|O_DIRECTORY|O_CLOEXEC);
                int ok=1;
                if(previous>=0 && !chdir(voices)){
                    if(ensure_voices(retry)){
                        skip=(unsigned)(slot-(char*)buffer)+strlen(marker);
                        ok=fwrite(buffer,1,skip,out)==skip && emit_assets(out);
                    }
                    if(fchdir(previous))ok=0;
                }
                if(previous>=0)close(previous);
                if(!ok)break;
            }
        }
        if(fwrite(buffer+skip,1,amount-skip,out)!=amount-skip)break;
        remaining-=amount;
    }
    if(fclose(out)||remaining||rename(tmp,path)){
        unlink(tmp);return 0;
    }
    return 1;
}

int main(int argc,char **argv){
    FILE *file=fopen("/proc/self/exe","rb");
    Elf64_Ehdr header;
    if(!file||fread(&header,1,sizeof header,file)!=sizeof header)return 1;
    long offset=header.e_shoff+header.e_shentsize*header.e_shnum;
    if(argc>1 && !strcmp(argv[1],"--appimage-offset")){printf("%ld\n",offset);return 0;}
    if(argc>1 && !strcmp(argv[1],"--appimage-version")){puts("Verso AppImage runtime 1");return 0;}
    if(argc>1 && !strcmp(argv[1],"--appimage-extract")){
        char size[32],source[PATH_MAX];
        int len=readlink("/proc/self/exe",source,sizeof source-1);
        if(len<=0 || len>=PATH_MAX-1)return 1;
        source[len]=0;
        snprintf(size,sizeof size,"%ld",offset);
        execlp("unsquashfs","unsquashfs","-offset",size,source,argc>2?argv[2]:NULL,(char*)NULL);
        perror("unsquashfs");return 1;
    }
    if(argc>1 && strncmp(argv[1],"--appimage-",11)==0 && strcmp(argv[1],"--appimage-extract-and-run"))return 1;
    struct Package pkg;
    char path[PATH_MAX];
    if(fseek(file,offset+96,SEEK_SET) || fread(&pkg,1,sizeof pkg,file)!=sizeof pkg ||
       !valid(&pkg)||!save_html(file,&pkg,path,argc>1&&!strcmp(argv[1],"--voices"))){
        fputs("Verso konnte die Datei nicht öffnen.\n",stderr);return 1;
    }
    fclose(file);
    execlp("xdg-open","xdg-open",path,(char*)NULL);
    execlp("gio","gio","open",path,(char*)NULL);
    perror("Verso");return 1;
}
