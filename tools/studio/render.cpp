// Offline CPU renderer for the assembly guide. Read packets from scene.mjs,
// write tightly packed RGB frames or individual PPM proofs with --ppm.
#include "studio.h"
#include <chrono>
#include <cstring>
#include <omp.h>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#endif

struct Frame {
    const Scene &s;
    int w, h, stride, offset, fw, fh, samples, aa;
    vector<Pixel> g;
    vector<Light> light;
    vector<float> floor;
    vector<unsigned char> rgb;
    explicit Frame(const Scene &sc) : s(sc), w(sc.w), h(sc.h) {
        stride = s.q<1 ? 4 : s.q<4 ? 2 : 1;
        offset = s.q<1 ? 7 : s.q<3 ? 5 : 4;
        samples = std::array<int,6>{6,8,15,26,30,64}[s.q];
        aa = std::array<int,6>{1,4,6,9,12,20}[s.q];
        fw = (w+offset-1)/offset+1;
        fh = (h+offset-1)/offset+1;
        g.resize(w*h); light.resize(w*h); floor.resize(fw*fh); rgb.resize(3*w*h);
    }

    void geometry() {
        #pragma omp parallel for schedule(dynamic,4)
        for (int y=0; y<h; ++y) for (int x=0; x<w; ++x) {
            V dir = s.rayDir(x+.5f, y+.5f);
            auto &p = g[y*w+x] = s.trace(dir);
            if ((x%stride)||(y%stride)||p.id<0) continue;
            V pos = s.camera.eye + dir*p.d;
            light[y*w+x] = lightAt(s, pos, p.n, false, x/stride,y/stride, samples);
        }
    }

    void ground() {
        if (s.camera.eye.y<s.camera.floor) return;
        vector<float> occlusion(fw*fh);
        #pragma omp parallel for schedule(dynamic,2)
        for (int y=0; y<fh; ++y) for (int x=0; x<fw; ++x) {
            V dir = s.rayDir(x*offset+.5f, y*offset+.5f);
            if (dir.y>-.03f) continue;
            V pos = s.camera.eye + dir*((s.camera.floor-s.camera.eye.y)/dir.y);
            if (abs(pos.y-s.camera.target.y)>s.field*1.55f) continue;
            Light l = lightAt(s, pos, worldUp, true, x,y, samples+4);
            float direct = s.key.y>.65f ? s.key.y : .65f*sq(sat((s.key.y+.65f)/1.30f));
            occlusion[y*fw+x] = max(0.f, 1-l.ambient)*.86f + sat(1-l.direct/direct)*.133f;
        }
        #pragma omp parallel for schedule(static)
        for (int y=0; y<fh; ++y) for (int x=0; x<fw; ++x) {
            float value=0, weight=0;
            for (int j=max(y-3,0); j<=min(y+3,fh-1); ++j) for (int i=max(x-3,0); i<=min(x+3,fw-1); ++i) {
                float a = sq(sat(1-(sq(x-i)+sq(y-j))*.058f));
                weight+=a; value+=occlusion[j*fw+i]*a;
            }
            floor[y*fw+x] = min(.88f,value/weight*.90f + occlusion[y*fw+x]*.10f);
        }
    }

    V backdrop(float x, float y) const {
        float u=(x-.5f)/offset, v=(y-.5f)/offset;
        int i = max(0,int(u)), j = max(0,int(v)), k = j*fw+i;
        float shade = mix(mix(floor[k],floor[k+1],u-i),mix(floor[k+fw],floor[k+fw+1],u-i),v-j);
        float a=x/w, b=y/h;
        float falloff = .16f*sq(a-.20f) + .204f*sq(b-.16f) + .061f*b;
        V bg = V{.965f,1.006f,1.039f} - V{1.36f,1.16f,.927f}*falloff;
        if (s.grid && s.camera.eye.y>s.camera.floor) {
            V dir = s.rayDir(x,y);
            if (dir.y<-.1f) {
                V p = s.camera.eye + dir*((s.camera.floor-s.camera.eye.y)/dir.y);
                float pitch = max(.004f,s.field/h*100);
                auto mark = [pitch](float a) { return sat(1-abs(fract(a*100+.5f)-.5f)/pitch); };
                bg=bg*(1-.12f*max(mark(p.x),mark(p.z)));
            }
        }
        return bg*(white - V{1.0f,.92f,.82f}*shade);
    }

    // Cross-bilateral reconstruction, rejecting samples on the opposite side
    // of a wall or on another moving part. Uses depth in pixel units.
    Light gather(int x, int y, const Pixel &p) const {
        Light value{0,0};
        float sum=0;
        const int rad = stride*4;
        float scale=1/(p.d*s.unit*rad+.000045f);
        int top = max(0, ((y+stride-1)/stride)*stride-rad);
        int left = max(0, ((x+stride-1)/stride)*stride-rad);
        for (int j=top; j<=min(y+rad,h-1); j+=stride) for (int i=left; i<=min(x+rad,w-1); i+=stride) {
            int k = j*w+i;
            const Pixel &b = g[k];
            if (p.id!=b.id) continue;
            float diff = p.n.dot(b.n);
            if (diff<.63f) continue;
            float pos = (sq(x-i)+sq(y-j))/(rad*rad);
            float d = (p.d-b.d)*scale;
            float kN = sq(diff);
            float wgt=sq(sat(1.f-.89f*pos))*kN*kN/(1.f+2*d*d);
            value=value+light[k]*wgt; sum+=wgt;
        }
        if (sum<.025f) return {.83f, .84f*sat(s.key.dot(p.n))};
        return value*(1/sum);
    }

