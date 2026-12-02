// パネルの印刷（文字・目盛り・枠線）を PNG に描く小さな道具（macOS 専用）
//
// Blender のビルドスクリプト（tools/build_*.py）が、描く内容を JSON にして渡します。
// 使い方:  swift tools/draw2d.swift <入力.json> <出力.png>
//   （初回はコンパイルに時間がかかります。tools/build_*.py が自動でコンパイルして使います）
//
// JSON の形（座標はピクセル、原点は左上）:
// { "w": 2048, "h": 1456, "bg": "#d8dad5",
//   "items": [
//     {"t":"rect","x":0,"y":0,"w":10,"h":10,"fill":"#000","stroke":"#000","lw":1,"r":0},
//     {"t":"circle","cx":0,"cy":0,"r":5,"fill":"#000","stroke":"#000","lw":1},
//     {"t":"line","x1":0,"y1":0,"x2":10,"y2":10,"stroke":"#000","lw":1},
//     {"t":"poly","pts":[[0,0],[10,0],[5,8]],"fill":"#000","stroke":null,"lw":1},
//     {"t":"arc","cx":0,"cy":0,"r":10,"a0":-140,"a1":-40,"stroke":"#000","lw":1},   // 角度は度、0=右、-90=上
//     {"t":"text","x":0,"y":0,"s":20,"text":"文字","color":"#000","w":6,"align":"c"} // w=ヒラギノの太さ(3/6)、y=文字の中心
//   ]}
import AppKit

func color(_ v: Any?) -> NSColor? {
    guard var s = v as? String, !s.isEmpty else { return nil }
    if s.hasPrefix("#") { s.removeFirst() }
    if s.count == 3 { s = s.map { "\($0)\($0)" }.joined() }
    var a: UInt64 = 0xff
    var n: UInt64 = 0
    Scanner(string: String(s.prefix(6))).scanHexInt64(&n)
    if s.count == 8 { Scanner(string: String(s.suffix(2))).scanHexInt64(&a) }
    return NSColor(srgbRed: CGFloat((n >> 16) & 0xff) / 255, green: CGFloat((n >> 8) & 0xff) / 255,
                   blue: CGFloat(n & 0xff) / 255, alpha: CGFloat(a) / 255)
}
func num(_ d: [String: Any], _ k: String, _ def: Double = 0) -> CGFloat {
    if let v = d[k] as? Double { return CGFloat(v) }
    if let v = d[k] as? Int { return CGFloat(v) }
    return CGFloat(def)
}

let args = CommandLine.arguments
guard args.count >= 3,
      let data = FileManager.default.contents(atPath: args[1]),
      let root = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else {
    print("使い方: draw2d <入力.json> <出力.png>"); exit(2)
}
let W = Int(num(root, "w")), H = Int(num(root, "h"))
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: W, pixelsHigh: H, bitsPerSample: 8,
                           samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                           colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
let ctx = NSGraphicsContext(bitmapImageRep: rep)!
NSGraphicsContext.current = ctx
let cg = ctx.cgContext
// 左上原点にする
cg.translateBy(x: 0, y: CGFloat(H)); cg.scaleBy(x: 1, y: -1)
cg.setShouldAntialias(true)
if let bg = color(root["bg"]) { bg.setFill(); NSRect(x: 0, y: 0, width: W, height: H).fill() }

func strokeFill(_ path: NSBezierPath, _ d: [String: Any]) {
    if let f = color(d["fill"]) { f.setFill(); path.fill() }
    if let s = color(d["stroke"]) { s.setStroke(); path.lineWidth = num(d, "lw", 1); path.stroke() }
}

for case let d as [String: Any] in (root["items"] as? [Any] ?? []) {
    switch d["t"] as? String ?? "" {
    case "rect":
        let r = NSRect(x: num(d, "x"), y: num(d, "y"), width: num(d, "w"), height: num(d, "h"))
        let rr = num(d, "r")
        strokeFill(rr > 0 ? NSBezierPath(roundedRect: r, xRadius: rr, yRadius: rr) : NSBezierPath(rect: r), d)
    case "circle":
        let r = num(d, "r")
        strokeFill(NSBezierPath(ovalIn: NSRect(x: num(d, "cx") - r, y: num(d, "cy") - r, width: 2 * r, height: 2 * r)), d)
    case "line":
        let p = NSBezierPath(); p.move(to: NSPoint(x: num(d, "x1"), y: num(d, "y1")))
        p.line(to: NSPoint(x: num(d, "x2"), y: num(d, "y2"))); p.lineCapStyle = .round
        strokeFill(p, d)
    case "poly":
        let pts = (d["pts"] as? [[Double]]) ?? []
        guard let f = pts.first else { continue }
        let p = NSBezierPath(); p.move(to: NSPoint(x: f[0], y: f[1]))
        for q in pts.dropFirst() { p.line(to: NSPoint(x: q[0], y: q[1])) }
        if (d["open"] as? Bool) != true { p.close() }
        p.lineJoinStyle = .round
        strokeFill(p, d)
    case "arc":
        // y 下向きの座標なので、角度の向きもそのまま（0=右、-90=上、時計回りが正）
        let p = NSBezierPath()
        p.appendArc(withCenter: NSPoint(x: num(d, "cx"), y: num(d, "cy")), radius: num(d, "r"),
                    startAngle: num(d, "a0"), endAngle: num(d, "a1"), clockwise: false)
        strokeFill(p, d)
    case "text":
        let size = num(d, "s", 12)
        let weight = Int(num(d, "w", 3))
        let font = NSFont(name: "HiraginoSans-W\(weight)", size: size) ?? NSFont.systemFont(ofSize: size)
        let attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color(d["color"]) ?? .black]
        let str = NSAttributedString(string: d["text"] as? String ?? "", attributes: attrs)
        let sz = str.size()
        var x = num(d, "x")
        switch d["align"] as? String ?? "l" { case "c": x -= sz.width / 2; case "r": x -= sz.width; default: break }
        let y = num(d, "y")
        cg.saveGState()
        // 文字は上下を戻して描く
        cg.translateBy(x: x, y: y + sz.height / 2); cg.scaleBy(x: 1, y: -1)
        if let rot = d["rot"] as? Double {
            cg.translateBy(x: sz.width / 2, y: sz.height / 2); cg.rotate(by: CGFloat(rot * .pi / 180))
            cg.translateBy(x: -sz.width / 2, y: -sz.height / 2)
        }
        str.draw(at: NSPoint(x: 0, y: 0))
        cg.restoreGState()
    default: break
    }
}
NSGraphicsContext.restoreGraphicsState()
try! rep.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: args[2]))
