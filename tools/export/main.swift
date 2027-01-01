import CoreGraphics
import Foundation
import ImageIO
import SpriteKit

// Exports the art, words, sounds and numbers for the site's three throws from a clean
// checkout of the game. Positions are game pixels: x from the design area's left edge,
// y up from the ground. Every sprite is placed by its bottom-left corner.

let args = CommandLine.arguments
guard args.count == 4 else { fatalError("usage: export <lot716 checkout> <assets directory> <game commit>") }
let gameURL = URL(fileURLWithPath: args[1], isDirectory: true)
let assetsURL = URL(fileURLWithPath: args[2], isDirectory: true)
let commit = args[3]

func json(_ path: String) throws -> [String: Any] {
    let data = try Data(contentsOf: gameURL.appendingPathComponent(path))
    return try JSONSerialization.jsonObject(with: data) as! [String: Any]
}
let tuningJSON = try json("Lot716/Resources/tuning.json")
let linesJSON = try json("Lot716/Resources/lines.json")
let tuning = try JSONDecoder().decode(Tuning.self, from: Data(contentsOf: gameURL.appendingPathComponent("Lot716/Resources/tuning.json")))
let lines = try JSONDecoder().decode(Lines.self, from: Data(contentsOf: gameURL.appendingPathComponent("Lot716/Resources/lines.json")))

// MARK: - The atlas

var names: [String: Int] = [:]
var pictures: [Dither.Picture] = []
var indexOf: [String: Int] = [:]

/// Files a texture under a name. Pictures that come out the same share their pixels.
@discardableResult func add(_ name: String, _ texture: SKTexture) -> String {
    guard let p = Dither.picture(texture) else { fatalError("no recorded pixels for \(name)") }
    let key = "\(p.width)x\(p.height):" + Data(p.rgba).base64EncodedString()
    if indexOf[key] == nil { indexOf[key] = pictures.count; pictures.append(p) }
    names[name] = indexOf[key]!
    return name
}
/// Files a picture by its content alone, for the many cars and people.
func auto(_ prefix: String, _ texture: SKTexture) -> String {
    let p = Dither.picture(texture)!
    let key = "\(p.width)x\(p.height):" + Data(p.rgba).base64EncodedString()
    if let i = indexOf[key], let known = names.first(where: { $0.value == i && $0.key.hasPrefix(prefix) }) { return known.key }
    return add("\(prefix)\(pictures.count)", texture)
}

func hex(_ color: SKColor) -> String {
    var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
    color.getRed(&r, green: &g, blue: &b, alpha: &a)
    return String(format: "#%02x%02x%02x", Int((r * 255).rounded()), Int((g * 255).rounded()), Int((b * 255).rounded()))
}

// MARK: - The three throws

let groundTop = 20                       // GameScene.groundTop
let platformX = 40                       // GameScene.platformX
let left = -120, right = 440             // as wide as the site's stage ever gets
let lotSeed: UInt64 = UInt64(ProcessInfo.processInfo.environment["LOT_SEED"] ?? "778")!

struct Setup { var id, look, spot, table, weather, time: String; var windMph: Double; var strip: String }
let setups = [
    Setup(id: "ladder", look: "day", spot: "step_ladder", table: "standard", weather: "clear", time: "day", windMph: 0,
          strip: "CLEAR AND COLD / STEP LADDER"),
    Setup(id: "pickup", look: "sunset", spot: "pickup_bed", table: "standard", weather: "clear", time: "sunset", windMph: 0,
          strip: "SUNSET / PICKUP BED"),
    Setup(id: "bus", look: "night", spot: "school_bus", table: "on_fire", weather: "lake_effect", time: "night", windMph: 6,
          strip: "LAKE EFFECT AT NIGHT / SCHOOL BUS / ON FIRE"),
]

let box = tuning.grayBox
let tableW = Int(box.tableWidthPx), tableH = Int(box.tableHeightPx), half = tableW / 2

