// Shared buffers and Embree instances. All distances are in metres.
#pragma once
#include <embree4/rtcore.h>
#include <algorithm>
#include <array>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstdint>
#include <memory>
#include <unordered_map>
#include <vector>

using std::min;
using std::max;
using std::abs;
using std::vector;
using U = uint32_t;
constexpr float PI = 3.14159265f;
float sat(float x) { return min(1.f, max(0.f, x)); }
float sq(float x) { return x * x; }
float sstep(float x) { x = sat(x); return x*x*(3 - 2*x); }
float fract(float x) { return x - floorf(x); }

struct V {
    float x, y, z;
    V operator+(V o) const { return { x + o.x, y + o.y, z + o.z }; }
    V operator-(V o) const { return { x - o.x, y - o.y, z - o.z }; }
    V operator-() const { return {-x, -y, -z}; }
    V operator*(float t) const { return {x*t, y*t, z*t}; }
    V operator*(V o) const { return {x*o.x, y*o.y, z*o.z}; }
    V operator/(float t) const { return *this * (1.f/t); }
    float dot(V o) const { return x*o.x + y*o.y + z*o.z; }
    V cross(V o) const { return {y*o.z - z*o.y, z*o.x - x*o.z, x*o.y - y*o.x}; }
    float length() const { return sqrtf(dot(*this)); }
    V unit() const { return *this * (1.f/sqrtf(max(dot(*this), 1e-30f))); }
};
template<class T> T mix(T a, T b, float f) { return a + (b-a)*f; }
constexpr V white{1,1,1}, zero{0,0,0}, worldUp{0,1,0};

struct Transform {
    float v[16];
    V dir(V d) const {
        return { v[0]*d.x + v[4]*d.y + v[8]*d.z, v[1]*d.x + v[5]*d.y + v[9]*d.z, v[2]*d.x + v[6]*d.y + v[10]*d.z };
    }
};

[[noreturn]] void fail(const char *msg) {
    fprintf(stderr, "Renderer error: %s\n", msg);
    exit(1);
}
template<class T> void readData(T *p, size_t n = 1) {
    if (fread(p, sizeof(T), n, stdin) != n) fail("incomplete packet");
}

struct Tri { U v[3]; };
struct Edge { V normal; float slope; };
struct Bevel { Edge edge[3]; };
struct Surface {
    RTCScene scene{};
    vector<V> pos, norm;
    vector<Tri> tri;
    vector<Bevel> bevel;
    ~Surface() { if (scene) rtcReleaseScene(scene); }

    // Reconnect hard-normal seams by position. Distances to the three edges
    // are linear in barycentric coordinates. Blend only at genuine creases,
    // conserving the CAD silhouette and keeping holes their original size.
    void bevels() {
        struct Q {
            int x,y,z;
            bool operator==(Q r) const { return x==r.x && y==r.y && z==r.z; }
        };
        struct Hash {
            size_t operator()(Q a) const { return U(a.x)*73856093u ^ U(a.y)*19349663u ^ U(a.z)*83492791u; }
        };
        std::unordered_map<Q,U,Hash> ids;
        vector<U> verts;
        for (V v : pos) {
            Q q{int(roundf(v.x*1000000)), int(roundf(v.y*1000000)), int(roundf(v.z*1000000))};
            verts.push_back(ids.emplace(q, ids.size()).first->second);
        }
        std::unordered_map<uint64_t, U> adj;
        vector<V> normals;
        bevel.resize(tri.size());
        for (U i=0; i<tri.size(); ++i) {
            const auto &t = tri[i].v;
            V g = (pos[t[1]] - pos[t[0]]).cross(pos[t[2]] - pos[t[0]]);
            V n = g.unit();
            if (n.dot(norm[t[0]] + norm[t[1]] + norm[t[2]]) < 0) n = -n;
            normals.push_back(n);
            for (int j=0; j<3; ++j) {
                U a=t[(j+1)%3], b=t[(j+2)%3];
                float len = (pos[a] - pos[b]).length();
                if (len<1e-7f) continue;
                bevel[i].edge[j].slope = g.length()/len;
                auto key = (uint64_t(min(verts[a],verts[b])) << 32) + max(verts[a],verts[b]);
                auto pair = adj.emplace(key,3*i+j);
                if (pair.second) continue;
                U k = pair.first->second, other = k/3;
                float d = n.dot(normals[other]);
                if (d < .93f && d > -.56f) {
                    bevel[i].edge[j].normal = normals[other];
                    bevel[other].edge[k%3].normal = n;
                }
                adj.erase(pair.first);
            }
        }
    }

    void load(RTCDevice dev, U nv, U nt, bool moving) {
        // Embree float3 reads may extend to 16 bytes past the last vertex start.
        pos.resize(nv+1); norm.resize(nv); tri.resize(nt);
        readData(pos.data(), nv); readData(norm.data(), nv); readData(tri.data(), nt);
        for (auto &t:tri) for (U ix:t.v) if (ix>=nv) fail("triangle index out of bounds");
        if (!moving) bevels();
        scene = rtcNewScene(dev);
        if (moving) rtcSetSceneBuildQuality(scene, RTC_BUILD_QUALITY_LOW);
        RTCGeometry g = rtcNewGeometry(dev, RTC_GEOMETRY_TYPE_TRIANGLE);
        rtcSetSharedGeometryBuffer(g, RTC_BUFFER_TYPE_VERTEX, 0, RTC_FORMAT_FLOAT3, pos.data(), 0, sizeof(V), nv);
        rtcSetSharedGeometryBuffer(g, RTC_BUFFER_TYPE_INDEX, 0, RTC_FORMAT_UINT3, tri.data(), 0, sizeof(Tri), nt);
        rtcCommitGeometry(g);
        rtcAttachGeometry(scene, g);
        rtcReleaseGeometry(g);
        rtcCommitScene(scene);
    }
};

