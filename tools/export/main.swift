import CoreGraphics
import Foundation
import ImageIO
import SpriteKit

struct Entry {
    let name: String
    let picture: Dither.Picture
}

func requirePicture(_ name: String, _ texture: SKTexture) -> Entry {
    guard let picture = Dither.picture(texture) else { fatalError("no recorded pixels for \(name)") }
    return Entry(name: name, picture: picture)
}

func hex(_ color: SKColor) -> String {
    var red: CGFloat = 0, green: CGFloat = 0, blue: CGFloat = 0, alpha: CGFloat = 0
    color.getRed(&red, green: &green, blue: &blue, alpha: &alpha)
    return String(format: "#%02x%02x%02x", Int((red * 255).rounded()),
                  Int((green * 255).rounded()), Int((blue * 255).rounded()))
}

func writeJSON(_ object: Any, to url: URL) throws {
    let data = try JSONSerialization.data(withJSONObject: object, options: [.prettyPrinted, .sortedKeys])
    try data.write(to: url)
}

func writePNG(_ picture: Dither.Picture, to url: URL) throws {
    let data = Data(picture.rgba)
    guard let provider = CGDataProvider(data: data as CFData),
          let image = CGImage(width: picture.width, height: picture.height,
                              bitsPerComponent: 8, bitsPerPixel: 32,
                              bytesPerRow: picture.width * 4, space: CGColorSpaceCreateDeviceRGB(),
                              bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
                              provider: provider, decode: nil, shouldInterpolate: false,
                              intent: .defaultIntent),
          let destination = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil)
    else { throw NSError(domain: "Lot716Export", code: 1) }
    CGImageDestinationAddImage(destination, image, nil)
    guard CGImageDestinationFinalize(destination) else {
        throw NSError(domain: "Lot716Export", code: 2)
    }
}

let args = CommandLine.arguments
guard args.count == 4 else {
    fatalError("usage: export <lot716 checkout> <assets directory> <game commit>")
}
let gameURL = URL(fileURLWithPath: args[1], isDirectory: true)
let assetsURL = URL(fileURLWithPath: args[2], isDirectory: true)
let commit = args[3]
try FileManager.default.createDirectory(at: assetsURL, withIntermediateDirectories: true)

let look = LotLook.day
var colors = FanArt.dress(look.fan, FanArt.Outfit(), dark: false)
colors.skin = look.skins[0]
var entries: [Entry] = []
let parts: [(String, [String], Bool)] = [
    ("legB", FanRagdoll.leg, true),
    ("armB", FanRagdoll.arm, true),
    ("torso", FanRagdoll.torsoMap, false),
    ("head", FanArt.headMap(hat: FanArt.Outfit().hat, face: FanArt.Outfit().face), false),
    ("legF", FanRagdoll.leg, false),
    ("armF", FanRagdoll.arm, false),
]
for (name, map, back) in parts {
    var key = FanRagdoll.key(colors, back: back)
    if name == "head" { key.merge(FanArt.faceColors(FanArt.Outfit().face, dark: false)) { $1 } }
    entries.append(requirePicture(name, PixelArt.texture(map, colors: key)))
    entries.append(requirePicture("\(name)Outline", PixelArt.outline(map)))
}

let surface = 31
let ladder = VehicleArt.make(spotId: "step_ladder", surface: surface, dark: false)
entries.append(requirePicture("ladder", PixelArt.texture(ladder.map, colors: ladder.colors)))
entries.append(requirePicture("ladderOutline", PixelArt.outline(ladder.map)))

let tuningURL = gameURL.appendingPathComponent("Lot716/Resources/tuning.json")
let tuningData = try Data(contentsOf: tuningURL)
guard let tuning = try JSONSerialization.jsonObject(with: tuningData) as? [String: Any],
      let grayBox = tuning["grayBox"] as? [String: Any],
      let tableWidth = (grayBox["tableWidthPx"] as? NSNumber)?.intValue,
      let tableHeight = (grayBox["tableHeightPx"] as? NSNumber)?.intValue
else { fatalError("could not read table dimensions from tuning.json") }
let art = TableArt.style(for: "standard", look: look)
entries.append(requirePicture("table", art.texture(width: tableWidth, height: tableHeight)))
let half = tableWidth / 2
let frameSets: [(String, [SKTexture])] = [
    ("tableLeft", art.frames(xs: 0...(half - 1), pivot: (x: half / 2, y: tableHeight - 1),
                             width: tableWidth, height: tableHeight, radius: 18, steps: 16)),
    ("tableRight", art.frames(xs: half...tableWidth, pivot: (x: half + half / 2, y: tableHeight - 1),
                              width: tableWidth, height: tableHeight, radius: 18, steps: 16)),
    ("tableWhole", art.frames(xs: 0...tableWidth, pivot: (x: tableWidth / 2, y: 0),
                              width: tableWidth, height: tableHeight, radius: 28, steps: 16)),
    ("tableStick", art.stickFrames(steps: 16)),
]
for (name, frames) in frameSets {
    for (index, texture) in frames.enumerated() {
        entries.append(requirePicture("\(name)\(index)", texture))
    }
}
let snowColors: [Character: SKColor] = [".": look.ground, "H": look.groundHigh, "L": look.groundLow]
for (index, tile) in SnowArt.tiles.enumerated() {
    entries.append(requirePicture("snow\(index)", PixelArt.texture(tile, colors: snowColors)))
}

var x = 0, y = 0, rowHeight = 0, atlasWidth = 0
var rectangles: [String: [Int]] = [:]
for entry in entries {
    let picture = entry.picture
    if x > 0, x + picture.width > 1024 {
        x = 0
        y += rowHeight
        rowHeight = 0
    }
    rectangles[entry.name] = [x, y, picture.width, picture.height]
    x += picture.width
    atlasWidth = max(atlasWidth, x)
    rowHeight = max(rowHeight, picture.height)
}
let atlasHeight = y + rowHeight
var atlas = Dither.Picture(width: atlasWidth, height: atlasHeight,
                           rgba: [UInt8](repeating: 0, count: atlasWidth * atlasHeight * 4))
for entry in entries {
    let picture = entry.picture
    let rectangle = rectangles[entry.name]!
    for row in 0..<picture.height {
        let source = row * picture.width * 4
        let destination = ((rectangle[1] + row) * atlasWidth + rectangle[0]) * 4
        atlas.rgba.replaceSubrange(destination..<(destination + picture.width * 4),
                                   with: picture.rgba[source..<(source + picture.width * 4)])
    }
}
try writePNG(atlas, to: assetsURL.appendingPathComponent("sprites.png"))
try writeJSON(rectangles, to: assetsURL.appendingPathComponent("sprites.json"))
let game: [String: Any] = [
    "commit": commit,
    "ladder": ["surface": surface, "stand": ladder.stand,
               "solid": [ladder.solid.lowerBound, ladder.solid.upperBound]],
    "look": ["sky": look.sky.map(hex), "ground": hex(look.ground),
             "groundHigh": hex(look.groundHigh), "groundLow": hex(look.groundLow),
             "ink": hex(Palette.K), "white": hex(Palette.W), "red": hex(Palette.RED)],
    "tuning": tuning,
]
try writeJSON(game, to: assetsURL.appendingPathComponent("game.json"))
print("Exported \(entries.count) sprites from \(commit) to \(assetsURL.path)")