/// The jumper, his night colors, and his face after the fire.
func addFan(_ look: LotLook, _ set: String) {
    let outfit = FanArt.Outfit()
    var colors = FanArt.dress(look.fan, outfit, dark: look.dark)
    colors.skin = look.skins[0]
    let parts: [(String, [String], Bool)] = [
        ("legB", FanRagdoll.leg, true), ("armB", FanRagdoll.arm, true), ("torso", FanRagdoll.torsoMap, false),
        ("head", FanArt.headMap(hat: outfit.hat, face: outfit.face), false),
        ("legF", FanRagdoll.leg, false), ("armF", FanRagdoll.arm, false),
    ]
    for (name, map, back) in parts {
        add("\(set).\(name)", PixelArt.texture(map, colors: FanRagdoll.key(colors, back: back)))
        add("\(name)Outline", PixelArt.outline(map))
    }
    var soot = FanRagdoll.key(colors, back: false)
    soot["G"] = Palette.SMOKE
    add("\(set).sootHead", PixelArt.texture(FanArt.headMap(hat: outfit.hat, face: "soot_face"), colors: soot))
    for (i, map) in Snowbank.stuckFrames.enumerated() {
        add("\(set).stuck\(i)", PixelArt.texture(map, colors: Snowbank.stuckColors(colors)))
        add("stuckOutline\(i)", PixelArt.outline(map))
    }
}

/// The table and the pieces it breaks into (halfFrames, stickFrames and flipTable in GameScene).
func addTable(_ look: LotLook, _ id: String, _ set: String) {
    let art = TableArt.style(for: id, look: look)
    add("\(set).table", art.texture(width: tableW, height: tableH))
    let pieces: [(String, [SKTexture])] = [
        ("tableLeft", art.frames(xs: 0...(half - 1), pivot: (x: half / 2, y: tableH - 1), width: tableW, height: tableH, radius: 18, steps: 16)),
        ("tableRight", art.frames(xs: half...tableW, pivot: (x: half + half / 2, y: tableH - 1), width: tableW, height: tableH, radius: 18, steps: 16)),
        ("tableWhole", art.frames(xs: 0...tableW, pivot: (x: tableW / 2, y: 0), width: tableW, height: tableH, radius: 28, steps: 16)),
        ("tableStick", art.stickFrames(steps: 16)),
    ]
    for (name, frames) in pieces { for (i, t) in frames.enumerated() { add("\(set).\(name)\(i)", t) } }
}

