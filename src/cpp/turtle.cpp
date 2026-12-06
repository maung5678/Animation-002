// ============================================================================
//  turtle.cpp  ·  C++17
//  Turtle-graphics interpreter for the L-system string produced by Scheme.
//  Builds the branch graph, sizes every limb with Leonardo da Vinci's
//  "pipe model" (thickness from the number of tips it feeds), and gives each
//  segment a growth window so the JS renderer can grow the tree on screen.
//
//  usage: turtle < lsystem.txt > tree.json
// ============================================================================
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <iomanip>
#include <iostream>
#include <sstream>
#include <string>
#include <vector>

namespace {

constexpr double kPi = 3.14159265358979323846;

struct Rng {                       // tiny deterministic LCG/xorshift mix
    uint64_t s;
    explicit Rng(uint64_t seed) : s(seed * 0x9E3779B97F4A7C15ULL + 1) {}
    double next() {
        s ^= s << 13; s ^= s >> 7; s ^= s << 17;
        return double(s >> 11) * (1.0 / 9007199254740992.0);
    }
    double range(double a, double b) { return a + (b - a) * next(); }
};

struct Segment {
    double x0, y0, x1, y1;
    double dist0, dist1;          // path distance from the root
    int parent, depth, branch;
    int tips = 0;
    double width = 0;
};

struct Leaf {
    double x, y, r, dist;
    int branch, seg;
};

struct Turtle {
    double x, y, heading;         // heading in radians, -pi/2 = up
    int depth, seg, branch;
    double dist;
};

}  // namespace

int main() {
    std::string program((std::istreambuf_iterator<char>(std::cin)), std::istreambuf_iterator<char>());

    const double base_len = 62.0;          // tree units per F
    const double angle = 24.0 * kPi / 180.0;
    Rng rng(42);

    std::vector<Segment> segs;
    std::vector<Leaf> leaves;
    std::vector<Turtle> stack;
    Turtle t{0, 0, -kPi / 2, 0, -1, -1, 0};
    int next_branch = 0;

    for (char c : program) {
        switch (c) {
        case 'F': {
            // shorter, wobblier stems further out; a gentle upward tropism
            double scale = std::pow(0.79, t.depth) * rng.range(0.82, 1.18);
            double len = base_len * scale;
            t.heading += rng.range(-0.05, 0.05) * (1 + t.depth * 0.6);
            double up = -kPi / 2;
            t.heading += (up - t.heading) * (t.depth == 0 ? 0.6 : 0.02);
            Segment s{t.x, t.y, t.x + std::cos(t.heading) * len, t.y + std::sin(t.heading) * len,
                      t.dist, t.dist + len, t.seg, t.depth, t.branch};
            segs.push_back(s);
            t.seg = int(segs.size()) - 1;
            t.x = s.x1; t.y = s.y1; t.dist = s.dist1;
            break;
        }
        case '+': t.heading -= angle * rng.range(0.8, 1.25) * (t.depth <= 1 ? 1.15 : 1.0); break;
        case '-': t.heading += angle * rng.range(0.8, 1.25) * (t.depth <= 1 ? 1.15 : 1.0); break;
        case '[':
            stack.push_back(t);
            t.depth += 1;
            if (t.depth == 2) t.branch = next_branch++;
            break;
        case ']':
            if (!stack.empty()) { t = stack.back(); stack.pop_back(); }
            break;
        case 'X':
            if (t.seg >= 0) {
                double r = 13.0 + 4.0 * std::max(0, 7 - t.depth) + rng.range(-2.0, 4.0);
                leaves.push_back({t.x, t.y, r, t.dist, t.branch, t.seg});
                for (int p = t.seg; p >= 0; p = segs[p].parent) segs[p].tips++;   // pipe model
            }
            break;
        default: break;
        }
    }

    int max_tips = 1;
    double max_dist = 1, minx = 0, maxx = 0, miny = 0;
    for (auto& s : segs) {
        max_tips = std::max(max_tips, s.tips);
        max_dist = std::max(max_dist, s.dist1);
        minx = std::min({minx, s.x0, s.x1});
        maxx = std::max({maxx, s.x0, s.x1});
        miny = std::min({miny, s.y0, s.y1});
    }
    for (auto& s : segs) s.width = std::max(1.6, 30.0 * std::pow(double(std::max(1, s.tips)) / max_tips, 1.0 / 2.2));

    std::ostringstream o;
    o << std::fixed << std::setprecision(2);
    o << "{\n \"units\": \"tree\", \"root\": [0, 0],\n";
    o << " \"bbox\": [" << minx << ", " << miny << ", " << maxx << ", 0],\n";
    o << " \"maxDist\": " << max_dist << ",\n \"branches\": " << next_branch << ",\n";
    o << " \"segments\": [\n";
    for (size_t i = 0; i < segs.size(); i++) {
        const auto& s = segs[i];
        o << "  [" << s.x0 << "," << s.y0 << "," << s.x1 << "," << s.y1 << "," << s.width << ","
          << s.dist0 / max_dist << "," << s.dist1 / max_dist << "," << s.branch << "," << s.depth << "]"
          << (i + 1 < segs.size() ? ",\n" : "\n");
    }
    o << " ],\n \"leaves\": [\n";
    for (size_t i = 0; i < leaves.size(); i++) {
        const auto& l = leaves[i];
        o << "  [" << l.x << "," << l.y << "," << l.r << "," << l.dist / max_dist << "," << l.branch << "]"
          << (i + 1 < leaves.size() ? ",\n" : "\n");
    }
    o << " ]\n}\n";
    std::cout << o.str();
    std::cerr << "[c++] turtle: " << segs.size() << " segments, " << leaves.size() << " leaf clusters, "
              << next_branch << " branches, height " << -miny << " units\n";
    return 0;
}
