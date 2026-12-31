// Studio lighting. Linear colour until the final sRGB transfer.
#pragma once
#include "geometry.h"

struct Light {
    float ambient, direct;
    Light operator*(float w) const { return {ambient*w, direct*w}; }
    Light operator+(Light b) const { return {ambient+b.ambient, direct+b.direct}; }
};

float hash(int x, int y) {
    // Interleaved gradient noise, constant across time.
    return fract(52.982f * fract(.06711056f*x + .00583715f*y));
}
float scramble(int x, int y) {
    U k = U(x)*0x8da6b343u + U(y)*0xd8163841u;
    k = (k^(k>>16))*0x7feb352du;
    k = (k^(k>>15))*0x846ca68bu;
    return float((k^(k>>16))>>8)*(1.f/16777216);
}

struct Basis {
    V x, y;
    explicit Basis(V n) {
        float s = copysignf(1, n.z);
        float a = -1/(s+n.z), b = n.x*n.y*a;
        x = {1 + s*n.x*n.x*a, s*b, -s*n.x};
        y = {b, s + n.y*n.y*a, -n.y};
    }
};

Light lightAt(const Scene &s, V p, V n, bool floor, int x, int y, int count) {
    const Basis b(n), lamps(s.key);
    const float aoDist = floor ? min(.48f,max(.065f,s.field*.29f)) : min(.095f,max(.022f,s.field*.14f));
    const float keyDist = min(1.6f,max(.09f,s.field*.78f));
    float ao = 0, direct = 0, total = .00001f;
    int lights = max(1, count/2);
    p = p + n*.000021f;
    // Low discrepancy cosine hemisphere and a large area key. Sample the
    // radius of influence as well, giving recesses a smooth distance falloff.
    float r = 2*PI*hash(x,y);
    float u = cosf(r), v = sinf(r);
    float offset = scramble(x,y), seed = hash(y,x);
    for (int i=0; i<count; ++i) {
        float z = (i + offset)/count;
        V dir = n*sqrtf(1-z) + (b.x*u + b.y*v)*sqrtf(z);
        float t = fract(.2451223f*i + seed);
        ao += s.visible(p,dir,aoDist*(.028f+.972f*t*t)) ? 1.f : 0.f;
        if (i<lights) {
            V light = s.key + (lamps.x*(.72f*u) + lamps.y*(.69f*v))*sqrtf((i+offset)/lights);
            float k = n.dot(light);
            if (k>0) {
                if (s.visible(p, light, keyDist)) direct += k;
                total += k;
            }
        }
        float next = -.7373689f*u - .6754903f*v;
        v = .6754903f*u - .7373689f*v;
        u = next;
    }
    float k = n.dot(s.key);
    float area = k>.65f ? k : .65f*sq(sat((k+.65f)/1.30f));
    return {ao/count, area*direct/total};
}

float segment(float x, float y, float ax, float ay, float bx, float by) {
    float dx=bx-ax, dy=by-ay;
    float t = sat(((x-ax)*dx + (y-ay)*dy)/(dx*dx + dy*dy));
    return sq(x-ax-t*dx) + sq(y-ay-t*dy);
}

// Short, vector-stroked ID stickers on both long faces of the drive.
// 0..10 motor number, 11..14 side / subsystem.
bool glyph(int id, float x, float y) {
    x += .5f; y += .8f;
    constexpr float r = .114f;
    if (x< -r || x>1+r || y< -r || y>1.6f+r) return false;
    if (id==11) return (x<.18f && y>=-.08f) || (y<.11f && x>=0);
    if (id==12) return (x<.16f && y>=-.08f) || (y>.67f && (y>1.48f || y<.87f || x>.83f)) ||
        segment(x,y,.45f,.77f,1.f,0)<r*r;
    if (id==13) return x<.16f || x>.84f || abs(y-.79f)<.11f;
    if (id==14) return segment(x,y,-.06f,1.6f,.18f,0)<r*r || segment(x,y,.18f,0,.5f,.90f)<r*r ||
        segment(x,y,.5f,.90f,.82f,0)<r*r || segment(x,y,.82f,0,1.06f,1.6f)<r*r;
    if (id==1) return abs(x-.55f)<.13f || segment(x,y,.16f,1.34f,.55f,1.6f)<r*r || (y<.1f && x>.12f && x<.97f);
    constexpr int digits[] = {63,6,91,79,102,109,125,7,127,111};
    const int bits = digits[id%10];
    return ((bits&1) && y>1.48f) || ((bits&2) && x>.83f && y>.7f) ||
           ((bits&4) && x>.83f && y<.88f) || ((bits&8) && y<.12f) ||
           ((bits&16) && x<.17f && y<.88f) || ((bits&32) && x<.17f && y>.7f) ||
           ((bits&64) && abs(y-.8f)<.12f);
}