/// The far side of the lot: paintFarSide in GameScene, as a list in drawing order.
func farSide(_ look: LotLook) -> [[String: Any]] {
    let lot = tuning.lot
    let horizon = Int(lot.horizonY), night = look.dark
    var items: [(z: Double, item: [String: Any])] = []
    func put(_ z: Double, _ sprite: String, _ x: Int, _ y: Int, _ more: [String: Any] = [:]) {
        items.append((z, ["s": sprite, "x": x, "y": y - groundTop].merging(more) { $1 }))
    }
    if let sun = look.sun {
        let radius = 9, cx = 70, cy = horizon + 3
        put(1, add("sun", Dither.texture(width: radius * 2 + 1, height: radius + 4, origin: (cx - radius, horizon)) { x, y in
            let dx = x - cx, dy = y - cy
            guard dx * dx + dy * dy <= radius * radius else { return nil }
            return [2, 5].contains(dy) ? nil : sun
        }), cx - radius, horizon)
    }
    let stadium = LotArt.stadium(width: right - Int(lot.stadiumX), height: lot.stadiumHeight, curveSpan: 180, night: night)
    put(2, auto("far", PixelArt.texture(stadium, colors: LotArt.stadiumColors(night: night, murky: look.murky))), Int(lot.stadiumX), horizon)
    let towerBase = horizon + 10, lampY = Int(lot.lampY)
    for x in lot.towerX.map({ Int($0) }) {
        let map = LotArt.tower(height: lampY + LotArt.lampPanel.height / 2 - towerBase)
        put(1, auto("far", PixelArt.texture(map, colors: LotArt.towerColors(night: night, murky: look.murky))), x - LotArt.lampPanel.width / 2, towerBase)
        if night { put(0.9, auto("far", PixelArt.texture(LotArt.lampGlow, colors: LotArt.lampGlowColors)), x - 22, lampY - 16) }
    }
    let layout = LotArt.scatter(left: left, right: right, horizon: horizon, stadiumX: Int(lot.stadiumX), rows: lot.parkingRows,
                                spacing: lot.parkingSpacing, carChance: lot.carChance, seed: lotSeed)
    let depth = { (y: Int) in 3 + Double(horizon + 4 - y) * 0.01 }
    let line = PixelArt.texture(["LLL", "LLL"], colors: ["L": look.groundLow])
    for car in layout.cars {
        let shape = LotArt.carShapes[car.shape]
        let map = car.mirrored ? shape.map { String($0.reversed()) } : shape
        put(depth(car.y) - 0.5, auto("far", PixelArt.outline(map)), car.x - 1, car.y - 1)
        put(depth(car.y), auto("far", PixelArt.texture(map, colors: LotArt.carColors(body: LotArt.carBodies[car.body], night: night))), car.x, car.y)
        for x in [car.x - 4, car.x + map[0].count + 1] { put(2.5, auto("far", line), x, car.y - 1) }
    }
    for grill in layout.grills {
        put(depth(grill.y) + 0.004, auto("far", PixelArt.texture(LotArt.tinyGrill, colors: LotArt.tinyGrillColors(night: night))), grill.x, grill.y)
        let smoke = LotArt.grillSmoke.map { auto("far", PixelArt.texture($0, colors: ["S": Palette.SMOKE])) }
        put(depth(grill.y) + 0.0045, smoke[0], grill.x + 2, grill.y + LotArt.tinyGrill.count + 1, ["smoke": smoke[1]])
    }
    let jerseys = [look.fan.jersey, look.fan.jersey, look.fan.jersey, look.superfan.jersey, look.superfan.jersey,
                   look.fan.pom, look.fan.trim, look.fan.jerseyBack]
    let hats = [look.fan.trim, look.fan.pom, look.fan.hat]
    for p in layout.people {
        let c = LotArt.tinyFanColors(jersey: jerseys[p.jersey % jerseys.count], hat: hats[(p.jersey + p.skin) % hats.count],
                                     skin: look.skins[p.skin % look.skins.count], pants: look.fan.pants)
        put(depth(p.y) + 0.005, auto("far", PixelArt.texture(LotArt.tinyFan, colors: c)), p.x, p.y,
            ["cheer": auto("far", PixelArt.texture(LotArt.tinyFanCheer, colors: c)), "hop": (p.hopOffset * 100).rounded() / 100])
    }
    return items.enumerated().sorted { ($0.element.z, $0.offset) < ($1.element.z, $1.offset) }.map(\.element.item)
}

/// The three fans behind the table, in each of their moods.
func nearCrowd(_ look: LotLook, _ random: inout SeededRandom) -> [[String: Any]] {
    let moods: [(String, [String])] = [("waiting", LotArt.nearFan), ("cheering", LotArt.nearFanCheer), ("gutted", LotArt.nearFanDespair)]
    return tuning.lot.nearCrowdX.map { x in
        var fan = random.unit() < 0.5 ? look.fan : look.superfan
        fan.skin = look.skins[Int(random.unit() * Double(look.skins.count))]
        var item: [String: Any] = ["x": Int(x) - LotArt.nearFan[0].count / 2, "y": Int(tuning.lot.nearCrowdY) - groundTop]
        for (mood, map) in moods {
            item[mood] = auto("near", PixelArt.texture(map, colors: LotArt.nearFanColors(fan)))
            add("near.\(mood)Outline", PixelArt.outline(map))
        }
        return item
    }
}

func ground(_ look: LotLook) -> SKTexture {
    let rows = 256
    return Dither.texture(width: right - left, height: rows) { x, y in
        switch SnowArt.ground(x: x, down: rows - 1 - y) {
        case .snow: return look.ground
        case .high: return look.groundHigh
        case .low: return look.groundLow
        }
    }
}