struct Material {
    float geom, kind;
    V base;
    float rough, metal, hl, tag, tagAlpha;
    Transform transform;
};
static_assert(sizeof(Material)==26*sizeof(float));
static_assert(sizeof(V)==3*sizeof(float));

struct Instance {
    Material m;
    const Surface *s;
    float bevelSize;
};
struct Camera {
    V eye, target;
    float tanFov, floor;
};
struct Pixel {
    V n, local;
    float d;
    int id;
};

struct Scene {
    RTCScene top{};
    vector<Instance> items;
    Camera camera;
    V right, up, look, key;
    float unit, field;
    int w,h,q;
    bool grid;
    ~Scene() { if (top) rtcReleaseScene(top); }

    void load(RTCDevice dev, const std::unordered_map<U, std::unique_ptr<Surface>> &geo) {
        U a[5];
        readData(a,5);
        w = int(a[0]); h = int(a[1]); q = int(a[2]); grid = a[4];
        if (w<4 || h<4 || w>8192 || h>8192 || q<0 || q>5 || a[3]>50000) fail("invalid frame size or quality");
        readData(&camera);
        look = (camera.target-camera.eye).unit();
        right = look.cross(worldUp).unit();
        up = right.cross(look).unit();
        unit = camera.tanFov*2/h;
        field = unit*h*(camera.target-camera.eye).length();
        key = (-right*.85f + up*1.45f - look*.83f + worldUp*.38f).unit();
        top = rtcNewScene(dev);
        items.resize(a[3]);
        for (U i=0; i<items.size(); ++i) {
            Instance &inst = items[i];
            auto &m = inst.m;
            readData(&m);
            inst.s = geo.at(U(m.geom)).get();
            inst.bevelSize = m.kind==7 ? .000065f : m.kind==6 ? .000082f : m.kind==4 ? .00024f : .00015f;
            RTCGeometry g = rtcNewGeometry(dev, RTC_GEOMETRY_TYPE_INSTANCE);
            rtcSetGeometryInstancedScene(g, inst.s->scene);
            rtcSetGeometryTransform(g, 0, RTC_FORMAT_FLOAT4X4_COLUMN_MAJOR, m.transform.v);
            rtcCommitGeometry(g);
            rtcAttachGeometryByID(top, g, i);
            rtcReleaseGeometry(g);
        }
        rtcCommitScene(top);
    }

    V rayDir(float x, float y) const {
        return (look + right*((x-w*.5f)*unit) + up*((h*.5f-y)*unit)).unit();
    }

    Pixel trace(V dir) const {
        const auto &o = camera.eye;
        RTCRayHit ray{{o.x,o.y,o.z, .00025f, dir.x,dir.y,dir.z,0, 80,~0u,0,0},{}};
        auto &hit = ray.hit;
        for (;;) {
            hit.geomID = RTC_INVALID_GEOMETRY_ID;
            rtcIntersect1(top, &ray);
            if (hit.geomID==RTC_INVALID_GEOMETRY_ID) return {zero,zero,80,-1};
            int id = int(hit.instID[0]);
            const auto &inst = items[id];
            const auto &s = *inst.s;
            const auto &t = s.tri[hit.primID].v;
            float a = 1-hit.u-hit.v;
            V p = s.pos[t[0]]*a + s.pos[t[1]]*hit.u + s.pos[t[2]]*hit.v;
            if (inst.m.kind==3) {
                // Expanded-metal tray, same two interleaved diamonds as cart.js.
                float x = abs(fract(p.x/.015f)-.5f), z = abs(fract(p.z/.0075f)-.5f);
                if (x/.4f+z/.37f<1 || (.5f-x)/.4f+(.5f-z)/.37f<1) {
                    ray.ray.tnear = ray.ray.tfar + .000004f;
                    ray.ray.tfar = 80;
                    continue;
                }
            }
            V n = s.norm[t[0]]*a + s.norm[t[1]]*hit.u + s.norm[t[2]]*hit.v;
            if (n.dot(n)<.1f) n = V{hit.Ng_x,hit.Ng_y,hit.Ng_z}.unit();
            if (!s.bevel.empty()) {
                const auto &b = s.bevel[hit.primID];
                const float bary[3]={a,hit.u,hit.v};
                for (int j=0; j<3; ++j) {
                    float k = bary[j]*b.edge[j].slope;
                    if (k<inst.bevelSize && b.edge[j].normal.dot(b.edge[j].normal)>.5f) {
                        n = n + b.edge[j].normal*sq(1-k/inst.bevelSize);
                    }
                }
            }
            n = inst.m.transform.dir(n).unit();
            if (n.dot(dir)>0) n = -n;
            return {n, p, ray.ray.tfar, id};
        }
    }

    bool visible(V o, V d, float length) const {
        RTCRay r{o.x,o.y,o.z,.000012f,d.x,d.y,d.z,0,length,~0u,0,0};
        rtcOccluded1(top, &r);
        return r.tfar>=0;
    }
};
