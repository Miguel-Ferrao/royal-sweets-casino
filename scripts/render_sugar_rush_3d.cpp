// High-craft 3D SDF Raymarcher + Subsurface Scattering PBR Renderer for Sugar Rush 1000
// Renders 512x512 4x-SSAA transparent RGBA sprites and 1280x720 3D Pastel Candy Factory background.

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <fstream>
#include <iostream>
#include <string>
#include <vector>

#ifdef _OPENMP
#include <omp.h>
#endif

struct Vec3 {
  float x, y, z;
  Vec3() : x(0), y(0), z(0) {}
  Vec3(float v) : x(v), y(v), z(v) {}
  Vec3(float x_, float y_, float z_) : x(x_), y(y_), z(z_) {}
  Vec3 operator+(const Vec3& o) const { return {x + o.x, y + o.y, z + o.z}; }
  Vec3 operator-(const Vec3& o) const { return {x - o.x, y - o.y, z - o.z}; }
  Vec3 operator-() const { return {-x, -y, -z}; }
  Vec3 operator*(float s) const { return {x * s, y * s, z * s}; }
  Vec3 operator*(const Vec3& o) const { return {x * o.x, y * o.y, z * o.z}; }
  Vec3 operator/(float s) const { return {x / s, y / s, z / s}; }
};

static inline Vec3 operator*(float s, const Vec3& v) { return v * s; }
static inline float dot3(const Vec3& a, const Vec3& b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
static inline Vec3 cross3(const Vec3& a, const Vec3& b) {
  return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x};
}
static inline float len3(const Vec3& v) { return std::sqrt(dot3(v, v)); }
static inline Vec3 norm3(const Vec3& v) {
  float l = len3(v);
  return l > 1e-6f ? v / l : Vec3(0, 1, 0);
}
static inline float clampf(float x, float a, float b) { return std::max(a, std::min(b, x)); }
static inline float lerpf(float a, float b, float t) { return a + (b - a) * t; }
static inline Vec3 lerp3(const Vec3& a, const Vec3& b, float t) { return a + (b - a) * t; }
static inline float smoothstepf(float e0, float e1, float x) {
  float t = clampf((x - e0) / (e1 - e0), 0.0f, 1.0f);
  return t * t * (3.0f - 2.0f * t);
}

static inline Vec3 rotX(const Vec3& p, float a) {
  float c = std::cos(a), s = std::sin(a);
  return {p.x, c * p.y - s * p.z, s * p.y + c * p.z};
}
static inline Vec3 rotY(const Vec3& p, float a) {
  float c = std::cos(a), s = std::sin(a);
  return {c * p.x + s * p.z, p.y, -s * p.x + c * p.z};
}
static inline Vec3 rotZ(const Vec3& p, float a) {
  float c = std::cos(a), s = std::sin(a);
  return {c * p.x - s * p.y, s * p.x + c * p.y, p.z};
}

// Smooth boolean primitives
static inline float smin(float a, float b, float k) {
  float h = clampf(0.5f + 0.5f * (b - a) / k, 0.0f, 1.0f);
  return lerpf(b, a, h) - k * h * (1.0f - h);
}
static inline float smax(float a, float b, float k) {
  return -smin(-a, -b, k);
}

// SDF primitives
static inline float sdSphere(const Vec3& p, float r) { return len3(p) - r; }

static inline float sdEllipsoid(const Vec3& p, const Vec3& r) {
  float k0 = len3({p.x / r.x, p.y / r.y, p.z / r.z});
  float k1 = len3({p.x / (r.x * r.x), p.y / (r.y * r.y), p.z / (r.z * r.z)});
  return k0 * (k0 - 1.0f) / std::max(k1, 1e-5f);
}

static inline float sdCapsule(const Vec3& p, const Vec3& a, const Vec3& b, float r) {
  Vec3 pa = p - a, ba = b - a;
  float h = clampf(dot3(pa, ba) / std::max(dot3(ba, ba), 1e-6f), 0.0f, 1.0f);
  return len3(pa - ba * h) - r;
}

static inline float sdCylinderY(const Vec3& p, float r, float h) {
  float dx = std::sqrt(p.x * p.x + p.z * p.z) - r;
  float dy = std::abs(p.y) - h;
  return std::min(std::max(dx, dy), 0.0f) + std::sqrt(std::max(dx, 0.0f) * std::max(dx, 0.0f) + std::max(dy, 0.0f) * std::max(dy, 0.0f));
}

static inline float sdTorusZ(const Vec3& p, float R, float r) {
  float qx = std::sqrt(p.x * p.x + p.y * p.y) - R;
  return std::sqrt(qx * qx + p.z * p.z) - r;
}

static inline float sdTorusY(const Vec3& p, float R, float r) {
  float qx = std::sqrt(p.x * p.x + p.z * p.z) - R;
  return std::sqrt(qx * qx + p.y * p.y) - r;
}

static inline float sdBox(const Vec3& p, const Vec3& b) {
  Vec3 q = {std::abs(p.x) - b.x, std::abs(p.y) - b.y, std::abs(p.z) - b.z};
  return len3({std::max(q.x, 0.0f), std::max(q.y, 0.0f), std::max(q.z, 0.0f)}) +
         std::min(std::max(q.x, std::max(q.y, q.z)), 0.0f);
}

// 2D 5-pointed star SDF (exact IQ formula)
static inline float sdStar5_2D(float px, float py, float r, float rf) {
  const float k1x = 0.809016994375f, k1y = -0.587785252292f;
  const float k2x = -k1x, k2y = k1y;
  px = std::abs(px);
  float d1 = 2.0f * std::max(k1x * px + k1y * py, 0.0f);
  px -= d1 * k1x;
  py -= d1 * k1y;
  float d2 = 2.0f * std::max(k2x * px + k2y * py, 0.0f);
  px -= d2 * k2x;
  py -= d2 * k2y;
  px = std::abs(px);
  py -= r;
  float bax = rf * (-k1y) - 0.0f;
  float bay = rf * k1x - 1.0f;
  float h = clampf((px * bax + py * bay) / (bax * bax + bay * bay), 0.0f, r);
  float dx = px - bax * h;
  float dy = py - bay * h;
  float dist = std::sqrt(dx * dx + dy * dy);
  return (py * bax - px * bay > 0.0f) ? dist : -dist;
}

