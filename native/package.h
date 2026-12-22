/* Verso packages contain the same HTML as the standalone site plus a
   64-byte description. Only a fixed prefix and a collection ID form the
   local filename. No user-authored path is ever passed to the OS. */
struct Package {
    char format[8];
    unsigned int length;
    char id[52];
};
_Static_assert(sizeof(struct Package)==64, "Package header");

static int valid(const struct Package *p) {
    for(int i=0;i<8;i++) if(p->format[i]!="VERSO001"[i])return 0;
    if(p->length<16 || p->length>536870912 || !p->id[0])return 0;
    for(int i=0;i<52;i++){
        char c=p->id[i];
        if(!c)return 1;
        if(!((c>='a'&&c<='z')||(c>='A'&&c<='Z')||(c>='0'&&c<='9')||c=='-'||c=='_'))return 0;
    }
    return 0;
}