var scenes: [[String: Any]] = []
var random = SeededRandom(seed: 716)
for s in setups {
    guard let spot = tuning.spot(s.spot), let table = tuning.table(s.table),
          let weather = tuning.weather.first(where: { $0.id == s.weather }) else { fatalError("unknown condition in \(s.id)") }
    var look = LotLook.of(s.look)
    if weather.murky == true { look = look.inMurk() }
    let set = look.dark ? "dark" : "light"
    addFan(look, set)
    addTable(look, table.id, set)
    let surface = Int((spot.heightM * tuning.physics.pixelsPerMeter).rounded())
    let art = VehicleArt.make(spotId: spot.id, surface: surface, dark: look.dark)
    add("\(s.id).vehicle", PixelArt.texture(art.map, colors: art.colors))
    add("\(s.id).vehicleOutline", PixelArt.outline(art.map))
    add("\(s.id).bank", PixelArt.texture(Snowbank.map, colors: Snowbank.colors(look)))
    add("bankOutline", PixelArt.outline(Snowbank.map))
    add("\(s.id).ground", ground(look))
    let vehicleLeft = platformX - art.stand
    var scene: [String: Any] = [
        "id": s.id, "set": set, "strip": s.strip,
        "conditions": ["spot": spot.id, "table": table.id, "weather": weather.id, "time": s.time],
        "heightM": spot.heightM, "windMph": s.windMph, "onFire": table.onFire == true, "strength": table.strength,
        "multiplier": min(tuning.cap, weather.mult * spot.mult * table.mult),
        "vehicle": ["x": vehicleLeft, "surface": surface,
                    "solid": [vehicleLeft + art.solid.lowerBound, vehicleLeft + art.solid.upperBound + 1]],
        "look": ["sky": look.sky.map(hex), "splinter": hex(TableArt.style(for: table.id, look: look).top)],
        "far": farSide(look), "near": nearCrowd(look, &random),
    ]
    if look.dark, let lamp = art.headlight {
        precondition(lamp.facingRight, "the site only draws a beam that shines right")
        add("\(s.id).beam", VehicleArt.beam(length: 70, lampY: lamp.y))
        scene["beam"] = ["x": vehicleLeft + lamp.x + 1, "y": 0]
    }
    if let rate = weather.snowRate {
        for (name, map) in [("flake", SnowArt.flake), ("bigFlake", SnowArt.bigFlake)] {
            add("\(s.id).\(name)", PixelArt.texture(map, colors: SnowArt.flakeColors(night: look.dark)))
        }
        scene["snow"] = ["rate": rate, "chunkRate": weather.chunkRate ?? 0]
    }
    scenes.append(scene)
}
for (i, t) in FlameArt.frames(FlameArt.tableMap(width: tableW + 1)).enumerated() { add("flame\(i)", t) }

// MARK: - Write it all out