// Simple deterministic 3D value noise for sugar micro-sparkles
static inline float hash31(const Vec3& p) {
  float h = std::sin(dot3(p, {127.1f, 311.7f, 74.7f})) * 43758.5453f;
  return h - std::floor(h);
}

struct HitInfo {
  float d;
  int mat;
};

static inline HitInfo hitMin(HitInfo a, HitInfo b) { return a.d < b.d ? a : b; }

// ============================================================================
// SYMBOL SCENE SDFs
// ============================================================================

enum SceneType {
  SCENE_GUMMY_ORANGE = 0,
  SCENE_GUMMY_PURPLE = 1,
  SCENE_GUMMY_RED = 2,
  SCENE_STAR_GREEN = 3,
  SCENE_JELLY_PINK = 4,
  SCENE_HEART_ORANGE = 5,
  SCENE_ROUND_PINK = 6,
  SCENE_SCATTER_ROCKET = 7
};

// Cute sculpted 3D Translucent Gummy Bear
static HitInfo mapGummyBear(const Vec3& p0) {
  Vec3 p = rotY(p0, -0.18f);
  p = rotX(p, 0.06f);
  Vec3 sym = {std::abs(p.x), p.y, p.z};

  // Plump head
  float head = sdEllipsoid(p - Vec3(0.0f, 0.44f, 0.02f), {0.34f, 0.30f, 0.29f});
  // Cute round ears with subtle inner ear dimple
  float ear = sdEllipsoid(sym - Vec3(0.24f, 0.69f, -0.02f), {0.135f, 0.135f, 0.095f});
  float earDimple = sdSphere(sym - Vec3(0.24f, 0.69f, 0.085f), 0.068f);
  ear = smax(ear, -earDimple, 0.03f);
  head = smin(head, ear, 0.055f);

  // Cute protruding snout/muzzle
  float snout = sdEllipsoid(p - Vec3(0.0f, 0.37f, 0.26f), {0.135f, 0.105f, 0.115f});
  head = smin(head, snout, 0.055f);

  // Chubby pear-shaped torso/belly
  float torso = sdEllipsoid(p - Vec3(0.0f, -0.14f, 0.0f), {0.37f, 0.40f, 0.31f});
  float tummy = sdEllipsoid(p - Vec3(0.0f, -0.20f, 0.15f), {0.26f, 0.25f, 0.22f});
  torso = smin(torso, tummy, 0.08f);

  float body = smin(head, torso, 0.085f);

  // Stubby cute arms raised cheerfully
  float arm = sdCapsule(sym, {0.25f, 0.06f, 0.05f}, {0.44f, 0.14f, 0.20f}, 0.13f);
  body = smin(body, arm, 0.075f);

  // Seated chubby legs / paws facing forward
  float leg = sdCapsule(sym, {0.21f, -0.44f, 0.02f}, {0.29f, -0.56f, 0.24f}, 0.155f);
  body = smin(body, leg, 0.075f);

  // Cute glossy recessed eyes & shiny button nose for clear bear silhouette
  float eye = sdSphere(sym - Vec3(0.115f, 0.48f, 0.265f), 0.044f);
  float nose = sdEllipsoid(p - Vec3(0.0f, 0.415f, 0.358f), {0.052f, 0.038f, 0.038f});
  float smile = sdTorusZ(p - Vec3(0.0f, 0.355f, 0.345f), 0.065f, 0.016f);
  smile = smax(smile, p.y - 0.345f, 0.01f);

  HitInfo res = {body, 1};
  // Eyes & nose as dark glossy candy detail
  if (eye < res.d) res = {eye, 2};
  if (nose < res.d) res = {nose, 3};
  // Subtle smile indent
  if (res.mat == 1) res.d = smax(res.d, -smile, 0.012f);
  return res;
}

// 3D Puffed Emerald Star Hard Candy
static HitInfo mapStarGreen(const Vec3& p0) {
  Vec3 p = rotY(rotX(p0, 0.18f), -0.18f);
  p = rotZ(p, 0.08f);
  float d2 = sdStar5_2D(p.x, p.y, 0.72f, 0.44f);
  // Pillow bevel profile in Z
  float thickness = 0.20f * std::sqrt(clampf(1.0f - (p.x * p.x + p.y * p.y) * 0.75f, 0.12f, 1.0f));
  float dz = std::abs(p.z) - thickness;
  float edge = std::sqrt(std::max(d2, 0.0f) * std::max(d2, 0.0f) + std::max(dz, 0.0f) * std::max(dz, 0.0f)) +
               std::min(std::max(d2, dz), 0.0f);
  // Smooth rounded bevel
  float star = edge - 0.085f;
  // Subtle raised star-center jewel facet
  float inner = sdStar5_2D(p.x, p.y, 0.42f, 0.46f);
  float innerRidge = std::max(inner, std::abs(p.z) - 0.255f) - 0.045f;
  star = smin(star, innerRidge, 0.05f);
  return {star, 10};
}

// 3D Glossy Curved Pink Jelly Bean
static HitInfo mapJellyPink(const Vec3& p0) {
  Vec3 p = rotZ(p0, -0.52f);
  p = rotY(rotX(p, 0.20f), -0.15f);
  // Bend along Y to create realistic kidney/bean curvature
  float bend = 0.34f * p.y * p.y;
  Vec3 q = {p.x + bend - 0.10f, p.y, p.z};
  float bean = sdCapsule(q, {0.0f, -0.34f, 0.0f}, {0.0f, 0.34f, 0.0f}, 0.34f);
  // Slight organic pinch on inner curve
  float dimple = sdEllipsoid(q - Vec3(-0.34f, 0.0f, 0.0f), {0.16f, 0.24f, 0.26f});
  bean = smax(bean, -dimple, 0.09f);
  return {bean, 11};
}

