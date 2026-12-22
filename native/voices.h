/* Optional Linux setup. It runs only in a graphical desktop session and
   fetches versioned public assets only after an affirmative dialog. */
#include <signal.h>
#include <sys/wait.h>

#include "voice-assets.h"

static int wait_for(pid_t child){
    if(child<0)return -1;
    int status;
    while(waitpid(child,&status,0)<0)if(errno!=EINTR)return -1;
    return WIFEXITED(status)?WEXITSTATUS(status):-1;
}
static int prompt(const char *text,int question){
    pid_t pid=fork();
    if(!pid){
        if(question)
            execlp("zenity","zenity","--question","--title=Verso","--no-markup","--text",text,
                   "--ok-label=Stimmen laden","--cancel-label=Ohne Download starten",(char*)NULL);
        else
            execlp("zenity","zenity","--warning","--title=Verso","--no-markup","--text",text,(char*)NULL);
        _exit(127);
    }
    return wait_for(pid);
}
static int valid_asset(const VoiceAsset *asset,const char *file){
    FILE *f=fopen(file,"rb");
    if(!f)return 0;
    char header[4];
    int ok=fread(header,1,4,f)==4&&header[0]!='<'&&!fseek(f,0,SEEK_END);
    long size=ftell(f);
    fclose(f);
    if(!ok||size<asset->min_bytes||size>70000000)return 0;
    if(asset->min_bytes==63201294 && size!=asset->min_bytes)return 0;
    return !asset->signature||!memcmp(header,asset->signature,
        asset->signature[0]=='{'?1:4);
}
static int fetch_voice(const VoiceAsset *asset){
    const char *urls[]={asset->first,asset->second};
    int error=1;
    for(int i=0;i<2;i++){
        char tmp[]="partial-XXXXXX";
        int fd=mkstemp(tmp);
        if(fd<0)return 23;
        pid_t pid=fork();
        if(!pid){
            if(dup2(fd,STDOUT_FILENO)<0)_exit(23);
            close(fd);
            execlp("curl","curl","-q","--fail","--silent","--show-error","--location",
                "--proto","=https","--proto-redir","=https","--connect-timeout","15",
                "--speed-time","30","--speed-limit","256","--max-filesize","70000000",urls[i],(char*)NULL);
            _exit(127);
        }
        close(fd);
        error=wait_for(pid);
        if(!error&&valid_asset(asset,tmp)&&!rename(tmp,asset->name))return 0;
        if(!error)error=-2;
        unlink(tmp);
    }
    return error;
}
static int ensure_voices(int retry){
    if(!getenv("DISPLAY")&&!getenv("WAYLAND_DISPLAY"))return 0;
    int complete=1;
    for(size_t i=0;i<VOICE_COUNT;i++){
        if(!valid_asset(&voice_files[i],voice_files[i].name)){complete=0;break;}
    }
    if(complete)return 1;
    if(!retry&&!access("skip",F_OK))return 0;
    int choice=prompt("Französisch und Deutsch direkt auf diesem Gerät einrichten?\n\nVerso lädt einmalig ca. 160 MB von Hugging Face, UNPKG, cdnjs und ggf. jsDelivr. Die Stimmen funktionieren danach offline. Kartentexte bleiben auf deinem Gerät.\n\nDu kannst auch die lokalen Stimmen deines Browsers nutzen.",1);
    if(choice){
        if(choice==1){FILE *f=fopen("skip","w");if(f)fclose(f);}
        return 0;
    }
    unlink("skip");
    FILE *progress=popen("zenity --progress --no-cancel --auto-close --title=Verso --text='Sprachpakete werden geladen …'","w");
    signal(SIGPIPE,SIG_IGN);
    int err=0;
    size_t i;
    for(i=0;i<VOICE_COUNT;i++){
        if(progress){
            fprintf(progress,"%zu\n# Datei %zu von %zu · %s\n",i*100/VOICE_COUNT,i+1,VOICE_COUNT,
                i<5?"Sprachausgabe":i<7?"Französisch":"Deutsch");
            fflush(progress);
        }
        if(!valid_asset(&voice_files[i],voice_files[i].name)){
            err=fetch_voice(&voice_files[i]);
            if(err)break;
        }
    }
    if(progress){fputs("100\n",progress);pclose(progress);}
    if(err){
        char msg[512];
        snprintf(msg,sizeof msg,"Datei %zu von %zu (%s) konnte nicht geladen werden. %s (Code %d)\n\nBereits geladene Dateien bleiben erhalten. Öffne Verso erneut, um fortzufahren.",
             i+1,VOICE_COUNT,voice_files[i].name,err==6?"Servername nicht erreichbar.":err==22?"Der Server hat die Anfrage abgelehnt.":
             err==127?"Das Programm curl fehlt.":err==23?"Datei konnte nicht gespeichert werden.":err==-2?"Die Datei ist unvollständig.":"Download unterbrochen.",err);
        prompt(msg,0);
    }
    return !err;
}

static int emit_assets(FILE *output){
    unsigned char in[3*8192];
    char out[4*8192];
    for(size_t i=0;i<VOICE_COUNT;i++){
        const char *name=voice_files[i].name;
        FILE *input=fopen(name,"rb");
        if(!input)return 0;
        fprintf(output,"<script type=\"application/octet-stream\" data-pack=\"%s\">",name);
        size_t n;
        while((n=fread(in,1,sizeof in,input))){
            size_t k=voice_base64(in,n,out);
            if(fwrite(out,1,k,output)!=k){fclose(input);return 0;}
        }
        int failed=ferror(input);
        fclose(input);
        if(failed||fputs("</script>\n",output)<0)return 0;
    }
    return 1;
}
