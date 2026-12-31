import SpriteKit

/// Replaces the game's PixelKit/Dither.swift in the exporter. Same API, but it keeps
/// the pixels it paints, because SKTexture.cgImage() is empty without a GPU.
enum Dither {
    struct Picture { var width: Int, height: Int, rgba: [UInt8] }
    /// Textures are held here so an ObjectIdentifier is never reused.
    private(set) static var kept: [(texture: SKTexture, picture: Picture)] = []
    static func picture(_ t: SKTexture) -> Picture? { kept.last { $0.texture === t }?.picture }

    private static let bayer: [[Double]] = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]]
    static func lit(_ x: Int, _ y: Int, level: Double) -> Bool { level * 16 > bayer[(y >> 1) & 3][(x >> 1) & 3] + 0.5 }

    static func texture(width: Int, height: Int, origin: (x: Int, y: Int) = (0, 0),
                        paint: (_ x: Int, _ y: Int) -> SKColor?) -> SKTexture {
        let w = max(1, width), h = max(1, height)
        var px = [UInt8](repeating: 0, count: w * h * 4)
        for row in 0..<h { for x in 0..<w {
            guard let c = paint(x + origin.x, h - 1 - row + origin.y) else { continue }
            var r: CGFloat = 0, g: CGFloat = 0, b: CGFloat = 0, a: CGFloat = 0
            c.getRed(&r, green: &g, blue: &b, alpha: &a)
            let i = (row * w + x) * 4
            px[i] = UInt8((r * 255).rounded()); px[i + 1] = UInt8((g * 255).rounded()); px[i + 2] = UInt8((b * 255).rounded()); px[i + 3] = 255
        } }
        let t = SKTexture(); kept.append((t, Picture(width: w, height: h, rgba: px))); return t
    }
    static func sprite(width: Int, height: Int, at o: (x: Int, y: Int), paint: (_ x: Int, _ y: Int) -> SKColor?) -> SKSpriteNode {
        let s = SKSpriteNode(texture: texture(width: width, height: height, origin: o, paint: paint)); s.anchorPoint = .zero
        s.position = CGPoint(x: o.x, y: o.y); return s
    }
}