// 3D Glossy Plump Orange Candy Heart
static HitInfo mapHeartOrange(const Vec3& p0) {
  Vec3 p = rotY(rotX(p0, 0.16f), -0.14f);
  float ax = std::abs(p.x);
  // Classic plump symmetric candy heart (wider, softer bottom tip, cushioned dome)
  float lobe = sdEllipsoid({ax - 0.28f, p.y - 0.22f, p.z}, {0.36f, 0.34f, 0.30f});
  // Smooth rounded V-base
  float yNorm = clampf((0.20f - p.y) / 0.74f, 0.0f, 1.0f);
  float rCurve = lerpf(0.56f, 0.09f, std::pow(yNorm, 0.92f));
  float body = sdCapsule(
      {ax * 0.98f, p.y, p.z * 1.08f},
      {0.18f, 0.14f, 0.0f},
      {0.0f, -0.50f, 0.0f},
      rCurve * 0.68f
  );
  float heart = smin(lobe, body, 0.18f);
  // Gentle cleft at top center
  float cleft = sdSphere({p.x, p.y - 0.54f, p.z * 0.65f}, 0.14f);
  heart = smax(heart, -cleft, 0.08f);
  return {heart, 12};
}

// 3D Premium Round Swirled Pink Candy (Top Paying 150x Symbol!)
static HitInfo mapRoundPink(const Vec3& p0) {
  Vec3 p = rotY(rotX(p0, 0.20f), -0.18f);
  // Thick plump circular candy cushion
  float disc = sdEllipsoid(p, {0.72f, 0.72f, 0.35f});
  // 3D spiral swirl relief ridges across front and back
  float r = std::sqrt(p.x * p.x + p.y * p.y);
  float ang = std::atan2(p.y, p.x);
  float swirlWave = std::sin(5.0f * ang + r * 7.5f);
  float mask = smoothstepf(0.06f, 0.22f, r) * (1.0f - smoothstepf(0.58f, 0.74f, r));
  disc -= 0.022f * swirlWave * mask;

  // Golden metallic candy bezel ring + cute twisted wrapper ears on left & right!
  float rim = sdTorusZ(p, 0.70f, 0.055f);
  Vec3 sym = {std::abs(p.x), p.y, p.z};
  float gemCenter = sdEllipsoid(p - Vec3(0.0f, 0.0f, 0.33f), {0.15f, 0.15f, 0.07f});

  HitInfo res = {disc, 13};
  if (rim < res.d) res = {rim, 14}; // gold rim
  if (gemCenter < res.d) res = {gemCenter, 15}; // glossy pearl center
  return res;
}

// 3D Scatter Gumball Rocket Machine!
struct Gumball {
  Vec3 pos;
  float r;
  int colorIdx;
};

static const Gumball GUMBALLS[] = {
  {{-0.14f,  0.14f,  0.12f}, 0.105f, 0},
  {{ 0.14f,  0.16f,  0.11f}, 0.105f, 1},
  {{ 0.00f,  0.26f,  0.07f}, 0.102f, 2},
  {{-0.18f, -0.02f,  0.11f}, 0.105f, 3},
  {{ 0.01f,  0.03f,  0.17f}, 0.108f, 4},
  {{ 0.19f, -0.01f,  0.10f}, 0.105f, 5},
  {{-0.09f, -0.15f,  0.14f}, 0.104f, 2},
  {{ 0.11f, -0.14f,  0.14f}, 0.104f, 0},
  {{-0.02f,  0.14f, -0.08f}, 0.110f, 5},
  {{-0.15f,  0.05f, -0.08f}, 0.105f, 1},
  {{ 0.15f,  0.05f, -0.08f}, 0.105f, 4},
  {{ 0.00f, -0.08f, -0.06f}, 0.112f, 3},
};

static HitInfo mapScatterRocket(const Vec3& p0) {
  Vec3 p = rotZ(p0, -0.12f);
  p = rotY(rotX(p, 0.12f), -0.16f);

  // 1) Pointed glossy ruby-red nose cone (y: 0.38 .. 0.86)
  float ny = clampf((p.y - 0.36f) / 0.50f, 0.0f, 1.0f);
  float coneR = lerpf(0.32f, 0.02f, std::pow(ny, 0.82f));
  float rXZ = std::sqrt(p.x * p.x + p.z * p.z);
  float noseCone = std::max(rXZ - coneR, std::max(0.35f - p.y, p.y - 0.86f)) - 0.015f;
  // Tiny gold antenna orb at tip
  float tipOrb = sdSphere(p - Vec3(0.0f, 0.87f, 0.0f), 0.058f);

  // 2) Gold upper & lower collars around glass gumball chamber
  float topCollar = sdTorusY(p - Vec3(0.0f, 0.35f, 0.0f), 0.32f, 0.055f);
  float botCollar = sdTorusY(p - Vec3(0.0f, -0.24f, 0.0f), 0.33f, 0.058f);

  // 3) Lower red candy rocket base (y: -0.62 .. -0.24)
  float by = clampf((-0.24f - p.y) / 0.38f, 0.0f, 1.0f);
  float baseR = lerpf(0.34f, 0.25f, by);
  float baseBody = std::max(rXZ - baseR, std::max(-0.62f - p.y, p.y + 0.23f)) - 0.025f;

  // Front chrome dispenser plate
  float dispenser = sdBox(p - Vec3(0.0f, -0.43f, 0.27f), {0.11f, 0.10f, 0.05f}) - 0.025f;

  // 4) Left & Right swept metallic rocket fins (plus back fin)
  Vec3 sym = {std::abs(p.x), p.y, p.z};
  float fin = sdBox(rotZ(sym - Vec3(0.39f, -0.46f, 0.0f), -0.35f), {0.16f, 0.22f, 0.032f}) - 0.028f;
  // Clip fin bottom neatly
  fin = smax(fin, -0.70f - p.y, 0.02f);

  // 5) Nozzle + glowing golden-cyan rocket exhaust flame
  float nozzle = sdCylinderY(p - Vec3(0.0f, -0.66f, 0.0f), 0.17f, 0.06f) - 0.015f;
  float flame = sdEllipsoid(p - Vec3(0.0f, -0.78f, 0.0f), {0.13f, 0.15f, 0.13f});

  HitInfo res = {1e5f, 0};
  res = hitMin(res, {noseCone, 20}); // ruby red metallic
  res = hitMin(res, {baseBody, 20});
  res = hitMin(res, {fin, 20});
  res = hitMin(res, {tipOrb, 21}); // shiny gold
  res = hitMin(res, {topCollar, 21});
  res = hitMin(res, {botCollar, 21});
  res = hitMin(res, {dispenser, 22}); // chrome silver
  res = hitMin(res, {nozzle, 22});
  res = hitMin(res, {flame, 23}); // glowing flame

  // 6) Individual 3D gumballs inside chamber!
  for (const auto& gb : GUMBALLS) {
    float gd = sdSphere(p - gb.pos, gb.r);
    res = hitMin(res, {gd, 30 + gb.colorIdx});
  }

  return res;
}