let order = pictures.indices.sorted { (pictures[$0].height, $0) > (pictures[$1].height, $1) }
var place: [Int: (x: Int, y: Int)] = [:]
let atlasWidth = 1024
var x = 0, y = 0, rowHeight = 0
for i in order {
    if x + pictures[i].width > atlasWidth { x = 0; y += rowHeight; rowHeight = 0 }
    place[i] = (x, y)
    x += pictures[i].width
    rowHeight = max(rowHeight, pictures[i].height)
}
let atlasHeight = y + rowHeight
var pixels = [UInt8](repeating: 0, count: atlasWidth * atlasHeight * 4)
for i in order {
    let p = pictures[i], at = place[i]!
    for row in 0..<p.height {
        let to = ((at.y + row) * atlasWidth + at.x) * 4, from = row * p.width * 4
        pixels.replaceSubrange(to..<(to + p.width * 4), with: p.rgba[from..<(from + p.width * 4)])
    }
}
let image = CGImage(width: atlasWidth, height: atlasHeight, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: atlasWidth * 4,
                    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
                    provider: CGDataProvider(data: Data(pixels) as CFData)!, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
let png = CGImageDestinationCreateWithURL(assetsURL.appendingPathComponent("sprites.png") as CFURL, "public.png" as CFString, 1, nil)!
CGImageDestinationAddImage(png, image, nil)
precondition(CGImageDestinationFinalize(png))

func write(_ object: Any, _ name: String) throws {
    try JSONSerialization.data(withJSONObject: object, options: [.sortedKeys, .withoutEscapingSlashes]).write(to: assetsURL.appendingPathComponent(name))
}
try write(names.mapValues { i in [place[i]!.x, place[i]!.y, pictures[i].width, pictures[i].height] }, "sprites.json")

// The fonts, one string per glyph. The game never prints a price, so its fonts have no
// dollar sign; this one is from the approved mockups.
var small = PixelGlyphs.small.mapValues { $0.joined(separator: "/") }
var big = PixelGlyphs.big.mapValues { $0.joined(separator: "/") }
small["$"] = small["$"] ?? "XXX/XX./XXX/.XX/XXX"
big["$"] = big["$"] ?? "..X../.XXXX/X.X../.XXX./..X.X/XXXX./..X.."
func font(_ glyphs: [Character: String]) -> [String: String] { Dictionary(uniqueKeysWithValues: glyphs.map { (String($0.key), $0.value) }) }

let ui: [String: SKColor] = [
    "ink": Palette.K, "white": Palette.W, "red": Palette.RED, "gold": Palette.GOLD, "royal": Palette.ROYAL, "royalLight": Palette.ROYAL_L,
    "royalDark": Palette.ROYAL_D, "panel": Palette.UI, "panelLight": Palette.UI_L, "panelEdge": Palette.UI_EDGE, "snow": Palette.SNOW,
    "snowShade": Palette.SNOW_S, "smoke": Palette.SMOKE, "ember1": Palette.FIRE1, "ember2": Palette.FIRE2,
    "pageBack": Palette.NIGHT1,
]
// Only the lines these three throws can say.
for (index, s) in setups.enumerated() {
    let table = tuning.table(s.table)!, spot = tuning.spot(s.spot)!, weather = tuning.weather.first { $0.id == s.weather }!
    let c = Conditions(seed: 0, weather: weather, spot: spot, table: table, rare: nil, multiplier: 1)
    var said: [String: [String]] = [:]
    for result in ["break", "bounce", "flip", "miss", "snowbank"] { said[result] = lines.announcements(result: result, conditions: c).map(\.text) }
    scenes[index]["lines"] = said
}
try write([
    "commit": commit, "tuning": tuningJSON, "colors": ui.mapValues(hex), "fonts": ["small": font(small), "big": font(big)],
    "scenes": scenes, "results": linesJSON["results"]!, "labels": linesJSON["labels"]!,
], "game.json")

// 8-bit WAVs: ChipSynth only ever holds a few flat levels, so nothing is lost, and there is
// no encoder delay between the hit and its crash.
for sfx in [Sfx.launch, .smash, .boink, .flip, .thud, .plant, .goodJingle, .sadJingle, .cheer, .blip] {
    let samples = ChipSynth.render(sfx.tones).map { UInt8(($0 * 127 + 128).rounded()) }
    let rate = UInt32(ChipSynth.sampleRate), bytes = UInt32(samples.count)
    var wav = Data()
    func put<T: FixedWidthInteger>(_ v: T) { withUnsafeBytes(of: v.littleEndian) { wav.append(contentsOf: $0) } }
    let pad = bytes % 2
    wav.append(contentsOf: Array("RIFF".utf8)); put(36 + bytes + pad)
    wav.append(contentsOf: Array("WAVEfmt ".utf8)); put(UInt32(16)); put(UInt16(1)); put(UInt16(1)); put(rate); put(rate); put(UInt16(1)); put(UInt16(8))
    wav.append(contentsOf: Array("data".utf8)); put(bytes)
    wav.append(contentsOf: samples)
    if pad == 1 { wav.append(128) }
    try wav.write(to: assetsURL.appendingPathComponent("sfx_\(sfx.rawValue).wav"))
}
print("Exported \(names.count) sprites (\(pictures.count) pictures, \(atlasWidth)x\(atlasHeight)) from \(commit)")