    bool edge(int x, int y, const Pixel &p) const {
        if (aa<=1) return false;
        const int k=y*w+x;
        for (int dx: {-w,-1,1,w}) {
            if (k+dx<0 || k+dx>=w*h) continue;
            const Pixel &b = g[k+dx];
            if (p.id!=b.id) return true;
            if (p.id<0) continue;
            if (p.n.dot(b.n)<.989f || abs(p.d-b.d)>p.d*s.unit*2.2f) return true;
        }
        if (p.id>=0) {
            auto &m=s.items[p.id].m;
            if (m.kind==1 && m.tagAlpha>.001f && abs(p.local.y)>.01232f && abs(p.local.x+.004f)<.009f && abs(p.local.z+.0014f)<.006f) return true;
            if (m.kind==3 || m.kind==2 || m.kind==7) return true;
        }
        return false;
    }

    // A narrow, antialiased contour carries the cue on multi-material
    // assemblies so the viewer can still identify ports, labels and lenses.
    float contour(int x, int y, const Pixel &p) const {
        if (p.id<0) return 0;
        auto &m=s.items[p.id].m;
        if (m.hl<=.005f || m.kind>=7) return 0;
        float radius = min(6.f, max(1.35f, h*.00185f));
        int r = int(radius+1);
        int d2 = 100;
        for (int j=max(0,y-r);j<=min(h-1,y+r);j++) {
            for (int i=max(0,x-r);i<=min(w-1,x+r);i++) {
                int id=g[j*w+i].id;
                if (id==p.id || (id>=0 && s.items[id].m.hl>.7f*m.hl)) continue;
                int k=(i-x)*(i-x)+(j-y)*(j-y);
                d2=min(k,d2);
            }
        }
        return .95f*sat(m.hl)*sstep(radius+.46f-sqrtf(float(d2)));
    }

    void finish() {
        #pragma omp parallel for schedule(dynamic,2)
        for (int y=0; y<h; ++y) for (int x=0; x<w; ++x) {
            int k = y*w+x;
            const Pixel &p=g[k];
            bool refine=edge(x,y,p);
            Light l = p.id>=0 ? gather(x,y,p) : Light{};
            V bg = backdrop(x+.5f,y+.5f), color{};
            if (!refine) {
                color = p.id<0 ? bg : shade(s,p,-s.rayDir(x+.5f,y+.5f),l);
            } else {
                // Fixed stratified pattern. Screen-space noise does not crawl
                // over still objects when a different component moves.
                for (int i=0; i<aa; ++i) {
                    float dx=(i+.5f)/aa;
                    float dy=fract(.5f+(i-(aa-1)*.5f)*.618034f);
                    V dir=s.rayDir(x+dx,y+dy);
                    Pixel a=s.trace(dir);
                    if (a.id<0) color=color+bg;
                    else {
                        Light b = (a.id==p.id && a.n.dot(p.n)>.94f && abs(a.d-p.d)<p.d*s.unit*4) ? l : gather(x,y,a);
                        color=color+shade(s,a,-dir,b);
                    }
                }
                color = color/float(aa);
            }
            float ink=contour(x,y,p);
            if (ink>0) color=mix(color,V{1.44f,.14f,.006f},ink);
            float noise=hash(x,y);
            auto quant = [noise](float a) { return (unsigned char)min(255.f,max(0.f,srgb(a)*255.f+noise)); };
            rgb[k*3]=quant(color.x); rgb[k*3+1]=quant(color.y); rgb[k*3+2]=quant(color.z);
        }
    }
};

int main(int argc, char **argv) {
#ifdef _WIN32
    // Neither geometry packets nor RGB pixels can tolerate CR/LF conversion.
    _setmode(_fileno(stdin), _O_BINARY);
    _setmode(_fileno(stdout), _O_BINARY);
#endif
    bool ppm=argc>1 && !strcmp(argv[1],"--ppm");
    if (!getenv("OMP_NUM_THREADS")) omp_set_num_threads(min(4,omp_get_max_threads()));
    RTCDevice dev = rtcNewDevice(nullptr);
    if (!dev) fail("cannot create Embree device");
    rtcSetDeviceErrorFunction(dev, [](void*, RTCError, const char *str){ fail(str); }, nullptr);
    std::unordered_map<U,std::unique_ptr<Surface>> geo;
    int frames=0;
    U op;
    using Clock = std::chrono::steady_clock;
    auto start = Clock::now();
    auto time = [&](){ return std::chrono::duration<double>(Clock::now()-start).count(); };
    while (fread(&op,sizeof(op),1,stdin)==1) {
        if (op==1) {
            U a[4];
            readData(a,4);
            if (!a[1] || !a[2] || a[1]>10000000 || a[2]>10000000) fail("invalid buffer size");
            geo[a[0]]=std::make_unique<Surface>();
            geo[a[0]]->load(dev,a[1],a[2],a[3]!=0);
        } else if (op==2) {
            double t0=time();
            Scene scene; scene.load(dev,geo);
            Frame f(scene);
            f.geometry();
            double t1=time();
            f.ground();
            double t2=time();
            f.finish();
            ++frames;
            if (getenv("PROFILE")) fprintf(stderr,"#%d   geometry %.3f s   ground %.3f s   resolve %.3f s   total %.3f s\n",frames,t1-t0,t2-t1,time()-t2,time()-t0);
            if (ppm) printf("P6\n%d %d\n255\n",f.w,f.h);
            if (fwrite(f.rgb.data(),1,f.rgb.size(),stdout)!=f.rgb.size()) fail("write");
            fflush(stdout);
        } else fail("unknown packet");
    }
    geo.clear(); rtcReleaseDevice(dev);
    if (getenv("PROFILE")) fprintf(stderr,"%d frames in %.2f s\n",frames,time());
    return frames ? 0 : 1;
}