// Glass dome shell SDF for rocket overlay highlight
static float sdRocketGlassDome(const Vec3& p0) {
  Vec3 p = rotZ(p0, -0.12f);
  p = rotY(rotX(p, 0.12f), -0.16f);
  return sdEllipsoid(p - Vec3(0.0f, 0.06f, 0.0f), {0.37f, 0.35f, 0.37f});
}

static HitInfo mapScene(const Vec3& p, SceneType scene) {
  switch (scene) {
    case SCENE_GUMMY_ORANGE:
    case SCENE_GUMMY_PURPLE:
    case SCENE_GUMMY_RED:
      return mapGummyBear(p);
    case SCENE_STAR_GREEN:
      return mapStarGreen(p);
    case SCENE_JELLY_PINK:
      return mapJellyPink(p);
    case SCENE_HEART_ORANGE:
      return mapHeartOrange(p);
    case SCENE_ROUND_PINK:
      return mapRoundPink(p);
    case SCENE_SCATTER_ROCKET:
      return mapScatterRocket(p);
  }
  return {1e5f, 0};
}

static Vec3 calcNormal(const Vec3& p, SceneType scene) {
  const float e = 0.0018f;
  float dx = mapScene(p + Vec3(e, 0, 0), scene).d - mapScene(p - Vec3(e, 0, 0), scene).d;
  float dy = mapScene(p + Vec3(0, e, 0), scene).d - mapScene(p - Vec3(0, e, 0), scene).d;
  float dz = mapScene(p + Vec3(0, 0, e), scene).d - mapScene(p - Vec3(0, 0, e), scene).d;
  return norm3({dx, dy, dz});
}

static Vec3 calcGlassNormal(const Vec3& p) {
  const float e = 0.002f;
  float dx = sdRocketGlassDome(p + Vec3(e, 0, 0)) - sdRocketGlassDome(p - Vec3(e, 0, 0));
  float dy = sdRocketGlassDome(p + Vec3(0, e, 0)) - sdRocketGlassDome(p - Vec3(0, e, 0));
  float dz = sdRocketGlassDome(p + Vec3(0, 0, e)) - sdRocketGlassDome(p - Vec3(0, 0, e));
  return norm3({dx, dy, dz});
}

static float calcAO(const Vec3& p, const Vec3& n, SceneType scene) {
  float occ = 0.0f;
  float sca = 1.0f;
  for (int i = 1; i <= 5; i++) {
    float h = 0.03f + 0.055f * i;
    float d = mapScene(p + n * h, scene).d;
    occ += (h - d) * sca;
    sca *= 0.72f;
  }
  return clampf(1.0f - 1.85f * occ, 0.20f, 1.0f);
}

// Volumetric Subsurface Scattering probe along light & view direction
static float calcSSS(const Vec3& p, const Vec3& dir, SceneType scene) {
  float sss = 0.0f;
  const float steps[4] = {0.06f, 0.14f, 0.25f, 0.40f};
  const float w[4] = {0.35f, 0.30f, 0.22f, 0.13f};
  for (int i = 0; i < 4; i++) {
    float d = mapScene(p + dir * steps[i], scene).d;
    sss += clampf((d + steps[i]) / (2.0f * steps[i]), 0.0f, 1.0f) * w[i];
  }
  return clampf(sss, 0.0f, 1.0f);
}

// Studio softbox environment map for delicious candy reflections
static Vec3 sampleStudioEnv(const Vec3& r) {
  Vec3 env = lerp3({0.25f, 0.18f, 0.32f}, {0.95f, 0.92f, 1.0f}, clampf(r.y * 0.5f + 0.5f, 0.0f, 1.0f));
  // Overhead bright softbox
  float sb1 = smoothstepf(0.68f, 0.92f, dot3(r, norm3({-0.45f, 0.75f, 0.48f})));
  // Side warm fill softbox
  float sb2 = smoothstepf(0.75f, 0.95f, dot3(r, norm3({0.70f, 0.35f, 0.62f})));
  // Lower rim bounce
  float sb3 = smoothstepf(0.55f, 0.90f, dot3(r, norm3({0.0f, -0.70f, 0.70f})));
  env = env + Vec3(1.55f, 1.52f, 1.48f) * sb1 + Vec3(0.95f, 0.85f, 0.78f) * sb2 + Vec3(0.45f, 0.35f, 0.55f) * sb3;
  return env;
}