V softbox(const Scene &s, V d, float rough) {
    // Broad softboxes, a narrow striplight and a dark flag reflected in the
    // metals. The coloured rim stays on the far side across station changes.
    float x=d.dot(s.right), y=d.dot(s.up), z=d.dot(-s.look);
    auto strip = [&](float cx, float cy, float w, float h, float a) {
        float dx = (w - abs(x-cx)) / a, dy = (h - abs(y-cy)) / a;
        return sstep(dx + .5f) * sstep(dy + .5f);
    };
    float blur = .027f + .84f*rough*rough;
    float a = strip(-.58f, .61f, .31f, .28f, blur)*sat(1.15f+z);
    float b = strip(.78f, .15f, .09f+.05f*rough, .64f, blur)*sat(1-z);
    float c = strip(.00f, .93f, .67f, .12f, blur);
    float edge = sat((-z-.35f)*2) * (.4f+.6f*abs(y));
    float env = .095f + .51f*sq(y*.5f+.5f) + .19f*sat(-y*1.5f) + edge*.71f;
    env *= 1 - .78f*strip(.24f, .01f, .36f, .21f, blur);
    return V{.90f,.95f,1.04f}*env + (V{1.04f,1.f,.95f}*(a*3.6f) +
        V{.77f,.90f,1.10f}*(b*4.6f) + white*(c*2.0f))*(1.04f-rough);
}

V shade(const Scene &s, const Pixel &hit, V view, Light l) {
    const Material &m = s.items[hit.id].m;
    V base=m.base, n=hit.n, p=hit.local;
    float rough=m.rough, metal=m.metal, hl=sat(m.hl);
    int kind = int(m.kind);
    bool sticker = false;
    if (kind==1) {
        // Subtly different jacket and end caps. Tag the motors only after
        // labelling, with the two harnesses distinguished by a colour tab.
        base = abs(p.z)>.012f ? V{.014f,.019f,.029f} : V{.024f,.032f,.046f};
        if (m.tagAlpha>.001f && abs(p.y)>.01235f) {
            float x=(p.x+.004f)*1000*(p.y>0 ? -1 : 1), y=(p.z+.0014f)*1000;
            if (sq(max(0.f,abs(x)-7.58f)) + sq(max(0.f,abs(y)-4.54f))<.48f*.48f) {
                int prefix = int(m.tag)/100, id = int(m.tag)%100;
                bool wide=id>=10;
                float scale = wide ? 2.84f : 3.12f;
                float dx = (x-.47f)/scale, dy=y/scale;
                bool ink = glyph(prefix+10, dx+(wide ? 1.57f : .82f),dy) ||
                    glyph(id%10, dx-(wide ? 1.53f : .82f),dy) || (wide && glyph(1, dx, dy));
                V label = ink ? V{.008f,.016f,.03f} : V{.87f,.91f,.92f};
                if (x< -6.72f) label = prefix==1 || prefix==3 ? V{.026f,.35f,.67f} : V{.89f,.26f,.033f};
                base = mix(base,label,sat(m.tagAlpha)); rough=.67f; sticker=true;
            }
        }
    } else if (kind==2) {
        float z=p.z+.00985f;
        float r = sqrtf(sq(p.x)+sq(p.y));
        if (z<-.0017f) base = V{.72f,.74f,.72f};
        else if (z<.000035f) {
            base=V{.012f,.055f,.052f};
            if (sq(abs(p.x)-.0135f)+sq(abs(p.y)-.0135f)<sq(.00225f)) { base=V{.68f,.43f,.13f}; metal=.68f; }
        } else if (z>.024f && r<.0057f) {
            base=V{.005f,.016f,.034f};
            rough=.055f; metal=.29f;
            V curve=m.transform.dir({p.x*100,p.y*100,0});
            n=(n+curve).unit();
            if (z>.025f && r>.0039f) base=V{.022f,.036f,.052f};
        } else { base=V{.011f,.016f,.022f}; rough=.36f; }
    } else if (kind==4) {
        // Faint build lines at macro scale. Fade out before the layer pitch
        // reaches the pixel spacing to avoid aliasing during a camera move.
        float k = sat((.00017f - hit.d*s.unit)/.00011f);
        if (k>0) base = base*(1.f+.018f*k*cosf(p.z*2*PI/.00024f));
    } else if (kind==7 && base.x<.12f) {
        base = V{.115f,.14f,.18f}; rough=.31f;
    }
    if (hl>0 && !sticker) {
        float amount = kind==7 || kind==8 ? .97f : kind==4 ? .76f : kind==6 ? .23f : 0.f;
        base=mix(base,V{1.f,.168f,.008f},amount*hl);
        metal *= 1-.60f*hl;
        rough=mix(rough,.42f,.58f*hl);
    }
    float ndv=sat(n.dot(view));
    V reflection = n*(2*ndv)-view;
    float sky = .5f+.5f*n.y;
    float fill = sat(n.dot((s.right*.81f - s.look*.55f + s.up*.1f).unit()));
    float bounce = .153f+.132f*sky+.158f*fill;
    V irradiance = V{.855f,.959f,1.083f}*bounce + V{1.04f,1.011f,.953f}*(1.13f*l.direct);
    float ao = sat(l.ambient);
    float occ = .092f+.908f*ao*sqrtf(ao);
    V diff = base*irradiance*((1-metal)*occ);
    float rim = sq(sq(1-ndv))*(1-ndv);
    V f0 = mix(white*(.024f+.013f*(1-rough)),base,metal);
    V spec = mix(f0, white*(1.f-rough*.59f),rim);
    V env = softbox(s,reflection,rough);
    V gloss = spec*env*((.14f+.86f*ao)*(1-.40f*rough));
    float lift = kind==7 || kind==8 ? .32f : .072f;
    return diff + gloss + base*(hl*lift*occ);
}

float srgb(float x) {
    // Soft shoulder for light filament and polished hardware.
    if (x>.73f) x = .73f + .27f*(1-expf(-(x-.73f)*3.704f));
    return x <= .0031308f ? 12.92f*x : 1.055f*powf(x,1.f/2.4f)-.055f;
}