static Vec3 shadeMaterial(
    const Vec3& p,
    const Vec3& n,
    const Vec3& v,
    int mat,
    SceneType scene
) {
  Vec3 albedo(1.0f);
  Vec3 sssColor(1.0f);
  float sssStrength = 0.0f;
  float gloss = 64.0f;
  float metallic = 0.0f;
  float sparkleAmt = 0.0f;
  float emissive = 0.0f;

  if (mat == 1) {
    // Translucent Gummy Bear body (rich juicy saturation)
    if (scene == SCENE_GUMMY_ORANGE) {
      albedo = {0.98f, 0.28f, 0.01f};
      sssColor = {1.0f, 0.52f, 0.04f};
    } else if (scene == SCENE_GUMMY_PURPLE) {
      albedo = {0.44f, 0.06f, 0.92f};
      sssColor = {0.78f, 0.26f, 1.0f};
    } else {
      albedo = {0.92f, 0.02f, 0.09f};
      sssColor = {1.0f, 0.18f, 0.22f};
    }
    sssStrength = 0.72f;
    gloss = 110.0f;
    sparkleAmt = 0.08f;
  } else if (mat == 2) {
    // Gummy bear glossy dark eyes
    albedo = {0.08f, 0.02f, 0.04f};
    gloss = 180.0f;
  } else if (mat == 3) {
    // Gummy bear shiny nose
    albedo = (scene == SCENE_GUMMY_ORANGE) ? Vec3(0.45f, 0.10f, 0.01f)
           : (scene == SCENE_GUMMY_PURPLE) ? Vec3(0.20f, 0.02f, 0.42f)
                                           : Vec3(0.40f, 0.01f, 0.04f);
    gloss = 150.0f;
  } else if (mat == 10) {
    // Vibrant Emerald Green Star Candy
    albedo = {0.02f, 0.74f, 0.18f};
    sssColor = {0.26f, 0.98f, 0.22f};
    sssStrength = 0.58f;
    gloss = 135.0f;
    sparkleAmt = 0.26f;
  } else if (mat == 11) {
    // Glossy Hot-Pink Jelly Bean
    albedo = {0.96f, 0.09f, 0.54f};
    sssColor = {1.0f, 0.36f, 0.76f};
    sssStrength = 0.48f;
    gloss = 165.0f;
    sparkleAmt = 0.10f;
  } else if (mat == 12) {
    // Glossy Juicy Tangerine Orange Candy Heart
    albedo = {0.98f, 0.30f, 0.02f};
    sssColor = {1.0f, 0.58f, 0.08f};
    sssStrength = 0.56f;
    gloss = 155.0f;
    sparkleAmt = 0.22f;
  } else if (mat == 13) {
    // Premium Round Pink Swirl Candy
    Vec3 q = rotY(rotX(p, 0.20f), -0.18f);
    float r = std::sqrt(q.x * q.x + q.y * q.y);
    float ang = std::atan2(q.y, q.x);
    float sw = smoothstepf(-0.18f, 0.22f, std::sin(5.0f * ang + r * 7.5f));
    albedo = lerp3({0.95f, 0.05f, 0.46f}, {1.0f, 0.92f, 0.96f}, sw * 0.90f);
    sssColor = {1.0f, 0.32f, 0.72f};
    sssStrength = 0.44f;
    gloss = 180.0f;
    sparkleAmt = 0.24f;
  } else if (mat == 14 || mat == 21) {
    // Rich Brushed Gold Metal
    albedo = {1.0f, 0.72f, 0.14f};
    metallic = 0.85f;
    gloss = 150.0f;
  } else if (mat == 15) {
    // Pearlescent Pink Jewel Center
    albedo = {1.0f, 0.78f, 0.92f};
    sssColor = {1.0f, 0.35f, 0.70f};
    sssStrength = 0.40f;
    gloss = 200.0f;
  } else if (mat == 20) {
    // Ruby Red Candy Rocket Metallic Paint
    albedo = {0.88f, 0.05f, 0.18f};
    metallic = 0.38f;
    gloss = 165.0f;
  } else if (mat == 22) {
    // Chrome Silver
    albedo = {0.86f, 0.90f, 0.96f};
    metallic = 0.88f;
    gloss = 190.0f;
  } else if (mat == 23) {
    // Glowing Rocket Exhaust Flame
    albedo = {1.0f, 0.82f, 0.22f};
    emissive = 1.45f;
  } else if (mat >= 30) {
    // Colorful glossy gumballs inside Rocket!
    static const Vec3 GB_COLORS[6] = {
      {0.98f, 0.10f, 0.30f}, // cherry pink
      {0.05f, 0.74f, 0.96f}, // cyan blue
      {1.0f, 0.76f, 0.02f},  // lemon yellow
      {0.08f, 0.82f, 0.24f}, // lime green
      {0.66f, 0.14f, 0.98f}, // grape purple
      {1.0f, 0.38f, 0.02f},  // orange
    };
    albedo = GB_COLORS[(mat - 30) % 6];
    sssColor = albedo * 1.15f;
    sssStrength = 0.26f;
    gloss = 170.0f;
  }

  Vec3 L1 = norm3({-0.55f, 0.78f, 0.72f}); // Key studio light
  Vec3 L2 = norm3({0.75f, 0.25f, 0.55f});  // Warm fill light
  Vec3 L3 = norm3({0.10f, -0.55f, -0.82f}); // Back rim light for gummy translucency

  float ao = calcAO(p, n, scene);
  float diff1 = std::max(dot3(n, L1), 0.0f);
  float diff2 = std::max(dot3(n, L2), 0.0f);
  float wrap1 = clampf((dot3(n, L1) + 0.40f) / 1.40f, 0.0f, 1.0f);

  Vec3 H1 = norm3(L1 + v);
  Vec3 H2 = norm3(L2 + v);
  float spec1 = std::pow(std::max(dot3(n, H1), 0.0f), gloss);
  float spec2 = std::pow(std::max(dot3(n, H2), 0.0f), gloss * 0.45f);
  float fresnel = std::pow(1.0f - std::max(dot3(n, v), 0.0f), 3.6f);

  Vec3 reflDir = n * (2.0f * dot3(n, v)) - v;
  Vec3 envRefl = sampleStudioEnv(reflDir);

  // Subsurface scattering glow for translucent gummy/jelly candies
  Vec3 sssTerm(0.0f);
  if (sssStrength > 0.0f) {
    float sssBack = calcSSS(p, -v * 0.5f + L3 * 0.5f, scene);
    float sssKey = calcSSS(p, L1, scene);
    float edgeGlow = std::pow(1.0f - std::max(dot3(n, v), 0.0f), 1.8f);
    sssTerm = sssColor * sssStrength * (0.36f * sssBack + 0.30f * sssKey + 0.34f * edgeGlow);
  }

  Vec3 diffuseCol = albedo * (1.0f - metallic * 0.72f);
  Vec3 col = diffuseCol * (0.28f * ao + 0.68f * wrap1 * ao + 0.22f * diff2 * ao);
  col = col + sssTerm * ao;

  // Crisp glossy clearcoat & studio reflection
  Vec3 specTint = lerp3({1.0f, 1.0f, 1.0f}, albedo, metallic);
  col = col + specTint * (1.22f * spec1 + 0.32f * spec2);
  col = col + envRefl * lerp3(Vec3(0.08f + 0.38f * fresnel), albedo * 0.72f, metallic);

  // Ultra-fine crystalline sugar micro-sparkles
  if (sparkleAmt > 0.0f) {
    Vec3 cell = {std::floor(p.x * 115.0f), std::floor(p.y * 115.0f), std::floor(p.z * 115.0f)};
    float sp = hash31(cell);
    if (sp > 0.965f) {
      float twinkle = (sp - 0.965f) / 0.035f;
      col = col + Vec3(1.0f, 0.99f, 0.95f) * (sparkleAmt * twinkle * (0.5f + 0.9f * diff1));
    }
  }

  col = col + albedo * emissive;
  return col;
}

static void renderSprite(const std::string& rawOutPath, SceneType scene, int size) {
  std::vector<uint8_t> rgba(size * size * 4, 0);

  const float camDist = (scene == SCENE_SCATTER_ROCKET) ? 2.55f : 2.28f;
  const float fovScale = 0.44f;

#pragma omp parallel for schedule(dynamic, 4)
  for (int y = 0; y < size; y++) {
    for (int x = 0; x < size; x++) {
      Vec3 accumCol(0.0f);
      float accumAlpha = 0.0f;

      // 2x2 rotated grid supersampling for silky anti-aliased silhouettes
      const float offs[4][2] = {
        {0.25f, 0.15f},
        {0.85f, 0.35f},
        {0.15f, 0.65f},
        {0.75f, 0.85f},
      };

      for (int s = 0; s < 4; s++) {
        float u = ((x + offs[s][0]) / size * 2.0f - 1.0f);
        float vCoord = -((y + offs[s][1]) / size * 2.0f - 1.0f);
        Vec3 ro = {0.0f, 0.02f, camDist};
        Vec3 rd = norm3({u * fovScale, vCoord * fovScale, -1.0f});

        float t = 0.0f;
        bool hit = false;
        int mat = 0;
        for (int i = 0; i < 96; i++) {
          Vec3 pos = ro + rd * t;
          HitInfo h = mapScene(pos, scene);
          if (h.d < 0.0014f) {
            hit = true;
            mat = h.mat;
            break;
          }
          t += h.d * 0.88f;
          if (t > 5.0f) break;
        }

        // Optional glass dome overlay for Scatter Rocket!
        float glassT = -1.0f;
        if (scene == SCENE_SCATTER_ROCKET) {
          float tg = 0.0f;
          for (int i = 0; i < 64; i++) {
            Vec3 pos = ro + rd * tg;
            float dg = sdRocketGlassDome(pos);
            if (dg < 0.002f) {
              glassT = tg;
              break;
            }
            tg += dg * 0.9f;
            if (tg > 4.5f) break;
          }
        }

        if (hit) {
          Vec3 pos = ro + rd * t;
          Vec3 n = calcNormal(pos, scene);
          Vec3 col = shadeMaterial(pos, n, -rd, mat, scene);

          if (glassT > 0.0f && glassT < t) {
            Vec3 gp = ro + rd * glassT;
            Vec3 gn = calcGlassNormal(gp);
            float gf = std::pow(1.0f - std::max(dot3(gn, -rd), 0.0f), 2.5f);
            Vec3 gH = norm3(norm3({-0.55f, 0.78f, 0.72f}) - rd);
            float gSpec = std::pow(std::max(dot3(gn, gH), 0.0f), 110.0f);
            col = lerp3(col, Vec3(0.86f, 0.96f, 1.0f), 0.14f + 0.42f * gf) + Vec3(1.45f) * gSpec;
          }

          accumCol = accumCol + col;
          accumAlpha += 1.0f;
        } else if (glassT > 0.0f) {
          // Pure glass silhouette edge around gumballs
          Vec3 gp = ro + rd * glassT;
          Vec3 gn = calcGlassNormal(gp);
          float gf = std::pow(1.0f - std::max(dot3(gn, -rd), 0.0f), 2.0f);
          Vec3 gH = norm3(norm3({-0.55f, 0.78f, 0.72f}) - rd);
          float gSpec = std::pow(std::max(dot3(gn, gH), 0.0f), 100.0f);
          float alphaG = clampf(0.26f + 0.65f * gf + gSpec, 0.0f, 0.92f);
          Vec3 gCol = Vec3(0.82f, 0.94f, 1.0f) * (0.75f + 0.5f * gf) + Vec3(1.25f) * gSpec;
          accumCol = accumCol + gCol * alphaG;
          accumAlpha += alphaG;
        }
      }

      if (accumAlpha > 1e-4f) {
        Vec3 c = accumCol / std::max(accumAlpha, 1e-4f);
        // Rich jewel-like candy filmic curve preserving deep juicy saturation
        c.x = clampf((c.x * (2.2f * c.x + 0.08f)) / (c.x * (2.1f * c.x + 1.15f) + 0.06f), 0.0f, 1.0f);
        c.y = clampf((c.y * (2.2f * c.y + 0.08f)) / (c.y * (2.1f * c.y + 1.15f) + 0.06f), 0.0f, 1.0f);
        c.z = clampf((c.z * (2.2f * c.z + 0.08f)) / (c.z * (2.1f * c.z + 1.15f) + 0.06f), 0.0f, 1.0f);
        c.x = std::pow(c.x, 0.92f);
        c.y = std::pow(c.y, 0.92f);
        c.z = std::pow(c.z, 0.92f);

        size_t idx = (y * size + x) * 4;
        rgba[idx + 0] = static_cast<uint8_t>(clampf(c.x * 255.0f, 0.0f, 255.0f));
        rgba[idx + 1] = static_cast<uint8_t>(clampf(c.y * 255.0f, 0.0f, 255.0f));
        rgba[idx + 2] = static_cast<uint8_t>(clampf(c.z * 255.0f, 0.0f, 255.0f));
        rgba[idx + 3] = static_cast<uint8_t>(clampf((accumAlpha / 4.0f) * 255.0f, 0.0f, 255.0f));
      }
    }
  }

  std::ofstream out(rawOutPath, std::ios::binary);
  out.write(reinterpret_cast<const char*>(rgba.data()), rgba.size());
}

// ============================================================================
// VIBRANT 3D PASTEL CANDY FACTORY BACKGROUND (1280x720)
// ============================================================================
static HitInfo mapCandyWorld(const Vec3& p) {
  // Rolling pastel frosting hills
  float hillH = -1.65f
      + 0.42f * std::sin(p.x * 0.45f + 0.4f) * std::cos(p.z * 0.35f)
      + 0.25f * std::sin(p.x * 0.9f - p.z * 0.5f)
      + 0.14f * std::max(0.0f, std::abs(p.x) - 2.2f);
  float ground = p.y - hillH;
  HitInfo res = {ground, 100};

  // Left & Right giant 3D swirled lollipops flanking the playfield
  struct Lollipop { Vec3 pos; float rad; float h; int mat; };
  const Lollipop pops[] = {
    {{-4.2f, -0.3f, -5.2f}, 0.95f, 1.9f, 101},
    {{ 4.3f, -0.2f, -5.0f}, 0.92f, 1.8f, 102},
    {{-6.1f,  0.4f, -7.8f}, 1.25f, 2.5f, 102},
    {{ 6.2f,  0.5f, -7.6f}, 1.20f, 2.4f, 101},
    {{-2.8f, -0.7f, -8.5f}, 0.85f, 1.5f, 103},
    {{ 2.9f, -0.6f, -8.2f}, 0.88f, 1.6f, 103},
  };
  for (const auto& lp : pops) {
    Vec3 q = p - lp.pos;
    float head = sdEllipsoid(q - Vec3(0, lp.h * 0.55f, 0), {lp.rad, lp.rad, 0.26f});
    float stick = sdCylinderY(q + Vec3(0, lp.h * 0.25f, 0), 0.10f, lp.h * 0.85f);
    res = hitMin(res, {head, lp.mat});
    res = hitMin(res, {stick, 104});
  }

  // Giant pastel candy factory domes & stacked macarons in mid-background
  Vec3 fLeft = p - Vec3(-5.0f, -0.4f, -10.5f);
  float domeL = sdSphere(fLeft, 1.65f);
  float roofL = sdCylinderY(fLeft - Vec3(0, 1.5f, 0), 0.28f, 0.85f);
  res = hitMin(res, {domeL, 105});
  res = hitMin(res, {roofL, 101});

  Vec3 fRight = p - Vec3(5.2f, -0.3f, -10.8f);
  float domeR = sdSphere(fRight, 1.75f);
  float roofR = sdCylinderY(fRight - Vec3(0, 1.6f, 0), 0.30f, 0.85f);
  res = hitMin(res, {domeR, 106});
  res = hitMin(res, {roofR, 102});

  // Puffy marshmallow clouds floating high in sky
  const Vec3 clouds[] = {
    {-4.5f, 3.2f, -11.0f},
    {-3.6f, 3.4f, -10.8f},
    { 4.4f, 3.3f, -11.5f},
    { 5.4f, 3.1f, -11.2f},
    { 0.2f, 3.8f, -12.5f},
  };
  for (const auto& cp : clouds) {
    float cl = sdEllipsoid(p - cp, {1.25f, 0.58f, 0.75f});
    res = hitMin(res, {cl, 107});
  }

  return res;
}

static Vec3 calcWorldNormal(const Vec3& p) {
  const float e = 0.008f;
  return norm3({
    mapCandyWorld(p + Vec3(e, 0, 0)).d - mapCandyWorld(p - Vec3(e, 0, 0)).d,
    mapCandyWorld(p + Vec3(0, e, 0)).d - mapCandyWorld(p - Vec3(0, e, 0)).d,
    mapCandyWorld(p + Vec3(0, 0, e)).d - mapCandyWorld(p - Vec3(0, 0, e)).d,
  });
}

static void renderFactoryBackground(const std::string& rawOutPath, int width, int height) {
  std::vector<uint8_t> rgb(width * height * 3, 0);
  Vec3 sunDir = norm3({-0.25f, 0.58f, -0.78f});

#pragma omp parallel for schedule(dynamic, 8)
  for (int y = 0; y < height; y++) {
    for (int x = 0; x < width; x++) {
      float u = ((x + 0.5f) / width * 2.0f - 1.0f) * (static_cast<float>(width) / height);
      float v = -((y + 0.5f) / height * 2.0f - 1.0f);

      Vec3 ro = {0.0f, 0.35f, 2.2f};
      Vec3 rd = norm3({u * 0.56f, v * 0.56f - 0.04f, -1.0f});

      // Dreamy pastel Candyland sky gradient (pink -> warm peach -> soft sky blue)
      float skyT = clampf(rd.y * 1.15f + 0.32f, 0.0f, 1.0f);
      Vec3 skyCol = lerp3({1.0f, 0.68f, 0.84f}, {0.58f, 0.84f, 1.0f}, smoothstepf(0.15f, 0.95f, skyT));
      skyCol = lerp3(skyCol, {1.0f, 0.90f, 0.72f}, smoothstepf(0.0f, 0.45f, 1.0f - std::abs(skyT - 0.25f) * 2.2f) * 0.55f);

      // Soft warm sun glow & rays
      float sunAmt = std::max(dot3(rd, sunDir), 0.0f);
      skyCol = skyCol + Vec3(1.0f, 0.92f, 0.78f) * (std::pow(sunAmt, 14.0f) * 0.55f + std::pow(sunAmt, 3.0f) * 0.22f);

      float t = 0.0f;
      bool hit = false;
      int mat = 0;
      for (int i = 0; i < 84; i++) {
        Vec3 pos = ro + rd * t;
        HitInfo h = mapCandyWorld(pos);
        if (h.d < 0.008f) {
          hit = true;
          mat = h.mat;
          break;
        }
        t += h.d * 0.92f;
        if (t > 24.0f) break;
      }

      Vec3 col = skyCol;
      if (hit) {
        Vec3 pos = ro + rd * t;
        Vec3 n = calcWorldNormal(pos);
        Vec3 L = norm3({-0.45f, 0.82f, 0.45f});
        float diff = clampf((dot3(n, L) + 0.45f) / 1.45f, 0.0f, 1.0f);
        Vec3 H = norm3(L - rd);
        float spec = std::pow(std::max(dot3(n, H), 0.0f), 32.0f);

        Vec3 alb(1.0f);
        if (mat == 100) {
          // Frosting pastel hills with gentle candy stripes
          float stripe = 0.5f + 0.5f * std::sin(pos.x * 1.1f + pos.z * 0.7f);
          alb = lerp3({1.0f, 0.62f, 0.82f}, {0.98f, 0.82f, 0.92f}, stripe * 0.55f);
        } else if (mat == 101) {
          float sw = smoothstepf(-0.1f, 0.1f, std::sin(5.0f * std::atan2(pos.y, pos.x) + pos.y * 5.0f));
          alb = lerp3({1.0f, 0.22f, 0.58f}, {1.0f, 0.94f, 0.97f}, sw);
        } else if (mat == 102) {
          float sw = smoothstepf(-0.1f, 0.1f, std::sin(5.0f * std::atan2(pos.y, pos.x) + pos.y * 5.0f));
          alb = lerp3({0.18f, 0.84f, 0.96f}, {1.0f, 0.96f, 0.72f}, sw);
        } else if (mat == 103) {
          alb = {0.42f, 0.92f, 0.58f};
        } else if (mat == 104) {
          alb = {0.98f, 0.95f, 0.92f};
        } else if (mat == 105) {
          alb = {0.98f, 0.48f, 0.78f};
        } else if (mat == 106) {
          alb = {0.68f, 0.52f, 1.0f};
        } else {
          alb = {1.0f, 0.95f, 0.98f}; // marshmallow cloud
        }

        Vec3 surf = alb * (0.45f + 0.65f * diff) + Vec3(0.45f) * spec;
        // Dreamy pastel atmospheric fog
        float fog = clampf(1.0f - std::exp(-t * 0.065f), 0.0f, 0.82f);
        col = lerp3(surf, skyCol, fog);
      }

      // Soft dreamy floating candy bokeh lights
      float glowMask = clampf(1.0f - (u * u * 0.14f + v * v * 0.22f), 0.0f, 1.0f);
      col = col * (0.86f + 0.18f * glowMask);

      // Filmic pastel curve
      col.x = clampf(std::pow(clampf(col.x, 0.0f, 1.0f), 0.94f), 0.0f, 1.0f);
      col.y = clampf(std::pow(clampf(col.y, 0.0f, 1.0f), 0.94f), 0.0f, 1.0f);
      col.z = clampf(std::pow(clampf(col.z, 0.0f, 1.0f), 0.94f), 0.0f, 1.0f);

      size_t idx = (y * width + x) * 3;
      rgb[idx + 0] = static_cast<uint8_t>(col.x * 255.0f);
      rgb[idx + 1] = static_cast<uint8_t>(col.y * 255.0f);
      rgb[idx + 2] = static_cast<uint8_t>(col.z * 255.0f);
    }
  }

  std::ofstream out(rawOutPath, std::ios::binary);
  out.write(reinterpret_cast<const char*>(rgb.data()), rgb.size());
}

int main(int argc, char** argv) {
  std::string outDir = (argc > 1) ? argv[1] : "/tmp/sr_raw";
  const int spriteSize = 384;

  struct Job { const char* name; SceneType scene; };
  const Job jobs[] = {
    {"gummy_orange", SCENE_GUMMY_ORANGE},
    {"gummy_purple", SCENE_GUMMY_PURPLE},
    {"gummy_red", SCENE_GUMMY_RED},
    {"star_green", SCENE_STAR_GREEN},
    {"jelly_pink", SCENE_JELLY_PINK},
    {"heart_orange", SCENE_HEART_ORANGE},
    {"round_pink", SCENE_ROUND_PINK},
    {"scatter", SCENE_SCATTER_ROCKET},
  };

  for (const auto& j : jobs) {
    std::printf("Rendering 3D symbol: %s (%dx%d 4xSSAA)...\n", j.name, spriteSize, spriteSize);
    std::fflush(stdout);
    renderSprite(outDir + "/" + j.name + ".rgba", j.scene, spriteSize);
  }

  std::printf("Rendering 3D Pastel Candy Factory background (1280x720)...\n");
  std::fflush(stdout);
  renderFactoryBackground(outDir + "/sugar-factory-bg.rgb", 1280, 720);
  std::printf("Done!\n");
  return 0;
}
